/* global GM_getValue, GM_setValue, GM_addValueChangeListener, GM_removeValueChangeListener */
import gt from 'semver/functions/gt';
import prerelease from 'semver/functions/prerelease';
import valid from 'semver/functions/valid';
import { getStableUserscriptVersion } from '../../scripts/src/utils/plus-update';
import { button, check, el, errorMessage } from './ui';

// Injected from the same metadata that Tampermonkey reads in the installed script header.
declare const __COMPANION_RELEASE__: { current: string; namespace: string; meta: string; installer: string };
export const companionRelease = __COMPANION_RELEASE__;
const autoKey = 'companion.update.auto';
const cacheKey = 'companion.update.check';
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
}

export interface UpdateState {
	current: string;
	latest?: string;
	newer?: string;
	busy: boolean;
	error: string;
	auto: boolean;
	installer: string;
	isPrerelease: boolean;
	statusText: string;
}

export function createUpdateController(onChange: (state: UpdateState) => void) {
	const { current, meta, namespace, installer } = companionRelease;
	const isPrerelease = prerelease(current) !== null;
	let busy = false;
	let error = '';
	let disposed = false;
	const cached = () => GM_getValue<UpdateCheck>(cacheKey, {});

	function getState(): UpdateState {
		const latest = valid(cached().version) ?? undefined;
		const newer = latest && gt(latest, current) ? latest : undefined;
		const statusText = busy
			? '正在检查…'
			: error ||
			  (newer
					? '发现新版本 v' + newer
					: latest === current
					? '已是最新版本'
					: latest
					? '公开版本为 v' + latest
					: '尚未检查');
		return {
			current,
			latest,
			newer,
			busy,
			error,
			auto: GM_getValue(autoKey, true),
			installer,
			isPrerelease,
			statusText
		};
	}

	function publish() {
		if (!disposed) onChange(getState());
	}

	async function checkVersion(manualCheck = false) {
		const now = Date.now();
		const previous = cached();
		const recent = (stamp: number | undefined, span: number) =>
			stamp !== undefined && stamp <= now && now - stamp < span;
		if (
			disposed ||
			busy ||
			(!manualCheck &&
				(!GM_getValue(autoKey, true) || recent(previous.checked, 24 * hour) || recent(previous.attempted, hour)))
		)
			return;
		busy = true;
		error = '';
		GM_setValue(cacheKey, { ...previous, attempted: now });
		publish();
		try {
			const version = await getStableUserscriptVersion(meta, namespace);
			if (!version) throw new Error('暂时找不到搭档版本文件，请稍后再试。');
			if (cached().attempted === now) GM_setValue(cacheKey, { attempted: now, checked: Date.now(), version });
		} catch (failure) {
			error = errorMessage(failure);
		} finally {
			busy = false;
			publish();
		}
	}

	function setAuto(enabled: boolean) {
		if (disposed) return;
		GM_setValue(autoKey, enabled);
		publish();
		if (enabled) checkVersion();
	}

	const cacheListener = GM_addValueChangeListener(cacheKey, (_key, _old, _value, remote) => {
		if (remote) {
			error = '';
			publish();
		}
	});
	const autoListener = GM_addValueChangeListener(autoKey, (_key, _old, _value, remote) => {
		if (remote) publish();
	});
	const onVisible = () => {
		if (document.visibilityState === 'visible') checkVersion();
	};
	document.addEventListener('visibilitychange', onVisible);
	window.addEventListener('pageshow', onVisible);
	publish();
	onVisible();

	return {
		getState,
		checkVersion,
		setAuto,
		dispose() {
			if (disposed) return;
			disposed = true;
			if (typeof GM_removeValueChangeListener === 'function') {
				GM_removeValueChangeListener(cacheListener);
				GM_removeValueChangeListener(autoListener);
			}
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('pageshow', onVisible);
		}
	};
}

export function createUpdateSection(indicate: (newer?: string) => void) {
	const { current } = companionRelease;
	const auto = check('自动检查新版本', true, '进入或返回课程页时检查，成功后 24 小时内复用结果。');
	const manual = button('检查更新', 'secondary compact', () => controller.checkVersion(true));
	const install = el('a', 'update-install', '更新搭档');
	install.target = '_blank';
	install.rel = 'noopener noreferrer';
	const status = el('p', 'muted');
	status.setAttribute('role', 'status');
	const prereleaseNote = el('small', 'muted', '当前使用测试版。自动更新跟随正式版，后续测试版可从发布页安装。');
	const section = el(
		'section',
		'card update-card',
		el('div', 'spread', el('h3', '', '版本更新'), el('span', 'badge', 'v' + current)),
		prereleaseNote,
		status,
		el('div', 'actions', manual, install),
		auto.view
	);
	section.setAttribute('aria-label', '搭档版本更新');
	const controller = createUpdateController((state) => {
		indicate(state.newer);
		prereleaseNote.hidden = !state.isPrerelease;
		manual.disabled = state.busy;
		install.href = state.installer;
		install.hidden = !state.newer;
		install.textContent = state.newer ? '更新到 v' + state.newer : '更新搭档';
		auto.control.checked = state.auto;
		status.textContent = state.statusText;
	});
	auto.control.onchange = () => controller.setAuto(auto.control.checked);
	return section;
}
