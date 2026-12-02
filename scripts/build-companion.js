const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const { build } = require(require.resolve('esbuild', { paths: [path.dirname(require.resolve('tsx'))] }));
const repository = 'https://github.com/broken-star1999/ocsjs-plus';

// Match the domains in the official OCS 5.7.1 userscript, including course iframes.
const domains = [
	'zhihuishu.com',
	'polymas.com',
	'chaoxing.com',
	'edu.cn',
	'org.cn',
	'xueyinonline.com',
	'hnsyu.net',
	'qutjxjy.cn',
	'ynny.cn',
	'hnvist.cn',
	'fjlecb.cn',
	'gdhkmooc.com',
	'cugbonline.cn',
	'zjelib.cn',
	'cqrspx.cn',
	'neauce.com',
	'zhihui-yun.com',
	'cqie.cn',
	'ccqmxx.com',
	'jxgmxy.com',
	'jnzyjsxy.cn',
	'smjyxy.cn',
	'sslibrary.com',
	'xuexi365.com',
	'icve.com.cn',
	'courshare.cn',
	'webtrn.cn',
	'windf.cn',
	'icourse163.org',
	'yuketang.cn',
	'xuetangx.com',
	'gdufemooc.cn'
];
const metadata = {
	name: 'OCS Plus 搭档',
	namespace: repository + '/companion',
	version: '0.1.3',
	description: '为官方 OCS 题库提供本地浏览器桥接、AI 模型、联合答题和人工处理。',
	author: 'broken-star1999 (OCS Plus), enncy (OCS)',
	license: 'MIT',
	homepage: repository,
	match: domains.map((domain) => `*://*.${domain}/*`),
	grant: [
		'GM_getValue',
		'GM_setValue',
		'GM_listValues',
		'GM_deleteValue',
		'GM_addValueChangeListener',
		'GM_xmlhttpRequest',
		'GM_registerMenuCommand',
		'GM_setClipboard'
	],
	connect: ['api.deepseek.com', 'api.openai.com', 'api.xiaomimimo.com', 'localhost', '127.0.0.1', '*'],
	'run-at': 'document-start',
	sandbox: 'DOM',
	'inject-into': 'content',
	antifeature: 'payment'
};
const header = [
	'// ==UserScript==',
	...Object.entries(metadata).flatMap(([key, values]) =>
		[].concat(values).map((value) => `// @${key.padEnd(14)} ${value}`)
	),
	'// ==/UserScript=='
].join('\n');

(async () => {
	const output = path.join(root, 'dist', 'ocs-plus-companion.user.js');
	const result = await build({
		absWorkingDir: root,
		entryPoints: ['packages/companion/src/index.ts'],
		bundle: true,
		format: 'iife',
		platform: 'browser',
		target: 'es2020',
		charset: 'utf8',
		loader: { '.css': 'text' },
		external: ['node-fetch'],
		banner: { js: header },
		write: false
	});
	await mkdir(path.dirname(output), { recursive: true });
	await writeFile(output, result.outputFiles[0].contents);
	console.log(`OCS Plus 搭档安装包 ${path.relative(root, output)}`);
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
