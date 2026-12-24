import { AnswererWrapper } from '@ocsjs/core';
import { getImageSize, upscalePngDataUrl } from './png-upscaler';

export interface ImageSuggestionResult {
	/** base64 图片数组，顺序对应 [图片1]、[图片2]… */
	images: string[];
	/** 与 images 严格同序的图片原始 URL（[图片N] 还原的单一数据源，已跳过转换失败项） */
	urls: string[];
	/** 原题标题中图片 URL 替换为 [图片N] 占位符后的文本（不含 base64） */
	suggestion_title: string;
	/** 原选项中图片 URL 替换为 [图片N] 占位符后的文本（不含 base64），无图片时为 undefined */
	suggestion_options?: string;
}

/** A page option before flattening; its internal newlines and repeated content are significant. */
export interface AnswererOptionItem {
	text: string;
	images?: string[];
}

/** 是否运行在 Node 环境（非浏览器 / 非油猴脚本） */
function isNodeEnv(): boolean {
	return (
		typeof process !== 'undefined' &&
		!!(process as any).versions?.node &&
		(globalThis as any).GM_xmlhttpRequest === undefined
	);
}

/** Node 下用 node-fetch 拉取图片并转为 data URL（base64） */
async function nodeFetchToBase64(url: string): Promise<string> {
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	const fet: typeof fetch = require('node-fetch').default || require('node-fetch');
	// 携带 Referer / User-Agent 绕过防盗链（如 chaoxing 403）
	let referer = '';
	try {
		referer = new URL(url).origin + '/';
	} catch {
		// 非 URL，忽略
	}
	const res = await fet(url, {
		headers: {
			Referer: referer,
			'User-Agent':
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
		}
	});
	if (!res.ok) {
		throw new Error(`图片下载失败 ${res.status}`);
	}
	// node-fetch v2 支持 .buffer()
	const buffer = (res as any).buffer ? (res as any).buffer() : res.arrayBuffer();
	const buf: Buffer = buffer instanceof Promise ? await buffer : buffer;
	const contentType = res.headers.get('content-type') || 'image/png';
	return `data:${contentType};base64,${buf.toString('base64')}`;
}

/**
 * URL → base64 会话级缓存（LRU）。
 * 同一份试卷中公式图常在多题间复用，重试/重新答题也会重复请求同一批图片，
 * 命中缓存可跳过网络下载与 Canvas 转换。
 */
const IMAGE_BASE64_CACHE_MAX = 200;
const imageBase64Cache = new Map<string, string>();

/**
 * 单张图片转换超时（毫秒）。
 * 图片加载 / GM 请求不回调（防盗链、网络挂起、跨域授权弹窗未处理）时，
 * 转换 Promise 永远不会结束，createImageSuggestion 的 Promise.all 会一直等待，
 * 导致整个搜题流程卡住。超时后按单图失败处理，由调用方跳过该图继续搜题。
 */
const IMAGE_CONVERT_TIMEOUT_MS = 8000;

/** 给转换 Promise 加超时；底层请求无法中断，但不会阻塞调用方 */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(message)), ms);
		promise.then(
			(value) => {
				clearTimeout(timer);
				resolve(value);
			},
			(error) => {
				clearTimeout(timer);
				reject(error);
			}
		);
	});
}

/**
 * 将图片转换为 base64 字符串
 * 支持传入 URL 字符串或 HTMLImageElement
 * 优先使用 Canvas 方式（浏览器已携带认证信息加载图片，可绕过防盗链）
 * Canvas 失败时（跨域无 CORS 头导致画布被污染）回退到 GM_xmlhttpRequest
 */
export function imageToBase64(source: string | HTMLImageElement): Promise<string> {
	const url = typeof source === 'string' ? source : source.src;
	// data URL 本身已是 base64 且键过长，不参与缓存
	if (url && !url.startsWith('data:')) {
		const cached = imageBase64Cache.get(url);
		if (cached) {
			// LRU：命中后刷新为最新插入位置
			imageBase64Cache.delete(url);
			imageBase64Cache.set(url, cached);
			return Promise.resolve(cached);
		}
		return convertImageToBase64(source).then((b64) => {
			if (imageBase64Cache.size >= IMAGE_BASE64_CACHE_MAX) {
				// 删除最老条目（Map 按插入顺序迭代）
				imageBase64Cache.delete(imageBase64Cache.keys().next().value!);
			}
			imageBase64Cache.set(url, b64);
			return b64;
		});
	}
	return convertImageToBase64(source);
}

/** 实际的图片转 base64 实现（不经过缓存，由 {@link imageToBase64} 调用） */
function convertImageToBase64(source: string | HTMLImageElement): Promise<string> {
	const task = new Promise<string>((resolve, reject) => {
		// 如果是 HTMLImageElement，直接用 Canvas 绘制转换
		if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
			// 已经是 data URL，直接返回
			if (source.src.startsWith('data:')) {
				resolve(source.src);
				return;
			}
			try {
				const canvas = document.createElement('canvas');
				canvas.width = source.naturalWidth;
				canvas.height = source.naturalHeight;
				const ctx = canvas.getContext('2d')!;
				ctx.drawImage(source, 0, 0);
				const dataUrl = canvas.toDataURL('image/png');
				resolve(dataUrl);
				return;
			} catch {
				// Canvas 被污染（跨域无 CORS），回退到 GM_xmlhttpRequest
			}
		}

		// URL 字符串或 Canvas 回退：尝试通过 crossOrigin="anonymous" 加载图片再用 Canvas 转换
		const url = typeof source === 'string' ? source : source.src;

		// 已经是 data URL，直接返回
		if (url.startsWith('data:')) {
			resolve(url);
			return;
		}

		// Node 环境：直接拉取图片字节转 base64
		if (isNodeEnv()) {
			nodeFetchToBase64(url).then(resolve, reject);
			return;
		}

		// 浏览器环境：尝试设置 crossOrigin 加载图片 + Canvas 转换
		const img = new Image();
		img.crossOrigin = 'anonymous';
		let settled = false;
		const cleanup = () => {
			clearTimeout(timeout);
			img.onload = img.onerror = null;
		};
		const fallback = () => {
			if (settled) return;
			settled = true;
			cleanup();
			gmXmlHttpRequestFallback(url, resolve, reject);
		};
		// A server that never finishes loading must not hold the answering thread forever.
		const timeout = setTimeout(fallback, IMAGE_CONVERT_TIMEOUT_MS / 2);
		img.onload = () => {
			if (settled) return;
			try {
				const canvas = document.createElement('canvas');
				canvas.width = img.naturalWidth;
				canvas.height = img.naturalHeight;
				const ctx = canvas.getContext('2d')!;
				ctx.drawImage(img, 0, 0);
				const dataUrl = canvas.toDataURL('image/png');
				settled = true;
				cleanup();
				resolve(dataUrl);
			} catch {
				// Canvas 失败，回退到 GM_xmlhttpRequest
				fallback();
			}
		};
		img.onerror = () => {
			// 图片加载失败（CORS 阻止），回退到 GM_xmlhttpRequest
			fallback();
		};
		img.src = url;
	});
	return withTimeout(task, IMAGE_CONVERT_TIMEOUT_MS, '图片转换超时');
}

/** GM_xmlhttpRequest 回退方案，忽略跨域限制 */
function gmXmlHttpRequestFallback(url: string, resolve: (value: string) => void, reject: (reason: any) => void) {
	if (typeof GM_xmlhttpRequest === 'undefined') {
		reject(new Error('图片转 base64 失败'));
		return;
	}
	let settled = false;
	const finish = (error?: Error, data?: string) => {
		if (settled) return;
		settled = true;
		clearTimeout(timeout);
		if (error) reject(error);
		else resolve(data!);
	};
	// This also bounds a failed/stalled FileReader, after the HTTP response has arrived.
	const timeout = setTimeout(() => finish(new Error('图片下载或读取超时')), IMAGE_CONVERT_TIMEOUT_MS);
	try {
		// eslint-disable-next-line no-undef
		GM_xmlhttpRequest({
			url,
			method: 'GET',
			timeout: IMAGE_CONVERT_TIMEOUT_MS,
			responseType: 'blob',
			onload: (response) => {
				if (settled) return;
				if (response.status < 200 || response.status >= 300) {
					finish(new Error(`图片下载失败 ${response.status}`));
					return;
				}
				try {
					const reader = new FileReader();
					reader.onload = () => finish(undefined, reader.result as string);
					reader.onerror = () => finish(new Error('图片读取失败'));
					reader.onabort = () => finish(new Error('图片读取已取消'));
					reader.readAsDataURL(response.response as Blob);
				} catch {
					finish(new Error('图片读取失败'));
				}
			},
			onerror: () => finish(new Error('图片下载失败')),
			ontimeout: () => finish(new Error('图片下载超时')),
			onabort: () => finish(new Error('图片下载已取消'))
		});
	} catch {
		finish(new Error('图片下载失败'));
	}
}

/** Keep the actual image type; changing a MIME prefix never converts its encoded bytes. */
async function normalizeImageDataUrl(dataUrl: string): Promise<string> {
	const match = dataUrl.match(/^data:([^;,]*)((?:;[^,]*)?),([\s\S]*)$/i);
	if (!match) throw new Error('图片 data URL 无效');
	let mime = match[1].toLowerCase().replace(/^image\/jpg$/, 'image/jpeg');
	const genericMime = mime === '' || mime === 'application/octet-stream' || mime === 'binary/octet-stream';
	if (!genericMime && !mime.startsWith('image/')) throw new Error('图片 data URL 无效');
	if (/(?:^|;)base64(?:;|$)/i.test(match[2])) {
		const payload = match[3].replace(/\s+/g, '');
		if (
			!payload ||
			!/^[A-Za-z0-9+/]+={0,2}$/.test(payload) ||
			payload.length % 4 === 1 ||
			(payload.endsWith('=') && payload.length % 4 !== 0)
		) {
			throw new Error('图片 base64 无效');
		}
		// Download endpoints sometimes omit Content-Type. Identify binary image headers instead of
		// treating arbitrary bytes as PNG or rejecting a valid GM download solely for its generic MIME.
		if (genericMime) {
			const header = atob(payload.slice(0, 32));
			mime = header.startsWith('\x89PNG\r\n\x1a\n')
				? 'image/png'
				: header.startsWith('\xff\xd8\xff')
				? 'image/jpeg'
				: /^GIF8[79]a/.test(header)
				? 'image/gif'
				: header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP'
				? 'image/webp'
				: header.startsWith('BM')
				? 'image/bmp'
				: '';
			if (!mime) throw new Error('图片格式无法识别');
			dataUrl = `data:${mime};base64,${payload}`;
		}
		if (/^image\/(png|jpeg|gif|webp)$/.test(mime)) return `data:${mime};base64,${payload}`;
	}
	// SVG/BMP and non-base64 inline images need real browser decoding before an AI can consume PNG bytes.
	if (isNodeEnv()) throw new Error('当前环境无法转换此图片格式');
	return new Promise((resolve, reject) => {
		const image = new Image();
		const timeout = setTimeout(() => finish(new Error('图片格式转换超时')), 20_000);
		const finish = (error?: Error, value?: string) => {
			clearTimeout(timeout);
			image.onload = image.onerror = null;
			if (error) reject(error);
			else resolve(value!);
		};
		image.onload = () => {
			try {
				if (!image.naturalWidth || !image.naturalHeight) throw new Error('图片尺寸无效');
				const canvas = document.createElement('canvas');
				canvas.width = image.naturalWidth;
				canvas.height = image.naturalHeight;
				const context = canvas.getContext('2d');
				if (!context) throw new Error('图片画布不可用');
				context.drawImage(image, 0, 0);
				const result = canvas.toDataURL('image/png');
				if (!result.startsWith('data:image/png;base64,')) throw new Error('图片转换失败');
				finish(undefined, result);
			} catch (error) {
				finish(error instanceof Error ? error : new Error('图片转换失败'));
			}
		};
		image.onerror = () => finish(new Error('图片解码失败'));
		image.src = dataUrl;
	});
}

/** 图片最小边长阈值：低于此值的图片会被题库/模型（如豆包 14px）拒绝，需放大后再提交 */
const MIN_IMAGE_DIMENSION = 14;

/**
 * 匹配图片 URL：非贪婪且排除中文/全角字符，避免跨越多个 URL 或中文文本拼成非法 URL
 * 供 createImageSuggestion 及外部（消息气泡文本压缩等）复用
 * 第二个分支适配雨课堂图片题：qn-sc0.yuketang.cn/ue_i/ 无扩展名图片链接
 */
export const IMAGE_URL_REGEX = new RegExp(
	/https?:\/\/[^\s一-鿿＀-￯]+?\.(?:png|jpe?g|gif|bmp|webp|svg)(?:\?[^\s一-鿿＀-￯]*)?/.source +
		'|' +
		/https?:\/\/[^\s]*?\.yuketang\.cn\/ue_i\/[\w/-]+/.source,
	'gi'
);

/** One source of truth for both image completeness checks and upload order. */
function questionImageUrls(title: string, options?: string, titleImages?: string[], optionImages?: string[]) {
	const titleUrls = titleImages?.length ? titleImages : title.match(IMAGE_URL_REGEX) || [];
	const optionUrls = optionImages?.length ? optionImages : options?.match(IMAGE_URL_REGEX) || [];
	return { titleUrls, optionUrls, allUrls: [...new Set([...titleUrls, ...optionUrls])] };
}

function replaceImageUrls(text: string, refs: ReadonlyMap<string, string>): string {
	// Replace longer URLs first so a.png cannot consume the prefix of a.png?x=1; numbering stays unchanged.
	for (const [url, ref] of [...refs].sort(([left], [right]) => right.length - left.length)) {
		text = text.split(url).join(` ${ref} `);
	}
	return text;
}

export async function createImageSuggestion(
	title: string,
	options?: string,
	/** DOM 调用方可直接传入按文档顺序的标题图片 URL，跳过正则提取 */
	titleImages?: string[],
	/** DOM 调用方可直接传入按文档顺序的选项图片 URL，跳过正则提取 */
	optionImages?: string[]
): Promise<ImageSuggestionResult | undefined> {
	// 收集标题和选项中的所有图片 URL，保持顺序
	// 若调用方提供 images 数组则直接使用（DOM 遍历所得，跳过正则）；否则回退到正则提取（字符串输入场景）
	const { optionUrls, allUrls } = questionImageUrls(title, options, titleImages, optionImages);
	if (allUrls.length === 0) return undefined;

	// 并行转换所有图片为 base64
	const base64Map = new Map<string, string>();
	await Promise.all(
		allUrls.map(async (url) => {
			let downloaded: string | undefined;
			try {
				downloaded = await imageToBase64(url);
				// Decode formats concurrently too: several slow SVGs must not multiply the preparation deadline.
				base64Map.set(url, await normalizeImageDataUrl(downloaded));
			} catch {
				// A temporary HTTP-200 login/error response must not poison later retries.
				// Keep a concurrent successful download if it has already replaced this value.
				if (downloaded !== undefined && imageBase64Cache.get(url) === downloaded) imageBase64Cache.delete(url);
			}
		})
	);

	if (base64Map.size === 0) return undefined;

	// 构建 URL → [图片N] 的映射，同时按顺序收集 base64 数组
	// 按 allUrls（题目/选项中的出现顺序）遍历，而非下载完成顺序，保证编号与原文一致
	// 占位符左右各加两个空格，与相邻中文/符号分隔，便于题库解析
	const images: string[] = [];
	const urls: string[] = [];
	const placeholderMap = new Map<string, string>();
	for (const url of allUrls) {
		const base64 = base64Map.get(url);
		if (!base64) continue;
		// Failed conversions remain absent; the expected image count makes AI preflight reject incomplete input.
		let normalized = base64;
		// 过小图片放大到 ≥ MIN_IMAGE_DIMENSION，避免模型（如豆包 14px）拒绝
		const size = getImageSize(normalized);
		if (size && (size.width < MIN_IMAGE_DIMENSION || size.height < MIN_IMAGE_DIMENSION)) {
			try {
				normalized = await upscalePngDataUrl(normalized, MIN_IMAGE_DIMENSION);
			} catch (e: any) {
				console.warn(`[imageOptimize] 图片 ${size.width}x${size.height} 放大失败，已跳过：${url}（${e?.message}）`);
				continue;
			}
		}
		placeholderMap.set(url, `[图片${images.length + 1}]`);
		images.push(normalized);
		urls.push(url);
	}

	if (images.length === 0) return undefined;

	// 标题：URL 替换为 [图片N] 占位符（不含 base64）
	const suggestionTitle = replaceImageUrls(title, placeholderMap);

	// 选项：URL 替换为 [图片N] 占位符（不含 base64），仅当选项含图片时返回
	let suggestionOptions: string | undefined;
	if (options) {
		const hasOptionImages = optionUrls.some((url) => base64Map.has(url));
		if (hasOptionImages) {
			suggestionOptions = replaceImageUrls(options, placeholderMap);
		}
	}

	return {
		images,
		urls,
		suggestion_title: suggestionTitle,
		...(suggestionOptions !== undefined ? { suggestion_options: suggestionOptions } : {})
	};
}

export async function buildAnswererEnv(params: {
	type?: string;
	title: string;
	/** 选项文本，支持字符串或字符串数组（数组会按行拼接为字符串） */
	options?: string | string[];
	/** DOM 调用方传入的标题图片 URL（跳过正则提取） */
	titleImages?: string[];
	/** DOM 调用方传入的选项图片 URL（跳过正则提取） */
	optionsImages?: string[];
	/** Ordered DOM option groups; never reconstructed by splitting the merged options text. */
	optionItems?: AnswererOptionItem[];
	enableImageOptimize?: boolean;
}): Promise<{
	env: Record<string, any>;
	/** 与 env.images 严格同序的图片原始 URL（无图片时为空数组），供 [图片N] 还原直接使用 */
	imageUrls: string[];
}> {
	// options 归一化为字符串：数组按行拼接，保证后续占位符替换与图片匹配均为字符串处理
	const options = Array.isArray(params.options)
		? params.options.map((option) => option ?? '').join('\n')
		: params.options ?? '';
	// Repeated/empty lines may belong to different options; removing them changes choice positions.
	// 原题 title / options 始终保留，不做覆盖与修改
	const env: Record<string, any> = {
		type: params.type || 'unknown',
		title: params.title,
		options
	};
	const isChoiceQuestion = ['single', 'multiple', 'judgement'].includes(params.type || '');
	const optionImages = [
		...(params.optionsImages?.length ? params.optionsImages : options.match(IMAGE_URL_REGEX) || []),
		...(isChoiceQuestion
			? params.optionItems?.flatMap((item) => item.images ?? item.text.match(IMAGE_URL_REGEX) ?? []) || []
			: [])
	];
	const sourceImages = questionImageUrls(params.title, options, params.titleImages, optionImages);
	const expectedImages = sourceImages.allUrls.length;
	if (expectedImages) env.expected_image_count = expectedImages;
	let imageUrls: string[] = [];
	if (params.enableImageOptimize) {
		const suggestion = await createImageSuggestion(
			params.title,
			options,
			sourceImages.titleUrls,
			sourceImages.optionUrls
		);
		if (suggestion) {
			// 新增独立字段，由题库配置（v2）显式引用后才会被提交
			// 注意：env.images 不做内容去重——[图片N] 占位符编号与 images 顺序严格对应，
			// 按 base64 内容去重会破坏对齐（服务端 dedupQuestionData 已有带重映射的去重）。
			env.images = suggestion.images;
			imageUrls = suggestion.urls;
			env.suggestion_title = suggestion.suggestion_title;
			if (suggestion.suggestion_options !== undefined) {
				env.suggestion_options = suggestion.suggestion_options;
			}
		}
	}
	if (isChoiceQuestion) {
		// Reuse the successful upload order, including shared URLs, rather than deriving letters from image numbers.
		const refs = new Map(imageUrls.map((url, index) => [url, `[图片${index + 1}]`]));
		const imageRefs = (urls: string[]) => urls.flatMap((url) => (refs.has(url) ? [refs.get(url)!] : []));
		env.question_image_refs = imageRefs(sourceImages.titleUrls);
		if (params.optionItems !== undefined) {
			env.option_items = params.optionItems.map((item, index) => {
				return {
					label: String.fromCharCode(65 + index),
					text: replaceImageUrls(item.text, refs),
					image_refs: imageRefs(item.images ?? item.text.match(IMAGE_URL_REGEX) ?? [])
				};
			});
		}
	}
	return { env, imageUrls };
}

/** 图片题参数占位符：在题库配置 data 字段中引用即声明了图片题参数（模板字符串转义写法，值为 ${...} 字面量） */
const IMAGE_OPTIMIZE_PLACEHOLDERS = [`\${images}`, `\${suggestion_title}`, `\${suggestion_options}`] as const;

/** 字段解析器源码中的图片题 env 引用（含解构写法 const { images } = env，排除 titleImages/imagesList 等子串误配） */
const IMAGE_ENV_REF_PATTERN = /(^|[^\w$])(images|suggestion_title|suggestion_options)(?![\w$])/;

/**
 * 题库配置是否支持图片题优化（单个配置）。
 *
 * 判定规则（需同时满足）：
 * 1. 请求方法为 POST——图片数据（base64 数组）必须随请求体提交，GET 仅拼接 URL 参数无法承载；
 * 2. 配置中实际引用了图片题参数（仅 POST 而无引用时，图片数据根本不会被上传）：
 *    - data 字符串字段包含 ${images} / ${suggestion_title} / ${suggestion_options} 占位符；
 *    - 或 data 字段解析器（handler）源码中引用了 env.images / env.suggestion_title / env.suggestion_options
 *      （字段解析器接收完整 env，可自由读取图片数据）。
 *
 * 说明：POST 请求仅 data 字段值与 data 字段解析器参与占位符解析，
 * url / headers 不做替换（见 core answer.wrapper.handler.ts），因此只检测这两处。
 *
 * 注意：本函数仅用于**提示**用户更新题库配置，不做任何限制。
 * 因为上传内容由题库配置的占位符决定，而原题 title / options 不再被覆盖，
 * 旧配置（只读 ${title} / ${options}）不会上传新增字段，因此即便返回 false 也是安全的。
 */
export function isAnswererWrapperSupportImageOptimize(wrapper: AnswererWrapper): boolean {
	if (!wrapper || String(wrapper.method || 'get').toLowerCase() !== 'post') {
		return false;
	}
	for (const value of Object.values(wrapper.data || {})) {
		if (typeof value === 'string') {
			if (IMAGE_OPTIMIZE_PLACEHOLDERS.some((placeholder) => value.includes(placeholder))) {
				return true;
			}
		} else if (value && typeof value === 'object' && typeof (value as any).handler === 'string') {
			if (IMAGE_ENV_REF_PATTERN.test((value as any).handler)) {
				return true;
			}
		}
	}
	return false;
}

/**
 * 题库配置列表中是否存在支持图片题优化的配置（任一满足即视为支持）。
 * 判定细节见 isAnswererWrapperSupportImageOptimize。
 */
export function isAnswererWrappersSupportImageOptimize(wrappers: AnswererWrapper[]): boolean {
	return wrappers.some(isAnswererWrapperSupportImageOptimize);
}

/**
 * 生成题库配置签名（FNV-1a 32bit 哈希），用于图片题优化警告的"已关闭记录"比对。
 *
 * 覆盖配置的全部字段（name/url/method/type/data/headers/handler 等）：
 * 仅按 name 拼接的旧算法无法感知配置内容变化（用户更新配置后签名不变、警告不再触发），
 * 全字段哈希使得任何实质配置变化都产生新签名，从而重新触发一次警告。
 *
 * 使用哈希而非 JSON 原文：签名仅用于相等比较，
 * 哈希紧凑且避免在记录中保存完整题库内容（接口地址、解析器代码等）。
 */
export function createAnswererWrappersSignature(wrappers: AnswererWrapper[]): string {
	const content = JSON.stringify(wrappers);
	let hash = 0x811c9dc5;
	for (let i = 0; i < content.length; i++) {
		hash ^= content.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193);
	}
	return (hash >>> 0).toString(16);
}
