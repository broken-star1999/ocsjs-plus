/* global GM_getValue, GM_xmlhttpRequest */
import {
	AIQuestion,
	getAIConfigurationError,
	getAIQuestionOptionTexts,
	searchAIAnswer
} from '../../core/src/core/answer-wrapper/ai';
import { canonicalEnsembleAnswers, searchAIEnsemble } from '../../core/src/core/answer-wrapper/ai-ensemble';
import { createAIAnswererWrappers } from '../../core/src/core/answer-wrapper/ai-providers';
import { resolveAIQuestionType } from '../../core/src/core/answer-wrapper/ai-question-type';
import type { Result, SearchInformation } from '../../core/src/core/answer-wrapper/interface';
import { normalizeStringKeepSign } from '../../core/src/core/utils/string';
import { isJudgementOptions, resolveJudgement } from '../../core/src/core/worker/resolvers/judgement';
import { splitAnswer } from '../../core/src/core/worker/utils';
import { buildAnswererEnv, IMAGE_URL_REGEX } from '../../scripts/src/utils/answerer-env';
import type { SearchSelection } from '../../scripts/src/utils/online-search-selection';
import type { Question } from './bridge';
import { bankBlankCount, groupedType, readChoiceGroups } from './question-fields';
import { Bank, Settings, bankKey, checkEndpoint } from './settings';

export const imageLimit = 8;
const imageBytesLimit = 12_000_000;
const supportedType = ['single', 'multiple', 'judgement', 'completion', 'unknown', 'common_options', 'line'];

function rejectSvgDataImages(images: Iterable<unknown>) {
	for (const image of images) {
		if (typeof image === 'string' && /^\s*data:image\/svg\+xml[;,]/i.test(image)) {
			throw new Error('搭档不支持内嵌 SVG 图片，请将图片转为 PNG 或 JPEG 后再搜题。');
		}
	}
}

function inlineOptionItems(question: Question): Question['option_items'] {
	if (question.option_items !== undefined || question.options?.trim()) return;
	if (!['single', 'multiple', 'judgement'].includes(resolveAIQuestionType(question))) return;

	// OCS sends pasted options in title. Recognize A.甲 while leaving A.field in source code alone.
	const title = question.suggestion_title?.trim() || question.title;
	const labels = [...title.matchAll(/^[\t \u3000]*([A-ZＡ-Ｚ])(?:\.(?![A-Za-z_$])|[．、)）:：])[\t \u3000]*/gmu)];
	if (
		labels.length < 2 ||
		labels.length > 26 ||
		!title.slice(0, labels[0].index).trim() ||
		(question.option_count !== undefined && question.option_count !== labels.length) ||
		labels.some((match, index) => match[1].normalize('NFKC').charCodeAt(0) !== 65 + index)
	)
		return;

	const items = labels.map((match, index) => {
		const text = title.slice(match.index! + match[0].length, labels[index + 1]?.index).trim();
		const imageRefs = text.match(/\[图片[1-9]\d*\]/g);
		return { label: match[1].normalize('NFKC'), text, ...(imageRefs ? { image_refs: [...new Set(imageRefs)] } : {}) };
	});
	if (items.every((item) => item.text)) return items;
}

export function checkQuestion(raw: Question): Question {
	if (!raw || typeof raw.title !== 'string' || !raw.title.trim())
		throw new Error('没有取得题目，请检查原版 OCS 的搜题内容。');
	const strings = [raw.title, raw.options, raw.suggestion_title, raw.suggestion_options];
	if (strings.some((value) => value !== undefined && (typeof value !== 'string' || value.length > 20_000))) {
		throw new Error('题干或选项长度超过 20,000 字符。');
	}
	const images = raw.images || [];
	if (Array.isArray(images)) rejectSvgDataImages(images);
	if (
		!Array.isArray(images) ||
		images.length > imageLimit ||
		images.some(
			(image) => typeof image !== 'string' || !/^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z\d+/]+=*$/i.test(image)
		) ||
		images.reduce((size, image) => size + image.length, 0) > imageBytesLimit
	) {
		throw new Error('请使用受支持的图片格式，每题最多 8 张，编码内容合计最多 12 MB。');
	}
	const imageUrls = new Set([
		...(raw.title.match(IMAGE_URL_REGEX) || []),
		...(raw.options?.match(IMAGE_URL_REGEX) || [])
	]);
	const expected = Math.max(images.length, imageUrls.size, raw.expected_image_count ?? 0);
	if (!Number.isInteger(expected) || expected > imageLimit) throw new Error('每题最多支持 8 张图片。');
	const question: Question = {
		...raw,
		title: raw.title.trim(),
		type: supportedType.includes(raw.type || '') ? raw.type : 'unknown',
		images,
		expected_image_count: expected
	};
	const items = inlineOptionItems(question);
	if (items) question.option_items = items;
	if (groupedType(question.type) && !question.choice_groups) question.choice_groups = readChoiceGroups(question);
	return question;
}

export async function prepareManualQuestion(
	selection: SearchSelection,
	type: string,
	options: string,
	imageInput: boolean
): Promise<Question> {
	const optionLines = options
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	const used = new Map(selection.images.map((image) => [image.marker, image.url]));
	const expand = (text: string) => text.replace(/\[图片\d+\]/g, (label) => used.get(label) || label);
	const find = (text: string) => [...text.matchAll(/\[图片\d+\]/g)].flatMap(([label]) => used.get(label) || []);
	const found = new Set([...find(selection.text), ...find(options)]);
	if (found.size > imageLimit) throw new Error('每题最多 8 张图片，请先移除多余图片。');
	rejectSvgDataImages(found);
	const { env } = await buildAnswererEnv({
		type,
		title: expand(selection.text),
		options: expand(options),
		titleImages: find(selection.text),
		optionsImages: find(options),
		optionItems:
			['single', 'multiple', 'judgement'].includes(type) && optionLines.length
				? optionLines.map((line) => ({ text: expand(line), images: find(line) }))
				: undefined,
		enableImageOptimize: imageInput && found.size > 0
	});
	return checkQuestion({ ...env, title: selection.text.trim(), options } as Question);
}

function atPath(value: unknown, path: string): unknown {
	for (const key of path.split('.').filter(Boolean)) {
		if (value === null || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, key)) return;
		value = (value as Record<string, unknown>)[key];
	}
	return value;
}

export function answerParts(info: SearchInformation): string[] {
	const result = info.results[0];
	if (!result) return [];
	const parts = (result.extra_data as { answers?: unknown } | undefined)?.answers;
	return Array.isArray(parts) && parts.every((part) => typeof part === 'string') ? parts : [result.answer];
}

// Native editors use the same string for textarea.value and rich-text innerHTML.
function preservesEditorText(value: string): boolean {
	if (/<[a-z/!?]/i.test(value)) return false;
	if (!value.includes('&')) return true;
	try {
		const template = document.createElement('template');
		template.innerHTML = value.replace(/</g, '&lt;');
		return template.content.textContent === value;
	} catch {
		return false;
	}
}

/** A literal single-choice label can itself contain the bank's answer delimiters. */
function literalSingleOptions(question: Question, raw: string): number[] {
	if (resolveAIQuestionType(question) !== 'single' || !raw.trim()) return [];
	const answer = raw.trim();
	return getAIQuestionOptionTexts(question).reduce<number[]>((matches, text, index) => {
		const label = text.trim();
		if (label === answer || label.replace(/^[A-Z][.、．]\s*/i, '') === answer) matches.push(index);
		return matches;
	}, []);
}

export function replyAnswer(question: Question, proposed: string[]): string | undefined {
	const parts = proposed.map((value) => value.trim());
	if (!parts.length || parts.some((value) => !value || value.length > 8000 || value.includes('\0'))) return;
	if (groupedType(question.type)) {
		const matched = question.choice_groups && canonicalEnsembleAnswers(parts, question);
		return matched && JSON.stringify(matched);
	}
	const type = resolveAIQuestionType(question);
	const texts = getAIQuestionOptionTexts(question);
	if (type === 'judgement' || (type === 'single' && isJudgementOptions(texts))) {
		const verdict = parts.length === 1 && resolveJudgement([parts], ['正确', '错误']);
		return verdict && verdict.finish ? verdict.option : undefined;
	}
	if (type === 'single' || type === 'multiple') {
		const selected = type === 'multiple' && parts.every((part) => /^[a-z]+$/i.test(part)) ? [parts.join('')] : parts;
		const canonical = canonicalEnsembleAnswers(selected, question);
		if (canonical) {
			const count =
				question.option_count ?? question.option_items?.length ?? texts.filter((text) => text.trim()).length;
			if (count && [...canonical[0]].every((letter) => letter.charCodeAt(0) - 65 < count)) return canonical[0];
		}
		if (type === 'single' && parts.length === 1) {
			const exact = literalSingleOptions(question, parts[0]);
			if (exact.length) {
				const count = question.option_count ?? texts.length;
				if (exact.length !== 1 || exact[0] >= Math.min(26, count)) return;
				return String.fromCharCode(65 + exact[0]);
			}
		}
		const matching = parts.flatMap((item) => splitAnswer(item));
		const normalizeOption = (value: string) => normalizeStringKeepSign(value.replace(/^\s*[A-Z][.、．]\s*/i, ''));
		const normalized = texts.map(normalizeOption);
		if (
			(type === 'multiple' || matching.length === 1) &&
			matching.length &&
			matching.every((item) => normalized.filter((option) => option === normalizeOption(item)).length === 1)
		) {
			return matching.map((item) => String.fromCharCode(65 + normalized.indexOf(normalizeOption(item)))).join('');
		}
		return;
	}
	if (!parts.every(preservesEditorText)) return;
	if (type === 'completion') {
		if (question.blank_count !== undefined && parts.length !== question.blank_count) return;
		// Both the native fill resolver and its online search panel decode this array once.
		return JSON.stringify(parts);
	}
	if (parts.some((part) => /[#|;；]|===|---/.test(part))) return;
	return parts.join('#');
}

function queryBank(bank: Bank, question: AIQuestion): Promise<unknown> {
	const url = checkEndpoint(bank.endpoint);
	const key = GM_getValue(bankKey(bank), '').trim();
	const data: Record<string, string> = { [bank.queryField]: question.title };
	if (bank.optionsField) data[bank.optionsField] = question.options || '';
	if (bank.method === 'GET') Object.entries(data).forEach(([field, value]) => url.searchParams.set(field, value));
	return new Promise((resolve, reject) => {
		const signal = question.signal;
		if (signal?.aborted) return reject(new Error('已停止搜题。'));
		let request: ReturnType<typeof GM_xmlhttpRequest>;
		const done = (error?: string, payload?: unknown) => {
			clearTimeout(timer);
			signal?.removeEventListener('abort', cancel);
			if (error) reject(new Error(error));
			else resolve(payload);
		};
		const cancel = () => {
			done('题库请求已停止或超时。');
			request?.abort?.();
		};
		const timer = setTimeout(cancel, 8000);
		signal?.addEventListener('abort', cancel, { once: true });
		try {
			request = GM_xmlhttpRequest({
				method: bank.method,
				url: url.href,
				anonymous: true,
				headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
				...(bank.method === 'POST' ? { data: JSON.stringify(data) } : {}),
				onload: (response) => {
					if (response.status < 200 || response.status >= 300) return done(`题库返回 HTTP ${response.status}。`);
					try {
						done(undefined, JSON.parse(response.responseText));
					} catch {
						done('题库未返回合法 JSON。');
					}
				},
				onerror: () => done('题库网络请求失败。'),
				onabort: () => done('题库请求已停止。')
			});
		} catch {
			done('题库请求未能发出，请检查脚本管理器的网络权限。');
		}
	});
}

function bankAnswer(bank: Bank, response: unknown, question: AIQuestion): Result | undefined {
	const data = atPath(response, bank.itemsPath);
	const rows = Array.isArray(data) ? data : [data];
	for (const row of rows) {
		const title = bank.questionPath ? atPath(row, bank.questionPath) : undefined;
		if (
			bank.questionPath &&
			(typeof title !== 'string' || normalizeStringKeepSign(title) !== normalizeStringKeepSign(question.title))
		)
			continue;
		const raw = atPath(row, bank.answerPath);
		let group = Array.isArray(raw) ? raw : [raw];
		if (typeof raw === 'string') {
			const singleBlank =
				resolveAIQuestionType(question) === 'completion' && (bankBlankCount(question) === 1 || raw.trim() === '[]');
			if (!singleBlank && !literalSingleOptions(question, raw).length) group = splitAnswer(raw);
		}
		if (group.every((item) => typeof item === 'string' || typeof item === 'number')) {
			const parts = group.map((item) => String(item).trim());
			const answer = replyAnswer(question, parts);
			if (answer)
				return {
					question: question.title,
					answer,
					extra_data: {
						answers: resolveAIQuestionType(question) === 'completion' || groupedType(question.type) ? parts : [answer]
					}
				};
		}
	}
}

function configuredAnswerer(settings: Settings) {
	return createAIAnswererWrappers(settings.providers, settings.mode === 'ensemble', settings.participants, {
		rule: settings.rule,
		threshold: settings.threshold,
		summaryEnabled: Boolean(settings.summary),
		summarySelection: settings.summary,
		subjectiveRule: settings.subjective,
		subjectiveSelection: settings.subjectiveModel
	})[0];
}

/** Check the active strategy locally. A configured source does not guarantee a reply. */
export function sourceReadiness(settings: Settings) {
	const banks = settings.bankFirst ? settings.banks.filter((bank) => bank.enabled).length : 0;
	const wrapper = configuredAnswerer(settings);
	const group = wrapper?.aiEnsemble;
	const models = wrapper?.ai ? [wrapper.ai] : group?.models || [];
	const warning =
		group?.error ||
		group?.objectiveError ||
		group?.summaryError ||
		(group?.summary && getAIConfigurationError(group.summary)) ||
		(models.length
			? models.map(getAIConfigurationError).find(Boolean)
			: '请先在「模型」中添加模型，或在「策略」中开启题库优先。');
	const modelReady = models.length > 0 && !warning;
	return {
		banks,
		modelReady,
		configured: banks > 0 || modelReady,
		warning: banks && !models.length && settings.mode === 'single' ? '' : warning
	};
}

export async function lookup(
	settings: Settings,
	question: AIQuestion,
	onBank: (name: string, state: string) => void
): Promise<SearchInformation> {
	if (groupedType(question.type) && !question.choice_groups) {
		return { name: '分组题', results: [], error: '无法核对每个小题的选项和顺序，请在原题人工核对。' };
	}
	if (settings.bankFirst) {
		for (const bank of settings.banks.filter((entry) => entry.enabled)) {
			if (question.signal?.aborted) throw new Error('已停止搜题。');
			onBank(bank.name, '查询中');
			try {
				const result = bankAnswer(bank, await queryBank(bank, question), question);
				if (result) {
					onBank(bank.name, '已匹配');
					return { name: bank.name, results: [result] };
				}
				onBank(bank.name, '没有匹配答案');
			} catch (error) {
				onBank(bank.name, (error as Error).message);
			}
		}
	}
	const wrapper = configuredAnswerer(settings);
	const input = settings.imageInput ? question : { ...question, images: [] };
	if (!settings.imageInput && question.expected_image_count) {
		return { name: 'AI', results: [], error: '请在搭档的策略中启用图片，并在模型设置中开启图片输入。' };
	}
	if (wrapper?.aiEnsemble) return searchAIEnsemble(wrapper.aiEnsemble, input, 30_000);
	if (wrapper?.ai) return searchAIAnswer(wrapper.ai, input, 30_000);
	if (settings.bankFirst && settings.banks.some((bank) => bank.enabled)) {
		return { name: '题库', results: [], error: '题库未返回可用答案，且未配置备用模型。请查看题库查询记录。' };
	}
	return { name: 'AI', results: [], error: '请先在「模型」中启用模型，再在「策略」中选择。' };
}
