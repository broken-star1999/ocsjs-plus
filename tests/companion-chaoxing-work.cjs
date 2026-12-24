const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const directory = path.join(__dirname, 'fixtures', 'chaoxing-work');
const workPath = '/mooc-ans/mooc2/work/dowork';

// The shared exercise uses independently written questions. Item 4 has no correct
// listed choice. Item 12 has two prompts but the platform supplies only one editor.
const sampleAnswers = [
	['B'],
	['C'],
	['A'],
	[],
	['D'],
	['B'],
	['C'],
	['A'],
	['D'],
	['B'],
	['3', '4'],
	['停止', '通行'],
	['i < n'],
	['6'],
	['2 5'],
	['1'],
	['[]'],
	['open'],
	['5', '8'],
	['10']
];
const sample = sampleAnswers.map((answers, index) => ({
	members: [answers, answers, answers],
	...(index >= 10 || !answers.length ? { summary: answers } : {}),
	returned: answers
}));

// This runs in the companion's userscript world. Only the model service is replayed.
// The original userscript still has to discover the elements and issue real bridge requests.
function installModelReplay(rows) {
	const counts = new Map();
	const compact = (text) => text.replace(/\s/g, '');
	globalThis.fixtureModelReply = (question, input) => {
		const index = [...document.querySelectorAll('.questionLi > h3')].findIndex((heading) => {
			const copy = heading.cloneNode(true);
			copy.querySelector('span').remove();
			return compact(copy.textContent.replace(/^\s*\d+\.\s*/, '')) === compact(question);
		});
		const count = counts.get(index) || 0;
		let answers;
		if (input.model_reports) {
			const received = input.model_reports.map((report) => report.answers || []);
			if (JSON.stringify(received) !== JSON.stringify(rows[index]?.members))
				throw new Error('Summary received different candidate answers for item ' + (index + 1));
			answers = rows[index]?.summary;
		} else {
			answers = rows[index]?.members[count];
			counts.set(index, count + 1);
		}
		if (!Array.isArray(answers)) throw new Error('Unexpected model request in homework replay, item ' + (index + 1));
		return { answers, uncertain: answers.length === 0 };
	};
}

async function replay({ browser, origin, storageState, installUserscripts }, file, rows) {
	const html = readFileSync(file, 'utf8');
	const workURL = origin + workPath;
	// The OCS bank parser evaluates the imported handler in its userscript world.
	// In this harness OCS runs in the main world, so the offline document CSP is
	// bypassed for that context. The route below only serves the one local file.
	const context = await browser.newContext({ storageState, bypassCSP: true, serviceWorkers: 'block' });
	try {
		const page = await context.newPage();
		const unexpected = [];
		const errors = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await context.route('**/*', (route) => {
			const request = route.request();
			if (request.url() === workURL && request.method() === 'GET' && request.isNavigationRequest())
				return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
			// OCS preloads this table even for the plain-text homework.
			if (request.method() === 'GET' && request.url() === 'https://cdn.ocsjs.com/resources/font/font_ref_cx.bin')
				return route.abort('internetdisconnected');
			unexpected.push(request.method() + ' ' + new URL(request.url()).pathname);
			return route.abort();
		});
		const cdp = await context.newCDPSession(page);
		await cdp.send('Page.enable');
		await page.addInitScript(() => {
			globalThis.bridgeRequests = 0;
			document.addEventListener('ocs-plus-companion:1:request', () => globalThis.bridgeRequests++);
			const prefix = 'fixture.original-ocs.common.settings.';
			localStorage.setItem(prefix + 'period', '1');
			localStorage.setItem(prefix + 'thread', '3');
			localStorage.setItem(prefix + 'enableQuestionCaches', 'false');
		});
		await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
			worldName: 'plus-companion',
			source: `(${installModelReplay.toString()})(${JSON.stringify(rows)})`
		});
		await installUserscripts(cdp);
		await page.goto(workURL);
		const questions = page.locator('.questionLi');
		const structure = await questions.evaluateAll((elements) =>
			elements.map((q) => ({
				type: q.querySelector('input[id^="answertype"]').value,
				title: q
					.querySelector('h3')
					.textContent.replace(/^\s*\d+\.\s*\([^)]*\)\s*/, '')
					.replace(/\s/g, ''),
				options: [...q.querySelectorAll('.answerBg .answer_p')].map((el) => el.textContent.trim()),
				editors: q.querySelectorAll('textarea').length
			}))
		);
		assert.equal(structure.length, 20);
		assert.equal(new Set(structure.map((q) => q.title)).size, 20);
		assert.deepEqual(
			structure.map((q) => q.type),
			[...Array(10).fill('0'), ...Array(10).fill('2')]
		);
		assert.deepEqual(
			structure.slice(0, 10).map((q) => q.options.length),
			[4, 4, 4, 3, 4, 4, 4, 4, 4, 4]
		);
		assert.deepEqual(
			structure.slice(10).map((q) => q.editors),
			[2, 1, 1, 1, 1, 1, 1, 1, 2, 1]
		);
		assert.equal((structure[11].title.match(/_{2,}/g) || []).length, 2);
		assert.equal(await page.locator('form,[src],[href],[onclick],[onkeydown],button[type="submit"]').count(), 0);
		// Wait for the native worker: a delivered bridge reply alone does not mean the DOM was filled.
		const deadline = Date.now() + 100000;
		let resolved;
		do {
			resolved = await page.evaluate(async () => {
				const results = await globalThis.OCS?.CommonProject.scripts.workResults.methods.getResults();
				return results?.filter((row) => row?.resolved).length || 0;
			});
			if (resolved === 20) break;
			await delay(250);
		} while (Date.now() < deadline);
		assert.equal(resolved, 20, 'Original OCS did not finish the homework');
		assert.equal(await page.evaluate(() => globalThis.bridgeRequests), 20, 'Expected one request per item');

		const expected = rows.map(({ returned }, index) => {
			if (index < 10) return { selected: returned[0] || '', fields: [] };
			return {
				selected: '',
				fields: structure[index].editors === 1 ? [returned.join(' ')] : returned
			};
		});
		const readControls = () =>
			questions.evaluateAll((elements) =>
				elements.map((q) => ({
					selected: q.querySelector('.check_answer')?.getAttribute('data') || '',
					fields: [...q.querySelectorAll('textarea')].map((el) => el.value)
				}))
			);
		const records = await page.evaluate(
			(titles) =>
				Object.entries(localStorage)
					.filter(([key]) => key.startsWith('fixture.plus-companion.companion.record:'))
					.map(([, value]) => JSON.parse(value))
					.filter((job) => job.via === 'ocs' && titles.includes(job.title.replace(/\s/g, ''))),
			structure.map((q) => q.title)
		);
		assert.equal(records.length, 20);
		for (const [index, q] of structure.entries()) {
			const job = records.find((record) => record.title.replace(/\s/g, '') === q.title);
			assert.equal(job.type, index < 10 ? 'single' : 'completion');
			assert.equal(job.status, index === 3 ? 'error' : 'done', 'item ' + (index + 1) + ' ' + job.message);
			assert.equal(job.answer || '', rows[index].returned.join('#'));
			if (index < 10) assert.deepEqual(job.retry.options.split('\n'), q.options);
			const { members, summary } = rows[index];
			const replies = summary ? [...members, summary] : members;
			assert.deepEqual(
				job.candidates.map((entry) => entry.handoff || ''),
				replies.map((parts) => (index >= 10 && parts.length ? JSON.stringify(parts) : parts.join('#')))
			);
		}
		assert.deepEqual(await readControls(), expected);
		assert.deepEqual(
			await questions
				.locator('input[type="hidden"][id^="answer"]:not([id^="answertype"])')
				.evaluateAll((fields) => fields.map((field) => field.value)),
			expected.slice(0, 10).map((item) => item.selected)
		);
		assert.deepEqual(
			await questions
				.locator('.textDIV iframe')
				.evaluateAll((frames) => frames.map((frame) => frame.contentDocument.body.textContent)),
			expected.flatMap((item) => item.fields)
		);
		assert.equal(
			records.reduce((sum, job) => sum + job.candidates.length, 0),
			71
		);
		assert.deepEqual(errors, []);
		assert.deepEqual(unexpected, []);
		console.log(
			`Chaoxing ${path.basename(
				file
			)}: 20 questions, 71 offline model replies, 9 choices selected, 1 held, 12 editor values verified.`
		);
	} finally {
		await context.close();
	}
}

async function replayMatching({ browser, origin, storageState, installUserscripts }) {
	const context = await browser.newContext({ storageState, bypassCSP: true, serviceWorkers: 'block' });
	try {
		const box = '<div class="selectBox"><ul><li data="A"><a>甲</a></li><li data="B"><a>乙</a></li></ul></div>';
		const html =
			'<!doctype html><meta charset="utf-8"><title>连线回放</title><main class="fanyaMarking TiMu">' +
			'<article class="fanyaMarking_left"><div class="mark_table"><div class="whiteDiv"><div class="questionLi">' +
			'<h3 class="mark_name">1. <span>(连线题)</span> 连线回放</h3><input type="hidden" name="answertype1" id="answertype1" value="11">' +
			'<div class="stem_answer"><div class="line_wid_half fl">首项：乙，次项：甲</div><div class="line_wid_half fr">A 甲，B 乙</div>' +
			'<div class="line_answer"><input name="answer1"><input name="answer2"></div><div class="line_answer_ct">' +
			box.repeat(2) +
			'</div></div></div></div></div></article></main><script>' +
			'document.addEventListener("click", e => {const item=e.target.closest("li[data]"); if(!item)return;' +
			'const i=[...document.querySelectorAll(".selectBox")].indexOf(item.closest(".selectBox"));' +
			'document.querySelectorAll(".line_answer input")[i].value=item.getAttribute("data")});</script>';
		const url = origin + workPath;
		await context.route('**/*', (route) =>
			route.request().url() === url
				? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
				: route.abort()
		);
		const page = await context.newPage();
		const cdp = await context.newCDPSession(page);
		await cdp.send('Page.enable');
		await page.addInitScript(() => {
			localStorage.setItem('fixture.original-ocs.common.settings.period', '1');
			localStorage.setItem('fixture.original-ocs.common.settings.enableQuestionCaches', 'false');
		});
		await installUserscripts(cdp);
		await page.goto(url);
		try {
			await page.waitForFunction(
				() => Array.from(document.querySelectorAll('.line_answer input'), (el) => el.value).join(',') === 'B,A',
				undefined,
				{ timeout: 25000 }
			);
		} catch (error) {
			const detail = await page.evaluate(async () => ({
				records: Object.entries(localStorage)
					.filter(([k]) => k.startsWith('fixture.plus-companion.companion.record:'))
					.map(([, v]) => JSON.parse(v))
					.filter((r) => r.type === 'line')
					.map((r) => [r.title, r.answer, r.message]),
				results: (
					await globalThis.OCS.CommonProject.scripts.workResults.methods.getResults()
				).map((r) => [r.question, r.resolved, r.finish, r.error])
			}));
			throw new Error('Matching replay did not fill both controls: ' + JSON.stringify(detail), { cause: error });
		}
		console.log('Original Chaoxing homework worker selected both native matching controls in order.');
	} finally {
		await context.close();
	}
}

module.exports = async (options) => {
	await replay(options, path.join(directory, 'sample.html'), sample);
	await replayMatching(options);
	const local = path.join(directory, 'local', 'chapter-8.html');
	const replies = path.join(directory, 'local', 'chapter-8-replies.json');
	if (existsSync(local) || existsSync(replies)) await replay(options, local, JSON.parse(readFileSync(replies, 'utf8')));
};
