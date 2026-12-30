const { mkdir, readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { build, transform } = require('esbuild');
const { version } = require('../packages/companion/package.json');
const { repository, acceleratedOrigin } = require('../packages/scripts/src/config/plus-repository.json');

const root = path.resolve(__dirname, '..');
const repositoryUrl = 'https://github.com/' + repository;
const channelUrl = acceleratedOrigin + '/download/ocs-plus-companion';
const githubUrl = 'https://raw.githubusercontent.com/' + repository + '/companion-dist/ocs-plus-companion';

// Cover the official OCS 5.11.0 course pages and frames. The icve.com.cn wildcard includes its subdomains.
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
	'ccqmxx.cn',
	'jxgmxy.com',
	'jnzyjsxy.cn',
	'smjyxy.cn',
	'sslibrary.com',
	'xuexi365.com',
	'xatzy.cn',
	'xuexitong.com',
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
	namespace: repositoryUrl + '/companion',
	version,
	description: '为官方 OCS 题库提供本地浏览器桥接、AI 模型、联合答题和人工处理。',
	author: 'broken-star1999 (OCS Plus), enncy (OCS)',
	license: 'MIT',
	homepage: repositoryUrl,
	updateURL: channelUrl + '.meta.js',
	downloadURL: channelUrl + '.user.js',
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
	connect: [
		'api.deepseek.com',
		'api.openai.com',
		'api.xiaomimimo.com',
		new URL(acceleratedOrigin).hostname,
		'raw.githubusercontent.com',
		'localhost',
		'127.0.0.1',
		'*'
	],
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
	const output = path.resolve(__dirname, process.env.BUILD_PATH || '../dist');
	const result = await build({
		absWorkingDir: root,
		entryPoints: ['packages/companion/src/index.ts'],
		bundle: true,
		format: 'iife',
		platform: 'browser',
		target: 'es2020',
		define: {
			__COMPANION_RELEASE__: JSON.stringify({
				current: version,
				namespace: metadata.namespace,
				meta: metadata.updateURL,
				installer: metadata.downloadURL,
				githubMeta: githubUrl + '.meta.js',
				githubInstaller: githubUrl + '.user.js'
			})
		},
		charset: 'utf8',
		jsx: 'automatic',
		jsxImportSource: 'preact',
		plugins: [
			{
				name: 'minified-css-text',
				setup(builder) {
					builder.onLoad({ filter: /\.css$/ }, async (args) => {
						const source = await readFile(args.path, 'utf8');
						const { code } = await transform(source, { loader: 'css', minify: true });
						return { contents: code, loader: 'text' };
					});
				}
			}
		],
		external: ['node-fetch'],
		banner: { js: header },
		write: false
	});
	await mkdir(output, { recursive: true });
	await writeFile(path.join(output, 'ocs-plus-companion.user.js'), result.outputFiles[0].contents);
	await writeFile(path.join(output, 'ocs-plus-companion.meta.js'), header + '\n');
	console.log(`OCS Plus 搭档安装包和更新元信息已写入 ${path.relative(root, output)}`);
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
