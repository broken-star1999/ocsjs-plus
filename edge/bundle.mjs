// Fetch fixed release artifacts before deployment. Only validated bytes are staged.
// Locally cached copies are never used until checked against the current pinned channel.
import { mkdirSync, writeFileSync, readFileSync, readdirSync, lstatSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  pinned,
  editions,
  types,
  filename,
  release,
  stable,
  verify,
  validAsset,
  bundledPath,
  readGithub,
  requireValid,
} from './release.mjs';

const target = fileURLToPath(new URL('../.public/', import.meta.url));
const binary = /^[a-f0-9]{64}\.bin$/;
export function listCopies(root) {
  const dir = join(root, '_verified');
  try {
    if (!lstatSync(dir).isDirectory()) throw Error('Expected a regular staging directory');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const files = readdirSync(dir, { withFileTypes: true });
  for (const file of files) {
    if (!file.isFile() || !binary.test(file.name)) throw Error('Unexpected entry in verified downloads');
  }
  return files.map((file) => join(dir, file.name));
}

async function prepare(id, type, manifest, root, read, pause) {
  const file = manifest[type];
  requireValid(validAsset(file, type));
  const path = join(root, bundledPath(id, type, manifest));
  const check = (bytes) => verify(bytes, id, type, manifest);
  try {
    const bytes = readFileSync(path);
    await check(bytes);
    return { path, bytes, cached: true };
  } catch {
    /* Missing or invalid local file. Use the reviewed release. */
  }
  const sources = [release(id, manifest.version, type), stable(id, type)];
  for (const delay of [0, 1500, 4000]) {
    if (delay) await pause(delay);
    for (const source of sources) {
      try {
        const bytes = await read(source, file.size, 20000);
        await check(bytes);
        return { path, bytes, cached: false };
      } catch {
        /* Retry only the same release and digest. */
      }
    }
  }
  throw Error('No verified release file for ' + filename(id, type) + ' ' + manifest.version);
}

export async function bundleDownloads({
  root = target,
  channels = pinned,
  read = readGithub,
  pause = sleep,
} = {}) {
  root = resolve(root);
  const existing = listCopies(root);
  const prepared = await Promise.all(
    editions.flatMap((id) => types.map((type) => prepare(id, type, channels[id], root, read, pause))),
  );
  const keep = new Set(prepared.map(({ path }) => path));
  requireValid(keep.size === editions.length * types.length);
  mkdirSync(join(root, '_verified'), { recursive: true });
  for (const { path, bytes, cached } of prepared)
    if (!cached) {
      // Never overwrite through a link left in a local staging directory.
      if (existing.includes(path)) unlinkSync(path);
      writeFileSync(path, bytes, { flag: 'wx' });
    }
  for (const path of existing) if (!keep.has(path)) unlinkSync(path);
  requireValid(listCopies(root).length === keep.size);
  for (const id of editions)
    for (const type of types) {
      const bytes = readFileSync(join(root, bundledPath(id, type, channels[id])));
      await verify(bytes, id, type, channels[id]);
    }
  console.log(
    'Staged ' +
      keep.size +
      ' verified stable downloads (' +
      prepared.reduce((s, v) => s + v.bytes.length, 0) +
      ' bytes).',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await bundleDownloads();
