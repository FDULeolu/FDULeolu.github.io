// Keep local previews and exported files out of the public visit count.
const visits = document.getElementById('visits');
if (visits && location.hostname === 'fduleolu.github.io') {
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://gc.zgo.at/count.js';
  script.dataset.goatcounter = visits.origin + '/count';
  document.head.append(script);

  fetch(visits.origin + '/counter/' + encodeURIComponent(location.pathname) + '.json')
    .then(response => {
      if (!response.ok) throw new Error('Visit count unavailable');
      return response.json();
    })
    .then(data => {
      const count = Number(data.count ?? data.count_unique);
      if (!Number.isFinite(count)) return;
      visits.textContent = count.toLocaleString('en-US') + ' visits';
      visits.hidden = false;
    })
    .catch(() => { visits.hidden = true; });
}
