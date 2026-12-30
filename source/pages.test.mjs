import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { editions, filename, pinned, repo, site, stable, tag } from '../edge/release.mjs';

for (const name of ['index.html', 'install.html']) {
  const html = readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  for (const id of editions) {
    test(`${name} links the pinned ${id} release without client JavaScript`, () => {
      const version = pinned[id].version;
      const notes = `https://github.com/${repo}/releases/tag/${tag(id, version)}`;
      assert.ok(html.includes(`href="${notes}" data-version="${id}"`));
      assert.ok(html.includes(`>v${version}</a>`));
      assert.ok(html.includes(`data-backup="${id}" href="${stable(id, 'user')}"`));
    });
    test(`${name} keeps the ${id} installer and OCS Desktop copy box in sync`, () => {
      const url = `${site}/download/${filename(id, 'user')}`;
      assert.ok(html.includes(`data-install="${id}" href="${url}"`));
      assert.ok(html.includes(`id="${id}-url" dir="ltr">${url}</textarea>`));
      assert.ok(html.includes(`data-copy="${id}"`));
      assert.ok(html.includes('OCS Desktop'));
    });
  }
}
