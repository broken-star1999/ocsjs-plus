/* global GM_xmlhttpRequest */
import valid from 'semver/functions/valid';
import gt from 'semver/functions/gt';
import repository from '../config/plus-repository.json';

export const PLUS_REPOSITORY = repository.repository;
export const PLUS_REPO_URL = 'https://github.com/' + PLUS_REPOSITORY;
export const PLUS_RELEASES_URL = PLUS_REPO_URL + '/releases';
export const PLUS_VERSION_URL = PLUS_RELEASES_URL + '/latest/download/ocs.meta.js';
export const PLUS_RELEASE_API = 'https://api.github.com/repos/' + PLUS_REPOSITORY + '/releases/latest';

export interface PlusRelease {
	version: string;
	tag: string;
	pageUrl: string;
	downloadUrl: string;
	ready: boolean;
}

function stableVersion(value: string) {
	const version = valid(value);
	if (!version || version.includes('-')) throw new Error('发布文件中的正式版本号无效。');
	return version;
}

function readPlusVersion(source: string, expectedNamespace: string): string {
	const header =
		/^\s*\/\/[ \t]+==UserScript==[ \t]*\r?\n([\s\S]*?)\r?\n\/\/[ \t]+==\/UserScript==[ \t]*(?:\r?\n|$)/.exec(
			source
		)?.[1];
	if (!header) throw new Error('OCS Plus 版本文件格式错误。');

	const namespaces = [...header.matchAll(/^\/\/[ \t]+@namespace[ \t]+([^\r\n]+)$/gm)];
	if (namespaces.length !== 1 || namespaces[0][1].trim() !== expectedNamespace)
		throw new Error('版本文件的更新来源与当前脚本不符。');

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
			onerror: () => reject(new Error('无法连接更新服务，请检查网络或稍后重试。')),
			ontimeout: () => reject(new Error('读取发布文件超时，请重试。')),
			onabort: () => reject(new Error('发布文件请求已取消。'))
		});
	});
}

export async function getStableUserscriptVersion(url: string, namespace: string): Promise<string | undefined> {
	const metadata = await requestRelease(url, 'GET');
	if (metadata.status === 404) return;
	if (metadata.status !== 200) throw new Error('读取版本文件失败：HTTP ' + metadata.status);
	return readPlusVersion(metadata.responseText, namespace);
}

/** Check only a newer installer, on the route the user selected. Do not fetch the script body. */
export async function checkUserscriptInstaller(url: string, version: string): Promise<void> {
	const { status, responseHeaders } = await requestRelease(url, 'HEAD');
	if (status === 404 || /^content-length:[ \t]*0[ \t]*\r?$/im.test(responseHeaders))
		throw new Error('安装文件尚未就绪，请稍后重试。');
	if (status !== 200) throw new Error('检查安装文件失败：HTTP ' + status);
	if (/^content-type:[ \t]*(?:text\/html|application\/(?:xhtml\+xml|json))\b/im.test(responseHeaders))
		throw new Error('安装地址返回了网页或错误信息，请切换更新线路或稍后重试。');
	const advertised = /^x-ocs-version:[ \t]*(\S+)[ \t]*\r?$/im.exec(responseHeaders)?.[1];
	if (advertised && advertised !== version) throw new Error('版本信息与安装文件尚未同步，请稍后重试或切换更新线路。');
}

export async function getLatestPlusRelease(): Promise<PlusRelease | undefined> {
	const version = await getStableUserscriptVersion(PLUS_VERSION_URL, PLUS_REPO_URL);
	if (!version) return;
	const tag = 'v' + version;
	const downloadUrl = PLUS_RELEASES_URL + '/download/' + tag + '/ocs.user.js';
	const installer = await requestRelease(downloadUrl, 'HEAD');
	if (installer.status !== 200 && installer.status !== 404) {
		throw new Error('检查安装文件失败：GitHub HTTP ' + installer.status);
	}
	const emptyInstaller = /^content-length:[ \t]*0[ \t]*\r?$/im.test(installer.responseHeaders);
	return {
		version,
		tag,
		pageUrl: PLUS_RELEASES_URL + '/tag/' + tag,
		downloadUrl,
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
