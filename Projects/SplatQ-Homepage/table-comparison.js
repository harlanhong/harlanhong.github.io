(() => {
  'use strict';

  function mountComparison() {
    const explorer = document.getElementById('benchmark-explorer');
    if (!explorer || explorer.dataset.pairComparison) return;
    explorer.dataset.pairComparison = 'mounted';

    const word = (en, zh) => document.documentElement.lang.startsWith('zh') ? zh : en;
    const node = (tag, cls = '', text = '') => {
      const element = document.createElement(tag);
      if (cls) element.className = cls;
      if (text) element.textContent = text;
      return element;
    };
    const section = node('section', 'xcmp');
    section.id = 'compare-methods';
    section.setAttribute('aria-labelledby', 'xcmp-heading');
    const heading = node('div', 'xcmp-heading');
    const title = node('h4');
    title.id = 'xcmp-heading';
    const scope = node('span', 'xcmp-scope');
    heading.append(title, scope);

    const controls = node('div', 'xcmp-controls');
    function methodField(letter) {
      const label = node('label', 'xcmp-field xcmp-' + letter.toLowerCase());
      const mark = node('span', 'xcmp-mark', letter);
      mark.setAttribute('aria-hidden', 'true');
      const name = node('span', 'xcmp-field-name');
      const select = node('select');
      select.id = 'xcmp-method-' + letter.toLowerCase();
      label.htmlFor = select.id;
      label.append(mark, name, select);
      return { label, name, select };
    }
    const a = methodField('A');
    const b = methodField('B');
    const swap = node('button', 'xcmp-swap');
    swap.type = 'button';
    controls.append(a.label, b.label, swap);
    const table = node('table', 'xcmp-table');
    const tableCaption = table.createCaption();
    tableCaption.className = 'xcmp-sr';
    const header = table.createTHead().insertRow();
    const columns = Array.from({ length: 4 }, () => {
      const th = node('th');
      th.scope = 'col';
      header.append(th);
      return th;
    });
    const body = table.createTBody();
    const announcement = node('span', 'xcmp-sr');
    announcement.setAttribute('role', 'status');
    announcement.setAttribute('aria-atomic', 'true');
    section.append(heading, controls, table, announcement);

    let values = new Map();
    let metricNames = [];
    let optionSignature = '';
    let methodA = 'SplatQ (SA)';
    let methodB = 'MesonGS';
    let rankedRows = [];

    // Subtract in the decimal units actually printed in the paper.
    function difference(left, right) {
      const numeric = /^-?\d+(?:\.\d+)?$/;
      if (!numeric.test(left) || !numeric.test(right)) return null;
      const decimals = raw => (raw.split('.')[1] || '').length;
      const places = Math.max(decimals(left), decimals(right));
      const units = raw => {
        const [integer, fraction = ''] = raw.split('.');
        return Number(integer + fraction.padEnd(places, '0'));
      };
      const delta = units(left) - units(right);
      const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
      return { sign: Math.sign(delta), text: sign + (Math.abs(delta) / (10 ** places)).toFixed(places) };
    }

    function paint(announce = false) {
      if (!values.has(methodA) || !values.has(methodB)) return;
      title.textContent = word('Compare two methods', '比较两种方法');
      a.name.textContent = word('Method A', '方法 A');
      b.name.textContent = word('Method B', '方法 B');
      swap.textContent = word('Swap A / B', '交换 A / B');
      swap.setAttribute('aria-label', word('Swap the selected methods', '交换所选的两种方法'));
      a.select.value = methodA;
      b.select.value = methodB;
      for (const option of a.select.options) option.disabled = option.value === methodB;
      for (const option of b.select.options) option.disabled = option.value === methodA;
      columns[0].textContent = word('Metric', '指标');
      columns[1].textContent = 'A · ' + methodA;
      columns[2].textContent = 'B · ' + methodB;
      columns[3].textContent = 'A − B';
      tableCaption.textContent = word('Table 1 method comparison', '表 1 双方法对比') + ' · ' + scope.textContent;
      const rows = [];
      const changes = [];
      for (const [index, metric] of metricNames.entries()) {
        const row = node('tr');
        const name = node('th');
        name.scope = 'row';
        const lowIsBetter = metric.startsWith('LPIPS');
        name.append(node('span', 'xcmp-metric', metric));
        const direction = node('span', 'xcmp-direction', lowIsBetter ? '↓' : '↑');
        direction.setAttribute('aria-hidden', 'true');
        name.append(direction, node('span', 'xcmp-sr', lowIsBetter
          ? word(', lower is better', '，越低越好') : word(', higher is better', '，越高越好')));
        const vA = values.get(methodA)[index];
        const vB = values.get(methodB)[index];
        const change = difference(vA || '', vB || '');
        const cell = node('td', 'xcmp-difference');
        if (change) {
          const outcome = change.sign * (lowIsBetter ? -1 : 1);
          const label = outcome > 0 ? word('A better', 'A 更优') :
            outcome < 0 ? word('B better', 'B 更优') : word('Tie', '持平');
          cell.dataset.outcome = outcome > 0 ? 'a' : outcome < 0 ? 'b' : 'tie';
          cell.append(node('span', 'xcmp-delta', change.text), node('span', 'xcmp-winner', label));
          changes.push(metric + ' ' + change.text + ' (' + label + ')');
        } else {
          cell.textContent = '—';
        }
        row.append(name, node('td', '', vA || '—'), node('td', '', vB || '—'), cell);
        rows.push(row);
      }
      body.replaceChildren(...rows);
      for (const [row, name] of rankedRows) {
        if (name === methodA || name === methodB) row.dataset.xcmp = name === methodA ? 'A' : 'B';
        else delete row.dataset.xcmp;
      }
      if (announce) {
        announcement.textContent = scope.textContent + ' · ' + methodA + ' − ' + methodB + '. ' + changes.join(', ');
      }
    }

    function setOptions(names) {
      const next = names.join('|');
      if (next === optionSignature) return;
      optionSignature = next;
      for (const field of [a, b]) {
        const options = names.map(method => {
          const option = node('option', '', method);
          option.value = method;
          return option;
        });
        field.select.replaceChildren(...options);
      }
    }

    function refresh() {
      const panel = explorer.querySelector('#bench-panel');
      const details = panel?.querySelector('.bench-details');
      const source = details?.querySelector('.bench-table');
      if (!source) return;
      // The chart includes all pruned methods; the separate full-budget reference only appears in the table.
      rankedRows = Array.from(panel.querySelectorAll('.bench-chart-row'), row =>
        [row, row.querySelector('.bench-method-label').textContent.trim()]);
      const eligible = new Set(rankedRows.map(([, name]) => name));
      const candidates = new Map();
      for (const tr of source.tBodies[0].rows) {
        const cells = Array.from(tr.cells, cell => cell.textContent.trim());
        if (eligible.has(cells[0])) candidates.set(cells[0], cells.slice(1));
      }
      if (candidates.size < 2) return;
      values = candidates;
      const names = Array.from(values.keys()).sort((x, y) => x.localeCompare(y, 'en'));
      if (!values.has(methodA)) methodA = names[0];
      if (!values.has(methodB) || methodB === methodA) methodB = names.find(name => name !== methodA);
      setOptions(names);
      metricNames = Array.from(source.tHead.rows[0].cells).slice(1).map(cell => cell.textContent.trim());
      scope.textContent = source.caption.textContent.trim();
      if (section.parentNode !== panel) details.before(section);
      paint();
    }

    for (const [field, isFirst] of [[a, true], [b, false]]) {
      field.select.addEventListener('change', event => {
        // The existing explorer uses a delegated select listener for its mobile benchmark control.
        event.stopPropagation();
        if (!values.has(field.select.value)) return;
        if (isFirst) methodA = field.select.value;
        else methodB = field.select.value;
        paint(true);
      });
    }
    swap.addEventListener('click', () => {
      [methodA, methodB] = [methodB, methodA];
      paint(true);
    });
    // The existing explorer replaces its direct children when benchmark, protocol, metric, or language changes.
    // Only those outer replacements trigger the observer. Updating this panel is independent.
    new MutationObserver(refresh).observe(explorer, { childList: true });
    refresh();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountComparison, { once: true });
  else mountComparison();
})();
