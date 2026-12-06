import * as shared from '../score-groups-core.js';
import { esc, fmt, valid } from './util.js';

// CommonJS import in Node tests; side-effect global in native browser modules.
const core = shared.default || globalThis.GradeScoreGroups;
export const { definitions, calculate, rank, stats } = core;

export function groupsFor(exam, record) {
  const groups = calculate(exam, record);
  Object.keys(groups).forEach(key => {
    const saved = record?.score_groups?.[key];
    if (saved && groups[key].complete && saved.s === groups[key].s) {
      groups[key].cr = saved.cr ?? null;
      groups[key].gr = saved.gr ?? null;
      groups[key].cr_source = saved.cr_source;
      groups[key].gr_source = saved.gr_source;
    }
  });
  return groups;
}

export function scoreGroupsReport(exams, students, classStats, student) {
  const rows = (exams || []).map(exam => {
    const groups = student ? groupsFor(exam, student.exams?.[exam.id]) : null;
    const summary = classStats?.[exam.id]?.score_groups || stats((students || []).map(s => groupsFor(exam, s.exams?.[exam.id])));
    return definitions(exam).map(group => {
      const value = student ? groups[group.key] : summary[group.key];
      const cells = !group.available
        ? `<td colspan="${student ? 4 : 4}">本场未开齐该类科目</td>`
        : student
          ? `<td>${fmt(value.s)} / ${fmt(group.full)}</td><td>${valid(value.s) ? fmt(value.s / group.full * 100) + '%' : '—'}</td><td title="${value.cr_source === 'recorded' ? '保留原始导入名次' : '按本系统同场完整成绩计算'}">${fmt(value.cr, 0)}</td><td title="${value.gr_source === 'recorded' ? '保留原始导入名次' : '按本系统同场参与班级计算'}">${fmt(value.gr, 0)}</td>`
          : `<td>${value.n}</td><td>${fmt(value.avg)} / ${fmt(group.full)}</td><td>${fmt(value.max)}</td><td>${fmt(value.min)}</td>`;
      return `<tr><td class="l">${esc(exam.short || exam.name)}</td><td class="l"><b>${group.name}</b></td>${cells}</tr>`;
    }).join('');
  }).join('');
  return `<section class="card score-groups"><h3>文理科与总成绩</h3>
    <div class="twrap"><table><thead><tr><th class="l">考试</th><th class="l">成绩类别</th>${student ? '<th>分数 / 满分</th><th>得分率</th><th>班名次</th><th>级名次</th>' : '<th>完整人数</th><th>均分 / 满分</th><th>最高分</th><th>最低分</th>'}</tr></thead><tbody>${rows}</tbody></table></div></section>`;
}
