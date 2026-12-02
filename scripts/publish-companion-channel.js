// Advance the stable userscript URLs using the two files from the published GitHub Release.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const semver = require('semver');
const { repository } = require('../packages/scripts/src/config/plus-repository.json');

const branch = 'refs/heads/companion-dist';
const script = 'ocs-plus-companion.user.js';
const meta = 'ocs-plus-companion.meta.js';

function git(cwd, args, input) {
	return execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd, input, encoding: 'utf8' }).trim();
}

function publish(assets) {
	const root = process.cwd();
	const tag = process.env.RELEASE_TAG || '';
	const version = semver.valid(tag.replace(/^companion-v/, ''));
	if (!version || semver.prerelease(version) || tag !== 'companion-v' + version) {
		throw new Error('更新通道需要与搭档版本一致的正式标签');
	}
	const header = fs.readFileSync(path.join(assets, meta), 'utf8');
	const installer = fs.readFileSync(path.join(assets, script));
	const field = (text, name) => text.match(new RegExp('^// @' + name + '[ \\t]+(\\S+)', 'm'))?.[1];
	const url = 'https://raw.githubusercontent.com/' + repository + '/companion-dist/';
	if (
		field(header, 'version') !== version ||
		field(header, 'namespace') !== 'https://github.com/' + repository + '/companion' ||
		field(header, 'updateURL') !== url + meta ||
		field(header, 'downloadURL') !== url + script ||
		!header.trimEnd().endsWith('// ==/UserScript==') ||
		!installer.subarray(0, Buffer.byteLength(header)).equals(Buffer.from(header)) ||
		installer.length <= Buffer.byteLength(header)
	) {
		throw new Error('搭档发布附件的脚本头、版本或更新地址不一致');
	}

	const existing = git(root, ['ls-remote', '--heads', 'origin', branch]);
	let base;
	if (existing) {
		git(root, ['fetch', '--no-tags', 'origin', branch]);
		base = git(root, ['rev-parse', 'FETCH_HEAD']);
		const previous = field(git(root, ['show', base + ':' + meta]), 'version');
		if (semver.gt(previous, version)) {
			console.log('更新通道已提供更高的版本 ' + previous);
			return;
		}
	} else {
		// The distribution branch starts with an empty tree, separate from the source history.
		const emptyTree = git(root, ['mktree'], '');
		base = git(root, ['commit-tree', emptyTree, '-m', 'Initialize companion distribution']);
	}

	const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ocs-companion-dist-'));
	const checkout = path.join(temp, 'channel');
	try {
		git(root, ['worktree', 'add', '--detach', checkout, base]);
		const oldMeta = path.join(checkout, meta);
		if (existing && field(fs.readFileSync(oldMeta, 'utf8'), 'version') === version) {
			if (
				fs.readFileSync(oldMeta, 'utf8') !== header ||
				!fs.readFileSync(path.join(checkout, script)).equals(installer)
			) {
				throw new Error('已发布的同版本附件内容不同，请使用新版本号');
			}
			console.log('更新通道已包含 ' + tag);
			return;
		}
		fs.writeFileSync(oldMeta, header);
		fs.writeFileSync(path.join(checkout, script), installer);
		git(checkout, ['add', '--', meta, script]);
		git(checkout, ['commit', '-m', 'Publish ' + tag]);
		// Non-fast-forward pushes fail if another publisher updated the channel in the meantime.
		git(checkout, ['push', 'origin', 'HEAD:' + branch]);
	} finally {
		if (fs.existsSync(checkout)) git(root, ['worktree', 'remove', '--force', checkout]);
		fs.rmdirSync(temp);
	}
}

publish(path.resolve(process.argv[2]));
