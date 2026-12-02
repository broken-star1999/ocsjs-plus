import { addWebSearchSource, readWebSearchCount } from './web-search';
import type { AIWebSearch, WebSearchSource } from './web-search';

export type DeepSeekEffort = 'none' | 'low' | 'high' | 'max';

export interface DeepSeekSettings {
	effort?: DeepSeekEffort;
	webSearch?: boolean;
}

const searchTool = 'deepseek_web_search';

export function deepSeekCapabilities(url: URL, model: string) {
	const id = model.trim();
	const official = url.origin === 'https://api.deepseek.com' && /^\/(?:v1\/)?chat\/completions$/.test(url.pathname);
	return {
		thinking:
			official &&
			['deepseek-flash', 'deepseek-v4-pro', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp'].includes(id),
		webSearch: official && id === 'deepseek-flash'
	};
}

export function checkDeepSeekSettings(url: URL, model: string, config: DeepSeekSettings) {
	const capabilities = deepSeekCapabilities(url, model);
	if (config.webSearch && !capabilities.webSearch)
		throw new Error('DeepSeek 联网搜索需要官方接口的 deepseek-flash 模型。');
	if (
		config.effort !== undefined &&
		(!capabilities.thinking || !['none', 'low', 'high', 'max'].includes(config.effort))
	) {
		throw new Error('当前模型或接口不支持所选的 DeepSeek 思考强度。');
	}
}

export function applyDeepSeekSettings(extra: Record<string, unknown>, config: DeepSeekSettings) {
	const next = { ...extra };
	if (config.webSearch || config.effort !== undefined) {
		delete next.reasoning_effort;
		next.thinking = { type: config.effort === 'none' ? 'disabled' : 'enabled' };
		if (config.effort !== undefined) next.reasoning_effort = config.effort;
	}
	if (config.webSearch) {
		// The web-tool transport accepts plain text only. The caller still asks for JSON in the prompt.
		next.response_format = { type: 'text' };
		next.tools = [{ type: searchTool }];
	}
	return next;
}

interface WebCall {
	type?: string;
	status?: string;
	sources?: WebSearchSource[];
	page?: WebSearchSource;
}

export function readDeepSeekWebResponse(
	message: { annotations?: unknown; server_tool_calls?: unknown; reasoning_content?: unknown } | undefined,
	usage: { tool_search?: unknown; tool_fetch?: unknown; tool_image_search?: unknown } | undefined,
	responseFailed: boolean
) {
	const { server_tool_calls: toolCalls, annotations, reasoning_content: finalReasoning } = message || {};
	const steps = Array.isArray(toolCalls) ? toolCalls : [];
	const calls: WebCall[] = steps
		.flatMap((step) => (Array.isArray(step?.calls) ? step.calls : []))
		.filter((call) => call?.type === searchTool);
	const sources = new Map<string, AIWebSearch['sources'][number]>();
	if (Array.isArray(annotations)) {
		for (const item of annotations)
			if (item?.type === 'url_citation') addWebSearchSource(sources, item.url_citation, true);
	}
	for (const call of calls) {
		if (call.status !== 'completed') continue;
		if (Array.isArray(call.sources)) call.sources.forEach((source) => addWebSearchSource(sources, source, false));
		addWebSearchSource(sources, call.page, false);
	}
	const searches = readWebSearchCount(usage?.tool_search);
	const pages = readWebSearchCount(usage?.tool_fetch);
	const imageSearches = readWebSearchCount(usage?.tool_image_search);
	const used =
		calls.some((call) => call.status === 'completed') ||
		sources.size > 0 ||
		Boolean(searches || pages || imageSearches);
	const failed = calls.some((call) => call.status === 'failed');
	const search: AIWebSearch = {
		status: responseFailed || (!used && failed) ? 'failed' : used ? 'used' : 'unused',
		searches,
		pages,
		imageSearches,
		sources: [...sources.values()]
	};
	const reasoning = [...steps.map((step) => step?.reasoning_content), finalReasoning]
		.filter((text): text is string => typeof text === 'string' && Boolean(text.trim()))
		.join('\n\n');
	return { search, reasoning };
}
