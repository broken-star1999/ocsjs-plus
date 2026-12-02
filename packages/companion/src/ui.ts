/* global GM_setClipboard, HTMLElementTagNameMap */
type Child = Node | string | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]) {
	const element = document.createElement(tag);
	if (className) element.className = className;
	for (const child of children) if (child !== undefined && child !== false) element.append(child);
	return element;
}

type Icon = 'connect' | 'models' | 'strategy' | 'search' | 'log' | 'copy' | 'window' | 'image' | 'selection' | 'plus';

export function icon(name: Icon) {
	const mark = el('span', 'glyph glyph-' + name);
	mark.setAttribute('aria-hidden', 'true');
	return mark;
}

export function button(text: string, className = '', action?: (event: MouseEvent) => void, symbol?: Icon) {
	const element = el('button', className, text);
	element.type = 'button';
	if (symbol) element.prepend(icon(symbol));
	if (action) element.addEventListener('click', action);
	return element;
}

export function input(value = '', placeholder = '', type = 'text') {
	const element = el('input');
	element.type = type;
	element.value = value;
	element.placeholder = placeholder;
	return element;
}

export function area(value: string, placeholder: string, rows = 3) {
	const element = el('textarea');
	element.value = value;
	element.placeholder = placeholder;
	element.rows = rows;
	return element;
}

export function select(choices: [string, string][], value: string) {
	const element = el('select');
	for (const [id, name] of choices) {
		const option = el('option', '', name);
		option.value = id;
		element.append(option);
	}
	element.value = value;
	return element;
}

export function field(label: string, control: HTMLElement, hint?: string) {
	control.setAttribute('aria-label', label);
	return el('label', 'field', el('span', 'field-name', label), control, hint && el('small', 'muted', hint));
}

export function check(label: string, value: boolean, hint?: string) {
	const control = input('', '', 'checkbox');
	control.checked = value;
	return {
		control,
		view: el('label', 'check', control, el('span', '', el('span', '', label), hint && el('small', 'muted', hint)))
	};
}

export function numberInput(value: number, min: number, max: number) {
	const control = input(String(value), '', 'number');
	control.min = String(min);
	control.max = String(max);
	return control;
}

export function pageHeading(title: string, info?: string, action?: HTMLElement) {
	return el('div', 'page-heading', el('div', 'grow', el('h2', '', title), info && el('p', 'muted', info)), action);
}

export function badge(text: string, state = '') {
	return el('span', `badge ${state}`, text);
}

export async function copyText(value: string) {
	if (typeof GM_setClipboard === 'function') GM_setClipboard(value, 'text');
	else await globalThis.navigator.clipboard.writeText(value);
}

export function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : String(error);
}

export interface ViewContext {
	refresh: () => void;
	announce: (text: string, error?: boolean) => void;
}
