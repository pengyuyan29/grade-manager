// Chart primitives for the redesigned pages. Renderers return SVG strings; every text value is escaped.
// Charts are drawn at the real pixel width of their container (see mountFluidChart), so labels keep
// a constant 12px size instead of scaling with the card width.
import { esc, fmt, valid } from './util.js';

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const r1 = v => Math.round(v * 10) / 10;

/** Index runs of consecutive valid values; a missing value breaks the line. */
export function validRuns(values) {
  const runs = [];
  let current = [];
  (values || []).forEach((v, i) => {
    if (valid(v)) current.push(i);
    else if (current.length) { runs.push(current); current = []; }
  });
  if (current.length) runs.push(current);
  return runs;
}

/** Rough label width: CJK glyphs are about 1em wide, digits and Latin about 0.6em. */
export function textWidth(text, size = 12) {
  let width = 0;
  for (const ch of String(text ?? '')) width += ch.codePointAt(0) >= 0x2e80 ? size : size * 0.6;
  return width;
}

/** Keep the last label and every k-th label before it so that neighbours never overlap. */
function labelIndexes(labels, step) {
  const n = labels.length;
  if (!n) return new Set();
  const widest = Math.max(...labels.map(l => textWidth(l)));
  let every = 1;
  while (every < n && step * every < widest + 14) every += 1;
  const keep = new Set();
  for (let i = n - 1; i >= 0; i -= every) keep.add(i);
  return keep;
}

/**
 * Average score-rate trend with an optional lowest–highest band.
 * points: [{ label, name, avg, max, min, n }] in exam order (rates are 0–100).
 */
export function trendChart(points, opts = {}) {
  const list = Array.isArray(points) ? points : [];
  if (!list.some(p => valid(p.avg))) return '<div class="ui-empty">暂无可绘制的数据。</div>';
  const width = Math.max(260, Math.round(opts.width || 640));
  const height = Math.max(180, Math.round(opts.height || 240));
  const pad = { top: 26, right: 12, bottom: 32, left: 42 };
  const n = list.length;
  const inset = n > 1 ? Math.min(28, (width - pad.left - pad.right) / 8) : 0;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const X = i => (n === 1 ? pad.left + plotW / 2 : pad.left + inset + ((plotW - inset * 2) * i) / (n - 1));
  const Y = v => pad.top + plotH * (1 - clamp(v, 0, 100) / 100);
  const title = opts.label || '班均得分率走势';
  let svg = `<svg class="ui-chart ui-trend${opts.animate === false ? '' : ' is-animated'}" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>`;

  svg += '<g class="ui-chart-grid">';
  [0, 25, 50, 75, 100].forEach(v => {
    const y = r1(Y(v));
    svg += `<line x1="${pad.left}" x2="${width - pad.right}" y1="${y}" y2="${y}"${v === 0 ? ' class="is-base"' : ''}/><text x="${pad.left - 10}" y="${r1(y + 4)}" text-anchor="end">${v}%</text>`;
  });
  svg += '</g>';

  const labels = list.map(p => String(p.label ?? p.name ?? ''));
  const keep = labelIndexes(labels, n > 1 ? (plotW - inset * 2) / (n - 1) : plotW);
  svg += '<g class="ui-chart-axis">';
  labels.forEach((label, i) => {
    if (keep.has(i)) svg += `<text x="${r1(X(i))}" y="${height - 9}" text-anchor="middle">${esc(label)}</text>`;
  });
  svg += '</g>';

  // Each run of consecutive valid exams is drawn on its own; a missing exam keeps its slot but is not bridged.
  const runs = validRuns(list.map(p => p.avg));
  let band = '';
  let lines = '';
  runs.forEach((run, ri) => {
    if (run.length < 2) return;
    if (opts.band !== false && run.every(i => valid(list[i].max) && valid(list[i].min))) {
      const top = run.map(i => `${r1(X(i))},${r1(Y(list[i].max))}`);
      const bottom = run.slice().reverse().map(i => `${r1(X(i))},${r1(Y(list[i].min))}`);
      band += `<polygon class="ui-trend-band" points="${top.join(' ')} ${bottom.join(' ')}"/>`;
    }
    let d = '';
    let length = 0;
    run.forEach((i, k) => {
      const x = X(i);
      const y = Y(list[i].avg);
      if (k) length += Math.hypot(x - X(run[k - 1]), y - Y(list[run[k - 1]].avg));
      d += `${k ? 'L' : 'M'}${r1(x)} ${r1(y)}`;
    });
    lines += `<path class="ui-trend-line" d="${d}" style="--len:${Math.ceil(length) + 2};animation-delay:${(0.05 + ri * 0.12).toFixed(2)}s"/>`;
  });
  svg += band + lines;

  const validIdx = list.map((p, i) => (valid(p.avg) ? i : -1)).filter(i => i >= 0);
  const first = validIdx[0];
  const last = validIdx[validIdx.length - 1];
  const labelAll = validIdx.length <= 8;
  validIdx.forEach((i, k) => {
    const p = list[i];
    const x = r1(X(i));
    const y = r1(Y(p.avg));
    const isLast = i === last;
    const delay = (0.2 + k * 0.08).toFixed(2);
    const range = valid(p.max) && valid(p.min) ? `（最高 ${fmt(p.max)}% · 最低 ${fmt(p.min)}%）` : '';
    const tip = `<title>${esc(p.name || p.label)}：班均得分率 ${fmt(p.avg)}%${range}${p.n ? `，参考 ${esc(p.n)} 人` : ''}</title>`;
    svg += `<g class="ui-trend-point${isLast ? ' is-last' : ''}" style="animation-delay:${delay}s"><circle cx="${x}" cy="${y}" r="${isLast ? 5 : 4}"/>${tip}</g>`;
    if (labelAll || i === first || isLast) {
      svg += `<text class="ui-trend-value${isLast ? ' is-last' : ''}" x="${x}" y="${r1(y - 12)}" text-anchor="middle" style="animation-delay:${delay}s">${fmt(p.avg)}%</text>`;
    }
  });
  return svg + '</svg>';
}

function polar(c, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [c + r * Math.cos(a), c + r * Math.sin(a)];
}

function arc(c, r, a0, a1) {
  const [x0, y0] = polar(c, r, a0);
  const [x1, y1] = polar(c, r, a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/**
 * Ring chart. segments: [{ label, value, color }]; colours come from the application, never from data.
 * opts: { size, thickness, center, caption, unit, label }
 */
export function donutChart(segments, opts = {}) {
  const items = (segments || []).filter(s => s && valid(s.value) && s.value > 0);
  const total = items.reduce((sum, s) => sum + s.value, 0);
  if (!items.length || !(total > 0)) return '<div class="ui-empty">暂无可展示的构成数据。</div>';
  const size = opts.size || 168;
  const thickness = opts.thickness || 16;
  const c = size / 2;
  const r = (size - thickness) / 2;
  const gap = items.length > 1 ? 1.6 : 0;
  const label = opts.label || '构成占比';
  let svg = `<svg class="ui-chart ui-donut${opts.animate === false ? '' : ' is-animated'}" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>`;
  svg += `<circle class="ui-donut-track" cx="${c}" cy="${c}" r="${r}" style="stroke-width:${thickness}"/>`;
  let at = 0;
  items.forEach((s, i) => {
    const sweep = (s.value / total) * 360;
    const a0 = at + gap / 2;
    const a1 = Math.min(at + sweep - gap / 2, a0 + 359.99);
    at += sweep;
    if (a1 - a0 < 0.3) return;
    const length = (2 * Math.PI * r * (a1 - a0)) / 360;
    const share = fmt((s.value / total) * 100);
    svg += `<path class="ui-donut-seg" d="${arc(c, r, a0, a1)}" style="stroke:${esc(s.color)};stroke-width:${thickness};--len:${Math.ceil(length) + 2};animation-delay:${(0.06 + i * 0.12).toFixed(2)}s"><title>${esc(s.label)}：${fmt(s.value, 0)}${esc(opts.unit || '')}（${share}%）</title></path>`;
  });
  const center = opts.center ?? fmt(total, 0);
  svg += `<text class="ui-donut-value" x="${c}" y="${r1(c + (opts.caption ? 2 : 10))}" text-anchor="middle">${esc(center)}</text>`;
  if (opts.caption) svg += `<text class="ui-donut-caption" x="${c}" y="${r1(c + 24)}" text-anchor="middle">${esc(opts.caption)}</text>`;
  return svg + '</svg>';
}

/* ---- Fluid mounting: render at the host's width, re-render (without animation) when it changes. ---- */
const mounted = new Set();

export function mountFluidChart(host, render) {
  if (!host || typeof render !== 'function') return;
  let lastWidth = 0;
  let frame = 0;
  const draw = animate => {
    const width = Math.round(host.clientWidth);
    if (!width || width === lastWidth) return;
    lastWidth = width;
    host.innerHTML = render(width, animate);
  };
  draw(true);
  if (typeof ResizeObserver !== 'function') return;
  const observer = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!host.isConnected) { dispose(); return; }
      draw(!lastWidth);
    });
  });
  function dispose() {
    observer.disconnect();
    if (frame) cancelAnimationFrame(frame);
    mounted.delete(dispose);
  }
  observer.observe(host);
  mounted.add(dispose);
}

export function disposeFluidCharts() {
  [...mounted].forEach(dispose => dispose());
}
