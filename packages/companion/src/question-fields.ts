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
