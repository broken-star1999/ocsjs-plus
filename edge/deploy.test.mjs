import test from 'node:test';
import assert from 'node:assert/strict';
import { rollout } from './deploy.mjs';

function service() {
  let live = 'known-good';
  const log = [];
  const ops = {
    isHead: () => true,
    current: () => live,
    upload: () => {
      log.push('upload');
      return 'candidate';
    },
    deploy: (id) => {
      live = id;
      log.push('deploy ' + id);
    },
    probe: async () => {
      log.push('check');
    },
    sleep: async () => {},
  };
  return { log, ops };
}

test('a stale branch cannot deploy', async () => {
  const { ops, log } = service();
  ops.isHead = () => false;
  await rollout('test', ops);
  assert.deepEqual(log, []);
});
test('a new push during the upload cancels activation', async () => {
  const { ops, log } = service();
  ops.isHead = () => log.length === 0;
  await rollout('test', ops);
  assert.deepEqual(log, ['upload']);
  assert.equal(ops.current(), 'known-good');
});
test('a production change during the upload must never be overwritten', async () => {
  const { ops, log } = service();
  ops.upload = () => {
    ops.deploy('manual');
    return 'candidate';
  };
  await assert.rejects(rollout('test', ops), /Production moved/);
  assert.deepEqual(log, ['deploy manual']);
  assert.equal(ops.current(), 'manual');
});
test('a failed upload cannot replace the current version', async () => {
  const { ops } = service();
  ops.upload = () => {
    throw Error('upload failed');
  };
  await assert.rejects(rollout('test', ops), /upload failed/);
  assert.equal(ops.current(), 'known-good');
});
test('a successful verified rollout keeps the candidate', async () => {
  const { ops, log } = service();
  await rollout('test', ops);
  assert.deepEqual(log, ['upload', 'deploy candidate', 'check']);
});
test('allow an edge to finish propagating before making a decision', async () => {
  const { ops } = service();
  let checks = 0;
  ops.probe = async () => {
    if (++checks < 3) throw Error('old fragment');
  };
  await rollout('test', ops);
  assert.equal(ops.current(), 'candidate');
  assert.equal(checks, 3);
});
test('persistent probe failure restores the previous active version', async () => {
  const { ops, log } = service();
  ops.probe = async () => {
    throw Error('hash mismatch');
  };
  await assert.rejects(rollout('test', ops), /verification/);
  assert.equal(ops.current(), 'known-good');
  assert.deepEqual(log, ['upload', 'deploy candidate', 'deploy known-good']);
});
test('deployment command can fail after activation', async () => {
  const { ops } = service(),
    activate = ops.deploy;
  ops.deploy = (id) => {
    activate(id);
    if (id === 'candidate') throw Error('timeout');
  };
  await assert.rejects(rollout('test', ops), /timeout/);
  assert.equal(ops.current(), 'known-good');
});
test('never roll back a separate deployment', async () => {
  const { ops } = service();
  ops.probe = async () => {
    ops.deploy('newer');
    throw Error('another deployment');
  };
  await assert.rejects(rollout('test', ops), /verification/);
  assert.equal(ops.current(), 'newer');
});
