import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, unlinkSync, rmdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUserScript, DEFAULT_METADATA, CreateOptions } from '../packages/utils/src/common/script.builder';
import {
	PLUS_REPOSITORY,
	PLUS_REPO_URL,
	PLUS_RELEASES_URL,
	PLUS_VERSION_URL,
	PLUS_RELEASE_API,
	createPlusUpdateChecks,
	getLatestPlusChangelog,
	getLatestPlusRelease,
	shouldNotifyPlusRelease
} from '../packages/scripts/src/utils/plus-update';

const version = '5.3.0';
const tag = 'v' + version;
const base = PLUS_RELEASES_URL + '/download/' + tag + '/';
const downloadUrl = base + 'ocs.user.js';
const versionFile = (value = version, namespace = PLUS_REPO_URL) =>
	['// ==UserScript==', '// @version\t\t' + value, '// @namespace\t' + namespace, '// ==/UserScript==', ''].join(
		'\r\n'
	);
const release = { tag_name: tag, draft: false, prerelease: false, body: 'Plus 更新说明' };

async function main() {
	assert.equal(PLUS_REPOSITORY, 'broken-star1999/ocsjs-plus');

	const requests: any[] = [];
	const metadata = { status: 200, responseText: versionFile() };
	const installer = { status: 200, responseHeaders: 'Content-Length: 100\r\n' };
	const changelog = { status: 403, responseText: JSON.stringify(release) };
	let failure = '';
	(globalThis as any).GM_xmlhttpRequest = (options: any) => {
		requests.push(options);
		queueMicrotask(() => {
			if (failure) return options[failure]();
			switch (options.url) {
				case 'https://ocs.brokenstar.cn.eu.org/download/ocs.meta.js':
				case PLUS_VERSION_URL:
					return options.onload(metadata);
				case 'https://ocs.brokenstar.cn.eu.org/download/ocs.user.js':
				case downloadUrl:
					return options.onload(installer);
				case PLUS_RELEASE_API:
					return options.onload(changelog);
				default:
					return options.onerror();
			}
		});
	};
	try {
		const store = new Map<string, unknown>();
		const checks = createPlusUpdateChecks(store);
		const secondTab = createPlusUpdateChecks(store);
		const now = Date.now;
		let clock = now();
		const hour = 3600000;
		try {
			Date.now = () => clock;
			await Promise.all([checks.check('cdn', version), secondTab.check('cdn', version)]);
			assert.deepEqual(
				requests.map((r) => r.method),
				['GET'],
				'current releases need no installer HEAD and a second tab must not repeat the lookup'
			);
			assert.equal(secondTab.remaining('cdn', version), 24 * hour);
			assert.equal(secondTab.remaining('github', version), 0);
			assert.equal((await secondTab.forPanel('cdn', version))?.version, version);
			assert.equal((await secondTab.forPanel('cdn', version, false))?.ready, undefined);
			assert.equal(requests.length, 1, 'restoring the active panel does not start a fresh request');
			await assert.rejects(secondTab.forPanel('github', version, false), /点“检查更新”/);
			assert.equal(requests.length, 1, 'a hidden panel does not start a lookup');
			assert.equal(secondTab.remaining('cdn', '6.0.0'), 0);
			clock += hour;
			await checks.check('cdn', version);
			assert.equal(requests.length, 1);
			await checks.check('cdn', version, true);
			assert.equal(requests.length, 2, 'manual recheck is immediate');
			assert.equal(secondTab.remaining('cdn', version), 24 * hour);
			failure = 'ontimeout';
			await assert.rejects(checks.check('github', version), /超时/);
			failure = '';
			assert.equal(secondTab.remaining('github', version), hour);
			await assert.rejects(secondTab.forPanel('github', version), /立即重试/);
			assert.equal(requests.length, 3, 'a panel reopen honors the failure backoff');
			clock += hour;
			await secondTab.check('github', version);
			assert.equal(secondTab.remaining('github', version), 24 * hour);
			clock += 24 * hour;
			assert.equal(checks.remaining('cdn', version), 0);
			installer.status = 404;
			assert.equal((await checks.check('cdn', '5.0.1'))?.ready, false);
			assert.equal(secondTab.remaining('cdn', '5.0.1'), hour, 'unfinished uploads retry after an hour');
			const count = requests.length;
			assert.equal((await secondTab.forPanel('cdn', '5.0.1'))?.ready, false);
			assert.equal(requests.length, count);
			installer.status = 200;
			assert.equal((await checks.check('cdn', '5.0.1', true))?.ready, true);
			const cachedRelease = await secondTab.forPanel('cdn', '5.0.1');
			assert.equal(cachedRelease?.ready, true);
			assert.equal(cachedRelease?.downloadUrl, 'https://ocs.brokenstar.cn.eu.org/download/ocs.user.js');
			assert.equal(requests.length, count + 2);
			assert.deepEqual(
				requests.slice(-2).map((r) => r.method),
				['GET', 'HEAD']
			);
			clock -= hour;
			assert.equal(checks.remaining('cdn', '5.0.1'), 0, 'future stamps must not block after a clock correction');
			assert.ok(!JSON.stringify([...store]).includes('https://'), 'never cache executable links');
			clock += hour;
			const bad = 'background.update.lastCheck.cdn';
			store.set(bad, {
				current: '5.0.1',
				at: clock,
				success: true,
				version: '999.0.0/../outside',
				downloadUrl: 'https://invalid.test'
			});
			await assert.rejects(secondTab.forPanel('cdn', '5.0.1'), /立即重试/);
			const gh = await checks.forPanel('github', '5.0.1');
			assert.equal(gh?.downloadUrl, downloadUrl);
			const after = requests.length;
			assert.equal((await secondTab.forPanel('github', '5.0.1'))?.downloadUrl, downloadUrl);
			assert.equal(requests.length, after);
		} finally {
			Date.now = now;
			requests.length = 0;
		}
		const ready = await getLatestPlusRelease('github');
		assert.deepEqual(ready, {
			version,
			tag,
			pageUrl: PLUS_RELEASES_URL + '/tag/' + tag,
			downloadUrl,
			ready: true
		});
		assert.deepEqual(
			requests.map(({ url, method }) => ({ url, method })),
			[
				{ url: PLUS_VERSION_URL, method: 'GET' },
				{ url: downloadUrl, method: 'HEAD' }
			],
			'Version detection and install readiness must succeed independently of the rate-limited API'
		);
		for (const request of requests) {
			assert.equal(request.anonymous, true);
			assert.equal(request.timeout, 20_000);
			assert.equal(request.headers?.Authorization, undefined);
			assert.equal(request.data, undefined);
		}
		assert.equal(shouldNotifyPlusRelease(ready, '5.2.3', []), true);
		assert.equal(shouldNotifyPlusRelease(ready, version, []), false);
		assert.equal(shouldNotifyPlusRelease(ready, '5.4.0', []), false);
		assert.equal(shouldNotifyPlusRelease(ready, 'invalid', []), false);
		assert.equal(shouldNotifyPlusRelease(ready, '5.2.3', [version]), false);
		assert.equal(shouldNotifyPlusRelease(undefined, '5.2.3', []), false);

		const accelerated = 'https://ocs.brokenstar.cn.eu.org/download/ocs';
		installer.responseHeaders = 'Content-Length: 100\r\nX-OCS-Version: ' + version + '\r\n';
		const cdn = await getLatestPlusRelease();
		assert.deepEqual(cdn, { ...ready, downloadUrl: accelerated + '.user.js' });
		assert.deepEqual(
			requests.slice(-2).map(({ url, method, anonymous }) => [url, method, anonymous]),
			[
				[accelerated + '.meta.js', 'GET', true],
				[accelerated + '.user.js', 'HEAD', true]
			]
		);
		installer.responseHeaders = 'x-ocs-version: 1.0.0\r\n';
		await assert.rejects(getLatestPlusRelease(), /尚未同步/);
		for (const mime of ['text/html; charset=UTF-8', 'application/xhtml+xml', 'application/json']) {
			installer.responseHeaders = 'Content-Type: ' + mime + '\r\nContent-Length: 21000\r\n';
			await assert.rejects(getLatestPlusRelease(), /网页或错误信息/);
		}
		for (const mime of ['application/javascript', 'text/plain', 'application/octet-stream']) {
			installer.responseHeaders = 'Content-Type: ' + mime + '\r\n';
			assert.equal((await getLatestPlusRelease())?.ready, true);
		}
		installer.responseHeaders = 'Content-Length: 0\r\n';
		assert.equal((await getLatestPlusRelease())?.ready, false);
		installer.responseHeaders = 'Content-Length: 100\r\n';
		metadata.responseText = versionFile(version, PLUS_REPO_URL + '/companion');
		await assert.rejects(getLatestPlusRelease(), /更新来源/);
		metadata.responseText = versionFile();
		failure = 'onerror';
		const before = requests.length;
		await assert.rejects(getLatestPlusRelease(), /切换更新线路/);
		assert.equal(requests.length, before + 1, 'A failed accelerated request must not silently switch to GitHub');
		failure = '';
		installer.status = 404;
		const missingInstaller = await getLatestPlusRelease('github');
		assert.equal(missingInstaller?.ready, false);
		assert.equal(shouldNotifyPlusRelease(missingInstaller, '5.2.3', []), false);
		installer.status = 500;
		await assert.rejects(getLatestPlusRelease('github'), /检查安装文件失败/);
		installer.status = 200;
		installer.responseHeaders = 'content-length: 0\r\n';
		assert.equal((await getLatestPlusRelease('github'))?.ready, false);
		installer.responseHeaders = '';

		metadata.status = 404;
		assert.equal(await getLatestPlusRelease('github'), undefined);
		metadata.status = 500;
		await assert.rejects(getLatestPlusRelease('github'), /读取版本文件失败/);
		metadata.status = 200;
		for (const [responseText, error] of [
			['<html>Unavailable</html>', /格式错误/],
			[versionFile().replace('// @version', '// @author'), /唯一的版本号/],
			[
				versionFile().replace('// @version\t\t' + version, '// @version 0.1.0\r\n// @version ' + version),
				/唯一的版本号/
			],
			[versionFile('not-a-version'), /正式版本号/],
			[versionFile().replace('// @version', '// @namespace another-script\r\n// @version'), /更新来源/],
			[versionFile(version + '-beta.1'), /正式版本号/],
			[versionFile(version, 'https://github.com/ocsjs/ocsjs'), /更新来源/]
		] as const) {
			metadata.responseText = responseText;
			await assert.rejects(getLatestPlusRelease('github'), error);
			assert.equal(requests.at(-1)?.url, PLUS_VERSION_URL, 'Invalid metadata must stop before probing the installer');
		}
		metadata.responseText = versionFile();
		for (failure of ['onerror', 'ontimeout', 'onabort']) await assert.rejects(getLatestPlusRelease('github'));
		failure = '';

		for (const status of [403, 429]) {
			changelog.status = status;
			await assert.rejects(getLatestPlusChangelog(), /限制更新日志查询/);
		}
		changelog.status = 404;
		assert.equal(await getLatestPlusChangelog(), undefined);
		changelog.status = 500;
		await assert.rejects(getLatestPlusChangelog(), /HTTP 500/);
		changelog.status = 200;
		assert.deepEqual(await getLatestPlusChangelog(), { version, notes: release.body });
		assert.equal(requests.at(-1)?.url, PLUS_RELEASE_API);
		assert.equal(requests.at(-1)?.anonymous, true);
		for (const flags of [{ draft: true }, { prerelease: true }]) {
			changelog.responseText = JSON.stringify({ ...release, ...flags });
			assert.equal(await getLatestPlusChangelog(), undefined);
		}
		changelog.responseText = 'invalid JSON';
		await assert.rejects(getLatestPlusChangelog());
	} finally {
		delete (globalThis as any).GM_xmlhttpRequest;
	}
	// Building a release must not leak its remote update URLs into a later dev build.
	const temporary = mkdtempSync(join(tmpdir(), 'ocs-plus-update-'));
	const entry = join(temporary, 'entry.js');
	const production = join(temporary, 'production.user.js');
	const development = join(temporary, 'development.user.js');
	const defaults = JSON.stringify(DEFAULT_METADATA);
	try {
		writeFileSync(entry, '// test entry');
		const options: CreateOptions = {
			parseRequire: false,
			parseResource: false,
			resourceBuilder: () => '',
			metaDataFormatter: { header: '==UserScript==', footer: '==/UserScript==', prefix: '// ', symbol: '@', gap: ' ' },
			entry,
			dist: production,
			metadata: {
				name: 'test',
				version: '5.3.0',
				description: '',
				author: '',
				license: 'MIT',
				namespace: PLUS_REPOSITORY,
				homepage: '',
				source: '',
				icon: '',
				connect: ['*'],
				match: [],
				grant: [],
				require: [],
				resource: [],
				'run-at': 'document-start',
				updateURL: base + 'ocs.meta.js',
				downloadURL: base + 'ocs.user.js'
			}
		};
		await createUserScript(options);
		assert.equal(JSON.stringify(DEFAULT_METADATA), defaults, 'build options must not mutate shared defaults');
		const metadata = { ...options.metadata };
		delete metadata.updateURL;
		delete metadata.downloadURL;
		await createUserScript({ ...options, dist: development, metadata });
		assert.match(readFileSync(production, 'utf8'), /@updateURL/);
		assert.doesNotMatch(readFileSync(development, 'utf8'), /@(?:updateURL|downloadURL)/);
	} finally {
		for (const file of [entry, production, development]) if (existsSync(file)) unlinkSync(file);
		rmdirSync(temporary);
	}
	console.log(
		'Plus update checks passed: published metadata, install readiness, stable versions and separate changelog lookup.'
	);
}
main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
