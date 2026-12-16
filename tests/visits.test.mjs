// Exercise the production and preview paths without sending any visits.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../assets/js/visits.js', import.meta.url), 'utf8');
const origin = 'https://example.goatcounter.com';
const path = '/blog/2026/example/';
const title = 'Example · Author';
const translation = '/blog/zh/example/';
const minute = 60_000;
const flush = () => new Promise(resolve => setImmediate(resolve));

async function render({ hostname = 'fduleolu.github.io', lang = 'en', archive = false,
  translationPath = translation, translatedCount = '14' } = {}) {
  const footer = { origin, hidden: true };
  const counter = { hidden: true, dataset: { postPath: path, translationPath } };
  if (!archive) counter.dataset.postTitle = title;
  const scripts = [];
  const requests = [];
  const counts = { TOTAL: '1,509', [path]: '16', [translation]: translatedCount };
  let now = Date.parse('2026-12-16T23:47:00Z');
  let onVisibilityChange;
  let timer;
  const document = {
    hidden: false,
    addEventListener(event, handler) {
      assert.equal(event, 'visibilitychange');
      onVisibilityChange = handler;
    },
    documentElement: { lang },
    getElementById: id => id === 'visits' && footer,
    querySelector: selector => selector === '[data-post-title]' && !archive ? counter : null,
    querySelectorAll: selector => selector === '[data-post-path]' ? [counter] : [],
    createElement: () => ({ dataset: {} }),
    head: { append: item => scripts.push(item) },
  };
  async function fetch(url) {
    requests.push(url);
    const count = counts[decodeURIComponent(new URL(url).pathname.slice('/counter/'.length, -5))];
    if (typeof count === 'number') return { ok: false, status: count };
    return { ok: true, json: async () => ({ count }) };
  }
  runInNewContext(script, {
    document, location: { hostname }, fetch,
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, delay) { timer = { fn, delay }; return timer; },
    clearTimeout(id) { if (id === timer) timer = undefined; },
  });
  await flush();
  return {
    footer, counter, scripts, requests, counts,
    get delay() { return timer?.delay; },
    async tick() { now += timer.delay; timer.fn(); await flush(); },
    async visibility(hidden, elapsed = 0) {
      now += elapsed;
      document.hidden = hidden;
      onVisibilityChange();
      await flush();
    },
  };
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
assert.equal(offline.delay, undefined);
assert.equal((await render({ translatedCount: 404 })).counter.textContent, '· 16 views');
for (const translatedCount of [503, 'invalid']) {
  assert.equal((await render({ translatedCount })).counter.hidden, true);
}

const page = await render();
assert.equal(page.delay, 3 * minute);
assert.deepEqual(page.requests, (await render({ lang: 'zh-CN' })).requests);
page.counts[path] = '20';
page.counts.TOTAL = '1,513';
await page.tick();
assert.equal(page.counter.textContent, '· 34 views');
assert.equal(page.footer.textContent, '· 1,513 visits');
assert.equal(page.delay, 10 * minute);
assert.equal(page.requests.length, 6);
assert.notEqual(page.requests[0], page.requests[3]);
page.counts[translation] = 503;
await page.tick(); // UTC midnight
assert.equal(page.counter.hidden, false);
assert.equal(page.counter.textContent, '· 34 views');
assert.equal(new URL(page.requests[6]).searchParams.get('end'), '2026-12-18');
await page.visibility(true);
assert.equal(page.delay, undefined);
await page.visibility(false, minute);
assert.equal(page.requests.length, 9);
await page.visibility(true);
await page.visibility(false, 10 * minute);
assert.equal(page.requests.length, 12);
assert.equal(page.scripts.length, 1);
console.log('Shared article counts, refresh timing, previews and missing data passed.');
