const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const officialPath = process.env.OCS_ORIGINAL_SCRIPT || path.join(root, '.temp', 'companion-official-5.7.1.user.js');
const officialVersions = {
	'50e53d3474d6cc96f68ac0413eeee1f2fb7b49b468c352ab8a5d7f234f63ace3': '5.7.1',
	'157759a651b3d44a1efbad9fb0a1b2a4cda0385e35bbc0a78f28b64a294afccd': '5.8.0',
	c39f573474ab611a30758e3b5742e2ac4273795a33ffba433d6dfe3c74c7beab: '5.10.7',
	c2698b9e947606f7d377c8b26c818f828712a560a9dbb8251fda14476c956d5d: '5.11.0',
	fef0973b4b756564a148a52e6d147f782744374ed118a86316d5ea61e56e5392: '5.11.1',
	'08304c9a543e0c0c3305a9b538cbb039a1945cfa164d255179e7b3cf0887f7da': '5.11.2',
	'067c511ba8dcdef600444e487d0f0992eb5817e6d8a5f23963a18b62ed2bd825': '5.12.0',
	fdbedead463bb15623cf35db829457f16fd3ca5e0599e882121d4c652856bd0a: '5.13.0',
	'0933823a3c0520bc57709d7d49cf1f41837f5735bd48f0cd15e7c96ea726d2b7': '5.13.1'
};
function loadOfficial(file) {
	const script = readFileSync(file, 'utf8');
	const version = officialVersions[createHash('sha256').update(script).digest('hex')];
	assert.ok(version, 'Use a published OCS userscript: ' + Object.values(officialVersions).join(', '));
	return { script, version };
}
const official = loadOfficial(officialPath);
const { script: original, version: officialVersion } = official;
const output = path.resolve(root, 'scripts', process.env.BUILD_PATH || '../dist');
const companion = readFileSync(path.join(output, 'ocs-plus-companion.user.js'), 'utf8');
function domains(script) {
	const entries = [...script.split('// ==/UserScript==')[0].matchAll(/^\/\/ @match\s+(\S+)/gm)];
	assert.ok(entries.length > 0);
	return entries.map(([, pattern]) => {
		const match = /^\*:\/\/\*\.([a-z0-9.-]+)\/\*$/.exec(pattern);
		assert.ok(match, 'Unexpected @match pattern: ' + pattern);
		return match[1];
	});
}
const supported = domains(companion);
for (const host of domains(original)) {
	assert.ok(
		supported.some((d) => host === d || host.endsWith('.' + d)),
		'Missing companion domain: ' + host
	);
}
const origin = 'https://fixture.chaoxing.com';
const mockKey = 'fixture-key-for-local-testing';
const png =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=';
const betaChecks = require('./companion-beta.cjs');

function fakeManager(namespace, metadata, officialVersion) {
	globalThis.fetch = globalThis.fetch.bind(window);
	const nativeAttachShadow = Element.prototype.attachShadow;
	// Expose closed roots only in this test browser, so its driver can use the application controls.
	Element.prototype.attachShadow = function ({ mode, ...init }) {
		return nativeAttachShadow.call(this, { ...init, mode: 'open' });
	};
	const tab = {};
	const listeners = new Map();
	const prefix = `fixture.${namespace}.`;
	const read = (value, fallback) => (value === null || value === undefined ? fallback : JSON.parse(value));
	const emit = (key, previous, value, remote) => {
		for (const change of listeners.get(key) || []) change(key, previous, value, remote);
	};
	addEventListener('storage', (event) => {
		if (event.key?.startsWith(prefix))
			emit(event.key.slice(prefix.length), read(event.oldValue), read(event.newValue), true);
	});
	globalThis.unsafeWindow = window;
	globalThis.GM_info = {
		version: '5.5.1',
		scriptHandler: 'Tampermonkey',
		script: { version: officialVersion },
		scriptMetaStr: metadata
	};
	globalThis.GM_getTab = (cb) => cb(tab);
	globalThis.GM_saveTab = (value) => Object.assign(tab, value);
	globalThis.GM_getValue = (key, fallback) => read(localStorage.getItem(prefix + key), fallback);
	globalThis.GM_setValue = (key, value) => {
		const previous = GM_getValue(key);
		if (value === undefined) localStorage.removeItem(prefix + key);
		else localStorage.setItem(prefix + key, JSON.stringify(value));
		emit(key, previous, value, false);
	};
	globalThis.GM_listValues = () =>
		Object.keys(localStorage)
			.filter((key) => key.startsWith(prefix))
			.map((key) => key.slice(prefix.length));
	globalThis.GM_deleteValue = (key) => localStorage.removeItem(prefix + key);
	globalThis.GM_addValueChangeListener = (key, listener) => {
		listeners.set(key, [...(listeners.get(key) || []), listener]);
		return listeners.get(key).length;
	};
	globalThis.GM_removeValueChangeListener = () => {};
	globalThis.GM_getResourceText = () => '';
	globalThis.GM_notification = () => {};
	globalThis.GM_registerMenuCommand = () => 1;
	globalThis.GM_setClipboard = (text) => {
		globalThis.clipboardFixture = text;
	};
	globalThis.networkFixture = [];
	globalThis.updateRequests = [];
	globalThis.installProbes = [];
	globalThis.GM_xmlhttpRequest = (request) => {
		const url = new URL(request.url);
		if (namespace === 'plus-companion' && request.method === 'HEAD') {
			installProbes.push({ url: request.url, anonymous: request.anonymous });
			const response = globalThis.installerFixture || {
				status: 200,
				responseHeaders: 'Content-Type: application/javascript\r\n'
			};
			const timer = setTimeout(() => request.onload(response), 10);
			return { abort: () => clearTimeout(timer) };
		}
		if (
			namespace === 'original-ocs' &&
			location.hostname === 'fixture.zhihuishu.com' &&
			url.href === 'http://localhost:15319/get-actions-key'
		) {
			const timer = setTimeout(() => request.onload({ status: 200, responseText: 'desktop-fixture' }), 0);
			return { abort: () => clearTimeout(timer) };
		}
		if (
			namespace === 'plus-companion' &&
			(url.href === metadata.match(/^\/\/ @updateURL\s+(\S+)/m)?.[1] ||
				url.href ===
					'https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.meta.js')
		) {
			updateRequests.push({
				url: request.url,
				method: request.method,
				anonymous: request.anonymous,
				headers: request.headers,
				data: request.data
			});
			const latestStable = metadata.replace(/(@version\s+)\d+\.\d+\.\d+-[\w.-]+/, (_, label) => label + '0.1.8');
			const response = globalThis.updateFixture || { status: 200, responseText: latestStable + '// ==/UserScript==' };
			const timer = setTimeout(() => request.onload(response), 20);
			return { abort: () => clearTimeout(timer) };
		}
		const config = request.data ? JSON.parse(request.data) : undefined;
		const text = config?.messages?.[1]?.content;
		const input = typeof text === 'string' ? JSON.parse(text) : text?.[0]?.text ? JSON.parse(text[0].text) : {};
		const question = input.question || config?.title || url.searchParams.get('title') || '';
		if (location.hostname === 'exam-hub.polymas.com') {
			if (/勿转发|local-mark/.test(request.data || '')) throw new Error('draft reached transport');
			// Simulate a user editing the previously empty target after the model request starts.
			if (question === '模拟填空题干换页') {
				document.querySelectorAll('.markdown-latex-container')[5].textContent = '另一道题目';
			}
			if (question === '模拟填空编辑器换页') {
				const field = document.querySelectorAll('.tiptap')[6];
				field.replaceWith(field.cloneNode(true));
			}
			if (question === '模拟填空等待输入') {
				const field = document.querySelectorAll('.tiptap')[4];
				field.textContent = '另行键入';
				field.dispatchEvent(new InputEvent('input', { bubbles: true }));
			}
		}
		networkFixture.push({
			path: url.pathname,
			hostname: url.hostname,
			model: config?.model,
			key: request.headers?.Authorization,
			question,
			optionItems: input.option_items,
			groups: input.choice_groups,
			reports: input.model_reports?.map((report) => report.answers),
			images: Array.isArray(text) ? text.filter((part) => part.type === 'image_url').length : 0,
			imageTypes: Array.isArray(text)
				? text.filter((part) => part.type === 'image_url').map((part) => part.image_url.url.split(';')[0])
				: [],
			tools: config?.tools,
			toolChoice: config?.tool_choice,
			thinking: config?.thinking,
			effort: config?.reasoning_effort,
			format: config?.response_format
		});
		let payload = { 'last-version': officialVersion };
		if (url.pathname.endsWith('/models'))
			payload = { data: [{ id: 'swift-v1' }, { id: 'atlas-v2' }, { id: 'reviewer-v3' }] };
		if (url.hostname === 'api.deepseek.com' && url.pathname === '/models') {
			payload = {
				data: [
					{
						id: 'deepseek-flash',
						input_modalities: ['text', 'image'],
						effort: { supported_levels: ['low', 'high', 'max'], default_level: 'high' }
					}
				]
			};
		}
		if (url.hostname === 'api.xiaomimimo.com' && url.pathname === '/v1/models') {
			payload = { data: [{ id: 'mimo-v2.6-flash', input_modalities: ['text', 'image'] }] };
		}
		if (url.pathname === '/bank') {
			const bankAnswers = {
				题库命中: 'C',
				题库完整选项: '甲组 | 乙组',
				题库结构化填空: ['[1,2,3]', 'C#'],
				题库旧式多空: '左#右',
				题库字符串空表: '[]',
				题库字符串井号: 'A#B',
				页面单空原文: 'C#|D'
			};
			payload = {
				data: { items: Object.hasOwn(bankAnswers, question) ? [{ question, answer: bankAnswers[question] }] : [] }
			};
		}
		if (url.pathname.endsWith('/chat/completions')) {
			const answer = question.includes('HTML')
				? '<img onerror="alert(1)">'
				: question.includes('填空')
				? '148'
				: config.model === 'reviewer-v3'
				? 'C'
				: question.includes('并发乙') || config.model === 'atlas-v2'
				? 'A'
				: 'B';
			const typeFixtures = [
				['选项分组测试', ['b', 'A']],
				['越界分组测试', ['A', 'D']],
				['连线回放', ['B', 'A']],
				['程序运算符', ['x <= 5 && i < n']],
				['实体核对', ['&amp;']],
				['可回收材料', ['CA']],
				['非空字符串的布尔值', ['B']],
				['两个空分别', ['杭州', '浙江']],
				['列表和分隔符', ['[1,2,3]', 'C#|D;E']],
				['没有把握的填空', []],
				[
					'变量需要命名',
					[
						input.model_reports
							? '便于阅读和维护。'
							: config.model === 'atlas-v2'
							? '清楚描述变量的意义。'
							: '变量名帮助读者理解数据的用途。'
					]
				]
			];
			const answers = typeFixtures.find(([part]) => question.includes(part))?.[1] ?? [answer];
			payload = {
				choices: [
					{
						message: {
							content: JSON.stringify(globalThis.fixtureModelReply?.(question, input) ?? { answers, uncertain: false }),
							reasoning_content: '先核对题干，再确认选项。'
						}
					}
				],
				usage: { prompt_tokens: 23, completion_tokens: 7, total_tokens: 30 }
			};
			if (config.tools?.[0]?.type === 'deepseek_web_search' && !question.includes('不需要检索')) {
				payload.choices[0].message.annotations = [
					{
						type: 'url_citation',
						url_citation: {
							url: 'https://api-docs.deepseek.com/zh-cn/updates/',
							title: 'DeepSeek 官方更新日志'
						}
					}
				];
				payload.choices[0].message.server_tool_calls = [
					{
						reasoning_content: '先找到官方更新日志。',
						calls: [
							{
								type: 'deepseek_web_search',
								status: 'completed',
								sources: [
									{ url: 'https://api-docs.deepseek.com/zh-cn/updates/', title: '重复条目' },
									{ url: 'https://api-docs.deepseek.com/zh-cn/guides/web_tools/', title: '联网工具开发指南' },
									{ url: 'javascript:alert(1)', title: '测试非法链接' }
								]
							}
						]
					}
				];
				payload.usage.server_tool_use = { tool_search: 2, tool_fetch: 1 };
			}
			if (config.tools?.[0]?.type === 'web_search' && !question.includes('未返回搜索记录')) {
				payload.choices[0].message.annotations = [
					{
						type: 'url_citation',
						url: 'https://mimo.mi.com/docs/zh-CN/updates/feature/platform',
						title: 'MiMo 官方更新日志'
					},
					{ type: 'url_citation', url: 'https://mimo.mi.com/docs/zh-CN/updates/feature/platform', title: '重复来源' },
					{ type: 'url_citation', url: 'javascript:alert(1)', title: 'MiMo 非法来源' }
				];
				payload.usage.web_search_usage = { tool_usage: 3, page_usage: 1 };
			}
		}
		const timer = setTimeout(
			() => request.onload?.({ status: 200, responseText: JSON.stringify(payload) }),
			question.includes('预算总结') && !input.model_reports
				? 7300
				: question.includes('跳过')
				? 3000
				: question.includes('并发甲')
				? 140
				: 20
		);
		return {
			abort() {
				clearTimeout(timer);
				request.onabort?.({});
			}
		};
	};
}

async function installUserscripts(devtools, upstream = official, addon = companion) {
	for (const [name, contents, isolated] of [
		['original-ocs', upstream.script, false],
		['plus-companion', addon, true]
	]) {
		await devtools.send('Page.addScriptToEvaluateOnNewDocument', {
			...(isolated ? { worldName: name } : {}),
			// Tampermonkey matches the course URL. Empty editor frames have no matching URL.
			source: `if (location.protocol === 'https:') { (${fakeManager.toString()})(${JSON.stringify(
				name
			)}, ${JSON.stringify(contents.split('// ==/UserScript==')[0])}, ${JSON.stringify(
				upstream.version
			)});\n(function(){\n${contents}\n}).call(globalThis); }\n//# sourceURL=${name}.user.js`
		});
	}
}

async function importConfig(page, config, version = officialVersion) {
	await page.evaluate(() => OCS.RenderScript.methods.pin(OCS.CommonProject.scripts.settings));
	await page.getByRole('button', { name: /^(?:\d+ 个可用题库（点击进入配置）|点击进入配置)$/ }).click();
	const customBank = page.getByRole('button', { name: /自定义题库/ });
	if (await customBank.count()) await customBank.first().click();
	await page.locator('textarea[placeholder*="题库配置"]').fill(config);
	await page.getByRole('button', { name: '保存配置', exact: true }).click();
	await page.getByRole('button', { name: '我了解风险，仍然使用' }).click();
	if (/^5\.1[1-3]\./.test(version)) await page.getByText('点击刷新页面', { exact: true }).waitFor();
	else await page.getByRole('button', { name: '稍后刷新' }).click();
	await page.getByRole('button', { name: '关闭', exact: true }).click();
	assert.equal(
		await page.evaluate(() => OCS.CommonProject.scripts.settings.cfg.answererWrappers[0].name),
		'OCS Plus 搭档'
	);
}

async function run() {
	const executablePath =
		process.env.OCS_TEST_CHROME ||
		[
			'C:/Program Files/Google/Chrome/Application/chrome.exe',
			'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
		].find(existsSync);
	const browser = await chromium.launch({ executablePath, headless: true, args: ['--disable-background-networking'] });
	const screenshots = process.env.OCS_COMPANION_SCREENSHOTS;
	if (screenshots) mkdirSync(screenshots, { recursive: true });
	try {
		if (process.env.OCS_MIGRATION_DIR) {
			assert.match(officialVersion, /^5\.11\./, 'Upgrade checks require an official OCS 5.11 userscript.');
			await require('./companion-upgrade.cjs')({
				dir: process.env.OCS_MIGRATION_DIR,
				officialVersion,
				browser,
				origin,
				mockKey,
				loadOfficial,
				installUserscripts,
				importConfig,
				screenshots
			});
		}
		const page = await browser.newPage({ viewport: { width: 1180, height: 830 } });
		page.setDefaultTimeout(7500);
		const errors = [];
		const requests = [];
		page.on('pageerror', (error) => errors.push(error.stack || error.message));
		page.on('request', (request) => requests.push(request.url()));
		await page.route('**/*', (route) => {
			const url = new URL(route.request().url());
			if (url.origin !== origin) return route.abort();
			if (url.pathname === '/ordinary') return route.fulfill({ json: { ordinary: true } });
			if (url.pathname === '/frame')
				return route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>嵌入题目</p>' });
			return route.fulfill({
				contentType: 'text/html',
				body:
					'<!doctype html><meta charset="utf-8">' +
					'<h1>练习题测试页面</h1><p id="clip">图片题<img src="' +
					png +
					'" alt="试题图片"></p>'
			});
		});
		const devtools = await page.context().newCDPSession(page);
		await devtools.send('Page.enable');
		await devtools.send('Runtime.enable');
		await installUserscripts(devtools);
		await page.goto(origin + '/exercise');
		const frame = (await devtools.send('Page.getFrameTree')).frameTree.frame;
		async function world(name, frameId = frame.id) {
			const { executionContextId } = await devtools.send('Page.createIsolatedWorld', { frameId, worldName: name });
			return async (expression) => {
				const res = await devtools.send('Runtime.evaluate', {
					expression,
					contextId: executionContextId,
					awaitPromise: true,
					returnByValue: true
				});
				assert.ok(!res.exceptionDetails, JSON.stringify(res.exceptionDetails));
				return res.result.value;
			};
		}
		const fromOriginal = (expression) => page.evaluate(expression);
		const fromCompanion = await world('plus-companion');
		assert.equal(await fromOriginal('typeof OCS'), 'object', errors.join('\n'));
		const panel = page.locator('#ocs-plus-companion');
		const pane = panel.locator('aside');
		const button = (name) => panel.getByRole('button', { name, exact: true });
		const openPanel = button('打开 OCS Plus 搭档');
		const closePanel = button('关闭搭档面板');
		const screenshot = (name) => screenshots && pane.screenshot({ path: path.join(screenshots, name + '.png') });
		await openPanel.click();
		await pane.getByText('待连接', { exact: true }).waitFor();
		await require('./companion-updates.cjs')(page, panel, fromCompanion);
		const nav = panel.getByRole('navigation', { name: '搭档导航' });
		const content = pane.locator('main');
		const hasHorizontalOverflow = () => content.evaluate((element) => element.scrollWidth > element.clientWidth + 1);
		assert.equal(await nav.getByRole('button').count(), 5);
		const rail = await nav.boundingBox();
		assert.ok(rail.height > rail.width && rail.x + rail.width <= (await content.boundingBox()).x + 1);
		await screenshot('connection');
		await button('记录').click();
		await pane.getByRole('heading', { name: '还没有搜题记录' }).waitFor();
		await button('去搜题').click();
		await pane.getByRole('heading', { name: '手动搜题' }).waitFor();
		await button('接入').click();
		await button('复制题库配置').click();
		const config = await fromCompanion('clipboardFixture');
		assert.ok(config.includes('localhost:0') && !config.includes(mockKey));
		await closePanel.click();
		await importConfig(page, config);
		console.log(`Official ${officialVersion} title-bank dialog imported the generated configuration.`);

		await openPanel.click();
		await button('模型').click();
		await panel.getByRole('button', { name: /添加\s*自定义\s*提供商/ }).click();
		await panel.getByLabel('提供商名称').fill('演示模型服务');
		await panel.getByLabel('API 地址').fill('https://models.fixture.invalid/v1');
		await panel.getByLabel('API Key', { exact: true }).fill(mockKey);
		await button('保存并读取模型').click();
		for (const id of ['swift-v1', 'atlas-v2', 'reviewer-v3']) {
			await panel
				.locator('.catalog .model-row')
				.filter({ hasText: id })
				.getByRole('button', { name: '添加', exact: true })
				.click();
		}
		await pane.getByText('已启用 3 个', { exact: true }).waitFor();
		await panel
			.locator('.model-row')
			.filter({ hasText: 'swift-v1' })
			.getByRole('button', { name: '测试', exact: true })
			.click();
		await pane.getByText('swift-v1 连通，测试题答对了。').waitFor();
		await pane.locator('.provider-row').getByRole('button', { name: '收起' }).click();
		await screenshot('models');
		if (/^5\.1[23]\./.test(officialVersion)) {
			if (/^5\.13\./.test(officialVersion)) {
				await require('./companion-zhs-training.cjs')({
					browser,
					storageState: await page.context().storageState(),
					installUserscripts,
					png
				});
			}
			await require('./companion-chaoxing-practice.cjs')({
				browser,
				origin,
				storageState: await page.context().storageState(),
				installUserscripts
			});
		}

		const nativeAsk = (question, options = {}) =>
			`(${async function search(q, opts) {
				const source = opts.config
					? OCS.AnswerWrapperParser.from(opts.config)
					: OCS.CommonProject.scripts.settings.cfg.answererWrappers;
				const originalFetch = globalThis.fetch;
				const infos = await OCS.defaultAnswerWrapperHandler(source, q);
				const picked = [];
				if (['single', 'multiple', 'judgement', 'completion'].includes(q.type)) {
					const controls = q.options.split('\n').map((item) => {
						const button = document.createElement('button');
						button.innerText = item;
						return button;
					});
					const native = OCS.createDefaultQuestionResolver({ answerSeparators: ['#'] });
					await native[q.type](infos, controls, (_type, selected) => picked.push(selected));
				}
				return {
					answer: infos[0].results[0]?.answer,
					picked,
					error: infos[0].error,
					restored: globalThis.fetch === originalFetch
				};
			}.toString()})(${JSON.stringify(question)}, ${JSON.stringify(options)})`;
		const question = (title, more = {}) => ({ title, options: '青色\n蓝色\n紫色', type: 'single', ...more });
		await page.evaluate(() => {
			globalThis.normalRace = Promise.race;
			globalThis.normalUrlString = URL.prototype.toString;
			globalThis.normalResponseJson = Response.prototype.json;
			globalThis.normalResponseBody = Object.getOwnPropertyDescriptor(Response.prototype, 'body').get;
			globalThis.bridgeRequests = 0;
			document.addEventListener('ocs-plus-companion:1:request', () => globalThis.bridgeRequests++);
			document.addEventListener(
				'ocs-plus-companion:1:request',
				(event) => {
					const envelope = JSON.parse(event.detail);
					const { id } = JSON.parse(envelope.payload);
					document.dispatchEvent(
						new CustomEvent('ocs-plus-companion:1:reply', {
							detail: JSON.stringify({
								payload: JSON.stringify({ id, result: { answer: 'C' } }),
								signature: '0'.repeat(64)
							})
						})
					);
				},
				{ once: true }
			);
		});
		const [first, second] = await Promise.all([
			fromOriginal(nativeAsk(question('并发甲'))),
			fromOriginal(nativeAsk(question('并发乙')))
		]);
		assert.deepEqual([first.picked, second.picked], [['蓝色'], ['青色']]);
		assert.equal(await fromOriginal('bridgeRequests'), 2);
		await pane.getByText('本页收题', { exact: true }).waitFor();
		assert.ok(first.restored && second.restored);
		assert.equal(
			await page.evaluate(
				() =>
					normalRace === Promise.race &&
					normalUrlString === URL.prototype.toString &&
					normalResponseJson === Response.prototype.json &&
					normalResponseBody === Object.getOwnPropertyDescriptor(Response.prototype, 'body').get
			),
			true
		);
		assert.deepEqual(await fromOriginal('window.fetch("/ordinary").then(response => response.json())'), {
			ordinary: true
		});
		const mixed = await page.evaluate(async (query) => {
			const native = {
				name: '普通题库',
				url: location.origin + '/ordinary',
				method: 'post',
				handler: 'return response => response.ordinary ? [["普通题目", "A"]] : []'
			};
			const wrappers = OCS.CommonProject.scripts.settings.cfg.answererWrappers;
			const race = Promise.race;
			const infos = await OCS.defaultAnswerWrapperHandler([...wrappers, native], query);
			return {
				restored: Promise.race === race,
				answers: Object.fromEntries(infos.map((entry) => [entry.name, entry.results[0]?.answer]))
			};
		}, question('并发的普通题库和搭档'));
		assert.deepEqual(mixed, { restored: true, answers: { 'OCS Plus 搭档': 'B', 普通题库: 'A' } });
		assert.equal(await fromOriginal('bridgeRequests'), 3);
		assert.equal(requests.filter((url) => url === origin + '/ordinary').length, 2);
		assert.equal(requests.filter((url) => url.includes('localhost:0')).length, 0);
		if (/^5\.1[1-3]\./.test(officialVersion)) {
			// The local bridge must cap the whole UTF-8 response, including the question title.
			const sizeError = await page.evaluate(async () => {
				const wrappers = OCS.CommonProject.scripts.settings.cfg.answererWrappers;
				const [info] = await OCS.defaultAnswerWrapperHandler(wrappers, { title: '题'.repeat(334000) });
				return info.error;
			});
			assert.match(sizeError, /响应内容超过大小限制/);
			console.log('The companion preserved the OCS UTF-8 response limit.');
			await require('./companion-zhs-work.cjs')({
				browser,
				storageState: await page.context().storageState(),
				installUserscripts
			});
		}
		console.log(
			'Concurrent requests match the correct native controls, forged reply rejected, regular fetch untouched.'
		);

		await closePanel.click();
		await fromOriginal('OCS.RenderScript.methods.pin(OCS.CommonProject.scripts.onlineSearch)');
		const originalSearch = page.getByPlaceholder('输入题目，请尽量保证题目完整，不要漏字');
		await originalSearch.fill('实际原版在线搜题');
		await page.getByRole('button', { name: '搜索', exact: true }).click();
		const bankResults = page.locator('.search-info-details').filter({ hasText: 'OCS Plus 搭档' });
		await bankResults.getByText('共 1 个结果', { exact: true }).waitFor();
		const completion = await fromOriginal(nativeAsk(question('填空题答案', { type: 'completion', options: '' })));
		assert.deepEqual(completion.picked, ['148']);
		const multiple = question('选出可回收材料', { type: 'multiple', options: '旧报纸\n剩饭\n铁罐\n果皮' });
		const judgement = question('非空字符串的布尔值为真', { type: 'judgement', options: '错误\n正确' });
		const blanks = question('两个空分别填写省会和省份', { type: 'completion', options: '\n' });
		const short = question('为什么变量需要命名？', { type: 'completion', options: '' });
		assert.deepEqual((await fromOriginal(nativeAsk(multiple))).picked, ['旧报纸', '铁罐']);
		assert.deepEqual((await fromOriginal(nativeAsk(judgement))).picked, ['正确']);
		assert.deepEqual((await fromOriginal(nativeAsk(blanks))).picked, ['杭州', '浙江']);
		const literalBlanks = question('列表和分隔符原样填写', { type: 'completion', options: '\n', blank_count: 2 });
		const literalResult = await fromOriginal(nativeAsk(literalBlanks));
		assert.deepEqual(JSON.parse(literalResult.answer), ['[1,2,3]', 'C#|D;E']);
		assert.deepEqual(literalResult.picked, ['[1,2,3]', 'C#|D;E']);
		await originalSearch.fill('（填空题）列表和分隔符原样填写');
		await page.getByRole('button', { name: '搜索', exact: true }).click();
		const resultCodes = page.locator('.search-result .answer code');
		await resultCodes.filter({ hasText: 'C#|D;E' }).waitFor({ state: 'attached' });
		assert.deepEqual(await resultCodes.allTextContents(), ['[1,2,3]', 'C#|D;E']);
		const noAnswer = await fromOriginal(nativeAsk(question('没有把握的填空', { type: 'completion', options: '' })));
		assert.equal(noAnswer.answer, undefined);
		assert.deepEqual(noAnswer.picked, []);
		assert.deepEqual((await fromOriginal(nativeAsk(short))).picked, ['变量名帮助读者理解数据的用途。']);
		const html = await fromOriginal(nativeAsk(question('HTML 填空', { type: 'completion', options: '' })));
		assert.deepEqual(html.picked, []);
		assert.match(html.error, /核对/);
		assert.deepEqual(
			(await fromOriginal(nativeAsk(question('程序运算符', { type: 'completion', options: '' })))).picked,
			['x <= 5 && i < n']
		);
		assert.deepEqual(
			(await fromOriginal(nativeAsk(question('实体核对', { type: 'completion', options: '' })))).picked,
			[]
		);
		console.log('Original online search and compatible text completion work; no HTML is handed to the native editor.');

		await openPanel.click();
		await betaChecks.fallbackBudget({ page, panel, fromCompanion, question });
		await button('策略').click();
		await button('联合答题').click();
		const add = panel.getByLabel('添加参与模型');
		await add.selectOption({ label: '演示模型服务 · swift-v1' });
		const threads = panel.getByLabel('同题次数').first();
		await threads.fill('3');
		await threads.press('Tab');
		const threshold = panel.getByLabel('最低一致率（%）', { exact: true });
		await threshold.fill('100');
		await threshold.press('Tab');
		const objectiveRule = panel.getByLabel('客观题', { exact: true });
		const subjectiveRule = panel.getByLabel('主观题', { exact: true });
		await objectiveRule.selectOption('confidence-then-summary');
		await subjectiveRule.selectOption('summary');
		await panel.getByLabel('总结模型', { exact: true }).selectOption({ label: '演示模型服务 · reviewer-v3' });
		const homeworkState = await page.context().storageState();
		await betaChecks.groups({ page, fromOriginal, fromCompanion, nativeAsk });
		await objectiveRule.selectOption('confidence');
		await subjectiveRule.selectOption('manual');
		const pythonChoice = [
			'1. (单选题)Python语句print(type({1:1,2:2,3:3,4:4}))的输出结果是（ ）。',
			"A. <class 'tuple'>",
			"B. <class 'dict'>",
			"C. <class 'set'>",
			"D. <class 'frozenset'>"
		].join('\n');
		await closePanel.click();
		await originalSearch.fill(pythonChoice);
		await page.getByRole('button', { name: '搜索', exact: true }).click();
		await openPanel.click();
		await button('记录').click();
		await pane.getByText(/一致 3 \/ 3 · 阈值 100%/).waitFor();
		const originalResult = await bankResults.getByText(/共 [01] 个结果/).innerText();
		assert.equal(originalResult.trim(), '共 1 个结果', await pane.locator('.result').innerText());
		assert.match(await pane.locator('.answer-box').innerText(), /\bB\b/);
		await pane.getByText('查看完整题目', { exact: true }).click();
		assert.match(await pane.locator('.full-question p').innerText(), /frozenset/);
		const pythonRequests = await fromCompanion(
			'networkFixture.filter(call => call.question.includes("Python语句print"))'
		);
		assert.equal(pythonRequests.length, 3);
		assert.deepEqual(pythonRequests[0].optionItems, [
			{ label: 'A', text: "<class 'tuple'>" },
			{ label: 'B', text: "<class 'dict'>" },
			{ label: 'C', text: "<class 'set'>" },
			{ label: 'D', text: "<class 'frozenset'>" }
		]);
		const partialTitle = '2.（单选题）只复制了部分选项\nA. 甲\nC. 丙';
		const partial = await fromOriginal(nativeAsk({ title: partialTitle, options: '', type: 'unknown' }));
		assert.equal(partial.answer, undefined, 'Missing labels must not be inferred as valid choices.');
		const pasted = (title) => fromOriginal(nativeAsk({ title, options: '', type: 'unknown' }));
		assert.equal(
			await pasted('（多选题）选出可回收材料\nA.旧报纸\nB.剩饭\nC.铁罐\nD.果皮').then((r) => r.answer),
			'AC'
		);
		assert.equal(await pasted('【判断题】非空字符串的布尔值为真\nA.错误\nB.正确').then((r) => r.answer), '正确');
		assert.equal(await pasted('（单选题）含属性访问的片段\nA.value\nB.value').then((r) => r.answer), undefined);
		const heldBlanks = await pasted('（填空题）两个空分别填写省会和省份');
		assert.match(heldBlanks.error, /主观题.*人工/);
		console.log('Pasted Python question returns B at 100% consensus; incomplete option lists stay unfilled.');
		await button('策略').click();
		const subjective = panel.getByLabel('主观题', { exact: true });
		await subjective.selectOption('selected');
		await panel.getByLabel('优先采用', { exact: true }).selectOption({ label: '演示模型服务 · swift-v1' });
		assert.deepEqual(JSON.parse((await pasted('（填空题）两个空分别填写省会和省份')).answer), ['杭州', '浙江']);
		assert.deepEqual((await fromOriginal(nativeAsk(blanks))).picked, ['杭州', '浙江']);
		assert.deepEqual(JSON.parse((await pasted('（简答题）为什么变量需要命名？')).answer), [
			'变量名帮助读者理解数据的用途。'
		]);
		await threshold.fill('67');
		await threshold.press('Tab');
		await add.selectOption({ label: '演示模型服务 · atlas-v2' });
		const voted = await fromOriginal(nativeAsk(question('多模型投票')));
		assert.deepEqual(voted.picked, ['蓝色']);
		await threshold.fill('100');
		await threshold.press('Tab');
		await subjective.selectOption('summary');
		await panel.getByLabel('总结模型', { exact: true }).selectOption({ label: '演示模型服务 · reviewer-v3' });
		if (screenshots) await pane.locator('.rule-card').screenshot({ path: path.join(screenshots, 'answer-rules.png') });
		const beforeSummary = await fromCompanion('networkFixture.length');
		assert.deepEqual((await fromOriginal(nativeAsk(short))).picked, ['便于阅读和维护。']);
		const summaryCalls = await fromCompanion(
			`networkFixture.slice(${beforeSummary}).filter(call => call.question.includes("变量需要命名")).map(({model, reports}) => ({model, reports}))`
		);
		assert.deepEqual(
			summaryCalls
				.slice(0, -1)
				.map((call) => call.model)
				.sort(),
			['atlas-v2', 'swift-v1', 'swift-v1', 'swift-v1']
		);
		assert.equal(summaryCalls.at(-1).model, 'reviewer-v3');
		assert.deepEqual(summaryCalls.at(-1).reports, [
			['变量名帮助读者理解数据的用途。'],
			['变量名帮助读者理解数据的用途。'],
			['变量名帮助读者理解数据的用途。'],
			['清楚描述变量的意义。']
		]);
		await button('记录').click();
		await pane.locator('.answer-box').getByText('便于阅读和维护。').waitFor();
		assert.equal(
			await pane
				.locator('.result')
				.getByText(/一致.*阈值/)
				.count(),
			0
		);
		await button('策略').click();
		await panel.getByLabel('客观题').selectOption('summary');
		await betaChecks.budget({ page, fromOriginal, fromCompanion, nativeAsk, question });
		await subjective.selectOption('manual');
		console.log(
			'Multiple choice, reversed true/false labels, multi-blank and short answer pass lookup and native resolution.'
		);
		await content.evaluate((element) => element.scrollTo(0, 0));
		await screenshot('strategy');
		const summary = await fromOriginal(nativeAsk(question('总结模型核对')));
		assert.deepEqual(summary.picked, ['紫色']);
		await button('记录').click();
		await pane.getByText('总结 · 演示模型服务 / reviewer-v3').waitFor();
		await screenshot('records');
		console.log('Repeated sampling, threshold vote, independent summary model and call details pass.');

		await button('策略').click();
		await panel.getByLabel('客观题').selectOption('manual');
		const hold = panel.getByLabel('等待人工选择（秒）');
		await hold.fill('15');
		await hold.press('Tab');
		await page.evaluate(() => {
			const child = document.createElement('iframe');
			child.src = '/frame';
			document.body.append(child);
		});
		await page.frameLocator('iframe').getByText('嵌入题目').waitFor();
		const childFrame = page.frame({ url: origin + '/frame' });
		const inFrame = (expression) => childFrame.evaluate(expression);
		await button('记录').click();
		const awaiting = inFrame(nativeAsk(question('人工核对题'), { config }));
		await panel.getByText(/原版仍在等待/).waitFor();
		await betaChecks.review({ page, panel, pane, inFrame, question, nativeAsk, config });
		await panel.getByRole('button', { name: /^待核对\s*\d+$/ }).click();
		assert.ok((await pane.locator('.history-row .badge').allTextContents()).every((status) => status === '待核对'));
		await panel.getByRole('button', { name: /^全部\s*\d+$/ }).click();
		await panel.getByRole('button', { name: '采用并回传' }).first().click();
		assert.deepEqual((await awaiting).picked, ['蓝色']);
		const awaitingLiteral = inFrame(nativeAsk(literalBlanks, { config }));
		await pane.getByText(/原版仍在等待/).waitFor();
		await panel.getByRole('button', { name: '采用并回传' }).first().click();
		assert.deepEqual((await awaitingLiteral).picked, ['[1,2,3]', 'C#|D;E']);
		await pane.locator('.answer-box').getByText('[1,2,3]#C#|D;E', { exact: true }).waitFor();
		await button('策略').click();
		await hold.fill('1');
		await hold.press('Tab');
		await button('记录').click();
		const expiring = inFrame(nativeAsk(question('到期核对题'), { config }));
		await pane.getByText(/原版仍在等待/).waitFor();
		assert.equal((await expiring).answer, undefined);
		await pane.getByText('本次查询已结束，可查看或复制候选。').waitFor();
		assert.equal(await pane.getByRole('button', { name: '采用并回传' }).count(), 0);
		assert.ok(await panel.locator('.review-count').isHidden());
		const leaving = fromOriginal(nativeAsk(question('跳过请求')));
		await pane.getByText('跳过请求').first().waitFor();
		await button('跳过本题').click();
		assert.match((await leaving).error, /已跳过/);
		console.log('Picking a candidate works from the top panel while the iframe request waits; skip aborts a request.');

		await button('策略').click();
		await button('普通模式').click();
		await panel.getByLabel('题库优先，AI 兜底').check();
		await button('管理题库').click();
		await button('添加 JSON 题库').click();
		await panel.getByLabel('题库名称').fill('演示题库');
		await panel.getByLabel('接口地址', { exact: true }).fill('https://bank.fixture.invalid/bank');
		await panel.getByLabel('结果路径').fill('data.items');
		await panel.getByLabel('结果中题干的路径').fill('question');
		await button('保存题库').click();
		assert.deepEqual((await fromOriginal(nativeAsk(question('题库命中')))).picked, ['紫色']);
		const literal = await fromOriginal(
			nativeAsk(question('题库完整选项', { options: '甲组\n乙组\n丙组\n甲组 | 乙组' }))
		);
		assert.equal(literal.answer, 'D');
		assert.deepEqual(literal.picked, ['甲组 | 乙组']);
		assert.equal(
			await fromCompanion('networkFixture.filter(item => item.model && item.question === "题库完整选项").length'),
			0
		);
		const bankFill = (title) =>
			fromOriginal(nativeAsk(question(title, { type: 'completion', options: '\n', blank_count: 2 })));
		assert.deepEqual((await bankFill('题库结构化填空')).picked, ['[1,2,3]', 'C#']);
		assert.deepEqual((await bankFill('题库旧式多空')).picked, ['左', '右']);
		await betaChecks.bank({ page, fromOriginal, fromCompanion, nativeAsk });
		assert.deepEqual((await fromOriginal(nativeAsk(question('题库查不到')))).picked, ['蓝色']);
		const network = await fromCompanion('networkFixture');
		assert.equal(network.filter((call) => call.question === '题库命中' && call.model).length, 0);
		assert.equal(network.filter((call) => call.question === '题库查不到' && call.model).length, 1);
		assert.ok(network.filter((call) => call.model).every((call) => call.key === 'Bearer ' + mockKey));
		const wrong = config.replace(/[a-f0-9]{64}/, '0'.repeat(64));
		assert.match((await fromOriginal(nativeAsk(question('未配对'), { config: wrong }))).error, /搭档未连接/);
		console.log('Bank hit avoids a model call, bank miss falls back to AI, incorrect pairing fails closed.');

		await panel.getByLabel('允许题目图片').check();
		await button('模型').click();
		await panel
			.locator('.model-row')
			.filter({ hasText: 'swift-v1' })
			.getByRole('button', { name: '编辑', exact: true })
			.click();
		await panel.getByLabel('允许图片输入').check();
		await button('保存模型').click();
		const img = await fromOriginal(
			nativeAsk(
				question('图片自动题 https://fixture.chaoxing.com/thing.png', {
					images: [png],
					suggestion_title: '图片自动题 [图片1]'
				})
			)
		);
		assert.deepEqual(img.picked, ['蓝色']);
		await betaChecks.images({ page, panel, pane, inFrame, nativeAsk, fromCompanion, png, config });
		await button('搜题').click();
		await screenshot('search');
		await page.evaluate(() => {
			const range = document.createRange();
			range.selectNode(document.getElementById('clip'));
			document.getSelection().removeAllRanges();
			document.getSelection().addRange(range);
		});
		await button('读取网页划选').click();
		await panel.locator('.preview img').waitFor();
		await button('开始搜题').click();
		await pane.getByText('已找到答案', { exact: false }).waitFor();
		assert.equal(await fromCompanion('networkFixture.filter(item => item.images === 1).length'), 2);
		console.log('Native image forwarding and manual page selection pass.');

		await button('模型').click();
		await button('添加提供商').click();
		await panel.getByRole('button', { name: /添加 DeepSeek 提供商/ }).click();
		await panel.getByLabel('API Key', { exact: true }).fill(mockKey);
		await button('保存并读取模型').click();
		await panel
			.locator('.catalog .model-row')
			.filter({ hasText: 'deepseek-flash' })
			.getByRole('button', { name: '添加', exact: true })
			.click();
		const deepseekModel = panel.locator('.model-row').filter({ hasText: 'deepseek-flash' });
		await deepseekModel.getByRole('button', { name: '编辑', exact: true }).click();
		const effort = panel.getByLabel('思考强度', { exact: true });
		assert.deepEqual(await effort.locator('option').allTextContents(), [
			'接口默认（高）',
			'关闭思考',
			'低',
			'高',
			'最高'
		]);
		await effort.selectOption('max');
		await panel.getByRole('checkbox', { name: '联网搜索', exact: true }).check();
		await pane.getByText(/当前为深度思考搜索/).waitFor();
		await pane.locator('.deepseek-settings').scrollIntoViewIfNeeded();
		await screenshot('deepseek-settings');
		await button('保存模型').click();
		await deepseekModel.getByRole('button', { name: '测试联网', exact: true }).click();
		await pane.getByText(/DeepSeek 联网成功/).waitFor();
		await button('策略').click();
		await panel.getByLabel('默认模型', { exact: true }).selectOption({ label: 'DeepSeek · deepseek-flash' });
		assert.deepEqual((await fromOriginal(nativeAsk(question('DeepSeek 时效题')))).picked, ['蓝色']);
		await button('记录').click();
		await pane.getByText('已联网', { exact: true }).waitFor();
		assert.match(await pane.innerText(), /搜索 2 次 · 阅读 1 页/);
		await pane.getByText('查看 2 个来源', { exact: true }).click();
		assert.equal(
			await pane.getByRole('link', { name: 'DeepSeek 官方更新日志' }).getAttribute('href'),
			'https://api-docs.deepseek.com/zh-cn/updates/'
		);
		assert.equal(await pane.getByRole('link', { name: '测试非法链接' }).count(), 0);
		await screenshot('deepseek-results');
		const deepCall = await fromCompanion(
			'networkFixture.find(item => item.question === "DeepSeek 时效题" && item.model)'
		);
		assert.deepEqual(deepCall.tools, [{ type: 'deepseek_web_search' }]);
		assert.deepEqual(deepCall.thinking, { type: 'enabled' });
		assert.deepEqual(deepCall.format, { type: 'text' });
		assert.equal(deepCall.effort, 'max');
		await button('模型').click();
		await deepseekModel.getByRole('button', { name: '编辑', exact: true }).click();
		await panel.getByLabel('思考强度', { exact: true }).selectOption('none');
		await pane.getByText(/当前为普通联网搜索/).waitFor();
		await button('保存模型').click();
		await fromOriginal(nativeAsk(question('DeepSeek 不需要检索')));
		await button('记录').click();
		await pane.getByText('本次未联网', { exact: true }).waitFor();
		const fastCall = await fromCompanion(
			'networkFixture.find(item => item.question === "DeepSeek 不需要检索" && item.model)'
		);
		assert.deepEqual(fastCall.thinking, { type: 'disabled' });
		assert.equal(fastCall.effort, 'none');
		console.log('DeepSeek search, custom thinking effort, sources, and no-search indication pass.');

		await button('模型').click();
		await button('添加提供商').click();
		await panel.getByRole('button', { name: '添加 MiMo 提供商', exact: true }).click();
		await panel.getByLabel('API Key', { exact: true }).fill(mockKey);
		await button('保存并读取模型').click();
		await panel
			.locator('.catalog .model-row')
			.filter({ hasText: 'mimo-v2.6-flash' })
			.getByRole('button', { name: '添加', exact: true })
			.click();
		const mimoModel = panel.locator('.model-row').filter({ hasText: 'mimo-v2.6-flash' });
		const mimoSearch = panel.locator('.mimo-settings').getByLabel('联网搜索', { exact: true });
		const editMiMo = () => mimoModel.getByRole('button', { name: '编辑', exact: true }).click();
		const mimoCall = (title) =>
			fromCompanion(
				`networkFixture.find(item => item.model === 'mimo-v2.6-flash' && item.question === ${JSON.stringify(title)})`
			);
		await editMiMo();
		assert.equal(await mimoSearch.inputValue(), '');
		await mimoSearch.selectOption('auto');
		await button('保存模型').click();
		await mimoModel.getByRole('button', { name: '测试联网', exact: true }).click();
		await pane.getByText(/MiMo 联网成功，接口返回 1 个来源/).waitFor();
		await button('策略').click();
		await panel.getByLabel('默认模型', { exact: true }).selectOption({ label: 'MiMo · mimo-v2.6-flash' });
		assert.deepEqual((await fromOriginal(nativeAsk(question('MiMo 按需时效题')))).picked, ['蓝色']);
		const autoCall = await mimoCall('MiMo 按需时效题');
		assert.deepEqual(autoCall.tools, [{ type: 'web_search', max_keyword: 3, limit: 1, force_search: false }]);
		assert.equal(autoCall.toolChoice, 'auto');
		assert.equal(autoCall.format, undefined);
		await button('记录').click();
		await pane.getByText('搜索 3 次 · 阅读 1 页', { exact: true }).waitFor();
		const mimoSources = pane.locator('details').filter({ hasText: 'MiMo 官方更新日志' });
		await mimoSources.getByText('查看 1 个来源', { exact: true }).click();
		assert.equal(
			await mimoSources.getByRole('link', { name: 'MiMo 官方更新日志', exact: true }).getAttribute('href'),
			'https://mimo.mi.com/docs/zh-CN/updates/feature/platform'
		);
		assert.equal(await mimoSources.getByRole('link').count(), 1);
		await screenshot('mimo-results');
		assert.deepEqual((await fromOriginal(nativeAsk(question('MiMo 按需未返回搜索记录')))).picked, ['蓝色']);

		await button('模型').click();
		await editMiMo();
		assert.equal(await mimoSearch.inputValue(), 'auto');
		await mimoSearch.selectOption('force');
		await screenshot('mimo-settings');
		await button('保存模型').click();
		assert.deepEqual((await fromOriginal(nativeAsk(question('MiMo 强制时效题')))).picked, ['蓝色']);
		assert.deepEqual((await mimoCall('MiMo 强制时效题')).tools, [
			{ type: 'web_search', max_keyword: 3, limit: 1, force_search: true }
		]);
		const missing = await fromOriginal(nativeAsk(question('MiMo 强制未返回搜索记录')));
		assert.deepEqual(missing.picked, []);
		assert.match(missing.error, /MiMo 未返回联网搜索记录/);

		await editMiMo();
		await mimoSearch.selectOption('');
		await button('保存模型').click();
		assert.deepEqual((await fromOriginal(nativeAsk(question('MiMo 关闭联网')))).picked, ['蓝色']);
		const offCall = await mimoCall('MiMo 关闭联网');
		assert.equal(offCall.tools, undefined);
		assert.deepEqual(offCall.format, { type: 'json_object' });
		console.log(
			'MiMo auto and forced search, source display, missing search evidence, and JSON mode with search off pass.'
		);
		await betaChecks.history({ page, panel, pane, fromOriginal, fromCompanion, nativeAsk, question });

		await page.setViewportSize({ width: 390, height: 600 });
		await button('接入').click();
		const box = await pane.boundingBox();
		assert.ok(box.width <= 390 && box.height <= 600);
		const bottomNav = await nav.boundingBox();
		assert.ok(
			bottomNav.width > bottomNav.height &&
				bottomNav.y >= (await content.boundingBox()).y + (await content.boundingBox()).height - 1
		);
		await screenshot('mobile');
		for (const name of ['模型', '策略', '搜题', '记录', '接入']) {
			await button(name).click();
			assert.equal(await nav.getByRole('button', { name }).getAttribute('aria-current'), 'page');
			assert.equal(await hasHorizontalOverflow(), false, 'Horizontal overflow on mobile: ' + name);
		}
		assert.deepEqual(errors, []);
		console.log('Mobile layout passes.');
		await require('./companion-window.cjs')(page, devtools, async () => {
			const answered = await fromOriginal(nativeAsk(question('MiMo 关闭联网')));
			assert.deepEqual(answered.picked, ['蓝色']);
		});
		await require('./companion-chaoxing-work.cjs')({
			browser,
			origin,
			storageState: homeworkState,
			installUserscripts
		});
	} finally {
		await browser.close();
	}
}

run().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
