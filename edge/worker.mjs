// Same-origin delivery for the website and the two stable OCS Plus channels.
// No request headers, query string, cookies or request body reach GitHub.
import pinned from '../channels.json' with { type: 'json' };

const site = 'https://ocs.brokenstar.cn.eu.org';
const repo = 'broken-star1999/ocsjs-plus';
const github = 'https://github.com/' + repo;
const destinations = new Set([
  'github.com',
  'api.github.com',
  'raw.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
]);
const editions = Object.keys(pinned);
const files = new Map();
const types = ['user', 'meta'];
for (const id of editions)
  for (const type of types) {
    files.set('/download/' + filename(id, type), { id, type });
  }
const maxSize = { user: 5 * 1024 * 1024, meta: 32 * 1024 };
const semver = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const hex = /^[a-f0-9]{64}$/;
const refreshMs = 5 * 60 * 1000;
const cacheSeconds = 7 * 24 * 3600;
const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

function filename(id, type) {
  return pinned[id].name + '.' + type + '.js';
}
function tag(id, version) {
  return (id === 'integrated' ? 'v' : 'companion-v') + version;
}
function release(id, version, type) {
  return github + '/releases/download/' + tag(id, version) + '/' + filename(id, type);
}
function stable(id, type) {
  const base =
    id === 'integrated'
      ? github + '/releases/latest/download/'
      : 'https://raw.githubusercontent.com/' + repo + '/companion-dist/';
  return base + filename(id, type);
}
function compare(a, b) {
  const right = b.split('.');
  for (const [i, n] of a.split('.').entries())
    if (Number(n) !== Number(right[i])) return Number(n) - Number(right[i]);
  return 0;
}
function requireValid(test) {
  if (!test) throw Error('Invalid release');
}
function validAsset(asset, kind) {
  return (
    asset &&
    Number.isSafeInteger(asset.size) &&
    asset.size > 0 &&
    asset.size <= maxSize[kind] &&
    typeof asset.sha256 === 'string' &&
    hex.test(asset.sha256)
  );
}
async function digest(bytes) {
  const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(sha, (n) => n.toString(16).padStart(2, '0')).join('');
}
const decoder = new TextDecoder('utf-8', { fatal: true });
function metadata(bytes, id) {
  const data = decoder.decode(bytes).trimEnd();
  requireValid(data.startsWith('// ==UserScript==') && data.endsWith('// ==/UserScript=='));
  function field(key) {
    const found = [...data.matchAll(new RegExp('^//[ \\t]+@' + key + '[ \\t]+([^\\r\\n]+)', 'gm'))];
    requireValid(found.length === 1);
    return found[0][1].trim();
  }
  const version = field('version');
  requireValid(semver.test(version));
  requireValid(field('namespace') === github + (id === 'companion' ? '/companion' : ''));
  // These URLs describe the client update channel, never the origin we fetch.
  // Accept only a complete legacy or accelerated pair for this exact edition.
  const meta = field('updateURL');
  const user = field('downloadURL');
  const edge = site + '/download/';
  requireValid(
    (meta === stable(id, 'meta') && user === stable(id, 'user')) ||
      (meta === edge + filename(id, 'meta') && user === edge + filename(id, 'user'))
  );
  return version;
}

async function readBytes(response, limit) {
  if (!response.body) throw Error('Empty response');
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw Error('Oversized response');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  if (chunks.length === 1) return chunks[0];
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}

// Follow only GitHub's own HTTPS redirects. The caller chooses all starting URLs.
async function readGithub(source, limit, timeout = 8000) {
  let url = new URL(source);
  const signal = AbortSignal.timeout(timeout);
  for (let i = 0; i <= 4; i++) {
    if (
      !destinations.has(url.hostname) ||
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password
    )
      throw Error('Unexpected origin');
    const res = await fetch(url.href, {
      headers: {
        'User-Agent': 'OCS-Plus-Distribution/1.0',
        Accept: url.hostname === 'api.github.com' ? 'application/vnd.github+json' : '*/*',
      },
      redirect: 'manual',
      signal,
    });
    if (res.status === 200) return readBytes(res, limit);
    await res.body?.cancel();
    const dest = res.headers.get('Location');
    if (!dest || ![301, 302, 303, 307, 308].includes(res.status)) throw Error('Upstream unavailable');
    url = new URL(dest, url);
  }
  throw Error('Too many redirects');
}
function cacheKey(asset) {
  return new Request(site + '/.ocs-cache/v1/' + asset);
}
async function hit(key) {
  try {
    return await caches.default.match(key);
  } catch {
    return undefined;
  }
}
function put(ctx, key, value) {
  ctx.waitUntil(caches.default.put(key, value).catch(() => {}));
}

// The check for a new version is deliberately independent of the userscript
// bytes. A changed version must also have a matching non-prerelease GitHub
// Release for this edition, with authoritative digests for BOTH files.
async function discover(id, previous) {
  const meta = await readGithub(stable(id, 'meta'), maxSize.meta, 4300);
  const version = metadata(meta, id);
  const direction = compare(version, previous.version);
  const hash = await digest(meta);
  requireValid(direction >= 0);
  if (direction === 0) {
    requireValid(hash === previous.meta.sha256);
    return previous;
  }
  const versionTag = tag(id, version);
  const body = await readGithub(
    'https://api.github.com/repos/' + repo + '/releases/tags/' + versionTag,
    384 * 1024,
    4300
  );
  const info = JSON.parse(decoder.decode(body));
  requireValid(
    info.tag_name === versionTag &&
      info.draft === false &&
      info.prerelease === false &&
      Array.isArray(info.assets)
  );
  const next = {
    version,
    date: new Date(info.published_at).toISOString().slice(0, 10),
    name: pinned[id].name,
  };
  for (const type of types) {
    const items = info.assets.filter((a) => a.name === filename(id, type));
    requireValid(items.length === 1);
    const asset = items[0];
    requireValid(asset.state === 'uploaded' && asset.browser_download_url === release(id, version, type));
    requireValid(typeof asset.digest === 'string' && asset.digest.startsWith('sha256:'));
    next[type] = { sha256: asset.digest.slice(7), size: asset.size };
    requireValid(validAsset(next[type], type));
  }
  requireValid(next.meta.sha256 === hash && next.meta.size === meta.length && next.user.size > meta.length);
  return next;
}
function usable(data, id) {
  const floor = pinned[id];
  return (
    data &&
    data.name === floor.name &&
    typeof data.version === 'string' &&
    semver.test(data.version) &&
    compare(data.version, floor.version) >= 0 &&
    types.every(
      (type) =>
        validAsset(data[type], type) &&
        (data.version !== floor.version || data[type].sha256 === floor[type].sha256)
    )
  );
}
async function channel(id, ctx, waitForRefresh = false) {
  const key = cacheKey('channel/' + id + '/' + pinned[id].version);
  const cached = await hit(key);
  const record = cached ? await cached.json().catch(() => null) : null;
  const known = usable(record?.data, id) ? record.data : null;
  if (known && Date.now() - record.checked < (record.retry ? 60000 : refreshMs)) return known;
  async function refresh() {
    let data = known || pinned[id];
    let retry = false;
    try {
      data = await discover(id, data);
    } catch {
      // Back off for a minute and retain the previously verified pointer.
      retry = true;
    }
    put(
      ctx,
      key,
      Response.json(
        { checked: Date.now(), retry, data },
        { headers: { 'Cache-Control': 'public, max-age=' + cacheSeconds } }
      )
    );
    return data;
  }
  if (known && !waitForRefresh) {
    ctx.waitUntil(refresh());
    return known;
  }
  // Consult the official stable channel on a cold edge, with the pinned
  // pair of verified digests as a fallback if GitHub is unavailable.
  return refresh();
}
async function verify(bytes, id, type, manifest) {
  const file = manifest[type];
  requireValid(bytes.length === file.size && (await digest(bytes)) === file.sha256);
  const header = bytes.subarray(0, manifest.meta.size);
  if (type === 'user') requireValid((await digest(header)) === manifest.meta.sha256);
  requireValid(metadata(header, id) === manifest.version);
}
async function getFile(id, type, manifest, ctx) {
  const expected = manifest[type];
  // Only immutable, verified bytes ever enter the cache. A newly published
  // version therefore cannot accidentally reuse the previous script.
  const key = cacheKey('blob/' + expected.sha256 + '/' + filename(id, type));
  const cached = await hit(key);
  if (cached && cached.status === 200 && cached.headers.get('X-OCS-SHA256') === expected.sha256) {
    return { body: cached.body, source: 'HIT' };
  }
  for (const path of [release(id, manifest.version, type), stable(id, type)]) {
    try {
      const bytes = await readGithub(path, expected.size);
      await verify(bytes, id, type, manifest);
      put(
        ctx,
        key,
        new Response(bytes, {
          headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'public, max-age=' + cacheSeconds,
            'X-OCS-SHA256': expected.sha256,
          },
        })
      );
      return { body: bytes, source: 'MISS' };
    } catch {
      /* Try only the official stable URL for the same channel. */
    }
  }
  throw Error('No verified copy');
}

function problem(request, status, reason, extra = {}) {
  return new Response(request.method === 'HEAD' ? null : reason + '\n', {
    status,
    headers: {
      ...security,
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra,
    },
  });
}
async function download(request, ctx, { id, type }) {
  // Managers may check only once a day. A check after the refresh interval
  // must see the new tag on its first visit, even at a quiet edge.
  const manifest = await channel(id, ctx, type === 'meta');
  const expected = manifest[type];
  const etag = '"' + expected.sha256 + '"';
  const headers = {
    ...security,
    'Content-Type': 'application/javascript; charset=utf-8',
    'Cache-Control': 'public, max-age=60, must-revalidate',
    ETag: etag,
    'X-OCS-Version': manifest.version,
    'X-OCS-SHA256': expected.sha256,
  };
  // Cloudflare may weaken the validator when applying Brotli or gzip.
  const validators = request.headers.get('If-None-Match')?.split(',') || [];
  if (validators.some((v) => v.trim().replace(/^W\//, '') === etag)) {
    return new Response(null, { status: 304, headers });
  }
  const { body, source } = await getFile(id, type, manifest, ctx);
  headers['X-OCS-Cache'] = source;
  headers['Content-Length'] = String(expected.size);
  if (request.method === 'HEAD' && body instanceof ReadableStream) await body.cancel();
  return new Response(request.method === 'HEAD' ? null : body, { headers });
}
async function listVersions(request, ctx) {
  const results = await Promise.all(
    editions.map(async (id) => {
      const { version, date } = await channel(id, ctx);
      return [id, { version, date }];
    })
  );
  return new Response(request.method === 'HEAD' ? null : JSON.stringify(Object.fromEntries(results)), {
    headers: {
      ...security,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
    },
  });
}
async function page(request, env, path) {
  const match = path === '/' || path === '/index.html' || path === '/install.html';
  const filename = match ? (path === '/' ? '/index.html' : path) : '/404.html';
  const response = await env.ASSETS.fetch(site + filename);
  if (!response.ok) throw Error('Missing page');
  const headers = new Headers(security);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', match ? 'public, max-age=60, must-revalidate' : 'no-store');
  // 404.html is staged with a root base URL for this host. GitHub Pages uses
  // the repository prefix so deep error paths also retain working navigation.
  return new Response(request.method === 'HEAD' ? null : response.body, {
    status: match ? 200 : 404,
    headers,
  });
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname !== new URL(site).hostname && !['localhost', '127.0.0.1'].includes(url.hostname))
      return problem(request, 404, 'Unknown site');
    if (!['GET', 'HEAD'].includes(request.method))
      return problem(request, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    if (url.protocol === 'http:' && url.hostname === new URL(site).hostname) {
      return Response.redirect(site + url.pathname + url.search, 308);
    }
    try {
      const file = files.get(url.pathname);
      if (file) return await download(request, ctx, file);
      if (url.pathname === '/api/releases.json') return await listVersions(request, ctx);
      if (url.pathname.startsWith('/download/') || url.pathname.startsWith('/api/'))
        return problem(request, 404, 'Not found');
      if (url.pathname === '/install') return Response.redirect(site + '/install.html' + url.search, 308);
      if (url.pathname === '/favicon.ico') return Response.redirect(site + '/assets/favicon.svg', 302);
      return await page(request, env, url.pathname);
    } catch {
      return problem(
        request,
        503,
        'Temporarily unavailable. Use the GitHub download on the project website.',
        { 'Retry-After': '60' }
      );
    }
  },
};
