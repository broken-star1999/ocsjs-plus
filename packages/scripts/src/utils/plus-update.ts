/* global GM_xmlhttpRequest */
import valid from 'semver/functions/valid';
import gt from 'semver/functions/gt';
import repository from '../config/plus-repository.json';

export const PLUS_REPOSITORY = repository.repository;
export const PLUS_REPO_URL = 'https://github.com/' + PLUS_REPOSITORY;
export const PLUS_RELEASES_URL = PLUS_REPO_URL + '/releases';
export const PLUS_VERSION_URL = PLUS_RELEASES_URL + '/latest/download/ocs.meta.js';
const acceleratedChannel = repository.acceleratedOrigin + '/download/ocs';
export type PlusUpdateSource = 'cdn' | 'github';
export const PLUS_RELEASE_API = 'https://api.github.com/repos/' + PLUS_REPOSITORY + '/releases/latest';

export interface PlusRelease {
	version: string;
	tag: string;
	pageUrl: string;
	downloadUrl: string;
	/** Omitted when the currently installed version needs no download. */
	ready?: boolean;
}

function stableVersion(value: string) {
	const version = valid(value);
	if (!version || version.includes('-')) throw new Error('发布文件中的正式版本号无效。');
	return version;
}

function readPlusVersion(source: string): string {
	const header =
		/^\s*\/\/[ \t]+==UserScript==[ \t]*\r?\n([\s\S]*?)\r?\n\/\/[ \t]+==\/UserScript==[ \t]*(?:\r?\n|$)/.exec(
			source
		)?.[1];
	if (!header) throw new Error('OCS Plus 版本文件格式错误。');

	const namespaces = [...header.matchAll(/^\/\/[ \t]+@namespace[ \t]+([^\r\n]+)$/gm)];
	if (namespaces.length !== 1 || namespaces[0][1].trim() !== PLUS_REPO_URL)
		throw new Error('版本文件的更新来源与 OCS Plus 仓库不符。');

	const versions = [...header.matchAll(/^\/\/[ \t]+@version[ \t]+([^\r\n]+)$/gm)];
	if (versions.length !== 1) throw new Error('OCS Plus 版本文件缺少唯一的版本号。');
	return stableVersion(versions[0][1].trim());
}

export function shouldNotifyPlusRelease(release: PlusRelease | undefined, current: string, ignored: string[]): boolean {
	return !!release?.ready && !!valid(current) && !ignored.includes(release.version) && gt(release.version, current);
}

function requestRelease(url: string, method: 'GET' | 'HEAD', headers?: Record<string, string>) {
	return new Promise<{ status: number; responseText: string; responseHeaders: string }>((resolve, reject) => {
		if (typeof GM_xmlhttpRequest === 'undefined') {
			reject(new Error('检查更新需要脚本猫或 Tampermonkey'));
			return;
		}
		GM_xmlhttpRequest({
			url,
			method,
			anonymous: true,
			timeout: 20_000,
			headers,
			onload: resolve,
			onerror: () => reject(new Error('无法连接更新服务，请切换更新线路或稍后重试。')),
			ontimeout: () => reject(new Error('读取发布文件超时，请重试。')),
			onabort: () => reject(new Error('发布文件请求已取消。'))
		});
	});
}

function releaseLinks(source: PlusUpdateSource, version: string) {
	const tag = 'v' + version;
	const downloadUrl =
		source === 'github' ? PLUS_RELEASES_URL + '/download/' + tag + '/ocs.user.js' : acceleratedChannel + '.user.js';
	return { version, tag, pageUrl: PLUS_RELEASES_URL + '/tag/' + tag, downloadUrl };
}

export async function getLatestPlusRelease(
	source: PlusUpdateSource = 'cdn',
	current?: string
): Promise<PlusRelease | undefined> {
	const github = source === 'github';
	const metadata = await requestRelease(github ? PLUS_VERSION_URL : acceleratedChannel + '.meta.js', 'GET');
	if (metadata.status === 404) return;
	if (metadata.status !== 200) throw new Error('读取版本文件失败：HTTP ' + metadata.status);

	const version = readPlusVersion(metadata.responseText);
	const release = releaseLinks(source, version);
	if (current && valid(current) && !gt(version, current)) return release;
	const installer = await requestRelease(release.downloadUrl, 'HEAD');
	if (installer.status !== 200 && installer.status !== 404) {
		throw new Error('检查安装文件失败：HTTP ' + installer.status);
	}
	if (
		installer.status === 200 &&
		/^content-type:[ \t]*(?:text\/html|application\/(?:xhtml\+xml|json))\b/im.test(installer.responseHeaders)
	)
		throw new Error('安装地址返回了网页或错误信息，请切换更新线路或稍后重试。');
	const advertised = /^x-ocs-version:[ \t]*(\S+)[ \t]*\r?$/im.exec(installer.responseHeaders)?.[1];
	if (!github && advertised && advertised !== version)
		throw new Error('版本信息与安装文件尚未同步，请稍后重试或切换更新线路。');
	const emptyInstaller = /^content-length:[ \t]*0[ \t]*\r?$/im.test(installer.responseHeaders);
	return {
		...release,
		ready: installer.status === 200 && !emptyInstaller
	};
}

export async function getLatestPlusChangelog(): Promise<{ version: string; notes: string } | undefined> {
	const response = await requestRelease(PLUS_RELEASE_API, 'GET', { Accept: 'application/vnd.github+json' });
	if (response.status === 404) return;
	if (response.status === 403 || response.status === 429) {
		throw new Error('GitHub 暂时限制更新日志查询，请直接查看发布页。');
	}
	if (response.status !== 200) throw new Error('读取更新日志失败：GitHub HTTP ' + response.status);

	const release = JSON.parse(response.responseText);
	if (!release || typeof release.tag_name !== 'string') throw new Error('GitHub 发布信息格式错误');
	if (release.draft || release.prerelease) return;
	return {
		version: stableVersion(release.tag_name.trim()),
		notes: typeof release.body === 'string' ? release.body : ''
	};
}

// Store the schedule and validated version only. Rebuild links from trusted configuration.
interface CheckStamp {
	current: string;
	request: string;
	at: number;
	success: boolean;
	version?: string;
}

export function createPlusUpdateChecks(storage: {
	get: (key: string) => unknown;
	set: (key: string, value: CheckStamp) => void;
}) {
	const hour = 60 * 60 * 1000;
	const pending = new Map<string, Promise<PlusRelease | undefined>>();
	const key = (source: PlusUpdateSource) => 'background.update.lastCheck.' + source;
	const read = (source: PlusUpdateSource) => storage.get(key(source)) as Partial<CheckStamp> | undefined;

	function remaining(source: PlusUpdateSource, current: string, now = Date.now()) {
		const last = read(source);
		if (last?.current !== current || typeof last.at !== 'number' || !Number.isFinite(last.at) || last.at > now)
			return 0;
		return Math.max(0, last.at + (last.success === true ? 24 : 1) * hour - now);
	}

	async function check(source: PlusUpdateSource, current: string, manual = false) {
		const id = key(source);
		const running = pending.get(id);
		if (running) return manual ? running : undefined;
		if (!manual && remaining(source, current)) return;
		const request = Date.now() + '-' + Math.random().toString(36).slice(2);
		// Reserve the channel before network I/O. A page closed halfway through
		// a request should retry, rather than suppressing updates for a full day.
		storage.set(id, { current, request, at: Date.now(), success: false });
		const run = async () => {
			try {
				const release = await getLatestPlusRelease(source, current);
				if (read(source)?.request !== request) return manual ? release : undefined;
				if (release)
					storage.set(id, {
						current,
						request,
						at: Date.now(),
						success: release.ready !== false,
						version: release.version
					});
				return release;
			} finally {
				pending.delete(id);
			}
		};
		const result = run();
		pending.set(id, result);
		return result;
	}
	// Restoring the active settings panel on reload is not a user-initiated refresh.
	async function forPanel(
		source: PlusUpdateSource,
		current: string,
		allowNetwork = true
	): Promise<PlusRelease | undefined> {
		const running = pending.get(key(source));
		if (running) return running;
		if (remaining(source, current)) {
			const last = read(source);
			const version = last?.version;
			if (
				typeof version === 'string' &&
				/^\d+\.\d+\.\d+$/.test(version) &&
				valid(version) === version &&
				typeof last?.success === 'boolean' &&
				last.current === current
			) {
				const release = releaseLinks(source, version);
				if (valid(current) && !gt(version, current) && last.success) return release;
				return { ...release, ready: last.success };
			}
			throw new Error('上次检查未完成或未成功，可点“检查更新”立即重试。');
		}
		if (!allowNetwork) throw new Error('当前没有可复用的结果。点“检查更新”即可查询。');
		return check(source, current, true);
	}
	return { check, remaining, forPanel };
}
