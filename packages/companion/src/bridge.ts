/* global GM_getValue */
import type { AIQuestion } from '../../core/src/core/answer-wrapper/ai';

// A reserved local address and a Fetch-blocked port make a failed interception non-routable.
const address = 'https://localhost:0/.well-known/ocs-plus-companion/v1/answer';
const channel = 'ocs-plus-companion:1';
const maxWaitMs = 180_000;

export type Question = Omit<AIQuestion, 'signal' | 'onProgress' | 'beforeRequest' | 'model_reports'>;
export interface BridgeRequest {
	id: string;
	deadline: number;
	question: Question;
	/** Omitted by configurations generated before 0.2.2. */
	supportsStream?: boolean;
}
export interface BridgeResult {
	answer?: string;
	error?: string;
}

/** Runs in either script's execution world. Only signed strings cross the shared document. */
function localTransport(secret: string, prefix: string) {
	const context = `${prefix}\n${document.URL}\n${performance.timeOrigin}\n`;
	const encoder = new TextEncoder();
	const hex = (bytes: Uint8Array) => Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
	const bytes = (value: string) => Uint8Array.from(value.match(/../g) || [], (pair) => parseInt(pair, 16));
	const key = crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
		'sign',
		'verify'
	]);
	return {
		async send(direction: string, value: unknown) {
			const payload = JSON.stringify(value);
			const signature = hex(
				new Uint8Array(
					await crypto.subtle.sign('HMAC', await key, encoder.encode(context + direction + '\n' + payload))
				)
			);
			document.dispatchEvent(
				new CustomEvent(prefix + ':' + direction, { detail: JSON.stringify({ payload, signature }) })
			);
		},
		async read(direction: string, detail: unknown) {
			if (typeof detail !== 'string' || detail.length > 20_000_000) return;
			try {
				const envelope = JSON.parse(detail);
				const { payload, signature } = envelope;
				if (typeof payload !== 'string' || typeof signature !== 'string' || !/^[\da-f]{64}$/.test(signature)) return;
				if (
					await crypto.subtle.verify(
						'HMAC',
						await key,
						bytes(signature),
						encoder.encode(context + direction + '\n' + payload)
					)
				) {
					return JSON.parse(payload);
				}
			} catch {
				// Malformed or unsigned DOM events are ignored.
			}
		}
	};
}

/** This function is copied verbatim into the official OCS data handler. Keep it self-contained. */
function makeField(secret: string, url: string, prefix: string, timeout: number, transport: typeof localTransport) {
	return (env: Question) => {
		if (!crypto.subtle) throw new Error('OCS Plus 搭档需要在 HTTPS 页面中运行。');
		const id = crypto.randomUUID();
		// The handler runs in the original script's world. Its own deadline also covers bank lookup and review.
		const native = (
			globalThis as typeof globalThis & {
				OCS?: { AnswerWrapperHandlerConfig?: { timeout_seconds?: number } };
			}
		).OCS?.AnswerWrapperHandlerConfig?.timeout_seconds;
		const seconds = Number(
			native ??
				(typeof GM_getValue === 'function'
					? GM_getValue('common.settings.answerWrapperHandlerTimeout', timeout / 1000)
					: timeout / 1000)
		);
		const expires = Date.now() + (Number.isFinite(seconds) ? Math.min(180, Math.max(10, seconds)) * 1000 : timeout);
		const localUrl = 'data:application/json,%22ocs-plus-' + id + '%22';

		// Userscript managers can bind a separate fetch function. Match the local response instead.
		const response = Response.prototype;
		const registry = Symbol.for(prefix + ':responses');
		type Routes = {
			previous: Response['json'];
			read: Response['json'];
			waiting: Map<string, () => Promise<unknown>>;
			stream?: { descriptor: PropertyDescriptor; get: () => Response['body']; urls: Set<string> };
		};
		const installed = Object.getOwnPropertyDescriptor(response, registry)?.value as Routes | undefined;
		let routes: Routes;
		if (installed && response.json === installed.read) {
			routes = installed;
		} else {
			const previous = response.json;
			const waiting = new Map<string, () => Promise<unknown>>();
			function read(this: Response) {
				const pending = waiting.get(this.url);
				return pending ? pending() : previous.call(this);
			}
			routes = { previous, read, waiting };
			Object.defineProperty(response, registry, { value: routes, configurable: true });
			response.json = read;
		}
		// OCS 5.11 reads response.body instead of calling json(). Supply UTF-8 bytes for
		// our one-use local response only. OCS still counts bytes and parses the JSON.
		// Older saved configurations share the json registry but do not own a body hook.
		if (!routes.stream && typeof ReadableStream === 'function') {
			const descriptor = Object.getOwnPropertyDescriptor(response, 'body');
			const previous = descriptor?.get;
			if (descriptor?.configurable && previous) {
				const urls = new Set<string>();
				function get(this: Response) {
					const pending = urls.has(this.url) && routes.waiting.get(this.url);
					if (!pending) return previous!.call(this);
					const stream = new ReadableStream<Uint8Array>({
						async start(controller) {
							const result = await pending();
							controller.enqueue(new TextEncoder().encode(JSON.stringify(result)));
							controller.close();
						}
					});
					// Multiple reads of body must expose the same stream after the lease ends.
					if (Object.isExtensible(this)) Object.defineProperty(this, 'body', { configurable: true, value: stream });
					return stream;
				}
				Object.defineProperty(response, 'body', { ...descriptor, get });
				routes.stream = { descriptor, get, urls };
			}
		}
		const stream = routes.stream;
		stream?.urls.add(localUrl);
		const release = () => {
			clearTimeout(lease);
			if (!routes.waiting.delete(localUrl)) return;
			if (stream && stream.urls.delete(localUrl) && !stream.urls.size) {
				if (Object.getOwnPropertyDescriptor(response, 'body')?.get === stream.get)
					Object.defineProperty(response, 'body', stream.descriptor);
				delete routes.stream;
			}
			if (routes.waiting.size) return;
			if (response.json === routes.read) response.json = routes.previous;
			if (Object.getOwnPropertyDescriptor(response, registry)?.value === routes)
				Reflect.deleteProperty(response, registry);
		};
		const lease = setTimeout(release, 10_000);
		routes.waiting.set(localUrl, () => {
			release();
			return askCompanion();
		});

		const urlPrototype = URL.prototype;
		const urlRegistry = Symbol.for(prefix + ':urls');
		type URLLease = { url: string; localUrl: string; release: () => void };
		type URLRoutes = { previous: URL['toString']; stringify: URL['toString']; pending: URLLease[] };
		let urlRoutes = Object.getOwnPropertyDescriptor(urlPrototype, urlRegistry)?.value as URLRoutes | undefined;
		if (!urlRoutes || urlPrototype.toString !== urlRoutes.stringify) {
			const previous = urlPrototype.toString;
			const pending: URLLease[] = [];
			function stringify(this: URL) {
				const value = previous.call(this);
				// OCS stringifies the request URL immediately after invoking its field handler.
				for (let i = pending.length - 1; i >= 0; i--) {
					const lease = pending[i];
					if (lease.url === value) {
						lease.release();
						return lease.localUrl;
					}
				}
				return value;
			}
			urlRoutes = { previous, stringify, pending };
			Object.defineProperty(urlPrototype, urlRegistry, { value: urlRoutes, configurable: true });
			urlPrototype.toString = stringify;
		}
		const { pending, previous, stringify } = urlRoutes;
		const urlLease: URLLease = { url, localUrl, release: releaseURL };
		function releaseURL() {
			const index = pending.indexOf(urlLease);
			if (index === -1) return;
			pending.splice(index, 1);
			if (pending.length) return;
			if (urlPrototype.toString === stringify) urlPrototype.toString = previous;
			if (Object.getOwnPropertyDescriptor(urlPrototype, urlRegistry)?.value === urlRoutes)
				Reflect.deleteProperty(urlPrototype, urlRegistry);
		}
		pending.push(urlLease);
		queueMicrotask(() => {
			// A discarded field cannot produce a response. Drop both hooks immediately.
			if (pending.includes(urlLease)) {
				releaseURL();
				release();
			}
		});

		async function askCompanion() {
			const wire = transport(secret, prefix);
			const {
				title,
				options,
				type,
				images,
				suggestion_title,
				suggestion_options,
				blank_count,
				option_count,
				option_items,
				question_image_refs,
				expected_image_count
			} = env;
			const question = {
				title,
				options,
				type,
				images,
				suggestion_title,
				suggestion_options,
				blank_count,
				option_count,
				option_items,
				question_image_refs,
				expected_image_count
			};
			return new Promise((resolve, reject) => {
				const eventName = prefix + ':reply';
				const clean = () => {
					clearTimeout(ackTimer);
					clearTimeout(endTimer);
					document.removeEventListener(eventName, onReply);
				};
				const fail = (error: unknown) => {
					clean();
					reject(error);
				};
				const ackTimer = setTimeout(
					() => fail(new Error('搭档未连接。请确认脚本已启用并重新导入本机生成的配置。')),
					2800
				);
				const endTimer = setTimeout(() => fail(new Error('搭档搜题超时。')), Math.max(0, expires - Date.now()));
				async function onReply(event: Event) {
					const reply = await wire.read('reply', (event as CustomEvent).detail);
					if (!reply || reply.id !== id) return;
					if (reply.ack === true) {
						clearTimeout(ackTimer);
						return;
					}
					if (!reply.result || typeof reply.result !== 'object') return;
					clean();
					resolve({ title, ...reply.result });
				}
				document.addEventListener(eventName, onReply);
				wire.send('request', { id, deadline: expires - 1500, question, supportsStream: Boolean(stream) }).catch(fail);
			});
		}
		// The official request carries this constant only, even if a future version changes its transport.
		return 'local';
	};
}

export function createOCSConfig(secret: string, fallbackSeconds: number): string {
	const timeout =
		Number.isInteger(fallbackSeconds) && fallbackSeconds >= 10 && fallbackSeconds <= 180
			? fallbackSeconds * 1000
			: 120_000;
	const parameters = [
		JSON.stringify(secret),
		JSON.stringify(address),
		JSON.stringify(channel),
		timeout,
		localTransport.toString()
	];
	return JSON.stringify(
		[
			{
				name: 'OCS Plus 搭档',
				url: address,
				type: 'fetch',
				method: 'post',
				responseType: 'json',
				data: {
					bridge: {
						handler: `return (${makeField.toString()})(${parameters.join(', ')})`
					}
				},
				handler: [
					'return result => {',
					"  if (!result || typeof result !== 'object' || Array.isArray(result))",
					"    throw new Error('搭档未收到题目。请更新搭档，在接入页重新复制题库配置，替换原版中的旧配置后再试。');",
					'  if (result.error) throw new Error(result.error);',
					"  return typeof result.answer === 'string' && result.answer ? [[result.title, result.answer]] : [];",
					'}'
				].join('\n')
			}
		],
		null,
		2
	);
}

/** Parse only local JSON. Never evaluate handlers or resolve URLs from pasted banks. */
export function mergeOCSConfig(raw: string, secret: string, fallbackSeconds: number) {
	const [companion] = JSON.parse(createOCSConfig(secret, fallbackSeconds));
	const entries: { name: string; url: string; handler: string }[] = [];
	let replaced = 0;
	if (!raw.trim()) throw new Error('请粘贴原版 OCS 中已有的题库配置。');
	for (const block of raw.split('###')) {
		let banks;
		try {
			banks = JSON.parse(block);
		} catch {
			throw new Error('无法解析已有配置，请粘贴完整的 JSON 数组。多个数组之间用 ### 分隔。');
		}
		if (!Array.isArray(banks)) throw new Error('每段题库配置都应是 JSON 数组。');
		for (const item of banks) {
			if (!item || typeof item.name !== 'string' || typeof item.url !== 'string' || typeof item.handler !== 'string') {
				throw new Error('题库条目不完整，请在原版中检查名称、地址和解析器。');
			}
			if (item.url === address) {
				if (replaced++ === 0) entries.push(companion);
			} else {
				if (item.name === companion.name)
					throw new Error('存在同名但地址不同的题库，无法自动替换。请在原版中核对该条。');
				entries.push(item);
			}
		}
	}
	if (!replaced) entries.push(companion);
	if (entries.length > 10) {
		throw new Error(
			`合并后共 ${entries.length} 个题库。原版 OCS 最多保存 10 个，请先备份并手动精简已有配置。没有删除任何条目。`
		);
	}
	return { json: JSON.stringify(entries, null, 2), names: entries.map((entry) => entry.name), replaced };
}

export function startBridge(getSecret: () => string, answer: (request: BridgeRequest) => Promise<BridgeResult>) {
	if (!globalThis.crypto?.subtle) return;
	const seen = new Map<string, number>();
	document.addEventListener(channel + ':request', async (event) => {
		const secret = getSecret();
		if (!/^[\da-f]{64}$/.test(secret)) return;
		const wire = localTransport(secret, channel);
		const request = (await wire.read('request', (event as CustomEvent).detail)) as BridgeRequest | undefined;
		const now = Date.now();
		if (
			!request ||
			typeof request.id !== 'string' ||
			!/^[\da-f-]{36}$/.test(request.id) ||
			!Number.isSafeInteger(request.deadline) ||
			request.deadline <= now ||
			request.deadline > now + maxWaitMs
		)
			return;
		for (const [id, expires] of seen) if (expires <= now) seen.delete(id);
		if (seen.has(request.id) || seen.size >= 1000) return;
		seen.set(request.id, request.deadline);
		await wire.send('reply', { id: request.id, ack: true });
		let result: BridgeResult;
		try {
			result = await answer(request);
		} catch (error) {
			result = { error: error instanceof Error ? error.message : '搭档搜题失败' };
		}
		await wire.send('reply', { id: request.id, result });
	});
}
