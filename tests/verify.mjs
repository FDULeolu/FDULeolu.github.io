// Verify the prebuilt root page and a fresh Jekyll build without a browser dependency.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const html = read('index.html');
const built = read('_site/index.html').split('\n').map(line => line.trimEnd()).filter(Boolean);
assert.equal(html, built.join('\n') + '\n', 'Run bin/build to refresh the static homepage.');
assert.doesNotMatch(html, /<canvas|constellation\.js|motion\.js|sky\.js|content\.js|cdn\.jsdelivr/);
assert.equal(html.match(/<h1\b/g).length, 1);
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
assert.equal(ids.length, new Set(ids).size, 'Duplicate id');
for (const id of ['about', 'research', 'news', 'publications', 'experience', 'education', 'honors-service', 'contact']) {
  assert.ok(ids.includes(id), id);
}
for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (url.startsWith('#')) {
    assert.ok(ids.includes(url.slice(1)), url);
  } else if (!/^(https?:|mailto:)/.test(url)) {
    for (const prefix of ['', '_site/']) assert.ok(existsSync(new URL(prefix + url, root)), url);
  }
}
console.log('Static export, section anchors and local assets passed.');

const archive = read('blog/index.html');
assert.match(html, /href="blog\/index.html">Blog<\/a>/);
assert.match(archive, /<h1>Blog<\/h1>/);
assert.equal(html.includes('id="latest-posts"'), archive.includes('class="post-entry"'));

const pages = ['blog/index.html', ...Array.from(
  archive.matchAll(/<h3[^>]*><a href="([^"]+)"/g), match => 'blog/' + match[1]
)];
for (const file of pages) {
  const page = read(file);
  const normalize = body => body.split('\n').map(line => line.trimEnd()).join('\n');
  assert.equal(normalize(page), normalize(read('_site/' + file)), 'Outdated export ' + file);
  assert.match(page, /aria-current="page">Blog<\/a>/);
  for (const [, value] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const link = new URL(value, new URL(file, root));
    if (link.protocol !== 'file:') continue;
    link.search = '';
    link.hash = '';
    assert.ok(existsSync(link), file + ' → ' + value);
  }
}
console.log('Blog navigation, local links and static exports passed.');
