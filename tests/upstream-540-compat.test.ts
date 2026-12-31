import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { $, $qs, $qsa } from 'easy-us';
import { StringUtils } from '../packages/core/src/utils/string';
import { createDefaultQuestionResolver } from '../packages/core/src/core/worker/question.resolver';
import { domSearchAll } from '../packages/core/src/core/utils/dom';
import { resolveJudgement } from '../packages/core/src/core/worker/resolvers/judgement';
import { AnswerWrapperHandlerConfig as builtConfig } from '../packages/core';
import { AnswerWrapperHandlerConfig } from '../packages/core/src/core/answer-wrapper/answer.wrapper.handler';
import {
	createCommonAnswerer,
	extractTextWithImages,
	extractMathJaxText,
	removeRedundantWords
} from '../packages/scripts/src/utils/work';
import { extractYktAIContent } from '../packages/scripts/src/utils/ai-ykt-content';
import { CommonProject } from '../packages/scripts/src/projects/common';
import { OCSWorker } from '../packages/core/src/core/worker/worker';

function declaration(path: string, name: string) {
	const file = ts.createSourceFile(path, fs.readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
	for (const node of file.statements) {
		if (ts.isFunctionDeclaration(node) && node.name?.text === name) return node.getText(file).replace(/^export\s+/, '');
		if (ts.isVariableStatement(node)) {
			const value = node.declarationList.declarations.find((item) => item.name.getText(file) === name);
			if (value?.initializer) return `const ${name} = ${value.initializer.getText(file)};`;
		}
	}
	throw new Error('Missing production declaration ' + name);
}
const yktPath = 'packages/scripts/src/projects/yuketang.ts';
class CaptureWorker {
	constructor(public opts: any) {}
	doWork() {
		return Promise.resolve();
	}
	emit() {}
}
const noop = () => {};
const displayedTitles: string[] = [];
let positionSyncHandler: string | undefined;
let bankJudgementCalls = 0;
const deps = {
	OCSWorker: CaptureWorker,
	$,
	$qs,
	$qsa,
	StringUtils,
	createCommonAnswerer,
	extractTextWithImages,
	extractYktAIContent,
	removeRedundantWords,
	createDefaultQuestionResolver,
	$message: { info: noop, error: noop },
	CommonProject: {
		scripts: {
			workResults: {
				methods: {
					init: (opts?: { questionPositionSyncHandlerType: string }) => {
						positionSyncHandler = opts?.questionPositionSyncHandlerType;
					},
					fillAll: noop,
					update: noop
				}
			}
		}
	},
	BackgroundProject: { scripts: { dev: { cfg: { enable_answerer_debug: false } } } },
	simplifyWorkResult: (value: any, transform: (titles: HTMLElement[]) => string) => {
		const question = transform(value.ctx?.elements.titles || []);
		displayedTitles.push(question);
		return { question };
	},
	resolveJudgement: (...args: Parameters<typeof resolveJudgement>) => {
		bankJudgementCalls++;
		return resolveJudgement(...args);
	},
	fillYktUEditor: noop,
	Event: window.Event
};
const factorySource = ts.transpileModule(
	[
		'selectors',
		'cloneYktForTextExtract',
		'extractYktTitle',
		'extractYktTitleText',
		'parseYktQuestionType',
		'examination'
	]
		.map((name) => declaration(yktPath, name))
		.join('\n') + '\nreturn examination;',
	{ compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } }
).outputText;
const factory = new Function(...Object.keys(deps), factorySource)(...Object.values(deps));
const chapterAssignmentSource = ts.transpileModule(
	[
		'selectors',
		'getYktNavOrder',
		'currentYktQuestionMarker',
		'submitYktCurrentQuestion',
		'waitYktQuestionReady',
		'waitYktCaptcha',
		'waitYktWorkConfirmDialog',
		'runYktAnswerLoop',
		'createYktEmbeddedWorkLoop'
	]
		.map((name) => declaration(yktPath, name))
		.join('\n') + '\ncreateYktEmbeddedWorkLoop;',
	{ compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } }
).outputText;

async function chapterAssignment(input: {
	finish?: boolean;
	skipped?: boolean;
	confirmation?: 'graded' | 'ungraded';
	noNavigation?: boolean;
	alreadySubmitted?: boolean;
	closeDuringWork?: boolean;
	modern?: boolean;
	detached?: boolean;
}) {
	const doc = document.implementation.createHTMLDocument('Offline chapter assignment');
	doc.body.innerHTML = `
		<aside class="problems-aside">
			<div class="subject-item J_order" data-order="1"><span class="text-status">未批改</span></div>
			<div class="subject-item J_order active" data-order="2"></div>
		</aside>
		<div class="container-problem"><div class="subject-item">
			<div class="item-type">第 2 题</div><div class="problem-body">测试题目</div>
		</div></div>
		<div class="problem-fixedbar"><button class="el-button--primary">提交</button></div>
	`;
	if (input.modern) {
		doc.querySelector('aside')!.className = 'answer-card';
		doc.querySelector('.problem-body')!.className = 'problem-common__body';
		doc.querySelector('button')!.className = 'rain-btn student-action-button';
		doc.querySelector('.text-status')!.className = 'status-container';
	}
	const current = doc.querySelector('[data-order="2"]')!;
	if (input.alreadySubmitted) current.innerHTML = '<span class="icon-status"></span>';
	if (input.noNavigation) doc.querySelector('aside')!.remove();

	let clicks = 0;
	doc.querySelector('button')!.addEventListener('click', () => {
		clicks++;
		if (input.confirmation === 'graded') current.innerHTML = '<span class="icon-status"></span>';
		if (input.confirmation === 'ungraded') current.innerHTML = '<span class="text-status">未批改</span>';
	});

	const questionRootRef: HTMLElement[] = [];
	let attempts = 0;
	const worker = Object.assign(new EventEmitter(), {
		isClose: false,
		async doWork() {
			attempts++;
			assert.equal(questionRootRef.length, 1);
			this.isClose = !!input.closeDuringWork;
			return [{ skipped: input.skipped, result: { finish: input.finish } }];
		}
	});
	const success: string[] = [];
	const warnings: string[] = [];
	let elapsed = 0;
	const createLoop = vm.runInNewContext(chapterAssignmentSource, {
		...deps,
		setInterval,
		clearInterval,
		Date: { now: () => elapsed },
		$: {
			async sleep(ms: number) {
				elapsed += ms;
			}
		},
		$console: { warn: noop, error: noop },
		$msgwc: {
			warn: noop,
			error: (message: string) => {
				throw new Error(message);
			}
		},
		$message: {
			success: ({ content }: { content: string }) => success.push(content),
			warn: ({ content }: { content: string }) => warnings.push(content)
		},
		createYktAnswerWorker: () => ({ worker, questionRootRef }),
		dynamicWorkTips: noop,
		ensureYktFontDecrypt: noop,
		decryptYktNow: noop
	});
	await new Promise<void>((done) =>
		createLoop(
			{},
			doc,
			done,
			'work',
			() => !input.detached,
			async (el: HTMLElement) => el.click(),
			async () => {}
		)
	);
	return { attempts, clicks, success, warnings };
}

const runtime = globalThis as any;
const old = {
	request: runtime.GM_xmlhttpRequest,
	sleep: $.sleep,
	optimize: CommonProject.scripts.settings.cfg.imageOptimize,
	timeout: AnswerWrapperHandlerConfig.timeout_seconds,
	builtTimeout: builtConfig.timeout_seconds
};
let payload: any;
let answer = ['B'];
let checks = 0;
let holdResponse = false;
let pendingReplies: (() => void)[] = [];
let requestCount = 0;
runtime.GM_xmlhttpRequest = (request: any) => {
	requestCount++;
	if (request.url === 'https://sync-540.invalid/bank') {
		request.onload({ status: 200, responseText: JSON.stringify({ answer: answer.join('#') }) });
		return;
	}
	assert.equal(request.url, 'https://sync-540.invalid/v1/chat/completions');
	const body = JSON.parse(request.data);
	const content = body.messages[1].content;
	payload = JSON.parse(typeof content === 'string' ? content : content[0].text);
	const reply = () =>
		request.onload({
			status: 200,
			responseText: JSON.stringify({
				choices: [
					{ finish_reason: 'stop', message: { content: JSON.stringify({ answers: answer, uncertain: false }) } }
				]
			})
		});
	if (holdResponse) pendingReplies.push(reply);
	else reply();
};
$.sleep = async () => {};
AnswerWrapperHandlerConfig.timeout_seconds = builtConfig.timeout_seconds = 0.2;
CommonProject.scripts.settings.cfg.imageOptimize = true;
const wrapper = {
	name: 'Offline new exam',
	method: 'post',
	type: 'GM_xmlhttpRequest',
	url: '',
	headers: {},
	handler: '',
	ai: { endpoint: 'https://sync-540.invalid/v1', model: 'fixture', authMode: 'none', vision: true }
};
const bankWrapper = {
	...wrapper,
	ai: undefined,
	url: 'https://sync-540.invalid/bank',
	handler: 'return response => ["传统题库判断题", response.answer]'
};
async function test(name: string, run: () => any) {
	await run();
	checks++;
	console.log('PASS ' + name);
}
function examMarkup(type: string, options: string[], stem: string, blanks = 0) {
	return (
		`<div class="item-type">${type}</div><h4 class="clearfix exam-font">${stem}</h4>` +
		'<ul class="list-unstyled">' +
		options.map((text) => `<li><label>${text}</label></li>`).join('') +
		'</ul>' +
		'<input class="blank-item-dynamic" placeholder="输入答案">'.repeat(blanks)
	);
}
function recordExamClicks(root: HTMLElement) {
	const clicks: number[] = [];
	root.querySelectorAll('li > label').forEach((label, index) => {
		label.addEventListener('click', (event) => {
			if (event.target === label) clicks.push(index);
		});
	});
	return clicks;
}
async function exam(
	type: string,
	options: string[],
	expected: string[],
	stem = '网页题干',
	blanks = 0,
	answererWrappers: (typeof wrapper | typeof bankWrapper)[] = [wrapper]
) {
	answer = expected;
	const root = document.createElement('section');
	root.innerHTML = examMarkup(type, options, stem, blanks);
	// The browser-env fixture lacks innerText, which the traditional answerer reads.
	const heading = root.querySelector('h4')!;
	Object.defineProperty(heading, 'innerText', { get: () => heading.textContent });
	const clicks = recordExamClicks(root);
	const worker = factory({
		answererWrappers,
		period: 0,
		thread: 1,
		answerSeparators: '#',
		redundanceWordsText: ''
	});
	const elements = domSearchAll(worker.opts.elements, root);
	const ctx: any = { root, elements, searchInfos: [], type: undefined };
	ctx.searchInfos = await worker.opts.answerer(elements, ctx);
	assert.equal(ctx.searchInfos[0].error, undefined);
	const result = await worker.opts.work(ctx);
	return { result, ctx, clicks, elements, payload, worker };
}
async function navigation(mode: string, finalTab: boolean) {
	const calls: string[] = [];
	const cxPath = 'packages/scripts/src/projects/cx.ts';
	const context: any = {
		top: { document, PCount: { next: () => calls.push('PCount.next') } },
		$gm: { unsafeWindow: { attachments: [] } },
		$: { sleep: async () => {} },
		$qs: () => ({ value: 'fixture' }),
		$qsa: () => [1],
		$store: { getTab: async () => ({}), setTab: async () => {} },
		location: { href: 'https://local.test/course' },
		CXProject: { scripts: { study: { cfg: { mode } }, jfk: { methods: { isJFK: () => false } } } },
		CXAnalyses: {
			isInFinalChapter: () => false,
			isStuckInBreakingMode: async () => false,
			isInSpecialMode: () => false,
			isInFinalTab: () => finalTab,
			getChapterInfos: () => [
				{ unFinishCount: 0, element: { parentElement: { classList: { contains: () => true } } } },
				{
					unFinishCount: 1,
					element: { click: () => calls.push('chapterClick'), parentElement: { classList: { contains: () => false } } }
				}
			],
			scrollToActiveChapter: noop
		},
		searchJob: () => undefined,
		$message: { info: noop, success: noop, warn: noop },
		$msgwc: { info: noop },
		$console: { info: noop, warn: noop, error: noop },
		$modal: { alert: noop },
		setTimeout: (fn: () => void) => {
			fn();
			return 1;
		},
		clearTimeout: noop
	};
	vm.runInNewContext(
		ts.transpileModule(declaration(cxPath, 'study') + '\nglobalThis.run = study;', {
			compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None }
		}).outputText,
		context
	);
	await context.run({ backToFirstWhenFinish: false });
	return calls;
}
class LifecycleWorker extends OCSWorker<any> {
	auditResults: any[] = [];
	auditTask!: ReturnType<OCSWorker<any>['doWork']>;
	doWork(options?: Parameters<OCSWorker<any>['doWork']>[0]) {
		const update = this.opts.onResultsUpdate;
		this.opts.onResultsUpdate = async (current, index, results) => {
			this.auditResults = results;
			await update?.(current, index, results);
		};
		return (this.auditTask = super.doWork(options));
	}
}
const lifecycleFactory = new Function(...Object.keys(deps), factorySource)(
	...Object.values({ ...deps, OCSWorker: LifecycleWorker })
);
async function until(predicate: () => unknown) {
	const end = Date.now() + 2500;
	while (!predicate()) {
		if (Date.now() > end) throw new Error('Lifecycle fixture timed out');
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
}
function lifecycle(type = '单选题', wrappers: any[] = [wrapper]) {
	const host = document.createElement('section');
	host.className = 'exam-main--content';
	host.innerHTML = `<section class="subject-item">${examMarkup(type, ['B', '正确选项'], '完整任务题干')}</section>`;
	document.body.append(host);
	const clicks = recordExamClicks(host);
	answer = ['B'];
	const worker: LifecycleWorker = lifecycleFactory({
		answererWrappers: wrappers,
		period: 0,
		thread: 1,
		answerSeparators: '#',
		redundanceWordsText: ''
	});
	return {
		worker,
		clicks,
		cleanup: () => {
			worker.emit('close');
			host.remove();
			holdResponse = false;
			pendingReplies = [];
		}
	};
}
async function main() {
	await test('new YKT exam full worker fills the DOM-selected B and finishes its actual task', async () => {
		const page = lifecycle();
		try {
			const results = await page.worker.auditTask;
			assert.equal(results[0].result?.finish, true);
			assert.deepEqual(page.clicks, [1]);
		} finally {
			page.cleanup();
		}
	});
	await test('new YKT exam pauses a returned answer until continued', async () => {
		holdResponse = true;
		const page = lifecycle();
		try {
			await until(() => pendingReplies.length === 1);
			page.worker.emit('stop');
			pendingReplies.shift()!();
			await until(() => page.worker.auditResults[0]?.requested);
			assert.deepEqual(page.clicks, []);
			page.worker.emit('continuate');
			await page.worker.auditTask;
			assert.deepEqual(page.clicks, [1]);
		} finally {
			page.cleanup();
		}
	});
	await test('new YKT exam closing in-flight prevents late DOM writes', async () => {
		holdResponse = true;
		const page = lifecycle();
		try {
			await until(() => pendingReplies.length === 1);
			page.worker.emit('close');
			pendingReplies.shift()!();
			await page.worker.auditTask;
			assert.deepEqual(page.clicks, []);
		} finally {
			page.cleanup();
		}
	});
	await test('new YKT exam manual ensemble waits for confirmation and never auto-clicks', async () => {
		const page = lifecycle('单选题', [
			{
				...wrapper,
				ai: undefined,
				aiEnsemble: {
					models: [wrapper.ai, { ...wrapper.ai, model: 'second-fixture' }],
					rule: 'manual',
					threshold: 100
				}
			}
		]);
		try {
			await until(() => !!page.worker.auditResults[0]?.confirmReview);
			assert.deepEqual(page.clicks, []);
			assert.equal(page.worker.isRunning, true);
			await page.worker.auditResults[0].confirmReview();
			const results = await page.worker.auditTask;
			assert.equal(results[0].result?.manual, true);
			assert.deepEqual(page.clicks, []);
		} finally {
			page.cleanup();
		}
	});
	await test('new YKT exam unknown page type never guesses a native choice', async () => {
		const before = requestCount;
		const page = lifecycle('未标注题型');
		try {
			const results = await page.worker.auditTask;
			assert.equal(results[0].result?.finish, false);
			assert.deepEqual(page.clicks, []);
			assert.equal(requestCount, before + 1);
			assert.equal(payload.type, 'unknown');
		} finally {
			page.cleanup();
		}
	});
	await test('upstream MOOC configuration migration preserves new values and is idempotent', () => {
		const path = 'packages/scripts/src/utils/config-migrate.ts';
		const values = new Map<string, any>([
			['icourse.study-v1.volume', 0],
			['icourse.study-v2.playbackRate', 2],
			['icourse.study.playbackRate', 1.5],
			['common.settings.aiEnabled', true]
		]);
		const context: any = {
			$store: {
				list: () => [...values.keys()],
				get: (key: string) => values.get(key),
				set: (key: string, value: any) => values.set(key, value),
				delete: (key: string) => values.delete(key)
			}
		};
		vm.runInNewContext(
			ts.transpileModule(
				['legacyIcourseStudyNamespaces', 'icourseStudyNamespace', 'migrateNamespace', 'migrateIcourseStudyConfigs']
					.map((name) => declaration(path, name))
					.join('\n') + '\nglobalThis.run = migrateIcourseStudyConfigs;',
				{ compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None } }
			).outputText,
			context
		);
		context.run();
		context.run();
		assert.deepEqual(
			[...values],
			[
				['icourse.study.playbackRate', 1.5],
				['common.settings.aiEnabled', true],
				['icourse.study.volume', 0]
			]
		);
	});
	await test('ZHS shared work rejects a missing Desktop title only for Plus and preserves the next question', async () => {
		const source = declaration('packages/scripts/src/projects/zhs.ts', 'gxkWorkAndExam');
		const setup = {
			...deps,
			OCSWorker: class extends CaptureWorker {
				isClose = true;
			},
			h: (tag: string) => document.createElement(tag),
			createCommonAnswerer: (opts: any) => opts.titleTransform,
			zhsFormText: noop,
			createZhsAnswerFill: () => ({}),
			simplifyWorkResult: noop,
			checkForCaptcha: noop
		};
		const create = new Function(
			...Object.keys(setup),
			ts.transpileModule(source + '\nreturn gxkWorkAndExam;', {
				compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None }
			}).outputText
		)(...Object.values(setup));
		const image = 'https://image.invalid/only.png';
		const questionDtos = [
			{},
			{ name: '<img data-src="' + image + '">' },
			{ name: '下一题' },
			{ name: '<b>题目读取失败</b>' }
		];
		const read = async (wrappers: unknown[]) => {
			const { opts } = create(
				{ rt: { examBase: { workExamParts: [{ questionDtos }] } } },
				{ answererWrappers: wrappers, answerSeparators: '#', redundanceWordsText: '' }
			);
			const elements = questionDtos.map(() => ({}));
			await opts.onResultsInit(
				null,
				0,
				elements.map((item) => ({ ctx: { elements: item } }))
			);
			return (index: number) => opts.answerer(elements[index]);
		};
		for (const plus of [
			wrapper,
			{ aiEnsemble: {} },
			{ ...wrapper, fallbackBanks: [bankWrapper] },
			{ fallbackBanks: [bankWrapper] }
		]) {
			const next = await read([plus]);
			// A skipped field must not shift subsequent Desktop questions, even when requests arrive out of order.
			assert.equal(next(2).text, '下一题');
			assert.throws(() => next(0), /智慧树.*题干.*跳过/);
			assert.deepEqual(next(1).images, [image]);
			assert.equal(next(2).text, '下一题');
			assert.throws(() => next(3), /智慧树.*题干.*跳过/);
			assert.throws(() => next(4), /位置已变化/);
		}
		const bank = await read([bankWrapper]);
		assert.equal(bank(0).text, '题目读取失败');
		assert.deepEqual(bank(1).images, [image]);
	});
	await test('new ZHS formula option transforms retain per-option images for AI and upstream bank text', () => {
		const path = 'packages/scripts/src/projects/zhs.ts';
		for (const name of ['fusioncourseWork', 'hikeHomework']) {
			const file = ts.createSourceFile(path, declaration(path, name), ts.ScriptTarget.Latest, true);
			let transform = '';
			const visit = (node: ts.Node) => {
				if (ts.isPropertyAssignment(node) && node.name.getText(file) === 'optionsTransform')
					transform = node.initializer.getText(file);
				ts.forEachChild(node, visit);
			};
			visit(file);
			assert.ok(transform);
			const create = new Function(
				'extractTextWithImages',
				'answererWrappers',
				ts.transpileModule('return ' + transform, {
					compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None }
				}).outputText
			);
			const options = [
				'<img src="https://image.invalid/one.png"><img src="https://image.invalid/two.png">',
				'文本'
			].map((html) => {
				const node = document.createElement('label');
				node.innerHTML = html;
				return node;
			});
			const ai = create(extractTextWithImages, [wrapper])({ options });
			assert.deepEqual(
				ai.items.map((item: any) => item.images.length),
				[2, 0]
			);
			const bank = create(extractTextWithImages, [{}])({ options });
			assert.equal(bank.text, ai.text);
			assert.deepEqual(
				bank.cacheOptions,
				ai.items.map((item: { text: string }) => item.text)
			);
		}
	});
	await test('new YKT exam sends page single type and fills B even when option A text is B', async () => {
		const value = await exam('单选题', ['B', '正确内容'], ['B']);
		assert.equal(value.payload.type, 'single');
		assert.deepEqual(value.clicks, [1]);
		assert.equal(value.result.finish, true);
	});
	await test('new YKT exam multiple answers retain native letter priority', async () => {
		const value = await exam('多选题', ['B', 'A', 'C'], ['AC']);
		assert.equal(value.payload.type, 'multiple');
		assert.deepEqual(value.clicks, [0, 2]);
	});
	await test('new YKT exam native judgement uses its own matcher and clicks the nested label', async () => {
		const callsBefore = bankJudgementCalls;
		const value = await exam('判断题', ['对', '错'], ['错']);
		assert.equal(value.payload.type, 'judgement');
		assert.equal(bankJudgementCalls, callsBefore);
		assert.equal(value.result.finish, true);
		assert.deepEqual(value.clicks, [1]);
	});
	await test('new YKT exam traditional judgement clicks the same nested label', async () => {
		const callsBefore = bankJudgementCalls;
		const value = await exam('判断题', ['对', '错'], ['错'], '传统题库判断题', 0, [bankWrapper]);
		assert.equal(bankJudgementCalls, callsBefore + 1);
		assert.equal(value.result.finish, true);
		assert.deepEqual(value.clicks, [1]);
	});
	await test('new YKT exam does not toggle options with either checked marker', async () => {
		const value = await exam('多选题', ['已有答案', '另一已有答案', '新答案'], ['ABC']);
		assert.deepEqual(value.clicks, [0, 1, 2]);
		value.elements.options[0].querySelector('label')!.classList.add('is-checked');
		const check = document.createElement('i');
		check.className = 'el-icon-check';
		value.elements.options[1].append(check);
		value.clicks.length = 0;
		assert.equal((await value.worker.opts.work(value.ctx)).finish, true);
		assert.deepEqual(value.clicks, [2]);
	});
	await test('new YKT exam registers the result handler that scrolls to the selected question', async () => {
		const host = document.createElement('div');
		host.className = 'exam-main--content';
		host.innerHTML = '<div class="exercise-item"></div><div class="exercise-item"></div>';
		document.body.append(host);
		try {
			const scrolls: [number, ScrollIntoViewOptions][] = [];
			host.querySelectorAll<HTMLElement>('.exercise-item').forEach((item, index) => {
				item.scrollIntoView = (opts) => scrolls.push([index, opts as ScrollIntoViewOptions]);
			});
			const state = declaration('packages/scripts/src/projects/common.ts', 'state');
			const inline = ts.transpileModule(state + '\nreturn state.workResult.questionPositionSyncHandler;', {
				compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None }
			}).outputText;
			const handlers = new Function('document', '$qs', '$qsa', inline)(document, $qs, $qsa);
			positionSyncHandler = undefined;
			await exam('单选题', ['一', '二'], ['A']);
			assert.equal(positionSyncHandler, 'yuketang_exam');
			handlers[positionSyncHandler!](1);
			handlers[positionSyncHandler!](6);
			assert.deepEqual(scrolls, [[1, { behavior: 'smooth', block: 'center' }]]);
		} finally {
			host.remove();
		}
	});
	await test('new YKT exam completion uses one actual input for two illustrative underscores', async () => {
		const value = await exam('填空题', [], ['26'], 'range(__,-4,-2) 初值为__', 1);
		assert.equal(value.payload.type, 'completion');
		assert.equal(value.payload.blank_count, 1);
		assert.equal((value.elements.textareas[0] as HTMLInputElement).value, '26');
		assert.equal(value.result.finish, true);
	});
	await test('new YKT exam preserves a pure formula-image stem using its LaTeX', async () => {
		const value = await exam('单选题', ['一', '二'], ['A'], '<img class="kfformula" data-latex="x^2=1">');
		assert.match(value.payload.question, /x\^2=1/);
		assert.equal(value.result.finish, true);
		displayedTitles.length = 0;
		await value.worker.opts.onResultsInit(undefined, 0, [{ ctx: value.ctx }]);
		await value.worker.opts.onResultsUpdate({ ctx: value.ctx }, 0, []);
		assert.equal(displayedTitles.length, 2);
		assert.ok(displayedTitles.every((title) => title.includes('x^2=1')));
	});
	await test('new YKT exam retains multiple images in the stem and the same option', async () => {
		const png = (index: number) => {
			const bytes = Buffer.alloc(26);
			Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
			bytes.writeUInt32BE(20 + index, 16);
			bytes.writeUInt32BE(20, 20);
			bytes[24] = 8;
			bytes[25] = 6;
			return `<img src="data:image/png;base64,${bytes.toString('base64')}">`;
		};
		const value = await exam('单选题', [png(3) + png(4), png(5)], ['B'], png(1) + png(2));
		assert.deepEqual(value.payload.question_image_refs, ['[图片1]', '[图片2]']);
		assert.deepEqual(
			value.payload.option_items.map((item: any) => item.image_refs),
			[['[图片3]', '[图片4]'], ['[图片5]']]
		);
		assert.deepEqual(value.clicks, [1]);
	});
	await test('YKT modern chapter uses the new answer card and only runs inside a live iframe', async () => {
		const modern = { modern: true, finish: true, confirmation: 'graded' } as const;
		const active = await chapterAssignment(modern);
		assert.equal(active.attempts, 1);
		assert.equal(active.clicks, 1);
		assert.match(active.success[0], /本次确认提交 1 题/);
		const detached = await chapterAssignment({ ...modern, detached: true });
		assert.equal(detached.attempts, 0);
		assert.equal(detached.clicks, 0);
		assert.deepEqual(detached.success, []);
	});
	await test('YKT chapter completion counts platform-confirmed submissions and leaves prior answers alone', async () => {
		for (const confirmation of ['graded', 'ungraded'] as const) {
			const report = await chapterAssignment({ finish: true, confirmation });
			assert.equal(report.attempts, 1);
			assert.equal(report.clicks, 1);
			assert.deepEqual(report.warnings, []);
			assert.match(report.success[0], /本次确认提交 1 题/);
		}
		const alreadySubmitted = await chapterAssignment({ alreadySubmitted: true });
		assert.equal(alreadySubmitted.attempts, 0);
		assert.equal(alreadySubmitted.clicks, 0);
		assert.match(alreadySubmitted.success[0], /本次确认提交 0 题/);
	});
	await test('YKT chapter completion stays pending after skip, miss, failed submit, or closure', async () => {
		for (const input of [{ skipped: true }, {}, { finish: true }, { finish: true, closeDuringWork: true }]) {
			const report = await chapterAssignment(input);
			assert.equal(report.attempts, 1);
			assert.equal(report.clicks, input.finish && !input.closeDuringWork ? 2 : 0);
			assert.deepEqual(report.success, []);
			assert.match(report.warnings[0], /本次确认提交 0\/1 题/);
		}
	});
	await test('YKT chapter with missing navigation never reports submission success', async () => {
		const report = await chapterAssignment({ noNavigation: true });
		assert.equal(report.attempts, 0);
		assert.equal(report.clicks, 0);
		assert.deepEqual(report.success, []);
		assert.equal(report.warnings.length, 1);
	});
	await test('upstream smart final-tab navigation no longer invokes two navigation mechanisms', async () => {
		assert.deepEqual(await navigation('job', true), ['chapterClick']);
	});
	await test('upstream smart non-final-tab and sequential modes retain PCount navigation', async () => {
		assert.deepEqual(await navigation('job', false), ['PCount.next']);
		assert.deepEqual(await navigation('all', true), ['PCount.next']);
	});
	await test('upstream MathJax text extraction preserves fraction and sign in shared extractor', () => {
		const node = document.createElement('section');
		node.innerHTML =
			'<mjx-container><svg><g data-mml-node="math"><g data-mml-node="mfrac"><g data-mml-node="mn"><path data-c="32"></path></g><g data-mml-node="mn"><path data-c="37"></path></g></g><g data-mml-node="mo"><path data-c="2212"></path></g><g data-mml-node="mi"><path data-c="78"></path></g></g></svg></mjx-container>';
		assert.equal(extractMathJaxText(node.firstElementChild!), '(2)/(7)-x');
		assert.equal(extractTextWithImages(node).text.trim(), '(2)/(7)-x');
	});
	console.log(`Upstream 5.4.x / Plus integration: ${checks} scenarios passed (offline).`);
}
main()
	.catch((error) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(() => {
		runtime.GM_xmlhttpRequest = old.request;
		$.sleep = old.sleep;
		CommonProject.scripts.settings.cfg.imageOptimize = old.optimize;
		AnswerWrapperHandlerConfig.timeout_seconds = old.timeout;
		builtConfig.timeout_seconds = old.builtTimeout;
	});
