import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { calculate, groupsFor, scoreGroupsReport } from '../public/js/score-groups.js';
import * as A from '../public/js/analysis.js';

const keys = ['yw', 'sx', 'yy', 'wl', 'hx', 'sw', 'zz', 'ls', 'dl'];
const exam = { id: 1, name: '<测试考试>', short: '<本场>', subjects: Object.fromEntries(keys.map(k => [k, { name: k, full: ['yw', 'sx', 'yy'].includes(k) ? 150 : 100 }])), total_full: 1050 };
const record = () => ({ subs: Object.fromEntries(keys.map(k => [k, { s: 50 }])), total: { s: 450 } });

test('共享计算在没有 CommonJS 的浏览器模块环境中正常加载', () => {
  const browser = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL('../public/score-groups-core.js', import.meta.url), 'utf8'), browser);
  assert.deepEqual(Object.keys(browser.GradeScoreGroups), ['definitions', 'calculate', 'rank', 'stats']);
  assert.equal(browser.GradeScoreGroups.calculate(exam, record()).arts.s, 300);
});

test('分类报告显示三类成绩、正确满分和来源，转义考试名称', () => {
  const rec = record();
  rec.score_groups = calculate(exam, rec);
  rec.score_groups.arts.gr = 500;
  rec.score_groups.arts.gr_source = 'recorded';
  const student = { id: 1, exams: { 1: rec } };
  const html = scoreGroupsReport([exam], [student], {}, student);
  for (const label of ['文科成绩', '理科成绩', '总成绩', '300 / 750', '450 / 1050', '保留原始导入名次', '&lt;本场&gt;']) assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /<本场>|NaN|undefined/);
});

test('分类报告保留零分、缺考和未开齐科目的差别', () => {
  const six = { ...exam, subjects: Object.fromEntries(keys.slice(0, 6).map(k => [k, exam.subjects[k]])) };
  const rec = { subs: Object.fromEntries(keys.slice(0, 6).map(k => [k, { s: 0 }])) };
  const student = { id: 1, exams: { 1: rec } };
  const personal = scoreGroupsReport([six], [student], {}, student);
  assert.match(personal, /本场未开齐该类科目/);
  assert.equal((personal.match(/0 \/ 750/g) || []).length, 2);
  const classReport = scoreGroupsReport([six], [student, { id: 2, exams: {} }], {});
  assert.equal((classReport.match(/<td>1<\/td><td>0 \/ 750/g) || []).length, 2);
  assert.doesNotMatch(classReport + personal, /NaN|undefined/);
});

test('前端不会沿用分数已变化或缺科时的分类旧名次', () => {
  const rec = record();
  rec.score_groups = calculate(exam, rec);
  rec.score_groups.science.cr = 2;
  rec.score_groups.science.gr = 250;
  assert.equal(groupsFor(exam, rec).science.gr, 250);
  rec.subs.wl.s = 49;
  assert.equal(groupsFor(exam, rec).science.gr, null);
  rec.subs.wl.s = null;
  assert.equal(groupsFor(exam, rec).science.s, null);
  assert.equal(groupsFor(exam, rec).science.cr, null);
});

test('前端 CSV 按当前范围导出文理总三类，不修改原始记录', () => {
  const rec = record();
  rec.subs.wl.s = null;
  const student = { id: 1, name: '测试学生', exams: { 1: rec } };
  const before = JSON.stringify(student);
  A.setData({ exams: [exam], students: [student] });
  const rows = A.exportRows([student], [exam]);
  assert.equal(rows.find(row => row[4] === '文科成绩')[5], 300);
  assert.equal(rows.find(row => row[4] === '理科成绩')[5], null);
  assert.equal(rows.find(row => row[4] === '总成绩')[5], null);
  assert.equal(rows.filter(row => ['文科成绩', '理科成绩', '总成绩'].includes(row[4])).length, 3);
  assert.equal(JSON.stringify(student), before);
});
