const assert = require('node:assert/strict');

// The titles exist only in the mock Desktop response. The page provides the
// native controls. No connection to OCS Desktop, a service or a course is made.
const origin = 'https://fixture.zhihuishu.com';
const html = `<!doctype html><meta charset="utf-8">
<section class="examPaper_subject">
	<div class="subject_type">单选题</div><div class="subject_describe"><div>占位</div></div>
	<div class="subject_node">
		<label class="nodeLab"><input type="radio" name="q1" value="A"><span class="node_detail">青色</span></label>
		<label class="nodeLab"><input type="radio" name="q1" value="B"><span class="node_detail">蓝色</span></label>
	</div>
</section>
<section class="examPaper_subject">
	<div class="subject_type">填空题</div><div class="subject_describe"><div>占位</div></div>
	<div class="subject_node"><label class="nodeLab"><textarea></textarea></label></div>
</section>
<section class="examPaper_subject">
	<div class="subject_type">单选题</div><div class="subject_describe"><div>占位</div></div>
	<div class="subject_node">
		<label class="nodeLab"><input type="radio" name="missing" value="A"><span class="node_detail">甲</span></label>
		<label class="nodeLab"><input type="radio" name="missing" value="B"><span class="node_detail">乙</span></label>
	</div>
</section>`;

async function replay({ browser, storageState, installUserscripts }, routeName, endpoint) {
	const context = await browser.newContext({
		serviceWorkers: 'block',
		storageState: { cookies: [], origins: [{ origin, localStorage: storageState.origins[0].localStorage }] }
	});
	try {
		const url = origin + '/stuExamWeb.html#/webExamList/' + routeName;
		const titles = [routeName + ' 选择蓝色', routeName + ' 填空题'];
		// Missing title for the third control. The official worker will send its fallback text.
		const questionDtos = [...titles.map((name) => ({ name })), {}];
		const body = JSON.stringify({ rt: { examBase: { workExamParts: [{ questionDtos }] } } });
		const actions = [];
		const errors = [];
		await context.route('**/*', (route) => {
			const request = route.request();
			const target = new URL(request.url());
			if (target.origin === origin && target.pathname === '/stuExamWeb.html' && request.isNavigationRequest())
				return route.fulfill({
					contentType: 'text/html; charset=utf-8',
					headers: { 'Content-Security-Policy': "connect-src 'self'" },
					body: html
				});
			if (target.href === origin + '/ocs-script-actions' && request.method() === 'POST') {
				const { property, args } = request.postDataJSON();
				actions.push([property, ...args]);
				return route.fulfill({ json: { status: 200, body, url: origin + endpoint, headers: {} } });
			}
			errors.push('Unexpected request ' + target.origin + target.pathname);
			return route.abort();
		});
		const page = await context.newPage();
		page.on('pageerror', (error) => errors.push(error.message));
		await page.addInitScript(() => {
			const prefix = 'fixture.original-ocs.';
			localStorage.setItem(prefix + 'zhs.work.readNotes', 'true');
			localStorage.setItem(prefix + 'zhs.work.workDelay', '1');
			localStorage.setItem(prefix + 'common.settings.period', '1');
			localStorage.setItem(prefix + 'common.settings.enableQuestionCaches', 'false');
			globalThis.observed = { requests: 0, replies: 0, violations: [] };
			document.addEventListener('ocs-plus-companion:1:request', () => globalThis.observed.requests++);
			document.addEventListener('ocs-plus-companion:1:reply', (event) => {
				if (JSON.parse(JSON.parse(event.detail).payload).result) globalThis.observed.replies++;
			});
			document.addEventListener('securitypolicyviolation', (event) => {
				globalThis.observed.violations.push([event.effectiveDirective, event.blockedURI]);
			});
		});
		const cdp = await context.newCDPSession(page);
		await cdp.send('Page.enable');
		await installUserscripts(cdp);
		await page.goto(url);
		await page.waitForFunction(
			() =>
				globalThis.observed.violations.length ||
				(globalThis.observed.replies >= 3 &&
					document.querySelector('input[name=q1]:checked')?.value === 'B' &&
					document.querySelector('textarea')?.value === '148'),
			undefined,
			{ timeout: 25000 }
		);
		assert.deepEqual(actions, [['waitForResponse', endpoint]]);
		assert.deepEqual(await page.evaluate(() => globalThis.observed), { requests: 3, replies: 3, violations: [] });
		assert.equal(await page.locator('input[name=missing]:checked').count(), 0);
		const records = await page.evaluate(
			(titles) =>
				Object.entries(localStorage)
					.filter(([key]) => key.startsWith('fixture.plus-companion.companion.record:'))
					.map(([, raw]) => JSON.parse(raw))
					.filter((row) => titles.includes(row.title) || row.title === '题目读取失败')
					.map((row) =>
						row.title === '题目读取失败'
							? [row.title, row.status, row.message.includes('已跳过查询'), Boolean(row.retry), row.candidates.length]
							: [row.title, row.status, row.answer]
					)
					.sort(),
			titles
		);
		assert.deepEqual(
			records,
			[
				[titles[0], 'done', 'B'],
				[titles[1], 'done', '148'],
				['题目读取失败', 'error', true, false, 0]
			].sort()
		);
		assert.deepEqual(errors, []);
		console.log(
			'Zhihuishu ' + routeName + ' filled both Desktop titles and skipped the missing title under strict CSP.'
		);
	} finally {
		await context.close();
	}
}

module.exports = async (options) => {
	await Promise.all([
		replay(options, 'dohomework', '/studentExam/gateway/t/v1/student/doHomework'),
		replay(options, 'doexamination', '/taurusExam/gateway/t/v1/student/doExam')
	]);
};
