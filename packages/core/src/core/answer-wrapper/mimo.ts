import { addWebSearchSource, readWebSearchCount } from './web-search';
import type { AIWebSearch } from './web-search';

export type MiMoWebSearchMode = 'auto' | 'force';

export function isMiMoV26Model(model: string): boolean {
	return /^mimo-v2\.6-(?:flash|pro|pro-ultraspeed)$/.test(model.trim());
}

export function supportsMiMoWebSearch(url: URL, model: string): boolean {
	return (
		url.origin === 'https://api.xiaomimimo.com' && url.pathname === '/v1/chat/completions' && isMiMoV26Model(model)
	);
}

export function checkMiMoWebSearch(url: URL, model: string, mode: MiMoWebSearchMode): void {
	if (!supportsMiMoWebSearch(url, model)) throw new Error('MiMo 联网搜索需要小米官方接口和支持联网的 MiMo V2.6 模型。');
	if (mode !== 'auto' && mode !== 'force') throw new Error('MiMo 联网方式无效，请重新保存模型设置。');
}

export function readMiMoWebResponse(
	annotations: unknown,
	usage: { tool_usage?: unknown; page_usage?: unknown } | undefined,
	responseFailed: boolean
): AIWebSearch {
	const sources = new Map<string, AIWebSearch['sources'][number]>();
	if (Array.isArray(annotations)) {
		for (const item of annotations) if (item?.type === 'url_citation') addWebSearchSource(sources, item, true);
	}
	const searches = readWebSearchCount(usage?.tool_usage);
	const pages = readWebSearchCount(usage?.page_usage);
	return {
		status: responseFailed ? 'failed' : searches || pages || sources.size ? 'used' : 'unused',
		searches,
		pages,
		sources: [...sources.values()]
	};
}
