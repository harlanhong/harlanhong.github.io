(() => {
  'use strict';
  const q = (selector, node = document) => node.querySelector(selector);
  const all = (selector, node = document) => [...node.querySelectorAll(selector)];
  const sceneInfo = {
    garden: { name: 'Garden', dataset: 'Mip-NeRF 360', width: 979, height: 635 },
    train: { name: 'Train', dataset: 'Tanks and Temples', width: 979, height: 545 }
  };
  function heroRGB(key, variant) { return 'assets/visual-spread/cmp-' + key + '-' + variant + '.webp'; }
  const translations = all('[data-zh]').map(node => ({ node, en: node.textContent }));
  const locale = q('#locale');
  const menu = q('#menu-button');
  let scene = 'garden';
  let pendingScene = scene;
  let lang = 'en';
  let split = 48;
  const menuNav = q('#mobile-nav');
  const sceneDialog = q('#scene-dialog');
  const stages = all('#scene-viewer .image-stage, #scene-dialog .image-stage');

  function updateSplit(value) {
    split = Number(value);
    for (const stage of stages) {
      stage.style.setProperty('--split', split + '%');
      const slider = q('.wipe', stage);
      slider.value = split;
      slider.setAttribute('aria-valuetext', lang === 'zh-CN'
        ? 'PUP 占画面宽度的 ' + split + '%'
        : 'PUP occupies ' + split + '% of the image');
    }
  }
  stages.forEach(stage => q('.wipe', stage).addEventListener('input', event => updateSplit(event.target.value)));

  function setSceneInfo() {
    const info = sceneInfo[scene];
    const zh = lang === 'zh-CN';
    const ratio = info.width / info.height;
    all('#scene-viewer .current-scene, #scene-dialog .current-scene').forEach(node => { node.textContent = info.name; });
    all('#scene-viewer .current-dataset, #scene-dialog .current-dataset').forEach(node => { node.textContent = info.dataset; });
    all('#scene-viewer [data-scene]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.scene === scene)));
    for (const stage of stages) {
      stage.style.aspectRatio = info.width + ' / ' + info.height;
      if (sceneDialog.contains(stage)) stage.style.width = 'min(100%, ' + (69 * ratio) + 'dvh)';
      for (const [key, label] of [['ours', 'SplatQ'], ['pup', 'PUP']]) {
        const image = q('.hero-' + key, stage);
        image.width = info.width;
        image.height = info.height;
        image.alt = zh
          ? '图 1(a)，' + info.name + ' 场景的 ' + label + ' 渲染图'
          : info.name + ' rendered with ' + label + ', Figure 1(a)';
      }
    }
  }
  async function selectScene(key) {
    pendingScene = key;
    if (key === scene) return;
    const paths = ['ours', 'pup'].map(variant => heroRGB(key, variant));
    const loaded = await Promise.all(paths.map(path => new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve(true);
      image.onerror = () => resolve(false);
      image.src = path;
    })));
    if (pendingScene !== key || loaded.includes(false)) return;
    for (const stage of stages) {
      q('.hero-ours', stage).src = paths[0];
      q('.hero-pup', stage).src = paths[1];
    }
    scene = key;
    setSceneInfo();
    updateSplit(48);
  }
  all('#scene-viewer [data-scene]').forEach(button => button.addEventListener('click', () => selectScene(button.dataset.scene)));

  function setLang(value) {
    lang = value === 'zh-CN' ? 'zh-CN' : 'en';
    document.documentElement.lang = lang;
    const zh = lang === 'zh-CN';
    translations.forEach(({node, en}) => { node.textContent = zh ? node.dataset.zh : en; });
    q('span', locale).textContent = zh ? 'EN' : '中文';
    locale.setAttribute('aria-label', zh ? 'Switch to English' : '切换为中文');
    menu.setAttribute('aria-label', zh ? '页面导航' : 'Page navigation');
    q('.appendix-index').setAttribute('aria-label', zh ? '附录图目录' : 'Appendix figures');
    all('.desktop-nav,#mobile-nav').forEach(nav => nav.setAttribute('aria-label', zh ? '页面章节' : 'Page sections'));
    all('#scene-dialog [data-close]').forEach(button => button.setAttribute('aria-label', zh ? '关闭' : 'Close'));
    q('.scene-tabs').setAttribute('aria-label', zh ? '选择场景' : 'Choose a scene');
    q('#enlarge-scene').setAttribute('aria-label', zh ? '放大渲染对比' : 'Expand render comparison');
    stages.forEach(stage => q('.wipe', stage).setAttribute('aria-label', zh
      ? '拖动分隔线或使用方向键，比较 PUP 和 SplatQ 的渲染结果'
      : 'Compare PUP and SplatQ renderings. Drag the divider or use the arrow keys.'));
    sceneDialog.setAttribute('aria-label', zh ? '图 1(a)，原分辨率渲染对比' : 'Figure 1(a), full-resolution render comparison');
    document.title = zh ? 'SplatQ · 三维高斯剪枝项目主页' : 'SplatQ · 3D Gaussian Splatting Research';
    setSceneInfo();
    updateSplit(split);
    document.dispatchEvent(new Event('site-language'));
  }
  let initialLanguage = navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
  try { initialLanguage = localStorage.getItem('splatq-locale') || initialLanguage; } catch {}
  setLang(initialLanguage);
  locale.addEventListener('click', () => {
    setLang(lang === 'en' ? 'zh-CN' : 'en');
    try { localStorage.setItem('splatq-locale', lang); } catch {}
  });

  function closeMenu() { menu.setAttribute('aria-expanded','false'); menuNav.hidden = true; }
  menu.addEventListener('click', () => {
    menuNav.hidden = !menuNav.hidden;
    menu.setAttribute('aria-expanded', String(!menuNav.hidden));
  });
  menuNav.addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
  document.addEventListener('click', event => {
    if (!menuNav.hidden && !event.target.closest('.header-inner')) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menuNav.hidden) { closeMenu(); menu.focus(); }
  });
  matchMedia('(min-width:681px)').addEventListener('change', event => { if (event.matches) closeMenu(); });

  q('#enlarge-scene').addEventListener('click', () => { sceneDialog.showModal(); q('.wipe', sceneDialog).focus(); });
  all('#scene-dialog').forEach(dialog => {
    q('[data-close]',dialog).addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
  });
  const sections = all('#overview, #method, #visual-comparisons, #results, #appendix-comparisons, #paper');
  function markNav() {
    const crossed = sections.filter(node => node.getBoundingClientRect().top <= innerHeight * .33);
    const atPageEnd = Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight;
    const active = atPageEnd ? sections[sections.length - 1].id : (crossed.pop()?.id ?? 'overview');
    all('[data-nav]').forEach(link => {
      if (link.dataset.nav === active) link.setAttribute('aria-current','location');
      else link.removeAttribute('aria-current');
    });
  }
  new IntersectionObserver(markNav, {rootMargin:'-5% 0% -60% 0%'}).observe(sections[0]);
  let navFrame = 0;
  window.addEventListener('scroll', () => {
    if (!navFrame) navFrame = requestAnimationFrame(() => { markNav(); navFrame = 0; });
  }, {passive:true});
  markNav();
})();
