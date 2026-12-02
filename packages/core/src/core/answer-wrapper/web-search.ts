export interface AIWebSearch {
	status: 'unused' | 'used' | 'failed';
	searches?: number;
	pages?: number;
	imageSearches?: number;
	sources: { url: string; title: string; cited: boolean }[];
}

export interface WebSearchSource {
	url?: unknown;
	title?: unknown;
}

export function addWebSearchSource(
	sources: Map<string, AIWebSearch['sources'][number]>,
	source: WebSearchSource | undefined,
	cited: boolean
): void {
	if (sources.size >= 10 || typeof source?.url !== 'string' || source.url.length > 2048) return;
	try {
		const url = new URL(source.url);
		if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || sources.has(url.href)) return;
		const title =
			typeof source.title === 'string' && source.title.trim() ? source.title.trim().slice(0, 150) : url.hostname;
		sources.set(url.href, { url: url.href, title, cited });
	} catch {
		/* Ignore malformed or unusable links. */
	}
}

export function readWebSearchCount(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
