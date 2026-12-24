const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const root = path.resolve(__dirname, '..');
const output = path.resolve(root, 'scripts', process.env.BUILD_PATH || '../dist');
const bundle = readFileSync(path.join(output, 'ocs-plus-companion.user.js'), 'utf8');
const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=';

async function run() {
	const browser = await chromium.launch({
		executablePath: process.env.OCS_TEST_CHROME || undefined,
		headless: true
	});
	try {
		const page = await browser.newPage({ viewport: { width: 1180, height: 830 } });
		const errors = [];
		page.on('pageerror', (error) => errors.push(String(error)));

		await page.addInitScript(() => {
			const originalAttachShadow = Element.prototype.attachShadow;
			Element.prototype.attachShadow = function () {
				return originalAttachShadow.call(this, { mode: 'open' });
			};
			const store = new Map();
			const listeners = [];
			globalThis.__companionStore = store;
			globalThis.__companionListeners = listeners;
			globalThis.GM_getValue = (key, fallback) => (store.has(key) ? structuredClone(store.get(key)) : fallback);
			globalThis.GM_setValue = (key, value) => {
				const previous = store.get(key);
				store.set(key, structuredClone(value));
				for (const item of listeners) {
					if (item.key === key) item.fn(key, previous, value, false);
				}
			};
			globalThis.GM_deleteValue = (key) => store.delete(key);
			globalThis.GM_listValues = () => [...store.keys()];
			globalThis.GM_addValueChangeListener = (key, fn) => {
				listeners.push({ key, fn });
				return listeners.length;
			};
			globalThis.GM_removeValueChangeListener = () => {};
			globalThis.GM_registerMenuCommand = () => {};
			globalThis.GM_setClipboard = () => {};
			globalThis.GM_xmlhttpRequest = ({ onload }) => {
				if (globalThis.__mockMeta) return onload({ status: 200, responseText: globalThis.__mockMeta });
				onload({ status: 404, responseText: '' });
			};
		});

		await page.route('**/*', (route) =>
			route.fulfill({
				status: 200,
				contentType: 'text/html',
				body: '<!doctype html><html><body><p>UX fixture</p></body></html>'
			})
		);
		await page.goto('https://fixture.chaoxing.com/', { waitUntil: 'domcontentloaded' });
		// An existing pairing and yesterday's timestamp do not establish a new connection.
		await page.evaluate(() => {
			GM_setValue('companion.pairing', 'a'.repeat(64));
			GM_setValue('companion.last-bridge', Date.now() - 86_400_000);
		});
		await page.evaluate(bundle);
		page.setDefaultTimeout(7500);

		const host = page.locator('#ocs-plus-companion');
		const pane = host.locator('aside');
		await host.getByRole('button', { name: '打开 OCS Plus 搭档' }).click();
		const upgrade = pane.getByRole('heading', { name: '更新搭档题库配置' });
		await upgrade.waitFor();
		await host.getByRole('button', { name: '复制题库配置', exact: true }).click();
		assert.equal(await upgrade.isVisible(), true, 'Copying does not confirm a successful import');
		assert.ok(await page.evaluate(() => GM_getValue('companion.pairing') === 'a'.repeat(64)));

		// 1. Header quick theme switcher cycles system -> light -> dark and syncs with window tools.
		const themeBtn = host.getByRole('button', { name: '切换外观主题', exact: true });
		await themeBtn.click(); // system -> light
		assert.equal(await host.getAttribute('data-theme'), 'light');
		await themeBtn.click(); // light -> dark
		assert.equal(await host.getAttribute('data-theme'), 'dark');
		await host.getByRole('button', { name: '窗口设置', exact: true }).click();
		assert.equal(await host.getByRole('button', { name: '深色', exact: true }).getAttribute('aria-pressed'), 'true');
		await host.getByRole('button', { name: '浅色', exact: true }).click();
		assert.equal(await host.getAttribute('data-theme'), 'light');
		await host.getByRole('button', { name: '窗口设置', exact: true }).click();

		// 2. Strategy execution plan card shows warnings and updates live.
		await host.getByRole('button', { name: '策略', exact: true }).click();
		const plan = pane.getByRole('region', { name: '当前执行计划' });
		await plan.getByText('尚未选择默认模型。').waitFor();
		await host.getByRole('button', { name: '联合答题', exact: true }).click();
		await plan.getByText('联合答题至少需要 2 次作答。').waitFor();
		await host.getByLabel('题库优先，AI 兜底').check();
		await plan.getByText('已开启题库优先，但没有已启用的题库。').waitFor();
		await host.getByLabel('题库优先，AI 兜底').uncheck();

		// 3. SearchView Ctrl+V clipboard image paste + SVG rejection.
		await host.getByRole('button', { name: '搜题', exact: true }).click();
		const textarea = pane.getByPlaceholder('输入题干，或读取网页划选');
		await textarea.evaluate((el, b64) => {
			const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
			const file = new File([bytes], 'clip.png', { type: 'image/png' });
			const dt = new DataTransfer();
			dt.items.add(file);
			el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
		}, pngBase64);
		await pane.locator('.preview img').waitFor();
		assert.match(await textarea.inputValue(), /\[图片1\]/);
		await pane.getByText('已粘贴 1 张剪贴板图片。').waitFor();

		// SVG paste must be rejected cleanly.
		await textarea.evaluate((el) => {
			const file = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' });
			const dt = new DataTransfer();
			dt.items.add(file);
			el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
		});
		await pane.getByText(/暂不支持 SVG 图片/).waitFor();

		// 4. Connected state auto-collapses setup steps & urgent review banner + vote grouping + countdown bar.
		await page.evaluate(() => {
			const now = Date.now();
			globalThis.GM_setValue('companion.connection', { received: now, legacy: false });
			globalThis.GM_setValue('companion.record:ux-review', {
				id: 'ux-review',
				via: 'ocs',
				site: 'fixture.chaoxing.com',
				started: now - 3000,
				deadline: now + 90_000,
				reviewUntil: now + 30_000,
				title: '多模型分歧测试题',
				status: 'review',
				message: '模型一致率未达阈值，等待人工选择。',
				imageCount: 0,
				banks: [],
				candidates: [
					{ name: 'Model A · 第 1 次', answer: '答案甲', handoff: '答案甲' },
					{ name: 'Model A · 第 2 次', answer: '答案甲', handoff: '答案甲' },
					{ name: 'Model B · 第 1 次', answer: '答案乙', handoff: '答案乙' }
				]
			});
			globalThis.GM_setValue('companion.records.changed', {
				change: 'ux-1',
				id: 'ux-review',
				until: now + 30_000
			});
		});

		// Urgent banner should appear while on Search tab.
		await pane.getByText('有 1 道题等待人工核对回传').waitFor();
		await host.getByRole('button', { name: '接入', exact: true }).click();
		await pane.getByText('已连通', { exact: true }).waitFor();
		assert.equal(await upgrade.count(), 0);
		assert.equal(await pane.locator('details.setup-collapsed').count(), 1);
		assert.equal(await pane.locator('details.setup-collapsed').getAttribute('open'), null);
		await pane.getByRole('button', { name: '立即核对', exact: true }).click();

		// Records view shows vote grouping (2 / 3 票 vs 1 / 3 票) and countdown bar.
		const summary = pane.locator('.vote-summary');
		await summary.getByText('2 / 3 票（67%）', { exact: false }).waitFor();
		await summary.getByText('1 / 3 票（33%）', { exact: false }).waitFor();
		assert.equal(await pane.locator('.countdown-track .countdown-fill').count(), 1);
		assert.equal(await summary.getByRole('button', { name: '快速采用' }).count(), 2);

		// Rotate pairing secret confirmation dialog works cleanly.
		await host.getByRole('button', { name: '接入', exact: true }).click();
		await host.getByRole('button', { name: '查看配置', exact: true }).click();
		const before = await host.getByLabel('本机题库配置').inputValue();
		await host.getByRole('button', { name: '重置配对密钥', exact: true }).click();
		const dialog = host.getByRole('dialog', { name: '重置配对密钥' });
		await dialog.getByRole('button', { name: '确认重置', exact: true }).click();
		const after = await host.getByLabel('本机题库配置').inputValue();
		assert.ok(before !== after, 'Rotating should replace the pairing data');
		await pane.getByText('待连接', { exact: true }).waitFor();
		assert.equal(await upgrade.count(), 0);

		// 5. Update popup appears automatically on newer version, ignores persistently, and re-opens on manual check.
		await page.evaluate(() => {
			globalThis.__mockMeta =
				'// ==UserScript==\n// @namespace https://github.com/broken-star1999/ocsjs-plus/companion\n// @version 9.9.9\n// ==/UserScript==';
			globalThis.GM_setValue('companion.update.check', {});
			document.dispatchEvent(new Event('visibilitychange'));
		});
		const updatePopup = host.getByRole('dialog', { name: '发现新版本' });
		await updatePopup.waitFor();
		await updatePopup.getByText('v9.9.9', { exact: true }).waitFor();
		assert.match(
			await updatePopup.getByRole('link', { name: '立即更新' }).getAttribute('href'),
			/companion-dist\/ocs-plus-companion\.user\.js$/
		);
		assert.match(
			await updatePopup.getByRole('link', { name: '更新说明' }).getAttribute('href'),
			/\/releases\/tag\/companion-v9\.9\.9$/
		);
		if (process.env.OCS_UX_SCREENSHOTS) {
			await page.waitForTimeout(260);
			await updatePopup.screenshot({ path: path.join(process.env.OCS_UX_SCREENSHOTS, 'update-popup-light.png') });
			await host.getByRole('button', { name: '切换外观主题', exact: true }).click();
			await page.waitForTimeout(240);
			await updatePopup.screenshot({ path: path.join(process.env.OCS_UX_SCREENSHOTS, 'update-popup-dark.png') });
			await host.getByRole('button', { name: '切换外观主题', exact: true }).click();
		}
		await updatePopup.getByRole('button', { name: '忽略此版本', exact: true }).click();
		assert.equal(await updatePopup.count(), 0);
		assert.equal(await page.evaluate(() => globalThis.GM_getValue('companion.update.dismissed', '')), '9.9.9');
		// Manual check re-shows the popup even if previously ignored.
		await host.getByRole('button', { name: '接入', exact: true }).click();
		await host.getByRole('button', { name: '检查更新', exact: true }).click();
		await updatePopup.waitFor();
		await updatePopup.getByRole('button', { name: '关闭更新提示', exact: true }).click();
		assert.equal(await updatePopup.count(), 0);

		assert.deepEqual(errors, []);
		console.log(
			'Companion UX checks passed: theme toggle, plan summary, Ctrl+V paste, compact connect, urgent review, vote grouping & update popup.'
		);
	} finally {
		await browser.close();
	}
}

run().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
