import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { checkQuestion, prepareManualQuestion } from '../packages/companion/src/answers';
import type { Question } from '../packages/companion/src/bridge';
import { canAdopt, createJobs, logChanged, readRecords } from '../packages/companion/src/jobs';
import type { JobRecord } from '../packages/companion/src/jobs';
import {
	bankKey,
	cleanupChangedBankKey,
	pairingSecret,
	readSecret,
	readTheme,
	rotatePairingSecret,
	safeHost,
	safeHttpUrl,
	saveTheme,
	settingsKey,
	themeKey
} from '../packages/companion/src/settings';
import type { Bank } from '../packages/companion/src/settings';
import type { UpdateState } from '../packages/companion/src/updates';

const storage = new Map<string, unknown>();
type Change = (key: string, previous: unknown, next: unknown, remote: boolean) => void;
const listeners = new Map<number, { key: string; change: Change }>();
let nextListener = 0;
const recordKey = 'companion.record:';
const actionKey = 'companion.record-action';
const autoKey = 'companion.update.auto';
const cacheKey = 'companion.update.check';
const location = new URL('https://course.example/exercise');
const document = Object.assign(new EventTarget(), { title: '课程', visibilityState: 'visible' });
const window = Object.assign(new EventTarget(), { document, location, performance });
Object.assign(window, { parent: window });
const release = {
	current: '1.2.3',
	namespace: 'https://example.org/companion',
	meta: 'https://example.org/companion.meta.js',
	installer: 'https://example.org/companion.user.js'
};

function write(key: string, value: unknown, remote = false) {
	const previous = storage.get(key);
	storage.set(key, structuredClone(value));
	for (const listener of listeners.values()) {
		if (listener.key === key) listener.change(key, previous, value, remote);
	}
}

Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
Object.assign(globalThis, {
	location,
	document,
	window,
	__COMPANION_RELEASE__: release,
	GM_getValue: (key: string, fallback?: unknown) => (storage.has(key) ? structuredClone(storage.get(key)) : fallback),
	GM_setValue: write,
	GM_deleteValue: (key: string) => storage.delete(key),
	GM_listValues: () => [...storage.keys()],
	GM_addValueChangeListener: (key: string, change: Change) => {
		listeners.set(++nextListener, { key, change });
		return nextListener;
	},
	GM_removeValueChangeListener: (id: number) => listeners.delete(id)
});

async function testBridge() {
	// Execute the generated field handler with the same TypeScript transformation as the userscript build.
	const source = readFileSync('packages/companion/src/bridge.ts', 'utf8');
	const { code } = transformSync(source, { loader: 'ts', format: 'cjs', target: 'es2020' });
	const module = { exports: {} as typeof import('../packages/companion/src/bridge') };
	Function('module', code)(module);
	const [config] = JSON.parse(module.exports.createOCSConfig('a'.repeat(64), 120)) as {
		url: string;
		handler: string;
		data: { bridge: { handler: string } };
	}[];
	const parse = Function(config.handler)();
	assert.throws(() => parse('ocs-plus-unclaimed'), /重新复制题库配置/);
	assert.throws(() => parse({ error: '搭档未连接' }), /搭档未连接/);
	const responseLeases: (() => void)[] = [];
	const registerLease = (release: () => void) => responseLeases.push(release);
	const newField = () =>
		Function('setTimeout', 'clearTimeout', config.data.bridge.handler)(registerLease, () => {}) as (
			question: Question
		) => string;
	const first = newField();
	const second = newField();
	const url = new URL(config.url);
	const original = URL.prototype.toString;
	const originalJson = Response.prototype.json;
	const originalBody = Object.getOwnPropertyDescriptor(Response.prototype, 'body');
	const ordinary = new Response('ordinary');
	const ordinaryBody = ordinary.body;
	try {
		first({ title: '未发出请求' });
		await Promise.resolve();
		assert.equal(URL.prototype.toString, original);
		assert.equal(Response.prototype.json, originalJson);
		assert.deepEqual(Object.getOwnPropertyDescriptor(Response.prototype, 'body'), originalBody);

		assert.equal(first({ title: '第一题' }), 'local');
		const interceptor = URL.prototype.toString;
		assert.notEqual(interceptor, original);
		assert.equal(second({ title: '第二题' }), 'local');
		assert.equal(URL.prototype.toString, interceptor);
		assert.equal(new URL('https://example.org/other').toString(), 'https://example.org/other');
		const localUrls = [url.toString(), url.toString()];
		assert.ok(localUrls.every((value) => /^data:application\/json,%22ocs-plus-[\da-f-]{36}%22$/.test(value)));
		assert.equal(new Set(localUrls).size, 2);
		assert.equal(URL.prototype.toString, original);
		assert.equal(ordinary.body, ordinaryBody);
		assert.equal(await ordinary.text(), 'ordinary');
		assert.deepEqual(await new Response('{"ordinary":true}').json(), { ordinary: true });

		first({ title: '第三题' });
		second({ title: '第四题' });
		first({ title: '第五题' });
		assert.match(url.toString(), /^data:/);
		await Promise.resolve();
		assert.equal(URL.prototype.toString, original, 'Unused same-tick leases must also be released');
		assert.equal(url.toString(), config.url);
		assert.equal(Object.getOwnPropertyDescriptor(URL.prototype, Symbol.for('ocs-plus-companion:1:urls')), undefined);
	} finally {
		for (const release of responseLeases) release();
		assert.equal(Response.prototype.json, originalJson);
		assert.deepEqual(Object.getOwnPropertyDescriptor(Response.prototype, 'body'), originalBody);
	}

	// Run both readers at once against the real, signed DOM transport with local data URLs.
	const received: string[] = [];
	module.exports.startBridge(
		() => 'a'.repeat(64),
		async (request) => {
			assert.equal(request.supportsStream, true);
			received.push(request.question.title);
			return { answer: request.question.title + ' ✅' };
		}
	);
	const ask = (title: string) => {
		const field = Function(config.data.bridge.handler)();
		assert.equal(field({ title }), 'local');
		return fetch(url.toString(), { method: 'POST' });
	};
	const [modern, legacy] = await Promise.all([ask('新版本'), ask('旧版本')]);
	const body = modern.body;
	assert.ok(body);
	assert.equal(modern.body, body);
	const [streamed, json] = await Promise.all([new Response(body).json(), legacy.json()]);
	assert.deepEqual(parse(streamed), [['新版本', '新版本 ✅']]);
	assert.deepEqual(parse(json), [['旧版本', '旧版本 ✅']]);
	assert.deepEqual(received.sort(), ['新版本', '旧版本'].sort());
	assert.equal(modern.body, body);
	assert.equal(Response.prototype.json, originalJson);
	assert.deepEqual(Object.getOwnPropertyDescriptor(Response.prototype, 'body'), originalBody);
	assert.equal(
		Object.getOwnPropertyDescriptor(Response.prototype, Symbol.for('ocs-plus-companion:1:responses')),
		undefined
	);
}

const bank: Bank = {
	id: 'fixture',
	name: '题库',
	endpoint: 'https://bank.example/lookup',
	method: 'GET',
	queryField: 'question',
	optionsField: '',
	itemsPath: '',
	questionPath: '',
	answerPath: 'answer',
	enabled: true
};

function testSettings() {
	const first = pairingSecret();
	const rotated = rotatePairingSecret();
	assert.match(first, /^[0-9a-f]{64}$/);
	assert.match(rotated, /^[0-9a-f]{64}$/);
	assert.notEqual(first, rotated);
	assert.equal(storage.get('companion.pairing'), rotated);
	assert.equal(readSecret(), rotated);
	assert.equal(pairingSecret(), rotated);

	assert.equal(safeHttpUrl(' HTTPS://Example.ORG:443/search?q=1 '), 'https://example.org/search?q=1');
	assert.equal(safeHttpUrl('http://localhost:8080'), 'http://localhost:8080/');
	for (const value of ['javascript:alert(1)', 'data:text/html,test', 'ftp://example.org', 'bad url', '/relative']) {
		assert.equal(safeHttpUrl(value), undefined);
	}
	assert.equal(safeHost('https://example.org:444/search'), 'example.org:444');
	assert.equal(safeHost('bad url'), 'bad url');
	assert.equal(safeHost('data:text/plain,test'), 'data:text/plain,test');

	assert.equal(readTheme(), 'system');
	write(themeKey, { theme: 'dark' });
	assert.equal(readTheme(), 'system');
	for (const theme of ['dark', 'light', 'system'] as const) {
		assert.equal(saveTheme(theme), theme);
		assert.equal(storage.get(themeKey), theme);
		assert.equal(readTheme(), theme);
	}

	const next = { ...bank, endpoint: 'https://other.example/lookup' };
	write(bankKey(bank), 'old-credential');
	write(bankKey(next), 'new-credential');
	cleanupChangedBankKey(undefined, next);
	cleanupChangedBankKey(bank, { ...bank, name: '新名称' });
	assert.equal(storage.get(bankKey(bank)), 'old-credential');
	cleanupChangedBankKey(bank, next);
	assert.equal(storage.has(bankKey(bank)), false);
	assert.equal(storage.get(bankKey(next)), 'new-credential');
}

async function testImages() {
	const svg = 'data:image/svg+xml;charset=UTF-8,%3Csvg%2F%3E';
	assert.throws(() => checkQuestion({ title: '题目', images: [svg] }), /不支持内嵌 SVG 图片/);
	for (const imageInput of [true, false]) {
		await assert.rejects(
			prepareManualQuestion(
				{ text: '题目', images: [{ marker: '[图片1]', url: svg }] },
				'single',
				'[图片1]',
				imageInput
			),
			/不支持内嵌 SVG 图片/
		);
	}
	const images = ['png', 'jpg', 'jpeg', 'webp', 'gif'].map((format) => `data:image/${format};base64,AAAA`);
	assert.deepEqual(checkQuestion({ title: '题目', images }).images, images);
	assert.throws(() => checkQuestion({ title: '题目', images: Array(9).fill(images[0]) }), /最多 8 张/);
	const oversized = 'data:image/png;base64,' + 'A'.repeat(12_000_000);
	assert.throws(() => checkQuestion({ title: '题目', images: [oversized] }), /合计最多 12 MB/);
}

function seedRecords(sessionId: string, count: number, started: number, keepActive = false) {
	return Array.from({ length: count }, (_, index) => {
		const record: JobRecord = {
			id: `${sessionId}-${index}`,
			via: 'ocs',
			site: location.hostname,
			session: { id: sessionId, label: sessionId },
			started: started + index,
			deadline: Date.now() + 60_000,
			title: '题目',
			imageCount: 0,
			status: keepActive && index === 0 ? 'running' : keepActive && index === 1 ? 'review' : 'done',
			reviewUntil: keepActive && index === 1 ? Date.now() + 60_000 : undefined,
			message: '',
			candidates: [],
			banks: []
		};
		write(recordKey + record.id, record);
		return record;
	});
}

async function testHistory() {
	storage.clear();
	const jobs = createJobs();
	const session = { id: 'single', label: '单次作业' };
	const old = Date.now() - 60_000;
	const original = seedRecords(session.id, 34, old);
	await jobs.manual({ title: '第 35 题' }, session);
	assert.equal(readRecords().length, 35);
	assert.deepEqual(
		original.map(({ id }) => storage.get(recordKey + id)),
		original
	);

	storage.clear();
	const [running, review] = seedRecords(session.id, 119, old, true);
	await jobs.manual({ title: '第 120 题' }, session);
	assert.equal(readRecords().length, 100);
	assert.deepEqual(storage.get(recordKey + running.id), running);
	assert.deepEqual(storage.get(recordKey + review.id), review);
	assert.equal(storage.has(recordKey + 'single-21'), false);
	assert.equal(storage.has(recordKey + 'single-22'), true);

	storage.clear();
	seedRecords('protected', 4, old - 2000, true);
	seedRecords('old', 10, old - 1000);
	for (let index = 0; index < 5; index++) seedRecords('recent' + index, 55, old + index * 100);
	await jobs.manual({ title: '最新题目' }, { id: 'recent4', label: '最新作业' });
	assert.equal(readRecords().length, 250);
	assert.equal(storage.has(recordKey + 'old-9'), false);
	assert.equal(storage.has(recordKey + 'protected-0'), true);
	assert.equal(storage.has(recordKey + 'protected-1'), true);
	assert.equal(storage.has(recordKey + 'protected-3'), false);
	assert.equal(storage.has(recordKey + 'recent0-27'), false);
	assert.equal(storage.has(recordKey + 'recent0-28'), true);
}

async function testActions() {
	storage.clear();
	listeners.clear();
	write(settingsKey, { bankFirst: true, banks: [bank] });
	Object.assign(globalThis, { GM_xmlhttpRequest: () => ({ abort() {} }) });
	const owner = createJobs();
	const sender = createJobs();
	const run = (id: string) => owner.answer({ id, deadline: Date.now() + 2000, question: { title: id } });
	const jobs = [run('one'), run('two')];
	sender.act({ id: 'one', kind: 'skip' });
	sender.act({ id: 'two', kind: 'skip' });
	const lastWrite = storage.get(actionKey) as {
		nonce: string;
		action: { id: string; kind: string };
		recent: unknown[];
	};
	assert.equal(lastWrite.action.id, 'two');
	assert.equal(lastWrite.recent.length, 2);
	write(actionKey, lastWrite, true);
	assert.deepEqual(await Promise.all(jobs), [{ error: '已跳过本题' }, { error: '已跳过本题' }]);

	const legacy = run('legacy-action');
	write(actionKey, { nonce: 'old-frame', action: { id: 'legacy-action', kind: 'skip' } }, true);
	assert.deepEqual(await legacy, { error: '已跳过本题' });

	const [, review] = seedRecords('review', 2, Date.now(), true);
	const adoption = sender.adopt(review.id, 0);
	queueMicrotask(() => write(recordKey + review.id, { ...review, status: 'done', reviewUntil: undefined }, true));
	assert.equal(await adoption, 'sent');
	write(recordKey + review.id, { ...review, reviewUntil: Date.now() - 1 });
	assert.equal(await sender.adopt(review.id, 0), 'expired');
	write(recordKey + review.id, review);
	const unaccepted = sender.adopt(review.id, 0);
	queueMicrotask(() => write(recordKey + review.id, { ...review, reviewUntil: undefined }, true));
	assert.equal(await unaccepted, 'expired');

	storage.clear();
	write(settingsKey, {
		mode: 'ensemble',
		rule: 'manual',
		reviewSeconds: 2,
		participants: [{ key: '["fixture","model"]', threads: 2 }],
		providers: {
			selection: '',
			sources: [
				{
					id: 'fixture',
					name: 'Fixture',
					preset: 'openai',
					endpoint: 'https://model.example/v1',
					authMode: 'none',
					timeoutSeconds: 2,
					catalog: [],
					models: [{ id: 'model', name: 'Model', enabled: true, vision: false, extraBody: {} }]
				}
			]
		}
	});
	Object.assign(globalThis, {
		GM_xmlhttpRequest: (request: { onload: (response: { status: number; responseText: string }) => void }) => {
			const message = { content: JSON.stringify({ answers: ['A'], uncertain: false }) };
			queueMicrotask(() =>
				request.onload({ status: 200, responseText: JSON.stringify({ choices: [{ message, finish_reason: 'stop' }] }) })
			);
			return { abort() {} };
		}
	});
	const id = 'review-pruned-after-adoption';
	const key = recordKey + id;
	const ready = new Promise<boolean>((resolve) => {
		listeners.set(++nextListener, {
			key: logChanged,
			change: () => {
				const record = storage.get(key) as JobRecord | undefined;
				if (record && canAdopt(record)) resolve(true);
			}
		});
	});
	const pending = owner.answer({
		id,
		deadline: Date.now() + 2500,
		question: { title: '人工核对', type: 'single', options: '甲\n乙' }
	});
	assert.equal(await Promise.race([ready, pending]), true);
	for (let index = 0; index < 5; index++) seedRecords('newer' + index, 1, Date.now() + index + 1);
	const handoff = sender.adopt(id, 0);
	write(actionKey, storage.get(actionKey), true);
	assert.equal(await handoff, 'sent');
	assert.deepEqual(await pending, { answer: 'A' });
	assert.equal(storage.has(key), false);
}

async function testUpdates() {
	storage.clear();
	listeners.clear();
	const requests: {
		url: string;
		method: string;
		anonymous: boolean;
		onload: (response: { status: number; responseText: string }) => void;
	}[] = [];
	Object.assign(globalThis, {
		GM_xmlhttpRequest: (request: (typeof requests)[number]) => requests.push(request)
	});
	const respond = (version: string, namespace = release.namespace) => {
		const request = requests[requests.length - 1];
		assert.equal(request.url, release.meta);
		assert.equal(request.method, 'GET');
		assert.equal(request.anonymous, true);
		request.onload({
			status: 200,
			responseText: `// ==UserScript==\n// @namespace ${namespace}\n// @version ${version}\n// ==/UserScript==`
		});
	};

	const { createUpdateController } = await import('../packages/companion/src/updates');
	const changes: UpdateState[] = [];
	write(autoKey, false);
	const controller = createUpdateController((state) => changes.push(state));
	try {
		assert.deepEqual(controller.getState(), {
			current: '1.2.3',
			latest: undefined,
			newer: undefined,
			busy: false,
			error: '',
			auto: false,
			installer: release.installer,
			isPrerelease: false,
			statusText: '尚未检查'
		});
		assert.equal(requests.length, 0);
		const initial = controller.checkVersion(true);
		assert.equal(controller.getState().statusText, '正在检查…');
		await controller.checkVersion(true);
		assert.equal(requests.length, 1, 'A pending request is shared by the controls');
		respond(release.current);
		await initial;
		assert.equal(controller.getState().statusText, '已是最新版本');

		controller.setAuto(true);
		window.dispatchEvent(new Event('pageshow'));
		assert.equal(storage.get(autoKey), true);
		assert.equal(requests.length, 1, 'Recent success is reused');
		write(cacheKey, { version: release.current, checked: Date.now() - 24 * 3_600_000 });
		document.visibilityState = 'hidden';
		window.dispatchEvent(new Event('pageshow'));
		assert.equal(requests.length, 1);
		document.visibilityState = 'visible';
		document.dispatchEvent(new Event('visibilitychange'));
		assert.equal(requests.length, 2);
		respond('1.2.4', 'https://example.org/other');
		await Promise.resolve();
		await Promise.resolve();
		assert.equal(controller.getState().error, '版本文件的更新来源与当前脚本不符。');
		assert.equal(controller.getState().statusText, controller.getState().error);
		window.dispatchEvent(new Event('pageshow'));
		assert.equal(requests.length, 2, 'Recent failure is throttled');

		const retry = controller.checkVersion(true);
		respond('1.2.4');
		await retry;
		assert.equal(controller.getState().newer, '1.2.4');
		assert.equal(controller.getState().statusText, '发现新版本 v1.2.4');

		write(cacheKey, { version: '1.2.2', checked: Date.now() }, true);
		write(autoKey, false, true);
		assert.equal(controller.getState().latest, '1.2.2');
		assert.equal(changes[changes.length - 1].statusText, '公开版本为 v1.2.2');
		assert.equal(changes[changes.length - 1].auto, false);
		assert.equal(listeners.size, 2);
	} finally {
		controller.dispose();
	}
	assert.equal(listeners.size, 0);
	const changesBefore = changes.length;
	const requestsBefore = requests.length;
	write(autoKey, true, true);
	write(cacheKey, {}, true);
	document.dispatchEvent(new Event('visibilitychange'));
	window.dispatchEvent(new Event('pageshow'));
	await controller.checkVersion(true);
	assert.equal(changes.length, changesBefore);
	assert.equal(requests.length, requestsBefore);

	release.current = '1.2.3-beta.1';
	write(cacheKey, { version: '1.2.2', checked: Date.now() });
	const prerelease = createUpdateController(() => {});
	try {
		assert.equal(prerelease.getState().isPrerelease, true);
		assert.equal(prerelease.getState().statusText, '公开版本为 v1.2.2');
		assert.equal(requests.length, requestsBefore);
	} finally {
		prerelease.dispose();
	}
}

async function main() {
	await testBridge();
	testSettings();
	await testImages();
	await testHistory();
	await testActions();
	await testUpdates();
	console.log('Companion backend checks passed.');
}

main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});
