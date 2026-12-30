import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { filename, repo, site, tag, release, pinned, types } from '../edge/release.mjs';
import { resolveChannel, reconcile } from './sync.mjs';

function fixture(id, version = '8.1.2') {
  const commit = 'c'.repeat(40);
  const companion = id === 'companion';
  const meta = Buffer.from(
    [
      '// ==UserScript==',
      '// @namespace https://github.com/' + repo + (companion ? '/companion' : ''),
      '// @version ' + version,
      '// @updateURL ' + site + '/download/' + filename(id, 'meta'),
      '// @downloadURL ' + site + '/download/' + filename(id, 'user'),
      '// ==/UserScript==',
      '',
    ].join('\n'),
  );
  const files = { meta, user: Buffer.concat([meta, Buffer.from('// automated verification\n')]) };
  const mirror = { ...files };
  const info = {
    tag_name: tag(id, version),
    draft: false,
    prerelease: false,
    published_at: '2026-12-30T00:00:00Z',
    assets: types.map((type) => ({
      name: filename(id, type),
      size: files[type].length,
      state: 'uploaded',
      browser_download_url: release(id, version, type),
      digest: 'sha256:' + createHash('sha256').update(files[type]).digest('hex'),
    })),
  };
  const query = async (path) => {
    if (path === '/git/ref/heads/companion-dist' && companion) return { object: { sha: commit } };
    assert.equal(path, companion ? '/releases/tags/' + tag(id, version) : '/releases/latest');
    return info;
  };
  const read = async (url) => {
    for (const type of types) {
      if (url === release(id, version, type)) return files[type];
      if (
        companion &&
        url === 'https://raw.githubusercontent.com/' + repo + '/' + commit + '/' + filename(id, type)
      )
        return mirror[type];
    }
    assert.fail('Unexpected URL ' + url);
  };
  return {
    info,
    files,
    mirror,
    resolve: (previous = { ...pinned[id], version: '8.1.1' }) => resolveChannel(id, previous, query, read),
  };
}

for (const id of ['integrated', 'companion']) {
  test(id + ' uses only verified stable assets, including a repeat run', async () => {
    const { resolve } = fixture(id);
    const next = await resolve();
    assert.equal(next.version, '8.1.2');
    assert.deepEqual(await resolve(next), next);
    await assert.rejects(resolve({ ...next, version: '8.1.3' }), /forward/);
    await assert.rejects(
      resolve({ ...next, user: { ...next.user, sha256: '0'.repeat(64) } }),
      /version bump/,
    );
  });
  for (const [label, breakRelease] of Object.entries({
    prerelease: (x) => (x.info.prerelease = true),
    draft: (x) => (x.info.draft = true),
    incomplete: (x) => x.info.assets.pop(),
    conflicting: (x) => x.info.assets.push(x.info.assets[0]),
    unverified: (x) => (x.info.assets[1].digest = null),
    truncated: (x) => (x.files.user = x.files.user.subarray(1)),
    swapped: (x) => (x.info.tag_name = 'unrelated'),
    external: (x) => (x.info.assets[1].browser_download_url = 'https://example.org/ocs.user.js'),
    altered: (x) => (x.files.user[1] ^= 1),
  })) {
    test(id + ' rejects ' + label + ' release', async () => {
      const data = fixture(id);
      breakRelease(data);
      await assert.rejects(data.resolve());
    });
  }
}
test('the companion distribution must match the release, including the executable', async () => {
  const data = fixture('companion');
  data.mirror.user = Buffer.from('different bytes');
  await assert.rejects(data.resolve(), /Invalid release/);
});
test('a broken second channel never updates the first pin', async () => {
  const before = structuredClone(pinned);
  const one = fixture('integrated');
  await assert.rejects(
    reconcile(pinned, async (id) => {
      if (id === 'companion') throw Error('missing release');
      return one.resolve();
    }),
    /missing release/,
  );
  assert.deepEqual(pinned, before);
});
