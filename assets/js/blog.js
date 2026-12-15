// Query links work with browser history and local file previews.
const tag = new URLSearchParams(location.search).get('tag');
const topic = Array.from(document.querySelectorAll('[data-topic]'))
  .find(link => link.dataset.topic === tag);
(topic || document.getElementById('all-topics')).setAttribute('aria-current', 'page');
if (topic) {
  const selected = document.getElementById('selected');
  if (selected) selected.hidden = true;
  document.getElementById('archive-title').textContent = 'Posts tagged #' + tag;
  for (const entry of document.querySelectorAll('.post-entry')) {
    entry.hidden = !JSON.parse(entry.dataset.tags).includes(tag);
  }
}
