const assert = require('node:assert/strict');
const { inc } = require('semver');
const { version } = require('../packages/companion/package.json');
const { repository } = require('../packages/scripts/src/config/plus-repository.json');

module.exports = async (page, panel, fromCompanion) => {
	const ns = 'https://github.com/' + repository + '/companion';
	const channel = 'https://ocs.brokenstar.cn.eu.org/download/ocs-plus-companion';
	const github = 'https://raw.githubusercontent.com/' + repository + '/companion-dist/ocs-plus-companion';
	const section = panel.getByRole('region', { name: '搭档版本更新' });
	const route = section.getByRole('combobox', { name: '更新线路' });
	const manual = section.getByRole('button', { name: '检查更新' });
	const auto = section.getByRole('checkbox', { name: /自动检查新版本/ });
	const newer = inc(version, 'patch');
	const stable = version.includes('-') ? '0.1.8' : version;
	const initialStatus = stable === version ? '已是最新版本' : '公开版本为 v' + stable;
	const response = (release, namespace = ns) =>
		fromCompanion(
			`globalThis.updateFixture = ${JSON.stringify({
				status: 200,
				responseText: `// ==UserScript==\n// @namespace ${namespace}\n// @version ${release}\n// ==/UserScript==`
			})}`
		);
	const visibleAgain = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	const expire = () => fromCompanion('GM_setValue("companion.update.check.cdn", {})');
	const calls = () => fromCompanion('updateRequests.length');

	await panel.getByRole('button', { name: '查看搭档版本与更新' }).click();
	assert.equal(await route.inputValue(), 'cdn');
	await section.getByText(initialStatus, { exact: true }).waitFor();
	assert.deepEqual(await fromCompanion('updateRequests'), [
		{ method: 'GET', url: channel + '.meta.js', anonymous: true }
	]);
	await visibleAgain();
	assert.equal(await calls(), 1, 'A fresh automatic result is reused.');
	assert.deepEqual(await fromCompanion('installProbes'), []);

	await response(newer);
	await expire();
	await visibleAgain();
	await section.getByText('发现新版本 v' + newer, { exact: true }).waitFor();
	const install = section.getByRole('link', { name: '更新到 v' + newer });
	assert.equal(await install.getAttribute('href'), channel + '.user.js');
	assert.deepEqual(await fromCompanion('installProbes'), [{ url: channel + '.user.js', anonymous: true }]);
	assert.equal(await panel.locator('.launcher.update-available').count(), 1);
	await panel.getByRole('button', { name: '发现搭档 v' + newer }).click();

	await auto.uncheck();
	await expire();
	await visibleAgain();
	assert.equal(await calls(), 2, 'Automatic checks honor the saved preference.');
	await response(newer, ns.replace('/companion', ''));
	await manual.click();
	await section.getByText(/更新来源与当前脚本不符/).waitFor();
	assert.equal(await section.getByRole('link').count(), 0);
	await response(stable);
	await manual.click();
	await section.getByText(initialStatus, { exact: true }).waitFor();
	await auto.check();
	assert.equal(await calls(), 4, 'A manual retry bypasses the interval, switching auto on reuses the result.');
	await auto.uncheck();
	await route.selectOption('github');
	assert.equal(await fromCompanion('GM_getValue("companion.update.source")'), 'github');
	assert.equal(await calls(), 4, 'The selector respects disabled auto checks');
	await section.getByText('尚未检查', { exact: true }).waitFor();
	await response(newer);
	await manual.click();
	await section.getByText('发现新版本 v' + newer, { exact: true }).waitFor();
	assert.equal(await fromCompanion('updateRequests.at(-1).url'), github + '.meta.js');
	assert.equal(await install.getAttribute('href'), github + '.user.js');
	assert.deepEqual(await fromCompanion('installProbes.at(-1)'), { url: github + '.user.js', anonymous: true });
	await fromCompanion("globalThis.installerFixture = {status:200,responseHeaders:'Content-Type: text/html'}");
	await manual.click();
	await section.getByText(/安装地址返回了网页/).waitFor();
	assert.equal(await install.count(), 0);
	await fromCompanion('delete globalThis.installerFixture');
	await route.selectOption('cdn');
	await section.getByText(initialStatus, { exact: true }).waitFor();
	assert.equal(await install.count(), 0);
	await auto.check();
	assert.equal(await calls(), 6);
	await panel.getByRole('button', { name: '接入', exact: true }).click();
	console.log('Companion automatic/manual version checks, update link, namespace validation, retry and cache pass.');
};
