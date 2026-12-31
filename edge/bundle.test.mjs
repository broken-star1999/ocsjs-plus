import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundleDownloads, listCopies } from './bundle.mjs';
import { editions, types, pinned, release, stable, digest, bundledPath, repo } from './release.mjs';

async function sample(t, version = '8.0.0') {
  const root = mkdtempSync(join(tmpdir(), 'ocs-staged-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const channels = structuredClone(pinned),
    source = new Map(),
    calls = [];
  for (const id of editions) {
    const identity = 'https://github.com/' + repo + (id === 'integrated' ? '' : '/companion');
    const meta = Buffer.from(
      [
        '// ==UserScript==',
        '// @namespace ' + identity,
        '// @version ' + version,
        '// @updateURL ' + stable(id, 'meta'),
        '// @downloadURL ' + stable(id, 'user'),
        '// ==/UserScript==',
        '',
      ].join('\n'),
    );
    const user = Buffer.concat([meta, Buffer.from('// local release fixture')]);
    channels[id].version = version;
    for (const [kind, bytes] of Object.entries({ meta, user })) {
      source.set(release(id, version, kind), bytes);
      source.set(stable(id, kind), bytes);
      channels[id][kind] = { size: bytes.length, sha256: await digest(bytes) };
    }
  }
  const read = async (url, limit) => {
    calls.push(url);
    const bytes = source.get(url);
    if (!bytes || bytes.length > limit) throw Error('Missing file');
    return bytes;
  };
  return { root, channels, source, calls, read, pause: async () => {} };
}
test('deploy stages all four files, rechecks cached bytes, and never ships a superseded version', async (t) => {
  const first = await sample(t);
  await bundleDownloads(first);
  assert.equal(first.calls.length, 4);
  const old = listCopies(first.root);
  assert.equal(old.length, 4);
  await bundleDownloads(first);
  assert.equal(first.calls.length, 4);
  const next = await sample(t, '8.1.0');
  next.root = first.root;
  await bundleDownloads(next);
  const staged = listCopies(next.root);
  assert.equal(staged.length, 4);
  assert(!staged.some((p) => old.includes(p)));
  for (const id of editions)
    for (const kind of types) {
      const file = join(next.root, bundledPath(id, kind, next.channels[id]));
      assert.deepEqual(readFileSync(file), next.source.get(stable(id, kind)));
    }
});
test('rejects invalid digests and leaves the complete last deployment unmodified', async (t) => {
  const first = await sample(t);
  await bundleDownloads(first);
  const before = listCopies(first.root).map((p) => readFileSync(p));
  const next = await sample(t, '8.1.0');
  next.root = first.root;
  next.source.get(release('integrated', '8.1.0', 'user'))[42] ^= 1;
  next.source.set(stable('integrated', 'user'), Buffer.from('missing'));
  await assert.rejects(bundleDownloads(next), /No verified release file/);
  assert.deepEqual(
    listCopies(first.root).map((p) => readFileSync(p)),
    before,
  );
});
test('a corrupt staged copy cannot be uploaded during an origin outage', async (t) => {
  const sample1 = await sample(t);
  await bundleDownloads(sample1);
  writeFileSync(listCopies(sample1.root)[0], 'bad');
  sample1.source.clear();
  await assert.rejects(bundleDownloads(sample1), /No verified release file/);
});
test('a missing tag asset can use the corresponding verified stable source', async (t) => {
  const state = await sample(t);
  state.source.delete(release('companion', '8.0.0', 'user'));
  await bundleDownloads(state);
  assert.equal(listCopies(state.root).length, 4);
  assert(state.calls.includes(stable('companion', 'user')));
});
test('reject foreign files in the generated assets directory', async (t) => {
  const state = await sample(t);
  const folder = join(state.root, '_verified');
  mkdirSync(folder);
  writeFileSync(join(folder, 'notes.txt'), 'untracked');
  await assert.rejects(bundleDownloads(state), /Unexpected entry/);
  assert.equal(state.calls.length, 0);
});
