(() => {
  'use strict';

  const dataNode = document.getElementById('paper-comparison-data');
  if (!dataNode) return;
  let groups;
  try {
    groups = JSON.parse(dataNode.textContent);
  } catch {
    return;
  }

  const chinese = () => document.documentElement.lang.startsWith('zh');
  const t = (en, zh) => chinese() ? zh : en;
  function localized(value) {
    return typeof value === 'string' ? value : (value?.[chinese() ? 'zh' : 'en'] || value?.en || value?.zh || '');
  }
  function element(tag, name, parent) {
    const el = document.createElement(tag);
    if (name) el.className = name;
    if (parent) parent.append(el);
    return el;
  }
  function icon(type) {
    const paths = {
      handle: 'M8 7l-4 5 4 5m8-10 4 5-4 5',
      enlarge: 'M13 4h7v7m0-7-7 7M11 20H4v-7m0 7 7-7',
      close: 'M6 6l12 12M18 6 6 18'
    };
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('d', paths[type]);
    svg.append(line);
    return svg;
  }
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        // Some browsers can display formats that their explicit decode API rejects.
        if (img.decode) img.decode().then(() => resolve(img), () => resolve(img));
        else resolve(img);
      };
      img.onerror = reject;
      img.src = src;
    });
  }
  function score(method) {
    if (method.psnr === null || method.psnr === undefined) return '';
    const value = String(method.psnr).trim();
    if (!value) return '';
    return /\bdB$/i.test(value) ? value : value + ' dB';
  }

  function mount(host, config) {
    const scenes = (config?.scenes || []).filter(scene =>
      Array.isArray(scene.methods) && scene.methods.length >= 2
      && scene.methods.every(method => method.id && method.src)
      && new Set(scene.methods.map(method => method.id)).size === scene.methods.length
    );
    if (!scenes.length) return;
    const find = (scene, id) => scene.methods.find(method => method.id === id);
    function availablePair(index, left, right) {
      const methods = scenes[index].methods;
      const l = methods.find(m => m.id === left) || methods.find(m => m.id === config.left) || methods[0];
      const r = methods.find(m => m.id === right && m.id !== l.id)
        || methods.find(m => m.id === config.right && m.id !== l.id)
        || methods.find(m => m.id !== l.id);
      return {index, left: l.id, right: r.id};
    }

    let wanted = availablePair(0, config.left, config.right);
    let shown = null;
    let percent = 50;
    let request = 0;
    let dialog = null;
    let expanded = null;
    let failed = false;
    const sides = ['left', 'right'];
    const shell = element('div', 'pw-shell', host);
    const scenesList = element('div', 'pw-scene-list', shell);
    scenesList.setAttribute('role', 'group');
    const buttons = scenes.map((scene, index) => {
      const btn = element('button', 'pw-scene', scenesList);
      btn.type = 'button';
      const img = element('img', 'pw-thumb', btn);
      const thumbnail = scene.methods.find(method => method.id === config.right)
        || scene.methods.find(method => method.id === 'ours') || scene.methods[0];
      img.width = thumbnail.width || 150;
      img.height = thumbnail.height || 100;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.src = thumbnail.src.replace(/\.webp$/, '-web.webp');
      const text = element('span', 'pw-scene-name', btn);
      btn.addEventListener('click', () => {
        if (wanted.index === index && !failed) return;
        change(availablePair(index, wanted.left, wanted.right));
      });
      return {btn, text};
    });
    const controls = element('div', 'pw-controls', shell);
    const selectors = {};
    for (const side of sides) {
      const label = element('label', 'pw-control', controls);
      const text = element('span', '', label);
      const select = element('select', 'pw-select', label);
      select.addEventListener('change', () => {
        const opposite = side === 'left' ? 'right' : 'left';
        const next = {...wanted, [side]: select.value};
        if (next[side] === next[opposite]) next[opposite] = wanted[side];
        change(next);
      });
      selectors[side] = {text, select};
    }
    const enlarge = element('button', 'pw-enlarge', controls);
    enlarge.type = 'button';
    enlarge.setAttribute('aria-haspopup', 'dialog');
    enlarge.append(icon('enlarge'));
    const enlargeText = element('span', '', enlarge);
    const inline = stageAndFooter(shell);
    const status = element('p', 'pw-status', shell);
    status.setAttribute('role', 'status');
    status.hidden = true;

    function stageAndFooter(parent) {
      const stage = element('div', 'pw-stage', parent);
      const imgs = {}, chips = {}, links = {};
      for (const side of ['right', 'left']) {
        imgs[side] = element('img', 'pw-layer pw-' + side, stage);
        imgs[side].alt = '';
        imgs[side].draggable = false;
      }
      const divider = element('span', 'pw-divider', stage);
      divider.setAttribute('aria-hidden', 'true');
      element('span', 'pw-handle', divider).append(icon('handle'));
      for (const side of sides) chips[side] = element('span', 'pw-chip pw-' + side + '-chip', stage);
      const range = element('input', 'pw-range', stage);
      range.type = 'range';
      range.min = '0';
      range.max = '100';
      range.step = '0.1';
      range.value = String(percent);
      range.dir = 'ltr';
      range.addEventListener('input', () => setSplit(Number(range.value)));
      range.addEventListener('keydown', event => {
        const delta = event.shiftKey ? 10 : 1;
        const values = {ArrowLeft: percent - delta, ArrowDown: percent - delta,
          ArrowRight: percent + delta, ArrowUp: percent + delta, Home: 0, End: 100,
          PageUp: percent + 10, PageDown: percent - 10};
        if (Object.hasOwn(values, event.key)) {
          event.preventDefault();
          setSplit(values[event.key]);
        }
      });
      let pointer = null;
      function setByPointer(event) {
        const bounds = stage.getBoundingClientRect();
        if (bounds.width) setSplit(100 * (event.clientX - bounds.left) / bounds.width);
      }
      range.addEventListener('pointerdown', event => {
        if (pointer !== null || event.button !== 0 || event.isPrimary === false) return;
        event.preventDefault();
        pointer = event.pointerId;
        range.focus({preventScroll: true});
        range.setPointerCapture?.(pointer);
        setByPointer(event);
      });
      range.addEventListener('pointermove', event => {
        if (event.pointerId === pointer) setByPointer(event);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        range.addEventListener(type, event => {
          if (event.pointerId !== pointer) return;
          if (type === 'pointerup') setByPointer(event);
          pointer = null;
        });
      }
      const footer = element('div', 'pw-footer', parent);
      const origin = element('span', 'pw-origin', footer);
      const linkGroup = element('div', 'pw-links', footer);
      for (const side of sides) {
        const anchor = element('a', 'pw-source', linkGroup);
        anchor.target = '_blank';
        anchor.rel = 'noopener';
        links[side] = anchor;
      }
      return {stage, imgs, chips, range, footer, origin, links};
    }

    function stages() { return expanded ? [inline, expanded] : [inline]; }
    function setSplit(value) {
      if (!Number.isFinite(value)) return;
      percent = Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
      for (const view of stages()) {
        view.stage.style.setProperty('--pw-split', percent + '%');
        view.range.value = String(percent);
        const side = shown ? localized(find(scenes[shown.index], shown.left).label) : t('Left', '左图');
        view.range.setAttribute('aria-valuetext', t(side + ' occupies ' + percent + '% of the view', side + ' 占画面 ' + percent + '%'));
        view.chips.left.hidden = percent === 0;
        view.chips.right.hidden = percent === 100;
      }
    }
    function updateControls() {
      const scene = scenes[wanted.index];
      scenesList.setAttribute('aria-label', t('Choose a test view', '选择测试视角'));
      buttons.forEach(({btn, text}, index) => {
        text.textContent = localized(scenes[index].name);
        btn.setAttribute('aria-pressed', String(index === wanted.index));
      });
      for (const side of sides) {
        const {text, select} = selectors[side];
        text.textContent = side === 'left' ? t('Left method', '左侧方法') : t('Right method', '右侧方法');
        select.replaceChildren(...scene.methods.map(method => {
          const option = element('option');
          option.value = method.id;
          option.textContent = localized(method.label);
          return option;
        }));
        select.value = wanted[side];
      }
      enlargeText.textContent = t('Enlarge', '放大对比');
      enlarge.disabled = !shown;
      status.hidden = !failed;
      if (failed) status.textContent = t('Could not load both renderings. Select the view again to retry.',
        '两张渲染图未能全部加载。可再次选择该视角重试。');
    }
    function updateStage(view) {
      const scene = scenes[(shown || wanted).index];
      const pair = shown || wanted;
      const l = find(scene, pair.left);
      if (l.width && l.height) {
        const ratio = String(l.width / l.height);
        view.stage.style.setProperty('--pw-ratio', ratio);
        shell.style.setProperty('--pw-ratio', ratio);
        if (dialog) dialog.el.style.setProperty('--pw-ratio', ratio);
      }
      view.stage.setAttribute('aria-label', localized(scene.name));
      view.range.setAttribute('aria-label', t('Drag or use arrow keys to compare the two renderings', '拖动或按方向键比较左右渲染结果'));
      view.origin.textContent = localized(scene.origin);
      for (const side of sides) {
        const method = find(scene, pair[side]);
        const label = localized(method.label);
        const name = localized(scene.name);
        const image = view.imgs[side];
        const chip = view.chips[side];
        const link = view.links[side];
        if (method.width && method.height) { image.width = method.width; image.height = method.height; }
        if (shown && image.getAttribute('src') !== method.src) image.setAttribute('src', method.src);
        image.alt = name + ' · ' + label;
        chip.replaceChildren();
        element('span', 'pw-chip-name', chip).textContent = label;
        const value = score(method);
        if (value) {
          const tag = element('span', 'pw-chip-score', chip);
          tag.textContent = value;
          tag.setAttribute('aria-label', 'PSNR ' + value);
        }
        link.href = method.src;
        link.textContent = side === 'left' ? t('Left image', '左侧原图') : t('Right image', '右侧原图');
        link.setAttribute('aria-label', name + ' · ' + label + ' · ' + link.textContent);
      }
    }
    function update() {
      updateControls();
      for (const view of stages()) updateStage(view);
      if (dialog) {
        const scene = scenes[(shown || wanted).index];
        dialog.heading.textContent = localized(scene.name);
        dialog.close.setAttribute('aria-label', t('Close enlarged comparison', '关闭放大对比'));
      }
      setSplit(percent);
    }
    async function change(next) {
      wanted = next;
      failed = false;
      updateControls();
      const tag = ++request;
      for (const v of stages()) v.stage.setAttribute('aria-busy', 'true');
      const scene = scenes[next.index];
      try {
        const methods = sides.map(side => find(scene, next[side]));
        await Promise.all(methods.map(method => loadImage(method.src)));
        if (tag !== request) return;
        shown = next;
      } catch {
        if (tag !== request) return;
        failed = true;
        if (shown) wanted = shown;
      } finally {
        if (tag === request) {
          for (const v of stages()) v.stage.removeAttribute('aria-busy');
          update();
        }
      }
    }
    function closeDialog() {
      if (dialog.el.close) dialog.el.close();
      else {
        dialog.el.removeAttribute('open');
        enlarge.focus({preventScroll: true});
      }
    }
    enlarge.addEventListener('click', () => {
      if (!shown) return;
      if (!dialog) {
        const el = element('dialog', 'pw-dialog', document.body);
        const body = element('div', 'pw-dialog-inner', el);
        const head = element('div', 'pw-dialog-head', body);
        const heading = element('h3', '', head);
        heading.id = 'pw-title-' + host.dataset.comparisonKey + '-' + [...document.querySelectorAll('.paper-wipe')].indexOf(host);
        el.setAttribute('aria-labelledby', heading.id);
        const close = element('button', 'pw-close', head);
        close.type = 'button';
        close.append(icon('close'));
        close.addEventListener('click', closeDialog);
        el.addEventListener('close', () => enlarge.focus({preventScroll: true}));
        el.addEventListener('click', event => {
          if (event.target !== el) return;
          const box = el.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDialog();
        });
        el.addEventListener('keydown', event => {
          if (!el.showModal && event.key === 'Escape') closeDialog();
        });
        dialog = {el, heading, close};
        expanded = stageAndFooter(body);
      }
      update();
      if (!dialog.el.open) {
        if (dialog.el.showModal) dialog.el.showModal();
        else dialog.el.setAttribute('open', '');
      }
      expanded.range.focus({preventScroll: true});
    });
    document.addEventListener('site-language', update);
    update();
    if (host.closest('#appendix-comparisons') && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        if (request === 0) change(wanted);
      }, {rootMargin: '800px 0px'});
      observer.observe(host);
    } else {
      change(wanted);
    }
  }

  for (const host of document.querySelectorAll('.paper-wipe[data-comparison-key]')) {
    mount(host, groups[host.dataset.comparisonKey]);
  }
})();
