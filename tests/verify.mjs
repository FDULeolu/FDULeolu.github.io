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
