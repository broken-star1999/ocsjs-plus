/* global GM_getValue, GM_setValue, GM_addValueChangeListener, GM_removeValueChangeListener */
import gt from 'semver/functions/gt';
import prerelease from 'semver/functions/prerelease';
import valid from 'semver/functions/valid';
import { checkUserscriptInstaller, getStableUserscriptVersion } from '../../scripts/src/utils/plus-update';
import { errorMessage } from './ui';

// The default URLs come from the installed script header. The panel can also use GitHub directly.
declare const __COMPANION_RELEASE__: {
	current: string;
	namespace: string;
	meta: string;
	installer: string;
	githubMeta: string;
	githubInstaller: string;
};
export const companionRelease = __COMPANION_RELEASE__;
const autoKey = 'companion.update.auto';
const sourceKey = 'companion.update.source';
// Existing checks were made against companion-dist. Never reuse them for the accelerated route.
const cacheKeys = { cdn: 'companion.update.check.cdn', github: 'companion.update.check' };
type UpdateSource = keyof typeof cacheKeys;
export const dismissedUpdateKey = 'companion.update.dismissed';
const hour = 3_600_000;

export function readDismissedUpdate(): string {
	const value = GM_getValue<unknown>(dismissedUpdateKey, '');
	return typeof value === 'string' ? value : '';
}

export function dismissUpdateVersion(version: string): void {
	GM_setValue(dismissedUpdateKey, version);
}

interface UpdateCheck {
	attempted?: number;
	checked?: number;
	version?: string;
	requestId?: string;
}

export interface UpdateState {
	current: string;
	latest?: string;
	newer?: string;
	busy: boolean;
	error: string;
	auto: boolean;
	source: UpdateSource;
	installer: string;
	isPrerelease: boolean;
	statusText: string;
}

function readSource(): UpdateSource {
	return GM_getValue<unknown>(sourceKey, 'cdn') === 'github' ? 'github' : 'cdn';
}

function cached(source: UpdateSource): UpdateCheck {
	return GM_getValue<UpdateCheck>(cacheKeys[source], {}) || {};
}

function remaining(previous: UpdateCheck, now: number) {
	const wait = (stamp: number | undefined, span: number) =>
		typeof stamp === 'number' && stamp <= now ? Math.max(0, stamp + span - now) : 0;
	const version = valid(previous.version);
	return version && !prerelease(version) && previous.checked
		? wait(previous.checked, 24 * hour)
		: wait(previous.attempted, hour);
}

export function createUpdateController(onChange: (state: UpdateState) => void) {
	const { current, meta, namespace, installer, githubMeta, githubInstaller } = companionRelease;
	const isPrerelease = prerelease(current) !== null;
	const pending = new Set<UpdateSource>();
	let error = '';
	let disposed = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	function getState(): UpdateState {
		const source = readSource();
		const busy = pending.has(source);
		const previous = cached(source);
		const version = valid(previous.version);
		const latest = version && !prerelease(version) ? version : undefined;
		const newer = !busy && !error && latest && gt(latest, current) ? latest : undefined;
		const statusText = busy
			? '正在检查…'
			: error ||
			  (newer
					? '发现新版本 v' + newer
					: latest === current
					? '已是最新版本'
					: latest
					? '公开版本为 v' + latest
					: previous.attempted
					? '上次检查尚未取得结果，可点「检查更新」重试。'
					: '尚未检查');
		return {
			current,
			latest,
			newer,
			busy,
			error,
			auto: GM_getValue(autoKey, true),
			source,
			installer: source === 'github' ? githubInstaller : installer,
			isPrerelease,
			statusText
		};
	}

	function publish() {
		if (!disposed) onChange(getState());
	}

	function schedule() {
		clearTimeout(timer);
		if (disposed || !GM_getValue(autoKey, true) || document.visibilityState !== 'visible') return;
		const source = readSource();
		if (pending.has(source)) return;
		const delay = remaining(cached(source), Date.now());
		if (delay) timer = setTimeout(schedule, delay);
		else checkVersion();
	}

	async function checkVersion(manualCheck = false) {
		const source = readSource();
		const now = Date.now();
		if (
			disposed ||
			pending.has(source) ||
			(!manualCheck &&
				(!GM_getValue(autoKey, true) || document.visibilityState !== 'visible' || remaining(cached(source), now)))
		)
			return;
		clearTimeout(timer);
		pending.add(source);
		error = '';
		// Reserve this route across tabs. A later manual retry must win even in the same millisecond.
		const key = cacheKeys[source];
		const requestId = now + '-' + Math.random().toString(36).slice(2);
		GM_setValue(key, { attempted: now, requestId });
		publish();
		try {
			const version = await getStableUserscriptVersion(source === 'github' ? githubMeta : meta, namespace);
			if (!version) throw new Error('暂时找不到搭档版本文件，请稍后再试。');
			if (disposed || cached(source).requestId !== requestId) return;
			if (gt(version, current))
				await checkUserscriptInstaller(source === 'github' ? githubInstaller : installer, version);
			if (!disposed && cached(source).requestId === requestId)
				GM_setValue(key, { attempted: now, checked: Date.now(), version });
		} catch (failure) {
			if (!disposed && source === readSource() && cached(source).requestId === requestId) error = errorMessage(failure);
		} finally {
			pending.delete(source);
			if (source === readSource()) {
				publish();
				schedule();
			}
		}
	}

	function sync() {
		if (disposed) return;
		error = '';
		publish();
		schedule();
	}

	function setAuto(enabled: boolean) {
		if (disposed) return;
		GM_setValue(autoKey, enabled);
		sync();
	}

	function setSource(source: UpdateSource) {
		if (disposed || source === readSource()) return;
		GM_setValue(sourceKey, source === 'github' ? 'github' : 'cdn');
		sync();
	}

	const listeners = [sourceKey, autoKey, ...Object.values(cacheKeys)].map((key) =>
		GM_addValueChangeListener(key, (_key, _old, _value, remote) => {
			if (remote && (key === sourceKey || key === autoKey || key === cacheKeys[readSource()])) sync();
		})
	);
	document.addEventListener('visibilitychange', schedule);
	window.addEventListener('pageshow', schedule);
	publish();
	schedule();

	return {
		getState,
		checkVersion,
		setAuto,
		setSource,
		dispose() {
			if (disposed) return;
			disposed = true;
			clearTimeout(timer);
			if (typeof GM_removeValueChangeListener === 'function') {
				for (const listener of listeners) GM_removeValueChangeListener(listener);
			}
			document.removeEventListener('visibilitychange', schedule);
			window.removeEventListener('pageshow', schedule);
		}
	};
}
