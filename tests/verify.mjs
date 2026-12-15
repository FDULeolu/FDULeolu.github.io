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

const pages = new Set(['blog/index.html', ...Array.from(
  archive.matchAll(/<h3[^>]*><a href="([^"]+)"/g), match => 'blog/' + match[1]
)]);
for (const [, value] of archive.matchAll(/<a lang="zh-CN" hreflang="zh-CN" href="([^"]+)"/g)) {
  const translation = new URL(value, new URL('blog/index.html', root));
  const file = translation.href.slice(root.href.length);
  const translated = read(file);
  assert.match(translated, /<html lang="zh-CN">/);
  const back = translated.match(/<a lang="en" hreflang="en" href="([^"]+)"/);
  assert.ok(back, 'Missing English link in ' + file);
  const original = new URL(back[1], translation);
  assert.ok(pages.has(original.href.slice(root.href.length)), 'Missing archive entry for ' + file);
  const english = readFileSync(original, 'utf8');
  assert.match(english, /<html lang="en">/);
  const forward = english.match(/<a lang="zh-CN" hreflang="zh-CN" href="([^"]+)"/);
  assert.ok(forward, 'Missing Chinese link in ' + original);
  assert.equal(new URL(forward[1], original).href, translation.href);
  for (const page of [english, translated]) {
    const alternate = [...page.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)];
    const urls = Object.fromEntries(alternate.map(([, lang, url]) => [lang, url]));
    assert.ok(urls.en && urls['zh-CN']);
    assert.equal(urls['x-default'], urls.en);
  }
  pages.add(file);
}
for (const file of pages) {
  const page = read(file);
  const normalize = body => body.split('\n').map(line => line.trimEnd()).join('\n');
  assert.equal(normalize(page), normalize(read('_site/' + file)), 'Outdated export ' + file);
  assert.match(page, /aria-current="page">Blog<\/a>/);
  if (file !== 'blog/index.html') {
    const headings = [...page.matchAll(/<h([23]) id="([^"]+)"/g)].map(m => [m[1], m[2]]);
    const entries = [...page.matchAll(/<li class="toc-level-(\d)"><a href="#([^"]+)"/g)].map(m => [m[1], m[2]]);
    assert.deepEqual(entries, headings, 'Contents must match heading order and levels in ' + file);
    assert.equal(page.includes('class="post-toc"'), headings.length > 0);
    assert.equal(page.includes('assets/js/post-toc.js'), headings.length > 0);
  }
  for (const [, value] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const link = new URL(value, new URL(file, root));
    if (link.protocol !== 'file:') continue;
    link.search = '';
    link.hash = '';
    assert.ok(existsSync(link), file + ' → ' + value);
  }
}
console.log('Blog navigation, local links and static exports passed.');
