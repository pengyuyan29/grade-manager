import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareSubjects, evaluateGoals, focusSubject, parseArchive, pasteSubjects, schoolExams, subjectTrends, validateExam,
} from '../public/js/personal-model.js';

const math = (score, full = 100) => ({ name: '数学', score, full });
const exam = (id, date, subjects, goal = null) => validateExam({ id, name: id, date, subjects, goal });

test('个人档案可往返恢复，保留缺失、零分和不同满分', () => {
  const subjects = pasteSubjects('科目\t得分\t满分\r\n数学\t０\t１００\r\n语文\t\t150\r\n英语\t91.125\t120');
  const first = exam('first', '2026-10-01', subjects);
  assert.deepEqual(first.subjects.map(row => row.score), [0, null, 91.125]);
  assert.deepEqual(parseArchive(JSON.stringify({ version: 1, exams: [first] })).exams, [first]);
  assert.throws(() => parseArchive(JSON.stringify({ version: 1, exams: [first, first] })), /重复/);
  assert.throws(() => exam('invalid', '2026-02-30', [math(10)]), /日期/);
  assert.throws(() => exam('invalid', '2026-10-01', [math(101)]), /满分之间/);
  assert.throws(() => exam('invalid', '2026-10-01', [math('')]), /至少/);
});

test('个人复盘使用更早的同科得分率，跨满分比较且跳过空分', () => {
  const first = exam('first', '2026-09-01', [math(82), { name: '英语', score: 56, full: 100 }]);
  const missing = exam('missing', '2026-09-08', [math(null), { name: '英语', score: 63, full: 100 }]);
  const second = exam('second', '2026-09-10', [math(120, 150), { name: '英语', score: 60, full: 100 }]);
  const sameDay = exam('same-day', '2026-09-10', [math(100)]);
  const compared = compareSubjects(second, [sameDay, missing, first, second]);
  assert.equal(compared[0].previous.exam.id, 'first');
  assert.equal(compared[0].change, -2);
  assert.equal(focusSubject(compared).name, '英语');
  const trends = subjectTrends([missing, second, first]);
  assert.equal(trends[0].count, 2);
  assert.equal(trends[0].change, -2);
  assert.equal(subjectTrends([sameDay, second])[0].change, null);
});

test('目标用下一场日期更晚且有分数的同科考试核对', () => {
  const goal = { subject: '数学', target: 80, action: '整理错题' };
  const first = exam('first', '2026-09-01', [math(78)], goal);
  const sameDay = exam('same-day', '2026-09-01', [math(90)]);
  const second = exam('second', '2026-09-08', [math(120, 150)]);
  const third = exam('third', '2026-09-15', [math(0)]);
  assert.equal(evaluateGoals([first, sameDay])[0].next, null);
  const result = evaluateGoals([first, third, sameDay, second])[0];
  assert.equal(result.next.id, 'second');
  assert.equal(result.rate, 80);
  assert.equal(result.achieved, true);
  assert.equal(evaluateGoals([first, third])[0].achieved, false);
});

test('校内复盘读取本人已有科目代码，名称变化也能核对，未标注日期不参与跨场比较', () => {
  const exams = [
    { id: 1, name: '未填日期', date: '', subjects: { sx: { name: '数学', full: 100 } } },
    { id: 2, name: '月考', date: '2026-09-25', subjects: { sx: { name: '数学', full: 100 } } },
    { id: 3, name: '期中', date: '2026-11-05', subjects: { sx: { name: '数学（选修）', full: 150 }, yw: { name: '语文', full: 150 } } },
  ];
  const student = { exams: { 1: { subs: { sx: { s: 100 } } }, 2: { subs: { sx: { s: 0 } } }, 3: { subs: { sx: { s: 120 }, yw: { s: null } } } } };
  const archive = parseArchive(JSON.stringify({ version: 1, exams: [], schoolGoals: [
    { id: 'school-2', goal: { subject: 'sx', target: 80, action: '整理错题' } },
  ] }));
  const [undated, first, last] = schoolExams(student, exams, archive.schoolGoals);
  assert.equal(undated.date, '');
  assert.equal(compareSubjects(first, [undated, first])[0].change, null);
  assert.deepEqual(last.subjects, [{ key: 'sx', name: '数学（选修）', full: 150, score: 120 }]);
  assert.equal(compareSubjects(last, [first, last])[0].change, 80);
  assert.equal(evaluateGoals([undated, first, last])[0].achieved, true);
  assert.equal(subjectTrends([undated, first, last])[0].change, 80);
  assert.equal(student.exams[2].subs.sx.s, 0);
});
