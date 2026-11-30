(() => {
  'use strict';

  // Main comparison, standard fine-tuning. Values retain the manuscript's displayed precision.
  // Within each group: PSNR, SSIM, LPIPS-VGG, FPS. Macro groups report quality only.
  const scores = {
    "3DGS": [["27.47", "0.8123", "0.2216", "214.73"], ["29.43", "0.8984", "0.2460", "216.03"], ["23.36", "0.8378", "0.1860", "285.66"], ["33.32", "0.9695", "0.0304", "743.34"], ["30.36", "0.9470", "0.0837", "919.88"], ["28.788", "0.89300", "0.15354"]],
    "LightGaussian": [["26.47", "0.7711", "0.2950", "600.25"], ["28.92", "0.8918", "0.2840", "792.80"], ["23.08", "0.7992", "0.2640", "1063.42"], ["30.10", "0.9486", "0.0624", "2668.98"], ["28.41", "0.9363", "0.1063", "2392.75"], ["27.396", "0.86940", "0.20234"]],
    "MesonGS": [["26.90", "0.7903", "0.2665", "716.36"], ["29.32", "0.8979", "0.2644", "973.20"], ["23.30", "0.8154", "0.2371", "1286.88"], ["31.91", "0.9614", "0.0444", "3388.19"], ["29.58", "0.9430", "0.0934", "3002.43"], ["28.202", "0.88160", "0.18116"]],
    "EAGLES": [["26.81", "0.7903", "0.2663", "707.75"], ["29.28", "0.8979", "0.2642", "1006.56"], ["23.08", "0.8107", "0.2405", "1254.02"], ["31.96", "0.9617", "0.0440", "3377.08"], ["29.45", "0.9432", "0.0927", "3060.99"], ["28.116", "0.88076", "0.18154"]],
    "C3DGS": [["26.87", "0.7889", "0.2698", "747.66"], ["29.34", "0.8984", "0.2640", "1005.52"], ["23.27", "0.8143", "0.2369", "1299.13"], ["31.82", "0.9610", "0.0449", "3372.90"], ["29.55", "0.9430", "0.0931", "2984.86"], ["28.170", "0.88112", "0.18174"]],
    "PUP": [["26.84", "0.7883", "0.2675", "896.26"], ["29.39", "0.9017", "0.2588", "1206.42"], ["22.64", "0.8038", "0.2416", "1452.20"], ["31.83", "0.9607", "0.0440", "3489.60"], ["29.93", "0.9443", "0.0915", "3026.85"], ["28.126", "0.87976", "0.18068"]],
    "RAP": [["26.58", "0.7706", "0.3026", "781.16"], ["29.13", "0.8910", "0.2867", "1071.71"], ["23.14", "0.7969", "0.2674", "1392.78"], ["30.70", "0.9506", "0.0615", "3346.09"], ["28.72", "0.9360", "0.1067", "2740.48"], ["27.654", "0.86902", "0.20498"]],
    "REFINE": [["25.90", "0.7536", "0.3188", "801.46"], ["28.54", "0.8789", "0.3003", "1078.79"], ["22.54", "0.7712", "0.2878", "1307.51"], ["30.04", "0.9469", "0.0640", "2985.89"], ["27.54", "0.9294", "0.1194", "2623.77"], ["26.912", "0.85600", "0.21806"]],
    "CoreSet": [["25.91", "0.7705", "0.2903", "771.27"], ["28.84", "0.8882", "0.2812", "1005.39"], ["22.96", "0.7983", "0.2569", "1344.95"], ["30.35", "0.9517", "0.0562", "3294.38"], ["27.34", "0.9270", "0.1144", "2861.67"], ["27.080", "0.86714", "0.19980"]],
    "SplatQ (SA)": [["27.07", "0.7932", "0.2547", "1022.23"], ["29.47", "0.9027", "0.2562", "1232.28"], ["23.21", "0.8160", "0.2322", "1573.73"], ["32.37", "0.9623", "0.0424", "3595.66"], ["30.01", "0.9453", "0.0897", "3180.37"], ["28.426", "0.88390", "0.17504"]]
  };

  // Picture-free pruning and fine-tuning. The unpruned quality reference is common to both protocols.
  const pictureFreeScores = {
    "3DGS": [["27.47", "0.8123", "0.2216"], ["29.43", "0.8984", "0.2460"], ["23.36", "0.8378", "0.1860"], ["33.32", "0.9695", "0.0304"], ["30.36", "0.9470", "0.0837"], ["28.788", "0.89300", "0.15354"]],
    "LightGaussian": [["26.17", "0.7671", "0.2994"], ["28.99", "0.8926", "0.2828"], ["22.80", "0.7973", "0.2624"], ["30.18", "0.9494", "0.0613"], ["28.47", "0.9369", "0.1053"], ["27.322", "0.86866", "0.20224"]],
    "MesonGS": [["26.54", "0.7841", "0.2755"], ["29.30", "0.8977", "0.2662"], ["22.92", "0.8113", "0.2404"], ["31.84", "0.9613", "0.0445"], ["29.46", "0.9430", "0.0937"], ["28.012", "0.87948", "0.18406"]],
    "EAGLES": [["26.43", "0.7841", "0.2753"], ["29.29", "0.8977", "0.2664"], ["22.77", "0.8068", "0.2441"], ["31.89", "0.9615", "0.0445"], ["29.41", "0.9432", "0.0932"], ["27.958", "0.87866", "0.18470"]],
    "C3DGS": [["26.47", "0.7817", "0.2797"], ["29.34", "0.8982", "0.2658"], ["22.90", "0.8104", "0.2401"], ["31.75", "0.9609", "0.0452"], ["29.52", "0.9431", "0.0934"], ["27.996", "0.87886", "0.18484"]],
    "PUP": [["26.39", "0.7837", "0.2754"], ["29.37", "0.9022", "0.2572"], ["22.39", "0.7988", "0.2466"], ["31.63", "0.9595", "0.0456"], ["29.77", "0.9434", "0.0937"], ["27.910", "0.87752", "0.18370"]],
    "RAP": [["26.05", "0.7591", "0.3163"], ["29.00", "0.8883", "0.2931"], ["22.70", "0.7872", "0.2784"], ["30.26", "0.9476", "0.0653"], ["28.40", "0.9340", "0.1098"], ["27.282", "0.86324", "0.21258"]],
    "REFINE": [["25.42", "0.7416", "0.3325"], ["28.35", "0.8762", "0.3067"], ["22.13", "0.7616", "0.2982"], ["29.65", "0.9439", "0.0682"], ["27.07", "0.9263", "0.1247"], ["26.524", "0.84992", "0.22606"]],
    "CoreSet": [["25.50", "0.7608", "0.3044"], ["28.84", "0.8878", "0.2848"], ["22.58", "0.7906", "0.2649"], ["29.82", "0.9483", "0.0603"], ["26.89", "0.9249", "0.1178"], ["26.726", "0.86248", "0.20644"]],
    "SplatQ (SA)": [["26.69", "0.7870", "0.2721"], ["29.43", "0.9028", "0.2571"], ["22.93", "0.8136", "0.2349"], ["32.30", "0.9623", "0.0426"], ["29.90", "0.9451", "0.0901"], ["28.250", "0.88216", "0.17936"]]
  };

  const benchmarks = ['Mip-NeRF 360', 'Deep Blending', 'Tanks and Temples', 'NeRF Synthetic', 'Ref-NeRF', 'Macro average'];
  const sceneCounts = [9, 2, 2, 8, 6];
  const metrics = ['PSNR', 'SSIM', 'LPIPS', 'FPS'];
  const macro = 5;
  const benchmarkOrder = [macro, 0, 1, 2, 3, 4];
  const ours = 'SplatQ (SA)';
  const reference = '3DGS';
  const labels = {
    en: {
      benchmark: 'Benchmark',
      macro: 'Macro average',
      metric: 'Metric',
      method: 'Method',
      protocol: 'Fine-tuning protocol',
      protocols: ['Standard', 'Picture-free'],
      chartTitles: ['Peak signal-to-noise ratio', 'Structural similarity', 'Perceptual distance (LPIPS-VGG)', 'Rendering throughput'],
      directions: ['Higher PSNR is better.', 'Higher SSIM is better.', 'Lower LPIPS is better.', 'Higher FPS is better.'],
      source: ['All pruning methods retain 10% of the Gaussians. Fine-tuning uses the original training images for 10,000 steps after each of two pruning rounds.',
        'Picture-free pruning uses the original camera poses. Renders from the frozen, unpruned model supervise two rounds of fine-tuning, with 10,000 steps per round. Ground-truth test images are used for evaluation.'],
      scenes: (n) => `Mean over ${n} scenes.`,
      macroNote: 'Each of the five benchmarks contributes equally.',
      values: 'View exact tables and unpruned reference',
      allTables: 'Other benchmarks',
      unpruned: '3DGS (unpruned)',
      details: 'Table 1 of the paper. SplatQ uses simulated annealing.',
    },
    zh: {
      benchmark: '数据集',
      macro: '宏平均',
      metric: '指标',
      method: '方法',
      protocol: '微调设置',
      protocols: ['标准设置', '无原始训练图像'],
      chartTitles: ['峰值信噪比', '结构相似性', '感知距离（LPIPS-VGG）', '渲染帧率'],
      directions: ['PSNR 越高越好。', 'SSIM 越高越好。', 'LPIPS 越低越好。', 'FPS 越高越好。'],
      source: ['所有剪枝方法均保留 10% 的高斯，使用原始训练图像进行两轮微调，每轮 10,000 步。',
        '无原始训练图像设置保留原始相机位姿。两轮剪枝后均以冻结的未剪枝模型所渲染的图像监督微调，每轮 10,000 步。评估使用真实测试图像。'],
      scenes: (n) => `${n} 个场景的平均值。`,
      macroNote: '五个基准各占相同权重。',
      values: '查看完整数据表与未剪枝参考',
      allTables: '其他基准',
      unpruned: '3DGS（未剪枝）',
      details: '数据来自论文表 1。SplatQ 使用模拟退火求解。',
    },
  };

  // Round the endpoints on this dot plot to a readable step in the metric's units.
  function axisFor(values) {
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const raw = (hi - lo) / 4;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].find((n) => n * mag >= raw) * mag;
    const start = Math.floor(lo / step) * step;
    const end = Math.ceil(hi / step) * step;
    const ticks = [start, (start + end) / 2, end];
    const places = Math.min(6, Math.max(0, 1 - Math.floor(Math.log10(step))));
    const format = (value) => Number(value.toFixed(places)).toString();
    return { start, end, ticks, format };
  }

  function mount() {
    const container = document.getElementById('benchmark-explorer');
    if (!container) return;
    let dataset = macro;
    let metric = 0;
    let protocol = 0;
    let language;
    let tableOpen = false;

    function draw(focusSelector) {
      language = document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      const copy = labels[language];
      const name = (index) => index === macro ? copy.macro : benchmarks[index];
      const data = protocol === 0 ? scores : pictureFreeScores;
      const columns = (index) => data[ours][index].map((_, i) => i);
      const indices = columns(dataset);
      const pruned = Object.keys(data).filter((method) => method !== reference);
      const value = (method, index = metric) => data[method][dataset][index];
      const sorted = pruned.sort((a, b) => (Number(value(b)) - Number(value(a))) * (metric === 2 ? -1 : 1));
      const axis = axisFor(sorted.map((method) => Number(value(method))));
      const percent = (v) => 100 * (v - axis.start) / (axis.end - axis.start);
      const chartRows = sorted.map((method) => {
        const displayed = value(method);
        const cls = method === ours ? ' bench-ours' : '';
        return `<div class="bench-chart-row${cls}">
          <span class="bench-method-label">${method}</span>
          <span class="bench-plot-field" aria-hidden="true"><i class="bench-point" style="--bench-pos:${percent(Number(displayed))}%"></i></span>
          <span class="bench-readout">${displayed}</span>
        </div>`;
      }).join('');
      const headline = copy.chartTitles[metric] + (metric === 0 ? ' (dB)' : metric === 3 ? ' (FPS)' : '');
      const benchmarkTabs = benchmarkOrder.map((idx) =>
        `<button type="button" role="tab" class="bench-tab" id="bench-tab-${idx}" aria-controls="bench-panel" data-bench="${idx}" aria-selected="${idx === dataset}" tabindex="${idx === dataset ? '0' : '-1'}">${name(idx)}</button>`
      ).join('');
      const metricButtons = indices.map((idx) =>
        `<button type="button" class="bench-metric" data-metric="${idx}" aria-pressed="${idx === metric}">${metrics[idx]}</button>`
      ).join('');
      function exactTable(index, methods) {
        const header = ['PSNR (dB)', 'SSIM', 'LPIPS-VGG', 'FPS'];
        const fields = columns(index);
        const rows = [...methods, reference].map((method) =>
          `<tr class="${method === ours ? 'bench-ours' : ''}"><th scope="row">${method === reference ? copy.unpruned : method}</th>${fields.map((col) => `<td>${data[method][index][col]}</td>`).join('')}</tr>`
        ).join('');
        return `<div class="bench-scroll"><table class="bench-table">
          <caption>${name(index)} · ${copy.protocols[protocol]}</caption>
          <thead><tr><th scope="col">${copy.method}</th>${fields.map((col) => `<th scope="col">${header[col]}</th>`).join('')}</tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`;
      }
      container.innerHTML = `
        <div class="bench-protocol"><span>${copy.protocol}</span>
          <div class="bench-controls" role="group" aria-label="${copy.protocol}">${copy.protocols.map((label, idx) =>
            `<button type="button" class="bench-metric" data-protocol="${idx}" aria-pressed="${idx === protocol}">${label}</button>`).join('')}</div></div>
        <div class="bench-tabs" role="tablist" aria-label="${copy.benchmark}">${benchmarkTabs}</div>
        <label class="bench-mobile-label"><span>${copy.benchmark}</span><select name="benchmark">${benchmarkOrder.map((idx) =>
          `<option value="${idx}" ${idx === dataset ? 'selected' : ''}>${name(idx)}</option>`).join('')}</select></label>
        <div id="bench-panel" role="tabpanel" aria-label="${name(dataset)}">
          <div class="bench-heading">
            <div><h3>${headline}</h3>
              <p class="bench-caption">${dataset === macro ? copy.macroNote : copy.scenes(sceneCounts[dataset])} ${copy.directions[metric]}</p>
            </div>
            <div role="group" aria-label="${copy.metric}" class="bench-controls">${metricButtons}</div>
          </div>
          <div class="bench-chart" role="group" aria-label="${name(dataset)} · ${headline}">
            ${chartRows}
            <div class="bench-chart-axis" aria-hidden="true"><span></span><span class="bench-ticks">${axis.ticks.map((tick) =>
              `<span style="--bench-pos:${percent(tick)}%">${axis.format(tick)}</span>`).join('')}</span><span></span></div>
          </div>
          <p class="bench-note">${copy.source[protocol]}</p>
          <details class="bench-details"${tableOpen ? ' open' : ''}>
            <summary>${copy.values}</summary><p class="bench-caption">${copy.details}</p>
            ${exactTable(dataset, sorted)}
            <details class="bench-other-tables"><summary>${copy.allTables}</summary>
              ${benchmarkOrder.filter((idx) => idx !== dataset).map((idx) => exactTable(idx, Object.keys(data).filter((method) => method !== reference))).join('')}
            </details>
          </details>
        </div>`;
      if (focusSelector) container.querySelector(focusSelector)?.focus({ preventScroll: true });
    }

    function selectDataset(next, mobile = false) {
      dataset = next;
      if (dataset === macro && metric === 3) metric = 0;
      draw(mobile ? 'select' : `[data-bench="${next}"]`);
    }

    container.addEventListener('toggle', (event) => {
      if (event.target.matches('.bench-details')) tableOpen = event.target.open;
    }, true);
    container.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-bench]');
      if (tab) return selectDataset(Number(tab.dataset.bench));
      const protocolButton = event.target.closest('[data-protocol]');
      if (protocolButton) {
        protocol = Number(protocolButton.dataset.protocol);
        if (protocol === 1 && metric === 3) metric = 0;
        draw(`[data-protocol="${protocol}"]`);
        return;
      }
      const option = event.target.closest('[data-metric]');
      if (option) {
        metric = Number(option.dataset.metric);
        draw(`[data-metric="${metric}"]`);
      }
    });
    container.addEventListener('change', (event) => {
      if (event.target.matches('select')) selectDataset(Number(event.target.value), true);
    });
    container.addEventListener('keydown', (event) => {
      if (!event.target.matches('[role="tab"]')) return;
      const pos = benchmarkOrder.indexOf(dataset);
      const last = benchmarkOrder.length - 1;
      const next = {
        ArrowRight: (pos + 1) % (last + 1), ArrowLeft: (pos + last) % (last + 1),
        Home: 0, End: last,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      selectDataset(benchmarkOrder[next]);
    });
    const redrawLanguage = () => {
      const current = document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      if (language !== current) draw();
    };
    document.addEventListener('site-language', redrawLanguage);
    window.addEventListener('site-language', redrawLanguage);
    new MutationObserver(redrawLanguage).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    draw();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
