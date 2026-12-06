import { icon } from './icons.js';
import { definitions, groupsFor } from './score-groups.js';
/**
 * 成绩分析引擎：统计口径、SVG 图表、智能诊断。
 * 数据由 setData(dataset) 注入；同一次渲染内保持不变。
 */
import { esc, valid, fmt, rate, avg, std, delta, signed, gpa, pct } from './util.js';
import { CHANGE_THRESHOLD, pairedRates, pairedTotalChange, previousExamFor, rateChange,
  sameSubjectSet, subjectChanges, subjectMetrics, subjectRateFor, totalRateFor } from './analysis-metrics.js';
export { CHANGE_THRESHOLD, previousExamFor, totalRateFor };

const PREFERRED = ['yw', 'sx', 'yy', 'wl', 'hx', 'sw', 'zz', 'ls', 'dl'];

let ST = {
  exams: [], students: [], classStats: {}, classes: [], SN: {}, CORE: [], ALL: [],
};

export function setData(ds) {
  ST.exams = (ds.exams || []).slice().sort((a, b) => (a.order_index || 0) - (b.order_index || 0) || a.id - b.id);
  ST.students = ds.students || [];
  ST.classStats = ds.classStats || {};
  ST.classes = ds.classes || [];
  const SN = {};
  ST.exams.forEach((e) => Object.keys(e.subjects || {}).forEach((k) => { if (!SN[k]) SN[k] = e.subjects[k].name; }));
  (ds.students || []).forEach((s) => Object.keys(s.exams || {}).forEach((eid) => {
    const ex = ST.exams.find((e) => String(e.id) === String(eid));
    if (!ex) return;
    Object.keys(ex.subjects || {}).forEach((k) => { if (!SN[k]) SN[k] = ex.subjects[k].name; });
  }));
  ST.SN = SN;
  ST.ALL = Object.keys(SN).sort((a, b) => {
    const ia = PREFERRED.indexOf(a); const ib = PREFERRED.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  // CORE = 所有出现过的科目；跨场比较时由调用方跳过该场无数据的科目
  ST.CORE = ST.exams.length ? ST.ALL.slice() : [];
  return ST;
}

export function getState() { return ST; }
export function subjName(k) { return ST.SN[k] || k; }
export function coreSubjects() { return ST.CORE; }
export function allSubjects() { return ST.ALL; }

/* ------------------------------ 基础口径 ------------------------------ */

export function examById(eid) { return ST.exams.find((e) => String(e.id) === String(eid)); }
export function latestEid() { return ST.exams.length ? ST.exams[ST.exams.length - 1].id : null; }
export function ekeys(eid) { const e = examById(eid); return e ? Object.keys(e.subjects || {}) : []; }
export function fullOf(eid, k) { const e = examById(eid); return e && e.subjects[k] ? e.subjects[k].full : undefined; }
export function totalFull(eid) { const e = examById(eid); return e ? e.total_full : undefined; }
/** 某学生有成绩记录的考试；list 可限定查看范围。 */
export function studentExams(s, list) {
  const arr = Array.isArray(list) ? list : ST.exams;
  return arr.filter((e) => s.exams && s.exams[String(e.id)]);
}
export function classStudents(eid) {
  if (!eid) return ST.students;
  return ST.students.filter((s) => s.exams && s.exams[String(eid)]);
}

function classStatBox(eid) { return ST.classStats[String(eid)] || null; }

export function subjectStat(eid, k) {
  const box = classStatBox(eid);
  if (box && box.subs && box.subs[k]) return box.subs[k];
  const list = classStudents(eid);
  const vals = list.map((s) => (s.exams[String(eid)].subs || {})[k]).filter((x) => x && valid(x.s)).map((x) => x.s);
  const mx = vals.length ? Math.max(...vals) : null;
  const full = fullOf(eid, k) || 100;
  return {
    n: vals.length,
    avg: avg(vals),
    max: mx,
    min: vals.length ? Math.min(...vals) : null,
    maxNames: mx === null ? [] : list.filter(s => s.exams[eid]?.subs?.[k]?.s === mx).map(s => s.name),
    pass: vals.filter((x) => x >= full * 0.6).length,
    exc: vals.filter((x) => x >= full * 0.8).length,
  };
}

export function classTotalStat(eid) {
  const box = classStatBox(eid);
  if (box && box.total) return box.total;
  const vals = classStudents(eid).map((s) => (s.exams[String(eid)].total || {}).s).filter(valid);
  return { n: vals.length, avg: avg(vals), max: vals.length ? Math.max(...vals) : null, min: vals.length ? Math.min(...vals) : null };
}

/** 班级参考人数（有本次考试记录的人数）。 */
export function takers(eid) {
  const box = classStatBox(eid);
  return box && box.takers ? box.takers : classStudents(eid).length;
}

/** 某场考试的总分榜单（降序），用于分布与目标差。 */
export function totalBoard(eid) {
  const box = classStatBox(eid);
  if (box && box.totalBoard && box.totalBoard.length) return box.totalBoard;
  return classStudents(eid).map((s) => (s.exams[String(eid)].total || {}).s).filter(valid).sort((a, b) => b - a);
}

export function rankDispersion(eid, s) {
  const rec = s.exams[String(eid)];
  if (!rec) return null;
  const positions = ekeys(eid).map(k => {
    const rank = valid(subjectRateFor(examById(eid), rec, k)) ? rec.subs[k].cr : null;
    const n = subjectStat(eid, k).n;
    return Number.isInteger(rank) && rank >= 1 && rank <= n && n > 1 ? ((rank - 1) / (n - 1)) * 100 : null;
  }).filter(valid);
  return positions.length >= 3 ? std(positions) : null;
}

export function personalSubjects(student, exams) {
  return subjectMetrics(student, exams, subjectStat);
}

export function orderedStudents() {
  const eid = latestEid();
  return ST.students.slice().sort((a, b) => {
    const ra = ((a.exams[String(eid)] || {}).total || {}).cr;
    const rb = ((b.exams[String(eid)] || {}).total || {}).cr;
    return (valid(ra) ? ra : 9999) - (valid(rb) ? rb : 9999) || String(a.name).localeCompare(String(b.name), 'zh-CN');
  });
}

export function badge(d) {
  if (!valid(d)) return '<span class="badge flat">—</span>';
  if (d === 0) return '<span class="badge flat">持平</span>';
  return d > 0 ? `<span class="badge up" role="img" aria-label="上升 ${fmt(d, 0)} 名">${icon('up')}${fmt(d, 0)}</span>` : `<span class="badge down" role="img" aria-label="下降 ${fmt(-d, 0)} 名">${icon('down')}${fmt(-d, 0)}</span>`;
}

function svgStart(w, h, label) {
  return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet"><title>${esc(label)}</title>`;
}

/* 带"描线"动效的线段：按实际长度设置虚线，动画把 dashoffset 归零 */
function seg(x1, y1, x2, y2, color, width, delay) {
  const L = Math.hypot(x2 - x1, y2 - y1);
  const n = L.toFixed(2);
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}" class="ck-line" stroke-dasharray="${n}" stroke-dashoffset="${n}" style="animation-delay:${(delay || 0).toFixed(2)}s"/>`;
}

/* 带"弹出"动效的圆点 */
function dot(cx, cy, r, color, delay, title, label) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="#fff" stroke-width="1.5" class="ck-dot" style="animation-delay:${(delay || 0).toFixed(2)}s">${title || ''}</circle>${label || ''}`;
}

const LINE_COLORS = { yw: 'var(--primary)', sx: '#16a34a', yy: '#d97706', wl: '#9333ea', hx: '#dc2626', sw: '#0d9488', zz: '#0284c7', ls: '#7c3aed', dl: '#ca8a04' };
export function subjColor(k) { return LINE_COLORS[k] || 'var(--primary)'; }

/* ------------------------------ 范围聚合（多场考试） ------------------------------ */
/** 一场考试的班级总分得分率概况。 */
export function examAvgRate(e) {
  const vals = classStudents(e.id).map((s) => totalRateFor(e, s.exams[e.id])).filter(valid);
  return {
    n: vals.length,
    avg: avg(vals),
    max: vals.length ? Math.max(...vals) : null,
    min: vals.length ? Math.min(...vals) : null,
  };
}

/** 区间班级概况：逐次班均得分率 + 区间整体。 */
export function rangeOverview(exams) {
  const rows = (exams || []).map((e) => ({ exam: e, ...examAvgRate(e) }));
  const ok = rows.filter((r) => valid(r.avg));
  const sorted = ok.slice().sort((a, b) => b.avg - a.avg);
  return {
    rows,
    n: rows.length,
    avg: avg(ok.map((r) => r.avg)),
    best: sorted[0] || null,
    worst: sorted.length ? sorted[sorted.length - 1] : null,
    first: ok.length ? ok[0] : null,
    last: ok.length ? ok[ok.length - 1] : null,
  };
}

/** 区间单科统计：跨卷统一用得分率，及格/优秀按各自满分判定。 */
export function rangeSubjectStat(exams, k) {
  const arr = (exams || []).filter((e) => e.subjects && e.subjects[k]);
  const entries = [];
  arr.forEach((e) => {
    const full = e.subjects[k].full;
    classStudents(e.id).forEach((s) => {
      const sub = ((s.exams[String(e.id)] || {}).subs || {})[k];
      if (!sub || !valid(sub.s)) return;
      const r = rate(sub.s, full);
      if (!valid(r)) return;
      entries.push({ name: s.name, s: sub.s, full, r, exam: e });
    });
  });
  const fulls = Array.from(new Set(arr.map((e) => e.subjects[k].full)));
  const rs = entries.map((x) => x.r);
  const best = entries.slice().sort((a, b) => b.r - a.r)[0] || null;
  return {
    n: entries.length,
    exams: arr.length,
    full: fulls.length === 1 ? fulls[0] : null,
    multiFull: fulls.length > 1,
    rawAvg: entries.length ? avg(entries.map((x) => x.s)) : null,
    avgRate: avg(rs),
    maxRate: rs.length ? Math.max(...rs) : null,
    minRate: rs.length ? Math.min(...rs) : null,
    pass: entries.filter((x) => x.r >= 60).length,
    exc: entries.filter((x) => x.r >= 80).length,
    topNames: best ? entries.filter((x) => x.r === best.r).map((x) => x.name) : [],
    topExam: best ? best.exam : null,
  };
}

/** 某学生在区间内的汇总。 */
export function rangeStudent(s, exams) {
  const recs = (exams || []).map((e) => ({ e, r: s.exams[String(e.id)] })).filter((x) => x.r);
  if (!recs.length) return null;
  const rated = recs.map((x) => ({ ...x, rate: totalRateFor(x.e, x.r) })).filter((x) => valid(x.rate));
  const rates = rated.map((x) => x.rate);
  const crs = recs.map((x) => (x.r.total || {}).cr).filter(valid);
  const grs = recs.map((x) => (x.r.total || {}).gr).filter(valid);
  const best = rated.slice().sort((a, b) => b.rate - a.rate)[0] || null;
  const worst = rated.slice().sort((a, b) => a.rate - b.rate)[0] || null;
  return {
    recs,
    n: recs.length,
    rated: rated.length,
    avgRate: avg(rates),
    bestRate: rates.length ? Math.max(...rates) : null,
    worstRate: rates.length ? Math.min(...rates) : null,
    avgCr: avg(crs),
    avgGr: avg(grs),
    first: recs[0],
    last: recs[recs.length - 1],
    best,
    worst,
  };
}

/** 区间综合榜：按平均得分率降序，同分并列。 */
export function rangeBoard(exams) {
  const list = ST.students
    .map((s) => ({ s, a: rangeStudent(s, exams) }))
    .filter((x) => x.a && x.a.rated)
    .sort((x, y) => y.a.avgRate - x.a.avgRate || String(x.s.name).localeCompare(String(y.s.name), 'zh-CN'));
  let prev = null;
  let rank = 0;
  return list.map((x, i) => {
    if (prev === null || x.a.avgRate !== prev) { rank = i + 1; prev = x.a.avgRate; }
    return { s: x.s, a: x.a, rank };
  });
}

/** 区间偏科指数（各次考试离散度的平均）。 */
export function rangeDispersion(exams, s) {
  const vs = (exams || []).map((e) => rankDispersion(e.id, s)).filter(valid);
  return vs.length ? avg(vs) : null;
}

/** 区间内出现过的全部科目（按标准顺序）；各科覆盖场次由统计表单独呈现。 */
export function rangeSubjects(exams) {
  const arr = exams || [];
  if (!arr.length) return [];
  const ks = Array.from(new Set(arr.flatMap((e) => Object.keys(e.subjects || {}))));
  return ks.sort((a, b) => ST.ALL.indexOf(a) - ST.ALL.indexOf(b));
}

/* ------------------------------ 图表 ------------------------------ */

export function trendLines(s, single, list) {
  // 保留无分的场次作为空点，避免跨越缺考画出连续走势。
  const xs = Array.isArray(list) ? list : ST.exams;
  const displayKeys = single === 'all' ? rangeSubjects(xs) : [single];
  const keys = displayKeys.filter(k => xs.some(e => valid(subjectRateFor(e, s.exams?.[e.id], k))));
  if (!keys.length) return '<div class="empty">暂无可绘制的成绩数据。</div>';
  const n = xs.length; const w = 620; const h = 300; const left = 42; const right = 16; const top = 18; const bottom = 38;
  const plotW = w - left - right; const plotH = h - top - bottom;
  const X = (i) => (n === 1 ? left + plotW / 2 : left + (plotW * i) / (n - 1));
  const Y = (v) => top + plotH * (1 - Math.min(v, 100) / 100);
  let html = svgStart(w, h, '各科历次考试得分率走势');
  [0, 25, 50, 75, 100].forEach((v) => {
    html += `<line x1="${left}" y1="${Y(v)}" x2="${w - right}" y2="${Y(v)}" stroke="var(--line)"/><text x="${left - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${v}%</text>`;
  });
  xs.forEach((e, i) => { html += `<text x="${X(i)}" y="${h - 12}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(e.short || e.name)}</text>`; });
  keys.forEach((k, ki) => {
    const base = 0.12 + ki * 0.1;
    const vals = xs.map(e => subjectRateFor(e, s.exams?.[e.id], k));
    for (let i = 0; i < vals.length - 1; i += 1) {
      if (valid(vals[i]) && valid(vals[i + 1])) html += seg(X(i), Y(vals[i]), X(i + 1), Y(vals[i + 1]), subjColor(k), single === 'all' ? 2 : 3, base + i * 0.14);
    }
    vals.forEach((v, i) => {
      if (!valid(v)) return;
      const sub = (s.exams[String(xs[i].id)].subs || {})[k] || {};
      const d = base + i * 0.14 + 0.1;
      const title = `<title>${esc(xs[i].name)} ${subjName(k)}：${fmt(sub.s, 0)}/${fullOf(xs[i].id, k)}，得分率 ${fmt(v)}%</title>`;
      const lb = single !== 'all' ? `<text class="ck-lbl" style="animation-delay:${d.toFixed(2)}s" x="${X(i)}" y="${Y(v) - 11}" text-anchor="middle" font-size="11" font-weight="700" fill="${subjColor(k)}">${fmt(v)}%</text>` : '';
      html += dot(X(i), Y(v), single === 'all' ? 4 : 5.5, subjColor(k), d, title, lb);
    });
  });
  return html + '</svg>';
}

export function comparisonChart(eid, keys, before, after, oldLabel, newLabel) {
  const w = 620; const left = 52; const plot = w - left - 70; const h = keys.length * 48 + 36;
  let html = svgStart(w, h, '本人与班均对比');
  for (let v = 0; v <= 100; v += 25) {
    const x = left + (plot * v) / 100;
    html += `<line x1="${x}" y1="12" x2="${x}" y2="${h - 22}" stroke="var(--line)"/><text x="${x}" y="${h - 6}" text-anchor="middle" font-size="10" fill="var(--muted)">${v}%</text>`;
  }
  keys.forEach((k, i) => {
    const y = 16 + i * 48; const a = before(k); const b = after(k);
    html += `<text x="0" y="${y + 18}" font-size="12" fill="var(--muted)">${subjName(k)}</text>`;
    [[a, y, 'var(--line-strong)', oldLabel, 0], [b, y + 17, 'var(--primary)', newLabel, 0.12]].forEach(([v, yy, color, label, d]) => {
      if (valid(v)) html += `<rect class="ck-bar-x" style="animation-delay:${(0.08 + i * 0.07 + d).toFixed(2)}s" x="${left}" y="${yy}" width="${Math.max(1, (plot * Math.min(v, 100)) / 100)}" height="11" rx="3" fill="${color}"><title>${subjName(k)} ${label}：${fmt(v)}%</title></rect>`;
      else html += `<text class="ck-lbl" style="animation-delay:${(0.08 + i * 0.07 + d).toFixed(2)}s" x="${left + 4}" y="${yy + 9}" font-size="10" fill="var(--muted)">缺考</text>`;
    });
    html += `<text class="ck-lbl" style="animation-delay:${(0.2 + i * 0.07).toFixed(2)}s" x="${w - 2}" y="${y + 18}" text-anchor="end" font-size="12" fill="var(--muted)">${fmt(b)}${valid(b) ? '%' : ''}</text>`;
  });
  return html + '</svg>';
}

export function radar(eid, s) {
  const ks = ekeys(eid); const N = ks.length; const cx = 200; const cy = 155; const r = 108; const w = 400; const h = 310;
  if (!N) return '<div class="empty">暂无科目数据。</div>';
  const point = (i, v) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / N;
    return [cx + Math.cos(a) * r * v / 100, cy + Math.sin(a) * r * v / 100];
  };
  let html = svgStart(w, h, '各科得分率雷达');
  [25, 50, 75, 100].forEach((v, gi) => { html += `<polygon class="ck-grid" style="animation-delay:${(gi * 0.05).toFixed(2)}s" points="${ks.map((k, i) => point(i, v).join(',')).join(' ')}" fill="none" stroke="var(--line-2)"/>`; });
  ks.forEach((k, i) => {
    const p = point(i, 100); const q = point(i, 124);
    html += `<line x1="${cx}" y1="${cy}" x2="${p[0]}" y2="${p[1]}" stroke="var(--line)"/><text x="${q[0]}" y="${q[1] + 4}" text-anchor="middle" fill="var(--muted)" font-size="12">${subjName(k)}</text>`;
  });
  const v = ks.map((k) => rate(((s.exams[String(eid)].subs || {})[k] || {}).s, fullOf(eid, k)));
  const a = ks.map((k) => rate(subjectStat(eid, k).avg, fullOf(eid, k)));
  if (a.every(valid)) html += `<polygon class="ck-poly" style="animation-delay:.12s" points="${a.map((vv, i) => point(i, vv).join(',')).join(' ')}" fill="var(--primary-weak)" fill-opacity=".6" stroke="var(--primary-2)" stroke-dasharray="5 3" stroke-width="1.5"/>`;
  if (v.every(valid)) html += `<polygon class="ck-poly" style="animation-delay:.24s" points="${v.map((vv, i) => point(i, vv).join(',')).join(' ')}" fill="var(--primary)" fill-opacity=".13" stroke="var(--primary)" stroke-width="2"/>`;
  else html += `<text x="${cx}" y="${cy}" text-anchor="middle" fill="var(--muted)" font-size="12">单科缺失，未绘制完整轮廓</text>`;
  return html + '</svg>';
}

export function rankTrend(s, list) {
  const xs = Array.isArray(list) ? list : ST.exams;
  const ranks = xs.map(e => s.exams?.[e.id]?.total || {});
  if (ranks.filter(t => valid(t.cr) || valid(t.gr)).length < 2) return '';
  const W = 620; const H = 250; const left = 46; const top = 16; const plotW = W - left - 34; const plotH = H - top - 48;
  const maxR = Math.max(10, ...ranks.flatMap(t => [t.cr, t.gr].filter(valid)));
  const X = (i) => left + plotW * (xs.length === 1 ? 0.5 : i / (xs.length - 1));
  const Y = (r) => top + (plotH * (r - 1)) / Math.max(1, maxR - 1);
  let html = svgStart(W, H, '总分排名走势');
  [1, Math.round(maxR / 2), maxR].forEach((r) => {
    const y = Y(r);
    html += `<line x1="${left}" y1="${y}" x2="${W - 34}" y2="${y}" stroke="var(--line)"/><text x="${left - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="var(--muted)">第${r}</text>`;
  });
  let lg = '';
  [['cr', '班名次', 'var(--primary)'], ['gr', '级名次', '#9333ea']].forEach(([k, label, color], si) => {
    const base = 0.1 + si * 0.16;
    const pts = ranks.map((t, i) => ({ i, v: t[k] })).filter(p => valid(p.v));
    if (!pts.length) return;
    lg += `<span><i style="background:${color}"></i>${label}</span>`;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1]; const b = pts[i];
      if (b.i === a.i + 1) html += seg(X(a.i), Y(a.v), X(b.i), Y(b.v), color, 2, base + i * 0.16);
    }
    pts.forEach((p, pi) => {
      const d = base + pi * 0.16 + 0.1;
      const title = `<title>${esc(xs[p.i].name)} ${label}第${p.v}名</title>`;
      const lb = `<text class="ck-lbl" style="animation-delay:${d.toFixed(2)}s" x="${X(p.i)}" y="${Y(p.v) - 9}" text-anchor="middle" font-size="10" font-weight="700" fill="${color}">${p.v}</text>`;
      html += dot(X(p.i), Y(p.v), 4, color, d, title, lb);
    });
  });
  xs.forEach((e, i) => { html += `<text x="${X(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="var(--muted)">${esc(e.short || e.name)}</text>`; });
  return `<div class="legend">${lg}</div>${html}</svg>`;
}

export function hbars(items, label) {
  if (!items.length) return '<div class="empty">暂无可展示的数据。</div>';
  const w = 620; const rowH = 32; const h = items.length * rowH + 36; const left = 76; const plot = w - left - 40; const mid = left + plot / 2;
  const max = Math.max(1, ...items.map((x) => Math.abs(x.v)));
  let html = svgStart(w, h, label);
  html += `<line x1="${mid}" y1="8" x2="${mid}" y2="${h - 24}" stroke="var(--line-strong)"/>`;
  items.forEach((x, i) => {
    const y = 12 + i * rowH; const bw = (plot / 2) * Math.abs(x.v) / max; const x0 = x.v >= 0 ? mid : mid - bw;
    const d = (0.06 + i * 0.05).toFixed(2);
    html += `<text x="0" y="${y + 16}" font-size="12" fill="var(--muted)">${esc(x.label)}</text>`;
    html += `<rect class="ck-bar-x${x.v >= 0 ? '' : ' from-right'}" style="animation-delay:${d}s" x="${x0}" y="${y + 4}" width="${Math.max(bw, 2)}" height="14" rx="3" fill="${x.v >= 0 ? '#16a34a' : '#dc2626'}"><title>${esc(x.label)}：${x.v > 0 ? '+' : ''}${x.v}</title></rect>`;
    html += `<text class="ck-lbl" style="animation-delay:${(+d + 0.16).toFixed(2)}s" x="${x.v >= 0 ? x0 + bw + 5 : x0 - 5}" y="${y + 16}" font-size="11" fill="var(--muted)" text-anchor="${x.v >= 0 ? 'start' : 'end'}">${x.v > 0 ? '+' : ''}${x.v}</text>`;
  });
  return html + '</svg>';
}

export function distChart(scores, step, unit) {
  if (!scores.length) return '<div class="empty">暂无成绩数据。</div>';
  const s = step || 50;
  const u = unit || '';
  const lo = Math.floor(Math.min(...scores) / s) * s;
  const hi = Math.ceil((Math.max(...scores) + 0.01) / s) * s;
  const bins = [];
  for (let x = lo; x < hi; x += s) {
    const up = x + s;
    bins.push({ label: `${fmt(x, 0)}~${fmt(up, 0)}${u}`, count: scores.filter((v) => v >= x && v < up).length });
  }
  const mx = Math.max(1, ...bins.map((b) => b.count));
  const w = Math.max(560, bins.length * 78 + 60); const h = 250; const left = 30; const bottom = 208; const plot = 168; const bw = 52;
  const stepX = (w - left - 30) / bins.length;
  let html = svgStart(w, h, '成绩分布');
  bins.forEach((b, i) => {
    const x = left + i * stepX + (stepX - bw) / 2; const bh = (b.count / mx) * plot;
    const d = (0.05 + i * 0.06).toFixed(2);
    html += `<rect class="ck-bar-y" style="animation-delay:${d}s" x="${x}" y="${bottom - bh}" width="${bw}" height="${bh}" rx="4" fill="var(--primary)" opacity="${0.5 + 0.5 * (b.count / mx)}"><title>${b.label}：${b.count}人</title></rect>`;
    html += `<text class="ck-lbl" style="animation-delay:${(+d + 0.2).toFixed(2)}s" x="${x + bw / 2}" y="${bottom - bh - 8}" text-anchor="middle" font-size="12" fill="#33475f">${b.count}</text>`;
    html += `<text class="ck-lbl" style="animation-delay:${d}s" x="${x + bw / 2}" y="${bottom + 18}" text-anchor="middle" font-size="10" fill="#6b7d91">${b.label}</text>`;
  });
  return html + '</svg>';
}

/* ------------------------------ 环形图 / 仪表盘 ------------------------------ */

/** 极坐标取点：以 12 点为 0°、顺时针为正。 */
function polar(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

/** 圆弧 path（从 a0 顺时针扫到 a1，角度以 12 点为 0°）。 */
function arcPath(cx, cy, r, a0, a1) {
  const p0 = polar(cx, cy, r, a0);
  const p1 = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}

function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

/** 得分率四档口径（与及格 60% / 优秀 80% 的既有口径一致）。 */
export const RATE_BANDS = [
  { label: '优秀', cond: '≥80%', color: '#16a34a' },
  { label: '良好', cond: '70~80%', color: 'var(--primary)' },
  { label: '及格', cond: '60~70%', color: '#d97706' },
  { label: '待提高', cond: '<60%', color: '#dc2626' },
];

/** 得分率 → 档位下标（0 优秀 … 3 待提高）；无效返回 -1。 */
export function bandIndex(r) {
  if (!valid(r)) return -1;
  if (r >= 80) return 0;
  if (r >= 70) return 1;
  if (r >= 60) return 2;
  return 3;
}

/** 一组得分率折成四档（含人数与占比）。 */
export function bandCounts(rates) {
  const cnt = [0, 0, 0, 0];
  (rates || []).forEach((r) => { const i = bandIndex(r); if (i >= 0) cnt[i] += 1; });
  const total = cnt.reduce((a, b) => a + b, 0);
  return RATE_BANDS.map((b, i) => ({
    label: b.label, cond: b.cond, color: b.color, value: cnt[i],
    share: total ? (cnt[i] / total) * 100 : 0,
  }));
}

/**
 * 环形饼图。segs: [{ label, value, color, note? }]
 * opts: { title, big, small, unit, legend:boolean }
 */
export function donutChart(segs, opts) {
  const o = opts || {};
  const all = (segs || []).filter((x) => x && valid(x.value) && x.value >= 0);
  const items = all.filter((x) => x.value > 0);
  const total = items.reduce((a, b) => a + b.value, 0);
  if (!items.length || !(total > 0)) return '<div class="empty">暂无可展示的构成数据。</div>';

  const w = 300; const h = 218;
  const cx = 150; const cy = 112; const r = 74; const sw = 26;
  let acc = 0;
  let html = svgStart(w, h, o.title || '构成占比');
  html += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="${sw}"/>`;
  items.forEach((x, i) => {
    const frac = x.value / total;
    let sweep = frac * 360;
    if (sweep > 359.99) sweep = 359.99;              // 满圆时留一丝缝，避免起终点退化
    const len = (2 * Math.PI * r) * (sweep / 360);
    const d = arcPath(cx, cy, r, acc, acc + sweep);
    const delay = (0.1 + i * 0.13).toFixed(2);
    html += `<path class="ck-arc" style="animation-delay:${delay}s" d="${d}" fill="none" stroke="${x.color}"
      stroke-width="${sw}" stroke-linecap="butt" stroke-dasharray="${len.toFixed(2)}" stroke-dashoffset="${len.toFixed(2)}"
      ><title>${esc(x.label)}：${fmt(x.value, 0)}${esc(o.unit || '')}（${fmt(frac * 100)}%）</title></path>`;
    acc += sweep;
  });
  html += `<text class="ck-lbl" style="animation-delay:.5s" x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="30" font-weight="800" fill="var(--text)">${esc(o.big == null ? fmt(total, 0) : o.big)}</text>`;
  html += `<text class="ck-lbl" style="animation-delay:.56s" x="${cx}" y="${cy + 19}" text-anchor="middle" font-size="11.5" fill="var(--muted)">${esc(o.small || o.unit || '')}</text>`;
  html += '</svg>';

  if (o.legend === false) return html;
  // 图例列出全部档位（含 0），口径完整；环上只画有数据的段。
  const rows = all.map((x) => {
    const share = total ? (x.value / total) * 100 : 0;
    return `<div class="dl${x.value > 0 ? '' : ' zero'}"><i style="background:${x.color}"></i>
      <span class="t">${esc(x.label)}${x.note ? `<em>${esc(x.note)}</em>` : ''}</span>
      <span class="n">${fmt(x.value, 0)}${esc(o.unit || '')}</span>
      <span class="p">${fmt(share)}%</span></div>`;
  }).join('');
  return `${html}<div class="dlegend">${rows}</div>`;
}

/**
 * 半圆仪表盘。value 为 0~100 的得分率。
 * opts: { title, label, unit, note }
 */
export function gauge(value, opts) {
  const o = opts || {};
  const v = valid(value) ? clamp(value, 0, 100) : 0;
  const has = valid(value);
  const w = 280; const h = 222;
  const cx = 140; const cy = 150; const r = 92; const sw = 19;
  const A0 = 270; const A1 = 450;                    // 9 点 → 12 点 → 3 点
  const ang = A0 + (v / 100) * 180;
  const color = !has ? 'var(--faint)' : v >= 80 ? '#16a34a' : v >= 70 ? 'var(--primary)' : v >= 60 ? '#d97706' : '#dc2626';

  let html = svgStart(w, h, o.title || '得分率仪表盘');
  html += `<path d="${arcPath(cx, cy, r, A0, A1)}" fill="none" stroke="var(--surface-2)" stroke-width="${sw}" stroke-linecap="round"/>`;

  // 刻度线：50 的整数倍加长
  [0, 25, 50, 75, 100].forEach((t, i) => {
    const a = A0 + (t / 100) * 180;
    const p1 = polar(cx, cy, r + sw / 2 + 2, a);
    const p2 = polar(cx, cy, r + sw / 2 + (t % 50 === 0 ? 12 : 7), a);
    html += `<line class="ck-grid" style="animation-delay:${(0.04 + i * 0.03).toFixed(2)}s" x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="#c7d2e3" stroke-width="2" stroke-linecap="round"/>`;
  });

  // 进度弧 + 末端光点
  if (has && v > 0.5) {
    const len = Math.PI * r * (v / 100);
    html += `<path class="ck-arc" style="animation-delay:.14s" d="${arcPath(cx, cy, r, A0, ang)}" fill="none" stroke="${color}"
      stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${len.toFixed(2)}" stroke-dashoffset="${len.toFixed(2)}"
      ><title>${esc(o.label || '得分率')}：${fmt(v)}%</title></path>`;
    const pe = polar(cx, cy, r, ang);
    html += `<circle class="ck-dot" style="animation-delay:.82s" cx="${pe.x.toFixed(1)}" cy="${pe.y.toFixed(1)}" r="${(sw / 2 - 3).toFixed(1)}" fill="#fff" stroke="${color}" stroke-width="3"/>`;
  }

  // 指针（从圆心指向当前刻度）
  html += `<g class="ck-needle" style="--nd:${ang.toFixed(2)}deg; transform-origin:${cx}px ${cy}px">
    <line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - r + 15}" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="6.5" fill="#fff" stroke="${color}" stroke-width="3"/></g>`;

  // 刻度数字
  const ticks = [[0, '0'], [50, '50'], [100, '100']];
  ticks.forEach(([t, lb]) => {
    const a = A0 + (t / 100) * 180;
    const p = polar(cx, cy, r + sw / 2 + 24, a);
    html += `<text class="ck-lbl" style="animation-delay:.4s" x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" fill="var(--faint)">${lb}</text>`;
  });

  html += `<text class="ck-lbl" style="animation-delay:.46s" x="${cx}" y="${cy + 34}" text-anchor="middle" font-size="30" font-weight="800" fill="${color}">${has ? fmt(v) : '—'}<tspan font-size="15" font-weight="600" fill="var(--faint)">%</tspan></text>`;
  if (o.label) html += `<text class="ck-lbl" style="animation-delay:.52s" x="${cx}" y="${cy + 55}" text-anchor="middle" font-size="11.5" fill="var(--muted)">${esc(o.label)}</text>`;
  return html + '</svg>';
}

/** 一场考试全员的总分得分率清单（有效值）。 */
export function totalRates(eid) {
  const e = examById(eid);
  if (!e) return [];
  return classStudents(eid)
    .map((s) => totalRateFor(e, s.exams[eid]))
    .filter(valid);
}

export function completeTotalScores(eid) {
  const exam = examById(eid);
  return classStudents(eid).flatMap(s => {
    const record = s.exams[eid];
    return valid(totalRateFor(exam, record)) ? [record.total.s] : [];
  }).sort((a, b) => b - a);
}

/** 一场考试各科班均得分率（用于构成环形图）；只保留有效且大于 0 的科目。 */
export function subjectAvgRates(eid) {
  const e = examById(eid);
  if (!e) return [];
  return Object.keys(e.subjects || {})
    .map((k) => ({ k, v: rate(subjectStat(eid, k).avg, fullOf(eid, k)) }))
    .filter((x) => valid(x.v) && x.v > 0);
}

/* 区间班级走势：折线＝班均得分率，浅色带＝本人群最高～最低得分率区间。 */
export function rangeClassTrend(exams) {
  const rows = (exams || []).map((e) => ({ e, ...examAvgRate(e) }));
  if (!rows.some(r => valid(r.avg))) return '<div class="empty">暂无可绘制的数据。</div>';
  const w = 620; const h = 300; const left = 44; const right = 18; const top = 22; const bottom = 40;
  const plotW = w - left - right; const plotH = h - top - bottom;
  const n = rows.length;
  const X = (i) => (n === 1 ? left + plotW / 2 : left + (plotW * i) / (n - 1));
  const Y = (v) => top + plotH * (1 - Math.min(Math.max(v, 0), 100) / 100);
  let html = svgStart(w, h, '区间班级得分率走势');
  [0, 25, 50, 75, 100].forEach((v) => {
    html += `<line x1="${left}" y1="${Y(v)}" x2="${w - right}" y2="${Y(v)}" stroke="var(--line)"/><text x="${left - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="10" fill="var(--muted)">${v}%</text>`;
  });
  // 每段连续有效的场次单独绘制。缺数据的考试保留横坐标，不连线也不填色。
  for (let start = 0; start < n;) {
    if (!valid(rows[start].avg)) { start++; continue; }
    let end = start + 1;
    while (end < n && valid(rows[end].avg)) end++;
    if (end - start > 1) {
      const ids = rows.slice(start,end).map((_,i) => start+i);
      const up = ids.map(i => `${X(i).toFixed(1)},${Y(rows[i].max).toFixed(1)}`).join(' ');
      const dn = ids.reverse().map(i => `${X(i).toFixed(1)},${Y(rows[i].min).toFixed(1)}`).join(' ');
      html += `<polygon class="ck-poly" points="${up} ${dn}" fill="var(--primary)" fill-opacity=".09" stroke="none"/>`;
      for (let i = start; i < end-1; i++) html += seg(X(i), Y(rows[i].avg), X(i+1), Y(rows[i+1].avg), 'var(--primary)', 3, 0.1+i*0.14);
    }
    start = end;
  }
  rows.forEach((r, i) => {
    html += `<text x="${X(i)}" y="${h - 14}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(r.e.short || r.e.name)}</text>`;
    if (!valid(r.avg)) return;
    const d = 0.18 + i * 0.14;
    const title = `<title>${esc(r.e.name)}：班均得分率 ${fmt(r.avg)}%（最高 ${fmt(r.max)}% / 最低 ${fmt(r.min)}%），参考 ${r.n} 人</title>`;
    const lb = `<text class="ck-lbl" style="animation-delay:${d.toFixed(2)}s" x="${X(i)}" y="${Y(r.avg) - 11}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--primary)">${fmt(r.avg)}%</text>`;
    html += dot(X(i), Y(r.avg), 5, 'var(--primary)', d, title, lb);
  });
  return html + '</svg>';
}

/* ------------------------------ 诊断 ------------------------------ */

function describePairs(result) {
  if (!result.n) return '没有两场均有有效成绩的学生。';
  return `共同样本 ${result.n} 人，平均变化 ${signed(result.change)} 个百分点；上升 ${result.up} 人、下降 ${result.down} 人、变化不足 ${CHANGE_THRESHOLD} 个百分点 ${result.flat} 人。${result.n < 3 ? '样本少，只作记录。' : ''}`;
}

export function subjectSweep(list) {
  const exams = Array.isArray(list) ? list : ST.exams;
  if (exams.length < 2) return '<div class="empty">当前范围没有两场考试，暂无可比数据。</div>';
  const title = (first, last) => `${esc(first.short || first.name)} → ${esc(last.short || last.name)}`;
  const first = exams[0], last = exams.at(-1);
  const total = pairedTotalChange(ST.students, first, last);
  const totalText = sameSubjectSet(first, last) ? describePairs(total) : '两场科目组成不同，不比较总分。';
  const subjects = rangeSubjects(exams).map(k => {
    const included = exams.filter(e => e.subjects?.[k]);
    const a = included[0], b = included.at(-1);
    if (included.length === 1) return `<li><b>${esc(subjName(k))}</b>：范围内只考一场（${esc(a.short || a.name)}）。</li>`;
    const result = pairedRates(ST.students.map(s => ({
      a: subjectRateFor(a, s.exams?.[a.id], k), b: subjectRateFor(b, s.exams?.[b.id], k),
    })));
    return `<li><b>${esc(subjName(k))}</b>（${title(a, b)}）：${describePairs(result)}</li>`;
  });
  return `<div class="rec"><b>总分观察</b>（${title(first, last)}）：${totalText}</div>
    <ul>${subjects.join('')}</ul>
    <p class="hint">同一科只比较范围内首末两场；每人必须两场都有成绩。变动达到 ±${CHANGE_THRESHOLD} 个百分点才计为上升或下降。得分率变化不说明试卷难度或学习原因。</p>`;
}

function personalContext(student, list, { baselineExams } = {}) {
  const exams = Array.isArray(list) ? list : ST.exams;
  const current = exams.length === 1 ? exams[0] : studentExams(student, exams).at(-1);
  const record = student.exams?.[current?.id];
  const previous = previousExamFor(student, current, baselineExams ?? exams);
  return { current, record, previous, changes: subjectChanges(student, previous, current) };
}

function subjectObservations({ rows, best, watch, basis }) {
  if (!rows.length) return '<p>暂无有效单科成绩。</p>';
  const method = basis === 'class-gap' ? '与同期班均的差' : basis === 'period-rate' ? '本人区间平均得分率' : '本场本人得分率';
  const describe = row => {
    const detail = basis === 'class-gap' ? `${signed(row.gap)} 个百分点，班均 ${row.sample} 人`
      : `${fmt(row.own)}%${basis === 'period-rate' ? `，${row.count} 场有成绩` : ''}`;
    return `<b>${esc(row.name)}</b>（${detail}）`;
  };
  const observations = [];
  if (best) observations.push(`${basis === 'class-gap' ? '高于班均最多' : '得分率最高'} ${describe(best)}`);
  if (watch) observations.push(`${basis === 'class-gap' ? '低于班均最多' : '得分率最低'} ${describe(watch)}`);
  if (!observations.length) observations.push(rows.length < 2 ? `只有一科有成绩：${describe(rows[0])}` : '按当前口径没有可区分的高低项');
  return `<p>${icon('balance')} <b>学科观察</b>（${method}）：${observations.join('；')}。</p>`;
}

export function diagnose(student, list, options) {
  const { current, record, previous, changes } = personalContext(student, list, options);
  if (!current) return '<p>所选范围内暂无成绩数据。</p>';
  if (!record) return `<p>「${esc(current.name)}」没有成绩记录，可能是缺考或尚未录入。</p>`;
  const now = totalRateFor(current, record);
  const scoreText = valid(now) ? `完整总分 ${fmt(record.total.s)} / ${fmt(current.total_full)}，得分率 ${fmt(now)}%`
    : '暂无完整总分，只解读已录单科';
  const out = [`<p>${icon('papers')} <b>本场记录</b>：${esc(current.name)}，${scoreText}。</p>`];
  const subject = personalSubjects(student, [current]);
  out.push(subjectObservations(subject));
  if (subject.rows.length > 1) {
    const rates = subject.rows.map(row => row.own);
    out.push(`<p>${icon('ruler')} <b>各科得分率跨度</b>：${fmt(Math.min(...rates))}% 至 ${fmt(Math.max(...rates))}%，相差 ${fmt(Math.max(...rates) - Math.min(...rates))} 个百分点。</p>`);
  }
  if (previous) {
    const beforeRecord = student.exams[previous.id];
    const change = sameSubjectSet(previous, current) ? rateChange(totalRateFor(previous, beforeRecord), now) : null;
    const reason = sameSubjectSet(previous, current) ? '至少一场没有完整总分' : '两场科目组成不同';
    const total = valid(change) ? `完整总分得分率 ${signed(change)} 个百分点` : `${reason}，不比较总分`;
    const gradeDelta = valid(change) ? delta(beforeRecord.total?.gr, record.total?.gr) : null;
    const ranks = valid(gradeDelta) ? `；记录级名次 ${beforeRecord.total.gr} → ${record.total.gr}（两场参考人群可能不同）` : '';
    out.push(`<p>${icon('analysis')} <b>与 ${esc(previous.name)} 对照</b>：${total}${ranks}。${current.date ? '' : '本场未标日期，按维护的考试顺序选择对照。'}</p>`);
    const notable = changes.filter(row => Math.abs(row.change) >= CHANGE_THRESHOLD);
    out.push(`<p><b>同科得分率变化</b>（${changes.length} 科有共同成绩）：${notable.length ? notable.map(row => `${esc(row.name)} ${signed(row.change)} 个百分点`).join('；') : `变化均不足 ${CHANGE_THRESHOLD} 个百分点`}。只描述这两场表现，不作原因判断。</p>`);
  } else {
    out.push('<p class="hint">暂无较早的可比考试记录。</p>');
  }
  const dispersion = rankDispersion(current.id, student);
  if (valid(dispersion)) out.push(`<p>${icon('target')} <b>学科名次离散度</b>：${fmt(dispersion)}（按各科参考人数换算相对位置；越大表示相对位置差异越大）。</p>`);
  const ahead = valid(now) ? totalBoard(current.id).filter(v => v > record.total.s).at(-1) : null;
  if (valid(ahead)) out.push(`<p>${icon('target')} <b>分数差距</b>：与记录中下一档较高总分相差 ${fmt(ahead - record.total.s)} 分（追平不等于超过）。</p>`);
  return out.join('');
}

export function termSummary(student, list, options) {
  const { current, record, previous, changes } = personalContext(student, list, options);
  if (!record) return '<p>所选范围内暂无成绩数据。</p>';
  const focus = personalSubjects(student, [current]).watch;
  const noteworthy = changes.filter(row => Math.abs(row.change) >= CHANGE_THRESHOLD).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const changeText = !previous ? '暂无较早的可比记录。' : noteworthy.length
    ? `${esc(noteworthy[0].name)}得分率变化最大：${signed(noteworthy[0].change)} 个百分点（对照 ${esc(previous.name)}）。`
    : `对照 ${esc(previous.name)}，有共同成绩的科目变化均不足 ${CHANGE_THRESHOLD} 个百分点。`;
  return `<p>${icon('analysis')} <b>近期观察</b>：${changeText}</p>
    <p>${icon('pin')} <b>下次复盘</b>：${focus ? `先回看${esc(focus.name)}的失分题，区分知识点、题意和解题步骤。` : '先从一道不确定的题开始，不急于给学科表现下结论。'}</p>`;
}

export function rangeSelfSummary(student, exams) {
  const summary = rangeStudent(student, exams);
  if (!summary) return '<p>所选范围内暂无成绩记录。</p>';
  const span = `${esc(summary.first.e.short || summary.first.e.name)} → ${esc(summary.last.e.short || summary.last.e.name)}`;
  const overall = valid(summary.avgRate) ? `其中 ${summary.rated} 场有完整总分，平均得分率 <b>${fmt(summary.avgRate)}%</b>` : '暂无完整总分，不能计算总分得分率';
  return `<p>${icon('analysis')} <b>区间概览</b>：${span}，${summary.n} 场有记录；${overall}。</p>
    ${subjectObservations(personalSubjects(student, exams))}
    <p class="hint">区间只统计本人的有效成绩；各科覆盖场次可能不同，短期高低不等于稳定强弱。</p>`;
}

export function audit(list) {
  const arr = Array.isArray(list) && list.length ? list : ST.exams;
  const first = ST.exams[0];
  const out = [];
  ST.students.forEach((s) => {
    const r0 = first ? s.exams[String(first.id)] : null;
    if (r0 && r0.extra && r0.extra.zhongkao_rank != null && valid((r0.total || {}).gr)
      && r0.extra.rank_change !== r0.extra.zhongkao_rank - r0.total.gr) {
      out.push({ name: s.name, type: '入学名次变化', note: `报表记录 ${r0.extra.rank_change}，按「中考名次 − 入学级名次」应为 ${r0.extra.zhongkao_rank - r0.total.gr}。` });
    }
    arr.forEach((ex) => {
      const f = s.exams[String(ex.id)];
      if (!f) return;
      const ks = Object.keys(ex.subjects || {});
      if (ks.every((k) => valid(((f.subs || {})[k] || {}).s))) {
        const t = ks.reduce((acc, k) => acc + f.subs[k].s, 0);
        if (Math.abs(t - (f.total || {}).s) > 0.001) out.push({ name: s.name, type: '总分校验', note: `${ex.short || ex.name}：${ks.length} 科合计 ${fmt(t)} 与总分 ${fmt((f.total || {}).s)} 不一致。` });
      }
      if (f.combos && ex.combos) {
        Object.keys(ex.combos).forEach((ck) => {
          const c = f.combos[ck]; const def = ex.combos[ck];
          if (!c || !valid(c.s) || !def) return;
          if (def.subjects.every((k) => valid(((f.subs || {})[k] || {}).s))) {
            const sum = def.subjects.reduce((acc, k) => acc + f.subs[k].s, 0);
            if (Math.abs(sum - c.s) > 0.001) out.push({ name: s.name, type: `${def.name}组合分`, note: `${ex.short || ex.name}：合计 ${fmt(sum)} 与组合分 ${fmt(c.s)} 相差 ${fmt(c.s - sum)} 分。` });
          }
        });
      }
    });
  });
  return out;
}

export function exportRows(students, list) {
  const arr = Array.isArray(list) && list.length ? list : ST.exams;
  const rows = [['姓名', '学号', '考试', '学期', '科目', '分数', '满分', '班名次', '级名次']];
  students.forEach((s) => {
    arr.forEach((e) => {
      const r = s.exams[String(e.id)];
      if (!r) return;
      Object.keys(e.subjects).forEach((k) => {
        const sub = (r.subs || {})[k] || {};
        rows.push([s.name, s.sno || '', e.name, e.term || '', subjName(k), sub.s, fullOf(e.id, k), sub.cr, sub.gr]);
      });
      const groups = groupsFor(e, r);
      definitions(e).forEach(group => {
        const value = groups[group.key];
        rows.push([s.name, s.sno || '', e.name, e.term || '', group.name, value.s, group.full, value.cr, value.gr]);
      });
    });
  });
  return rows;
}


export { valid, fmt, rate, avg, std, delta, signed, gpa, pct, esc };
