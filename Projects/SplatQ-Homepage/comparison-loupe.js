(() => {
  'use strict';
  const seen = new WeakSet();
  const widgets = [];
  const groups = new Map();
  const stageSelector = '.pw-stage, #scene-viewer .image-stage, #scene-dialog .image-stage';
  const cropAspect = 1.6;
  const cropFraction = 0.20;
  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  const localized = (en, zh) => document.documentElement.lang.startsWith('zh') ? zh : en;

  function node(tag, name, parent) {
    const element = document.createElement(tag);
    element.className = name;
    if (parent) parent.append(element);
    return element;
  }

  // Both comparison widgets center their images. The hero uses cover, the paper figures contain.
  function imageRect(image) {
    const box = image.getBoundingClientRect();
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    if (!w || !h || !box.width || !box.height) return null;
    const factor = getComputedStyle(image).objectFit === 'cover'
      ? Math.max(box.width / w, box.height / h) : Math.min(box.width / w, box.height / h);
    const width = w * factor;
    const height = h * factor;
    return {left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height};
  }

  function mount(stage) {
    if (seen.has(stage)) return;
    const shell = stage.closest('.pw-shell, #scene-viewer, .pw-dialog, #scene-dialog');
    if (!shell) return;
    const hero = Boolean(shell.matches('#scene-viewer, #scene-dialog'));
    const controls = shell.querySelector('.pw-controls, .viewer-header, .pw-dialog-head, .dialog-header');
    const left = stage.querySelector(hero ? '.hero-pup' : '.pw-left');
    const right = stage.querySelector(hero ? '.hero-ours' : '.pw-right');
    if (!controls || !left || !right) return;
    seen.add(stage);
    const isDialog = shell.tagName === 'DIALOG';
    const key = hero ? 'hero' : stage.closest('[data-comparison-key]')?.dataset.comparisonKey
      || shell.getAttribute('aria-labelledby')?.match(/^pw-title-(.+)-\d+$/)?.[1];
    const group = groups.get(key) || {open: false, x: .5, y: .5, redraw: []};
    groups.set(key, group);
    const toggle = node('button', 'loupe-toggle');
    toggle.type = 'button';
    if (controls.matches('.pw-controls')) controls.append(toggle);
    else controls.insertBefore(toggle, controls.lastElementChild);
    const panel = node('section', 'loupe-panel');
    panel.id = 'detail-loupe-' + (widgets.length + 1);
    panel.hidden = true;
    toggle.setAttribute('aria-controls', panel.id);
    if (isDialog) stage.parentElement.append(panel);
    else if (hero) shell.append(panel);
    else shell.after(panel);

    const info = node('div', 'loupe-info', panel);
    const hint = node('span', 'loupe-hint', info);
    const reset = node('button', 'loupe-reset', info);
    reset.type = 'button';
    const pair = node('div', 'loupe-pair', panel);
    const views = [left, right].map(image => {
      const figure = node('figure', 'loupe-view', pair);
      const canvas = node('canvas', 'loupe-crop', figure);
      canvas.setAttribute('aria-hidden', 'true');
      const caption = node('figcaption', 'loupe-method', figure);
      return {image, canvas, caption};
    });
    const box = node('div', 'loupe-box', stage);
    box.hidden = true;
    const marker = node('button', 'loupe-marker', box);
    marker.type = 'button';
    marker.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight Home');

    function ready() {
      return stage.getAttribute('aria-busy') !== 'true'
        && views.every(({image}) => image.hasAttribute('src') && image.complete && image.naturalWidth > 0);
    }
    function draw() {
      toggle.setAttribute('aria-expanded', String(group.open));
      toggle.textContent = localized('Inspect detail', '局部放大');
      toggle.setAttribute('aria-label', toggle.textContent);
      const loaded = ready();
      toggle.disabled = !loaded && !group.open;
      panel.hidden = !group.open;
      const shown = group.open && (!isDialog || shell.open);
      const frame = shown && loaded && imageRect(left);
      box.hidden = !frame;
      pair.hidden = !loaded;
      reset.hidden = !loaded;
      panel.setAttribute('aria-label', localized('Matched image details', '同一区域的放大对比'));
      hint.textContent = loaded ? localized(
        'Tap to inspect a detail. Drag the divider to compare, or focus the target and use the arrow keys to move it.',
        '点选图像局部，拖动分隔线比较两侧。聚焦定位点后，可用方向键调整位置。'
      ) : localized('Loading the two images…', '正在载入两张图像…');
      reset.textContent = localized('Center', '回到中心');
      reset.setAttribute('aria-label', localized('Return detail to image center', '将放大区域移回画面中心'));
      marker.setAttribute('aria-label', localized('Detail position. Use arrow keys to move; Home to center.',
        '放大区域定位点。方向键移动，Home 键居中。'));
      if (!frame) return;
      const halfX = Math.min(cropFraction, cropFraction * cropAspect * left.naturalHeight / left.naturalWidth) / 2;
      const halfY = halfX * left.naturalWidth / left.naturalHeight / cropAspect;
      const stageBox = stage.getBoundingClientRect();
      // Keep the selected rectangle within the visible source, including a cover-fitted hero.
      const minX = Math.max(0, (stageBox.left - frame.left) / frame.width);
      const minY = Math.max(0, (stageBox.top - frame.top) / frame.height);
      const maxX = Math.min(1, (stageBox.right - frame.left) / frame.width);
      const maxY = Math.min(1, (stageBox.bottom - frame.top) / frame.height);
      const x = clamp(group.x, minX + halfX, maxX - halfX);
      const y = clamp(group.y, minY + halfY, maxY - halfY);
      Object.assign(box.style, {
        left: (frame.left - stageBox.left + (x - halfX) * frame.width) + 'px',
        top: (frame.top - stageBox.top + (y - halfY) * frame.height) + 'px',
        width: (2 * halfX * frame.width) + 'px',
        height: (2 * halfY * frame.height) + 'px'
      });
      views.forEach(({image, caption, canvas}, i) => {
        const method = hero ? ['PUP', 'SplatQ'][i]
          : stage.querySelector(i ? '.pw-right-chip .pw-chip-name' : '.pw-left-chip .pw-chip-name')?.textContent;
        caption.textContent = method || image.alt;
        const cssWidth = canvas.getBoundingClientRect().width;
        if (!cssWidth) return;
        const width = Math.min(1280, Math.round(cssWidth * (window.devicePixelRatio || 1)));
        const height = Math.max(1, Math.round(width / cropAspect));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const w = image.naturalWidth, h = image.naturalHeight;
        ctx.drawImage(image, (x - halfX) * w, (y - halfY) * h,
          2 * halfX * w, 2 * halfY * h, 0, 0, width, height);
      });
    }

    let pendingFrame = 0;
    function schedule() {
      if (!pendingFrame) pendingFrame = requestAnimationFrame(() => { pendingFrame = 0; draw(); });
    }
    group.redraw.push(schedule);
    widgets.push(schedule);
    function sync() { group.redraw.forEach(refresh => refresh()); }
    function setPoint(x, y) { group.x = clamp(x, 0, 1); group.y = clamp(y, 0, 1); sync(); }
    function pointAt(event) {
      const frame = imageRect(left);
      if (!frame) return false;
      const x = (event.clientX - frame.left) / frame.width;
      const y = (event.clientY - frame.top) / frame.height;
      if (x < 0 || y < 0 || x > 1 || y > 1) return false;
      setPoint(x, y);
      return true;
    }
    toggle.addEventListener('click', () => {
      group.open = !group.open;
      sync();
      if (group.open) requestAnimationFrame(() => marker.focus({preventScroll: true}));
    });
    reset.addEventListener('click', () => setPoint(.5, .5));
    marker.addEventListener('click', event => {
      if (event.detail === 0) setPoint(.5, .5);
    });
    marker.addEventListener('keydown', event => {
      const delta = event.shiftKey ? .05 : .01;
      const move = {ArrowUp: [0,-delta], ArrowDown: [0,delta], ArrowLeft: [-delta,0], ArrowRight: [delta,0]}[event.key];
      if (event.key === 'Home') { event.preventDefault(); setPoint(.5, .5); }
      if (!move) return;
      event.preventDefault();
      // Start from the displayed center, even when the pointer last tapped an outermost pixel.
      const frame = imageRect(left), mark = box.getBoundingClientRect();
      if (frame) setPoint((mark.left + mark.width/2 - frame.left)/frame.width + move[0],
        (mark.top + mark.height/2 - frame.top)/frame.height + move[1]);
    });
    const range = stage.querySelector('input[type="range"]');
    let tap = null;
    // Observe the original slider. A drag retains its native behavior. On a stationary tap
    // the magnifier claims the point and restores the divider's previous position.
    stage.addEventListener('pointerdown', event => {
      if (group.open && ready() && event.button === 0 && event.isPrimary)
        tap = {id: event.pointerId, x: event.clientX, y: event.clientY, previous: range.value};
    }, {capture: true, passive: true});
    stage.addEventListener('pointermove', event => {
      if (tap?.id === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 6) tap = null;
    }, {passive: true});
    stage.addEventListener('pointerup', event => {
      const selection = tap;
      tap = null;
      if (selection?.id !== event.pointerId || Math.hypot(event.clientX - selection.x, event.clientY - selection.y) > 6) return;
      if (pointAt(event)) requestAnimationFrame(() => {
        if (range.value !== selection.previous) {
          range.value = selection.previous;
          range.dispatchEvent(new Event('input', {bubbles: true}));
        }
      });
    }, {passive: true});
    stage.addEventListener('pointercancel', () => { tap = null; });
    const watcher = new MutationObserver(schedule);
    watcher.observe(stage, {attributes: true, attributeFilter: ['aria-busy']});
    for (const {image} of views) {
      watcher.observe(image, {attributes: true, attributeFilter: ['src','alt']});
      image.addEventListener('load', schedule);
      image.addEventListener('error', schedule);
    }
    if (isDialog) watcher.observe(shell, {attributes: true, attributeFilter: ['open']});
    if (window.ResizeObserver) {
      const layout = new ResizeObserver(() => { if (group.open) schedule(); });
      layout.observe(stage);
      layout.observe(pair);
    } else window.addEventListener('resize', schedule);
    draw();
  }

  function init() {
    document.querySelectorAll(stageSelector).forEach(mount);
    // Enlarged paper-wipe dialogs are constructed on their first use.
    new MutationObserver(changes => {
      for (const change of changes) for (const added of change.addedNodes) {
        if (added.nodeType === 1 && added.matches('dialog.pw-dialog')) {
          const stage = added.querySelector('.pw-stage');
          if (stage) mount(stage);
        }
      }
    }).observe(document.body, {childList: true});
    document.addEventListener('site-language', () => widgets.forEach(refresh => refresh()));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once: true});
  else init();
})();
