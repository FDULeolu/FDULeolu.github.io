(() => {
  const toc = document.querySelector('.post-toc');
  const links = [...toc.querySelectorAll('a')];
  const sections = links.map(link => document.getElementById(link.getAttribute('href').slice(1)));
  const sidebar = window.matchMedia('(min-width: 76rem)');

  function setLayout() {
    toc.open = sidebar.matches;
  }
  setLayout();
  sidebar.addEventListener('change', setLayout);

  document.addEventListener('click', event => {
    if (!sidebar.matches && (!toc.contains(event.target) || event.target.closest('a'))) {
      toc.open = false;
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && toc.open && (!sidebar.matches || toc.contains(event.target))) {
      toc.open = false;
      toc.querySelector('summary').focus();
    }
  });

  let active;
  function highlight() {
    const threshold = Math.max(innerHeight * 0.2, sidebar.matches ? 32 : toc.parentElement.offsetHeight + 32);
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    let index = 0;
    for (const [i, section] of sections.entries()) {
      const top = section.getBoundingClientRect().top;
      if (!atEnd && top > threshold) break;
      index = i;
      // More than one of the final headings can share the same scroll position.
      if (atEnd && top >= 0 && section.matches(':target')) break;
    }
    if (links[index] === active) return;
    active?.removeAttribute('aria-current');
    active = links[index];
    active.setAttribute('aria-current', 'location');
  }
  for (const event of ['scroll', 'resize', 'hashchange', 'pageshow']) {
    window.addEventListener(event, highlight, { passive: true });
  }
  highlight();
})();
