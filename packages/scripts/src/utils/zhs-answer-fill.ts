import type { DefaultWork, RawElements, RemotePage, WorkContext } from '@ocsjs/core';
import { $ } from 'easy-us';
import { waitFor } from './study';

type ChoiceStyle = 'native' | 'element' | 'icon' | 'component' | 'training';
type TextControl = {
	target: object;
	read: () => string;
	assertEmpty: () => void;
	write: (answer: string, assertCurrent: () => void) => void | Promise<void>;
};
type TextControlFor = (option: HTMLElement) => TextControl | undefined;

const choiceInput = 'input[type="radio"],input[type="checkbox"]';
const elementChoice = '.el-radio__input,.el-checkbox__input';
const checkedChoice = '.el-radio__input.is-checked,.el-checkbox__input.is-checked,[aria-checked="true"]';
const choiceFailure = '填写失败，页面未确认所需选项。请定位原题核对。';
const textFailure = '填写失败，页面未保留填写内容。请定位原题核对。';
const lockedTextFailure = '当前输入框或编辑器不可编辑，已停止自动填写。';
const draftMessage = '已保留原有内容。需要自动填写时，请先在原页面核对并清空本题。';
const changedMessage = '原题或输入框已变化，已停止自动填写。请在原页面核对。';
const missingText = '未找到本题可编辑的填空区域。请检查原页面。';

function hasText(value: string) {
	return /[^\s\u200b\ufeff]/.test(value);
}

function assertNoDraft(node: HTMLElement | DocumentFragment) {
	if (
		hasText(node.textContent || '') ||
		node.querySelector(
			'img,svg,math,mjx-container,[data-latex],[data-slatex],[data-type="math"],video,audio,object,iframe,table,canvas,hr'
		)
	)
		throw new Error(draftMessage);
}

function findControl<T extends HTMLElement>(option: HTMLElement, selector: string) {
	return option.matches(selector) ? (option as T) : option.querySelector<T>(selector);
}

function readChoice(option: HTMLElement, style: ChoiceStyle) {
	switch (style) {
		case 'native': {
			const input = findControl<HTMLInputElement>(option, choiceInput);
			return { target: input && option, selected: !!input?.checked };
		}
		case 'element':
		case 'icon': {
			const input = findControl(option, elementChoice);
			const icon = style === 'icon' ? option.querySelector<HTMLElement>('i.iconfont') : undefined;
			return {
				target: input || icon,
				selected: !!findControl(option, checkedChoice) || !!icon?.classList.contains('checkedIcon')
			};
		}
		case 'component':
			return { target: option, selected: !!findControl(option, 'div.bg-mainBg,[aria-checked="true"]') };
		case 'training': {
			const control = option.closest<HTMLElement>('.option-item') || option;
			return {
				target: option,
				selected:
					!!findControl(control, checkedChoice) || !!findControl<HTMLInputElement>(control, choiceInput)?.checked
			};
		}
	}
}

const comparable = (answer: string) =>
	answer
		.replace(/\r\n?/g, '\n')
		.replace(/\u00a0/g, ' ')
		.trim();

function notifyInput(element: HTMLElement) {
	const InputEventType = element.ownerDocument.defaultView?.Event ?? Event;
	element.dispatchEvent(new InputEventType('input', { bubbles: true }));
}

function isAvailableForWriting(element: HTMLElement) {
	return !element.closest('[hidden],[inert],[readonly],[aria-disabled="true"],[aria-readonly="true"]');
}

export function zhsFormText(selector: string, remotePage?: RemotePage): TextControlFor {
	const fieldSelector = `:is(${selector}):not(input[type="hidden"],[hidden],[hidden] *)`;
	return (option) => {
		const input = findControl<HTMLInputElement | HTMLTextAreaElement>(option, fieldSelector);
		if (!input) return;
		const assertWritable = () => {
			if (!option.contains(input) || !input.matches(fieldSelector)) throw new Error(textFailure);
			if (input.readOnly || input.matches(':disabled') || !isAvailableForWriting(input)) {
				throw new Error(lockedTextFailure);
			}
		};
		const assertEmpty = () => {
			assertWritable();
			if (hasText(input.value)) throw new Error(draftMessage);
		};
		return {
			target: input,
			read: () => input.value,
			assertEmpty,
			async write(answer, assertCurrent) {
				assertCurrent();
				assertEmpty();
				if (remotePage) {
					await remotePage.click(input);
					assertCurrent();
					assertEmpty();
					if (input.ownerDocument.activeElement !== input) throw new Error(changedMessage);
					input.value = '';
					await remotePage['keyboard.type'](answer, { delay: Math.floor(Math.random() * 100) });
				} else {
					input.focus({ preventScroll: true });
					assertCurrent();
					assertEmpty();
					input.value = answer;
					notifyInput(input);
					input.blur();
				}
			}
		};
	};
}

export function zhsExamText(option: HTMLElement): TextControl | undefined {
	if (!option.classList.contains('real-editor')) return zhsFormText('input')(option);
	const editor = Reflect.get(option, 'ckeditorInstance');
	const data = editor?.data;
	if (typeof data?.get !== 'function' || typeof data?.set !== 'function') return;
	const content = () => {
		const template = option.ownerDocument.createElement('template');
		template.innerHTML = data.get();
		return template.content;
	};
	const assertEmpty = () => {
		if (Reflect.get(option, 'ckeditorInstance') !== editor || editor.data !== data) throw new Error(changedMessage);
		if (editor.isReadOnly === true || !isAvailableForWriting(option)) throw new Error(lockedTextFailure);
		assertNoDraft(content());
	};
	return {
		target: editor,
		read: () => content().textContent || '',
		assertEmpty,
		write(answer, assertCurrent) {
			assertCurrent();
			assertEmpty();
			const paragraph = option.ownerDocument.createElement('p');
			paragraph.textContent = answer;
			data.set(paragraph.outerHTML);
		}
	};
}

export function zhsTrainingText(option: HTMLElement): TextControl | undefined {
	const tiptap = findControl(option, '.tiptap');
	const editor =
		tiptap || findControl(option, '.vditor-reset[contenteditable]') || findControl(option, '.vditor-reset');
	if (!editor) return;
	const assertEmpty = () => {
		// Resolve the explicit editing state in DOM environments without isContentEditable.
		const editingHost = editor.closest(
			'[contenteditable=""],[contenteditable="true" i],[contenteditable="plaintext-only" i],[contenteditable="false" i]'
		);
		const editable =
			editor.isContentEditable ??
			(!!editingHost && editingHost.getAttribute('contenteditable')?.toLowerCase() !== 'false');
		if (!editable || !isAvailableForWriting(editor)) throw new Error(lockedTextFailure);
		assertNoDraft(editor);
	};
	return {
		target: editor,
		read: () => editor.textContent || '',
		assertEmpty,
		write(answer, assertCurrent) {
			assertCurrent();
			assertEmpty();
			const paragraph = editor.ownerDocument.createElement('p');
			if (!tiptap) paragraph.dataset.block = '0';
			paragraph.textContent = answer;
			editor.textContent = '';
			editor.appendChild(paragraph);
			notifyInput(editor);
		}
	};
}

export function createZhsAnswerFill(
	style: ChoiceStyle,
	remotePage?: RemotePage,
	textControlFor?: TextControlFor
): Pick<DefaultWork<RawElements>, 'handler' | 'verifyFilled'> & {
	guardTextInputs: (ctx: WorkContext<any>) => boolean;
} {
	// Keep only local control identities and our own writes. Never cache a user's draft.
	const pending = new WeakMap<
		WorkContext<any>,
		{ targets: object[]; written: Map<HTMLElement, string>; title: string }
	>();
	function guardTextInputs(ctx: WorkContext<any>) {
		if (style === 'training' && ctx.root.querySelector('.stu-score-show')) {
			throw new Error('本题已批阅，已停止自动填写。');
		}
		const options = (ctx.elements.options ?? []).filter((item): item is HTMLElement => !!item);
		if (ctx.type !== 'completion') {
			if (!ctx.type && (ctx.elements.answerFields?.length || options.some((item) => textControlFor?.(item)))) {
				throw new Error('未识别本题的输入类型，已保留原内容。');
			}
			return false;
		}
		if (!options.length || !textControlFor) throw new Error(missingText);
		const title = JSON.stringify(
			(ctx.elements.titles ?? ctx.elements.title ?? []).map((node) => {
				if (!node || !ctx.root.contains(node)) throw new Error(changedMessage);
				return [node.textContent, ...Array.from(node.querySelectorAll('img'), (img) => img.getAttribute('src'))];
			})
		);
		const previous = pending.get(ctx);
		if (previous && (previous.targets.length !== options.length || previous.title !== title))
			throw new Error(changedMessage);
		const targets = options.map((item, index) => {
			if (!item.isConnected || !ctx.root.contains(item)) throw new Error(changedMessage);
			const control = textControlFor(item);
			if (!control) throw new Error(missingText);
			if (previous && previous.targets[index] !== control.target) throw new Error(changedMessage);
			const written = previous?.written.get(item);
			if (written === undefined) control.assertEmpty();
			else if (comparable(control.read()) !== comparable(written)) throw new Error(changedMessage);
			return control.target;
		});
		if (new Set(targets).size !== targets.length) throw new Error(changedMessage);
		if (!previous) pending.set(ctx, { targets, written: new Map(), title });
		return true;
	}
	const hasText = (option: HTMLElement, answer: string) => {
		const text = textControlFor?.(option)?.read();
		return text !== undefined && comparable(text) === comparable(answer);
	};
	const waitForFill = async (check: () => boolean, message: string) => {
		await $.sleep(200);
		await waitFor(check, { check_period_ms: 50, timeout_seconds: 1, timeout_message: message });
	};
	return {
		guardTextInputs,
		async handler(type, answer, option, ctx) {
			const failure = type === 'completion' ? textFailure : choiceFailure;
			const assertCurrent = () => {
				if (ctx.isClosed?.() || !ctx.root.isConnected || !option?.isConnected || !ctx.root.contains(option)) {
					throw new Error(failure);
				}
				if (type === 'completion' || style === 'training') guardTextInputs(ctx);
			};
			assertCurrent();
			if (type === 'completion') {
				const control = textControlFor?.(option);
				if (!control || !answer.trim()) throw new Error(textFailure);
				await control.write(answer, assertCurrent);
				pending.get(ctx)?.written.set(option, answer);
				await waitForFill(() => option.isConnected && hasText(option, answer), textFailure);
			} else {
				const choice = readChoice(option, style);
				if (choice.selected) return;
				if (!choice.target) throw new Error(choiceFailure);
				if (remotePage) await remotePage.click(choice.target);
				else choice.target.click();
				await waitForFill(() => option.isConnected && readChoice(option, style).selected, choiceFailure);
			}
		},
		verifyFilled(ctx, fills) {
			if (fills.length === 0) throw new Error(ctx.type === 'completion' ? textFailure : choiceFailure);
			if (ctx.type === 'completion') {
				if (
					!fills.every(
						({ option, answer }) => ctx.root.contains(option) && option.isConnected && hasText(option, answer)
					)
				) {
					throw new Error(textFailure);
				}
				return;
			}

			const selected = new Set(fills.map(({ option }) => option));
			if (
				fills.some(
					({ option }) => !option.isConnected || !ctx.root.contains(option) || !readChoice(option, style).selected
				)
			) {
				throw new Error(choiceFailure);
			}
			if (ctx.elements.options?.some((option) => option && !ctx.root.contains(option))) throw new Error(choiceFailure);
			if (
				ctx.elements.options?.some((option) => option && !selected.has(option) && readChoice(option, style).selected)
			) {
				throw new Error('填写失败，页面仍有其他已选项。请定位原题核对。');
			}
		}
	};
}
