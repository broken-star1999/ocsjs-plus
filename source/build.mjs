// Design source for the Cloudflare site and GitHub Pages mirror. No bundler or runtime framework.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (name) => readFileSync(path.join(root, name), 'utf8').replaceAll('\r\n', '\n');
const repo = 'https://github.com/broken-star1999/ocsjs-plus';
const domain = 'https://ocs.brokenstar.cn.eu.org';
const versions = JSON.parse(read('channels.json'));
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
const text = (zh, en) => `<span data-en="${escape(en)}">${zh}</span>`;
const label = (zh, en) => `aria-label="${escape(zh)}" data-en-label="${escape(en)}"`;
const icons = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  out: 'M5 19 19 5M6 5h13v13',
  download: 'M12 3v12M6 10l6 6 6-6M4 16v4h16v-4',
  right: 'm9 5 7 7-7 7',
  left: 'm15 5-7 7 7 7',
  down: 'm5 9 7 7 7-7',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42',
  moon: 'M20.8 14.55A9 9 0 1 1 9.4 3.2a8 8 0 0 0 11.4 11.35z',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M5 5l14 14M5 19 19 5',
  pause: 'M8.2 5.5v13m7.6-13v13',
  play: 'M5 2h3v2h3v2h3v2h3v2h3v4h-3v2h-3v2h-3v2H8v2H5z',
  copy: 'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2zM4 16q-1-1-1-2V5q0-2 2-2h9q2 0 2 1',
  check: 'm4 12 5 5 11-11',
  plus: 'M5 12h14m-7-7v14',
  monitor: 'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2zm4 17h8m-4-3v3',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20',
  link: 'M10 14a5 5 0 0 1 0-7l3.2-3.2a5 5 0 0 1 7 7L18 13m-4-3a5 5 0 0 1 0 7l-3.2 3.2a5 5 0 0 1-7-7L6 11',
  browser: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2zM2 9h20M6 6.5h.2m3 0h.2M12 12v5m-2.5-2.5h5',
  guide: 'M12 6Q7 2 2 5v14q5-3 10 1 5-4 10-1V5q-5-3-10 1v14',
  swap: 'M20 9H4l5-5m-5 11h16l-5 5',
  pin: 'M9 3h6m-5 0-1 6q-4 2-4 6h14q0-4-4-6l-1-6m-2 12v7',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM12 11v5m0-9v.3',
  shield: 'm12 2 8 3v6c0 4.5-2.7 8.4-8 11-5.3-2.6-8-6.5-8-11V5zM8 12l3 3 5-6',
  board: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2zM8 15v-4m4 4V8m4 7v-2',
  bank: 'm12 3 9 4-9 4-9-4z M3 12l9 4 9-4M3 17l9 4 9-4',
  photo:
    'M5 3.5h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2v-13q0-2 2-2zM3 17l6-6 5 5 2-2 5 5M15 8.3a1.35 1.35 0 1 0 0 .01',
  retry: 'M21 11a9 9 0 1 0-2.4 7M21 4v7h-7',
  spark: 'M10 4q1 9 8 9-7 1-8 9-1-8-8-9 7 0 8-9Zm8-3v7m-3.5-3.5h7',
  github:
    'M12 .6a11.7 11.7 0 0 0-3.7 22.8c.58.11.8-.25.8-.56v-2.18c-3.25.7-3.94-1.37-3.94-1.37-.53-1.35-1.3-1.71-1.3-1.71-1.06-.73.09-.71.09-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.78 2.74 1.27 3.4.97.1-.76.4-1.28.74-1.57-2.6-.3-5.33-1.3-5.33-5.79 0-1.28.45-2.33 1.2-3.15-.12-.29-.52-1.48.12-3.1 0 0 .98-.32 3.22 1.2a11.1 11.1 0 0 1 5.86 0c2.23-1.52 3.21-1.2 3.21-1.2.64 1.62.24 2.81.12 3.1.75.82 1.2 1.87 1.2 3.15 0 4.5-2.74 5.49-5.35 5.78.42.37.8 1.08.8 2.18v3.2c0 .31.21.68.81.56A11.7 11.7 0 0 0 12 .6Z',
};
function icon(name, size = 20) {
  if (!icons[name]) throw Error(name);
  return `<svg class="i i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ${['play', 'github'].includes(name) ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"'}><path d="${icons[name]}"/></svg>`;
}
function link(href, content, classes = '') {
  return `<a class="${classes}"${classes === 'github-link' ? ' aria-label="GitHub"' : ''} href="${href}" target="_blank" rel="noopener noreferrer">${content}</a>`;
}
function brand() {
  return `<a href="./" class="brand" aria-label="OCS Plus" data-local><img width="38" height="38" src="./assets/favicon.svg" alt=""><span>OCS <b>Plus</b></span></a>`;
}
const switchEdition = (edition, caption, en, hash = 'setup') =>
  `<a href="./install.html?edition=${edition}#${hash}" data-local class="guide-link">${text(caption, en)}${icon('right', 15)}</a>`;
// Include the small shared theme and stylesheet before paint, independent of extra round trips.
const theme = read('theme.js');
const style = read('style.css');
if (/<\/script/i.test(theme) || /<\/style/i.test(style)) throw Error('Unexpected inline resource terminator');
function head(page, title, english, desc, alternate) {
  const url = domain + (page === 'home' ? '/' : '/' + page + '.html');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0d1027">
<title data-en="${escape(english)}">${title}</title>
<meta name="description" content="${desc}" data-en-content="${alternate}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${domain}/assets/study.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="OCS Plus 自习室与多模型投票演示">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="./assets/favicon.svg">
<script>${theme}</script>
<style>${style}</style>
${page === 'home' ? '<script defer src="./landscape.js"></script>' : ''}
<script defer src="./app.js"></script>
</head>
<body data-page="${page}">
<a class="skip" href="#main">${text('跳到主要内容', 'Skip to content')}</a>`;
}
function header(home = true) {
  const path = home ? '' : './';
  return `<header class="masthead" id="top"><div class="wrap head-inner">
 ${brand()}
 <nav id="nav" ${label('主导航', 'Main navigation')}>
   <a href="${path}#overview" data-local ${home ? 'aria-current="location"' : ''}>${text('首页', 'Home')}</a>
   <a href="${path}#install" data-local>${text('下载安装', 'Download')}</a>
   <a href="${path}#demo" data-local>${text('功能体验', 'Explore')}</a>
   <a href="./install.html" data-local ${home ? '' : 'aria-current="page"'}>${text('安装指南', 'Setup guide')}</a>
   <a href="${path}#faq" data-local>${text('常见问题', 'FAQ')}</a>
 </nav>
 <div class="tools">
   <button class="tool" id="theme-toggle" type="button" ${label('切换主题', 'Change theme')}>${icon('sun', 21)}${icon('moon', 21)}</button>
   <a class="tool language" href="?lang=en" id="language" lang="en" hreflang="en" aria-label="EN English">EN</a>
   <span class="tool-split"></span>
   ${link(repo, icon('github', 20) + '<span>GitHub</span>' + icon('out', 14), 'github-link')}
   <button class="tool menu" type="button" aria-controls="nav" aria-expanded="false" id="menu-toggle" ${label('菜单', 'Navigation')}>${icon('menu', 23)}${icon('close', 23)}</button>
 </div>
 </div></header>`;
}
function footer() {
  return `<footer>
  <div class="wrap foot-content">
   <div>${brand()}<p>${text('基于', 'Built on')} ${link('https://github.com/ocsjs/ocsjs', 'OCS')} · ${link(repo + '/blob/main/LICENSE', 'MIT License')}</p></div>
   <div class="foot-links">
    <a href="./install.html" data-local>${text('安装指南', 'Setup guide')}</a>
    ${link(repo + '/releases', text('版本记录', 'Releases'))}
    ${link(repo + '/issues', text('问题反馈', 'Report an issue'))}
    ${link(repo, text('源代码', 'Source code') + icon('out', 14))}
   </div>
  </div>
  <div class="wrap credits"><p>${text('由', 'Maintained by')} ${link('https://github.com/broken-star1999', 'broken-star1999')} ${text('维护', '')} · ${text('感谢 OCS 的所有贡献者', 'Thanks to the OCS contributors')}</p>
   <div class="foot-right"><button id="system-colors" type="button">${icon('monitor', 16)}${text('跟随系统主题', 'Use system theme')}</button>
   <a href="https://broken-star1999.github.io/ocsjs-plus/" id="other-site">${text('备用站点', 'Mirror site')}${icon('out', 13)}</a></div>
  </div>
 </footer>
 <div class="toast" id="status" role="status" aria-live="polite" hidden></div>
 <dialog class="dialog" id="copy-dialog"><form method="dialog"><button class="dismiss" ${label('关闭', 'Close')}>${icon('close')}</button></form><h2>${text('手动复制安装地址', 'Copy the install URL')}</h2><p>${text('复制下方地址，粘贴到 OCS Desktop 的「添加网络脚本」或脚本管理器的「从 URL 安装」。', 'Copy the URL below into Add Network Script in OCS Desktop or Install from URL in your userscript manager.')}</p><input readonly ${label('安装地址', 'Install URL')}></dialog>
 </body></html>`;
}

// Each stroke of the display lettering lands on a whole unit of a 84×14 grid.
function wordmark() {
  const shapes = [
    ['O', 0, 'M2 0h7v1h1v1h1v8h-1v1H9v1H2v-1H1v-1H0V2h1V1h1zM3 3v6h5V3Z'],
    ['C', 13, 'M2 0h7v1h1v1h1v2H8V3H3v6h5V8h3v2h-1v1H9v1H2v-1H1v-1H0V2h1V1h1Z'],
    ['S', 26, 'M2 0h8v1h1v2H3v2h7v1h1v5h-1v1H1v-1H0V9h8V7H1V6H0V2h1V1h1Z'],
    ['P', 43, 'M0 0h9v1h1v1h1v4h-1v1H9v1H3v4H0ZM3 3v2h5V3Z'],
    ['l', 56, 'M0 0h3v9h1v3H1v-1H0Z'],
    ['u', 62, 'M0 3h3v6h4V3h3v9H7v-1H6v1H2v-1H1v-1H0Z'],
    ['s', 74, 'M1 3h8v2H3v1h5v1h1v4H8v1H0v-2h6V9H1V8H0V4h1Z'],
  ];
  const glyphs = (list) => list.map(([, x, d]) => `<path transform="translate(${x} 0)" d="${d}"/>`).join('');
  const run = (id, x, letters) => `<g class="${id}" transform="translate(${x} 0)">
   <defs><g id="type-${id}" fill-rule="evenodd">${glyphs(letters)}</g></defs>
   <use href="#type-${id}" y="1.5" x=".5" class="word-shadow"/><use href="#type-${id}" y=".75" class="word-edge"/><use href="#type-${id}" class="word-face"/></g>`;
  return `<svg class="wordmark" viewBox="0 0 84 14" shape-rendering="crispEdges" aria-hidden="true">${run('ocs', 0, shapes.slice(0, 3))}${run('plus', 0, shapes.slice(3))}</svg>`;
}
function hero() {
  return `<section id="overview" class="hero" aria-labelledby="title">
 <canvas id="study" aria-hidden="true"></canvas>
 <div class="hero-inner wrap">
 <h1 id="title"><span class="sr-only">OCS Plus</span>${wordmark()}</h1>
 <p class="tagline">${text('多模型协作的网课助手', 'Your AI study companion')}</p>
 <p class="lead">${text('先查题库，再让多个 AI 比对答案。', 'Check question banks and compare AI answers.')}<br>${text('遇到分歧，查看投票结果，自己做决定。', 'Review each vote and make the final call.')}</p>
 <div class="hero-actions">
  <a class="button primary" href="#install">${icon('download', 21)}${text('下载安装', 'Get OCS Plus')}</a>
  <a class="button ghost" href="#demo">${icon('play', 17)}${text('体验投票', 'Try the demo')}</a>
 </div>
 </div>
 <button type="button" id="motion" class="motion" aria-pressed="false" ${label('暂停场景动画', 'Pause scenery')}>${icon('pause', 18)}${icon('play', 16)}</button>
 </section>`;
}

const editions = {
  integrated: {
    name: text('整合版', 'Integrated'),
    id: 'integrated',
    tag: 'v',
    pkg: 'ocs',
    original: repo + '/releases/latest/download/ocs.user.js',
    summary: text(
      '把课程适配、题库和 AI 装进一个脚本。',
      'One script for course pages, question banks and AI.'
    ),
    tagline: text('只想安装一个脚本', 'Start with one script'),
    tip: text(
      '启用整合版时，请停用官方原版和搭档版。',
      'Turn off the official OCS script and Companion when using Integrated.'
    ),
    guide: repo + '/blob/main/docs/usage.md',
  },
  companion: {
    name: text('搭档版', 'Companion'),
    id: 'companion',
    tag: 'companion-v',
    pkg: 'ocs-plus-companion',
    original:
      'https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.user.js',
    summary: text(
      '保留官方 OCS，把搭档添加到自定义题库。',
      'Keep official OCS and add Companion as a custom question bank.'
    ),
    tagline: text('已经安装官方 OCS', 'Already using OCS'),
    tip: text(
      '仍在使用 0.2.3 或更早的配置？请重新导入一次。',
      'Using a configuration from 0.2.3 or earlier? Re-import it once.'
    ),
    guide: repo + '/blob/main/docs/companion.md',
  },
};
function editionIcon(id) {
  const art =
    id === 'integrated'
      ? `<path fill="#b06053" d="M2 5h18v14H2z"/><path fill="#f39750" d="M1 4h18v13H1z"/>
    <path fill="#ffcf76" d="M2 3h16v2H2zM1 5h18v2H1z"/><path fill="#fff1be" d="M3 4h1v1H3zM5 4h1v1H5z"/>
    <path fill="#633553" d="M2 7h16v9H2z"/><path fill="#463154" d="M2 7h16v1H2z"/>
    <path fill="#fff2be" d="M9 9h2v2h2v2h-2v2H9v-2H7v-2h2z"/>
    <path fill="#ffce74" d="M19 0h1v2h2v1h-2v2h-1V3h-2V2h2z"/>`
      : `<path fill="#7059a8" d="M6 7h15v10h-2v3h-2v-2h-2v-1H6z"/>
    <path fill="#b795fb" d="M7 6h13v9H7z"/><path fill="#6b52a4" d="M1 5h1V4h13v1h1v9H8v2H6v2H4v-4H1z"/>
    <path fill="#d4bdff" d="M1 4h1V3h13v1h1v8H6v1H4v-1H1z"/>
    <path fill="#f6eaff" d="M2 3h13v1H2z"/><path fill="#503368" d="M4 6h2v3H4zM11 6h2v3h-2zM7 9h3v1H7z"/>
    <path fill="#ffcb73" d="M19 0h1v2h2v1h-2v2h-1V3h-2V2h2z"/>`;
  return `<svg viewBox="0 0 22 22" shape-rendering="crispEdges" class="edition-icon" aria-hidden="true">${art}</svg>`;
}
function versionLink(e) {
  const version = versions[e.id].version;
  return `<a class="version" href="${repo}/releases/tag/${e.tag}${version}" data-version="${e.id}" target="_blank" rel="noopener noreferrer" ${label('v' + version + ' 版本说明', 'v' + version + ' release notes')}>v${version}</a>`;
}
function buttons(e) {
  const url = `${domain}/download/${e.pkg}.user.js`;
  const solo = e.id === 'integrated';
  return `<div class="download-actions"><a class="button primary" data-install="${e.id}" href="${url}">${icon('download', 18)}${solo ? text('安装整合版', 'Install Integrated') : text('安装搭档版', 'Install Companion')}</a></div>
   <label class="url-label" for="${e.id}-url">${text('安装地址', 'Installation URL')}${text('（用于导入 OCS Desktop）', ' (for OCS Desktop)')}</label>
   <div class="url-box">
    <textarea readonly rows="2" spellcheck="false" id="${e.id}-url" dir="ltr">${url}</textarea>
    <button class="copy" data-copy="${e.id}" type="button" ${label(solo ? '复制整合版安装地址' : '复制搭档版安装地址', solo ? 'Copy Integrated URL' : 'Copy Companion URL')}>${icon('copy', 18)}${icon('check', 19)}${text('复制', 'Copy')}</button>
   </div>`;
}
function card(e) {
  const isCompanion = e.id === 'companion';
  return `<article class="edition-card ${e.id}">
   <div class="ed-top">
     ${editionIcon(e.id)}
     <div class="ed-copy"><p>${e.tagline}</p><div><h3>${e.name}</h3>${versionLink(e)}</div></div>
   </div>
   <p class="ed-desc">${e.summary}</p>
   ${buttons(e)}
   <div class="ed-links">
    ${switchEdition(e.id, '安装指南', 'Setup guide')}
    <a class="backup" data-backup="${e.id}" href="${e.original}">${text('GitHub 备用下载', 'GitHub download')}${icon('out', 13)}</a>
   </div>
   <div class="ed-tip">${icon('info', 16)}${isCompanion ? `<a href="./install.html?edition=companion#upgrade" data-local>${e.tip}${icon('right', 14)}</a>` : e.tip}</div>
 </article>`;
}
function install() {
  return `<section class="section editions" id="install"><div class="wrap tight">
  <div class="heading">
    <h2>${text('选择适合你的版本', 'Choose your edition')}</h2>
    <p>${text('使用篡改猴或脚本猫安装，或复制下方地址，在 OCS Desktop 中选择「添加网络脚本」。', 'Use Tampermonkey or ScriptCat, or paste a URL below into Add Network Script in OCS Desktop.')}</p>
  </div>
  <div class="edition-row" id="editions">${Object.values(editions).map(card).join('')}</div>
  <p class="section-note">${icon('guide', 17)}<a href="./install.html#manager" data-local>${text('还没装脚本管理器？查看完整步骤', 'Need a userscript manager? See the setup guide')}${icon('right', 14)}</a></p>
 </div></section>`;
}

function demo() {
  return `<section class="section lab" id="demo"><div class="wrap lab-layout" id="how">
 <div class="lab-copy">
  <div class="section-tag">${icon('spark', 17)}${text('交互演示', 'Interactive demo')}</div>
  <h2>${text('模型有分歧，', 'Different answers?')}<br>${text('你会怎么选？', 'You decide.')}</h2>
  <p>${text('试着调整最低一致率，看看哪种情况下可以直接采用多数答案，哪种情况下需要你来核对。', 'Change the agreement threshold to see when the majority wins and when a question needs a second look.')}</p>
  <div class="models">DeepSeek <i></i> MiMo <i></i> OpenAI <i></i> ${text('自定义接口', 'Custom API')}</div>
 </div>
 <div class="voter" role="group" ${label('多模型投票演示', 'Voting demo')}>
  <div class="voter-head"><span class="tiny-brand"><img src="./assets/favicon.svg" width="22" height="22" alt="">${text('联合答题', 'Multi-model vote')}</span><button type="button" id="next">${icon('swap', 16)}${text('换一题', 'Next question')}</button></div>
  <h3 id="question" aria-live="polite"></h3>
  <div id="choices" class="choices"></div>
  <div class="votes" id="votes"></div>
  <div class="rule-setting"><label for="threshold">${text('最低一致率', 'Minimum agreement')}</label><input id="threshold" type="range" min="50" max="100" value="80" step="5"><output for="threshold" id="amount">80%</output></div>
  <div id="vote-result" class="vote-result" aria-live="polite"></div>
  <div class="sample-bottom"><span>${text('本地示例，不调用真实模型', 'Local example. No API calls.')}</span><button type="button" id="undo" hidden>${icon('retry', 14)}${text('重新选择', 'Choose again')}</button></div>
  <noscript>${text('请启用 JavaScript 体验投票。', 'Enable JavaScript to try the demo.')}</noscript>
 </div>
 </div></section>`;
}
const features = [
  [
    'bank',
    '先查题库',
    'Question banks first',
    '优先使用已有题库。没找到时，再由你配置的 AI 接手。',
    'Check your own question banks first. Use your model if there is no match.',
  ],
  [
    'board',
    '多模型协作',
    'Parallel answers',
    '同一题可以问多个模型，也可以让同一模型回答几次，再比较结果。',
    'Ask several models or sample one repeatedly, then compare the results.',
  ],
  [
    'photo',
    '带图一起问',
    'Images in context',
    '在支持的页面选取文字和图片，预览后发送给具备视觉能力的模型。',
    'On supported pages, preview selected text and images before sending them to a vision model.',
  ],
  [
    'shield',
    '自己做决定',
    'Human review',
    '核对候选答案，决定采用哪一项。也可以跳过留空，稍后再看。',
    'Review candidates before picking one, or skip a question and revisit it later.',
  ],
];
function capabilities() {
  const shots = [
    ['advanced-mode.jpg', '整合版 · 高级模式', 'Integrated · Advanced mode'],
    ['companion-strategy.png', '搭档版 · 作答策略', 'Companion · Strategy'],
    ['companion-records.png', '搭档版 · 搜题记录', 'Companion · History'],
  ];
  return `<section class="section features" id="features"><div class="wrap tight" id="evidence">
 <div class="heading"><h2>${text('把搜题过程看清楚', 'See the work behind each answer')}</h2></div>
 <div class="feature-grid">${features.map(([i, z, e, p, q]) => `<div><div class="feature-icon">${icon(i, 24)}</div><h3>${text(z, e)}</h3><p>${text(p, q)}</p></div>`).join('')}</div>
 <div class="screens" id="screens"><b>${text('查看实际界面', 'View screenshots')}</b>
 <div class="shot-links">${shots.map(([img, z, e]) => `${link(repo + '/blob/gh-pages/assets/' + img, text(z, e) + icon('out', 14), 'shot-link')}`).join('')}</div></div>
 </div></section>`;
}
const questions = [
  [
    '整合版和搭档版可以同时启用吗？',
    'Should I enable both editions?',
    '两种装法选一种。使用整合版时，停用官方 OCS 和搭档版。使用搭档版时，保留官方 OCS 并停用整合版。这样同一页面只有一个脚本负责填写。',
    'Choose one setup. Run Integrated alone, or use official OCS together with Companion. Only one script should be filling in a page.',
  ],
  [
    '智慧树共享课出现 Failed to fetch 怎么办？',
    'Why does Zhihuishu show “Failed to fetch”?',
    '如果官方 OCS 已有题干，搭档却没有收题记录，请先升级搭档并重新导入一次配置。原版保留了导入时的通信代码。如果记录提示未读到题干，请检查 OCS Desktop 与课程页的连接。',
    'When OCS sees the question but Companion shows no record, update Companion and re-import the configuration. OCS retains the old connector until you replace it. If the title is missing, check the OCS Desktop connection.',
  ],
  [
    '脚本猫为什么显示「付费脚本」？',
    'Why does ScriptCat show a payment label?',
    'OCS Plus 开源，官网下载安装和投票演示免费。两版脚本都声明了可能涉及付费服务，因此脚本猫会显示这个标签。你配置的第三方题库或 AI 服务可能按请求或用量收费，多模型投票会增加调用次数。',
    'OCS Plus is open source. Downloads and this demo are free. ScriptCat displays the label because both scripts declare that external services may charge fees. Your question bank or AI provider may bill for usage. Voting can make several requests per question.',
  ],
  [
    '题目和图片会发到哪里？',
    'Where do my questions and images go?',
    '官网演示只在本机运行。实际使用脚本时，题干、选项和选中的图片由浏览器发给你配置的题库或模型服务。官网的下载服务不接收这些内容。请勿把密钥或本机配对配置发给别人。',
    'The demo runs locally. When using the scripts, your browser sends questions, options and any selected images to your configured providers. The download service does not receive them. Keep API keys and pairing data private.',
  ],
  [
    '一致率越高，答案就越准确吗？',
    'Does agreement measure accuracy?',
    '一致率只说明有多少候选给出了相同答案。即使所有模型都选了同一项，也可能一起出错。请结合课程材料核对。',
    'Agreement counts matching answers. All models can still make the same mistake. Check the course material before deciding.',
  ],
  [
    '怎样确认安装成功？',
    'How can I check my setup?',
    '在支持的空闲课程页刷新。整合版应显示 OCS Plus 面板。搭档版需要先导入题库配置，再用原版「通用 → 在线搜题」试查，确认搭档显示「本页收题」并在记录里核对回传。试查可能发生模型费用。',
    'Refresh a supported course page while idle. Look for the OCS Plus panel. For Companion, import the question bank first and test with General → Online search in OCS. Check the receipt badge and History. Test searches may incur provider charges.',
  ],
  [
    '如何切换更新线路？',
    'How do I change the update source?',
    '整合版打开「其他 → 更新模块」。搭档版点标题栏版本号，进入「接入 → 版本更新」。面板默认使用「官网加速」，也可选「GitHub 直连」。选择会保存，影响面板检查和安装链接。脚本管理器单独检查更新，新版脚本默认使用官网加速。点击下载区的版本号，可以查看对应的更新说明。',
    'In Integrated, open Other → Updates. In Companion, click the version number to open Connect → Updates. Choose the default accelerated route or GitHub. Each panel remembers your choice for checks and install links. Your userscript manager checks independently and defaults to the accelerated route in these releases. Select a version number in the download section to read its release notes.',
  ],
  [
    '加速地址会跟着 GitHub 更新吗？',
    'Do the accelerated links follow GitHub releases?',
    '会。整合版和搭档版各自跟进 GitHub 正式版，发布后不用重新复制安装地址。刚发布时，官网可能需要几分钟才能显示新版本。急需更新时，可用对应版本的「GitHub 备用下载」。',
    'Yes. Each edition follows its own stable GitHub releases. Keep the same installation URL. A new release may take a few minutes to appear. For immediate access, use the GitHub download link for your edition.',
  ],
  [
    '为什么更新后仍然显示旧版本？',
    'Why do I still see an older version?',
    '在脚本管理器里核对已安装的版本，再刷新空闲课程页。搭档在页面可见时自动检查，成功后 24 小时内复用结果，失败后 1 小时重试。点击标题栏版本号可立即手动检查。也可使用本页安装按钮覆盖更新，保留原配置。',
    'Check the installed version in your userscript manager and refresh an idle page. Companion checks while the page is visible, reuses successful checks for 24 hours and retries failures after an hour. Click the version number to check manually. You can also update in place using this site.',
  ],
];
function faq() {
  return `<section id="faq" class="section faq"><div class="wrap tight faq-layout"><div><h2>${text('常见问题', 'FAQ')}</h2><p>${text('还有其他问题？', 'Have another question?')}</p>${link(repo + '/issues', text('前往 GitHub 反馈', 'Open GitHub Issues') + icon('out', 15), 'guide-link')}</div>
  <div class="questions">${questions.map(([q, en, a, e], i) => `<details><summary>${text(q, en)}${icon('plus', 19)}</summary><p>${text(a, e)}</p>${i === 1 ? switchEdition('companion', '查看重新导入步骤', 'See the import steps', 'upgrade') : ''}</details>`).join('')}</div>
 </div></section>`;
}
const homepage =
  head(
    'home',
    'OCS Plus · 网课答题的 AI 搭档',
    'OCS Plus · Your AI study companion',
    '将题库和 AI 模型接入课程页。选择独立使用的整合版，或保留官方 OCS 的搭档版，体验多模型投票与人工核对。',
    'Connect your question banks and AI models to your course. Compare answers and choose between Integrated and Companion.'
  ) +
  header() +
  '<main id="main">' +
  hero() +
  install() +
  demo() +
  capabilities() +
  faq() +
  '</main>' +
  footer();

function step(num, name, en, body, id = '') {
  return `<section class="step" ${id ? 'id="' + id + '"' : ''}><div class="count">${num}</div><div><h2>${text(name, en)}</h2>${body}</div></section>`;
}
const p = (z, e) => '<p>' + text(z, e) + '</p>';
const manager = step(
  1,
  '准备脚本管理器',
  'Get a userscript manager',
  p(
    '在浏览器里安装并启用以下任意一个扩展。已经启用的可以跳过这一步。',
    'Install and enable one of these browser extensions. Skip this step if you already have one.'
  ) +
    `<div class="ext-links">${link('https://www.tampermonkey.net/', 'Tampermonkey ' + icon('out', 14))}${link('https://scriptcat.org/', text('脚本猫', 'ScriptCat') + icon('out', 14))}</div>`,
  'manager'
);
function setup(e) {
  const alt = e.id === 'companion';
  const upgrade = `<div class="upgrade" id="upgrade"><strong>${icon('info', 18)}${text('升级后需要重新导入吗？', 'Do I need to re-import after an update?')}</strong>
 ${p('已导入 0.2.4 或更新版本的配置，无需重复导入。若仍用 0.2.3 或更早的配置，请等当前作业或考试结束后重新导入一次。官方 OCS 会保留旧的通信代码，原模型、配对和记录可继续使用。', 'If you imported a configuration from 0.2.4 or later, you can keep using it. For a configuration from 0.2.3 or earlier, re-import once after finishing any work in progress. Official OCS retains the old connector until you replace it. Your models, pairing and history carry over.')}
 <a class="guide-link" href="#import">${text('直接查看重新导入步骤', 'Jump to re-import instructions')}${icon('down', 16)}</a></div>`;
  const packageStep = step(
    2,
    alt ? '保留官方 OCS，安装搭档版' : '安装整合版',
    alt ? 'Keep OCS and install Companion' : 'Install Integrated',
    (alt
      ? p(
          '确认已安装官方 OCS，停用整合版。在同一个脚本管理器中安装或更新搭档。',
          'Keep official OCS enabled and turn off Integrated. Install or update Companion in the same manager.'
        ) +
        link('https://ocsjs.com/', text('获取官方 OCS', 'Get official OCS') + icon('out', 14), 'guide-link')
      : p(
          '在脚本管理器中确认安装。停用原版 OCS、搭档版和重复的测试脚本，只保留整合版。',
          'Confirm the installation. Disable official OCS, Companion and duplicate test copies. Keep Integrated enabled.'
        )) +
      `<div class="setup-box"><div class="setup-title"><strong>OCS Plus ${e.name}</strong>${versionLink(e)}</div>
  ${buttons(e)}
  <div class="ed-links"><a class="backup" data-backup="${e.id}" href="${e.original}">${text('GitHub 备用下载', 'GitHub download')}${icon('out', 13)}</a></div>
 </div>` +
      p(
        '使用 OCS Desktop 时，复制上方地址，选择「添加网络脚本」，粘贴后点「确定添加」。请勿把安装地址填入题库配置。',
        'In OCS Desktop, choose Add Network Script, paste the URL above and confirm. Keep this URL out of your question bank settings.'
      ) +
      p(
        '如果打开后只看到代码，复制上方地址，在脚本管理器里选择「从 URL 安装」。',
        'If the link displays source code, copy the address and use Install from URL in your userscript manager.'
      ) +
      p(
        '脚本猫可能显示「付费脚本」。下载安装免费，自己配置的题库或模型服务可能收费。',
        'ScriptCat may show a payment label. Installation is free. Your question bank or AI provider may charge for usage.'
      )
  );
  const config = alt
    ? step(
        3,
        '在搭档中添加模型',
        'Add a model in Companion',
        p(
          '刷新空闲的 HTTPS 课程页，打开「搭档 → 模型」。选择提供商，填写接口地址和所需密钥，点击「保存并读取模型」。添加需要的模型后，可以在模型行里测试连接。已配置过的用户可以直接进入下一步。',
          'Refresh an idle HTTPS course page. In Companion → Models, select a provider, enter its endpoint and any required key, then save and load models. Add a model and test its connection. Skip this step if already configured.'
        )
      )
    : step(
        3,
        '在整合版里配置模型',
        'Configure a model',
        p(
          '刷新课程页。在「通用 → 全局设置 → 管理提供商与模型」中选择提供商，填写接口与所需密钥，点击「保存并获取模型」。添加模型后，开启「使用 AI 答题」。',
          'Refresh a supported page. Go to General → Global settings → Providers and models. Select a provider, enter the connection details, save and fetch available models, add a model and enable AI answers.'
        )
      );
  const finalSteps = alt
    ? step(
        4,
        '导入或替换搭档题库',
        'Import or replace the question bank',
        p(
          '打开官方 OCS 的「通用 → 全局设置 → 题库配置 → 自定义题库」。',
          'In official OCS, open General → Global settings → Question banks → Custom question bank.'
        ) +
          `<div class="instructions"><div><b>${text('只用搭档', 'Companion only')}</b>${p('在「搭档 → 接入」点击「复制题库配置」，粘贴到原版，替换旧的搭档条目并保存。', 'Go to Companion → Connect, copy the configuration, replace the old entry in OCS and save.')}</div><div><b>${text('还有其他题库', 'Multiple question banks')}</b>${p('把原版完整配置粘贴到「搭档 → 接入 → 合并已有题库」，核对顺序，保留一个搭档条目，点「复制合并后配置」。粘回原版并保存。', 'Paste the entire existing configuration into Companion → Connect → Merge existing banks. Check the order, keep one Companion entry, copy the merged result back to OCS and save.')}</div></div>` +
          p(
            '配置中含本机配对信息，请勿分享。无需卸载或重置配对。',
            'This configuration contains local pairing data. Keep it private. There is no need to uninstall or reset pairing.'
          ),
        'import'
      ) +
      step(
        5,
        '检查收题记录',
        'Check that questions arrive',
        p(
          '刷新空闲课程页，从原版「通用 → 在线搜题」试查一道题。搭档应显示「本页收题」。打开「记录」核对回传情况，最后确认页面实际填写的内容。',
          'Refresh an idle course page. Try one question in General → Online search in OCS. Look for the receipt badge, review the response in History and check what was actually filled.'
        )
      )
    : step(
        4,
        '核对连接和保存方式',
        'Check connection and save settings',
        p(
          '在模型行点击「测试」。开始使用前，检查「通用 → 全局设置 → 提交方式」以及课程规则。升级会保留你之前选择的提交方式，请在提交前自行核对。',
          'Use Test next to your model. Check the course rules and General → Global settings → Submission mode before you start. Updates keep your previous settings. Review your answers before submitting.'
        )
      );
  return `<div class="guide-panel" role="tabpanel" id="guide-${e.id}" aria-labelledby="choose-${e.id}" ${alt ? 'hidden' : ''}>
 ${alt ? upgrade : ''}${packageStep}${config}${finalSteps}
 <div class="guide-bottom">${icon('guide', 18)}${link(e.guide, text('阅读完整指南', 'Read the full guide') + icon('out', 15), 'guide-link')}</div></div>`;
}
function installGuide() {
  return (
    head(
      'install',
      '安装指南 · OCS Plus',
      'Installation guide · OCS Plus',
      '整合版和搭档版的分步安装、配置与升级指南。',
      'Set up OCS Plus and upgrade Companion with your existing question banks.'
    ) +
    header(false) +
    `<main id="main" class="guide-page">
   <div class="guide-header wrap"><a href="./#install" class="back" data-local>${icon('left', 16)}${text('返回选版本', 'Compare editions')}</a>
   <h1>${text('安装指南', 'Installation guide')}</h1>${p('只启用一种安装方式。已经在用官方 OCS 的话，选搭档版。', 'Choose one setup. Already using official OCS? Select Companion.')}
   <div id="editions" class="guide-tabs" role="tablist" ${label('选择安装方式', 'Choose an edition')}>${Object.values(
     editions
   )
     .map(
       (e) =>
         `<button role="tab" type="button" id="choose-${e.id}" aria-controls="guide-${e.id}" aria-selected="${e.id === 'integrated'}" data-edition="${e.id}">${icon(e.id === 'integrated' ? 'browser' : 'link', 20)}${e.name}</button>`
     )
     .join('')}</div></div>
   <noscript><div class="wrap"><p>启用 JavaScript 即可切换版本，或直接查看 ${link(editions.companion.guide, '搭档版完整指南')}。</p></div></noscript>
   <div class="guide-body wrap" id="setup">${manager}${Object.values(editions).map(setup).join('')}
    <p class="guide-disclaimer">${icon('shield', 18)}${text('测试和搜题可能产生服务费用。请勿向他人分享密钥、完整题库配置或未脱敏的日志。', 'Tests and searches can incur provider fees. Keep keys, question bank configurations and sensitive logs private.')}</p>
   </div></main>` +
    footer()
  );
}
const missing =
  head(
    '404',
    '找不到这个页面 · OCS Plus',
    'Page not found · OCS Plus',
    '该页面不存在。',
    'This page is not available.'
  ).replace('<head>', '<head><base href="/ocsjs-plus/"><meta name="robots" content="noindex">') +
  header(false).replace('aria-current="page"', '') +
  `<main class="missing" id="main">${icon('guide', 58)}<h1>404</h1><p>${text('找不到这个页面。', 'Page not found.')}</p><a class="button primary" href="./" data-local>${text('回到首页', 'Back home')}</a></main>` +
  footer();
for (const [name, page] of Object.entries({
  'index.html': homepage,
  'install.html': installGuide(),
  '404.html': missing,
})) {
  const data =
    page
      .trim()
      .replace(
        /((?:src|href)="\.\/)(landscape\.js|app\.js|assets\/favicon\.svg)"/g,
        (_, start, file) =>
          start + file + '?v=' + createHash('sha256').update(read(file)).digest('hex').slice(0, 12) + '"'
      ) + '\n';
  if (process.argv.includes('--check')) {
    if (read(name) !== data) throw new Error('Rebuild ' + name + ' with node source/build.mjs');
  } else writeFileSync(path.join(root, name), data);
}
