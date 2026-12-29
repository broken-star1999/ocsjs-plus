const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');

// Use real generated configurations across navigations. Never store pairing data in the repo or logs.
module.exports = async ({
	dir,
	officialVersion,
	browser,
	origin,
	mockKey,
	loadOfficial,
	installUserscripts,
	importConfig,
	screenshots
}) => {
	const oldOCS = loadOfficial(path.join(dir, 'ocs-5.10.7.user.js'));
	assert.equal(oldOCS.version, '5.10.7');
	const previous = readFileSync(path.join(dir, 'ocs-plus-companion-0.2.1.user.js'), 'utf8');
	const stable = readFileSync(path.join(dir, 'ocs-plus-companion-0.2.3.user.js'), 'utf8');
	assert.equal(
		createHash('sha256').update(stable).digest('hex'),
		'259f929e6565105bc49d4321cc1ca49a5c23f81772ef309284c3f341b85ce007'
	);
	assert.equal(
		createHash('sha256').update(previous).digest('hex'),
		'5a3e08ff527f4fbc806f314f5fd71a0f65e1c638b30ca89184baa7a5c80563c1'
	);
	const context = await browser.newContext({ serviceWorkers: 'block' });
	context.setDefaultTimeout(8000);
	const url = origin + '/upgrade';
	const errors = [];
	let strict = false;
	await context.route('**/*', (route) =>
		route.request().url() === url
			? route.fulfill({
					contentType: 'text/html',
					headers: strict ? { 'Content-Security-Policy': "connect-src 'self'" } : {},
					body: '<!doctype html><title>OCS</title><main></main>'
			  })
			: route.abort()
	);
	async function load(ocs, addon) {
		const page = await context.newPage();
		page.on('pageerror', (error) => errors.push(error.message));
		const cdp = await context.newCDPSession(page);
		await cdp.send('Page.enable');
		await installUserscripts(cdp, ocs, addon);
		await page.goto(url);
		const host = page.locator('#ocs-plus-companion');
		const button = (name) => host.getByRole('button', { name, exact: true });
		await button('打开 OCS Plus 搭档').click();
		const ask = (title) =>
			page.evaluate(async (title) => {
				const wrappers = OCS.CommonProject.scripts.settings.cfg.answererWrappers;
				const [info] = await OCS.defaultAnswerWrapperHandler(wrappers, {
					type: 'single',
					title,
					options: '青色\n蓝色\n紫色'
				});
				return info.results.map((item) => item.answer);
			}, title);
		const configuration = async () => {
			await button('查看配置').click();
			const value = await host.getByLabel('本机题库配置').inputValue();
			await button('关闭搭档面板').click();
			return value;
		};
		return { page, host, button, ask, configuration };
	}

	try {
		const old = await load(oldOCS, previous);
		await old.button('模型').click();
		await old.host.getByRole('button', { name: /添加\s*自定义\s*提供商/ }).click();
		await old.host.getByLabel('提供商名称').fill('演示模型服务');
		await old.host.getByLabel('API 地址').fill('https://models.fixture.invalid/v1');
		await old.host.getByLabel('API Key', { exact: true }).fill(mockKey);
		await old.button('保存并读取模型').click();
		await old.host
			.locator('.catalog .model-row')
			.filter({ hasText: 'swift-v1' })
			.getByRole('button', { name: '添加', exact: true })
			.click();
		await old.button('接入').click();
		const originalConfig = await old.configuration();
		await importConfig(old.page, originalConfig, oldOCS.version);
		assert.deepEqual(await old.ask('升级前'), ['B']);
		await old.page.close();

		const older = await load(oldOCS);
		assert.deepEqual(await older.ask('旧版 OCS 和旧配置'), ['B']);
		await older.host.getByText('旧配置', { exact: true }).waitFor();
		await older.page.close();

		const current = await load();
		const { page, host, ask } = current;
		const tip = host.getByRole('heading', { name: '更新搭档题库配置' });
		await tip.waitFor();
		assert.deepEqual(await ask('新版 OCS 和旧配置'), []);
		if (screenshots) await host.locator('aside').screenshot({ path: path.join(screenshots, 'upgrade.png') });
		const nextConfig = await current.configuration();
		assert.ok(nextConfig !== originalConfig && !nextConfig.includes(mockKey));
		const pairing = (config) => config.match(/[a-f0-9]{64}/)?.[0];
		assert.ok(pairing(originalConfig) && pairing(originalConfig) === pairing(nextConfig));
		await importConfig(page, nextConfig);
		await page.reload();
		await current.button('打开 OCS Plus 搭档').click();
		await tip.waitFor();
		assert.deepEqual(await ask('更新配置后'), ['B']);
		await host.getByText('本页收题', { exact: true }).waitFor();
		await host.getByText('最近已回传', { exact: true }).waitFor();
		await host.locator('details.setup-collapsed').waitFor();
		await tip.waitFor({ state: 'detached' });
		await page.reload();
		await current.button('打开 OCS Plus 搭档').click();
		await host.getByText('曾收题', { exact: true }).waitFor();
		assert.equal(await host.locator('details.setup-collapsed').count(), 0);
		assert.deepEqual(await ask('再次刷新后'), ['B']);
		await host.getByText('本页收题', { exact: true }).waitFor();
		await current.button('记录').click();
		await host.locator('.history-row').filter({ hasText: '升级前' }).waitFor();
		assert.deepEqual(errors, []);
		console.log(
			'Upgraded Companion 0.2.1 and OCS 5.10.7 to OCS ' +
				officialVersion +
				'. Re-import kept the pairing, model and history.'
		);
		await page.close();

		// Reproduce the reported empty history with the actual configuration saved by 0.2.3.
		const released = await load(undefined, stable);
		const oldEntry = await released.configuration();
		assert.ok(pairing(oldEntry) === pairing(nextConfig));
		await importConfig(released.page, oldEntry);
		assert.deepEqual(await released.ask('旧配置普通页'), ['B']);
		await released.page.close();
		strict = true;
		const upgraded = await load();
		const failure = await upgraded.page.evaluate(async () => {
			let count = 0;
			document.addEventListener('ocs-plus-companion:1:request', () => count++);
			const banks = OCS.CommonProject.scripts.settings.cfg.answererWrappers;
			const [info] = await OCS.defaultAnswerWrapperHandler(banks, {
				title: '旧配置受限页',
				type: 'single',
				options: '甲\n乙'
			});
			return { count, error: info.error };
		});
		assert.equal(failure.count, 0);
		assert.match(failure.error, /Failed to fetch/);
		const hint = upgraded.host.getByText(/原版报 Failed to fetch/);
		await hint.click();
		await upgraded.host.getByText(/无需重置配对或更换模型/).waitFor();
		const replacement = await upgraded.configuration();
		assert.ok(replacement !== oldEntry && pairing(replacement) === pairing(oldEntry));
		await importConfig(upgraded.page, replacement);
		await upgraded.page.reload();
		await upgraded.button('打开 OCS Plus 搭档').click();
		assert.deepEqual(await upgraded.ask('新配置受限页'), ['B']);
		await upgraded.host.getByText('本页收题', { exact: true }).waitFor();
		await hint.waitFor({ state: 'detached' });
		await upgraded.button('记录').click();
		const rows = upgraded.host.locator('.history-row');
		await rows.filter({ hasText: '旧配置普通页' }).waitFor();
		await rows.filter({ hasText: '新配置受限页' }).waitFor();
		assert.equal(await rows.filter({ hasText: '旧配置受限页' }).count(), 0);
		assert.deepEqual(errors, []);
		console.log('Reproduced Failed to fetch with 0.2.3 data URLs. Re-import restored delivery with the same CSP.');
	} finally {
		await context.close();
	}
};
