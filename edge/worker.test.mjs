// Run with Node >= 22. No credentials, live GitHub requests or real user data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker from './worker.mjs';
import { bundledPath } from './release.mjs';
import pinned from '../channels.json' with { type: 'json' };

const origin = 'https://ocs.brokenstar.cn.eu.org';
const repo = 'broken-star1999/ocsjs-plus';
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const file = (id, kind) => pinned[id].name + '.' + kind + '.js';
const stable = (id, kind) =>
  (id === 'integrated'
    ? 'https://github.com/' + repo + '/releases/latest/download/'
    : 'https://raw.githubusercontent.com/' + repo + '/companion-dist/') + file(id, kind);

// Deliberately synthetic updates. Neither test version is an installation URL.
function fixture(id = 'integrated', version = '9.8.7', urls = stable) {
  const tag = (id === 'integrated' ? 'v' : 'companion-v') + version;
  const namespace = 'https://github.com/' + repo + (id === 'integrated' ? '' : '/companion');
  const meta = Buffer.from(
    [
      '// ==UserScript==',
      '// @namespace ' + namespace,
      '// @version ' + version,
      '// @updateURL ' + urls(id, 'meta'),
      '// @downloadURL ' + urls(id, 'user'),
      '// ==/UserScript==',
      '',
    ].join('\n'),
  );
  const user = Buffer.concat([meta, Buffer.from('// Example for automated verification.\n')]);
  const contents = { meta, user };
  const assets = Object.entries(contents).map(([kind, bytes]) => ({
    name: file(id, kind),
    state: 'uploaded',
    size: bytes.length,
    digest: 'sha256:' + sha(bytes),
    browser_download_url: 'https://github.com/' + repo + '/releases/download/' + tag + '/' + file(id, kind),
  }));
  const release = {
    tag_name: tag,
    draft: false,
    prerelease: false,
    published_at: '2026-11-01T02:30:00Z',
    assets,
  };
  return { release, contents, id, api: 'https://api.github.com/repos/' + repo + '/releases/tags/' + tag };
}
function setup(t, sample = fixture()) {
  const store = new Map(),
    requests = [],
    tasks = [];
  const entries = new Map();
  const { contents, id, api, release } = sample;
  entries.set(api, () => Response.json(release));
  for (const [kind, data] of Object.entries(contents)) {
    const asset = release.assets.find((a) => a.name === file(id, kind));
    entries.set(stable(id, kind), () => new Response(data));
    entries.set(asset.browser_download_url, () => new Response(data));
  }
  const original = globalThis.caches;
  const fake = {
    default: {
      match: async (key) => {
        const memo = store.get(key.url);
        return memo ? new Response(memo.bytes, memo) : undefined;
      },
      put: async (key, res) => {
        store.set(key.url, { bytes: await res.arrayBuffer(), headers: res.headers, status: res.status });
      },
    },
  };
  globalThis.caches = fake;
  t.after(() => {
    if (original) globalThis.caches = original;
    else delete globalThis.caches;
  });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const headers = new Headers(init.headers);
    assert.equal(headers.get('Cookie'), null);
    assert.equal(headers.get('Authorization'), null);
    assert.equal(init.redirect, 'manual');
    requests.push(url);
    return entries.get(url)?.() || new Response('Unavailable', { status: 503 });
  });
  const ctx = { waitUntil: (task) => tasks.push(task) };
  const env = {
    ASSETS: {
      async fetch(url) {
        return new Response(new URL(url).pathname);
      },
    },
  };
  async function send(path, init) {
    const res = await worker.fetch(new Request(origin + path, init), env, ctx);
    while (tasks.length) await tasks.shift();
    return res;
  }
  return { send, requests, entries, store, fake, release, contents, env };
}
for (const id of ['integrated', 'companion']) {
  test(id + ' checks a new stable tag, verifies both files, caches bytes, handles validators', async (t) => {
    const { send, requests, contents } = setup(t, fixture(id));
    for (const kind of ['meta', 'user']) {
      const path = '/download/' + file(id, kind);
      const res = await send(path + '?t=3', { headers: { Cookie: 'ignore', Authorization: 'ignore' } });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('X-OCS-Version'), '9.8.7');
      assert.equal(res.headers.get('X-OCS-Cache'), 'MISS');
      if (kind === 'meta')
        assert.equal(requests.length, 2, 'reuse the discovered metadata after confirming the release');
      assert.equal(res.headers.get('X-OCS-SHA256'), sha(contents[kind]));
      assert.deepEqual(Buffer.from(await res.arrayBuffer()), contents[kind]);
      const before = requests.length,
        second = await send(path);
      assert.equal(second.headers.get('X-OCS-Cache'), 'HIT');
      assert.equal(requests.length, before);
      assert.equal((await send(path, { method: 'HEAD' })).body, null);
      assert.equal((await send(path, { headers: { 'If-None-Match': res.headers.get('ETag') } })).status, 304);
      const weak = '"old", W/' + res.headers.get('ETag');
      assert.equal((await send(path, { headers: { 'If-None-Match': weak } })).status, 304);
      assert.ok(!requests.some((url) => url.includes('?t=')));
    }
  });
}
const accelerated = (id, kind) => origin + '/download/' + file(id, kind);
for (const id of ['integrated', 'companion']) {
  test(
    id + ' serves accelerated metadata on the first check after expiry, without a self-fetch',
    async (t) => {
      const sample = fixture(id, '9.8.8', accelerated);
      const { send, requests, store, entries } = setup(t, sample);
      const key = origin + '/.ocs-cache/v1/channel/' + id + '/' + pinned[id].version;
      store.set(key, { bytes: JSON.stringify({ checked: 1, data: pinned[id] }) });
      for (const kind of ['meta', 'user']) {
        const path = '/download/' + file(id, kind);
        const res = await send(path + '?cache=123');
        assert.equal(res.status, 200);
        assert.equal(res.headers.get('X-OCS-Version'), '9.8.8');
        assert.deepEqual(Buffer.from(await res.arrayBuffer()), sample.contents[kind]);
      }
      assert.equal(requests[0], stable(id, 'meta'));
      assert(!requests.some((url) => url.startsWith(origin)));
      for (const k of store.keys()) {
        if (k.includes('/channel/')) {
          const saved = JSON.parse(new TextDecoder().decode(store.get(k).bytes));
          store.set(k, { bytes: JSON.stringify({ ...saved, checked: 1 }) });
        }
      }
      entries.clear();
      assert.equal((await send('/download/' + file(id, 'meta'))).headers.get('X-OCS-Version'), '9.8.8');
    },
  );
  for (const [label, urls] of [
    ['mixed', (id, kind) => (kind === 'meta' ? accelerated : stable)(id, kind)],
    ['wrong edition', (id, kind) => accelerated(id === 'integrated' ? 'companion' : 'integrated', kind)],
    ['other host', (id, kind) => 'https://example.org/download/' + file(id, kind)],
    ['query', (id, kind) => accelerated(id, kind) + '?override=1'],
  ]) {
    test(id + ' rejects ' + label + ' update headers even when digests match', async (t) => {
      const { send, requests } = setup(t, fixture(id, '9.8.8', urls));
      const versions = await (await send('/api/releases.json')).json();
      assert.equal(versions[id].version, pinned[id].version);
      assert(!requests.some((url) => url.startsWith(origin) || url.includes('example.org')));
    });
  }
}
test('no generic proxy, strict paths, GET or HEAD only', async (t) => {
  const { send, requests } = setup(t);
  for (const path of [
    '/download/other.user.js',
    '/api/install',
    '/download/ocs.user.js/',
    '/download/https://example.org',
    '/edge/worker.mjs',
    '/source/build.mjs',
  ]) {
    assert.equal((await send(path)).status, 404);
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const result = await send('/download/ocs.user.js', { method });
    assert.equal(result.status, 405);
    assert.equal(result.headers.get('Allow'), 'GET, HEAD');
  }
  assert.equal(requests.length, 0);
});
test('render only allowed HTML, with a strict policy and a working 404', async (t) => {
  const { send } = setup(t);
  const res = await send('/?edition=companion');
  assert.equal(await res.text(), '/index.html');
  assert.match(res.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.equal(await (await send('/install.html?lang=en')).text(), '/install.html');
  assert.equal(await (await send('/unknown')).text(), '/404.html');
});
for (const [name, change] of [
  ['prerelease', (x) => (x.prerelease = true)],
  ['draft', (x) => (x.draft = true)],
  ['wrong channel', (x) => (x.tag_name = 'companion-v9.8.7')],
  ['conflicting digest', (x) => (x.assets[0].digest = 'sha256:' + '0'.repeat(64))],
  ['attachment missing', (x) => x.assets.pop()],
  ['unpublished asset', (x) => (x.assets[1].state = 'open')],
  ['oversized asset', (x) => (x.assets[1].size = 9 * 1024 * 1024)],
  ['unexpected URL', (x) => (x.assets[1].browser_download_url = 'https://example.org/wrong')],
  ['invalid digest', (x) => (x.assets[1].digest = null)],
]) {
  test('keep baseline on ' + name, async (t) => {
    const { send, release, requests } = setup(t);
    change(release);
    const info = await (await send('/api/releases.json')).json();
    assert.equal(info.integrated.version, pinned.integrated.version);
    assert.equal(info.companion.version, pinned.companion.version);
    assert.ok(!requests.some((url) => url.includes('example.org')));
  });
}
for (const version of ['0.0.1', '1.0.0-beta.1', '1.2.3/invalid']) {
  test('ignore disallowed version ' + version, async (t) => {
    const { send, requests } = setup(t, fixture('integrated', version));
    const info = await (await send('/api/releases.json')).json();
    assert.equal(info.integrated.version, pinned.integrated.version);
    assert.ok(!requests.some((url) => url.includes('api.github.com')));
  });
}

for (const mode of [
  'corrupt',
  'truncated',
  'oversized',
  'bad redirect',
  'insecure redirect',
  'loop',
  'offline',
]) {
  test('refuse ' + mode + ' script and never cache it', async (t) => {
    const { send, requests, entries, release, contents, store } = setup(t);
    const bad = () => {
      switch (mode) {
        case 'truncated':
          return new Response(contents.user.subarray(0, 24));
        case 'oversized':
          return new Response(Buffer.alloc(contents.user.length + 8));
        case 'bad redirect':
          return Response.redirect('https://example.org/script');
        case 'insecure redirect':
          return Response.redirect('http://github.com/unsafe');
        case 'loop':
          return Response.redirect(stable('integrated', 'user'));
        case 'offline':
          throw Error('No connection');
        default:
          return new Response(Buffer.alloc(contents.user.length));
      }
    };
    entries.set(release.assets[1].browser_download_url, bad);
    entries.set(stable('integrated', 'user'), bad);
    const res = await send('/download/ocs.user.js');
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.ok(![...store.keys()].some((s) => s.includes('/blob/')));
    assert.ok(!requests.some((s) => s.startsWith('http:') || s.includes('example.org')));
    assert.ok(requests.length <= 12);
  });
}
test('retain verified content when the latest manifest becomes unavailable', async (t) => {
  const { send, entries, store } = setup(t);
  const path = '/download/ocs.user.js';
  assert.equal((await send(path)).status, 200);
  for (const [k, item] of store)
    if (k.includes('/channel/')) {
      const record = JSON.parse(new TextDecoder().decode(item.bytes));
      store.set(k, { ...item, bytes: JSON.stringify({ ...record, checked: 1 }) });
    }
  entries.clear();
  const response = await send(path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-OCS-Version'), '9.8.7');
  assert.equal(response.headers.get('X-OCS-Cache'), 'HIT');
});
test('accept a valid stable mirror only after verifying the exact bytes', async (t) => {
  const { send, entries, release, contents } = setup(t);
  entries.delete(release.assets[1].browser_download_url);
  const res = await send('/download/ocs.user.js');
  assert.equal(res.status, 200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), contents.user);
});
test('reject different headers even if the payload has a known digest', async (t) => {
  const { send, entries, release, contents } = setup(t);
  const content = Buffer.from(contents.user);
  content[3] = 0;
  release.assets[1].digest = 'sha256:' + sha(content);
  entries.set(release.assets[1].browser_download_url, () => new Response(content));
  entries.set(stable('integrated', 'user'), () => new Response(content));
  assert.equal((await send('/download/ocs.user.js')).status, 503);
});

function deployed(t, id) {
  const sample = fixture(id, pinned[id].version, accelerated);
  const state = setup(t, sample);
  const old = pinned[id];
  const files = new Map();
  pinned[id] = { ...old };
  t.after(() => {
    pinned[id] = old;
  });
  for (const [type, bytes] of Object.entries(sample.contents)) {
    pinned[id][type] = { sha256: sha(bytes), size: bytes.length };
    files.set(origin + bundledPath(id, type), bytes);
  }
  const hits = [];
  state.env.ASSETS.fetch = async (url, init) => {
    const method = init?.method || 'GET';
    hits.push({ url, method });
    const bytes = files.get(url);
    if (!bytes) return new Response(null, { status: 404 });
    return new Response(method === 'HEAD' ? null : bytes, {
      headers: { 'Content-Length': String(bytes.length) },
    });
  };
  return { ...state, files, hits };
}
for (const id of ['integrated', 'companion']) {
  for (const kind of ['meta', 'user']) {
    test(id + ' ' + kind + ' survives a cold POP with GitHub and cache storage unavailable', async (t) => {
      const { send, entries, fake, contents, hits, requests } = deployed(t, id);
      entries.clear();
      fake.default.match = async () => {
        throw Error('cache unavailable');
      };
      fake.default.put = async () => {
        throw Error('cache unavailable');
      };
      const path = '/download/' + file(id, kind);
      const head = await send(path, { method: 'HEAD' });
      assert.equal(head.status, 200);
      assert.equal(head.headers.get('Content-Length'), String(contents[kind].length));
      assert.equal(head.body, null);
      assert.deepEqual(
        hits.map((x) => x.method),
        ['HEAD'],
      );
      const response = await send(path + '?v=other', {
        headers: { Cookie: 'private', Authorization: 'private' },
      });
      assert.equal(response.headers.get('X-OCS-Cache'), 'BUNDLE');
      assert.equal(response.headers.get('X-OCS-SHA256'), sha(contents[kind]));
      assert.equal(response.headers.get('X-OCS-Version'), pinned[id].version);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), contents[kind]);
      assert.ok(hits.every((x) => x.url === origin + bundledPath(id, kind)));
      assert.ok(requests.every((x) => x === stable(id, 'meta')));
      assert.equal((await send(bundledPath(id, kind))).status, 404);
      assert.equal(
        (await send(path, { headers: { 'If-None-Match': head.headers.get('ETag') } })).status,
        304,
      );
    });
  }
  test(id + ' bundled content is never relabelled as a new version', async (t) => {
    const { entries, send, store, hits } = deployed(t, id);
    const changed = fixture(id, '9.8.8', accelerated);
    const { api } = changed;
    entries.clear();
    entries.set(stable(id, 'meta'), () => new Response(changed.contents.meta));
    entries.set(api, () => Response.json(changed.release));
    const meta = await send('/download/' + file(id, 'meta'));
    assert.equal(meta.headers.get('X-OCS-Version'), '9.8.8');
    assert.equal(store.size, 2);
    const path = '/download/' + file(id, 'user');
    assert.equal((await send(path)).status, 503);
    assert.equal((await send(path, { method: 'HEAD' })).status, 503);
    assert.equal(hits.length, 0);
  });
  test(id + ' missing or corrupt bundle does not grant a successful download', async (t) => {
    const { send, files, entries, contents } = deployed(t, id);
    const path = '/download/' + file(id, 'user');
    const key = origin + bundledPath(id, 'user');
    const bad = Buffer.from(contents.user);
    bad[bad.length - 1] ^= 1;
    files.set(key, bad);
    entries.clear();
    assert.equal((await send(path)).status, 503);
    files.delete(key);
    assert.equal((await send(path, { method: 'HEAD' })).status, 503);
    entries.set(stable(id, 'user'), () => new Response(contents.user));
    const fallback = await send(path);
    assert.equal(fallback.status, 200);
    assert.equal(fallback.headers.get('X-OCS-Cache'), 'MISS');
    assert.deepEqual(Buffer.from(await fallback.arrayBuffer()), contents.user);
  });
}
