/* global GM_getValue, GM_setValue, GM_deleteValue */
import type { AIEnsembleRule, AISubjectiveRule } from '../../core/src/core/answer-wrapper/ai-ensemble';
import type { AIModelThreads, AIProviderState } from '../../core/src/core/answer-wrapper/ai-providers';

export const settingsKey = 'companion.settings';
export const themeKey = 'companion.theme';
export const connectionKey = 'companion.connection';
const secretKey = 'companion.pairing';

export interface Connection {
	received: number;
	legacy: boolean;
	page?: string;
	requestId?: string;
}

export function readConnection(): Connection {
	// Pre-0.2.2 timestamps cannot establish that OCS is running a stream-capable configuration.
	const saved = GM_getValue<Connection | undefined>(connectionKey, undefined);
	return saved ?? { received: 0, legacy: Boolean(readSecret()) };
}

export type ThemePreference = 'system' | 'light' | 'dark';

export interface Bank {
	id: string;
	name: string;
	endpoint: string;
	method: 'GET' | 'POST';
	queryField: string;
	optionsField: string;
	itemsPath: string;
	questionPath: string;
	answerPath: string;
	enabled: boolean;
}

export interface Settings {
	enabled: boolean;
	providers: AIProviderState;
	mode: 'single' | 'ensemble';
	participants: AIModelThreads[];
	rule: AIEnsembleRule;
	threshold: number;
	summary: string;
	subjective: AISubjectiveRule;
	subjectiveModel: string;
	imageInput: boolean;
	bridgeWaitSeconds: number;
	reviewSeconds: number;
	bankFirst: boolean;
	banks: Bank[];
}

const defaults: Settings = {
	enabled: true,
	providers: { sources: [], selection: '' },
	mode: 'single',
	participants: [],
	rule: 'confidence',
	threshold: 67,
	summary: '',
	subjective: 'manual',
	subjectiveModel: '',
	imageInput: false,
	bridgeWaitSeconds: 120,
	reviewSeconds: 0,
	bankFirst: false,
	banks: []
};

export const presets = [
	{ id: 'deepseek', label: 'DeepSeek', endpoint: 'https://api.deepseek.com', glyph: 'D' },
	{ id: 'mimo', label: 'MiMo', endpoint: 'https://api.xiaomimimo.com/v1', glyph: 'mi' },
	{ id: 'openai', label: 'OpenAI', endpoint: 'https://api.openai.com/v1', glyph: 'O' },
	{ id: 'custom', label: '自定义', endpoint: '', glyph: '+' }
] as const;

export const objectiveRules: Record<AIEnsembleRule, string> = {
	manual: '人工选择',
	unanimous: '全部一致',
	confidence: '达到一致率',
	summary: '由总结模型决定',
	'confidence-then-summary': '先看一致率，再总结',
	'summary-then-confidence': '先总结，再看一致率'
};

export const subjectiveRules: Record<AISubjectiveRule, string> = {
	manual: '人工选择',
	selected: '采用指定模型',
	summary: '由总结模型决定'
};

export function readSettings(): Settings {
	return { ...defaults, ...GM_getValue(settingsKey, {}) };
}

export function updateSettings(change: (current: Settings) => Settings): Settings {
	const next = change(readSettings());
	GM_setValue(settingsKey, next);
	return next;
}

export function readSecret(): string {
	return GM_getValue(secretKey, '');
}

export function pairingSecret(): string {
	const existing = readSecret();
	if (/^[\da-f]{64}$/.test(existing)) return existing;
	return rotatePairingSecret();
}

export function rotatePairingSecret(): string {
	const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) => n.toString(16).padStart(2, '0')).join(
		''
	);
	GM_setValue(secretKey, secret);
	GM_setValue(connectionKey, { received: 0, legacy: false });
	return secret;
}

export function safeHttpUrl(input: string): string | undefined {
	try {
		const url = new URL(input);
		if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
	} catch {
		return undefined;
	}
}

export function safeHost(input: string): string {
	try {
		return new URL(input).host || input;
	} catch {
		return input;
	}
}

function normalizeTheme(theme: unknown): ThemePreference {
	return theme === 'light' || theme === 'dark' ? theme : 'system';
}

export function readTheme(): ThemePreference {
	return normalizeTheme(GM_getValue(themeKey, 'system'));
}

export function saveTheme(theme: ThemePreference): ThemePreference {
	const normalized = normalizeTheme(theme);
	GM_setValue(themeKey, normalized);
	return normalized;
}

export function checkEndpoint(input: string): URL {
	const url = new URL(input.trim());
	const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
	if (
		(url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
		url.username ||
		url.password ||
		url.hash
	) {
		throw new Error('请输入 HTTPS 接口地址。本机接口可以使用 HTTP。');
	}
	return url;
}

export function bankKey(bank: Bank): string {
	return `companion.bank-key:${bank.id}:${bank.endpoint}`;
}

export function cleanupChangedBankKey(previous: Bank | undefined, next: Bank): void {
	if (previous && previous.endpoint !== next.endpoint) GM_deleteValue(bankKey(previous));
}
