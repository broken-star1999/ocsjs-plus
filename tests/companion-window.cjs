const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function checkWindow(page, devtools, whileMinimized) {
	const host = page.locator('#ocs-plus-companion');
	const panel = host.locator('aside');
	const headerLogo = panel.locator('header > .logo');
	const button = (name) => host.getByRole('button', { name, exact: true });
	const minimize = button('最小化搭档面板');
	const icon = button('还原 OCS Plus 搭档');
	const tools = button('窗口设置');
	const slider = host.getByLabel('内容缩放', { exact: true });
	const grip = (edge) => panel.locator(`.resize-handle[data-edge="${edge}"]`);
	const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 2, `${actual} ≠ ${expected}`);
	async function drag(target, dx, dy, touch = false) {
		const box = await target.boundingBox();
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		if (touch) {
			await devtools.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
			await devtools.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] });
			await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		} else {
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + dx, y + dy, { steps: 6 });
			await page.mouse.up();
		}
	}
	async function iconOnly() {
		assert.ok(await panel.isHidden());
		assert.ok(await icon.isVisible());
		assert.ok(await icon.locator('.launcher-label').isHidden());
		const rect = await icon.boundingBox();
		near(rect.width, rect.height);
		assert.ok(rect.width >= 40 && rect.width <= 64);
		return rect;
	}
	async function minimizeAtLogo() {
		const logo = await headerLogo.boundingBox();
		await minimize.click();
		const rect = await iconOnly();
		near(rect.x + rect.width / 2, logo.x + logo.width / 2);
		near(rect.y + rect.height / 2, logo.y + logo.height / 2);
		return rect;
	}
	async function checkRestoredAt(target) {
		const rect = await panel.boundingBox();
		const logo = await headerLogo.boundingBox();
		const view = page.viewportSize();
		const x = target.x + target.width / 2 - (logo.x - rect.x + logo.width / 2);
		const y = target.y + target.height / 2 - (logo.y - rect.y + logo.height / 2);
		near(rect.x, Math.max(6, Math.min(x, view.width - 6 - rect.width)));
		near(rect.y, Math.max(6, Math.min(y, view.height - 6 - rect.height)));
		return rect;
	}

	await page.setViewportSize({ width: 1180, height: 830 });
	await tools.click();
	await button('恢复默认').click();
	await tools.click();
	const initialIcon = await minimizeAtLogo();
	await drag(icon, 320 - initialIcon.x, 70 - initialIcon.y);
	const freshTarget = await iconOnly();
	await icon.click();
	await checkRestoredAt(freshTarget);
	await page.setViewportSize({ width: 375, height: 560 });
	const responsive = await panel.boundingBox();
	near(responsive.width, 359);
	near(responsive.height, 544);
	await page.setViewportSize({ width: 1180, height: 830 });
	await tools.click();
	await button('恢复默认').click();
	await tools.click();
	const initial = await panel.boundingBox();
	await drag(grip('se'), -74, -90);
	const small = await panel.boundingBox();
	near(small.width, initial.width - 74);
	near(small.height, initial.height - 90);
	await drag(panel.locator('h1'), 175, 35);
	const moved = await panel.boundingBox();
	near(moved.x, small.x + 175);
	near(moved.y, small.y + 35);
	await drag(grip('nw'), -22, -16);
	const sized = await panel.boundingBox();
	near(sized.x + sized.width, moved.x + moved.width);
	near(sized.y + sized.height, moved.y + moved.height);
	near(sized.width, moved.width + 22);
	await panel.locator('header').focus();
	await page.keyboard.press('ArrowRight');
	near((await panel.boundingBox()).x, sized.x + 10);
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('Shift+ArrowRight');
	near((await panel.boundingBox()).width, sized.width + 10);
	await page.keyboard.press('Shift+ArrowLeft');
	await tools.click();
	await slider.focus();
	await slider.press('End');
	assert.equal(await slider.inputValue(), '160');
	assert.equal(await panel.locator('.content > :first-child').evaluate((e) => getComputedStyle(e).zoom), '1.6');
	await tools.click();
	await button('搜题').click();
	const draft = panel.getByPlaceholder('输入题干，或读取网页划选');
	await draft.fill('最小化前的输入');
	const floating = await minimizeAtLogo();
	await drag(icon, 560 - floating.x, 145 - floating.y);
	const dragged = await iconOnly();
	near(dragged.x, 560);
	near(dragged.y, 145);
	if (process.env.OCS_COMPANION_SCREENSHOTS) {
		await icon.screenshot({
			path: path.join(process.env.OCS_COMPANION_SCREENSHOTS, 'minimized-icon.png'),
			omitBackground: true,
			style:
				'html, body { background: transparent !important; } html > :not(#ocs-plus-companion) { visibility: hidden !important; }'
		});
	}
	await whileMinimized();
	await icon.click();
	assert.equal(await draft.inputValue(), '最小化前的输入');
	const restored = await checkRestoredAt(dragged);
	for (const field of ['width', 'height']) near(restored[field], sized[field]);
	const sameSpot = await minimizeAtLogo();
	await icon.press('Enter');
	const repeated = await checkRestoredAt(sameSpot);
	near(repeated.x, restored.x);
	near(repeated.y, restored.y);

	await drag(panel.locator('h1'), 1174 - restored.x - restored.width, -35);
	const rightAligned = await panel.boundingBox();
	near(rightAligned.x + rightAligned.width, 1174);
	const again = await minimizeAtLogo();
	await drag(icon, 1148 - again.x, 800 - again.y);
	const docked = await iconOnly();
	near(docked.x + docked.width, 1174);
	near(docked.y + docked.height, 824);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await icon.waitFor();
	const afterReload = await iconOnly();
	near(afterReload.x, docked.x);
	near(afterReload.y, docked.y);
	await icon.click();
	const edge = await checkRestoredAt(afterReload);
	near(edge.x + edge.width, 1174);
	near(edge.y + edge.height, 824);
	for (const field of ['width', 'height']) near(edge[field], rightAligned[field]);
	await page.reload({ waitUntil: 'domcontentloaded' });
	await button('打开 OCS Plus 搭档').click();
	const persisted = await panel.boundingBox();
	for (const field of ['x', 'y', 'width', 'height']) near(persisted[field], edge[field]);
	await tools.click();
	assert.equal(await slider.inputValue(), '160');
	await tools.click();

	await page.setViewportSize({ width: 375, height: 560 });
	await page.waitForFunction(() => {
		const rect = document
			.querySelector('#ocs-plus-companion')
			.shadowRoot.querySelector('aside')
			.getBoundingClientRect();
		return rect.right <= innerWidth && rect.bottom <= innerHeight;
	});
	const narrow = await panel.boundingBox();
	await devtools.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
	await drag(grip('se'), -30, -40, true);
	const touched = await panel.boundingBox();
	near(touched.width, narrow.width - 30);
	near(touched.height, narrow.height - 40);
	const mini = await minimizeAtLogo();
	await drag(icon, 180 - mini.x, 230 - mini.y, true);
	const centered = await iconOnly();
	near(centered.x, 180);
	near(centered.y, 230);
	await devtools.send('Input.dispatchTouchEvent', {
		type: 'touchStart',
		touchPoints: [{ x: centered.x + 20, y: centered.y + 20 }]
	});
	await devtools.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await panel.waitFor();
	await checkRestoredAt(centered);
	await devtools.send('Emulation.setTouchEmulationEnabled', { enabled: false });
	await tools.click();
	await button('恢复默认').click();
	assert.equal(await slider.inputValue(), '100');
	assert.equal(await panel.getAttribute('data-positioned'), null);
	await tools.click();
	await page.setViewportSize({ width: 1180, height: 830 });
	await drag(grip('e'), -222, 0);
	const smallNav = await panel.getByRole('navigation').boundingBox();
	assert.ok(smallNav.width > smallNav.height, 'resizing a desktop window also moves the navigation below the page');
	await tools.click();
	await slider.press('End');
	await tools.click();
	for (const name of ['接入', '模型', '策略', '搜题', '记录']) {
		await button(name).click();
		const horizontalGap = await panel.locator('main').evaluate((e) => e.scrollWidth - e.clientWidth);
		assert.ok(horizontalGap <= 1, `${name} overflowed the narrow 160% window by ${horizontalGap}px`);
	}
	await tools.click();
	await button('恢复默认').click();
	console.log(
		'Window drag, resize, zoom, collapse and restore at the icon, edge limits, background answer, persistence and touch all pass.'
	);
};
