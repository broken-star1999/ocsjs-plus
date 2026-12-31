// Check the public service from a clean client. No credentials or test endpoints on the Worker.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import {
  site,
  pinned,
  editions,
  filename,
  semver,
  compare,
  metadata,
  verify,
  bundledPath,
} from './release.mjs';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const staged = (file) => readFileSync(new URL('../.public/' + file, import.meta.url));

export async function checkSite(request = fetch) {
  const get = async (path, status = 200, init = {}) => {
    const response = await request(site + path, {
      ...init,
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
    const body = Buffer.from(await res.arrayBuffer());
    if (hash(body) !== expected) throw Error(name + ' not in sync');
    if (name.endsWith('.html')) {
      const csp = res.headers.get('content-security-policy') || '';
      if (csp.includes("'unsafe-inline'")) throw Error('Unexpected inline policy');
      for (const [tag, src] of [
        ['script', 'theme.js'],
        ['style', 'style.css'],
      ]) {
        const digest = createHash('sha256').update(staged(src)).digest('base64');
        if (
          !csp
            .split(';')
            .some((rule) => rule.trim().startsWith(tag + '-src ') && rule.includes("'sha256-" + digest + "'"))
        )
          throw Error('Missing ' + tag + ' policy in ' + name);
      }
    }
  };
  await Promise.all([asset('index.html', '/'), asset('install.html'), asset('404.html', '/404.html', 404)]);
  await Promise.all(
    [
      'app.js',
      'style.css',
      'theme.js',
      'landscape.js',
      'assets/favicon.svg',
      'assets/study.png',
      'robots.txt',
      'sitemap.xml',
    ].map((name) => asset(name)),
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
    const url = '/download/' + filename(id, 'user');
    const head = await get(url, 200, { method: 'HEAD' });
    if (
      head.headers.get('x-ocs-version') !== version ||
      head.headers.get('x-ocs-sha256') !== data.user.sha256
    )
      throw Error(id + ' HEAD not ready');
    await get(url, 304, { headers: { 'If-None-Match': '"' + data.user.sha256 + '"' } });
    await get(bundledPath(id, 'user'), 404);
    console.log('Verified ' + id + ' ' + version + ' (metadata and userscript).');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await checkSite();
