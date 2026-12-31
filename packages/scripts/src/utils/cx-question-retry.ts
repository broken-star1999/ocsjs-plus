import type { QuestionRetryAdapter, QuestionTypes, RawElements, RetryAnswer, WorkContext } from '@ocsjs/core';
import { $ } from 'easy-us';

export type CXLayout = 'exam' | 'practice' | 'questionnaire' | 'chapter';
const textFields = 'textarea, input[type="text"], input:not([type])';

function selected(option: HTMLElement, layout: CXLayout): boolean {
	if (layout === 'practice')
		return option.classList.contains('active') || !!option.parentElement?.classList.contains('active');
	const parent = option.parentElement;
	const input = parent?.querySelector<HTMLInputElement>('input[type="radio"], input[type="checkbox"]');
	if (input) return input.checked;
	if (parent?.hasAttribute('aria-checked')) return parent.getAttribute('aria-checked') === 'true';
	// "uncheck_answer" is an unchecked marker, even though it contains "check_answer".
	return !!parent?.querySelector('[class^="check_answer"], [class*=" check_answer"]');
}

function editable(option: HTMLElement, layout: CXLayout) {
	const scope = layout === 'chapter' ? option.parentElement : option;
	if (!scope) throw new Error('未找到本题可编辑的填空区域。');
	const fields = option.matches(textFields) ? [option] : Array.from(scope.querySelectorAll<HTMLElement>(textFields));
	const frames = scope.querySelectorAll<HTMLIFrameElement>('iframe');
	const inlineSelector = '.InpDIV, [contenteditable="true"]';
	const mirrors = scope.matches(inlineSelector)
		? [scope]
		: Array.from(scope.querySelectorAll<HTMLElement>(inlineSelector));
	const inline = mirrors.find((element) => !element.querySelector(inlineSelector));
	if (
		fields.length > 1 ||
		frames.length > 1 ||
		mirrors.some((element) => inline && !element.contains(inline)) ||
		((inline || frames.length) && scope.querySelectorAll(textFields).length > 1)
	) {
		throw new Error('同一个空位有多个编辑器，请手动核对。');
	}
	if (frames.length) {
		const body = frames[0].contentDocument?.body;
		if (
			!body ||
			body.getAttribute('contenteditable') === 'false' ||
			(!fields.length && !body.isContentEditable && body.ownerDocument.designMode !== 'on')
		) {
			throw new Error('填空编辑器还未就绪或不可编辑，请检查本题。');
		}
		fields.push(body);
	}
	// Some chapter layouts mirror a textarea in a separate inline editor.
	if (inline && !fields.some((field) => inline.contains(field)) && !inline.querySelector('iframe')) {
		if (inline.getAttribute('contenteditable') === 'false' || (!fields.length && !inline.isContentEditable))
			throw new Error('当前题目不可编辑。');
		fields.push(inline);
	}
	if (!fields.length) throw new Error('未找到本题可编辑的填空区域。');
	if (fields.some((field) => field.matches(':disabled, [readonly], [aria-disabled="true"], [aria-readonly="true"]')))
		throw new Error('当前题目不可编辑。');
	return fields;
}

const readField = (field: HTMLElement) =>
	field.matches(textFields) ? (field as HTMLInputElement | HTMLTextAreaElement).value : field.textContent || '';
const hasContent = (field: HTMLElement) =>
	!!readField(field).replace(/[\s\u200b\ufeff]/g, '') ||
	!!field.querySelector('img, svg, math, audio, video, object, table');
const matches = (field: HTMLElement, value: string) =>
	readField(field).replace(/\r\n?/g, '\n') === value.replace(/\r\n?/g, '\n');

function writeField(field: HTMLElement, value: string) {
	if (field.matches(textFields)) (field as HTMLInputElement | HTMLTextAreaElement).value = value;
	else field.textContent = value;
	for (const name of ['input', 'change']) {
		const event = field.ownerDocument.createEvent('Event');
		event.initEvent(name, true, false);
		field.dispatchEvent(event);
	}
}

function validate<E>(ctx: WorkContext<E>, type: QuestionTypes, layout: CXLayout) {
	if (!type || !ctx.elements.options?.length)
		throw new Error(type === 'completion' ? '未找到本题可编辑的填空区域。' : '未找到本题可用的选项。');
	for (const option of ctx.elements.options) {
		if (!option || !ctx.root.isConnected || !ctx.root.contains(option))
			throw new Error('题目元素已变化，请重新检查本题。');
		if (
			option.closest('[aria-disabled="true"], [disabled], [aria-readonly="true"]') ||
			option.querySelector('input:disabled, textarea:disabled, textarea[readonly]') ||
			(type !== 'completion' && option.parentElement?.querySelector('input:disabled'))
		) {
			throw new Error('当前题目不可编辑，请检查本题。');
		}
		if (type === 'completion') editable(option, layout);
	}
}

/** Plan the complete question before touching the page. Only an explicit retry/adoption may replace written text. */
export async function applyCXAnswers<E>(
	answers: RetryAnswer[],
	ctx: WorkContext<E>,
	layout: CXLayout,
	format: (answer: string) => string,
	retryGuard?: () => void
) {
	const type = answers[0]?.type;
	const check = () => {
		if (ctx.isClosed?.()) throw new Error('原答题任务已关闭，已停止填写。');
		if (retryGuard) retryGuard();
		else validate(ctx, type, layout);
	};
	const active = async () => {
		await ctx.waitUntilActive?.();
		check();
	};
	await active();
	const all = ctx.elements.options as HTMLElement[];
	const targets = new Set(answers.map((answer) => answer.option));
	if (targets.size !== answers.length || answers.some(({ option }) => !all.includes(option))) {
		throw new Error('答案无法唯一对应页面选项，请核对本题。');
	}
	if (type === 'completion') {
		if (targets.size !== all.length) throw new Error('答案与空位数不一致，请核对本题。');
		const plan = answers.map(({ option, answer }) => ({
			option,
			value: format(answer),
			fields: editable(option, layout)
		}));
		const inspect = (item: (typeof plan)[number], verify = false) => {
			const { fields, option, value } = item;
			const current = editable(option, layout);
			if (!value.trim() || fields.length !== current.length || fields.some((field, i) => current[i] !== field))
				throw new Error('填空内容为空或编辑器已变化，请检查本题。');
			if (verify) {
				if (!fields.every((field) => matches(field, value))) throw new Error('页面填空内容未同步成功，请检查本题。');
			} else if (!retryGuard && fields.some((field) => hasContent(field) && !matches(field, value))) {
				throw new Error('已保留原有填写内容。请核对本题，确认需要替换后再重做。');
			}
		};
		for (const item of plan) inspect(item);
		for (const item of plan) {
			await active();
			inspect(item);
			if (item.fields.every((field) => matches(field, item.value))) continue;
			for (const field of item.fields) if (!matches(field, item.value)) writeField(field, item.value);
			check();
			inspect(item, true);
			const parent = item.option.parentElement?.parentElement;
			const scope = parent && ctx.root.contains(parent) ? parent : ctx.root;
			// 新版随堂单行输入框由 change 事件保存。老编辑器仍使用本题自己的保存控件。
			if (layout !== 'practice' || !item.option.matches('input.ofl-ipt'))
				scope.querySelector<HTMLElement>('[onclick*=saveQuestion]')?.click();
			await $.sleep(500);
		}
		await active();
		for (const item of plan) inspect(item, true);
		return;
	}
	for (const option of type === 'multiple' ? all : [answers[0].option]) {
		await active();
		if (selected(option, layout) !== targets.has(option)) {
			option.click();
			await $.sleep(500);
		}
	}
	await active();
	if (all.some((option) => selected(option, layout) !== targets.has(option)))
		throw new Error('已获得答案，但页面选中状态未同步成功，请检查本题。');
}

/** Random fallback must leave existing choices, handwritten text and unavailable controls alone. */
export function canFillEmptyChapterQuestion<E>(ctx: WorkContext<E>, type: QuestionTypes) {
	try {
		validate(ctx, type, 'chapter');
		return (ctx.elements.options as HTMLElement[]).every((option) =>
			type === 'completion' ? !editable(option, 'chapter').some(hasContent) : !selected(option, 'chapter')
		);
	} catch {
		return false;
	}
}

export function createCXQuestionRetryAdapter<E extends RawElements>(options: {
	layout: 'exam' | 'practice';
	requery?: QuestionRetryAdapter<E>['requery'];
	formatCompletion?: (answer: string) => string;
	type: (ctx: WorkContext<E>) => QuestionTypes;
	optionText: (option: HTMLElement, index: number) => string;
}): QuestionRetryAdapter<E> {
	return {
		type: options.type,
		requery: options.requery,
		optionText: options.optionText,
		validate(ctx) {
			validate(ctx, options.type(ctx), options.layout);
		},
		apply(answers, ctx, assertCurrent) {
			return applyCXAnswers(
				answers,
				ctx,
				options.layout,
				options.formatCompletion ?? ((answer) => answer),
				assertCurrent
			);
		}
	};
}
