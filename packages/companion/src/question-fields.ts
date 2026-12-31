import type { Question } from './bridge';

export const groupedType = (type?: string) => type === 'common_options' || type === 'line';

function stem(text: string) {
	return text
		.replace(/^\s*\d+\s*[.．、]\s*/, '')
		.replace(/^[（(【[][^)）】\]]{0,15}题[^)）】\]]*[)）】\]]/, '')
		.replace(/\s+/g, '')
		.trim();
}

/** Native chapter workers can search from the parent frame. Match only one question across readable documents. */
function questionRoot(question: Question): Element | undefined {
	const title = stem(question.title);
	const firstLine = stem(question.title.split('\n', 1)[0]);
	const roots: Element[] = [];
	const inspect = (doc: Document, depth: number) => {
		for (const root of Array.from(doc.querySelectorAll('.questionLi, .TiMu'))) {
			const heading = root.querySelector('.Zy_TItle .clearfix, h3.mark_name, h3');
			if (heading?.closest('.questionLi, .TiMu') !== root) continue;
			const headingText = stem(heading.textContent || '');
			if (
				headingText &&
				(firstLine === headingText ||
					title === headingText ||
					[',', '，'].some((separator) => title.startsWith(headingText + separator)))
			)
				roots.push(root);
		}
		if (depth < 2)
			for (const frame of Array.from(doc.querySelectorAll('iframe'))) {
				const child = frame.contentDocument;
				if (child) inspect(child, depth + 1);
			}
	};
	inspect(document, 0);
	if (roots.length === 1) return roots[0];
}

export function bankBlankCount(question: Question) {
	if (question.blank_count !== undefined) return question.blank_count;
	return (
		questionRoot(question)?.querySelectorAll('.textDIV textarea, .eidtDiv textarea, ul textarea').length || undefined
	);
}

/**
 * Older OCS versions can include the editor itself in the options of a Zhihuishu
 * training question. Check the owning document without forwarding or saving those
 * values. The companion never writes to the official script's controls.
 */
export function trainingDraftGuard(question: Question): (() => string | undefined) | undefined {
	if (
		!/(^|\.)(polymas|zhihuishu)\.com$/i.test(location.hostname) ||
		!/^\/(?:stu\/answer-homework|stu-exam\/answer-exam|exam-hub\/.+\/stu\/answer-training)(?:\/|$)/.test(
			location.pathname
		) ||
		(question.type && question.type !== 'completion' && question.type !== 'unknown')
	)
		return;

	const editorSelector = '.polymas-editor-container-component .tiptap, .vditor-content .vditor-reset';
	const changed = '智慧树题目或编辑器已变化，搭档已停止回传。请在原页面核对。';
	const occupied = '智慧树编辑器中已有内容，搭档已保留草稿并停止处理本题。';
	const title = stem(question.title);
	const headingSelector = '.qeustion-content .markdown-latex-container, .combination-content .markdown-latex-container';
	const headings = (root: Element) =>
		Array.from(root.querySelectorAll(headingSelector)).filter(
			(node) => !node.closest(editorSelector) && !node.querySelector(editorSelector)
		);
	const identity = (root: Element) =>
		JSON.stringify(
			headings(root).map((heading) => [
				stem(heading.textContent || ''),
				...Array.from(heading.querySelectorAll('img'), (img) => img.getAttribute('src'))
			])
		);
	const all = Array.from(document.querySelectorAll('.question-item')).filter((root) =>
		root.querySelector(editorSelector)
	);
	const matches = title
		? all.filter((root) => headings(root).some((heading) => stem(heading.textContent || '') === title))
		: [];
	// A formula or image can make text matching impossible. Check all candidates in that case.
	const roots = matches.length ? matches : all;
	if (!roots.length && question.type !== 'completion') return;
	if (question.options?.trim() || question.suggestion_options?.trim() || question.option_items?.length) {
		return () => occupied;
	}
	if (!roots.length) return () => changed;
	const readFields = () => roots.flatMap((root) => Array.from(root.querySelectorAll<HTMLElement>(editorSelector)));
	const editors = readFields();
	const initial = roots.map(identity);
	return () => {
		if (
			roots.some(
				(root, i) =>
					!root.isConnected ||
					root.ownerDocument !== document ||
					root.querySelector('.stu-score-show') ||
					identity(root) !== initial[i]
			)
		)
			return changed;
		const fields = readFields();
		if (fields.length !== editors.length || fields.some((field, i) => field !== editors[i])) return changed;
		for (const field of fields) {
			if (
				!field.isContentEditable ||
				field.closest('[hidden],[inert],[readonly],[aria-disabled="true"],[aria-readonly="true"]')
			) {
				return '智慧树编辑器当前不可编辑，搭档已停止处理本题。';
			}
			if (
				/[^\s\u200b\ufeff]/.test(field.textContent || '') ||
				field.querySelector(
					'img,svg,math,mjx-container,[data-latex],[data-slatex],[data-type="math"],video,audio,object,iframe,table,canvas,hr'
				)
			)
				return occupied;
		}
	};
}

export function readChoiceGroups(question: Question): string[][] | undefined {
	const root = questionRoot(question);
	if (!root) return;
	let groups: string[][];
	if (question.type === 'common_options') {
		groups = Array.from(root.querySelectorAll('.commonTm .B-answerCon')).map((box) =>
			Array.from(box.querySelectorAll('label .num_option')).map((option, i) => {
				const letter = String.fromCharCode(65 + i);
				return option.textContent
					?.trim()
					.replace(/[.．、]$/, '')
					.toUpperCase() === letter
					? letter
					: '';
			})
		);
	} else {
		const selects = Array.from(root.querySelectorAll('.thirdUlList .dept_select'));
		groups = selects.length
			? selects.map((box) =>
					Array.from(box.querySelectorAll<HTMLOptionElement>('option[value]'))
						.filter((option) => !option.disabled && option.value && !/请选择/.test(option.text))
						.map((option) => option.value)
			  )
			: Array.from(root.querySelectorAll('.line_answer_ct .selectBox')).map((box) =>
					Array.from(box.querySelectorAll('li[data]'))
						.filter((item) => item.querySelector('a'))
						.map((item) => item.getAttribute('data') || '')
						.filter((value) => /^[a-z]/i.test(value))
			  );
	}
	if (
		groups.length > 0 &&
		groups.length <= 50 &&
		groups.every(
			(group) =>
				group.length >= 2 &&
				group.length <= 26 &&
				group.every((value) => /^[a-z0-9_-]{1,24}$/i.test(value)) &&
				new Set(group.map((value) => value.toUpperCase())).size === group.length
		)
	)
		return groups;
}
