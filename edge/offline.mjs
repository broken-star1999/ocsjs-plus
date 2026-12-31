// Run in a separate Node process before activating a version. No external access.
// The normal public handler must be able to serve the pinned bytes, even on a
// cache miss when the origin and the cache-write path are both unavailable.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { site, pinned, editions, types, filename, bundledPath, verify } from './release.mjs';
import worker from './worker.mjs';

const copies = new Map();
for (const id of editions)
  for (const type of types) {
    const path = bundledPath(id, type);
    copies.set(site + path, readFileSync(new URL('../.public' + path, import.meta.url)));
  }
const env = {
  ASSETS: {
    async fetch(url, init) {
      const bytes = copies.get(url);
      return bytes
        ? new Response(init?.method === 'HEAD' ? null : bytes, {
            headers: { 'content-length': String(bytes.length) },
          })
        : new Response(null, { status: 404 });
    },
  },
};
const unavailable = async () => {
  throw Error('Simulated offline origin');
};
globalThis.fetch = unavailable;
globalThis.caches = { default: { match: unavailable, put: unavailable } };
const ctx = {
    waitUntil(task) {
      tasks.push(task);
    },
  },
  tasks = [];
for (const id of editions)
  for (const type of types) {
    const url = site + '/download/' + filename(id, type);
    for (const method of ['HEAD', 'GET']) {
      const response = await worker.fetch(new Request(url, { method }), env, ctx);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('X-OCS-Version'), pinned[id].version);
      assert.equal(response.headers.get('X-OCS-Cache'), 'BUNDLE');
      assert.equal(response.headers.get('X-OCS-SHA256'), pinned[id][type].sha256);
      assert.equal(response.headers.get('Content-Length'), String(pinned[id][type].size));
      if (method === 'GET') await verify(new Uint8Array(await response.arrayBuffer()), id, type, pinned[id]);
      else assert.equal(response.body, null);
    }
    assert.equal((await worker.fetch(new Request(site + bundledPath(id, type)), env, ctx)).status, 404);
  }
await Promise.all(tasks);
console.log('Verified four downloads on a cold edge with the upstream and cache unavailable.');
