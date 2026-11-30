(() => {
  'use strict';

function createPipelineScene(view) {
  const section = document.createElement('div');
  section.className = 'spx-pipeline';
  // Prefix paint-server IDs so the same scene can be mounted twice on one page.
  const uid = 'spx-paint-' + (createPipelineScene.instance = (createPipelineScene.instance || 0) + 1);
  const blocks = [
    {id: 'A', center: [96, 149], tone: '#3569af', shade: '#4e5895', body: '#6671b3', light: '#a39bd5', pale: '#e4c6ed'},
    {id: 'B', center: [217, 114], tone: '#cd9134', shade: '#af7945', body: '#d6a458', light: '#e5bc73', pale: '#ffd2ad'},
    {id: 'C', center: [338, 78], tone: '#16877c', shade: '#438665', body: '#63aa82', light: '#80c6a1', pale: '#b7ebd4'}
  ];
  // In this illustrative response model, A and C have orthogonal columns.
  // B uses six sampled view-pixel-channel rows with signed responses.
  const jacobian = [
    [.68,.58,.09,-.30,.13,.28], [.24,.30,.42,-.12,.17,-.18],
    [.10,.02,.30,.43,.38,-.34], [-.11,.17,.04,-.39,.51,.15],
    [.40,.22,-.15,-.21,.20,-.12], [.20,-.05,.31,.27,-.21,-.16]
  ];
  const gram = jacobian[0].map((_, i) =>
    jacobian[0].map((_, j) => jacobian.reduce((sum, row) => sum + row[i] * row[j], 0))
  );
  const diagonals = [
    [.98, 1.06, .89, .84, .80, .94],
    gram.map((row, i) => row[i]),
    [.85, .19, .21, .43, .28, .16]
  ];
  const matrices = diagonals.map((diagonal, block) => block === 1 ? gram :
    diagonal.map((score, row) => diagonal.map((_, column) => row === column ? score : 0))
  );
  const k = 9;
  const n = 18;
  const ranked = diagonals.flatMap((group, block) => group.map((score, index) => ({block, index, score})))
    .sort((a, b) => b.score - a.score);
  const raw = blocks.map((_, b) => ranked.slice(0, k).filter(item => item.block === b).length);
  const beta = 3;
  const pseudocount = 1;
  const weights = raw.map(count => 6 * Math.log1p(beta * (count + pseudocount) / (6 * k / n + pseudocount)));
  const total = weights.reduce((a, b) => a + b);
  const targets = weights.map(weight => k * weight / total);
  const quotas = targets.map(Math.floor);
  const fractions = targets.map((target, b) => ({b, fraction: target - quotas[b]}))
    .sort((a, b) => b.fraction - a.fraction);
  const remainder = k - quotas.reduce((a, b) => a + b);
  fractions.slice(0, remainder).forEach(({b}) => { quotas[b]++; });
  // Enumerate this six-variable teaching example. Production blocks use a QUBO solver.
  const keepMasks = diagonals.map((diag, b) => {
    let best = {mask: 0, cost: Infinity};
    for (let mask = 0; mask < 64; mask++) {
      const removed = diag.map((_, j) => ((mask >> j) & 1) === 0);
      if (removed.filter(Boolean).length !== 6 - quotas[b]) continue;
      let cost = 0;
      for (let i = 0; i < 6; i++) {
        if (!removed[i]) continue;
        for (let j = 0; j < 6; j++) {
          if (removed[j]) cost += matrices[b][i][j];
        }
      }
      if (cost < best.cost) best = {mask, cost};
    }
    return best.mask;
  });
  const subs = ['₁', '₂', '₃', '₄', '₅', '₆'];
  const retainedB = subs.flatMap((sub, i) => (keepMasks[1] & (1 << i)) ? ['B' + sub] : []);
  const keptB = retainedB.length;
  const removedB = subs.length - keptB;
  const steps = [
    {
      en: 'Partition', zh: '相似性分块',
      descriptionEn: 'Spatial proximity and appearance similarity group the pretrained Gaussians into size-limited blocks. The example has six Gaussians in each of three blocks.',
      descriptionZh: '根据空间邻近性和外观相似性，将预训练高斯划分为容量受限的局部块。此例中，三个块各含六个高斯。'
    },
    {
      en: 'Measure responses', zh: '计算渲染响应',
      descriptionEn: 'Differentiate sampled RGB values from multiple training views with respect to each Gaussian’s opacity multiplier. The response Gram matrix records individual effects on its diagonal and signed pairwise interactions off it.',
      descriptionZh: '对多个训练视角的采样像素，计算其 RGB 值相对于每个高斯不透明度乘子的导数。响应 Gram 矩阵的对角项表示单个高斯的影响，非对角项记录有符号的两两交互。'
    },
    {
      en: 'Allocate quotas', zh: '分配保留配额',
      descriptionEn: 'Global Top-K diagonal scores give initial block counts. Logarithmic smoothing and integer rounding redistribute the nine available places from ' + raw.join(', ') + ' to ' + quotas.join(', ') + '.',
      descriptionZh: '按全局对角分数取 Top-K，得到各块的初始保留数。经对数平滑与整数取整，本例的配额从 ' + raw.join('、') + ' 调整为 ' + quotas.join('、') + '，总保留数仍为九。'
    },
    {
      en: 'Select jointly', zh: '块内联合选择',
      descriptionEn: 'Use the full block matrix and its quota to choose which Gaussians survive. In block B, the subset {' + retainedB.join(', ') + '} minimizes the quadratic deletion cost at a quota of ' + keptB + '.',
      descriptionZh: '根据完整的块内响应矩阵和配额联合选择保留集合。B 块的配额为 ' + keptB + '，此时保留 ' + retainedB.join('、') + ' 的二次删除代价最低。'
    },
    {
      en: 'Refine survivors', zh: '微调保留高斯',
      descriptionEn: 'Optimize the surviving Gaussians’ attributes while keeping their count fixed. If another pruning round is scheduled, partition the updated scene and compute fresh responses.',
      descriptionZh: '保持高斯数量不变，优化保留高斯的属性。如果继续下一轮剪枝，则在更新后的场景上重新分块并计算渲染响应。'
    }
  ];
  function label(en, zh, cls = '') {
    // All strings are authored below. Keep bilingual content on leaf nodes.
    const escaped = s => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    return '<span class="' + cls + '" data-en="' + escaped(en) + '" data-zh="' + escaped(zh) + '">' +
      escaped(document.documentElement.lang.startsWith('zh') ? zh : en) + '</span>';
  }
  const svg = (vb, inside, cls = '', accessible = '') => '<svg class="' + cls + '" viewBox="' + vb + '" ' +
    (accessible || 'aria-hidden="true"') + ' focusable="false">' + inside + '</svg>';
  // Figure 2 uses distinct marker colors for the charts and softer, shaded
  // blue-violet, amber and mint primitives in the scene.
  const gradient = block => ['', '-v'].map((variant, j) =>
    '<radialGradient id="' + uid + block.id + variant + '" cx="' + (j ? 29 : 37) + '%" cy="27%" r="79%">' +
    '<stop offset="0" stop-color="' + block.pale + '"/><stop offset=".24" stop-color="' + block.light +
    '"/><stop offset=".54" stop-color="' + block.body + '"/><stop offset=".82" stop-color="' + block.shade +
    '"/><stop offset="1" stop-color="' + block.shade + '" stop-opacity=".24"/></radialGradient>').join('');
  // Positions and ellipses are schematic, not samples from a benchmark scene.
  const centers = [[-36,7],[-23,-12],[-2,-17],[23,-16],[31,7],[1,16]];
  const rotations = [-31, -62, 10, -45, -18, 16];
  const radii = [[23,9],[20,9],[23,10],[20,8],[22,10],[21,9]];
  const rings = [];
  const sceneShapes = blocks.map((block, b) => {
    const [cx, cy] = block.center;
    const dots = centers.map(([dx, dy], i) => {
      const x = cx + dx; const y = cy + dy;
      const keep = Boolean(keepMasks[b] & (1 << i));
      const offsetX = [3,-3,2,-2,4,3][i];
      const offsetY = [-2,2,-4,1,-3,2][i];
      const [rx, ry] = radii[(i + b) % 6];
      const translation = 'translate(' + x + ' ' + y + ')';
      const rotation = 'rotate(' + (rotations[i] + 5 * b) + ')';
      const motion = '--i:' + i + ';--dx:' + offsetX + 'px;--dy:' + offsetY + 'px;--twist:' + (i % 2 ? 9 : -12) + 'deg';
      const data = ' data-block="' + b + '" data-member="' + i + '"';
      const ringEllipse = ' rx="' + (rx + 2.2) + '" ry="' + (ry + 2.2) + '" fill="none" vector-effect="non-scaling-stroke"';
      // Keep rings above the scene and outside the low-opacity removal layer.
      rings.push('<g class="spx-ring"' + data + ' data-active="false" transform="' + translation + '">' +
        '<g class="spx-ring-motion' + (keep ? ' spx-ring-survivor' : '') + '" style="' + motion + '"><g transform="' + rotation + '">' +
        '<ellipse class="spx-ring-outer"' + ringEllipse + '/><ellipse class="spx-ring-inner"' + ringEllipse + '/></g></g></g>');
      return '<g class="spx-splat-button"' + data + ' role="button" tabindex="' + (b === 0 && i === 0 ? 0 : -1) +
        '" aria-label="' + block.id + subs[i] + '" aria-pressed="false" transform="' + translation + '">' +
        '<g class="spx-primitive ' + (keep ? 'spx-kept' : 'spx-cut') + '" style="' + motion + '">' +
        '<g transform="' + rotation + '"><ellipse rx="' + rx + '" ry="' + ry +
        '" fill="url(#' + uid + block.id + (i % 2 ? '-v' : '') + ')"/>' +
        '<ellipse class="spx-ghost-outline" rx="' + rx + '" ry="' + ry + '" fill="none" stroke="' +
        block.shade + '" stroke-width="1.2" stroke-dasharray="2.3 2.1"/>' +
        '<ellipse class="spx-hit-area" rx="' + (rx + 1) + '" ry="' + (ry + 2) + '" fill="transparent"/></g></g></g>';
    }).join('');
    const slots = Array.from({length: 6}, (_, i) =>
      '<rect x="' + (6 + i * 14) + '" y="23" width="11" height="4" rx="1.3" fill="' +
      (i < quotas[b] ? block.tone : '#dfe2d7') + '"/>').join('');
    const quotaCallout = '<g class="spx-local-quota" transform="translate(' + (cx - 47) + ' ' + (cy - 73) + ')">' +
      '<path d="M47 30v9" stroke="' + block.tone + '" stroke-width="1.6"/>' +
      '<rect width="94" height="32" rx="5" fill="#fffdf5" stroke="' + block.tone + '" stroke-width="1.2"/>' +
      '<text x="7" y="18" class="spx-quota-id" fill="' + block.shade + '">' + block.id + '</text>' +
      '<text x="56" y="18" text-anchor="middle" class="spx-quota-value">' + raw[b] + ' → ' + quotas[b] + '</text>' +
      slots + '</g>';
    return '<g class="spx-block spx-block-' + block.id + '" style="--tone:' + block.tone + '">' +
      '<ellipse class="spx-boundary" cx="' + cx + '" cy="' + cy + '" rx="65" ry="38" transform="rotate(-16 ' + cx + ' ' + cy +
      ')" fill="' + block.tone + '" fill-opacity=".035" stroke="' + block.tone + '" stroke-dasharray="4 4"/>' + dots +
      '<g class="spx-block-id" transform="translate(' + (cx - 35) + ' ' + (cy - 42) + ')"><rect x="-11" y="-11" width="22" height="21" rx="5" fill="#fffdf7" stroke="' +
      block.tone + '"/><text y="4" text-anchor="middle" style="font:bold 13px system-ui;fill:' + block.shade + '">' + block.id +
      '</text></g>' + quotaCallout + '</g>';
  }).join('');
  const floor = Array.from({length: 10}, (_, i) => '<path d="M' + (-180 + 54*i) + ' 210l380-135"/>').join('') +
    Array.from({length: 11}, (_, i) => '<path d="M' + (-260 + 62*i) + ' 70l245 137"/>').join('');
  const sampleOverlay = '<g class="spx-rays" fill="none" stroke="#a55536" stroke-width="1.3">' +
    '<path class="spx-sample-rays" stroke-dasharray="4 5"/>' +
    '<g fill="#f9f8ef"><path d="M38 48h14l8 5v7l-8 4H38zM367 165h14l8 5v7l-8 4h-14z"/>' +
    '<g class="spx-sample-pixels"><rect x="-12" y="-21" width="8" height="8"/><rect x="10" y="-11" width="8" height="8"/></g></g></g>';
  const sceneSVG = svg('0 0 440 218',
    '<defs>' + blocks.map(gradient).join('') + '<clipPath id="' + uid + '-floor"><path d="M5 172 306 63 438 109 135 216z"/></clipPath></defs>' +
    '<g stroke="#a5ab99" stroke-width=".7" opacity=".46" fill="none" clip-path="url(#' + uid + '-floor)">' + floor + '</g>' +
    sceneShapes + sampleOverlay + '<g class="spx-rings" aria-hidden="true">' + rings.join('') + '</g>',
    'spx-cloud', 'role="group" aria-labelledby="' + uid + '-pick-label"'
  );
  const dots = (v, cls, color) => '<span class="spx-dotline ' + cls + '">' + Array.from({length: 6}, (_, i) =>
    '<i aria-hidden="true" style="--i:' + i + ';--tone:' + color + '" class="' + (i < v ? 'spx-on' : '') + '"></i>').join('') + '</span>';
  const bigLabel = (key, block) => '<b class="spx-block-token" style="--tone:' + block.tone + '">' + key + '</b>';

  const partition = '<div class="spx-block-list">' + blocks.map(block =>
    '<div class="spx-group-row">' + bigLabel(block.id, block) + dots(6, 'spx-enter-dots', block.tone) + '<b>6</b></div>').join('') +
    '</div><div class="spx-footlabel">' + label('Disjoint blocks', '互不重叠的块') + '<span>n<sub>b</sub> ≤ M</span></div>';
  const axis = n => '<span class="spx-axis" aria-hidden="true">' + n + '</span>';
  const cells = axis('i/j') + subs.map((_,i) => axis(i+1)).join('') + gram.map((row,i) =>
    axis(i+1) + row.map((_,j) =>
      '<button type="button" class="spx-cell ' + (i === j ? 'spx-diag' : '') + '" data-row="' + i + '" data-col="' + j +
      '" style="--i:' + (i+j) + '" tabindex="' + (i === 0 && j === 0 ? 0 : -1) + '" aria-pressed="false"></button>'
    ).join('')).join('');
  function matrixSelector(cls, en, zh, choices, initial) {
    const placeholder = cls === 'spx-matrix-block' ? '' : '<option value="" disabled>—</option>';
    return '<label>' + label(en,zh) + '<select class="' + cls + '">' + placeholder + choices.map((choice,i) =>
      '<option value="' + i + '"' + (i === initial ? ' selected' : '') + '>' + choice + '</option>').join('') + '</select></label>';
  }
  const numbers = subs.map((_,i) => i+1);
  const matrixControls = '<div class="spx-matrix-inputs">' +
    matrixSelector('spx-matrix-block', 'Block', '块', blocks.map(b => b.id), 1) +
    matrixSelector('spx-matrix-row', 'Row i', '行 i', numbers, 0) +
    matrixSelector('spx-matrix-col', 'Column j', '列 j', numbers, 0) + '</div>';
  const response = '<div class="spx-response"><div class="spx-grid" role="group" aria-labelledby="' + uid + '-matrix-name">' +
    cells + '</div><div class="spx-matrix-key">' +
    '<strong>R<sub>b</sub> = J<sub>b</sub><sup>T</sup>J<sub>b</sub></strong><span class="spx-matrix-name" id="' + uid + '-matrix-name"></span>' +
    '<div><i class="spx-square spx-diag-key"></i>' + label('Diagonal score', '对角分数') + '</div>' +
    '<div><i class="spx-square spx-pos-key"></i>' + label('Positive interaction', '正交互') + '</div>' +
    '<div><i class="spx-square spx-neg-key"></i>' + label('Negative interaction', '负交互') + '</div></div></div>' +
    matrixControls + '<div class="spx-matrix-detail" aria-live="polite" aria-atomic="true"></div>';
  const budget = '<div class="spx-quotas"><span></span>' + label('Global Top-K','全局 Top-K') + label('Smoothed','平滑后') +
    blocks.map((b,i) => bigLabel(b.id,b) + '<span class="spx-count">' + dots(raw[i],'', '#89918b') + '<b>' + raw[i] + '</b></span>' +
      '<span class="spx-count">' + dots(quotas[i],'spx-enter-dots', b.tone) + '<b>' + quotas[i] + '</b></span>').join('') +
    '</div><div class="spx-footlabel">' + label('Total retention budget', '全局保留预算') + '<span>Σ K<sub>b</sub> = 9</span></div>';
  const selected = Array.from({length:6}, (_,i) => {
    const kept = Boolean(keepMasks[1] & (1<<i));
    return '<span class="spx-member ' + (kept ? 'spx-member-kept':'spx-member-removed') + '" style="--i:' + i + '">' +
      '<i class="spx-member-shape"></i><b>B' + subs[i] + '</b></span>';
  }).join('');
  const selectionPanel = '<div class="spx-members">' + selected + '</div><div class="spx-member-legend">' +
    '<div><i class="spx-square spx-amber-key"></i>' + label(keptB + ' kept', '保留 ' + keptB + ' 个') + '</div><div><i class="spx-square spx-cut-key"></i>' +
    label(removedB + ' removed', '删除 ' + removedB + ' 个') + '</div></div><div class="spx-footlabel">' + label('Block B quota','B 块配额') + '<span>K<sub>B</sub> = ' + quotas[1] + '</span></div>';
  const refine = '<div class="spx-refine">' + svg('0 0 200 116',
    '<path d="M16 89h168M83 11v93" stroke="#d6dacd" stroke-dasharray="3 4"/>' +
    '<g transform="translate(88 68) rotate(-24)"><ellipse rx="49" ry="22" stroke="#626d61" stroke-width="1.8" stroke-dasharray="4 3" fill="none"/></g>' +
    '<g class="spx-update-ellipse"><g transform="translate(106 50) rotate(-37)"><ellipse rx="56" ry="19" fill="url(#' + uid + 'B)"/>' +
    '</g></g>') +
    '<div class="spx-matrix-key"><div><i class="spx-square spx-cut-key"></i>' + label('Before refinement','微调前') + '</div>' +
    '<div><i class="spx-square spx-amber-key"></i>' + label('After refinement','微调后') + '</div></div></div>' +
    '<div class="spx-footlabel">' + label('Retained count', '保留数量') + '<span>9 → 9</span></div>';
  const titles = [
    ['Block membership','块内成员'],['Opacity-response matrix','不透明度响应矩阵'],['Block quotas','各块保留配额'],
    ['Joint selection in block B','B 块内联合选择'],['Refining one retained Gaussian','微调一个保留高斯']
  ];
  const visuals = [partition, response, budget, selectionPanel, refine];
  const allocation = '<div class="spx-allocation"><div class="spx-allocation-heading">' +
    label('Initial → smoothed quota','初始配额 → 平滑配额') + '<b>K = 9</b></div><div class="spx-allocation-ribbon">' +
    blocks.map((block,b) => '<span style="--tone:' + block.tone + ';--old:' + raw[b] + ';--new:' + quotas[b] + '">' +
      block.id + ' · ' + quotas[b] + '</span>').join('') + '</div></div>';
  const retentionLegend = '<div class="spx-retention-key"><span><i class="spx-solid-sample"></i>' +
    label('Retained', '保留') + '</span><span><i class="spx-ghost-sample"></i>' +
    label('Removed · reference outline', '已剪除 · 原位轮廓') + '</span></div>';
  const inspector = '<div class="spx-inspector"><div class="spx-inspector-tools"><label class="spx-inspector-label">' +
    '<span id="' + uid + '-pick-label">' + label('Inspect a Gaussian', '查看单个高斯') + '</span>' +
    '<select class="spx-gaussian-select"><option value="">—</option>' + blocks.map((block,b) =>
      '<optgroup label="' + block.id + '">' + subs.map((sub,i) =>
        '<option value="' + (6*b+i) + '">' + block.id + sub + '</option>').join('') + '</optgroup>').join('') +
    '</select></label><button type="button" class="spx-inspector-clear">' + label('Clear selection','清除选择') +
    '</button></div><div class="spx-inspector-readout" aria-live="polite" aria-atomic="true"></div></div>';
  section.innerHTML = '<div class="spx-scene"><div class="spx-fig-head">' + label('Illustrative scene','示例场景') +
    '<div class="spx-count-label"></div></div>' + sceneSVG +
    '<div class="spx-block-legend">' + blocks.map(b => '<span><i style="--tone:' + b.tone + '"></i>' + label('Block ' + b.id, b.id + ' 块') + '</span>').join('') +
    '</div>' + allocation + retentionLegend + inspector + '</div><div class="spx-readouts">' + visuals.map((v, i) =>
      '<div class="spx-readout" data-spx-panel="' + i + '" hidden><div class="spx-fig-head">' + label(titles[i][0],titles[i][1]) +
      '</div><div class="spx-body">' + v + '</div></div>').join('') + '</div>';
  view.replaceChildren(section);
  const panels = [...section.querySelectorAll('.spx-readout')];
  const count = section.querySelector('.spx-count-label');
  const splatButtons = [...section.querySelectorAll('.spx-splat-button')];
  const ringNodes = [...section.querySelectorAll('.spx-ring')];
  const cellButtons = [...section.querySelectorAll('.spx-cell')];
  const cloudBlocks = [...section.querySelectorAll('.spx-block')];
  const picker = section.querySelector('.spx-gaussian-select');
  const clear = section.querySelector('.spx-inspector-clear');
  const readout = section.querySelector('.spx-inspector-readout');
  const blockSelect = section.querySelector('.spx-matrix-block');
  const rowSelect = section.querySelector('.spx-matrix-row');
  const colSelect = section.querySelector('.spx-matrix-col');
  const matrixName = section.querySelector('.spx-matrix-name');
  const matrixDetail = section.querySelector('.spx-matrix-detail');
  const rayLines = section.querySelector('.spx-sample-rays');
  const rayPixels = section.querySelector('.spx-sample-pixels');
  const maxResponse = Math.max(...matrices.flat(2).map(Math.abs));
  let currentStep = 0;
  let matrixBlock = 1;
  let drawnBlock = -1;
  let selection = null;
  const gaussianId = (block, i) => blocks[block].id + subs[i];
  const signed = value => (value > 0 ? '+' : value < 0 ? '−' : '') + Math.abs(value).toFixed(4);
  function pauseForExploration() {
    view.dispatchEvent(new CustomEvent('method-explore', {bubbles: true, detail: {}}));
  }
  function drawMatrix() {
    if (drawnBlock === matrixBlock) return;
    drawnBlock = matrixBlock;
    const block = blocks[matrixBlock];
    matrixName.innerHTML = label('Block ' + block.id + ' · 6 × 6', block.id + ' 块 · 6 × 6');
    cellButtons.forEach((button, index) => {
      const i = Math.floor(index / 6), j = index % 6;
      const value = matrices[matrixBlock][i][j];
      const level = Math.round(20 + 76 * Math.abs(value) / maxResponse);
      const hue = value > 0 ? '#4f796d' : '#bb7756';
      button.style.setProperty('--cell', value === 0 ? '#efeee5' : 'color-mix(in srgb,' + hue + ' ' + level + '%,#fbfaf4)');
      button.setAttribute('title', 'R' + subs[i] + subs[j] + ' = ' + value.toFixed(4));
      button.setAttribute('aria-label', gaussianId(matrixBlock,i) + ' × ' + gaussianId(matrixBlock,j) + ' = ' + signed(value));
    });
    cloudBlocks.forEach((node,b) => node.classList.toggle('spx-measured', b === matrixBlock));
    const [cx,cy] = block.center;
    const a = (cx-8) + ' ' + (cy-17), b = (cx+14) + ' ' + (cy-7);
    rayLines.setAttribute('d', 'M57 55L' + a + 'M57 55L' + b + 'M367 171L' + a + 'M367 171L' + b);
    rayPixels.setAttribute('transform', 'translate(' + cx + ' ' + cy + ')');
  }
  function statusOf(b,i) {
    if (currentStep === 0) return label('Assigned to this block', '已分入此块');
    if (currentStep === 1) return label('Opacity response measured', '已计算不透明度响应');
    if (currentStep === 2) return label('Block quota · ' + quotas[b] + ' of 6', '块保留配额 · 6 个中保留 ' + quotas[b] + ' 个');
    const kept = Boolean(keepMasks[b] & (1 << i));
    if (!kept) return label('Pruned · reference outline', '已剪除 · 保留原位轮廓');
    return currentStep === 3 ? label('Retained by joint selection', '联合选择后保留') : label('Retained and refined', '已保留并微调');
  }
  function describeGaussian(b,i) {
    return '<div class="spx-record"><span class="spx-record-id">' + gaussianId(b,i) + '</span>' +
      label('Block ' + blocks[b].id, blocks[b].id + ' 块') + '<span class="spx-diagonal-value">' +
      label('Diagonal score', '对角分数') + ' <strong>' + diagonals[b][i].toFixed(4) + '</strong></span>' +
      '<span class="spx-stage-status">' + statusOf(b,i) + '</span></div>';
  }
  function updateInspector() {
    drawMatrix();
    const first = selection ? 6 * matrixBlock + selection.row : -1;
    const second = selection ? 6 * matrixBlock + selection.col : -1;
    const chosenCell = selection ? 6 * selection.row + selection.col : -1;
    splatButtons.forEach((button, id) => {
      const active = id === first || id === second;
      button.setAttribute('tabindex', id === (first < 0 ? 0 : first) ? '0' : '-1');
      button.setAttribute('aria-pressed', String(active));
      ringNodes[id].setAttribute('data-active', String(active));
      ringNodes[id].setAttribute('data-secondary', String(active && id !== first));
    });
    cellButtons.forEach((button,id) => {
      button.setAttribute('tabindex', id === (chosenCell < 0 ? 0 : chosenCell) ? '0' : '-1');
      button.setAttribute('aria-pressed', String(id === chosenCell));
    });
    picker.value = first >= 0 && first === second ? String(first) : '';
    blockSelect.value = String(matrixBlock);
    rowSelect.value = selection ? String(selection.row) : '';
    colSelect.value = selection ? String(selection.col) : '';
    clear.setAttribute('aria-disabled', String(!selection));
    if (!selection) {
      readout.innerHTML = label('Select a Gaussian in the scene or choose its ID.', '点击场景中的高斯，或从菜单选择其编号。');
      matrixDetail.innerHTML = label('Select a matrix entry to inspect its value and corresponding Gaussians.',
        '点击矩阵单元格，可查看该项的数值及对应高斯。');
      return;
    }
    const {row,col} = selection;
    readout.innerHTML = describeGaussian(matrixBlock,row) + (row === col ? '' : describeGaussian(matrixBlock,col));
    const value = matrices[matrixBlock][row][col];
    let meaning;
    if (row === col) meaning = label('Self-response · squared norm', '自身响应 · 平方范数');
    else if (value > 0) meaning = label('Positive interaction · reinforcing responses', '正交互 · 响应相互增强');
    else if (value < 0) meaning = label('Negative interaction · partial cancellation', '负交互 · 响应部分抵消');
    else meaning = label('Zero interaction · orthogonal responses', '零交互 · 响应正交');
    matrixDetail.innerHTML = '<strong>' + gaussianId(matrixBlock,row) + ' × ' + gaussianId(matrixBlock,col) +
      '</strong><span class="spx-entry-value">R' + subs[row] + subs[col] + ' = ' + signed(value) + '</span>' + meaning;
  }
  function choose(b,row,col) {
    if (![b,row,col].every(Number.isInteger) || !matrices[b]?.[row] || col < 0 || col >= 6) return;
    matrixBlock = b;
    selection = {row, col};
    updateInspector();
    pauseForExploration();
  }
  function reset() {
    matrixBlock = 1;
    selection = null;
    updateInspector();
    pauseForExploration();
  }
  // The diagram and matrix each have one tab stop. Arrow keys inspect
  // neighboring items, while the native selects also work on small touchscreens.
  function navigate(event, row, col, rows, activate) {
    const keys = {
      ArrowLeft: [row,Math.max(0,col-1)], ArrowRight: [row,Math.min(5,col+1)],
      ArrowUp: [Math.max(0,row-1),col], ArrowDown: [Math.min(rows-1,row+1),col],
      Home: [event.ctrlKey ? 0 : row,0], End: [event.ctrlKey ? rows-1 : row,5]
    };
    if (!Object.hasOwn(keys,event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    activate(...keys[event.key]);
  }
  splatButtons.forEach((button,id) => {
    const b = Math.floor(id/6), i = id%6;
    button.addEventListener('click', () => choose(b,i,i));
    button.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault(); event.stopPropagation(); choose(b,i,i); return;
      }
      navigate(event,b,i,3,(block,member) => {
        choose(block,member,member);
        splatButtons[6*block+member].focus({preventScroll:true});
      });
    });
  });
  cellButtons.forEach((button,id) => {
    const i = Math.floor(id/6), j = id%6;
    button.addEventListener('click', () => choose(matrixBlock,i,j));
    button.addEventListener('keydown', event => navigate(event,i,j,6,(row,col) => {
      choose(matrixBlock,row,col);
      cellButtons[6*row+col].focus({preventScroll:true});
    }));
  });
  for (const select of [picker,blockSelect,rowSelect,colSelect]) {
    select.addEventListener('focus', pauseForExploration);
  }
  picker.addEventListener('change', () => {
    if (picker.value === '') { reset(); return; }
    const n = Number(picker.value);
    choose(Math.floor(n/6),n%6,n%6);
  });
  blockSelect.addEventListener('change', () => choose(Number(blockSelect.value), selection?.row ?? 0, selection?.col ?? 0));
  rowSelect.addEventListener('change', () => choose(matrixBlock,Number(rowSelect.value),selection?.col ?? Number(rowSelect.value)));
  colSelect.addEventListener('change', () => choose(matrixBlock,selection?.row ?? Number(colSelect.value),Number(colSelect.value)));
  clear.addEventListener('click', () => { if (selection) reset(); });
  section.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !selection || event.target.matches('select')) return;
    event.preventDefault();
    event.stopPropagation();
    reset();
  });
  function setStep(value) {
    const index = Number.isFinite(value) ? Math.max(0, Math.min(4, Math.trunc(value))) : 0;
    currentStep = index;
    section.dataset.step = String(index);
    panels.forEach((panel,i) => { panel.hidden = i !== index; });
    const totals = [
      ['18 Gaussians', '18 个高斯'], ['18 Gaussians', '18 个高斯'],
      ['9 places to allocate', '分配 9 个保留名额'], ['9 retained', '保留 9 个'], ['9 retained', '保留 9 个']
    ];
    count.innerHTML = label(...totals[index]);
    updateInspector();
  }
  setStep(0);
  return {steps, setStep};
}


function createQuotaScene(view) {
  const ns = 'http://www.w3.org/2000/svg';
  const root = document.createElement('div');
  root.className = 'quota-motion';
  view.append(root);

  function svg(tag, attributes, parent) {
    const el = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    parent.append(el);
    return el;
  }
  function translated(el, en, zh) {
    el.dataset.en = en;
    el.dataset.zh = zh;
    el.textContent = document.documentElement.lang.startsWith('zh') ? zh : en;
    return el;
  }

  const drawing = svg('svg', {
    class: 'quota-motion__space', viewBox: '0 0 530 193',
    'aria-hidden': 'true', focusable: 'false',
  }, root);
  const defs = svg('defs', {}, drawing);
  const uid = 'quota-splat-' + (document.querySelectorAll('.quota-motion').length);
  const blocks = [
    {
      id: 'a', name: 'A', color: '#3569af', ink: '#ffffff',
      tones: ['#f5c4e8','#9d9cdb','#5767ab','#354d7e'],
      order: [0,4,8,3,6,10,11,5,7,9,2,12,13,14,1],
      scores: [.99,.96,.94,.92,.90,.87,.85,.82,.80,.78,.66,.56,.43,.29,.13],
      label: [148, 26], leader: 'M148 49 151 67',
      marks: [
        [113,123,17,8,19], [129,114,20,10,-33], [153,128,22,10,13],
        [138,90,18,9,32], [161,106,23,12,-61], [172,82,18,10,-31],
        [181,117,21,10,-13], [195,95,18,8,28], [199,77,16,9,-19],
        [119,99,17,8,54], [144,132,18,8,-36], [176,98,19,11,27],
        [156,86,17,8,-45], [187,85,14,7,36], [164,126,21,8,-22],
      ],
    },
    {
      id: 'b', name: 'B', color: '#cd9134', ink: '#30220a',
      tones: ['#ffbdad','#efc66e','#c49350','#886939'],
      order: [0,5,3,6,2,10,7,4,9,1,8],
      scores: [.93,.84,.77,.72,.69,.63,.59,.49,.38,.24,.12],
      label: [275, 17], leader: 'M275 39 279 59',
      marks: [
        [240,100,17,8,29], [253,86,18,8,-36], [271,103,17,7,14],
        [278,80,17,8,-42], [290,68,14,7,24], [307,82,16,7,-24],
        [258,99,17,6,-18], [282,94,18,8,27], [265,78,14,7,-19],
        [296,91,15,6,-32], [284,75,13,5,42],
      ],
    },
    {
      id: 'c', name: 'C', color: '#16877c', ink: '#010806',
      tones: ['#aae5d3','#76c4b0','#5a9d78','#49784f'],
      order: [1,8,5,0,2,7,6,4,3,9,10],
      scores: [.75,.71,.64,.61,.57,.52,.46,.39,.32,.21,.11],
      label: [390, 10], leader: 'M390 31 392 47',
      marks: [
        [346,82,14,7,23], [357,73,15,7,-33], [371,79,14,7,14],
        [378,66,13,6,30], [391,57,13,6,-28], [402,69,13,5,-41],
        [362,84,12,5,-14], [385,76,14,6,-30], [402,59,12,5,32],
        [369,61,11,5,22], [419,54,11,5,-32],
      ],
    },
  ];

  // Fixed scores illustrate the source drawing's unnumbered bars. The paper uses β=3 and εₐ=1.
  const defaults = {budget:12, beta:3};
  const capacities = blocks.map(block => block.marks.length);
  const totalCount = capacities.reduce((sum, n) => sum + n, 0);
  const ordered = [];
  let offset = 0;
  blocks.forEach((block, i) => {
    block.scores.forEach((score, rank) => ordered.push({score, block:i, index:offset + block.order[rank]}));
    offset += block.marks.length;
  });
  ordered.sort((a, b) => b.score - a.score || a.index - b.index);

  function allocate(k, beta) {
    const global = capacities.map(() => 0);
    for (const entry of ordered.slice(0, k)) global[entry.block]++;
    if (k === 0 || k === totalCount) return {global, raw:global.slice(), smoothed:global.slice()};
    const pseudocount = 1;
    const weights = capacities.map((n, i) => {
      const ratio = (global[i] + pseudocount) / (k / totalCount * n + pseudocount);
      return n * Math.log1p(beta * ratio);
    });
    const weightSum = weights.reduce((sum, w) => sum + w, 0);
    const raw = weights.map((w, i) => Math.min(capacities[i], k * w / weightSum));
    const smoothed = raw.map(Math.floor);
    let missing = k - smoothed.reduce((sum, count) => sum + count, 0);
    // Recompute residuals after every pass, including when a capacity cap creates an extra deficit.
    while (missing > 0) {
      const eligible = raw.map((q, i) => ({i, residual:q - smoothed[i]}))
        .filter(({i}) => smoothed[i] < capacities[i])
        .sort((a, b) => b.residual - a.residual || a.i - b.i);
      for (const {i} of eligible.slice(0, missing)) {
        smoothed[i]++;
        missing--;
      }
    }
    return {global, raw, smoothed};
  }

  const steps = [
    {en:'Scene blocks', zh:'空间分块'},
    {en:'Global Top-K', zh:'全局 Top-K'},
    {en:'SplatQ quotas', zh:'SplatQ 配额'},
  ];

  for (const block of blocks) {
    const grad = svg('radialGradient', {id: uid + '-' + block.id, cx: '37%', cy: '32%', r: '73%'}, defs);
    for (const [offset, color, opacity] of [
      ['0%', block.tones[0], 1], ['34%', block.tones[1], 1], ['69%', block.tones[2], 1],
      ['91%', block.tones[3], .9], ['100%', block.tones[3], .13],
    ]) svg('stop', {offset, 'stop-color': color, 'stop-opacity': opacity}, grad);
  }

  // The diagram depicts one continuous scene. No Gaussian moves when its block quota changes.
  svg('path', {d:'M57 150 423 43 459 79 102 168Z', class:'quota-motion__ground'}, drawing);
  svg('path', {d:'M63 149 425 45 M80 158 442 63 M103 167 457 78', class:'quota-motion__guide'}, drawing);
  svg('path', {d:'M205 104 231 133 M323 72 349 103', class:'quota-motion__partition'}, drawing);

  for (const block of blocks) {
    const cloud = svg('g', {class:'quota-motion__cloud', 'data-block':block.id}, drawing);
    block.splats = [];
    // Illustrative places form nested subsets. Paint the stable foreground places last.
    for (let rank = block.order.length - 1; rank >= 0; rank--) {
      const mark = block.order[rank];
      const [cx,cy,rx,ry,angle] = block.marks[mark];
      block.splats[rank] = svg('ellipse', {cx, cy, rx, ry, class:'quota-motion__splat',
        'data-mark':block.id + (mark + 1), 'data-example-score':block.scores[rank], transform:'rotate(' + angle + ' ' + cx + ' ' + cy + ')',
        fill:'url(#' + uid + '-' + block.id + ')'}, cloud);
    }
    svg('path',{d:block.leader,class:'quota-motion__leader'},drawing);
    const [x,y] = block.label;
    svg('circle',{cx:x,cy:y+7,r:13,fill:block.color},drawing);
    const text = svg('text',{x,y:y+8,class:'quota-motion__block-letter',fill:block.ink},drawing);
    text.textContent = block.name;
  }

  const camera = svg('g', {class:'quota-motion__camera', transform:'translate(33 158) rotate(-19)'}, drawing);
  svg('rect',{x:-10,y:-7,width:18,height:14,rx:2},camera);
  svg('path',{d:'M8 -3 16 -7 16 7 8 3Z'},camera);
  svg('circle',{cx:-2,cy:0,r:3},camera);
  svg('path',{d:'M56 157 94 143',class:'quota-motion__sight'},drawing);
  translated(svg('text',{x:18,y:185,class:'quota-motion__depth'},drawing),'Near','近处');
  svg('path',{d:'M421 92 472 76 M464 75 472 76 467 83',class:'quota-motion__sight'},drawing);
  translated(svg('text',{x:477,y:82,class:'quota-motion__depth'},drawing),'Far','远处');
  const key = svg('g', {class:'quota-motion__status-key'}, drawing);
  blocks.forEach((block,i) => svg('circle',{cx:198+i*9,cy:174,r:4.8,fill:block.color},key));
  translated(svg('text',{x:228,y:180,class:'quota-motion__key-label'},key),'Within quota','配额内');
  svg('circle',{cx:362,cy:174,r:5,fill:'#b6b6af'},key);
  translated(svg('text',{x:375,y:180,class:'quota-motion__key-label'},key),'Outside quota','配额外');

  const budget = document.createElement('div');
  budget.className = 'quota-motion__budget';
  const title = document.createElement('div');
  title.className = 'quota-motion__budget-title';
  const label = document.createElement('span');
  const total = document.createElement('span');
  total.className = 'quota-motion__total';
  title.append(label,total);
  const band = document.createElement('div');
  band.className = 'quota-motion__band';
  band.setAttribute('aria-hidden','true');
  const fills = blocks.map(({id, color, ink}) => {
    const fill = document.createElement('span');
    fill.className = 'quota-motion__share quota-motion__share--' + id;
    fill.style.setProperty('--region-color', color);
    fill.style.setProperty('--region-ink', ink);
    band.append(fill);
    return fill;
  });
  const initial = document.createElement('span');
  initial.className = 'quota-motion__unassigned';
  translated(initial, 'Unassigned', '待分配');
  band.append(initial);
  const comparison = document.createElement('div');
  comparison.className = 'quota-motion__comparison';
  const comparisonLabel = document.createElement('span');
  comparison.append(comparisonLabel);
  const differences = blocks.map(block => {
    const cell = document.createElement('span');
    cell.className = 'quota-motion__counts';
    cell.style.setProperty('--region-color',block.color);
    comparison.append(cell);
    return cell;
  });
  budget.append(title,band,comparison);
  root.append(budget);

  const controls = document.createElement('div');
  controls.className = 'quota-motion__controls';
  function makeRange(name, en, zh, min, max, step) {
    const field = document.createElement('div');
    field.className = 'quota-motion__field';
    const caption = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'range';
    input.dataset.quotaControl = name;
    input.id = uid + '-' + name;
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = defaults[name];
    caption.htmlFor = input.id;
    translated(caption,en,zh);
    const output = document.createElement('output');
    output.setAttribute('for',input.id);
    output.setAttribute('aria-live','off');
    field.append(caption,output,input);
    controls.append(field);
    return {input,output};
  }
  const budgetControl = makeRange('budget','Budget K','保留预算 K',0,totalCount,1);
  const betaControl = makeRange('beta','Smoothing β','平滑强度 β',0.25,8,0.25);
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'quota-motion__reset';
  translated(reset,'Reset','重置');
  controls.append(reset);
  root.append(controls);

  const labels = [['Retention budget','保留预算'],['Global Top-K','全局 Top-K'],['Smoothed block quotas','平滑后的块配额']];
  let k, beta, allocation;
  function recompute() {
    k = Number(budgetControl.input.value);
    beta = Number(betaControl.input.value);
    allocation = allocate(k,beta);
    const {global,raw,smoothed} = allocation;
    budgetControl.output.textContent = k;
    betaControl.output.textContent = beta;
    translated(total,`K = ${k} / ${totalCount}`,`K = ${k} / ${totalCount}`);
    steps[0].descriptionEn = `Each of the ${totalCount} Gaussians has a fixed example response score. Set K to choose how many places to retain across near block A, middle block B and far block C.`;
    steps[0].descriptionZh = `${totalCount} 个高斯各有一个固定的示例响应得分。调整 K 可改变从近处 A 块到远处 C 块的总保留名额。`;
    steps[1].descriptionEn = `The top ${k} Gaussians by example response score give ${global[0]} places in A, ${global[1]} in B and ${global[2]} in C. This initial count depends only on K.`;
    steps[1].descriptionZh = `按示例响应得分排序后，前 ${k} 个高斯中，A 块有 ${global[0]} 个，B 块有 ${global[1]} 个，C 块有 ${global[2]} 个。初始配额只由 K 决定。`;
    if (k === 0 || k === totalCount) {
      steps[2].descriptionEn = k === 0 ? 'With K = 0 every quota is zero. All Gaussians are outside the budget at any smoothing strength.' :
        `With K = ${totalCount} every Gaussian fits. All three blocks retain their full capacity at any smoothing strength.`;
      steps[2].descriptionZh = k === 0 ? 'K 为 0 时，所有块的配额都为零。无论如何调整平滑强度，都没有保留名额。' :
        `K 为 ${totalCount} 时，所有高斯都能保留。无论如何调整平滑强度，三个块的配额都等于各自容量。`;
    } else {
      const targets = raw.map(value => value.toFixed(2));
      steps[2].descriptionEn = `At β = ${beta}, the A/B/C quota targets are ${targets.join(' / ')}. Rounding gives ${smoothed.join(' / ')} places. Color illustrates one way to fill them. Joint selection chooses the actual Gaussians.`;
      steps[2].descriptionZh = `β 为 ${beta} 时，A、B、C 的目标配额分别为 ${targets.join('、')}，取整后为 ${smoothed.join('、')}。彩色高斯示意名额的一种分布，具体保留个体由后续联合选择确定。`;
    }
  }
  function setStep(index) {
    if (!Number.isInteger(index) || index < 0 || index >= steps.length) return;
    root.dataset.step = String(index);
    root.dataset.empty = String(k === 0);
    translated(label,...labels[index]);
    if (index === 0) translated(comparisonLabel,'Block capacity','块容量');
    else translated(comparisonLabel,'Global → SplatQ','全局 → SplatQ');
    translated(initial, index === 0 ? 'Unassigned' : '0 retained', index === 0 ? '待分配' : '保留数为 0');
    const counts = index === 1 ? allocation.global : allocation.smoothed;
    fills.forEach((fill, i) => {
      const block = blocks[i];
      const count = index === 0 ? 0 : counts[i];
      fill.textContent = block.name + ' ' + count;
      const fraction = k ? count / k : 0;
      fill.style.width = (fraction * 100) + '%';
      fill.classList.toggle('quota-motion__share--visible', count > 0);
      fill.classList.toggle('quota-motion__share--narrow', fraction < .11);
      differences[i].textContent = block.name + ' ' + (index === 0 ? capacities[i] : allocation.global[i] + '→' + allocation.smoothed[i]);
      block.splats.forEach((splat, rank) => {
        splat.dataset.kept = index === 0 ? 'unassigned' : String(rank < count);
      });
    });
  }
  function explore() {
    setStep(2);
    view.dispatchEvent(new CustomEvent('method-explore',{bubbles:true,detail:{step:2}}));
  }
  controls.addEventListener('pointerdown', explore);
  controls.addEventListener('keydown', event => {
    if (['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End','PageDown','PageUp','Enter',' '].includes(event.key)) explore();
  });
  controls.addEventListener('input', () => {
    recompute();
    explore();
  });
  reset.addEventListener('click', () => {
    budgetControl.input.value = defaults.budget;
    betaControl.input.value = defaults.beta;
    recompute();
    explore();
  });
  recompute();
  setStep(0);
  return {steps, setStep};
}


function createPairScene(view) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const steps = [
    {
      en: 'Rank individually', zh: '独立评分',
      descriptionEn: 'Keep two of the four Gaussians. Independent ranking removes A and B, the two lowest individual scores. Their diagonal terms sum to 2.1.',
      descriptionZh: '四个高斯中保留两个。按独立分数排序会删除分数最低的 A 和 B，两者的对角项之和为 2.1。'
    },
    {
      en: 'Include interactions', zh: '计入交互',
      descriptionEn: 'Each edge shows the contribution from removing its two endpoints together. The A–B interaction adds 2.0, raising the estimated cost of deleting A and B to 4.1.',
      descriptionZh: '每条边表示同时删除两端高斯时的交互贡献。A 与 B 的交互贡献为 +2.0，计入后，这对高斯的联合删除代价升至 4.1。'
    },
    {
      en: 'Select jointly', zh: '联合选择',
      descriptionEn: 'The A–C interaction contributes −0.5. Among all six possible deletion pairs, A and C have the lowest joint cost, 1.9. B and D are retained.',
      descriptionZh: 'A 与 C 的交互贡献为 −0.5。在六种删除组合中，同时删除 A 和 C 的联合代价最低，为 1.9。最终保留 B 和 D。'
    }
  ];
  function svg(tag, attributes, content) {
    const el = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attributes || {})) el.setAttribute(name, value);
    if (content !== undefined) el.textContent = content;
    return el;
  }
  function html(tag, className, parent) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    parent.append(el);
    return el;
  }
  function localize(el, en, zh) {
    el.setAttribute('data-en', en);
    el.setAttribute('data-zh', zh);
    el.textContent = document.documentElement.lang.startsWith('zh') ? zh : en;
    return el;
  }
  function word(en, zh) {
    return document.documentElement.lang.startsWith('zh') ? zh : en;
  }

  view.classList.add('mp-pair-view');
  const canvas = html('div', 'mp-pair-canvas', view);
  const plot = html('div', 'mp-pair-plot', canvas);
  localize(html('span', 'mp-pair-kicker', plot), 'Individual deletion scores', '单个高斯的删除分数');
  const graph = svg('svg', {viewBox: '0 0 235 181', class: 'mp-pair-graph', role: 'group'});
  const title = localize(svg('title'), 'Four Gaussians in a single block', '同一块内的四个高斯');
  const desc = svg('desc');
  graph.append(title, desc);
  plot.append(graph);
  const key = html('div', 'mp-pair-key', plot);
  const keyLabels = {};
  let removedKeyMark;
  for (const [status, en, zh] of [['kept', 'Kept', '保留'], ['removed', 'Removed', '删除']]) {
    const item = html('span', 'mp-pair-key-item', key);
    const marker = html('i', 'mp-pair-key-' + status, item);
    marker.setAttribute('aria-hidden', 'true');
    if (status === 'removed') removedKeyMark = marker;
    keyLabels[status] = localize(html('span', '', item), en, zh);
  }

  const nodes = {
    A: {x: 45, y: 36, score: '1.0'},
    B: {x: 45, y: 145, score: '1.1'},
    C: {x: 188, y: 36, score: '1.4'},
    D: {x: 188, y: 145, score: '1.8'}
  };
  // These are the full pair contributions in the source illustration (2 × R_ij).
  const edges = [
    ['AB', '+2.0', 45, 91], ['AC', '−0.5', 117, 36],
    ['AD', '+0.4', 88, 68], ['BC', '+0.6', 147, 67],
    ['BD', '+0.2', 117, 145], ['CD', '+0.3', 188, 91]
  ];
  const pairs = edges.map(([key, rawEffect]) => {
    const [first, second] = [...key].map(node => nodes[node].score);
    const effect = Math.round(10 * Number(rawEffect.replace('−', '-')));
    const diagonal = Math.round(10 * Number(first)) + Math.round(10 * Number(second));
    const equation = first + ' + ' + second + (effect < 0 ? ' − ' : ' + ') + (Math.abs(effect) / 10).toFixed(1);
    return {key, effect: rawEffect, diagonal, total: diagonal + effect, equation};
  }).sort((a, b) => a.total - b.total || a.key.localeCompare(b.key));
  const minimum = pairs[0];
  const format = tenths => (tenths / 10).toFixed(1);
  const letters = key => [...key].join(' + ');
  const linesLayer = svg('g', {class: 'mp-pair-edges'});
  const labelsLayer = svg('g', {class: 'mp-pair-edge-values'});
  graph.append(linesLayer, labelsLayer);
  const edgeElements = edges.map(([key, amount, x, y]) => {
    const start = nodes[key[0]], end = nodes[key[1]];
    const line = svg('line', {class: 'mp-pair-edge', x1: start.x, y1: start.y, x2: end.x, y2: end.y});
    const label = svg('g', {class: 'mp-pair-edge-value', transform: 'translate(' + x + ' ' + y + ')'});
    label.append(svg('rect', {x: -18.5, y: -9.5, width: 37, height: 19, rx: 2}),
      svg('text', {x: 0, y: 5.3, 'text-anchor': 'middle'}, amount));
    linesLayer.append(line);
    labelsLayer.append(label);
    return {key, line, label};
  });
  const nodeElements = Object.entries(nodes).map(([key, point]) => {
    const g = svg('g', {class: 'mp-pair-node', role: 'button', tabindex: 0, focusable: 'true',
      'data-node': key, transform: 'translate(' + point.x + ' ' + point.y + ')'});
    g.append(svg('circle', {class: 'mp-pair-hit', r: 29}));
    const stamp = svg('g', {class: 'mp-pair-cross', transform: 'translate(17 -17)'});
    stamp.append(svg('circle', {r: 7.2}), svg('path', {d:'M-2.8,-2.8L2.8,2.8M2.8,-2.8L-2.8,2.8'}));
    g.append(svg('circle', {class: 'mp-pair-node-disc', r: 23}),
      svg('text', {class: 'mp-pair-letter', y: -1, 'text-anchor': 'middle'}, key),
      svg('text', {class: 'mp-pair-score', y: 15, 'text-anchor': 'middle'}, point.score), stamp);
    graph.append(g);
    g.addEventListener('click', () => chooseNode(key));
    g.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) chooseNode(key);
      } else if (event.key === 'Escape' && manual !== null) {
        event.preventDefault();
        returnToExample();
      }
    });
    return {key, g};
  });
  const ledger = html('div', 'mp-pair-ledger', canvas);
  localize(html('span', 'mp-pair-kicker', ledger), 'Pair to remove', '删除组合');
  const pair = html('span', 'mp-pair-chosen', ledger);
  const label = html('span', 'mp-pair-kicker mp-pair-cost-kind', ledger);
  const costModel = html('span', 'mp-pair-cost-model', ledger);
  costModel.textContent = 'Dᵢ + Dⱼ + 2Rᵢⱼ';
  const formula = html('span', 'mp-pair-calculation', ledger);
  const total = html('strong', 'mp-pair-total', ledger);
  const comparison = html('span', 'mp-pair-gap', ledger);
  const lab = html('div', 'mp-pair-lab', view);
  const hint = html('p', 'mp-pair-hint', lab);
  const announcement = html('span', 'mp-pair-sr-status', lab);
  announcement.setAttribute('role', 'status');
  announcement.setAttribute('aria-atomic', 'true');
  const actions = html('div', 'mp-pair-actions', lab);
  const clear = localize(html('button', 'mp-pair-clear', actions), 'Clear selection', '清除选择');
  const back = localize(html('button', 'mp-pair-back', actions), 'Return to example', '返回演示');
  clear.type = back.type = 'button';
  const details = html('details', 'mp-pair-ranking', lab);
  localize(html('summary', '', details), 'Compare all six pairs', '比较全部六种组合');
  const table = html('table', '', details);
  localize(html('caption', '', table), 'Select a pair, ranked by joint cost', '按联合代价排序，点选一组查看');
  const heading = html('tr', '', html('thead', '', table));
  for (const [en, zh] of [['Pair', '组合'], ['Diagonal sum', '对角项之和'], ['Pair effect', '交互贡献'], ['Joint cost', '联合代价']]) {
    localize(html('th', '', heading), en, zh).scope = 'col';
  }
  const tbody = html('tbody', '', table);
  const rankButtons = pairs.map(entry => {
    const row = html('tr', '', tbody);
    const rowHeader = html('th', '', row);
    rowHeader.scope = 'row';
    const button = html('button', 'mp-pair-rank-button', rowHeader);
    button.type = 'button';
    button.setAttribute('data-pair', entry.key);
    button.textContent = letters(entry.key);
    html('td', '', row).textContent = format(entry.diagonal);
    html('td', '', row).textContent = entry.effect;
    html('td', '', row).textContent = format(entry.total);
    row.addEventListener('click', () => explore([...entry.key]));
    return {entry, button, row};
  });
  const frames = [
    {pair: 'AB', kind: ['Diagonal cost', '仅对角项代价'], sum: '1.0 + 1.1', cost: '2.1', active: ''},
    {pair: 'AB', kind: ['Joint cost', '联合删除代价'], sum: '1.0 + 1.1 + 2.0', cost: '4.1', active: 'AB'},
    {pair: 'AC', kind: ['Joint cost', '联合删除代价'], sum: '1.0 + 1.4 − 0.5', cost: '1.9', active: 'AC'}
  ];
  // null is the guided sequence. Zero, one or two node IDs form a manual selection.
  let manual = null;
  let lastStep = 0;
  function explore(selection) {
    manual = selection;
    draw();
    view.dispatchEvent(new CustomEvent('method-explore', {bubbles: true}));
  }
  function chooseNode(key) {
    if (!manual || manual.length !== 1) explore([key]);
    else if (manual[0] === key) explore([]);
    else explore([manual[0], key].sort());
  }
  function returnToExample() {
    setStep(lastStep);
    view.dispatchEvent(new CustomEvent('method-explore', {bubbles: true, detail: {step: lastStep}}));
  }
  clear.addEventListener('click', () => {
    explore([]);
    nodeElements[0].g.focus();
  });
  back.addEventListener('click', () => {
    returnToExample();
    nodeElements[0].g.focus();
  });
  details.addEventListener('toggle', () => {
    if (details.open) view.dispatchEvent(new CustomEvent('method-explore', {bubbles: true}));
  });
  function getExploration() {
    if (!manual) return null;
    if (!manual.length) return {descriptionEn: 'Select two different nodes to evaluate the cost of removing them together.',
      descriptionZh: '选择两个不同的节点，计算同时删除这两个高斯的代价。'};
    if (manual.length === 1) return {descriptionEn: 'You selected ' + manual[0] + '. Choose a second Gaussian to include the pair interaction.',
      descriptionZh: '已选择 ' + manual[0] + '。再选一个高斯即可计入两者的交互贡献。'};
    const entry = pairs.find(p => p.key === manual.join(''));
    const diff = entry.total - minimum.total;
    const deltaEn = diff ? format(diff) + ' above the minimum of ' + format(minimum.total) + ' for ' + letters(minimum.key)
      : 'the lowest joint cost among all six pairs';
    const deltaZh = diff ? '比 ' + letters(minimum.key) + ' 的最低代价 ' + format(minimum.total) + ' 高 ' + format(diff)
      : '是六种组合中的最低值';
    return {descriptionEn: 'Removing ' + letters(entry.key) + ' costs ' + format(entry.total) + ', ' + deltaEn + '.',
      descriptionZh: '删除 ' + letters(entry.key) + ' 的联合代价为 ' + format(entry.total) + '，' + deltaZh + '。'};
  }
  function draw() {
    const guided = manual === null;
    const frame = frames[lastStep];
    const selection = guided ? frame.pair : manual.join('');
    const complete = selection.length === 2;
    const entry = complete ? pairs.find(p => p.key === selection) : null;
    const highlight = guided ? frame.active : entry?.key || '';
    const showEffects = !guided || lastStep > 0;
    canvas.dataset.frame = guided ? String(lastStep) : 'manual';
    canvas.dataset.best = String(!guided && entry?.key === minimum.key);
    canvas.dataset.pending = String(!complete);
    graph.setAttribute('aria-label', word('Choose two Gaussians to test a deletion pair', '选择两个高斯，试算联合删除代价'));
    for (const {key, g} of nodeElements) {
      const selected = selection.includes(key);
      g.classList.toggle('is-deleted', complete && selected);
      g.classList.toggle('is-kept', complete && !selected);
      g.classList.toggle('is-pending', !complete && selected);
      g.setAttribute('aria-pressed', String(!guided && selected));
      const prompt = !guided && manual.length === 1 ? (selected ? ['Clear this selection', '清除此节点'] : ['Select as the second node', '选作第二个节点'])
        : ['Select as the first node', '选作第一个节点'];
      g.setAttribute('aria-label', key + ', ' + word('individual score ' + nodes[key].score + '. ' + prompt[0],
        '独立分数 ' + nodes[key].score + '。' + prompt[1]));
    }
    for (const {key, line, label: edgeLabel} of edgeElements) {
      line.classList.toggle('is-active', key === highlight);
      edgeLabel.classList.toggle('is-active', key === highlight);
    }
    const edgeDescription = showEffects ? ' Pair contributions are AB +2.0, AC −0.5, AD +0.4, BC +0.6, BD +0.2, and CD +0.3.' : '';
    const edgeDescriptionZh = showEffects ? '整对交互贡献为 AB +2.0、AC −0.5、AD +0.4、BC +0.6、BD +0.2、CD +0.3。' : '';
    const kept = Object.keys(nodes).filter(node => !selection.includes(node));
    const statusEn = complete ? [...selection].join(' and ') + ' are removed. ' + kept.join(' and ') + ' are retained.' : '';
    const statusZh = complete ? '删除 ' + [...selection].join('、') + '，保留 ' + kept.join('、') + '。' : '';
    localize(desc, 'Individual scores are A 1.0, B 1.1, C 1.4, and D 1.8. ' + statusEn + edgeDescription,
      '独立分数为 A 1.0、B 1.1、C 1.4、D 1.8。' + statusZh + edgeDescriptionZh);
    localize(keyLabels.kept, complete ? 'Kept' : 'Unselected', complete ? '保留' : '未选');
    localize(keyLabels.removed, complete ? 'Removed' : 'Selected', complete ? '删除' : '已选');
    removedKeyMark.textContent = complete ? '×' : '•';
    pair.textContent = complete ? letters(selection) : selection ? selection + ' + ?' : '? + ?';
    localize(label, ...(guided ? frame.kind : complete ? ['Joint cost', '联合删除代价'] : ['Select two Gaussians', '请选择两个高斯']));
    costModel.hidden = guided || !complete;
    formula.textContent = guided ? frame.sum : entry?.equation || '';
    total.textContent = complete ? '= ' + (guided ? frame.cost : format(entry.total)) : '';
    comparison.hidden = guided || !complete;
    if (entry && !guided) {
      const above = entry.total - minimum.total;
      localize(comparison, above ? '+' + format(above) + ' vs. minimum (' + format(minimum.total) + ')' : 'Minimum of all six pairs',
        above ? '比最低代价 ' + format(minimum.total) + ' 高 ' + format(above) : '六种组合中的最低代价');
    }
    localize(hint, guided || !selection ? 'Select two nodes to test their joint cost.' : complete ? 'Choose any node to try another pair.' : 'Choose a second node, or select the first again to clear it.',
      guided || !selection ? '点选两个节点，计算联合删除代价。' : complete ? '点选任一节点可开始新的组合。' : '再选一个节点，或点选同一节点取消选择。');
    actions.hidden = guided;
    clear.disabled = !selection;
    const report = getExploration();
    localize(announcement, report?.descriptionEn || '', report?.descriptionZh || '');
    for (const {entry: option, button, row} of rankButtons) {
      const active = !guided && option.key === selection;
      row.classList.toggle('is-chosen', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', word('Select ' + letters(option.key) + ', joint cost ' + format(option.total),
        '选择 ' + letters(option.key) + '，联合代价 ' + format(option.total)));
    }
  }
  function setStep(index) {
    if (!frames[index]) return;
    lastStep = index;
    manual = null;
    draw();
  }
  document.addEventListener('site-language', draw);
  setStep(0);
  return {steps, setStep, getExploration};
}


  const method = document.getElementById('method');
  if (!method) return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isChinese = () => document.documentElement.lang.startsWith('zh');
  const word = (en, zh) => isChinese() ? zh : en;
  const make = (tag, className) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    return element;
  };

  function mount(figure, originals, buildScene, id, name) {
    if (!figure || !originals.length) return;
    const player = make('div', 'mm-player');
    player.setAttribute('role', 'group');
    const toolbar = make('div', 'mm-toolbar');
    const modes = make('div', 'mm-modes');
    modes.setAttribute('role', 'group');
    const animationButton = make('button', 'mm-mode');
    const originalButton = make('button', 'mm-mode');
    const playback = make('button', 'mm-playback');
    const icon = make('span', 'mm-play-icon');
    const playLabel = make('span');
    icon.setAttribute('aria-hidden', 'true');
    playback.append(icon, playLabel);
    const transport = make('div', 'mm-transport');
    const speed = make('select', 'mm-speed');
    for (const value of [0.5, 1, 1.5, 2]) {
      const option = make('option');
      option.value = String(value);
      option.textContent = value + '×';
      speed.append(option);
    }
    speed.value = '1';
    transport.append(speed, playback);
    for (const button of [animationButton, originalButton, playback]) button.type = 'button';

    const animated = make('div', 'mm-animation');
    const view = make('div', 'mm-view');
    const stepBar = make('div', 'mm-steps');
    stepBar.setAttribute('role', 'group');
    const description = make('p', 'mm-description');
    const original = make('div', 'mm-original');
    animated.id = 'motion-' + id;
    original.id = 'original-' + id;
    animationButton.setAttribute('aria-controls', animated.id);
    originalButton.setAttribute('aria-controls', original.id);
    playback.setAttribute('aria-controls', animated.id);
    const scene = buildScene(view);
    const buttons = scene.steps.map((step, index) => {
      const button = make('button', 'mm-step');
      button.type = 'button';
      const number = make('span', 'mm-step-number');
      number.setAttribute('aria-hidden', 'true');
      number.textContent = index + 1;
      button.append(number, make('span', 'mm-step-name'));
      button.addEventListener('click', () => {
        playing = false;
        select(index);
        schedule();
      });
      stepBar.append(button);
      return button;
    });
    modes.append(animationButton, originalButton);
    toolbar.append(modes, transport);
    animated.append(view, stepBar, description);
    player.append(toolbar, animated, original);
    originals[0].before(player);
    original.append(...originals);

    let step = 0;
    let showAnimation = true;
    let playing = !reducedMotion.matches;
    let visible = false;
    let timeout;
    function paint() {
      const exploration = scene.getExploration?.();
      const current = exploration || scene.steps[step];
      player.setAttribute('aria-label', word(name.en, name.zh));
      animationButton.textContent = word('Animation', '动画演示');
      originalButton.textContent = word('Original figure', '论文原图');
      modes.setAttribute('aria-label', word(name.en + ' · Figure view', name.zh + ' · 显示模式'));
      stepBar.setAttribute('aria-label', word(name.en + ' · Steps', name.zh + ' · 演示步骤'));
      animationButton.setAttribute('aria-pressed', String(showAnimation));
      originalButton.setAttribute('aria-pressed', String(!showAnimation));
      animated.hidden = !showAnimation;
      original.hidden = showAnimation;
      transport.hidden = !showAnimation;
      speed.setAttribute('aria-label', word('Playback speed', '播放速度'));
      speed.title = word('Playback speed', '播放速度');
      const action = playing ? 'pause' : step === scene.steps.length - 1 ? 'replay' : 'play';
      playback.dataset.action = action;
      playLabel.textContent = action === 'pause' ? word('Pause','暂停') :
        action === 'replay' ? word('Replay','重播') : word('Play','播放');
      buttons.forEach((button, index) => {
        const label = word(scene.steps[index].en, scene.steps[index].zh);
        button.lastElementChild.textContent = label;
        button.setAttribute('aria-pressed', String(!exploration && index === step));
      });
      description.textContent = word(current.descriptionEn, current.descriptionZh);
      for (const element of view.querySelectorAll('[data-en][data-zh]')) {
        const value = word(element.dataset.en, element.dataset.zh);
        if (element.textContent !== value) element.textContent = value;
      }
      for (const element of view.querySelectorAll('[data-aria-en][data-aria-zh]')) {
        element.setAttribute('aria-label', word(element.dataset.ariaEn, element.dataset.ariaZh));
      }
    }
    function select(next) {
      step = next;
      scene.setStep(step);
      paint();
    }
    function schedule() {
      window.clearTimeout(timeout);
      if (!playing || !showAnimation || !visible || document.hidden) return;
      timeout = window.setTimeout(() => {
        const next = step + 1;
        if (next === scene.steps.length - 1) playing = false;
        select(next);
        schedule();
      }, 4300 / Number(speed.value));
    }
    function changeMode(next) {
      if (next === showAnimation) return;
      showAnimation = next;
      paint();
      schedule();
    }
    animationButton.addEventListener('click', () => changeMode(true));
    originalButton.addEventListener('click', () => changeMode(false));
    speed.addEventListener('change', schedule);
    view.addEventListener('method-explore', event => {
      playing = false;
      const requested = event.detail?.step;
      if (Number.isInteger(requested) && requested >= 0 && requested < buttons.length) select(requested);
      else paint();
      schedule();
    });
    view.addEventListener('focusin', () => {
      if (playing) {
        playing = false;
        paint();
        schedule();
      }
    });
    playback.addEventListener('click', () => {
      playing = !playing;
      if (playing) select(step === scene.steps.length - 1 ? 0 : step);
      else paint();
      schedule();
    });
    stepBar.addEventListener('keydown', event => {
      const index = buttons.indexOf(event.target);
      if (index === -1) return;
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % buttons.length;
      else if (event.key === 'ArrowLeft') next = (index + buttons.length - 1) % buttons.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else return;
      event.preventDefault();
      buttons[next].focus();
      buttons[next].click();
    });
    reducedMotion.addEventListener('change', event => {
      if (event.matches) {
        playing = false;
        paint();
        schedule();
      }
    });
    document.addEventListener('site-language', paint);
    document.addEventListener('visibilitychange', schedule);
    select(0);
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        schedule();
      });
      observer.observe(view);
    } else {
      visible = true;
      schedule();
    }
  }
  const pipeline = method.querySelector('.mp-pipeline');
  const [quota, pair] = method.querySelectorAll('.mp-concepts > figure');
  mount(pipeline, [...pipeline.querySelectorAll(':scope > .mp-wide-diagram, :scope > .mp-mobile-diagram')], createPipelineScene, 'pipeline', {en:'Pruning pipeline',zh:'剪枝流程'});
  mount(quota, [quota.querySelector('.mp-concept-image')], createQuotaScene, 'quota', {en:'Regional quotas',zh:'区域配额'});
  mount(pair, [pair.querySelector('.mp-concept-image')], createPairScene, 'pair', {en:'Joint selection',zh:'块内联合选择'});

})();
