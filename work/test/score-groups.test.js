'use strict';
const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
// Never open the application's real database, including when run with other tests.
const scratch = process.env.TEST_SCRATCH_DIR || path.join(require('os').tmpdir(), 'grade-manager-tests');
fs.mkdirSync(scratch, { recursive: true });
process.env.DATA_DIR = fs.mkdtempSync(path.join(scratch, 'score-groups-'));
const groups = require('../public/score-groups-core');
const store = require('../lib/store');
const api = require('../lib/api');
const csv = require('../lib/csv');
const admin = { id: 1, role: 'admin', username: 'admin' };
const teacher = { id: 2, role: 'teacher', username: 'teacher' };
const student = { id: 3, role: 'student', student_id: 1, username: 'student' };
const subjectNames = { yw: '语文', sx: '数学', yy: '英语', zz: '政治', ls: '历史', dl: '地理', wl: '物理', hx: '化学', sw: '生物' };
function exam(keys = Object.keys(subjectNames)) {
  return { id: 1, name: '九科考试', class_ids: [1, 2], total_full: 9999,
    subjects: Object.fromEntries(keys.map(k => [k, { name: subjectNames[k], full: ['yw', 'sx', 'yy'].includes(k) ? 150 : 100 }])) };
}
function record(id, common, arts, science) {
  return { id, student_id: id, exam_id: 1,
    subs: Object.fromEntries(Object.keys(subjectNames).map(k => [k, { s: ['yw', 'sx', 'yy'].includes(k) ? common : ['zz', 'ls', 'dl'].includes(k) ? arts : science }])),
    total: { s: 123, cr: 99, gr: 99 }, extra: { private_note: '机密备注' } };
}
function fixture() {
  return { settings: { secret_key: 'score-groups-test-only' }, counters: { users: 3, classes: 3, students: 5, exams: 1, scores: 5 },
    users: [admin, teacher, student], classes: [{ id: 1, name: '本班', teacher_ids: [2] }, { id: 2, name: '他班', teacher_ids: [] }, { id: 3, name: '考外班', teacher_ids: [] }],
    students: [1, 2, 3, 4, 5].map(id => ({ id, name: ['自己', '同班他人', '他班甲', '他班乙', '考外学生'][id - 1], sno: '00' + id, class_id: id < 3 ? 1 : id < 5 ? 2 : 3 })),
    exams: [exam()], scores: [record(1, 100, 90, 40), record(2, 100, 70, 80), record(3, 100, 70, 80), record(4, 100, 50, 30), record(5, 150, 100, 100)] };
}
function call(url, user = admin) {
  const parsed = new URL(url, 'http://test');
  const route = api.routes.find(r => r.method === 'GET' && r.re.test(parsed.pathname));
  assert.ok(route, url);
  return route.handler({ user, body: {}, query: Object.fromEntries(parsed.searchParams), params: route.re.exec(parsed.pathname).slice(1), req: { headers: {} }, token: null });
}
beforeEach(() => store.replaceAll(fixture()));
after(() => store.saveSync());

test('九科分组定义包含公共三科、正确满分，忽略旧 total_full', () => {
  const defs = groups.definitions(exam());
  assert.deepEqual(defs.map(d => [d.key, d.name, d.full, d.available]), [['arts', '文科成绩', 750, true], ['science', '理科成绩', 750, true], ['total', '总成绩', 1050, true]]);
  assert.deepEqual(defs[0].subjects, ['yw', 'sx', 'yy', 'zz', 'ls', 'dl']);
  assert.deepEqual(defs[1].subjects, ['yw', 'sx', 'yy', 'wl', 'hx', 'sw']);
  assert.equal(defs[2].subjects.length, 9);
});

test('无 combos 历史记录从科目派生三组，不改原 total/combos', () => {
  const row = record(1, 100, 90, 40), before = JSON.stringify(row);
  const result = groups.calculate(exam(), row);
  assert.deepEqual(['arts', 'science', 'total'].map(k => result[k].s), [570, 420, 690]);
  assert.ok(Object.values(result).every(g => g.complete && g.available && g.cr === null && g.gr === null));
  assert.equal(JSON.stringify(row), before);
  assert.equal(Object.hasOwn(row, 'combos'), false);
});

test('六科理科考试不伪造文科，理科和全部科目总分各自可用', () => {
  const e = exam(['yw', 'sx', 'yy', 'wl', 'hx', 'sw']);
  const result = groups.calculate(e, record(1, 100, 90, 40));
  assert.deepEqual(result.arts, { s: null, full: null, available: false, complete: false, cr: null, gr: null });
  assert.equal(result.science.s, 420); assert.equal(result.science.full, 750);
  assert.equal(result.total.s, 420); assert.equal(result.total.full, 750);
});

test('缺科只影响所属分组，不完整成绩不求部分和；零分合法', () => {
  const row = record(1, 0, 0, 0);
  assert.ok(Object.values(groups.calculate(exam(), row)).every(g => g.s === 0 && g.complete));
  delete row.subs.zz;
  const result = groups.calculate(exam(), row);
  assert.equal(result.arts.s, null); assert.equal(result.total.s, null);
  assert.equal(result.arts.full, 750); assert.equal(result.arts.available, true);
  assert.equal(result.science.s, 0); assert.equal(result.science.complete, true);
});

test('缺考、空白、非有限数及越界值均无分数无排名，不误当零', () => {
  for (const value of [null, undefined, '', ' ', '80', true, NaN, Infinity, -1, 101]) {
    const row = record(1, 100, 90, 40); row.subs.zz.s = value;
    const ranked = groups.rank(exam(), [row], [{ id: 1, class_id: 1 }]).get(1);
    assert.equal(ranked.arts.s, null, String(value)); assert.equal(ranked.arts.cr, null);
    assert.equal(ranked.total.gr, null); assert.equal(ranked.science.s, 420);
  }
  assert.ok(Object.values(groups.calculate(exam(), null)).every(g => g.s === null));
});

test('缺少有效满分及空考试不构造可用总分', () => {
  for (const full of [0, -1, null, '100', NaN]) {
    const e = exam(); e.subjects.zz.full = full;
    const result = groups.calculate(e, record(1, 100, 90, 40));
    assert.equal(result.arts.available, false); assert.equal(result.total.full, null);
    assert.equal(result.science.s, 420);
  }
  assert.ok(groups.definitions({ subjects: {} }).every(g => !g.available && g.full === null));
});

test('三组独立班/级排名，排除考试外班级及未知学生', () => {
  const db = fixture(); db.scores.push(record(99, 150, 100, 100));
  const ranked = groups.rank(db.exams[0], db.scores, db.students);
  assert.deepEqual([...ranked.keys()], [1, 2, 3, 4]);
  assert.deepEqual([ranked.get(1).arts.gr, ranked.get(1).science.gr, ranked.get(1).total.gr], [1, 3, 3]);
  assert.deepEqual([ranked.get(1).arts.cr, ranked.get(1).science.cr, ranked.get(1).total.cr], [1, 2, 2]);
  assert.deepEqual([ranked.get(3).arts.cr, ranked.get(3).science.cr, ranked.get(3).total.cr], [1, 1, 1]);
});

test('竞争排名采用 1,2,2,4，字符串 ID 兼容，零分参与排名', () => {
  const e = exam(); const students = [1, 2, 3, 4, 5].map(id => ({ id: String(id), class_id: '1' }));
  const rows = [90, 80, 80, 70, 0].map((v, i) => ({ ...record(i + 1, v, v, v), student_id: String(i + 1) }));
  const ranked = groups.rank(e, rows, students);
  for (const key of ['arts', 'science', 'total']) {
    assert.deepEqual([...ranked.values()].map(g => g[key].gr), [1, 2, 2, 4, 5]);
    assert.deepEqual([...ranked.values()].map(g => g[key].cr), [1, 2, 2, 4, 5]);
  }
});

test('分组统计独立排除缺考，包含零分，空统计为 null', () => {
  const complete = groups.calculate(exam(), record(1, 100, 90, 40));
  const zero = groups.calculate(exam(), record(2, 0, 0, 0));
  const row = record(3, 100, 90, 40); row.subs.zz.s = null;
  const stats = groups.stats([complete, zero, groups.calculate(exam(), row)]);
  assert.deepEqual(stats.arts, { n: 2, avg: 285, max: 570, min: 0 });
  assert.deepEqual(stats.science, { n: 3, avg: 280, max: 420, min: 0 });
  assert.deepEqual(stats.total, { n: 2, avg: 345, max: 690, min: 0 });
  assert.deepEqual(groups.stats([]).total, { n: 0, avg: null, max: null, min: null });
});

test('成绩和数据集接口给出相同派生分组，读取不写入历史数据', () => {
  const before = JSON.stringify(store.all('scores'));
  const rows = call('/api/exams/1/scores').rows;
  assert.deepEqual(rows.map(r => r.student_id), [1, 2, 3, 4]);
  const ds = call('/api/dataset?class_id=1');
  assert.deepEqual(ds.students[0].exams['1'].score_groups, rows[0].score_groups);
  assert.equal(rows[0].score_groups.arts.s, 570); assert.equal(rows[0].score_groups.total.s, 690);
  assert.equal(rows[0].total.s, 123);
  assert.equal(JSON.stringify(store.all('scores')), before);
});

test('教师只见管辖班级，但级排名仍按整个考试独立计算', () => {
  const rows = call('/api/exams/1/scores', teacher).rows;
  assert.deepEqual(rows.map(r => r.student_id), [1, 2]);
  assert.equal(rows[0].score_groups.science.gr, 3);
  assert.deepEqual(call('/api/dataset', teacher).students.map(s => s.id), [1, 2]);
  assert.throws(() => call('/api/dataset?class_id=2', teacher), { status: 403 });
  assert.throws(() => call('/api/export?class_id=2', teacher), { status: 403 });
});

test('学生只见自己和匿名本班分组统计，不泄露姓名、他班、extra', () => {
  const ds = call('/api/dataset', student), text = JSON.stringify(ds);
  assert.deepEqual(ds.students.map(s => s.id), [1]);
  assert.deepEqual(ds.classStats['1'].score_groups.arts, { n: 2, avg: 540, max: 570, min: 510 });
  assert.deepEqual(ds.classStats['1'].score_groups.science, { n: 2, avg: 480, max: 540, min: 420 });
  assert.equal(ds.students[0].exams['1'].score_groups.science.gr, 3);
  for (const hidden of ['同班他人', '他班甲', '他班乙', '考外学生', '机密备注']) assert.ok(!text.includes(hidden), hidden);
  assert.equal(Object.hasOwn(ds.classStats['1'], 'students'), false);
  const rows = call('/api/exams/1/scores?student_id=2', student).rows;
  assert.deepEqual(rows.map(r => r.student_id), [1]);
  assert.equal(rows[0].score_groups.arts.s, 570);
  assert.throws(() => call('/api/export?class_id=2', student), { status: 403 });
});

test('导出包含三组分数、满分和独立名次，学生导出不带同班他人', () => {
  const rows = csv.parse(call('/api/export?class_id=1').csv);
  assert.deepEqual(rows[0], ['姓名', '学号', '考试', '科目', '分数', '满分', '班名次', '级名次']);
  const own = rows.filter(r => r[0] === '自己' && ['文科成绩', '理科成绩', '总成绩'].includes(r[3]));
  assert.deepEqual(own.map(r => r.slice(3)), [['文科成绩', '570', '750', '1', '1'], ['理科成绩', '420', '750', '2', '3'], ['总成绩', '690', '1050', '2', '3']]);
  const exported = call('/api/export?class_id=1', student).csv;
  assert.ok(!exported.includes('同班他人')); assert.ok(!exported.includes('他班甲'));
  assert.deepEqual(csv.parse(exported).filter(r => r[0] === '自己' && ['文科成绩', '理科成绩', '总成绩'].includes(r[3])), own);
});

function importedFixture() {
  const db = fixture();
  db.exams[0].combos = {
    historicalLiterature: { subjects: ['dl', 'ls', 'zz', 'yy', 'sx', 'yw'] },
    historicalScience: { subjects: ['sw', 'hx', 'wl', 'yy', 'sx', 'yw'] },
  };
  db.scores[0].imported = true;
  db.scores[0].total = { s: 690, cr: 17, gr: 558 };
  db.scores[0].combos = { historicalLiterature: { s: 570, cr: 12, gr: 234 }, historicalScience: { s: 420, cr: 25, gr: 678 } };
  return db;
}

test('导入的精确匹配分组保留原始全校大名次与来源，API/学生/导出一致', () => {
  store.replaceAll(importedFixture());
  const before = JSON.stringify(store.all('scores'));
  const expected = [['arts', 12, 234], ['science', 25, 678], ['total', 17, 558]];
  const row = call('/api/exams/1/scores').rows[0];
  for (const [key, cr, gr] of expected) {
    assert.equal(row.score_groups[key].cr, cr); assert.equal(row.score_groups[key].gr, gr);
    assert.equal(row.score_groups[key].cr_source, 'recorded'); assert.equal(row.score_groups[key].gr_source, 'recorded');
  }
  assert.deepEqual(call('/api/dataset', student).students[0].exams['1'].score_groups, row.score_groups);
  assert.deepEqual(call('/api/exams/1/scores', teacher).rows[0].score_groups, row.score_groups);
  const exported = csv.parse(call('/api/export?class_id=1', student).csv);
  assert.equal(exported.find(r => r[3] === '总成绩')[7], '558');
  assert.equal(exported.find(r => r[3] === '文科成绩')[7], '234');
  assert.equal(exported.find(r => r[3] === '理科成绩')[7], '678');
  assert.equal(JSON.stringify(store.all('scores')), before);
});

test('六科导入总成绩与六科组合保留全校名次，不可用文科无残存排名', () => {
  const db = importedFixture(); db.exams[0].subjects = exam(['yw', 'sx', 'yy', 'wl', 'hx', 'sw']).subjects;
  db.scores[0].total = { s: 420, cr: 20, gr: 558 };
  store.replaceAll(db);
  const result = call('/api/exams/1/scores').rows[0].score_groups;
  assert.equal(result.total.gr, 558); assert.equal(result.science.gr, 678);
  assert.equal(result.arts.s, null); assert.equal(result.arts.gr, null); assert.equal(result.arts.cr, null);
  assert.equal(result.arts.available, false);
});

test('缺科即使保留历史组合与总分名次也不得展示，未受影响分组保留', () => {
  const db = importedFixture(); db.scores[0].subs.zz.s = null; store.replaceAll(db);
  const result = call('/api/exams/1/scores').rows[0].score_groups;
  for (const key of ['arts', 'total']) {
    assert.equal(result[key].s, null); assert.equal(result[key].cr, null); assert.equal(result[key].gr, null);
    assert.equal(result[key].gr_source, undefined);
  }
  assert.equal(result.science.gr, 678);
});

test('非导入、分数不符、组合科目不精确及无效名次均回退计算', () => {
  for (const change of [
    db => { db.scores[0].imported = false; },
    db => { db.scores[0].total.s = 1; db.scores[0].combos.historicalLiterature.s = 1; },
    db => { db.scores[0].total.gr = 0; db.scores[0].total.cr = -2; db.exams[0].combos.historicalLiterature.subjects = ['yw', 'sx', 'yy', 'zz', 'ls', 'ls']; },
    db => { db.scores[0].total.gr = 3.5; db.scores[0].total.cr = '17'; db.exams[0].combos.historicalLiterature.subjects.push('wl'); },
  ]) {
    const db = importedFixture(); change(db); store.replaceAll(db);
    const result = call('/api/exams/1/scores').rows[0].score_groups;
    assert.equal(result.total.gr, 3); assert.equal(result.total.cr, 2);
    assert.equal(result.arts.gr, 1); assert.equal(result.arts.cr, 1);
    assert.equal(result.total.gr_source, undefined); assert.equal(result.arts.gr_source, undefined);
  }
});
