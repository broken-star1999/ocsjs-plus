import { $elements, createRenderScript } from 'easy-us';

export const RenderScript = createRenderScript({
	name: '🖼️ 窗口设置'
});

/** easy-us 在展开时定位一次。切换到更高的设置或复核面板后，再把窗口收进视口。 */
export function keepPanelInViewport() {
	if (self !== top) return;
	let attempts = 0;
	const attach = () => {
		const container = $elements.root?.querySelector<HTMLElement>('container-element');
		if (!container) {
			if (++attempts < 10) requestAnimationFrame(attach);
			return;
		}
		let dragging = false;
		let frame = 0;
		const fit = () => {
			if (frame) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				if (dragging || !container.isConnected || !container.classList.contains('normal')) return;
				const { clientWidth, clientHeight } = document.documentElement;
				if (!clientWidth || !clientHeight) return;
				const x = Math.max(0, Math.min(container.offsetLeft, clientWidth - container.offsetWidth));
				const y = Math.max(10, Math.min(container.offsetTop, clientHeight - container.offsetHeight));
				if (x !== container.offsetLeft || y !== container.offsetTop) RenderScript.methods.setPosition(x, y);
			});
		};
		const finishDrag = () => {
			if (!dragging) return;
			dragging = false;
			fit();
		};
		container.querySelector('header-element')?.addEventListener('pointerdown', () => (dragging = true));
		document.addEventListener('pointerup', finishDrag);
		document.addEventListener('pointercancel', finishDrag);
		window.addEventListener('resize', fit);
		if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(container);
		fit();
	};
	requestAnimationFrame(attach);
}
