import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calculate } from '../public/js/score-groups.js';
import { scoreLeaderboardModel, scoreLeaderboard, bindScoreLeaderboards } from '../public/js/score-leaderboard.js';

const keys = ['yw','sx','yy','zz','ls','dl','wl','hx','sw'];
const exam = (id = 1, multiplier = 1) => ({ id, name: '考试' + id, class_ids: [1], subjects: Object.fromEntries(keys.map(key => [key, { name: key, full: (['yw','sx','yy'].includes(key) ? 150 : 100) * multiplier }])) });
function rec(e, common, arts, science) {
  const record = { subs: Object.fromEntries(keys.map(key => [key, { s: ['yw','sx','yy'].includes(key) ? common : ['zz','ls','dl'].includes(key) ? arts : science }])) };
  record.score_groups = calculate(e, record);
  for (const group of Object.values(record.score_groups)) Object.assign(group, { cr: 2, gr: 500, gr_source: 'recorded' });
  return record;
}
const e1 = exam();
const students = () => [
  { id: 1, name: 'A', class_id: 1, exams: { 1: rec(e1, 100, 90, 40) } },
  { id: 2, name: 'B', class_id: 1, exams: { 1: rec(e1, 100, 40, 90) } },
  { id: 3, name: 'C', class_id: 1, exams: { 1: rec(e1, 120, 70, 70) } },
];
const ids = model => model.rows.map(row => row.student.id);

test('单场文科、理科和总成绩切换后各自重新排序，同分并列且保留原始级名次', () => {
  const list = students(), before = JSON.stringify(list);
  assert.deepEqual(ids(scoreLeaderboardModel(list, [e1], 'total')), [3,1,2]);
  const arts = scoreLeaderboardModel(list, [e1], 'arts');
  const science = scoreLeaderboardModel(list, [e1], 'science');
  assert.deepEqual(ids(arts), [1,3,2]);
  assert.deepEqual(ids(science), [2,3,1]);
  assert.deepEqual(arts.rows.map(row => row.position), [1,1,3]);
  assert.equal(arts.rows[0].score, 570);
  assert.equal(arts.rows[0].full, 750);
  assert.equal(arts.rows[0].gr, 500);
  assert.equal(JSON.stringify(list), before);
});

test('分类缺科不冒用总分或旧名次，零分排在缺考前，考外班级不入榜', () => {
  const list = students();
  list[0].exams[1].subs.zz.s = null;
  list.push({ id: 4, name: 'Zero', class_id: 1, exams: { 1: rec(e1, 0, 0, 0) } }, { id: 5, name: 'Absent', class_id: 1, exams: {} }, { id: 6, name: 'Outside', class_id: 2, exams: { 1: rec(e1, 150,100,100) } });
  const model = scoreLeaderboardModel(list, [e1], 'arts');
  assert.deepEqual(ids(model).slice(0,3), [3,2,4]);
  assert.equal(model.rows.find(row => row.student.id === 1).score, null);
  assert.equal(model.rows.find(row => row.student.id === 1).gr, null);
  assert.equal(model.rows.find(row => row.student.id === 4).position, 3);
  assert.equal(model.rows.find(row => row.student.id === 5).position, null);
  assert.ok(!ids(model).includes(6));
});

test('六科考试仍有三类选择，未开齐文科明确显示无榜单，理科与总成绩相同', () => {
  const six = { ...e1, subjects: Object.fromEntries(keys.filter(key => !['zz','ls','dl'].includes(key)).map(key => [key, e1.subjects[key]])) };
  const list = students();
  assert.equal(scoreLeaderboardModel(list, [six], 'arts').availableExams, 0);
  assert.match(scoreLeaderboard(list, [six], { kind: 'arts' }), /未开齐文科成绩所需科目/);
  assert.deepEqual(ids(scoreLeaderboardModel(list, [six], 'science')), ids(scoreLeaderboardModel(list, [six], 'total')));
});

test('区间按各类别得分率而非原始分数排序，只计该类别有效完整场次', () => {
  const e2 = exam(2, 2), list = students();
  list[0].exams[2] = rec(e2, 200, 180, 80);
  list[1].exams[2] = rec(e2, 200, 80, 180);
  list[2].exams[2] = rec(e2, 240, 140, 140);
  list[0].exams[2].subs.zz.s = null;
  const arts = scoreLeaderboardModel(list, [e1,e2], 'arts');
  const science = scoreLeaderboardModel(list, [e1,e2], 'science');
  assert.deepEqual(ids(arts), [1,3,2]);
  assert.deepEqual(ids(science), [2,3,1]);
  assert.equal(arts.rows[0].n, 1);
  assert.equal(arts.rows[0].rate, 76);
  assert.equal(science.rows[0].n, 2);
  assert.equal(science.rows[0].rate, 76);
  assert.equal(science.rows[0].change, 0);
});

test('级名次变化不跨六科/九科总分或不同名次来源，文理科分别取本组名次', () => {
  const old = exam(0), list = students();
  list[0].exams[0] = rec(old, 100,80,60);
  list[0].exams[0].score_groups.arts.gr = 550;
  assert.equal(scoreLeaderboardModel(list, [e1], 'arts', { previousExam: old }).rows.find(row => row.student.id === 1).change, 50);
  list[0].exams[0].score_groups.arts.gr_source = undefined;
  assert.equal(scoreLeaderboardModel(list, [e1], 'arts', { previousExam: old }).rows.find(row => row.student.id === 1).change, null);
  const six = { ...old, subjects: Object.fromEntries(keys.filter(key => !['zz','ls','dl'].includes(key)).map(key => [key, old.subjects[key]])) };
  list[0].exams[0] = rec(six, 100,80,60);
  assert.equal(scoreLeaderboardModel(list, [e1], 'total', { previousExam: six }).rows.find(row => row.student.id === 1).change, null);
});

test('点击类别会重绘分数和学生顺序，重复绑定不重复触发，并恢复焦点及播报', () => {
  const list = students();
  let handler, bindings = 0, selected, focused;
  const node = { dataset: {}, innerHTML: scoreLeaderboard(list, [e1]), contains: () => true,
    addEventListener(type, fn) { assert.equal(type, 'click'); handler = fn; bindings++; },
    querySelector(selector) { return { focus() { focused = selector; } }; } };
  const root = { querySelectorAll: () => [node] };
  const options = { students: list, exams: [e1], onChange: key => { selected = key; } };
  bindScoreLeaderboards(root, options); bindScoreLeaderboards(root, options);
  assert.equal(bindings, 1);
  const button = { dataset: { scoreKind: 'arts' } };
  handler({ target: { closest: () => button } });
  assert.equal(selected, 'arts');
  assert.match(node.innerHTML, /文科成绩榜/);
  assert.match(node.innerHTML, /data-score-kind="arts" aria-pressed="true"/);
  assert.match(node.innerHTML, /role="status" aria-live="polite"/);
  assert.ok(node.innerHTML.indexOf('data-board-student="1"') < node.innerHTML.indexOf('data-board-student="3"'));
  assert.equal(focused, '[data-score-kind="arts"]');
  button.dataset.scoreKind = 'science'; handler({ target: { closest: () => button } });
  assert.match(node.innerHTML, /理科成绩榜/);
  assert.ok(node.innerHTML.indexOf('data-board-student="2"') < node.innerHTML.indexOf('data-board-student="3"'));
});

test('报告接入真实单场及区间榜，转义姓名和考试，空数据不出现非法数字', () => {
  const list = students(); list[0].name = '<img src=x onerror=alert(1)>';
  const html = scoreLeaderboard(list, [{ ...e1, name: '<本场>' }]);
  assert.match(html, /&lt;img/); assert.match(html, /&lt;本场&gt;/);
  assert.doesNotMatch(html, /<img|NaN|undefined/);
  assert.doesNotMatch(scoreLeaderboard([], []), /NaN|undefined/);
  const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /bindScoreLeaderboards\(document/);
  assert.match(app, /scoreLeaderboard\(st.students, \[curE\]/);
  assert.match(app, /scoreLeaderboard\(st.students, ex,/);
  assert.equal((app.match(/\$\{leaderboard\}/g) || []).length, 2);
  assert.doesNotMatch(app, /<h3>总分榜 |<h3>区间综合榜 /);
});
