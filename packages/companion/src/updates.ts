/* global GM_getValue, GM_setValue, GM_addValueChangeListener */
import gt from 'semver/functions/gt';
import valid from 'semver/functions/valid';
import { getStableUserscriptVersion } from '../../scripts/src/utils/plus-update';
import { button, check, el, errorMessage } from './ui';

// Injected from the same metadata that Tampermonkey reads in the installed script header.
declare const __COMPANION_RELEASE__: { current: string; namespace: string; meta: string; installer: string };
export const companionRelease = __COMPANION_RELEASE__;
const autoKey = 'companion.update.auto';
const cacheKey = 'companion.update.check';
const hour = 3_600_000;
interface UpdateCheck {
	attempted?: number;
	checked?: number;
	version?: string;
}

export function createUpdateSection(indicate: (newer?: string) => void) {
	const { current, meta, namespace, installer } = companionRelease;
	const auto = check('自动检查新版本', true, '进入或返回课程页时检查，成功后 24 小时内复用结果。');
	const manual = button('检查更新', 'secondary compact', () => checkVersion(true));
	const install = el('a', 'update-install', '更新搭档');
	install.href = installer;
	install.target = '_blank';
	install.rel = 'noopener noreferrer';
	const status = el('p', 'muted');
	status.setAttribute('role', 'status');
	const section = el(
		'section',
		'card update-card',
		el('div', 'spread', el('h3', '', '版本更新'), el('span', 'badge', 'v' + current)),
		current.includes('-') && el('small', 'muted', '当前使用测试版。自动更新跟随正式版，后续测试版可从发布页安装。'),
		status,
		el('div', 'actions', manual, install),
		auto.view
	);
	section.setAttribute('aria-label', '搭档版本更新');
	let busy = false;
	let error = '';
	const cached = () => GM_getValue<UpdateCheck>(cacheKey, {});

	function render() {
		const latest = valid(cached().version);
		const newer = latest && gt(latest, current) ? latest : undefined;
		indicate(newer);
		manual.disabled = busy;
		install.hidden = !newer;
		install.textContent = newer ? '更新到 v' + newer : '更新搭档';
		auto.control.checked = GM_getValue(autoKey, true);
		status.textContent = busy
			? '正在检查…'
			: error ||
			  (newer
					? '发现新版本 v' + newer
					: latest === current
					? '已是最新版本'
					: latest
					? '公开版本为 v' + latest
					: '尚未检查');
	}

	async function checkVersion(manualCheck = false) {
		const now = Date.now();
		const previous = cached();
		const recent = (stamp: number | undefined, span: number) =>
			stamp !== undefined && stamp <= now && now - stamp < span;
		if (
			busy ||
			(!manualCheck &&
				(!GM_getValue(autoKey, true) || recent(previous.checked, 24 * hour) || recent(previous.attempted, hour)))
		)
			return;
		busy = true;
		error = '';
		GM_setValue(cacheKey, { ...previous, attempted: now });
		render();
		try {
			const version = await getStableUserscriptVersion(meta, namespace);
			if (!version) throw new Error('暂时找不到搭档版本文件，请稍后再试。');
			if (cached().attempted === now) GM_setValue(cacheKey, { attempted: now, checked: Date.now(), version });
		} catch (failure) {
			error = errorMessage(failure);
		} finally {
			busy = false;
			render();
		}
	}

	auto.control.onchange = () => {
		GM_setValue(autoKey, auto.control.checked);
		if (auto.control.checked) checkVersion();
	};
	GM_addValueChangeListener(cacheKey, (_key, _old, _value, remote) => {
		if (remote) {
			error = '';
			render();
		}
	});
	GM_addValueChangeListener(autoKey, (_key, _old, _value, remote) => {
		if (remote) render();
	});
	const onVisible = () => {
		if (document.visibilityState === 'visible') checkVersion();
	};
	document.addEventListener('visibilitychange', onVisible);
	window.addEventListener('pageshow', onVisible);
	render();
	onVisible();
	return section;
}
