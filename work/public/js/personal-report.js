import {avg, esc, fmt, signed, valid} from './util.js';
import * as A from './analysis.js';
import {sameSubjectSet, scoreRate, subjectRateFor, totalRateFor} from './analysis-metrics.js';
import {personalDashboardModel} from './report-dashboard.js';
import {icon} from './icons.js';
import {mountFluidChart, textWidth, validRuns} from './charts.js';

const examName = exam => exam?.short || exam?.name || '未命名考试';
const rank = value => Number.isInteger(value) && value > 0 ? value : null;
const percentage = value => valid(value) ? fmt(value) + '%' : '—';

// 已授权的完整总分汇总可供学生查看；旧 total.avg 可能含小计，不能用作班均。
export function personalClassReference(exam) {
  if (!exam) return null;
  const state = A.getState();
  const aggregate = state.classStats?.[exam.id]?.score_groups?.total;
  if (aggregate) return aggregate.n >= 2 ? scoreRate(aggregate.avg, exam.total_full) : null;
  const rates = state.students
    .filter(student => !Array.isArray(exam.class_ids) || exam.class_ids.map(String).includes(String(student.class_id)))
    .map(student => totalRateFor(exam, student.exams?.[exam.id])).filter(valid);
  return rates.length >= 2 ? avg(rates) : null;
}

export function personalReportModel(student, exam, exams, single, historyExams = exams) {
  const base = personalDashboardModel(student, exam, exams, single, historyExams);
  const current = student.exams?.[exam?.id];
  const previous = single && exam ? A.previousExamFor(student, exam, A.getState().exams) : null;
  const before = student.exams?.[previous?.id];
  const comparable = previous && sameSubjectSet(previous, exam)
    && valid(totalRateFor(previous, before)) && valid(base.rate);
  const classReference = single ? personalClassReference(exam) : null;
  const previousLabel = previous ? '较' + examName(previous) : '';
  const changeNote = (change, unit, label = previousLabel) => ({change, unit, label});
  const classRank = valid(base.rate) ? rank(current?.total?.cr) : null;
  const classCount = single && exam ? A.takers(exam.id) : null;
  const rankChange = field => comparable && rank(current?.total?.[field]) && rank(before?.total?.[field])
    ? before.total[field] - current.total[field] : null;
  const scoreChange = comparable && previous.total_full === exam.total_full
    ? current.total.s - before.total.s : null;
  const scoreNote = valid(scoreChange) ? changeNote(scoreChange, '分')
    : {text: !valid(base.rate) ? '暂无完整总分' : comparable ? '满分变化，查看得分率' : '按本场成绩记录'};
  const makeRankNote = field => valid(rankChange(field)) ? changeNote(rankChange(field), '名') : {text:'沿用记录名次'};
  const rateNote = valid(classReference) && valid(base.rate)
    ? changeNote(base.rate - classReference, '个百分点', '较班均')
    : comparable ? changeNote(base.rate - totalRateFor(previous, before), '个百分点') : {text:'按本场满分折算'};
  const summary = single ? [
    {label:'本次总分', value:valid(base.rate) ? fmt(current.total.s) : '—', unit:exam ? '/ ' + fmt(exam.total_full) + ' 分' : '', note:scoreNote, icon:'scores'},
    {label:'班级名次', value:fmt(classRank, 0), unit:valid(classRank) && classCount >= classRank ? '/ ' + fmt(classCount, 0) + ' 人' : '名', note:makeRankNote('cr'), icon:'students'},
    {label:'年级名次', value:valid(base.rate) ? fmt(rank(current?.total?.gr), 0) : '—', unit:'名', note:makeRankNote('gr'), icon:'achievements'},
    {label:'总分得分率', value:fmt(base.rate), unit:'%', note:rateNote, icon:'analysis'},
  ] : base.kpis.map((item, index) => ({label:item.name, value:item.value, unit:item.unit, note:{text:item.note}, icon:['analysis','exams','papers','scores'][index]}));
  const subjects = single ? Object.entries(exam?.subjects || {}).map(([key, subject]) => ({
    key, name:subject.name || key, score:current?.subs?.[key]?.s ?? null, full:subject.full,
    own:subjectRateFor(exam, current, key), reference:base.subjects.find(row => row.key === key)?.reference ?? null,
    count:valid(subjectRateFor(exam, current, key)) ? 1 : 0,
  })) : base.subjects.map(row => ({...row, score:null, full:null,
    count:exams.filter(item => valid(subjectRateFor(item, student.exams?.[item.id], row.key))).length}));
  const history = historyExams.map(item => {
    const record = student.exams?.[item.id];
    const rate = totalRateFor(item, record);
    return {id:item.id, name:item.name || examName(item), label:examName(item), score:record?.total?.s ?? null,
      full:item.total_full, rate, partial:!!record && !valid(rate),
      classRank:valid(rate) ? rank(record?.total?.cr) : null, gradeRank:valid(rate) ? rank(record?.total?.gr) : null};
  });
  const series = base.series.map(item => ({...item, points:item.points.map((point, index) => ({...point,
    id:historyExams[index]?.id,
    reference:item.key === 'total' ? personalClassReference(historyExams[index]) : point.reference,
  }))}));
  const complete = exams.filter(item => valid(totalRateFor(item, student.exams?.[item.id]))).length;
  const recorded = subjects.filter(item => valid(item.own)).length;
  return {single, summary, subjects, series, history, preferenceKey:String(student.id),
    selectedExamId:single ? exam?.id ?? null : null,
    status:single ? recorded + ' / ' + subjects.length + ' 科已录入' : complete + ' / ' + exams.length + ' 场总分完整',
    scopeCaption:single ? (valid(base.rate) ? '本场考试 · 完整总分' : current ? '本场考试 · 部分录入' : '本场考试 · 暂无成绩') : '区间聚合 · ' + exams.length + ' 场',
  };
}

function summaryHtml(model) {
  return '<section class="pa-summary" aria-label="成绩摘要">' + model.summary.map((item, index) => {
    const note = item.note;
    const tone = valid(note.change) ? note.change > 0 ? 'pa-positive' : note.change < 0 ? 'pa-negative' : '' : '';
    const noteHtml = valid(note.change)
      ? '<span class="' + tone + '">' + (note.unit === '名' && note.change !== 0 ? icon(note.change > 0 ? 'up' : 'down') : '') + esc(signed(note.change)) + ' ' + esc(note.unit) + '</span><span>' + esc(note.label) + '</span>'
      : esc(note.text);
    return '<article class="pa-metric' + (index === 0 ? ' is-featured' : '') + '"><div class="pa-metric-label">' + esc(item.label) + icon(item.icon) + '</div>'
      + '<p class="pa-metric-value"><b>' + esc(item.value) + '</b><small' + (item.unit === '%' ? ' class="pa-percent"' : '') + '>' + esc(item.unit) + '</small></p>'
      + '<p class="pa-metric-note" title="' + esc(note.text || note.label) + '">' + noteHtml + '</p></article>';
  }).join('') + '</section>';
}

export function personalSubjectRows(subjects, single, sorted = false) {
  const rows = sorted ? subjects.slice().sort((a, b) => (valid(b.own) ? b.own : -1) - (valid(a.own) ? a.own : -1)) : subjects;
  if (!rows.length) return '<tr><td colspan="3" class="pa-empty">当前范围暂无学科成绩。</td></tr>';
  return rows.map(row => '<tr><th scope="row">' + esc(row.name) + '</th><td>'
    + (single ? (valid(row.own) ? esc(fmt(row.score)) : '—') + '<small> / ' + esc(fmt(row.full)) + '</small>' : esc(row.count) + '<small> 场有效</small>')
    + '</td><td><span class="pa-subject-rate"><span class="pa-mini-track" aria-hidden="true"><i style="width:' + (valid(row.own) ? Math.min(100, Math.max(0, row.own)) : 0) + '%"></i></span><b>' + esc(percentage(row.own)) + '</b></span></td></tr>').join('');
}

function historyHtml(model) {
  const rows = model.history.slice().reverse().map(item => '<tr' + (String(item.id) === String(model.selectedExamId) ? ' aria-current="true"' : '') + '><th scope="row">' + esc(item.name) + '</th><td>' + esc(fmt(item.score)) + '<small> / ' + esc(fmt(item.full)) + (item.partial ? ' · 部分录入' : '') + '</small></td><td>' + esc(percentage(item.rate)) + '</td><td>' + esc(fmt(item.classRank, 0)) + '</td><td>' + esc(fmt(item.gradeRank, 0)) + '</td></tr>').join('');
  return '<details class="pa-card pa-history" id="person-records"><summary><span>' + icon('clock') + '<b>完整考试记录</b></span><span class="pa-history-meta">' + model.history.length + ' 场考试' + icon('chevronDown') + '</span></summary>'
    + '<div class="pa-table-scroll" tabindex="0" role="region" aria-label="完整考试成绩，可横向滚动"><table><thead><tr><th>考试</th><th>分数 / 满分</th><th>得分率</th><th>班级名次</th><th>年级名次</th></tr></thead><tbody>' + rows + '</tbody></table></div></details>';
}

export function renderPersonalReport(model) {
  const initial = model.series[0];
  const focus = model.subjects.filter(item => valid(item.own)).sort((a, b) => a.own - b.own).slice(0, 2);
  const focusCards = focus.map(row => '<article class="pa-focus-item"><div><span>' + esc(row.name) + '</span><strong>' + esc(percentage(row.own)) + '</strong></div><p>'
    + (model.single ? '本次 ' + esc(fmt(row.score)) + ' / ' + esc(fmt(row.full)) + ' 分，可结合试卷查看失分题目。' : esc(row.count) + ' 场有效成绩，按各场满分折算后取平均。')
    + '</p><button type="button" data-report-jump="person-subject-details">查看学科明细' + icon('arrow') + '</button></article>').join('');
  const seriesButtons = model.series.slice(0, 3).map((item, index) => '<button type="button" data-pa-series="' + esc(item.key) + '" aria-pressed="' + (index === 0) + '">' + esc(item.name) + '</button>').join('');
  const selector = '<label class="pa-more-series"><span class="ui-sr">趋势图科目</span><select data-dashboard-trend aria-label="趋势图科目">' + model.series.map((item, index) => '<option value="' + index + '">' + esc(item.name) + '</option>').join('') + '</select><span data-pa-more-label>更多</span>' + icon('chevronDown') + '</label>';
  return '<section class="pa-report" data-personal-report data-personal-model="' + esc(JSON.stringify(model)) + '" aria-label="个人成绩报告">'
    + summaryHtml(model)
    + '<nav class="pa-tabs" aria-label="报告分区"><button type="button" data-report-jump="person-overview" aria-current="true">成绩概览</button><button type="button" data-report-jump="person-subjects">学科明细</button><button type="button" data-pa-history>考试记录</button><span>' + esc(model.scopeCaption) + '</span></nav>'
    + '<div class="pa-grid" id="person-overview" tabindex="-1"><div class="pa-left">'
    + '<section class="pa-card pa-trend" aria-labelledby="person-trend-title"><header class="pa-card-head"><div><h2 id="person-trend-title">历史成绩趋势</h2><p>历次考试得分率</p></div><span>全部 ' + model.history.length + ' 场</span></header>'
    + '<div class="pa-trend-controls"><div class="pa-segmented">' + seriesButtons + '</div>' + selector + '<button type="button" class="pa-compare" data-pa-compare aria-pressed="true"><span>' + icon('check') + '</span><b>与班均对比</b></button></div>'
    + '<div class="pa-chart-host" data-pa-chart>' + personalReportTrend(initial, {selectedExamId:model.selectedExamId}) + '</div>'
    + '<footer class="pa-chart-footer"><span><i></i>个人得分率</span><span data-pa-reference><i class="is-reference"></i>班均得分率</span><small data-pa-history-count>全部 ' + model.history.length + ' 场</small></footer><p class="pa-inspector" data-pa-inspector role="status" hidden></p></section>'
    + '<section class="pa-card pa-focus"><header class="pa-card-head"><h2>' + icon('target') + (model.single ? '本次关注' : '区间关注') + '</h2><span>' + (model.single ? '得分率较低的学科' : '区间平均得分率较低的学科') + '</span></header><div class="pa-focus-grid">' + (focusCards || '<p class="pa-empty">录入有效学科成绩后，可查看学科表现。</p>') + '</div></section></div>'
    + '<section class="pa-card pa-subjects" id="person-subjects" tabindex="-1" aria-labelledby="person-subject-title"><header class="pa-card-head"><div><h2 id="person-subject-title">学科表现</h2><p>' + (model.single ? '按各科满分折算得分率' : '各科有效场次得分率的平均') + '</p></div><span>全部 ' + model.subjects.length + ' 科</span></header>'
    + '<div class="pa-subject-table"><table><thead><tr><th>学科</th><th>' + (model.single ? '分数 / 满分' : '有效记录') + '</th><th>得分率</th></tr></thead><tbody data-pa-subjects>' + personalSubjectRows(model.subjects, model.single) + '</tbody></table></div>'
    + '<footer class="pa-subject-footer"><span>' + (model.single ? '分数保留原始成绩' : '缺失成绩不参与均值') + '</span><button type="button" data-pa-sort aria-pressed="false">按得分率排序' + icon('chevronDown') + '</button></footer></section></div>'
    + historyHtml(model) + '<p class="pa-live ui-sr" role="status" aria-live="polite"></p></section>';
}

export function personalReportTrend(series, {width = 640, selectedExamId = null, compare = true} = {}) {
  const points = series?.points || [];
  if (!points.some(point => valid(point.own))) return '<p class="pa-empty">当前科目的历史记录暂无有效成绩。</p>';
  const height = width < 430 ? 176 : 218;
  const w = Math.max(260, Math.round(width), points.length * 64 + 70);
  const left = 43, right = w - 12, top = 26, bottom = height - 32;
  const labels = points.map(point => {
    const chars = Array.from(point.label || point.name || '');
    return chars.length > 4 ? chars.slice(0, 3).join('') + '…' : chars.join('');
  });
  const inset = Math.max(22, Math.max(textWidth(labels[0]), textWidth(labels.at(-1))) / 2);
  const x = index => points.length === 1 ? (left + right) / 2 : left + inset + index * (right - left - 2 * inset) / (points.length - 1);
  const y = value => bottom - value / 100 * (bottom - top);
  const lastValid = points.findLastIndex(point => valid(point.own));
  const current = selectedExamId === null ? lastValid : points.findIndex(point => String(point.id) === String(selectedExamId));
  let svg = '<svg class="pa-trend-svg" width="' + w + '" height="' + height + '" viewBox="0 0 ' + w + ' ' + height + '" role="group" aria-label="' + esc(series.name) + '得分率走势，纵轴 0 至 100%"><title>' + esc(series.name) + '得分率走势</title>';
  [0, 25, 50, 75, 100].forEach(value => {
    svg += '<line class="pa-gridline" x1="' + left + '" x2="' + right + '" y1="' + y(value) + '" y2="' + y(value) + '"/><text x="' + (left - 9) + '" y="' + (y(value) + 4) + '" text-anchor="end">' + value + '%</text>';
  });
  if (current >= 0) svg += '<line class="pa-current-line" x1="' + x(current) + '" x2="' + x(current) + '" y1="' + top + '" y2="' + bottom + '"/>';
  for (const field of compare ? ['reference', 'own'] : ['own']) {
    validRuns(points.map(point => point[field])).forEach(run => {
      if (run.length < 2) return;
      const path = run.map((index, order) => (order ? 'L' : 'M') + x(index) + ',' + y(points[index][field])).join(' ');
      if (field === 'own') svg += '<path class="pa-area" d="' + path + ' L' + x(run.at(-1)) + ',' + bottom + ' L' + x(run[0]) + ',' + bottom + ' Z"/>';
      svg += '<path class="' + (field === 'own' ? 'pa-line' : 'pa-reference-line') + '" d="' + path + '"/>';
    });
  }
  points.forEach((point, index) => {
    if (valid(point.own)) {
      const title = point.name + ' · ' + series.name + '：' + percentage(point.own) + (compare && valid(point.reference) ? '，班级平均 ' + percentage(point.reference) : '');
      if (index === current) svg += '<circle class="pa-point-halo" cx="' + x(index) + '" cy="' + y(point.own) + '" r="8"/>';
      svg += '<circle class="pa-chart-point' + (index === current ? ' is-current' : '') + '" cx="' + x(index) + '" cy="' + y(point.own) + '" r="4" tabindex="0" role="button" data-pa-point aria-label="' + esc(title) + '"><title>' + esc(title) + '</title></circle>';
      svg += '<text class="pa-point-value' + (index === current ? ' is-current' : '') + '" x="' + x(index) + '" y="' + (y(point.own) - 13) + '" text-anchor="middle">' + esc(fmt(point.own)) + (index === current ? '%' : '') + '</text>';
    }
    svg += '<text x="' + x(index) + '" y="' + (height - 9) + '" text-anchor="middle"><title>' + esc(point.name) + '</title>' + esc(labels[index]) + '</text>';
  });
  return '<div class="pa-chart-scroll" tabindex="0" role="region" aria-label="历史成绩趋势，可横向滚动">' + svg + '</svg></div>';
}

const preferences = new Map();
const bound = new WeakSet();
export function bindPersonalReport(root) {
  if (bound.has(root)) return;
  bound.add(root);
  const model = JSON.parse(root.dataset.personalModel);
  const saved = preferences.get(model.preferenceKey) || {};
  const selector = root.querySelector('[data-dashboard-trend]');
  const seriesIndex = Math.max(0, model.series.findIndex(item => item.key === saved.seriesKey));
  selector.value = String(seriesIndex);
  let compare = saved.compare !== false, sorted = !!saved.sorted;
  const host = root.querySelector('[data-pa-chart]');
  const comparison = root.querySelector('[data-pa-compare]');
  const inspector = root.querySelector('[data-pa-inspector]');
  const series = () => model.series[Number(selector.value)] || model.series[0];
  const save = () => preferences.set(model.preferenceKey, {seriesKey:series().key, compare, sorted});
  const draw = width => personalReportTrend(series(), {width:width || host.clientWidth || 640, selectedExamId:model.selectedExamId, compare});
  function syncControls() {
    const current = series();
    root.querySelector('[data-pa-more-label]').textContent = model.series.slice(0,3).some(item => item.key === current.key) ? '更多' : current.name;
    root.querySelectorAll('[data-pa-series]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.paSeries === current.key)));
    const hasReference = current.points.some(point => valid(point.reference));
    comparison.disabled = !hasReference;
    comparison.setAttribute('aria-pressed', String(compare && hasReference));
    comparison.querySelector('b').textContent = hasReference ? '与班均对比' : '暂无班均对照';
    root.querySelector('[data-pa-reference]').hidden = !compare || !hasReference;
    root.querySelector('[data-pa-history-count]').textContent = current.points.length + ' 场历史';
  }
  function redraw() {
    syncControls();
    host.innerHTML = draw();
    inspector.hidden = true;
    inspector.textContent = '';
    root.querySelector('.pa-live').textContent = '已切换为' + series().name + '得分率走势。';
    save();
  }
  function updateSubjects() {
    root.querySelector('[data-pa-subjects]').innerHTML = personalSubjectRows(model.subjects, model.single, sorted);
    const button = root.querySelector('[data-pa-sort]');
    button.setAttribute('aria-pressed', String(sorted));
    button.innerHTML = (sorted ? '恢复学科顺序' : '按得分率排序') + icon('chevronDown');
  }
  selector.addEventListener('change', redraw);
  root.querySelectorAll('[data-pa-series]').forEach(button => button.addEventListener('click', () => {
    selector.value = String(model.series.findIndex(item => item.key === button.dataset.paSeries));
    redraw();
  }));
  comparison.addEventListener('click', () => {compare = !compare; redraw();});
  root.querySelector('[data-pa-sort]').addEventListener('click', () => {sorted = !sorted; updateSubjects(); save();});
  root.querySelector('[data-pa-history]').addEventListener('click', () => {
    const history = root.querySelector('#person-records');
    history.open = true;
    history.scrollIntoView({block:'start'});
    history.querySelector('summary').focus({preventScroll:true});
  });
  function reveal(event) {
    const point = event.target.closest('[data-pa-point]');
    if (!point || !root.contains(point)) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    if (event.type === 'keydown') event.preventDefault();
    inspector.textContent = point.getAttribute('aria-label');
    inspector.hidden = false;
  }
  root.addEventListener('click', reveal);
  root.addEventListener('keydown', reveal);
  syncControls(); updateSubjects(); mountFluidChart(host, draw);
}
