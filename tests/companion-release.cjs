const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.resolve(root, 'scripts', process.env.BUILD_PATH || '../dist');
const prefix = 'ocs-plus-companion';
const meta = prefix + '.meta.js';
const script = prefix + '.user.js';
const header = fs.readFileSync(path.join(output, meta), 'utf8');
const bundle = fs.readFileSync(path.join(output, script), 'utf8');
assert.ok(bundle.startsWith(header), 'installer and update metadata must agree');

const channel = 'https://ocs.brokenstar.cn.eu.org/download/';
assert.equal(header.match(/^\/\/ @updateURL\s+(\S+)/m)?.[1], channel + meta);
assert.equal(header.match(/^\/\/ @downloadURL\s+(\S+)/m)?.[1], channel + script);

// Exercise the real publisher against a local bare repository.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ocs-companion-release-'));
const remote = path.join(temp, 'remote.git');
const source = path.join(temp, 'source');
const assets = path.join(temp, 'assets');
const ref = 'refs/heads/companion-dist';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
function publish(version, extra = '', sourceHeader = header) {
	const next = sourceHeader.replace(/^(\/\/ @version\s+)\S+/m, (_, label) => label + version);
	fs.writeFileSync(path.join(assets, meta), next);
	fs.writeFileSync(path.join(assets, script), next + bundle.slice(header.length) + extra);
	return spawnSync(process.execPath, [path.join(root, 'scripts/publish-companion-channel.js'), assets], {
		cwd: source,
		env: { ...process.env, RELEASE_TAG: 'companion-v' + version },
		encoding: 'utf8'
	});
}
function succeeds(result) {
	assert.equal(result.status, 0, result.stderr);
}
try {
	fs.mkdirSync(assets);
	git(temp, 'init', '--quiet', '--bare', remote);
	git(temp, 'init', '--quiet', source);
	git(source, 'config', 'user.name', 'Fixture');
	git(source, 'config', 'user.email', 'fixture@example.invalid');
	git(source, 'remote', 'add', 'origin', remote);
	git(source, 'commit', '--allow-empty', '-m', 'fixture');
	succeeds(publish('1.0.0'));
	const first = git(remote, 'rev-parse', ref);
	succeeds(publish('1.0.0'));
	assert.equal(git(remote, 'rev-parse', ref), first);
	succeeds(publish('1.1.0'));
	const latest = git(remote, 'rev-parse', ref);
	assert.notEqual(latest, first);
	assert.equal(git(remote, 'rev-parse', ref + '^'), first);
	for (const file of [meta, script]) {
		const bytes = execFileSync('git', ['-C', remote, 'show', ref + ':' + file]);
		assert.deepEqual(bytes, fs.readFileSync(path.join(assets, file)));
	}
	succeeds(publish('1.0.0'));
	assert.notEqual(publish('1.1.0', '\n// changed bytes').status, 0);
	assert.notEqual(publish('1.2.0', '', header.replace(channel + meta, 'https://example.invalid/' + meta)).status, 0);
	assert.notEqual(publish('1.2.0-beta.1').status, 0);
	assert.equal(git(remote, 'rev-parse', ref), latest);
	assert.equal(git(remote, 'for-each-ref', '--format=%(refname)'), ref);
	console.log(
		'Companion channel passed first publish, upgrade, retry, older release, version collision and prerelease checks.'
	);
} finally {
	fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
