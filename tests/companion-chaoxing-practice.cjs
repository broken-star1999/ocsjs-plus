const assert = require('node:assert/strict');

module.exports = async function checkPractice({ browser, origin, storageState, installUserscripts }) {
	const site = 'https://mobilelearn.chaoxing.com';
	const url = site + '/page/quiz/stu/answerQuestion2';
	for (const item of storageState.origins) if (item.origin === origin) item.origin = site;
	const context = await browser.newContext({
		storageState,
		viewport: { width: 412, height: 915 },
		hasTouch: true,
		isMobile: true,
		serviceWorkers: 'block'
	});
	try {
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (error) => errors.push(error.message));
		const questions = [
			[
				'blank',
				'填空一',
				'<div class="option-fill-list"><div><input type="text" class="ofl-ipt" onchange="this.dataset.changed=1"></div></div>'
			],
			['blank', '填空二', '<div class="option-result"><textarea></textarea></div>'],
			[
				'true-false',
				'判断',
				'<div class="option-result" onclick="this.classList.add(\'active\')">对</div><div class="option-result" onclick="this.classList.add(\'active\')">错</div>'
			]
		];
		const html =
			'<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><body><main class="left-question-list">' +
			questions
				.map(
					([kind, title, controls]) =>
						`<div class="question-item ${kind}"><div class="question-name"><div class="html-content-box">本地示例${title}</div></div><div class="answer-content">${controls}</div></div>`
				)
				.join('') +
			'</main></body></html>';
		await context.route('**/*', (route) => {
			if (route.request().url() === url && route.request().method() === 'GET' && route.request().isNavigationRequest())
				return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
			return route.abort('internetdisconnected');
		});
		const devtools = await context.newCDPSession(page);
		await devtools.send('Page.enable');
		await page.addInitScript(() => {
			globalThis.bridgeRequests = 0;
			document.addEventListener('ocs-plus-companion:1:request', () => globalThis.bridgeRequests++);
			const prefix = 'fixture.original-ocs.common.settings.';
			localStorage.setItem(prefix + 'period', '1');
			localStorage.setItem(prefix + 'thread', '2');
			localStorage.setItem(prefix + 'enableQuestionCaches', 'false');
		});
		await devtools.send('Page.addScriptToEvaluateOnNewDocument', {
			worldName: 'plus-companion',
			source:
				'globalThis.fixtureModelReply=(question)=>({answers:[question.includes("判断")?"正确":"本机模拟"],uncertain:false})'
		});
		await installUserscripts(devtools);
		await page.goto(url);
		const read = () =>
			page.evaluate(async () => ({
				inbox: globalThis.bridgeRequests,
				fields: [...document.querySelectorAll('.question-item input,.question-item textarea')].map((t) => t.value),
				changed: document.querySelector('.ofl-ipt').dataset.changed,
				judgement: [...document.querySelectorAll('.true-false .option-result.active')].map((o) => o.textContent),
				records: ((await globalThis.OCS?.CommonProject.scripts.workResults.methods.getResults()) || [])
					.filter((v) => v.resolved)
					.map((v) => [v.type, !!v.finish]),
				replies: Object.entries(localStorage)
					.filter(([key]) => key.startsWith('fixture.plus-companion.companion.record:'))
					.map(([, v]) => JSON.parse(v))
					.filter((j) => j.via === 'ocs' && j.title.includes('本地示例') && j.status === 'done')
					.map((j) => j.answer)
					.sort()
			}));
		let info;
		const end = Date.now() + 25000;
		do {
			await page.waitForTimeout(250);
			info = await read();
		} while (info.records.length !== 3 && Date.now() < end);
		assert.deepEqual(info, {
			inbox: 3,
			fields: ['本机模拟', '本机模拟'],
			changed: '1',
			// Upstream 5.12/5.13 ignores a legacy true-false class without single-choice.
			// Keep this boundary visible independently of the companion reply.
			judgement: [],
			records: [
				['completion', true],
				['completion', true],
				[undefined, false]
			],
			replies: ['本机模拟', '本机模拟', '正确'].sort()
		});
		assert.deepEqual(errors, []);
		console.log(
			'Mobile quiz: both text controls filled. Legacy true/false reply delivered, upstream did not select an option.'
		);
	} finally {
		await context.close();
	}
};
