// 教学工作台（概览）· 新版界面。数据由 app.js 组装成 model，这里只负责呈现；所有文本都经过转义。
import { esc, fmt, valid } from './util.js';
import { icon } from './icons.js';
import { trendChart, donutChart, mountFluidChart } from './charts.js';

/** 得分率四档的配色与 RATE_BANDS 顺序一致：优秀、良好、及格、待提高。 */
export const BAND_COLORS = ['var(--ui-band-1)', 'var(--ui-band-2)', 'var(--ui-band-3)', 'var(--ui-band-4)'];
const TREND_HEIGHT = 248;

const num = (value, unit) => `<span class="count-value">${esc(value)}</span>${unit ? `<small>${esc(unit)}</small>` : ''}`;

function dateTile(date) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(date || ''));
  if (!m) return `<span class="dash-tile" aria-hidden="true">${icon('exams')}</span>`;
  return `<span class="dash-tile is-date" aria-hidden="true"><small>${Number(m[2])}月</small><b>${String(Number(m[3])).padStart(2, '0')}</b></span>`;
}

function scale(value) {
  if (!valid(value)) return '';
  const v = Math.min(Math.max(value, 0), 100);
  const ticks = [60, 70, 80];
  return `<div class="dash-scale" role="img" aria-label="班均得分率 ${fmt(v)}%，参照线：及格 60%、良好 70%、优秀 80%">
    <div class="dash-scale-track"><span class="dash-scale-fill" style="width:${fmt(v)}%"></span>${ticks.map(t => `<span class="dash-scale-tick" style="left:${t}%"></span>`).join('')}</div>
    <div class="dash-scale-labels" aria-hidden="true"><span style="left:0">0</span>${ticks.map(t => `<span style="left:${t}%">${t}</span>`).join('')}<span style="left:100%">100</span></div>
  </div>`;
}

function summaryCard(m) {
  const s = m.summary;
  const hasRate = s.hasData && valid(s.value);
  return `<section class="ui-card dash-summary" aria-labelledby="dashSummaryTitle">
    <div class="dash-summary-head">
      <div class="dash-summary-heading">
        <div class="dash-kicker"><span class="ui-tag ui-tag-brand">${esc(m.scope.tag)}</span>${m.scope.span ? `<span>${esc(m.scope.span)}</span>` : ''}</div>
        <h2 class="dash-summary-title" id="dashSummaryTitle">${esc(s.title)}</h2>
      </div>
      <a class="ui-btn" href="#/analysis">班级分析${icon('arrow')}</a>
    </div>
    <div class="dash-summary-body">
      <div class="dash-headline">
        <p class="dash-headline-label">班均得分率<span>${esc(s.note)}</span></p>
        <p class="dash-headline-value">${hasRate ? num(fmt(s.value), '%') : '<span>—</span>'}</p>
        ${hasRate ? scale(s.value) : '<p class="dash-headline-empty">该范围暂无完整总分记录</p>'}
      </div>
      <dl class="dash-metrics">${s.metrics.map(x => `<div><dt>${esc(x.label)}</dt><dd>${num(x.value, x.unit)}</dd></div>`).join('')}</dl>
    </div>
  </section>`;
}

function emptyCard(m) {
  const noClass = !m.className;
  return `<section class="ui-card dash-empty">
    <span class="dash-empty-icon" aria-hidden="true">${icon(noClass ? 'classes' : 'exams')}</span>
    <h2>${noClass ? '还没有可查看的班级' : '还没有考试成绩'}</h2>
    <p>${noClass ? '先创建班级并导入学生名单，再新建考试、录入成绩。' : (m.stats.exams ? '当前范围内没有考试，换一个查看范围试试。' : '新建考试并录入成绩后，这里会显示班均得分率、成长轨迹和成绩分布。')}</p>
    <div class="dash-empty-actions">${noClass ? '<a class="ui-btn ui-btn-primary" href="#/classes">去创建班级</a><a class="ui-btn" href="#/students">导入学生</a>' : '<a class="ui-btn ui-btn-primary" href="#/exams">去新建考试</a><a class="ui-btn" href="#/scores">录入成绩</a>'}</div>
  </section>`;
}

function trendCard(m) {
  return `<section class="ui-card dash-trend" aria-labelledby="dashTrendTitle">
    <header class="ui-card-head"><h2 class="ui-card-title" id="dashTrendTitle">班级成长轨迹</h2><span class="ui-card-meta">全部 ${esc(m.trend.length)} 场</span></header>
    <div class="ui-legend" aria-hidden="true"><span><i></i>班均得分率</span><span><i class="is-band"></i>最低至最高得分率</span></div>
    <div class="ui-chart-host" data-dash-trend style="--h:${TREND_HEIGHT}px"></div>
  </section>`;
}

function distributionCard(m) {
  const total = m.bands.reduce((sum, b) => sum + (b.value || 0), 0);
  const segments = m.bands.map((b, i) => ({ label: b.label, value: b.value, color: BAND_COLORS[i] }));
  const legend = m.bands.map((b, i) => `<li class="${b.value ? '' : 'is-zero'}"><i style="background:${BAND_COLORS[i]}"></i><span class="dash-band-name">${esc(b.label)}</span><small class="dash-band-range">${esc(b.cond)}</small><b>${esc(fmt(b.value, 0))}<small>人</small></b><span class="dash-band-share">${esc(fmt(b.share))}%</span></li>`).join('');
  return `<section class="ui-card dash-dist" aria-labelledby="dashDistTitle">
    <header class="ui-card-head"><h2 class="ui-card-title" id="dashDistTitle">成绩分布</h2><span class="ui-card-meta">按总分得分率</span></header>
    <div class="dash-dist-body">
      <div class="dash-donut">${donutChart(segments, { size: 156, thickness: 16, center: fmt(total, 0), caption: m.bandCaption, unit: '人', label: `得分率四档构成，共 ${fmt(total, 0)} 人` })}</div>
      <ul class="dash-band-list">${legend}</ul>
    </div>
  </section>`;
}

function examsCard(m) {
  const rows = m.exams.map(e => `<li>${dateTile(e.date)}
      <div class="dash-row-main"><b>${esc(e.name)}</b><span>${esc([e.term, `${e.subjects} 科`, `满分 ${e.full ?? '—'}`].filter(Boolean).join(' · '))}</span></div>
      <a href="#/scores" data-exam="${esc(e.id)}" class="ui-btn" aria-label="录入${esc(e.name)}成绩">录入成绩</a></li>`).join('');
  const empty = m.stats.exams ? '该范围内没有考试，换个范围试试。' : '还没有考试安排。';
  return `<section class="ui-card dash-exams" aria-labelledby="dashExamsTitle">
    <header class="ui-card-head"><h2 class="ui-card-title" id="dashExamsTitle">范围内考试</h2><span class="ui-tag">${esc(m.scopedCount)} 场</span></header>
    ${rows ? `<ul class="dash-list">${rows}</ul>` : `<div class="ui-empty">${empty}</div>`}
    <div class="dash-exam-footer"><a class="ui-btn" href="#/exams">考试管理${icon('arrow')}</a></div>
  </section>`;
}

function classesCard(m) {
  const rows = m.classes.map(c => `<li><span class="dash-tile" aria-hidden="true">${icon('classes')}</span>
      <div class="dash-row-main"><b>${esc(c.name)}</b><span>${esc([c.grade, c.term].filter(Boolean).join(' · ') || '—')}</span></div>
      <a href="#/analysis" data-class="${esc(c.id)}" class="ui-btn" aria-label="查看${esc(c.name)}分析">查看分析</a></li>`).join('');
  const inventory = [['管理班级', m.stats.classes, '个'], ['在册学生', m.stats.students, '人'], ['全部考试', m.stats.exams, '场']];
  return `<section class="ui-card dash-classes" aria-labelledby="dashClassesTitle">
    <header class="ui-card-head"><h2 class="ui-card-title" id="dashClassesTitle">我的班级</h2><span class="ui-tag">${esc(m.classes.length)} 个</span></header>
    <div class="dash-classes-body">
      ${rows ? `<ul class="dash-list">${rows}</ul>` : '<div class="ui-empty">还没有班级，先去「班级」创建，或到「学生」导入名单。</div>'}
      <dl class="dash-inventory">${inventory.map(([label, value, unit]) => `<div><dt>${label}</dt><dd>${num(value || 0, unit)}</dd></div>`).join('')}</dl>
    </div>
  </section>`;
}

/**
 * model: { className, classMeta[], classStudents, stats{classes,students,exams}, scopeSelect (trusted HTML),
 *          scope{tag,span}, summary|null, trend[], bands[], bandCaption, exams[], scopedCount, classes[] }
 */
export function dashboardHtml(m) {
  const sub = [m.className, ...(m.classMeta || [])].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')
    + (valid(m.classStudents) && m.className ? `<span>在册 ${esc(m.classStudents)} 人</span>` : '');
  const scopeCtl = m.scopeSelect
    ? `<label class="ui-select dash-scope"><span class="ui-sr">考试查看范围</span><span class="ui-select-lead" aria-hidden="true">${icon('exams')}</span>${m.scopeSelect}<span class="ui-select-chev" aria-hidden="true">${icon('chevronDown')}</span></label>`
    : '';
  return `<div class="ui-page dash">
    <header class="ui-page-head">
      <div><h1 class="ui-page-title">教学工作台</h1>${sub ? `<p class="ui-page-sub">${sub}</p>` : ''}</div>
      ${scopeCtl ? `<div class="ui-page-actions">${scopeCtl}</div>` : ''}
    </header>
    <div class="dash-grid">
      ${m.summary ? summaryCard(m) : emptyCard(m)}
      ${examsCard(m)}
      ${m.summary ? trendCard(m) + distributionCard(m) : ''}
      ${classesCard(m)}
    </div>
  </div>`;
}

/** Draw the width-dependent chart after the page is in the document. */
export function bindDashboard(root, m) {
  const host = root && root.querySelector('[data-dash-trend]');
  if (!host || !m.summary) return;
  mountFluidChart(host, (width, animate) => trendChart(m.trend, { width, height: TREND_HEIGHT, animate, label: '班级历次考试班均得分率走势' }));
}
