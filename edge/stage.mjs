// Only this allowlist belongs in the production Static Assets bundle.
// Development sources, other branches, screenshots and private files stay out.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { listCopies } from './bundle.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = path.join(root, '.public');
const paths = [
  'index.html',
  'install.html',
  '404.html',
  'theme.js',
  'style.css',
  'app.js',
  'landscape.js',
  'assets/favicon.svg',
  'assets/study.png',
  'robots.txt',
  'sitemap.xml',
  'edge/_headers',
];

for (const name of paths) {
  const dest = path.join(target, name === 'edge/_headers' ? '_headers' : name);
  mkdirSync(path.dirname(dest), { recursive: true });
  let data = readFileSync(path.join(root, name));
  if (name === '404.html') {
    const html = data.toString().replace('<base href="/ocsjs-plus/">', '<base href="/">');
    if (!html.includes('<base href="/">')) throw Error('Unexpected 404 template');
    data = Buffer.from(html);
  }
  writeFileSync(dest, data);
}
// Allow the previous local deployment cache, but never other files. The deploy step
// revalidates every digest and removes superseded copies before uploading.
const downloads = new Set(listCopies(target));
for (const entry of readdirSync(target, { recursive: true, withFileTypes: true })) {
  const relative = path.relative(target, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/');
  if (entry.isDirectory() && ['assets', '_verified'].includes(relative)) continue;
  if (entry.isFile() && downloads.has(path.join(entry.parentPath, entry.name))) continue;
  if (!entry.isFile() || !paths.includes(relative === '_headers' ? 'edge/_headers' : relative))
    throw Error('Unexpected staging entry ' + relative);
}
// Compute the CSP from the same reviewed source files. No runtime HTML, request data,
// or arbitrary inline snippets are allowed to expand the policy.
const policy = {};
for (const [tag, file] of [
  ['script', 'theme.js'],
  ['style', 'style.css'],
]) {
  const bytes = readFileSync(path.join(target, file), 'utf8').replaceAll('\r\n', '\n');
  const literal = '<' + tag + '>' + bytes + '</' + tag + '>';
  for (const name of ['index.html', 'install.html', '404.html']) {
    const html = readFileSync(path.join(target, name), 'utf8');
    if (html.split(literal).length !== 2) throw Error('Inline ' + tag + ' mismatch in ' + name);
  }
  policy[tag] = 'sha256-' + createHash('sha256').update(bytes).digest('base64');
}
writeFileSync(path.join(root, 'edge/.inline-policy.json'), JSON.stringify(policy) + '\n');
console.log('Staged ' + paths.length + ' site files.');
