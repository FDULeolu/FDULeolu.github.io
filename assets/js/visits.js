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

  async function count(path) {
    const url = visits.origin + '/counter/' + encodeURIComponent(path) + '.json';
    const response = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (response.status === 404) return 0; // No visits yet for this path.
    if (!response.ok) throw new Error('Visit count unavailable');
    const data = await response.json();
    const digits = String(data.count).replace(/[,\s.]/g, '');
    if (!/^\d+$/.test(digits)) throw new Error('Invalid visit count');
    return Number(digits);
  }

  async function display(element, paths, format) {
    try {
      const counts = await Promise.all(paths.map(count));
      const total = counts.reduce((sum, n) => sum + n, 0);
      element.textContent = format(total.toLocaleString(zh ? 'zh-CN' : 'en-US'));
      element.hidden = false;
    } catch {
      // Hide the whole counter rather than publishing a partial total.
      element.hidden = true;
    }
  }

  display(visits, ['TOTAL'], n => '· ' + n + (n === '1' ? ' visit' : ' visits'));
  for (const element of document.querySelectorAll('[data-post-path]')) {
    const { postPath, translationPath } = element.dataset;
    const paths = translationPath ? [postPath, translationPath] : [postPath];
    if (translationPath) element.title = zh ? '中英文版合计' : 'English and Chinese editions combined';
    display(element, paths, n => zh ? '· ' + n + ' 次阅读' : '· ' + n + (n === '1' ? ' view' : ' views'));
  }
}
