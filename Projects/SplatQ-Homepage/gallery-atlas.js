(() => {
  'use strict';

  const atlas = document.getElementById('scene-atlas');
  if (!atlas) return;
  const viewer = atlas.querySelector('#atlas-viewer');
  const title = atlas.querySelector('#atlas-view-title');
  const select = atlas.querySelector('#atlas-method-select');
  const original = atlas.querySelector('#atlas-original');
  const errorMessage = atlas.querySelector('#atlas-error-message');
  const buttons = [...atlas.querySelectorAll('[data-atlas-view]')];
  const available = new Map(buttons.map(button => [button.dataset.atlasView, button]));
  const methodNames = new Map([...select.options].map(option => [option.value, option.textContent]));
  const gtKey = atlas.querySelector('#atlas-frequency-key');
  const images = [...atlas.querySelectorAll('[data-atlas-image]')];
  let currentView = '12l';
  let currentMethod = 'pup';
  let requestedView = currentView;
  let requestedMethod = currentMethod;
  let revision = 0;

  function translate(en, zh) {
    return document.documentElement.lang.startsWith('zh') ? zh : en;
  }

  function methodsTitle(method) {
    return method === 'gt' ? translate('Ground truth', '真实图像') : methodNames.get(method);
  }

  function viewTitle(key) {
    const dataset = available.get(key).dataset.atlasDataset;
    const figure = key.slice(0, -1);
    const left = key.endsWith('l');
    return translate(
      dataset + ' · Figure ' + figure + ', ' + (left ? 'left' : 'right') + ' view',
      dataset + ' · 图 ' + figure + (left ? ' 左侧视角' : ' 右侧视角')
    );
  }

  function describe(method, panel) {
    if (method === 'gt') {
      return panel === 'rgb' ? translate('Reference image', '参考图像') : translate('Image frequency', '图像频率');
    }
    return panel === 'rgb' ? translate('RGB rendering', 'RGB 渲染') : translate('Mean absolute RGB error', '平均绝对 RGB 误差');
  }

  function imagePath(view, method, panel) {
    const channel = method === 'gt' && panel === 'error' ? 'frequency' : panel;
    return 'assets/atlas/' + view + '-' + method + '-' + channel + '.webp';
  }

  function updateText() {
    const figure = currentView.slice(0, -1);
    title.textContent = viewTitle(currentView);
    original.textContent = translate('Open Figure ' + figure + ' · PDF', '查看原始图 ' + figure + ' · PDF');
    original.href = 'assets/experiment-figures/figure-' + figure + '.pdf';
    atlas.querySelector('[data-atlas-method="comparison"]').textContent = methodsTitle(currentMethod);
    gtKey.hidden = currentMethod !== 'gt';
    for (const image of images) {
      const [side, panel] = image.dataset.atlasImage.split('-');
      const method = side === 'splatq' ? 'splatq' : currentMethod;
      const name = side === 'splatq' ? 'SplatQ' : methodsTitle(method);
      const label = describe(method, panel);
      image.alt = name + ' · ' + label + ' · ' + viewTitle(currentView);
      atlas.querySelector('[data-atlas-label="' + image.dataset.atlasImage + '"]').textContent = label;
    }
    for (const button of buttons) {
      button.setAttribute('aria-label', viewTitle(button.dataset.atlasView));
      button.setAttribute('aria-pressed', String(button.dataset.atlasView === currentView));
    }
    if (!errorMessage.hidden) {
      errorMessage.textContent = translate('This view could not be loaded. Open its original figure below the thumbnails.',
        '此视角暂时无法加载，可通过缩略图旁的原始图版链接查看。');
    }
  }

  function preload(path) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = path;
    });
  }

  async function changeView(view, method, focusViewer) {
    if (!available.has(view) || !methodNames.has(method)) return;
    requestedView = view;
    requestedMethod = method;
    const request = ++revision;
    errorMessage.hidden = true;
    viewer.setAttribute('aria-busy', 'true');
    try {
      const loaded = await Promise.all(images.map(image => {
        const [side, panel] = image.dataset.atlasImage.split('-');
        return preload(imagePath(view, side === 'splatq' ? 'splatq' : method, panel));
      }));
      if (request !== revision) return;
      currentView = view;
      currentMethod = method;
      select.value = method;
      images.forEach((img, i) => {
        img.width = loaded[i].naturalWidth;
        img.height = loaded[i].naturalHeight;
        img.src = loaded[i].src;
      });
      updateText();
      if (focusViewer) {
        title.focus({preventScroll: true});
        viewer.scrollIntoView({block: 'start', behavior: 'instant'});
      }
    } catch {
      if (request !== revision) return;
      requestedView = currentView;
      requestedMethod = currentMethod;
      select.value = currentMethod;
      errorMessage.hidden = false;
      updateText();
    } finally {
      if (request === revision) viewer.removeAttribute('aria-busy');
    }
  }

  function readBookmark() {
    const match = /^#figure-(1[1-9])$/.exec(window.location.hash);
    if (match) changeView(match[1] + 'l', requestedMethod, false);
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    changeView(button.dataset.atlasView, requestedMethod, true);
  }));
  select.addEventListener('change', () => changeView(requestedView, select.value, false));
  document.addEventListener('site-language', updateText);
  window.addEventListener('hashchange', readBookmark);
  updateText();
  readBookmark();
})();
