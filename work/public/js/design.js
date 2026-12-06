// Shared visual language. All text passed from the application is escaped here.
import { esc, fmt, valid } from './util.js';
import { avatar } from './avatar.js';

import { icon } from './icons.js';
export { icon };

export function navGroup(key) {
  if (key === 'papers') return '教务工作';
  if (['dashboard', 'classes', 'students', 'exams', 'scores'].includes(key)) return '教务工作';
  if (['analysis', 'person'].includes(key)) return '成绩洞察';
  if (['achievements', 'recap', 'publications'].includes(key)) return '成长记录';
  if (['career'].includes(key)) return '成长规划';
  return '系统管理';
}
const titles = {
  dashboard: '教学工作台', achievements: '成就', safety: '数据安全', me: '个人中心',
};
export function pageIntro(view) {
  return titles[view] ? `<header class="page-intro"><h1>${titles[view]}</h1></header>` : '';
}
export function classHero({ name, title, value, metrics, note, hasData }) {
  const showRate = hasData && valid(value);
  return `<section class="class-hero" aria-label="班级表现摘要">
    <div class="hero-main">
      <div class="hero-heading"><span>${esc(name)}</span><h2>${esc(title)}</h2></div>
      <div class="hero-value"><span class="count-value">${showRate ? fmt(value) : '—'}</span>${showRate ? '<small>%</small>' : ''}<span class="hero-metric-label" title="${esc(note)}">班均得分率</span></div>
    </div>
    <div class="hero-aside"><dl>${metrics.map(m => `<div><dt>${esc(m.label)}</dt><dd>${esc(m.value)}${m.unit ? `<small>${esc(m.unit)}</small>` : ''}</dd></div>`).join('')}</dl></div>
    <a class="btn icon-only hero-detail" href="#/analysis" aria-label="查看班级分析" title="查看班级分析">${icon('arrow')}</a>
  </section>`;
}
export function studentProfile({ student, className, examName, score, full, rateValue, rank, count, partial }) {
  return `<section class="student-profile" aria-label="学生表现摘要"><div class="student-identity"><span class="profile-avatar" aria-hidden="true">${avatar(`student-${student.id}`)}</span><div><span class="section-eyebrow">${esc(className || '个人成长档案')}</span><h2>${esc(student.name)}</h2><p>${student.sno ? `学号 ${esc(student.sno)} · ` : ''}${esc(examName || '当前范围暂无参考记录')}</p></div></div><dl class="profile-metrics"><div><dt>${partial ? '已录分小计' : '本场总分'}</dt><dd><span class="count-value">${valid(score) ? fmt(score) : '暂无'}</span>${partial ? '' : `<small> / ${esc(full || '—')}</small>`}</dd></div><div><dt>本场得分率</dt><dd><span class="count-value">${valid(rateValue) ? fmt(rateValue) : '—'}</span>${valid(rateValue) ? '<small>%</small>' : ''}</dd></div><div><dt>班级名次</dt><dd>${valid(rank) ? esc(rank) : '—'}<small> / ${esc(count || '—')}</small></dd></div></dl></section>`;
}
