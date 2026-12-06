/** 只消费调用方传入的班级和考试；页面和弹窗共享同一份匿名聚合快照。 */
import {avg, esc, fmt, signed, valid} from './util.js';
import {pairedRates, sameSubjectSet, subjectRateFor, totalRateFor} from './analysis-metrics.js';
import {classDashboardModel, dashboardGauge} from './report-dashboard.js';
import {icon} from './icons.js';
import {mountFluidChart} from './charts.js';

const ROWS = 6, HEAT_COLS = 4, TREND_COLS = 6;
const BANDS = ['＜60%', '60–＜70%', '70–＜80%', '80–＜90%', '≥90%'];
const percent = v => valid(v) ? `${fmt(v)}%` : '—';
const nameOf = exam => String(exam.name || exam.short || '未命名考试');
const fullMark = v => valid(v) && v > 0 ? v : null;
const hasSubject = (exam, key) => Object.hasOwn(exam.subjects || {}, key);
const sum = nums => nums.reduce((a, b) => a + b, 0);
const empty = text => `<p class="cc-empty">${esc(text)}</p>`;
const wrapScroll = (label, html) => `<div class="cc-scroll" role="region" tabindex="0" aria-label="${esc(label)}">${html}</div>`;

// 未指定参与班级时不扩大到所有学生。输入来自父页，不读取全局分析状态。
const scopedExam = e => Array.isArray(e.class_ids) ? e : {...e, class_ids: []};
function roster(exam, students) {
  const classes = new Set(exam.class_ids.map(String));
  return {exam, classes, members: students.filter(s => s.class_id != null && classes.has(String(s.class_id)))};
}

function subjectPair(key, first, last) {
  const none = note => ({n: 0, delta: null, note});
  if (!first) return none('没有上一场对照。');
  if (String(first.exam.id) === String(last.exam.id)) return none('所选范围内仅一场开考。');
  if (!hasSubject(first.exam, key)) return none('对照场未开考该科。');
  const pairs = first.members.filter(s => last.classes.has(String(s.class_id))).map(s => ({
    a: subjectRateFor(first.exam, s.exams?.[first.exam.id], key),
    b: subjectRateFor(last.exam, s.exams?.[last.exam.id], key),
  }));
  const {n, change} = pairedRates(pairs);
  const span = `${nameOf(first.exam)} → ${nameOf(last.exam)}`;
  return {n, delta: change, note: n ? span : `${span}：无共同有效样本。`};
}

function consoleTimeline(st, input, previous = null) {
  const exams = input.map(scopedExam), single = exams.length === 1;
  const students = (st?.students || []).filter(s => s?.class_id != null), last = exams.at(-1);
  const prior = single && previous && String(previous.id) !== String(last.id) ? scopedExam(previous) : null;
  const frames = exams.map(e => roster(e, students)), priorFrame = prior ? roster(prior, students) : null;
  const columns = frames.map(({exam, members}, i) => {
    const values = members.map(s => totalRateFor(exam, s.exams?.[exam.id])).filter(valid);
    return {name: nameOf(exam), label: String(exam.short || nameOf(exam)), full: fullMark(exam.total_full),
      mean: avg(values), n: values.length, comparable: i > 0 && sameSubjectSet(exams[i - 1], exam)};
  });
  const keys = [...new Set(exams.flatMap(e => Object.keys(e.subjects || {})))];
  const subjects = keys.map(key => {
    const offered = frames.filter(f => hasSubject(f.exam, key));
    const scores = [];
    const cells = frames.map(({exam, members}) => {
      if (!hasSubject(exam, key)) return null; // 未开考，不同于开考但无人有有效成绩。
      const values = members.map(s => subjectRateFor(exam, s.exams?.[exam.id], key)).filter(valid);
      scores.push(...values);
      return {n: values.length, mean: avg(values), full: fullMark(exam.subjects[key].full)};
    });
    return {
      name: String(offered[0].exam.subjects[key].name || key), mean: avg(scores),
      cells, n: sum(cells.map(c => c?.n || 0)), offered: offered.length, covered: cells.filter(c => c?.n).length,
      pair: subjectPair(key, single ? priorFrame : offered[0], offered.at(-1)),
    };
  });
  return {columns, subjects};
}

function consoleModel(st, input, previous) {
  const exams = input.map(scopedExam), single = exams.length === 1, last = exams.at(-1);
  const students = (st?.students || []).filter(s => s?.class_id != null);
  const prior = single && previous && String(previous.id) !== String(last.id) ? scopedExam(previous) : null;
  const first = single ? prior : exams[0];
  const base = classDashboardModel({students}, exams, prior);
  const {columns, subjects} = consoleTimeline(st, exams, prior);
  const data = {columns, subjects, bins: base.bins, distributionNote: base.distributionNote};
  const [mean, coverage, effective, change] = base.kpis;
  const totalN = sum(base.bins), passed = totalN - base.bins[0], excellent = sum(base.bins.slice(3));
  const threshold = (label, count, cutoff) => ({name: `${single ? '总分' : '区间'}${label}`, value: totalN ? fmt(100 * count / totalN) : '—', unit: '%',
    note: totalN ? `${single ? '得分率' : '每人均值'} ≥ ${cutoff}% · ${count} / ${totalN} 人` : '暂无完整总分样本'});
  const noPair = !first ? '没有上一场对照' : !sameSubjectSet(first, last) ? '两场科目组成不同，不比较总分' : '两场无共同的完整总分样本';
  const kpis = [
    {...mean, note: single ? `仅完整总分 · ${columns[0].n} 人` : `${columns.filter(c => c.n).length} / ${exams.length} 场有完整总分，各场等权`},
    single ? {name: '班均总分', value: fmt(valid(base.rate) && columns[0].full ? base.rate * columns[0].full / 100 : null), unit: '分', note: `本场满分 ${fmt(columns[0].full)} 分`} : {...effective, note: `范围内共 ${sum(subjects.map(r => r.n))} 个有效科次`},
    {...coverage, name: single ? '本场完整总分' : coverage.name},
    threshold('及格率', passed, 60), threshold('优秀率', excellent, 80),
    {...change, note: change.value === '—' ? noPair : change.note},
  ];
  return {data, kpis, insight: base.insight, paperId: Number(last.id)};
}

function expand(kind, label) {
  return `<button type="button" class="cc-expand" data-cc-expand="${kind}" aria-haspopup="dialog" aria-label="放大查看${esc(label)}" title="放大查看${esc(label)}"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M9.5 2.5h4v4m0-4-5 5m-2 6h-4v-4m0 4 5-5"/></svg></button>`;
}
function panel(kind, index, title, tools, body, foot) {
  return `<section class="cc-panel cc-${kind}-panel"><header class="cc-panel-head"><h2><span class="cc-index" aria-hidden="true">${index}</span>${esc(title)}</h2><div class="cc-tools">${tools}</div></header><div class="cc-body">${body}</div>${foot ? `<footer class="cc-foot">${foot}</footer>` : ''}</section>`;
}
function distribution(data) {
  const n = sum(data.bins);
  let count = 0;
  const stops = n ? data.bins.map((v, i) => {
    const from = 100 * count / n; count += v;
    return `var(--cc-band-${i}) ${from}% ${100 * count / n}%`;
  }).join(',') : '';
  const rows = data.bins.map((v, i) => `<tr><th scope="row"><i class="cc-swatch cc-band-${i}" aria-hidden="true"></i>${BANDS[i]}</th><td>${v}</td><td>${percent(n ? 100 * v / n : null)}</td></tr>`).join('');
  return `<div class="cc-distribution"><div class="cc-ring" aria-hidden="true"${stops ? ` style="background-image:conic-gradient(${stops})"` : ''}><div><b>${n}</b><small>有效人数</small></div></div><table class="cc-table cc-bands" aria-label="完整总分得分率分档人数和占比"><thead><tr><th scope="col">得分率</th><th scope="col">人数</th><th scope="col">占比</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function subjectBars(subjects) {
  const validRows = subjects.filter(r => valid(r.mean));
  if (!validRows.length) return empty('当前范围暂无有效学科成绩。');
  return `<div class="cc-bars-head" aria-hidden="true"><span>学科</span><span>得分率</span></div><ul class="cc-bars">${validRows.slice(0, ROWS).map(r => `<li><span class="cc-ellipsis" title="${esc(r.name)}">${esc(r.name)}</span><span class="cc-track" aria-hidden="true"><i style="width:${r.mean}%"></i></span><b>${percent(r.mean)}</b></li>`).join('')}</ul>`;
}
function heatLegend() {
  return `<span class="cc-scale" aria-hidden="true">低${BANDS.map((_, i) => `<i class="cc-level-${i}"></i>`).join('')}高</span><span title="得分率；未开考或无有效成绩显示 —">%</span>`;
}
function heatTable(data, full = false) {
  const {columns, subjects} = data;
  if (!subjects.length) return empty('所选考试未设置学科，暂无热力图。');
  const start = full ? 0 : Math.max(0, columns.length - HEAT_COLS);
  const head = columns.slice(start).map(c => `<th scope="col" title="${esc(c.name)}"><span class="${full ? 'cc-name' : 'cc-ellipsis'}">${esc(full ? c.name : c.label)}</span></th>`).join('');
  const rows = (full ? subjects : subjects.slice(0, ROWS)).map(r => {
    const cells = r.cells.slice(start).map((cell, j) => {
      const v = cell?.mean, ok = valid(v), note = ok ? `${cell.n} 人` : cell ? '无有效成绩' : '未开考';
      const title = `${columns[start + j].name} · ${r.name}：${ok ? percent(v) + '，' : ''}${note}`;
      const level = !ok ? 'cc-missing' : `cc-level-${v < 60 ? 0 : v < 70 ? 1 : v < 80 ? 2 : v < 90 ? 3 : 4}`;
      return `<td class="${level}" title="${esc(title)}">${fmt(v)}${full ? `<small>${note}</small>` : ''}</td>`;
    }).join('');
    return `<tr><th scope="row" title="${esc(r.name)}"><span class="${full ? 'cc-name' : 'cc-ellipsis'}">${esc(r.name)}</span></th>${cells}</tr>`;
  }).join('');
  return wrapScroll('学科与场次热力矩阵，可滚动', `<table class="cc-matrix${full ? ' cc-matrix-full' : ''}" aria-label="各场各科平均得分率，单位百分比"><thead><tr><th scope="col">学科</th>${head}</tr></thead><tbody>${rows}</tbody></table>`);
}
function subjectTable(data, full = false) {
  const single = data.columns.length === 1, unit = single ? '人' : '科次';
  if (!data.subjects.length) return empty('暂无学科明细。');
  const rows = (full ? data.subjects : data.subjects.slice(0, ROWS)).map(r => {
    const c = r.cells[0];
    const basis = single ? `${fmt(valid(c.mean) && c.full ? c.mean * c.full / 100 : null)} / ${fmt(c.full)}` : `${r.covered} / ${r.offered}`;
    const delta = valid(r.pair.delta) ? signed(Number(r.pair.delta.toFixed(1))) : '—';
    const detail = full ? `<td>${delta}</td><td>${r.pair.n}</td><td class="cc-basis">${esc(r.pair.note)}</td>` : '';
    return `<tr><th scope="row" title="${esc(r.name)}"><span class="${full ? 'cc-name' : 'cc-ellipsis'}">${esc(r.name)}</span></th><td>${basis}</td><td>${r.n}</td><td><b>${percent(r.mean)}</b></td>${detail}</tr>`;
  }).join('');
  const titles = ['学科', single ? '均分 / 满分' : '有效 / 开考场', `样本（${unit}）`, '得分率', ...(full ? ['变化（百分点）', '配对人数', '对照场次 / 说明'] : [])];
  return wrapScroll('学科数表，可滚动', `<table class="cc-table cc-ledger${full ? ' cc-ledger-full' : ''}" aria-label="各科学习表现与有效样本"><thead><tr>${titles.map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`);
}

function trendPoints(data, index) {
  const subject = index ? data.subjects[index - 1] : null;
  return data.columns.map((exam, i) => {
    const cell = subject ? subject.cells[i] : exam;
    return {exam, mean: cell?.mean ?? null, full: cell?.full ?? null, n: cell?.n ?? 0, offered: !!cell,
      join: !!subject || exam.comparable};
  });
}
const shortLabel = text => { const chars = Array.from(text); return chars.length > 4 ? chars.slice(0, 4).join('') + '…' : text; };
function linePlot(points, name, viewportWidth) {
  if (!points.some(p => valid(p.mean))) return empty('这些场次没有有效成绩，不绘制趋势线。');
  const w = Math.max(viewportWidth || 350, points.length * 68 + 46);
  const top = 23, bottom = 119, left = 40, right = w - 8;
  const inset = 26;
  const x = i => left + inset + (right - left - 2 * inset) * i / (points.length - 1);
  const y = v => bottom - (bottom - top) * v / 100;
  const grid = [0, 25, 50, 75, 100].map(v => `<line class="cc-gridline" x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/>${v % 50 === 0 ? `<text x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>` : ''}`).join('');
  const lines = points.map((p, i) => i && p.join && valid(p.mean) && valid(points[i - 1].mean) ? `<line class="cc-segment" x1="${x(i - 1)}" x2="${x(i)}" y1="${y(points[i - 1].mean)}" y2="${y(p.mean)}"/>` : '').join('');
  const marks = points.map((p, i) => {
    const title = `<title>${esc(`${p.exam.name} · ${name}：${percent(p.mean)}，${p.offered ? `有效 ${p.n} 人` : '未开考'}`)}</title>`;
    const dot = valid(p.mean) ? `<circle class="cc-point" cx="${x(i)}" cy="${y(p.mean)}" r="3.8">${title}</circle><text class="cc-point-value" x="${x(i)}" y="${y(p.mean) - 9}" text-anchor="middle">${fmt(p.mean)}</text>` : '';
    return `${dot}<text x="${x(i)}" y="141" text-anchor="middle">${esc(shortLabel(p.exam.label))}${title}</text>`;
  }).join('');
  return wrapScroll('逐场得分率图，可横向滚动', `<svg class="cc-plot" viewBox="0 0 ${w} 150" style="min-width:${points.length * 68 + 46}px" role="img" aria-label="${esc(name)}逐场班均得分率，纵轴 0 至 100%">${grid}${lines}${marks}</svg>`);
}
function trendView(data, index, full = false, viewportWidth) {
  const name = index ? data.subjects[index - 1].name : '总分', all = trendPoints(data, index);
  if (!all.length) return empty('暂无历史考试记录。');
  const points = full ? all : all.slice(-TREND_COLS);
  if (all.length === 1) {
    const p = all[0];
    return `<div class="cc-snapshot">${dashboardGauge(p.mean)}<div class="cc-snapshot-meta"><span class="cc-kicker">本场快照 · ${esc(name)}</span><p>${esc(p.exam.name)}</p><strong>${p.n}<small> 人</small></strong><span>${index ? '学科有效' : '完整总分'}</span></div></div>`;
  }
  const preview = points.length < all.length ? `最近 ${points.length} / ${all.length} 场` : `全部 ${all.length} 场`;
  return `<div class="cc-chart-key"><span class="cc-line-key" aria-hidden="true"></span>${esc(name)} · 班均得分率<span>${preview}</span></div>${linePlot(points, name, viewportWidth)}`;
}
function trendTable(data, index) {
  const name = index ? data.subjects[index - 1].name : '总分';
  const rows = trendPoints(data, index).map((p, i) => {
    const note = !p.offered ? '未开考' : !p.n ? (index ? '无有效成绩' : '无完整总分') : !index && i && !p.join ? '与前场科目组成不同' : (index ? '本场有效学科成绩' : '仅完整总分');
    return `<tr><th scope="row">${esc(p.exam.name)}</th><td>${fmt(p.full)}</td><td>${p.offered ? p.n : '—'}</td><td>${percent(p.mean)}</td><td class="cc-basis">${note}</td></tr>`;
  }).join('');
  return wrapScroll('全部考试的趋势明细，可滚动', `<table class="cc-table cc-trend-table" aria-label="${esc(name)}全部场次明细"><thead><tr><th scope="col">场次</th><th scope="col">满分（分）</th><th scope="col">有效人数</th><th scope="col">班均得分率</th><th scope="col">说明</th></tr></thead><tbody>${rows}</tbody></table>`);
}
function scopeText(columns) {
  return columns.length === 1 ? `本场 · ${columns[0].name}` : `${columns[0].name} → ${columns.at(-1).name} · 所选 ${columns.length} 场`;
}
function detailFor(data, kind, index) {
  let title, body;
  const history = data.history, historical = kind === 'heat' || kind === 'trend';
  switch (kind) {
    case 'distribution':
      title = data.columns.length === 1 ? '完整总分分布' : '人均区间得分率分布';
      body = distribution(data);
      break;
    case 'subjects':
      title = '学科数表与配对依据';
      body = subjectTable(data, true);
      break;
    case 'heat':
      title = '学科 × 场次热力矩阵';
      body = `${heatTable(history, true)}<div class="cc-chart-key">${heatLegend()}</div>`;
      break;
    case 'trend':
      title = `逐场得分率 · ${index ? history.subjects[index - 1].name : '总分'}`;
      body = `${trendView(history, index, true)}${trendTable(history, index)}`;
      break;
    default: return null;
  }
  const context = historical ? `全部历史 · ${history.columns.length} 场` : scopeText(data.columns);
  return {title, context, content: `<div class="cc-detail">${body}</div>`};
}

/** HTML 字符串接口：只序列化放大、切科所需的聚合，不写入学生标识或逐人成绩。 */
export function renderClassConsole(st, exams, previous = null, historyExams = exams) {
  if (!exams?.length) return `<section class="cc-console" data-class-console aria-label="班级成绩分析">${empty('所选范围暂无考试，无法生成班级统计。')}</section>`;
  const {data, kpis, paperId} = consoleModel(st, exams, previous);
  const {columns, subjects} = data, single = columns.length === 1;
  const history = historyExams === exams ? {columns, subjects} : consoleTimeline(st, historyExams);
  data.history = history;
  const metrics = kpis.map(k => `<div class="cc-metric"><dt title="${esc(k.note)}">${esc(k.name)}</dt><dd class="cc-metric-value"><strong>${esc(k.value)}</strong>${k.value === '—' ? '' : `<small>${esc(k.unit)}</small>`}</dd></div>`).join('');
  const select = `<label class="cc-selector"><span class="cc-sr-only">趋势科目</span><select data-cc-trend>${['总分', ...history.subjects.map(s => s.name)].map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select></label>`;
  const clipped = history.subjects.length > ROWS || history.columns.length > HEAT_COLS;
  const heatFoot = clipped ? `<span>前 ${Math.min(ROWS, history.subjects.length)} / ${history.subjects.length} 科 · 最近 ${Math.min(HEAT_COLS, history.columns.length)} / ${history.columns.length} 场</span> ` : '';
  const validN = subjects.filter(r => valid(r.mean)).length;
  const distTitle = single ? '完整总分分布' : '人均区间得分率分布';
  const paper = Number.isSafeInteger(paperId) && paperId > 0 ? `<button type="button" class="cc-paper" data-paper-exam="${paperId}" aria-label="${single ? '查看本场试卷' : '查看最近一场试卷'}" title="${single ? '查看本场试卷' : '查看最近一场试卷'}">${icon('papers')}</button>` : '';
  return `<section class="cc-console" data-class-console data-cc-model="${esc(JSON.stringify(data))}" aria-label="班级成绩分析"><dl class="cc-metrics" aria-label="班级统计摘要">${metrics}</dl><div class="cc-board">
    ${panel('dist', '01', distTitle, paper + expand('distribution', distTitle), distribution(data), '')}
    ${panel('bars', '02', '学科得分率', expand('subjects', '全部学科数据'), subjectBars(subjects), validN > ROWS ? `${ROWS} / ${validN} 科` : '')}
    ${panel('heat', '03', '学科 × 场次', expand('heat', '热力矩阵'), heatTable(history), heatFoot + heatLegend())}
    ${panel('trend', '04', history.columns.length === 1 ? '本场得分率' : '逐场得分率', select + expand('trend', '当前科目的逐场趋势'), `<div data-cc-trend-body>${trendView(history, 0)}</div>`, '')}
    ${panel('ledger', '05', '学科数表', expand('subjects', '学科数表与配对依据'), subjectTable(data), subjects.length > ROWS ? `${ROWS} / ${subjects.length} 科` : '')}
    </div><span class="cc-sr-only" role="status" data-cc-status></span></section>`;
}

const bound = new WeakSet();
/** 原生按钮负责 Enter / Space；不拦截或重绑 shell 的试卷入口。 */
export function bindConsoleRegion(region, showDialog) {
  if (bound.has(region) || !region.dataset.ccModel) return;
  const data = JSON.parse(region.dataset.ccModel);
  const select = region.querySelector('[data-cc-trend]');
  const selection = () => {
    const i = Number(select.value);
    return Number.isInteger(i) && i >= 0 && i <= data.history.subjects.length ? i : 0;
  };
  bound.add(region);
  const host = region.querySelector('[data-cc-trend-body]');
  const draw = width => trendView(data.history, selection(), false, width);
  mountFluidChart(host, draw);
  select.addEventListener('change', () => {
    const index = selection();
    host.innerHTML = draw(host.clientWidth);
    region.querySelector('[data-cc-status]').textContent = `已切换为${index ? data.history.subjects[index - 1].name : '总分'}得分率。`;
  });
  region.querySelectorAll('[data-cc-expand]').forEach(opener => opener.addEventListener('click', () => {
    const detail = detailFor(data, opener.dataset.ccExpand, selection());
    if (detail) showDialog({opener, ...detail});
  }));
}
