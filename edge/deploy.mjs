// Production only. Version uploads stage code and assets together without modifying DNS or routes.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { repo } from './release.mjs';
import { bundleDownloads } from './bundle.mjs';
import { checkSite } from './probe.mjs';

const config = fileURLToPath(new URL('./wrangler.json', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const name = 'ocs-plus-site';
const branch = 'gh-pages';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function cli(args, options = {}) {
  return execFileSync(process.execPath, [wrangler, ...args, '--config', config], {
    encoding: 'utf8',
    stdio: ['ignore', 'inherit', 'inherit'],
    timeout: 180000,
    ...options,
  });
}
function current() {
  const raw = cli(['deployments', 'status', '--json'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const { versions } = JSON.parse(raw);
  if (versions?.length !== 1 || versions[0].percentage !== 100 || !uuid.test(versions[0].version_id))
    throw Error('Expected one production version serving all traffic');
  return versions[0].version_id;
}
function upload(sha) {
  const dir = mkdtempSync(join(tmpdir(), 'ocs-upload-'));
  const file = join(dir, 'version.ndjson');
  try {
    cli(['versions', 'upload', '--message', 'gh-pages ' + sha], {
      env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: file },
    });
    const frames = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    const entry = frames.find((item) => item.type === 'version-upload' && item.worker_name === name);
    if (!uuid.test(entry?.version_id)) throw Error('Missing uploaded version for ' + name);
    return entry.version_id;
  } finally {
    rmSync(file, { force: true });
    rmdirSync(dir);
  }
}
function deploy(id, message) {
  cli(['versions', 'deploy', id + '@100%', '--message', message, '--yes']);
}
function isHead(sha) {
  const ref = execFileSync(
    'git',
    ['ls-remote', '--exit-code', 'https://github.com/' + repo + '.git', 'refs/heads/' + branch],
    {
      encoding: 'utf8',
      timeout: 30000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    },
  );
  return ref.split(/\s/)[0] === sha;
}

export async function rollout(sha, ops = { current, upload, deploy, isHead, probe: checkSite, sleep }) {
  if (!ops.isHead(sha)) return console.log('A newer commit is pending. Skipping this build.');
  const previous = ops.current();
  const candidate = ops.upload(sha);
  if (!ops.isHead(sha)) return console.log('A new commit arrived during upload. Skipping activation.');
  if (ops.current() !== previous) throw Error('Production moved during upload');
  try {
    ops.deploy(candidate, 'gh-pages ' + sha);
    // Allow a short mixed-version window while static assets propagate.
    for (const delay of [0, 3000, 6000, 12000, 24000, 30000, 30000]) {
      if (delay) await ops.sleep(delay);
      try {
        await ops.probe();
        console.log('Production checks passed for ' + sha);
        return;
      } catch (err) {
        console.warn('Production check: ' + err.message);
      }
    }
    throw Error('Public verification failed');
  } catch (err) {
    // Do not undo a newer deployment, including a manual recovery by the operator.
    if (ops.current() === candidate) {
      ops.deploy(previous, 'Restore last version after failed check for ' + sha);
      if (ops.current() !== previous) throw Error('Could not confirm rollback', { cause: err });
      console.error('Previous production version restored.');
    }
    throw err;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { WORKERS_CI_BRANCH, WORKERS_CI_COMMIT_SHA: sha } = process.env;
  if (
    WORKERS_CI_BRANCH !== branch ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== sha
  )
    throw Error('Deployment requires the matching gh-pages commit on Workers Builds');
  const settings = JSON.parse(readFileSync(config, 'utf8'));
  if (
    settings.name !== name ||
    settings.workers_dev !== false ||
    settings.preview_urls !== false ||
    settings.routes ||
    settings.route
  )
    throw Error('Unexpected production settings');
  if (!settings.assets?.run_worker_first?.includes('/_verified/*')) throw Error('Bundle protection required');
  await bundleDownloads();
  execFileSync(process.execPath, [fileURLToPath(new URL('./offline.mjs', import.meta.url))], {
    stdio: 'inherit',
  });
  await rollout(sha);
}
