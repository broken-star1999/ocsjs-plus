// Only this allowlist belongs in the production Static Assets bundle.
// Development sources, other branches, screenshots and private files stay out.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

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
for (const entry of readdirSync(target, { recursive: true, withFileTypes: true })) {
  const relative = path.relative(target, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/');
  if (entry.isDirectory() && relative === 'assets') continue;
  if (!entry.isFile() || !paths.includes(relative === '_headers' ? 'edge/_headers' : relative))
    throw Error('Unexpected staging entry ' + relative);
}
console.log('Staged ' + paths.length + ' site files.');
