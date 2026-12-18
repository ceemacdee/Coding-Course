// Small single-series charts (SVG): column chart with hover tooltip + table fallback, and a heatmap.
import { h } from '../lib/dom.js';

/** data: [{label, value, title?, highlight?}] */
export function columnChart(data, { height = 150, unit = 'XP', caption = '' } = {}) {
  const wrap = h('div.chart', { role: 'img', 'aria-label': caption });
  const W = 520, H = height, padL = 34, padB = 22, padT = 16;
  const max = Math.max(10, ...data.map((d) => d.value));
  const nice = niceMax(max);
  const plotW = W - padL - 6, plotH = H - padB - padT;
  const band = plotW / data.length;
  const barW = Math.min(24, band * 0.6);
  let s = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px">`;
  for (let k = 0; k <= 2; k++) {
    const v = (nice / 2) * k, y = padT + plotH - (v / nice) * plotH;
    s += `<line class="gridline" x1="${padL}" x2="${W - 6}" y1="${y}" y2="${y}"/><text class="axis-label" x="${padL - 6}" y="${y + 4}" text-anchor="end">${v.toLocaleString()}</text>`;
  }
  data.forEach((d, i) => {
    const x = padL + band * i + (band - barW) / 2;
    const bh = d.value > 0 ? Math.max(3, (d.value / nice) * plotH) : 0;
    const y = padT + plotH - bh;
    const r = Math.min(4, bh);
    s += `<rect class="hit" data-i="${i}" x="${padL + band * i}" y="${padT}" width="${band}" height="${plotH}"/>`;
    if (bh > 0) s += `<path class="bar${d.highlight ? ' today' : ''}" data-i="${i}" d="M${x},${y + bh} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${y + bh} Z"/>`;
    s += `<text class="axis-label" x="${x + barW / 2}" y="${H - 6}" text-anchor="middle">${d.label}</text>`;
    if (d.highlight && d.value > 0) s += `<text class="val-label" x="${x + barW / 2}" y="${y - 5}" text-anchor="middle">${d.value}</text>`;
  });
  s += '</svg>';
  wrap.innerHTML = s;
  const tip = h('div.chart-tip.hidden');
  wrap.appendChild(tip);
  wrap.querySelectorAll('.hit').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      const d = data[+el.dataset.i];
      tip.textContent = `${d.title || d.label}: ${d.value.toLocaleString()} ${unit}`;
      const box = el.getBoundingClientRect(), wb = wrap.getBoundingClientRect();
      tip.style.left = box.left - wb.left + box.width / 2 + 'px';
      tip.style.top = '6px';
      tip.classList.remove('hidden');
      wrap.querySelector(`.bar[data-i="${el.dataset.i}"]`)?.classList.add('hover');
    });
    el.addEventListener('mouseleave', () => { tip.classList.add('hidden'); wrap.querySelectorAll('.bar.hover').forEach((b) => b.classList.remove('hover')); });
  });
  // Accessible table view of the same data.
  const table = h('table.sr-only', h('caption', caption), h('tr', h('th', 'Day'), h('th', unit)), data.map((d) => h('tr', h('td', d.title || d.label), h('td', String(d.value)))));
  wrap.appendChild(table);
  return wrap;
}

function niceMax(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** days: [{date:'YYYY-MM-DD', value}] oldest first, multiple of 7 recommended. */
export function heatmap(days, unit = 'XP') {
  const max = Math.max(1, ...days.map((d) => d.value));
  const grid = h('div.heatmap', { role: 'img', 'aria-label': `Activity over the last ${days.length} days` });
  for (const d of days) {
    const l = d.value <= 0 ? 0 : Math.min(4, Math.ceil((d.value / max) * 4));
    grid.appendChild(h('span', { 'data-l': String(l), title: `${d.date}: ${d.value} ${unit}` }));
  }
  return grid;
}
