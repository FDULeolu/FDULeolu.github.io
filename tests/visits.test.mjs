// Exercise the production and preview paths without sending any visits.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../assets/js/visits.js', import.meta.url), 'utf8');
const origin = 'https://example.goatcounter.com';
const path = '/blog/2026/example/';
const title = 'Example · Author';
const translation = '/blog/zh/example/';

async function render({ hostname = 'fduleolu.github.io', lang = 'en', archive = false,
  translationPath = translation, translatedCount = '14' } = {}) {
  const footer = { origin, hidden: true };
  const counter = { hidden: true, dataset: { postPath: path, translationPath } };
  if (!archive) counter.dataset.postTitle = title;
  const scripts = [];
  const requests = [];
  const document = {
    documentElement: { lang },
    getElementById: id => id === 'visits' && footer,
    querySelector: selector => selector === '[data-post-title]' && !archive ? counter : null,
    querySelectorAll: selector => selector === '[data-post-path]' ? [counter] : [],
    createElement: () => ({ dataset: {} }),
    head: { append: item => scripts.push(item) },
  };
  async function fetch(url) {
    requests.push(url);
    const counts = { TOTAL: '1,509', [path]: '16', [translation]: translatedCount };
    const count = counts[decodeURIComponent(url.slice((origin + '/counter/').length, -5))];
    if (typeof count === 'number') return { ok: false, status: count };
    return { ok: true, json: async () => ({ count }) };
  }
  runInNewContext(script, { document, location: { hostname }, fetch });
  await new Promise(resolve => setImmediate(resolve));
  return { footer, counter, scripts, requests };
}

for (const lang of ['en', 'zh-CN']) {
  const { scripts, counter, footer, requests } = await render({ lang });
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].dataset.goatcounter, origin + '/count');
  assert.deepEqual(JSON.parse(scripts[0].dataset.goatcounterSettings), { path, title });
  assert.equal(requests.length, 3);
  assert.equal(counter.hidden, false);
  assert.equal(counter.textContent, lang === 'en' ? '· 30 views' : '· 30 次阅读');
  assert.equal(footer.textContent, '· 1,509 visits');
}
const archive = await render({ archive: true });
assert.equal(archive.scripts[0].dataset.goatcounterSettings, undefined);
assert.equal(archive.counter.textContent, '· 30 views');
const local = await render({ hostname: '127.0.0.1', translationPath: null });
assert.equal(local.scripts.length, 0);
assert.equal(local.requests.length, 2);
assert.equal(local.counter.textContent, '· 16 views');
const offline = await render({ hostname: '' });
assert.equal(offline.requests.length + offline.scripts.length, 0);
assert.equal((await render({ translatedCount: 404 })).counter.textContent, '· 16 views');
for (const translatedCount of [503, 'invalid']) {
  assert.equal((await render({ translatedCount })).counter.hidden, true);
}
console.log('Shared article counts, site total, offline previews and missing data passed.');
