// Shared by the edge Worker and the GitHub release sync. Only trusted, fixed GitHub paths are used.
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
const types = ['user', 'meta'];
const maxSize = { user: 5 * 1024 * 1024, meta: 32 * 1024 };
const semver = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const hex = /^[a-f0-9]{64}$/;

// Only the pinned manifest can select a staged binary. No client string enters this path.
function bundledPath(id, type, manifest = pinned[id]) {
  const hash = manifest[type].sha256;
  requireValid(hex.test(hash));
  return '/_verified/' + hash + '.bin';
}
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
      (meta === edge + filename(id, 'meta') && user === edge + filename(id, 'user')),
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

// A release must have exactly one asset of each expected kind at the canonical tag URL.
function fromRelease(id, version, info) {
  requireValid(semver.test(version));
  const versionTag = tag(id, version);
  requireValid(
    info.tag_name === versionTag &&
      info.draft === false &&
      info.prerelease === false &&
      Array.isArray(info.assets),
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
  requireValid(next.user.size > next.meta.size);
  return next;
}

async function verify(bytes, id, type, manifest) {
  const file = manifest[type];
  requireValid(bytes.length === file.size && (await digest(bytes)) === file.sha256);
  const header = bytes.subarray(0, manifest.meta.size);
  if (type === 'user') requireValid((await digest(header)) === manifest.meta.sha256);
  requireValid(metadata(header, id) === manifest.version);
}

export {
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
  bundledPath,
  readBytes,
  metadata,
  readGithub,
  fromRelease,
  verify,
};
