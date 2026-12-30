// Check the public service from a clean client. No credentials or test endpoints on the Worker.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { site, pinned, editions, filename, semver, compare, metadata, verify } from './release.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const staged = (file) => readFileSync(new URL('../.public/' + file, import.meta.url));

export async function checkSite(request = fetch) {
  const get = async (path, status = 200) => {
    const response = await request(site + path, {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (response.status !== status) throw Error(path + ': HTTP ' + response.status);
    return response;
  };
  const asset = async (name, path = '/' + name, status = 200) => {
    const expected = hash(staged(name));
    const res = await get(path + '?v=' + expected.slice(0, 12), status);
    if (hash(Buffer.from(await res.arrayBuffer())) !== expected) throw Error(name + ' not in sync');
  };
  await Promise.all([asset('index.html', '/'), asset('install.html'), asset('404.html', '/404.html', 404)]);
  await Promise.all(
    ['app.js', 'style.css', 'theme.js', 'landscape.js', 'assets/favicon.svg', 'assets/study.png'].map(
      (name) => asset(name),
    ),
  );

  const versions = await (await get('/api/releases.json')).json();
  for (const id of editions) {
    const floor = pinned[id];
    const version = versions[id]?.version;
    if (!semver.test(version) || compare(version, floor.version) < 0)
      throw Error(id + ' API behind the build');
    const data = { version };
    for (const type of ['meta', 'user']) {
      const path = '/download/' + filename(id, type);
      const res = await get(path);
      const bytes = Buffer.from(await res.arrayBuffer());
      const digest = hash(bytes);
      if (
        res.headers.get('x-ocs-version') !== version ||
        res.headers.get('x-ocs-sha256') !== digest ||
        !res.headers.get('content-type')?.includes('javascript')
      )
        throw Error(path + ' version or hash mismatch');
      // The edge can already have advanced to a newer stable release between builds.
      if (type === 'meta' && metadata(bytes, id) !== version) throw Error(id + ' unexpected script identity');
      data[type] = { sha256: digest, size: bytes.length };
      await verify(bytes, id, type, version === floor.version ? floor : data);
    }
    console.log('Verified ' + id + ' ' + version + ' (metadata and userscript).');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await checkSite();
