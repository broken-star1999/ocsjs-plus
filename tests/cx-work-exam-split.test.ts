/**
 * 超星整卷预览 / 单页逐题答题器拆分后的 elements 收集回归测试
 * 运行: npx tsx --import ./tests/setup-browser-env.ts tests/cx-work-exam-split.test.ts
 */
import {
	collectWorkOrExamElements,
	getCxSinglePageQuestionIndex,
	resolveCxElementQuestionType
} from '../packages/scripts/src/projects/cx';

let passed = 0;
let failed = 0;

function assert(name: string, cond: boolean, detail?: string) {
	if (cond) {
		passed++;
		console.log('  ✅ ' + name);
	} else {
		failed++;
		console.log('  ❌ ' + name + (detail ? ' | ' + detail : ''));
	}
}

function setQuestions(html: string) {
	document.body.innerHTML = html;
}

console.log('== preview and single-page title selectors ==');
{
	setQuestions(
		'<div class="questionLi">' +
			'<input type="hidden" id="answertype123" value="0">' +
			'<h3>整卷题干</h3>' +
			'<div class="stem_answer"><div class="answerBg"><div class="answer_p">选项一</div></div></div>' +
			'</div>'
	);
	const preview = collectWorkOrExamElements('work', true);
	assert(
		'整卷作业读取 h3 题干并收集选项',
		preview.length === 1 &&
			preview[0].titles?.map((el) => el?.textContent).join('') === '整卷题干' &&
			preview[0].options?.length === 1 &&
			resolveCxElementQuestionType(preview[0]) === 'single'
	);

	setQuestions(
		'<div class="questionLi">' +
			'<input type="hidden" id="type" name="type" value="0">' +
			'<input type="hidden" name="type889719377" value="1">' +
			'<input type="hidden" id="typeName889719377" name="typeName889719377" value="多选题">' +
			'<div class="splitS-left"><div class="mark_name">单页题干</div></div>' +
			'<div class="stem_answer">' +
			'<div class="answerBg"><div class="answer_p">选项一</div></div>' +
			'<div class="answerBg"><div class="answer_p">选项二</div></div>' +
			'</div>' +
			'</div>'
	);
	const singlePage = collectWorkOrExamElements('exam', false);
	assert(
		'单页考试读取 mark_name 题干并命中真实题型',
		singlePage.length === 1 &&
			singlePage[0].titles?.map((el) => el?.textContent).join('') === '单页题干' &&
			singlePage[0].options?.length === 2 &&
			resolveCxElementQuestionType(singlePage[0]) === 'multiple'
	);
}

console.log('== reader and fill element collection ==');
{
	setQuestions(
		'<div class="questionLi">' +
			'<input type="hidden" name="type15" value="15">' +
			'<h3>阅读理解题干</h3>' +
			'<div class="readComprehensionQues">' +
			'<div class="readingItem1" qtype="1">' +
			'<div class="reader_answer_tit">阅读小题</div>' +
			'<div class="stem_answer"><div class="answer_p">选项一</div><div class="answer_p">选项二</div></div>' +
			'</div>' +
			'</div>' +
			'</div>'
	);
	const reader = collectWorkOrExamElements('exam', true);
	assert(
		'reader 拆成小题并复用小题 qtype',
		reader.length === 1 &&
			reader[0].root.className === 'readingItem1' &&
			(reader[0] as any).type[0].value === '1' &&
			reader[0].titles?.some((el) => el?.textContent === '阅读小题') &&
			reader[0].options?.length === 2
	);

	setQuestions(
		'<div class="questionLi">' +
			'<input type="hidden" name="type14" value="14">' +
			'<h3>完形填空题干</h3>' +
			'<div class="clozeTextQues">' +
			'<div class="filling_answer"><div class="stem_answer"><div qtype="0">选项一</div><div qtype="0">选项二</div></div></div>' +
			'</div>' +
			'</div>'
	);
	const fill = collectWorkOrExamElements('exam', true);
	assert(
		'fill 将小题并入题干且 options 为空',
		fill.length === 1 &&
			fill[0].options?.length === 0 &&
			fill[0].titles?.length === 2 &&
			fill[0].titles?.[1]?.tagName === 'SPAN' &&
			fill[0].titles?.[1]?.textContent?.includes('(1)') === true,
		JSON.stringify(fill[0]?.titles?.map((el) => el?.textContent))
	);
}

console.log('== 5.13.1 display numbers and preview groups ==');
{
	setQuestions('<input name="start" value="2"><div class="questionLi"><div class="mark_name"> 7、重复题干</div></div>');
	assert('单题逐页优先采用页面真实题号', getCxSinglePageQuestionIndex() === 6);
	document.querySelector('.mark_name')!.textContent = '无题号';
	assert('无题号时回退到 start', getCxSinglePageQuestionIndex() === 2);
	setQuestions('<input name="start" value="0">');
	assert('第一题保留序号零', getCxSinglePageQuestionIndex() === 0);
	setQuestions('<input name="start" value="-1">');
	assert('无有效题号时保留普通结果的题干匹配逻辑', getCxSinglePageQuestionIndex() === undefined);

	setQuestions(
		'<div class="questionLi"><input name="type117" value="0"><input name="type118" value="3">' +
			'<h3>两个有效字段冲突</h3></div>'
	);
	const conflicting = collectWorkOrExamElements('exam', true);
	assert(
		'保留 Plus 的题型冲突保护，不直接采用第一个字段',
		conflicting.length === 1 && resolveCxElementQuestionType(conflicting[0]) === undefined
	);

	setQuestions(
		'<div class="questionLi"><input name="type" value="3"><input name="type101" value="15"><h3>材料</h3>' +
			'<div class="reading_answer" qtype="0"><div class="reader_answer_tit">小题一</div>' +
			'<div class="stem_answer"><div class="answer_p">甲</div><div class="answer_p">乙</div></div></div>' +
			'<div class="reading_answer" qtype="4"><div class="reader_answer_tit">小题二</div>' +
			'<div class="textDIV"><textarea></textarea></div></div></div>'
	);
	const groups = collectWorkOrExamElements('exam', true);
	assert(
		'整卷预览的阅读小题使用各自的选项与填写位置',
		groups.length === 2 &&
			groups[0].options?.length === 2 &&
			resolveCxElementQuestionType(groups[1]) === 'completion' &&
			groups[1].options?.length === 1 &&
			!!groups[1].options[0]?.querySelector('textarea')
	);
}

document.body.innerHTML = '';
console.log(`\n✅ ${passed} 通过   ❌ ${failed} 失败   共 ${passed + failed} 项`);
if (failed > 0) {
	process.exit(1);
}
