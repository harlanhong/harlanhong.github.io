(() => {
  'use strict';
  const reader = document.querySelector('.experiment-reader');
  if (!reader) return;
  const button = document.getElementById('toggle-result-tables');
  const index = reader.querySelector('.exp-index');
  const links = [...index.querySelectorAll('a')];
  const panels = [...document.querySelectorAll('section.exp-panel[id]')];
  const tableDetails = () => panels.flatMap(panel => [...panel.querySelectorAll('details')]);
  const chinese = () => document.documentElement.lang.startsWith('zh');

  function indicator() {
    const opened = tableDetails().every(detail => detail.open);
    button.textContent = chinese()
      ? (opened ? '收起全部数值表' : '展开全部数值表')
      : (opened ? 'Collapse all data tables' : 'Expand all data tables');
  }
  button.addEventListener('click', () => {
    const tables = tableDetails();
    const expand = tables.some(detail => !detail.open);
    tables.forEach(detail => { detail.open = expand; });
    indicator();
  });
  panels.forEach(panel => panel.addEventListener('toggle', indicator, true));

  function reveal(id) {
    const target = id && document.getElementById(id);
    const panel = target?.closest('.exp-panel');
    if (!panel || !panels.includes(panel)) return;
    for (let element = target; element && element !== panel; element = element.parentElement) {
      if (element.tagName === 'DETAILS') element.open = true;
    }
    return target;
  }
  function openHash() {
    const target = reveal(location.hash.slice(1));
    if (target) target.scrollIntoView({block:'start',behavior:'instant'});
  }
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#"]');
    if (anchor) reveal(anchor.hash.slice(1));
  });
  window.addEventListener('hashchange', openHash);
  document.addEventListener('site-language', () => { localize(); indicator(); });
  function localize() {
    index.setAttribute('aria-label', chinese() ? '实验目录' : 'Experiment index');
    for (const img of reader.querySelectorAll('.figure-preview img')) {
      if (!img.dataset.enAlt) img.dataset.enAlt = img.alt;
      const parent = img.closest('.figure-card');
      const title = parent?.querySelector('h4')?.textContent;
      const panelLabel = img.closest('.figure-panels > div')?.querySelector('.figure-panel-label')?.textContent;
      if (title) img.alt = chinese() ? title + (panelLabel ? ' · ' + panelLabel : '') : img.dataset.enAlt;
    }
  }
  const visible = new Set();
  const observer = new IntersectionObserver(changes => {
    for (const change of changes) {
      if (change.isIntersecting) visible.add(change.target);
      else visible.delete(change.target);
    }
    const active = panels.find(panel => visible.has(panel));
    links.forEach(link => {
      if (active && link.dataset.expTopic === active.id) link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    });
  }, {rootMargin:'-8% 0px -55%'});
  panels.forEach(panel => observer.observe(panel));
  localize(); indicator();
  if (location.hash) openHash();
})();
