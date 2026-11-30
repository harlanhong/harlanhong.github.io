(() => {
  'use strict';
  const datasets = ['Mip-NeRF 360', 'Deep Blending', 'Tanks & Temples', 'NeRF Synthetic', 'Ref-NeRF'];
  const baselines = ['LightGaussian', 'MesonGS', 'EAGLES', 'C3DGS', 'PUP', 'RAP', 'REFINE', 'CoreSet'];
  const axes = {ratio: [10, 20, 30, 40, 50, 60, 70, 80, 90], rounds: [1, 2, 3, 4]};
  const budgets = {ratio: [0, 5000, 10000, 15000, 20000, 25000, 30000], rounds: [5000, 10000, 15000, 20000, 25000, 30000]};
  const digits = {PSNR: 2, SSIM: 4, LPIPS: 4, FPS: 2};
  const folder = 'assets/sweeps/';
  const downloadFiles = {ratio: ['pruning_ratio.csv', 'fps_ratio.csv'], rounds: ['rounds_all.csv', 'fps_rounds.csv']};
  const copy = {
    en: {
      family: 'Experiment', ratio: 'Pruning ratio', rounds: 'Pruning rounds', dataset: 'Benchmark',
      method: 'Method', all: 'Compare all methods', metric: 'Metric', budget: 'Fine-tuning steps',
      perRound: 'Steps per round', src: 'Source', sourceNote: 'These are the project archive’s sweep records. Some values differ from the revised main comparison. For example, Mip-NeRF 360 at two rounds and 10k steps per round gives 27.10 dB for SplatQ (SA) here and 27.07 dB in Table 1.',
      ratioHelp: 'The ratio study covers 10–90% removal and seven fine-tuning budgets. Select one method to see all its budgets at once.',
      roundsHelp: 'The round study reaches 90% final removal in one to four rounds. Total fine-tuning steps equal the number of rounds times the steps per round.',
      rank: 'Bold values mark the best recorded method in each column, including ties.',
      noFps: 'A dash marks an unreported value. The round-study SplatQ FPS records cover the method without identifying a solver.',
      ratioFps: 'A dash marks an unreported value. The ratio study records FPS for five of the nine pruning methods.',
      ratioHeader: 'Gaussians removed', roundsHeader: 'Pruning rounds', ratioX: 'removed', roundX: 'rounds',
      sourceQuality: 'Quality records (CSV)', sourceFPS: 'FPS records (CSV)', rawDownloads: 'Download the sweep records',
      loading: 'Loading recorded values…', unavailable: 'The data table could not load. The original CSVs are available below.', tryAgain:'Reload values',
      greedy: 'SplatQ (greedy)', sa: 'SplatQ (SA)', smaller: 'Lower is better.', larger: 'Higher is better.',
      lpipsNote: 'The pruning-ratio CSV labels this metric LPIPS. The round-study source specifies LPIPS-VGG.',
      included: '2,835 ratio-study records and 1,200 round-study records, including 120 greedy SplatQ configurations.',
    },
    zh: {
      family: '实验', ratio: '剪枝比例', rounds: '剪枝轮数', dataset: '基准数据集', method: '方法',
      all: '比较所有方法', metric: '指标', budget: '微调步数', perRound: '每轮微调步数',
      src: '数据来源', sourceNote: '这里展示项目归档中的扫描实验记录。部分数值与当前稿件的主对比有差异。例如，Mip-NeRF 360 上两轮剪枝、每轮微调一万步时，SplatQ（SA）在归档中为 27.10 dB，表 1 中为 27.07 dB。',
      ratioHelp: '剪枝比例实验覆盖 10%–90% 的删除比例和七档微调步数。选择单个方法可一次查看其全部微调设置。',
      roundsHelp: '轮数实验在一至四轮剪枝后均删除 90% 的高斯。总微调步数等于剪枝轮数乘以每轮微调步数。',
      rank: '粗体表示该列已记录方法中的最佳值，保留并列。',
      noFps: '横线表示该项未报告。轮数实验为 SplatQ 整体记录渲染帧率，未注明对应求解器。',
      ratioFps: '横线表示该项未报告。剪枝比例实验记录了九种剪枝方法中五种方法的渲染帧率。',
      ratioHeader: '删除比例', roundsHeader: '剪枝轮数', ratioX: '删除', roundX: '轮',
      sourceQuality: '质量指标记录（CSV）', sourceFPS: '渲染帧率记录（CSV）', rawDownloads: '下载扫描实验记录',
      loading: '正在读取实验数值…', unavailable: '实验数值暂时无法加载，可在下方下载原始 CSV。', tryAgain:'重新加载数值',
      greedy: 'SplatQ（贪心）', sa: 'SplatQ（SA）', smaller: '越低越好。', larger: '越高越好。',
      lpipsNote: '剪枝比例 CSV 将该指标记为 LPIPS，轮数实验的记录注明为 LPIPS-VGG。',
      included: '含 2,835 条剪枝比例实验记录、1,200 条轮数实验记录，后者包含 120 组 SplatQ 贪心求解结果。',
    }
  };
  function start() {
    const root = document.getElementById('sweep-explorer');
    if (!root) return;
    const state = {family:'ratio', dataset: datasets[0], method:'all', metric:'PSNR', budget:10000};
    let data, failed = false;
    const el = (tag, text, cls) => {
      const node = document.createElement(tag);
      if (text !== undefined) node.textContent = text;
      if (cls) node.className = cls;
      return node;
    };
    const datasetName = value => value === 'Tanks & Temples' ? 'Tanks and Temples' : value;
    function draw(restoreFocus) {
      const isZh = document.documentElement.lang.toLowerCase().startsWith('zh');
      const c = isZh ? copy.zh : copy.en;
      const round = state.family === 'rounds';
      const speed = state.metric === 'FPS';
      const compareAll = state.method === 'all';
      const methods = round && !speed ? ['SplatQ (SA)', 'SplatQ (Greedy)', ...baselines] : ['SplatQ', ...baselines];
      const methodName = name => {
        if (name === 'SplatQ (Greedy)') return c.greedy;
        if (name === 'SplatQ (SA)' || (name === 'SplatQ' && !speed)) return c.sa;
        return name;
      };
      const formatNumber = value => Number(value).toLocaleString(isZh ? 'zh-CN' : 'en-US');
      const axisValue = x => round ? String(x) : x + '%';
      const metricName = key => key === 'PSNR' ? 'PSNR (dB)' : key === 'LPIPS' && round ? 'LPIPS-VGG' : key;
      root.replaceChildren();
      const note = el('p', undefined, 'sweep-source-note');
      note.append(el('strong', c.src + (isZh ? '。' : '. ')), document.createTextNode(c.sourceNote));
      const form = el('div', undefined, 'sweep-selectors');
      function select(key, label, values, display) {
        const wrapper = el('label', undefined, 'sweep-field');
        wrapper.append(el('span', label));
        const input = el('select');
        input.name = key;
        for (const value of values) {
          const op = el('option', display(value));
          op.value = String(value);
          op.selected = String(state[key]) === String(value);
          input.append(op);
        }
        input.addEventListener('change', () => {
          state[key] = key === 'budget' ? Number(input.value) : input.value;
          if (key === 'family' && !budgets[state.family].includes(state.budget)) state.budget = 5000;
          if (state.method.startsWith('SplatQ')) {
            if (state.family === 'rounds' && state.metric !== 'FPS') {
              if (state.method === 'SplatQ') state.method = 'SplatQ (SA)';
            } else state.method = 'SplatQ';
          }
          draw(key);
        });
        wrapper.append(input); form.append(wrapper);
      }
      select('family', c.family, ['ratio','rounds'], key => c[key]);
      select('dataset', c.dataset, datasets, datasetName);
      select('method', c.method, ['all', ...methods], key => key === 'all' ? c.all : methodName(key));
      if (compareAll) select('budget', round ? c.perRound : c.budget, budgets[state.family], formatNumber);
      select('metric', c.metric, Object.keys(digits), metricName);
      root.append(note, form, el('p', round ? c.roundsHelp : c.ratioHelp, 'sweep-protocol'));
      if (data) {
        const measures = data[state.family][state.dataset];
        const axis = axes[state.family];
        const rowKeys = compareAll ? methods : budgets[state.family];
        const rows = rowKeys.map(key => {
          const method = compareAll ? key : state.method;
          const steps = compareAll ? state.budget : key;
          const values = measures[method]?.[steps]?.[state.metric] || {};
          return axis.map(x => values[x] === undefined ? null : Number(values[x]));
        });
        const scoreHeader = [datasetName(state.dataset), metricName(state.metric), round ? c.roundsHeader : c.ratioHeader];
        if (compareAll) scoreHeader.push(formatNumber(state.budget) + ' ' + (round ? c.perRound : c.budget).toLowerCase());
        else scoreHeader.push(methodName(state.method));
        const caption = el('caption', scoreHeader.join(' · '));
        const table = el('table', undefined, 'sweep-grid');
        table.append(caption);
        const head = table.createTHead().insertRow();
        [compareAll ? c.method : (round ? c.perRound : c.budget), ...axis.map(axisValue)].forEach(text => {
          const th = el('th', text); th.scope='col'; head.append(th);
        });
        const body = table.createTBody();
        const best = axis.map((x, index) => {
          const values = rows.map(r => r[index]).filter(v => v !== null);
          if (!values.length) return null;
          return state.metric === 'LPIPS' ? Math.min(...values) : Math.max(...values);
        });
        rowKeys.forEach((key, index) => {
          const tr = body.insertRow();
          const header = el('th', compareAll ? methodName(key) : formatNumber(key));
          header.scope = 'row'; tr.append(header);
          if (compareAll && key.startsWith('SplatQ')) tr.className = 'sweep-ours';
          rows[index].forEach((value, column) => {
            const cell = tr.insertCell();
            const formatted = value === null ? '—' : value.toFixed(digits[state.metric]);
            if (value !== null && compareAll && value === best[column]) cell.append(el('strong', formatted));
            else cell.textContent = formatted;
          });
        });
        const scroll = el('div', undefined, 'sweep-grid-scroll');
        scroll.tabIndex = 0;
        scroll.setAttribute('role','region');
        scroll.setAttribute('aria-label',caption.textContent);
        scroll.append(table); root.append(scroll);
        const details = [state.metric === 'LPIPS' ? c.smaller : c.larger];
        if (compareAll) details.push(c.rank);
        if (speed) details.push(round ? c.noFps : c.ratioFps);
        if (state.metric === 'LPIPS') details.push(c.lpipsNote);
        root.append(el('p',details.join(' '),'sweep-note'));
      } else {
        const status = el('p',failed ? c.unavailable : c.loading, 'sweep-note');
        status.setAttribute('role','status'); root.append(status);
        if (failed) {
          const retry = el('button',c.tryAgain,'sweep-retry'); retry.type='button';
          retry.addEventListener('click', load); root.append(retry);
        }
      }
      const downloads = el('div', undefined, 'sweep-downloads');
      downloads.setAttribute('role','group'); downloads.setAttribute('aria-label', c.rawDownloads);
      downloadFiles[state.family].forEach((filename, index) => {
        const a = el('a', index ? c.sourceFPS : c.sourceQuality);
        a.href = folder + filename; a.download = filename; downloads.append(a);
      });
      root.append(downloads,el('p',c.included,'sweep-counts'));
      if (restoreFocus) root.querySelector('select[name="'+restoreFocus+'"]')?.focus({preventScroll:true});
    }
    async function load() {
      failed = false; draw();
      try {
        const response = await fetch(folder + 'measurements.json');
        if (!response.ok) throw new Error('Sweep data unavailable');
        data = await response.json();
      } catch { failed = true; }
      draw();
    }
    document.addEventListener('site-language', () => draw());
    load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
