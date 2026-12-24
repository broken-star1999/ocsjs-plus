import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import * as sourceCore from '../packages/core/src';
import { applyCXAnswers, canFillEmptyChapterQuestion } from '../packages/scripts/src/utils/cx-question-retry';

/**
 * Execute all four actual CX work callbacks without running platform startup,
 * navigation or upload logic. The AST exposes their original expressions inside
 * their original module imports; no production source file is rewritten.
 */
function loadCompletionWorkCallbacks() {
	const filename = path.resolve(__dirname, '../packages/scripts/src/projects/cx.ts');
	const source = fs.readFileSync(filename, 'utf8');
	const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
	const callbacks: string[] = [];
	const visit = (node: ts.Node) => {
		if (ts.isNewExpression(node) && node.expression.getText(ast) === 'OCSWorker') {
			const options = node.arguments?.[0];
			assert.ok(options && ts.isObjectLiteralExpression(options), 'CX worker options must remain inspectable');
			const work = options.properties.find(
				(property) =>
					(ts.isPropertyAssignment(property) || ts.isMethodDeclaration(property)) &&
					property.name.getText(ast) === 'work'
			);
			assert.ok(work, 'CX worker must provide its actual work callback');
			if (ts.isMethodDeclaration(work)) callbacks.push('({' + work.getText(ast) + '}).work');
			else {
				assert.ok(ts.isPropertyAssignment(work));
				callbacks.push(work.initializer.getText(ast));
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(ast);
	assert.equal(callbacks.length, 4, 'cover work/exam, mobile practice, questionnaire and chapter callbacks explicitly');
	const exposed =
		source + '\nexport const __completionWorkCallbacks = [' + callbacks.join(',\n') + '];\nexport { examOptions };';
	const compiled = ts.transpileModule(exposed, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
	}).outputText;
	const Module = require('node:module');
	const loaded = new Module(filename);
	loaded.filename = filename;
	loaded.paths = Module._nodeModulePaths(path.dirname(filename));
	const originalRequire = loaded.require.bind(loaded);
	// The callbacks use current source resolvers, independent of generated lib state.
	loaded.require = (name: string) => (name === '@ocsjs/core' ? sourceCore : originalRequire(name));
	loaded._compile(compiled, filename);
	return {
		callbacks: loaded.exports.__completionWorkCallbacks as any[],
		examOptions: loaded.exports.examOptions as (
			root: HTMLElement,
			completion: boolean,
			reader?: boolean
		) => HTMLElement[]
	};
}

async function main() {
	const { callbacks, examOptions } = loadCompletionWorkCallbacks();
	const originalSleep = sourceCore.$.sleep;
	sourceCore.$.sleep = async () => {};
	const samples = [
		'$$\\frac{-3}{4}$$',
		'<img src=x onerror="globalThis.__cxCompletionProbe=1">',
		'<script>globalThis.__cxCompletionProbe=1</script><b>literal markup</b>',
		'if (a < b && c > 0) { return "C#;x,y"; }',
		'公式：x<y，∫₀¹ x² dx = 1/3\n第二行保留 & < > " 标点'
	];
	let checks = 0;
	try {
		for (const [index, work] of callbacks.entries()) {
			for (const [sample, answer] of samples.entries()) {
				const root = document.createElement('section');
				root.innerHTML =
					'<input class="que-type" type="hidden" name="type123" id="answertype123" value="4">' +
					'<div class="host"><div class="editor"><textarea></textarea><iframe></iframe><div class="InpDIV"></div></div>' +
					'<button onclick="saveQuestion()">save</button></div>';
				document.body.append(root);
				try {
					const editor = root.querySelector<HTMLElement>('.editor')!;
					const textarea = editor.querySelector('textarea')!;
					const body = editor.querySelector('iframe')!.contentDocument!.body;
					// Chapter's production option is a textarea; the other three use an editor container.
					const option = index === 3 ? textarea : editor;
					let saves = 0;
					root.querySelector('button')!.onclick = () => {
						saves++;
					};
					const answers = sourceCore.parseAIAnswers(
						JSON.stringify({ answers: [answer], uncertain: false }),
						'completion'
					)!;
					const info = {
						name: 'offline native AI',
						results: [{ question: 'local', answer, extra_data: { ai: true, ai_native: true, answers } }]
					};
					const ctx: any = {
						root,
						type: 'completion',
						elements: { type: [root.querySelector('input')], options: [option] },
						searchInfos: [info]
					};
					const result =
						typeof work === 'function'
							? await work(ctx)
							: await sourceCore
									.createDefaultQuestionResolver(ctx, (node) => node.textContent || '')
									.completion(ctx.searchInfos, ctx.elements.options, work.handler);
					assert.equal(result.finish, true);
					const expected = sample === 0 ? '-3/4' : answer;
					assert.equal(body.textContent, expected, 'rich text editor must retain literal model output');
					assert.equal(textarea.value, expected);
					if (index === 3) {
						const inline = editor.querySelector('.InpDIV')!;
						assert.equal(inline.textContent, expected);
						assert.equal(inline.children.length, 0);
					}
					assert.equal(body.querySelector('img, [onerror], script, b'), null, 'model text must not create elements');
					assert.equal(saves, 1, 'normal local save hook is still invoked');
					textarea.value = '保留这段手写内容';
					body.textContent = '保留这段手写内容';
					await assert.rejects(work(ctx), /已保留原有填写内容/);
					assert.equal(textarea.value, '保留这段手写内容');
					assert.equal(body.textContent, '保留这段手写内容');
					assert.equal(saves, 1, 'a protected answer must not trigger the save hook');
					checks++;
					console.log(`PASS CX completion callback ${index + 1}, literal sample ${sample + 1}`);
				} finally {
					root.remove();
				}
			}
		}
		const root = document.createElement('section');
		document.body.append(root);
		const run = async (label: string, html: string, check: () => Promise<void>) => {
			root.innerHTML = html;
			await check();
			checks++;
			console.log('PASS CX ' + label);
		};
		const write = (options: HTMLElement[], values: string[], layout: 'exam' | 'chapter' = 'exam') =>
			applyCXAnswers(
				options.map((option, index) => ({ type: 'completion', answer: values[index], option })),
				{ root, elements: { options } } as any,
				layout,
				(text) => text
			);
		try {
			await run(
				'mixed case children keep their own choices and distinct text slots',
				'<div class="readingItem" qtype="1"><div class="stem_answer"><div class="answer_p">A</div></div></div>' +
					'<div class="readingItem" qtype="2"><div class="stem_answer readingItem-body"><div class="textDIV"><div class="editDiv"><textarea></textarea></div></div><div class="answer_p"><input type="text"></div></div></div>' +
					'<div class="readingItem" qtype="4"><div class="eidtDiv"><textarea></textarea></div></div>',
				async () => {
					const [choice, blanks, essay] = Array.from(root.querySelectorAll<HTMLElement>('.readingItem'));
					assert.equal(examOptions(choice, false, true)[0].textContent, 'A');
					const fields = examOptions(blanks, true, true);
					assert.equal(fields.length, 2);
					await write(fields, ['甲', '乙']);
					assert.equal(blanks.querySelector('textarea')!.value, '甲');
					assert.equal(blanks.querySelector('input')!.value, '乙');
					assert.equal(essay.querySelector('textarea')!.value, '');
					await write(examOptions(essay, true, true), ['丙']);
					assert.equal(essay.querySelector('textarea')!.value, '丙');
					assert.equal(blanks.querySelector('input')!.value, '乙');
				}
			);
			const pair = '<div class="textDIV"><textarea></textarea></div>';
			for (const next of [
				'<textarea>手写</textarea>',
				'<input type="text" readonly>',
				'<textarea disabled></textarea>',
				'<textarea></textarea><textarea></textarea>',
				''
			]) {
				await run(
					'no partial write if a later blank is occupied, locked, ambiguous or missing: ' + next,
					pair + '<div class="textDIV">' + next + '</div>',
					async () => {
						let events = 0;
						const first = root.querySelector('textarea')!;
						first.oninput = () => events++;
						await assert.rejects(write(examOptions(root, true), ['甲', '乙']), /保留|不可编辑|多个编辑器|未找到/);
						assert.equal(first.value, '');
						assert.equal(events, 0);
					}
				);
			}
			await run(
				'the platform rolling back a saved value keeps the question unfinished',
				pair + '<button onclick="saveQuestion()">save</button>',
				async () => {
					const field = root.querySelector('textarea')!;
					root.querySelector('button')!.onclick = () => {
						queueMicrotask(() => {
							field.value = '';
						});
					};
					await assert.rejects(write(examOptions(root, true), ['被回滚']), /未同步/);
					assert.equal(field.value, '');
				}
			);
			await run(
				'an unchecked marker must not count as a checked option',
				'<div><span class="uncheck_answer"></span><label>A</label></div>',
				async () => {
					const option = root.querySelector('label')!;
					const ctx = { root, elements: { options: [option] } } as any;
					const apply = () => applyCXAnswers([{ type: 'single', option, answer: 'A' }], ctx, 'exam', (text) => text);
					assert.equal(canFillEmptyChapterQuestion(ctx, 'single'), true);
					await assert.rejects(apply(), /未同步/);
					option.onclick = () => {
						root.querySelector('span')!.className = 'icon check_answer';
					};
					await apply();
					assert.equal(canFillEmptyChapterQuestion(ctx, 'single'), false);
				}
			);
			await run(
				'one inline editor cannot be shared by two chapter blanks',
				'<textarea></textarea><textarea></textarea><div class="InpDIV"></div>',
				async () => {
					const fields = Array.from(root.querySelectorAll('textarea'));
					await assert.rejects(write(fields, ['first', 'second'], 'chapter'), /多个编辑器/);
					assert.equal(fields[0].value + fields[1].value, '');
				}
			);
		} finally {
			root.remove();
		}
	} finally {
		sourceCore.$.sleep = originalSleep;
	}
	console.log(`CX completion safety: ${checks} scenarios passed.`);
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
