// Same-origin delivery for the website and the two stable OCS Plus channels.
// No request headers, query string, cookies or request body reach GitHub.
import inlinePolicy from './.inline-policy.json' with { type: 'json' };
import {
  site,
  repo,
  pinned,
  types,
  editions,
  maxSize,
  semver,
  filename,
  tag,
  release,
  stable,
  compare,
  requireValid,
  validAsset,
  digest,
  metadata,
  readBytes,
  bundledPath,
  readGithub,
  fromRelease,
  verify,
} from './release.mjs';

const files = new Map();
for (const id of editions)
  for (const type of types) {
    files.set('/download/' + filename(id, type), { id, type });
  }
const refreshMs = 5 * 60 * 1000;
const cacheSeconds = 7 * 24 * 3600;
const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': `default-src 'none'; script-src 'self' '${inlinePolicy.script}'; style-src 'self' '${inlinePolicy.style}'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
};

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
async function discover(id, previous, observe) {
  const meta = await readGithub(stable(id, 'meta'), maxSize.meta, 4300);
  const version = metadata(meta, id);
  const direction = compare(version, previous.version);
  const hash = await digest(meta);
  requireValid(direction >= 0);
  if (direction === 0) {
    requireValid(hash === previous.meta.sha256);
    requireValid(previous.meta.size === meta.length);
    observe?.(meta);
    return previous;
  }
  const versionTag = tag(id, version);
  const body = await readGithub(
    'https://api.github.com/repos/' + repo + '/releases/tags/' + versionTag,
    384 * 1024,
    4300,
  );
  const next = fromRelease(id, version, JSON.parse(new TextDecoder().decode(body)));
  requireValid(next.meta.sha256 === hash && next.meta.size === meta.length);
  observe?.(meta);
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
        (data.version !== floor.version || data[type].sha256 === floor[type].sha256),
    )
  );
}
async function channel(id, ctx, waitForRefresh = false, observe) {
  const key = cacheKey('channel/' + id + '/' + pinned[id].version);
  const cached = await hit(key);
  const record = cached ? await cached.json().catch(() => null) : null;
  const known = usable(record?.data, id) ? record.data : null;
  if (known && Date.now() - record.checked < (record.retry ? 60000 : refreshMs)) return known;
  async function refresh() {
    let data = known || pinned[id];
    let retry = false;
    try {
      data = await discover(id, data, observe);
    } catch {
      // Back off for a minute and retain the previously verified pointer.
      retry = true;
    }
    put(
      ctx,
      key,
      Response.json(
        { checked: Date.now(), retry, data },
        { headers: { 'Cache-Control': 'public, max-age=' + cacheSeconds } },
      ),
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
async function getFile(id, type, manifest, ctx, env, observedMeta, headOnly) {
  const expected = manifest[type];
  // Only immutable, verified bytes ever enter the cache. A newly published
  // version therefore cannot accidentally reuse the previous script.
  const key = cacheKey('blob/' + expected.sha256 + '/' + filename(id, type));
  const cached = await hit(key);
  if (cached && cached.status === 200 && cached.headers.get('X-OCS-SHA256') === expected.sha256) {
    return { body: cached.body, source: 'HIT' };
  }
  // The binding belongs to this exact deployment. Never return a pinned copy under
  // the name or headers of a newer release discovered between deployments.
  const shipped = pinned[id];
  if (manifest.version === shipped.version && expected.sha256 === shipped[type].sha256) {
    try {
      const url = site + bundledPath(id, type);
      if (headOnly) {
        // Deployment verified these exact bytes under a content-addressed name.
        // A manifest alone is not proof that this deployment actually has them.
        const proof = await env.ASSETS.fetch(url, { method: 'HEAD' });
        await proof.body?.cancel();
        if (proof.status === 200 && proof.headers.get('Content-Length') === String(expected.size))
          return { body: null, source: 'BUNDLE' };
      }
      const asset = await env.ASSETS.fetch(url);
      if (asset.status === 200) {
        const bytes = await readBytes(asset, expected.size);
        await verify(bytes, id, type, manifest);
        return { body: bytes, source: 'BUNDLE' };
      }
      await asset.body?.cancel();
    } catch {
      /* Preserve the verified upstream fallback on a binding failure. */
    }
  }
  // During discovery we already obtained the exact metadata bytes. They remain
  // scoped to this one request, including while caches are temporarily offline.
  const found = type === 'meta' && observedMeta;
  for (const path of found ? [null] : [release(id, manifest.version, type), stable(id, type)]) {
    try {
      const bytes = found || (await readGithub(path, expected.size));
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
        }),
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
async function download(request, env, ctx, { id, type }) {
  // Managers may check only once a day. A check after the refresh interval
  // must see the new tag on its first visit, even at a quiet edge.
  let observedMeta;
  const manifest = await channel(
    id,
    ctx,
    type === 'meta',
    type === 'meta'
      ? (bytes) => {
          observedMeta = bytes;
        }
      : undefined,
  );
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
  const { body, source } = await getFile(
    id,
    type,
    manifest,
    ctx,
    env,
    observedMeta,
    request.method === 'HEAD',
  );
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
    }),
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
      if (file) return await download(request, env, ctx, file);
      if (url.pathname.startsWith('/_verified/')) return problem(request, 404, 'Not found');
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
        { 'Retry-After': '60' },
      );
    }
  },
};
