// Both editions report one page per GoatCounter session. The old translation
// path remains read-only so visits recorded before the change are included.
const visits = document.getElementById('visits');
const liveSite = location.hostname === 'fduleolu.github.io';
const preview = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

if (visits && liveSite) {
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://gc.zgo.at/count.js';
  script.dataset.goatcounter = visits.origin + '/count';
  const article = document.querySelector('[data-post-title]');
  if (article) {
    script.dataset.goatcounterSettings = JSON.stringify({
      path: article.dataset.postPath,
      title: article.dataset.postTitle,
    });
  }
  document.head.append(script);
}

if (visits && (liveSite || preview)) {
  const zh = document.documentElement.lang === 'zh-CN';
  const interval = 10 * 60 * 1000;
  const day = 24 * 60 * 60 * 1000;
  let lastSlot;
  let timer;

  // GoatCounter caches by date range and ignores arbitrary query parameters.
  // Use a future end date so the range always includes all visits to date.
  // Everyone in a UTC ten-minute slot shares one URL per counter.
  function rangeEnd(now) {
    const midnight = now - now % day;
    const slotToday = Math.floor((now - midnight) / interval);
    return new Date(midnight + (1 + slotToday) * day).toISOString().slice(0, 10);
  }

  async function count(path, end) {
    const url = visits.origin + '/counter/' + encodeURIComponent(path) + '.json';
    const options = { referrerPolicy: 'no-referrer', credentials: 'omit' };
    let response = await fetch(url + '?end=' + end, options);
    if (response.status === 400) response = await fetch(url, options);
    if (response.status === 404) return 0; // No visits yet for this path.
    if (!response.ok) throw new Error('Visit count unavailable');
    const data = await response.json();
    const digits = String(data.count).replace(/[,\s.]/g, '');
    if (!/^\d+$/.test(digits)) throw new Error('Invalid visit count');
    return Number(digits);
  }

  async function display(element, paths, format) {
    const slot = lastSlot;
    const end = rangeEnd(slot * interval);
    try {
      const counts = await Promise.all(paths.map(path => count(path, end)));
      if (slot !== lastSlot) return;
      const total = counts.reduce((sum, n) => sum + n, 0);
      element.textContent = format(total.toLocaleString(zh ? 'zh-CN' : 'en-US'));
      element.hidden = false;
    } catch {
      // Keep the last complete total, or stay hidden until the first success.
      return;
    }
  }

  function refresh() {
    clearTimeout(timer);
    if (document.hidden) return;
    const now = Date.now();
    timer = setTimeout(refresh, interval - now % interval);
    const slot = Math.floor(now / interval);
    if (slot === lastSlot) return;
    lastSlot = slot;

    display(visits, ['TOTAL'], n => '· ' + n + (n === '1' ? ' visit' : ' visits'));
    for (const element of document.querySelectorAll('[data-post-path]')) {
      const { postPath, translationPath } = element.dataset;
      const paths = translationPath ? [postPath, translationPath] : [postPath];
      if (translationPath) element.title = zh ? '中英文版合计' : 'English and Chinese editions combined';
      display(element, paths, n => zh ? '· ' + n + ' 次阅读' : '· ' + n + (n === '1' ? ' view' : ' views'));
    }
  }
  document.addEventListener('visibilitychange', refresh);
  refresh();
}
