/* global GM_getValue, GM_setValue */
import { button, el, input } from './ui';

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Rect = Point & Size;
type Mini = Point & { side?: 'left' | 'right' };
type Layout = { panel?: Point & Partial<Size>; launcher?: Point; zoom?: number; icon?: Mini; minimized?: boolean };
const key = 'companion.windowLayout';
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));

function point(value?: Point) {
	return value && Number.isFinite(value.x) && Number.isFinite(value.y) ? value : undefined;
}

function hasSize(value: Partial<Size>): value is Size {
	return Number.isFinite(value.width) && Number.isFinite(value.height);
}

function centeredOn(anchor: Rect, size: Size): Point {
	return { x: anchor.x + (anchor.width - size.width) / 2, y: anchor.y + (anchor.height - size.height) / 2 };
}

function viewport() {
	const view = window.visualViewport;
	const x = (view?.offsetLeft || 0) + 6;
	const y = (view?.offsetTop || 0) + 6;
	return {
		x,
		y,
		width: Math.max(1, (view?.width ?? document.documentElement.clientWidth) - 12),
		height: Math.max(1, (view?.height ?? window.innerHeight) - 12)
	};
}

function fit(rect: Rect, minWidth: number, minHeight: number): Rect {
	const view = viewport();
	const width = clamp(rect.width, Math.min(minWidth, view.width), view.width);
	const height = clamp(rect.height, Math.min(minHeight, view.height), view.height);
	return {
		width,
		height,
		x: clamp(rect.x, view.x, view.x + view.width - width),
		y: clamp(rect.y, view.y, view.y + view.height - height)
	};
}

function resize(rect: Rect, edge: string, dx: number, dy: number): Rect {
	const view = viewport();
	const minWidth = Math.min(308, view.width);
	const minHeight = Math.min(220, view.height);
	let { x, y, width, height } = rect;
	if (edge.includes('w')) {
		x = clamp(x + dx, view.x, rect.x + width - minWidth);
		width += rect.x - x;
	} else if (edge.includes('e')) width = clamp(width + dx, minWidth, view.x + view.width - x);
	if (edge.includes('n')) {
		y = clamp(y + dy, view.y, rect.y + height - minHeight);
		height += rect.y - y;
	} else if (edge.includes('s')) height = clamp(height + dy, minHeight, view.y + view.height - y);
	return { x, y, width, height };
}

export function attachWindowLayout(panel: HTMLElement, head: HTMLElement, launcher: HTMLButtonElement) {
	const read = (): Layout => GM_getValue(key, {}) || {};
	const layout = read();
	let panelRect = point(layout.panel) ? layout.panel : undefined;
	let launcherPoint = point(layout.launcher);
	let mini = layout.minimized && point(layout.icon) ? layout.icon : undefined;
	let zoom = typeof layout.zoom === 'number' && Number.isFinite(layout.zoom) ? clamp(layout.zoom, 70, 160) : 100;
	const toggle = button(
		'',
		'window-toggle',
		() => {
			tools.hidden = !tools.hidden;
			toggle.setAttribute('aria-expanded', String(!tools.hidden));
		},
		'window'
	);
	toggle.setAttribute('aria-label', '窗口设置');
	toggle.append(el('span', 'window-label', '窗口'));
	toggle.setAttribute('aria-expanded', 'false');
	toggle.title = '窗口设置 · 缩放与布局';
	head.insertBefore(toggle, head.querySelector('.minimize') || head.lastElementChild);
	head.tabIndex = 0;
	head.title = '拖动标题栏移动窗口。聚焦后用方向键移动，按住 Shift 可调整大小。';
	const slider = input(String(zoom), '', 'range');
	slider.min = '70';
	slider.max = '160';
	slider.setAttribute('aria-label', '内容缩放');
	const percent = el('output');
	const resetButton = button('恢复默认', 'quiet compact', reset);
	const tools = el('div', 'window-tools', el('label', '', '内容缩放', slider, percent), resetButton);
	tools.hidden = true;
	head.after(tools);
	function save(change: Layout) {
		GM_setValue(key, { ...read(), ...change });
	}
	function applyZoom() {
		panel.style.setProperty('--companion-content-zoom', String(zoom / 100));
		slider.value = String(zoom);
		percent.textContent = zoom + '%';
		slider.setAttribute('aria-valuetext', percent.textContent);
	}
	slider.addEventListener('input', () => {
		zoom = slider.valueAsNumber;
		applyZoom();
	});
	slider.addEventListener('change', () => save({ zoom }));

	function position(element: HTMLElement, p: Point) {
		element.style.left = p.x + 'px';
		element.style.top = p.y + 'px';
		element.style.bottom = 'auto';
	}
	function reflow() {
		if (panelRect && hasSize(panelRect)) {
			const rect = fit(panelRect, 308, 220);
			position(panel, rect);
			panel.style.width = rect.width + 'px';
			panel.style.height = rect.height + 'px';
			panel.dataset.positioned = 'true';
		} else if (panelRect && !panel.hidden) {
			// Moving only the icon keeps the default window size responsive.
			const { width, height } = panel.getBoundingClientRect();
			position(panel, fit({ ...panelRect, width, height }, 0, 0));
		}
		launcher.classList.toggle('minimized', Boolean(mini));
		launcher.setAttribute('aria-label', mini ? '还原 OCS Plus 搭档' : '打开 OCS Plus 搭档');
		launcher.title = mini ? '点击还原搭档，可拖动贴边' : '打开搭档，可拖动';
		const p = mini || launcherPoint;
		if (p && !launcher.hidden) {
			const { width, height } = launcher.getBoundingClientRect();
			const view = viewport();
			const x = mini?.side === 'left' ? view.x : mini?.side === 'right' ? view.x + view.width - width : p.x;
			position(launcher, fit({ x, y: p.y, width, height }, 0, 0));
		} else if (!p) {
			for (const property of ['left', 'top', 'bottom']) launcher.style.removeProperty(property);
		}
	}
	function dock(x: number, y: number): Mini {
		const view = viewport();
		const threshold = Math.min(100, view.width / 4);
		const side = x < view.x + threshold ? 'left' : x > view.x + view.width - threshold ? 'right' : undefined;
		return side ? { x, y, side } : { x, y };
	}
	function minimize(headerLogo: HTMLElement) {
		const logo = headerLogo.getBoundingClientRect();
		// The hidden launcher has no size. Measure it in its round state before closing the panel.
		launcher.classList.add('minimized');
		launcher.hidden = false;
		mini = centeredOn(logo, launcher.getBoundingClientRect());
		save({ icon: mini, minimized: true });
	}
	function restore(headerLogo: HTMLElement) {
		if (!mini) return false;
		const logo = headerLogo.getBoundingClientRect();
		const target = centeredOn(launcher.getBoundingClientRect(), logo);
		const rect = panel.getBoundingClientRect();
		const { x, y } = fit(
			{ x: rect.x + target.x - logo.x, y: rect.y + target.y - logo.y, width: rect.width, height: rect.height },
			0,
			0
		);
		const change: Layout = { minimized: false };
		if (panelRect || x !== rect.x || y !== rect.y) {
			panelRect = { ...panelRect, x, y };
			change.panel = panelRect;
		}
		mini = undefined;
		save(change);
		return true;
	}
	function reset() {
		panelRect = undefined;
		launcherPoint = undefined;
		mini = undefined;
		zoom = 100;
		delete panel.dataset.positioned;
		for (const property of ['left', 'top', 'bottom', 'width', 'height']) {
			panel.style.removeProperty(property);
			launcher.style.removeProperty(property);
		}
		GM_setValue(key, {});
		applyZoom();
		reflow();
	}
	let suppressLauncherClick = false;
	launcher.addEventListener(
		'click',
		(event) => {
			if (suppressLauncherClick && event.detail) {
				event.preventDefault();
				event.stopImmediatePropagation();
			}
			suppressLauncherClick = false;
		},
		true
	);
	let active = false;
	function enableDrag(handle: HTMLElement, edge: string) {
		handle.addEventListener('pointerdown', (event) => {
			if (active || !event.isPrimary || event.button !== 0) return;
			if (handle === head && (event.target as Element).closest('button')) return;
			const isLauncher = handle === launcher;
			const element = isLauncher ? launcher : panel;
			const initial = element.getBoundingClientRect();
			const { x, y, width, height } = initial;
			const start = { x, y, width, height };
			const pressX = event.clientX;
			const pressY = event.clientY;
			const id = event.pointerId;
			let moved = false;
			if (isLauncher) suppressLauncherClick = false;
			active = true;
			// Direct contact already has implicit capture. Preserve the original tap target.
			if (event.pointerType === 'mouse') handle.setPointerCapture(id);
			const move = (e: PointerEvent) => {
				if (e.pointerId !== id) return;
				const dx = e.clientX - pressX;
				const dy = e.clientY - pressY;
				if (!moved && Math.hypot(dx, dy) < 4) return;
				moved = true;
				if (isLauncher && mini) mini = { x: x + dx, y: y + dy };
				else if (isLauncher) launcherPoint = fit({ ...start, x: x + dx, y: y + dy }, 0, 0);
				else if (edge) panelRect = resize(start, edge, dx, dy);
				else panelRect = fit({ ...start, x: x + dx, y: y + dy }, 308, 220);
				reflow();
			};
			const finish = (e: PointerEvent) => {
				if (e.pointerId !== id) return;
				handle.removeEventListener('pointermove', move);
				handle.removeEventListener('pointerup', finish);
				handle.removeEventListener('pointercancel', finish);
				handle.removeEventListener('lostpointercapture', finish);
				active = false;
				if (!moved) {
					// A touch drag followed by a tap can produce pointerup without a compatibility click.
					if (isLauncher && e.pointerType === 'touch' && e.type === 'pointerup') {
						e.preventDefault();
						launcher.click();
						suppressLauncherClick = true;
					}
					return;
				}
				suppressLauncherClick = isLauncher;
				if (isLauncher && mini) {
					const box = launcher.getBoundingClientRect();
					mini = dock(box.x + box.width / 2, box.y);
					if (!mini.side) mini.x = box.x;
					reflow();
					save({ icon: mini, minimized: true });
				} else save(isLauncher ? { launcher: launcherPoint } : { panel: panelRect });
			};
			handle.addEventListener('pointermove', move);
			handle.addEventListener('pointerup', finish);
			handle.addEventListener('pointercancel', finish);
			handle.addEventListener('lostpointercapture', finish);
		});
	}
	enableDrag(head, '');
	enableDrag(launcher, '');
	for (const edge of ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']) {
		const handle = el('span', 'resize-handle');
		handle.dataset.edge = edge;
		handle.setAttribute('aria-hidden', 'true');
		panel.append(handle);
		enableDrag(handle, edge);
	}
	head.addEventListener('keydown', (event) => {
		if (event.target !== head || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
		event.preventDefault();
		const rect = panel.getBoundingClientRect();
		const dx = event.key === 'ArrowLeft' ? -10 : event.key === 'ArrowRight' ? 10 : 0;
		const dy = event.key === 'ArrowUp' ? -10 : event.key === 'ArrowDown' ? 10 : 0;
		panelRect = event.shiftKey
			? resize(rect, 'se', dx, dy)
			: fit({ x: rect.x + dx, y: rect.y + dy, width: rect.width, height: rect.height }, 308, 220);
		reflow();
		save({ panel: panelRect });
	});
	window.addEventListener('resize', reflow);
	window.visualViewport?.addEventListener('resize', reflow);
	window.visualViewport?.addEventListener('scroll', reflow);
	applyZoom();
	reflow();
	return { reflow, reset, minimize, restore };
}
