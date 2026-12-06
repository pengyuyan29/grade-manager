import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setData, trendLines, rangeSubjects } from '../public/js/analysis.js';

const exams = [
  { id: 1, name: '早期考试', short: '早期', subjects: { sx: { name: '数学', full: 100 } } },
  { id: 2, name: '本次考试', short: '本次', subjects: { sx: { name: '数学', full: 100 }, zz: { name: '政治', full: 100 } } },
];
const student = { id: 1, name: '测试学生', exams: { 1: { subs: { sx: { s: 70 } } }, 2: { subs: { sx: { s: 80 }, zz: { s: 90 } } } } };
test('查看单场考试时，图表包括本场新增科目', () => {
  setData({ exams, students: [student] });
  assert.deepEqual(rangeSubjects([exams[1]]), ['sx', 'zz']);
  assert.match(trendLines(student, 'all', [exams[1]]), /政治/);
});
test('跨考试走势保留只在部分场次出现的科目', () => {
  setData({ exams, students: [student] });
  const chart = trendLines(student, 'all', exams);
  assert.match(chart, /数学/);
  // 政治只在本次出现，应显示单点快照，而不是整科隐藏。
  assert.match(chart, /政治/);
});
test('只录入新增科目的学生也能在本场图表中显示', () => {
  const partial = { id: 2, name: '测试学生乙', exams: { 2: { subs: { zz: { s: 80 } } } } };
  setData({ exams, students: [partial] });
  assert.match(trendLines(partial, 'all', [exams[1]]), /政治/);
});
