const assert = require('node:assert/strict');

const stored = (title) =>
	'GM_listValues().filter(key => key.startsWith("companion.record:")).map(key => GM_getValue(key)).find(r => r.title === ' +
	JSON.stringify(title) +
	')';

exports.groups = async ({ page, fromOriginal, fromCompanion, nativeAsk }) => {
	await page.evaluate(() => {
		const box =
			'<div class="B-answerCon"><label><b class="num_option">A</b></label><label><b class="num_option">B</b></label></div>';
		const select =
			'<select class="dept_select"><option value="">请选择</option><option value="A">甲</option><option value="B">乙</option></select>';
		for (const [title, controls] of [
			['选项分组测试', '<div class="commonTm">' + box.repeat(2) + '</div>'],
			['越界分组测试', '<div class="commonTm">' + box.repeat(2) + '</div>'],
			['连线回放', '<div class="thirdUlList">' + select.repeat(2) + '</div>']
		]) {
			const root = document.createElement('div');
			root.className = 'TiMu grouped-fixture';
			root.innerHTML = '<div class="Zy_TItle"><b class="clearfix">' + title + '</b></div>' + controls;
			document.body.append(root);
		}
	});
	const ask = (title, type = 'common_options') =>
		fromOriginal(nativeAsk({ title, options: '左：甲、乙；右：乙、甲', type }));
	for (const [title, type] of [
		['选项分组测试', 'common_options'],
		['连线回放', 'line']
	]) {
		const response = await ask(title, type);
		assert.deepEqual(JSON.parse(response.answer), ['B', 'A']);
		const job = await fromCompanion(stored(title));
		assert.equal(job.vote.count, 3);
		assert.deepEqual(
			await fromCompanion('networkFixture.find(call => call.question === ' + JSON.stringify(title) + ').groups'),
			[
				['A', 'B'],
				['A', 'B']
			]
		);
	}
	assert.equal((await ask('越界分组测试')).answer, undefined);
	await page.evaluate(() => document.body.append(document.querySelector('.grouped-fixture').cloneNode(true)));
	assert.match((await ask('选项分组测试')).error, /无法核对/);
	assert.equal(await fromCompanion('networkFixture.filter(call => call.question === "选项分组测试").length'), 3);
	await page.evaluate(() => document.querySelectorAll('.grouped-fixture').forEach((node) => node.remove()));
	console.log(
		'Shared choices and matching use each native group in order. Out-of-range values and ambiguous questions stay unfilled.'
	);
};

exports.budget = async ({ page, fromOriginal, fromCompanion, nativeAsk, question }) => {
	const settings = 'OCS.CommonProject.scripts.settings.cfg.answerWrapperHandlerTimeout';
	const previous = await fromOriginal(settings);
	const setNativeLimit = async (seconds) => {
		await fromOriginal(settings + ' = ' + seconds);
		// The official settings proxy flushes on its next timer turn. Wait for the timeout used by the native request.
		await page.waitForFunction((value) => globalThis.OCS.AnswerWrapperHandlerConfig.timeout_seconds === value, seconds);
	};
	try {
		for (const seconds of [180, 10]) {
			await setNativeLimit(seconds);
			const title = seconds === 10 ? '预算总结' : '长时限';
			const result = await fromOriginal(nativeAsk(question(title)));
			const job = await fromCompanion(stored(title));
			const elapsedBudget = job.deadline - job.started;
			assert.ok(elapsedBudget > seconds * 1000 - 2500 && elapsedBudget <= seconds * 1000 - 1500, String(elapsedBudget));
			if (seconds === 180) assert.deepEqual(result.picked, ['紫色']);
			else {
				assert.equal(result.answer, undefined);
				assert.equal(job.candidates.filter((member) => member.answer).length, 4);
				assert.match(job.candidates.at(-1).error, /剩余不足/);
				assert.equal(
					await fromCompanion('networkFixture.filter(call => call.question === "预算总结" && call.reports).length'),
					0
				);
			}
		}
	} finally {
		await setNativeLimit(previous);
	}
	console.log(
		'The 10 s and 180 s native deadlines reach the companion. An almost expired summary makes no extra model call.'
	);
};

exports.fallbackBudget = async ({ page, panel, fromCompanion, question }) => {
	const getButton = (name) => panel.getByRole('button', { name, exact: true });
	await getButton('接入').click();
	const fallback = panel.getByLabel('备用搜题时限（秒）', { exact: true });
	assert.equal(await fallback.inputValue(), '120');
	await fallback.fill('171');
	await fallback.press('Tab');
	await getButton('复制题库配置').click();
	const config = await fromCompanion('clipboardFixture');
	const title = '脚本管理器隔离下的时限';
	const answer = await page.evaluate(
		async ({ config, query }) => {
			const original = globalThis.OCS;
			const getValue = globalThis.GM_getValue;
			const wrapper = original.AnswerWrapperParser.from(config);
			let pending;
			try {
				globalThis.OCS = undefined;
				globalThis.GM_getValue = undefined;
				pending = original.defaultAnswerWrapperHandler(wrapper, query);
			} finally {
				globalThis.OCS = original;
				globalThis.GM_getValue = getValue;
			}
			return (await pending)[0].results[0]?.answer;
		},
		{ config, query: question(title) }
	);
	assert.equal(answer, 'B');
	const { deadline, started } = await fromCompanion(stored(title));
	assert.ok(deadline - started > 168500 && deadline - started <= 169500);
	await fallback.fill('120');
	await fallback.press('Tab');
	console.log('The exported 171 s fallback works when the original script globals are isolated.');
};

exports.review = async ({ panel, pane, inFrame, question, nativeAsk, config }) => {
	await panel.getByRole('button', { name: '最小化搭档面板' }).click();
	const second = inFrame(nativeAsk(question('另一道需核对题'), { config }));
	const launcher = panel.getByRole('button', { name: /有 2 道题可回传/ });
	await launcher.click();
	assert.match(await pane.locator('.result h3').first().innerText(), /人工核对题/);
	assert.match(await pane.locator('.review-note').innerText(), /\d+ 秒/);
	await pane.getByRole('button', { name: '下一道可回传' }).click();
	assert.match(await pane.locator('.result h3').first().innerText(), /另一道需核对题/);
	await pane.getByRole('button', { name: '采用并回传' }).first().click();
	assert.deepEqual((await second).picked, ['蓝色']);
	await pane.locator('.result h3').filter({ hasText: '人工核对题' }).first().waitFor();
	console.log('The minimized badge opens the earliest pending question. Next and adopt work across a course iframe.');
};

exports.bank = async ({ page, fromOriginal, fromCompanion, nativeAsk }) => {
	const ask = (title, extra = {}) => fromOriginal(nativeAsk({ title, options: '', type: 'completion', ...extra }));
	assert.deepEqual((await ask('题库字符串空表', { blank_count: 1 })).picked, ['[]']);
	assert.deepEqual((await ask('题库字符串井号', { blank_count: 1 })).picked, ['A#B']);
	await page.evaluate(() => {
		const root = document.createElement('section');
		root.className = 'questionLi bank-fixture';
		root.innerHTML =
			'<h3 class="mark_name">8. (填空题) 页面单空原文</h3><div class="textDIV"><textarea></textarea></div>';
		document.body.append(root);
	});
	assert.deepEqual((await ask('页面单空原文')).picked, ['C#|D']);
	await page.locator('.bank-fixture').evaluate((node) => node.remove());
	assert.equal(
		await fromCompanion(
			'networkFixture.filter(call => call.model && ["题库字符串空表","题库字符串井号","页面单空原文"].includes(call.question)).length'
		),
		0
	);
	console.log('Single-field bank strings preserve literal separators and lists, with no AI fallback.');
};

exports.images = async ({ page, panel, pane, inFrame, nativeAsk, fromCompanion, png, config }) => {
	const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
	const title = '两图重查 [图片1]';
	const waitForRetries = (count) =>
		page.waitForFunction(
			({ title, count }) => {
				const completed = Object.entries(localStorage)
					.filter(([key]) => key.startsWith('fixture.plus-companion.companion.record:'))
					.map(([, value]) => JSON.parse(value))
					.filter((record) => record.title === title && record.via === 'manual' && record.status === 'done');
				return completed.length === count;
			},
			{ title, count }
		);
	const q = {
		title,
		type: 'single',
		options: '第一个\n[图片2]',
		images: [gif, png],
		expected_image_count: 2,
		question_image_refs: ['[图片1]'],
		option_items: [
			{ label: 'A', text: '第一个' },
			{ label: 'B', text: '[图片2]', image_refs: ['[图片2]'] }
		]
	};
	assert.equal((await inFrame(nativeAsk(q, { config }))).answer, 'B');
	await panel.getByRole('button', { name: '记录', exact: true }).click();
	await pane.locator('.history-row').filter({ hasText: title }).first().click();
	const record = await fromCompanion(stored(title));
	assert.ok(record.imageRetryUntil > record.started && record.retry);
	assert.ok(!JSON.stringify(record).includes('base64,'));
	await pane.getByRole('button', { name: '用原图重查' }).click();
	await waitForRetries(1);
	await pane
		.locator('.result')
		.getByText(/已找到答案/)
		.waitFor();
	await page.frameLocator('iframe').getByText('嵌入题目').waitFor();
	await page.locator('iframe[src="/frame"]').evaluate((node) => node.remove());
	await pane.getByRole('button', { name: '用原图重查' }).click();
	await pane.getByText(/原图缓存已释放/).waitFor();
	await pane.getByRole('button', { name: '重新附图查题' }).click();
	const dialog = panel.getByRole('dialog', { name: '重新附图查题' });
	const submit = dialog.getByRole('button', { name: '开始重查' });
	await dialog
		.getByLabel('图片 2')
		.setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') });
	assert.ok(await submit.isDisabled());
	await dialog
		.getByLabel('图片 1')
		.setInputFiles({ name: 'z.gif', mimeType: 'image/gif', buffer: Buffer.from(gif.split(',')[1], 'base64') });
	await submit.click();
	await dialog.waitFor({ state: 'hidden' });
	await waitForRetries(2);
	await pane
		.locator('.result')
		.getByText(/已找到答案/)
		.waitFor();
	const call = await fromCompanion(
		'networkFixture.filter(call => call.model && call.question === "两图重查 [图片1]").at(-1)'
	);
	assert.deepEqual(call.imageTypes, ['data:image/gif', 'data:image/png']);
	assert.deepEqual(call.optionItems, q.option_items);
	console.log(
		'Image retry preserves roles and order across frames, falls back to reattachment after the owner closes, and never stores the images in history.'
	);
};

exports.history = async ({ page, panel, pane, fromOriginal, fromCompanion, nativeAsk, question }) => {
	await page.evaluate(() => history.pushState({}, '', '?workId=fixture35'));
	for (let batch = 0; batch < 5; batch++) {
		const responses = await Promise.all(
			Array.from({ length: 7 }, (_, i) => fromOriginal(nativeAsk(question('整卷保留' + (batch * 7 + i)))))
		);
		assert.ok(responses.every((row) => row.answer === 'B'));
	}
	const records = await fromCompanion(
		'GM_listValues().filter(key => key.startsWith("companion.record:")).map(key => GM_getValue(key)).filter(r => r.title.startsWith("整卷保留"))'
	);
	assert.equal(records.length, 35);
	assert.equal(new Set(records.map((r) => r.session.id)).size, 1);
	await panel.getByRole('button', { name: '记录', exact: true }).click();
	await pane.getByLabel('作业与页面').selectOption(records[0].session.id);
	assert.equal(await pane.locator('.history-row').count(), 35);
	assert.match(await pane.locator('.session-stats').innerText(), /35 条查询.*1,050 token/);
	await pane.getByRole('button', { name: /^未完成/ }).click();
	assert.equal(await pane.locator('.history-row').count(), 0);
	await pane.getByRole('button', { name: /^全部/ }).click();
	await pane.getByLabel('作业与页面').selectOption('');
	const switchPage = (id) => page.evaluate((id) => history.replaceState({}, '', '?workId=' + id), id);
	await switchPage('still-running');
	const running = fromOriginal(nativeAsk(question('跳过字样触发慢回复')));
	await pane.locator('.history-row').filter({ hasText: '跳过字样触发慢回复' }).waitFor();
	for (let n = 0; n < 5; n++) {
		await switchPage('recent' + n);
		await fromOriginal(nativeAsk(question('其他作业' + n)));
	}
	assert.equal(await fromCompanion(stored('整卷保留0')), undefined);
	assert.equal(await fromCompanion(stored('整卷保留34')), undefined);
	assert.ok(await fromCompanion(stored('跳过字样触发慢回复')));
	await running;
	await page.evaluate(() => history.replaceState({}, '', '/exercise'));
	console.log(
		'35 records stay together with accurate token totals; old assignments are pruned as a group and active ones survive.'
	);
};
