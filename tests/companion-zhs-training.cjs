const assert = require('node:assert/strict');

// Two isolated script worlds, with the official worker reading a local exercise.
// Check the page, the companion request log and the retry records independently.
const origin = 'https://exam-hub.polymas.com';
const rows = ['空白', '草稿', '图片', '只读', '等待输入', '题干换页', '编辑器换页', '第二个空白'];
const html =
	'<!doctype html><meta charset="utf-8"><style>.tiptap{min-height:28px}</style>' +
	rows
		.map(
			(label, i) =>
				'<div class="question-item"><div class="title-box">填空题</div>' +
				'<div class="qeustion-content"><div class="markdown-latex-container">模拟填空' +
				label +
				'</div></div>' +
				'<div class="polymas-editor-container-component"><div class="tiptap" contenteditable="' +
				(i !== 3) +
				'"><p>' +
				(i === 1 ? '勿转发的虚构文本' : i === 2 ? '<img src="/local-mark.png">' : '') +
				'</p></div></div></div>'
		)
		.join('');

module.exports = async ({ browser, storageState, installUserscripts, png }) => {
	const context = await browser.newContext({
		serviceWorkers: 'block',
		storageState: { cookies: [], origins: [{ origin, localStorage: storageState.origins[0].localStorage }] }
	});
	const errors = [];
	const url = origin + '/stu/answer-homework';
	try {
		await context.route('**/*', (route) => {
			const q = route.request(),
				t = new URL(q.url());
			if (q.isNavigationRequest() && q.url() === url)
				return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
			if (t.origin === origin && t.pathname === '/local-mark.png')
				return route.fulfill({ contentType: 'image/png', body: Buffer.from(png.split(',')[1], 'base64') });
			return route.abort();
		});
		const page = await context.newPage();
		page.on('pageerror', (error) => errors.push(error.message));
		await page.addInitScript(() => {
			const prefix = 'fixture.original-ocs.';
			localStorage.setItem(prefix + 'zhs.work.readNotes', 'true');
			localStorage.setItem(prefix + 'zhs.work.workDelay', '1');
			localStorage.setItem(prefix + 'common.settings.thread', '3');
			localStorage.setItem(prefix + 'common.settings.period', '1');
			localStorage.setItem(prefix + 'common.settings.enableQuestionCaches', 'false');
			globalThis.replies = 0;
			document.addEventListener('ocs-plus-companion:1:reply', (e) => {
				if (JSON.parse(JSON.parse(e.detail).payload).result) globalThis.replies++;
			});
		});
		const cdp = await context.newCDPSession(page);
		await cdp.send('Page.enable');
		await installUserscripts(cdp);
		await page.goto(url);
		await page.waitForFunction(
			() => globalThis.replies === 8 && document.querySelectorAll('.tiptap')[7].textContent.includes('148'),
			undefined,
			{ timeout: 25000 }
		);
		const state = await page.evaluate(() => {
			const records = Object.entries(localStorage)
				.filter(([key]) => key.startsWith('fixture.plus-companion.companion.record:'))
				.map(([, value]) => JSON.parse(value))
				.filter((record) => record.site === location.hostname);
			return {
				filled: [...document.querySelectorAll('.tiptap')].map((el) => [
					el.textContent.trim(),
					el.querySelectorAll('img').length
				]),
				storedDraft: /勿转发|local-mark/.test(JSON.stringify(records)),
				count: records.length,
				protectedCount: records.filter(
					(record) =>
						record.status === 'error' &&
						!record.retry &&
						!record.imagePage &&
						!record.imageRetryUntil &&
						/保留草稿|不可编辑|已变化/.test(record.message)
				).length
			};
		});
		const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {
			frameId: (await cdp.send('Page.getFrameTree')).frameTree.frame.id,
			worldName: 'plus-companion'
		});
		const { result } = await cdp.send('Runtime.evaluate', {
			expression: 'networkFixture.filter(call=>call.model).map(call=>call.question).sort()',
			contextId: executionContextId,
			returnByValue: true
		});
		assert.deepEqual(
			result.value,
			['模拟填空空白', '模拟填空等待输入', '模拟填空题干换页', '模拟填空编辑器换页', '模拟填空第二个空白'].sort()
		);
		assert.deepEqual(state.filled, [
			['148', 0],
			['勿转发的虚构文本', 0],
			['', 1],
			['', 0],
			['另行键入', 0],
			['', 0],
			['', 0],
			['148', 0]
		]);
		assert.equal(state.storedDraft, false);
		assert.equal(state.count, 8);
		assert.equal(state.protectedCount, 6);
		assert.deepEqual(errors, []);
		console.log(
			'Zhihuishu training kept text, images, locked fields and edits made during requests, and stopped for changed headings or targets. No draft was forwarded or stored.'
		);
	} finally {
		await context.close();
	}
};
