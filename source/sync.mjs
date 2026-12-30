// Refresh the two fallback pins as one transaction. Only the terminal command writes files.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {
  repo,
  types,
  pinned,
  maxSize,
  filename,
  tag,
  release,
  compare,
  metadata,
  readGithub,
  fromRelease,
  verify,
  semver,
} from '../edge/release.mjs';

const dist = 'https://raw.githubusercontent.com/' + repo + '/';
function api(path) {
  // Only gh reads the local login / job token. Anonymous asset fetches never receive credentials.
  const body = execFileSync('gh', ['api', 'repos/' + repo + path], {
    encoding: 'utf8',
    timeout: 30000,
    maxBuffer: 1024 * 1024,
  });
  return JSON.parse(body);
}

export async function resolveChannel(id, previous, request = api, read = readGithub) {
  let version, info, commit, distMeta;
  if (id === 'integrated') {
    info = await request('/releases/latest');
    if (typeof info.tag_name !== 'string' || !info.tag_name.startsWith('v'))
      throw Error('Latest must be the integrated release');
    version = info.tag_name.slice(1);
  } else if (id === 'companion') {
    // An immutable commit avoids mixing cached raw files from two releases.
    commit = (await request('/git/ref/heads/companion-dist')).object?.sha;
    if (!/^[0-9a-f]{40}$/.test(commit)) throw Error('Invalid companion-dist commit');
    distMeta = await read(dist + commit + '/' + filename(id, 'meta'), maxSize.meta, 30000);
    version = metadata(distMeta, id);
    info = await request('/releases/tags/' + tag(id, version));
  } else throw Error('Unknown edition');

  if (!semver.test(version) || !semver.test(previous.version) || compare(version, previous.version) < 0)
    throw Error(id + ' is not a stable forward update');
  const data = fromRelease(id, version, info);
  if (data.name !== previous.name || !info.published_at) throw Error('Invalid release identity or date');
  for (const type of types) {
    const { size, sha256 } = data[type];
    if (version === previous.version && (previous[type].sha256 !== sha256 || previous[type].size !== size))
      throw Error(id + ' changed bytes without a version bump');
    const bytes = await read(release(id, version, type), size, 45000);
    await verify(bytes, id, type, data);
    if (commit) {
      const copy =
        type === 'meta' ? distMeta : await read(dist + commit + '/' + filename(id, type), size, 45000);
      await verify(copy, id, type, data);
    }
  }
  return data;
}

export async function reconcile(previous, resolve = resolveChannel) {
  const result = {};
  for (const id of ['integrated', 'companion']) {
    const { version, date, name, meta, user } = await resolve(id, previous[id]);
    result[id] = { version, date, name, meta, user };
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const next = await reconcile(pinned);
  for (const id of Object.keys(next)) console.log(id, pinned[id].version, '->', next[id].version);
  if (process.argv.includes('--write')) {
    writeFileSync(new URL('../channels.json', import.meta.url), JSON.stringify(next, null, 2) + '\n');
  }
}
