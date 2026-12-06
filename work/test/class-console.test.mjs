import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderClassConsole, bindClassConsole} from '../public/js/class-console.js';
import {bindConsoleRegion} from '../public/js/class-console-view.js';

// 全部样本在内存中生成：不读取成绩库，不启动服务器或浏览器。
const subject = (name, full = 100) => ({name, full});
function exam(id, subjects, class_ids = [1], extra = {}) {
  return {id, name: `合成场次 ${id}`, short: `场${id}`, class_ids, subjects,
    total_full: Object.values(subjects).reduce((n, s) => n + s.full, 0), ...extra};
}
const record = (scores, total) => ({subs: Object.fromEntries(Object.entries(scores).map(([k, s]) => [k, {s}])), total: {s: total}});
const student = (class_id, exams) => ({class_id, exams, id: 'PRIVATE-PUPIL-ID', name: 'PRIVATE-PUPIL-NAME'});
const decodeAttr = text => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'"})[k]);
const encodedModel = html => html.match(/data-cc-model="([^"]+)"/)[1];
const modelOf = html => JSON.parse(decodeAttr(encodedModel(html)));
function panelOf(html, kind) {
  const start = html.indexOf(`<section class="cc-panel cc-${kind}-panel">`);
  assert.notEqual(start, -1);
  return html.slice(start, html.indexOf('</section>', start));
}
function kpi(html, title) {
  const values = [...html.matchAll(/<dt[^>]*>([^<]+)<\/dt><dd class="cc-metric-value"><strong>([^<]+)<\/strong>(?:<small>([^<]+)<\/small>)?<\/dd>/g)];
  const row = values.find(m => m[1] === title);
  assert.ok(row, title);
  return [row[2], row[3] || ''];
}

// 只实现控制台需要的 DOM 契约；捕获公共弹窗参数，而不是伪造一个浏览器。
function control(dataset = {}) {
  const events = new Map();
  return {dataset, events, value: '0', addEventListener(type, fn) {
    const list = events.get(type) || []; list.push(fn); events.set(type, list);
  }, fire(type) { for (const fn of events.get(type) || []) fn(); }};
}
function fixture(html) {
  const select = control(), body = {innerHTML: ''}, live = {textContent: ''};
  const openers = [...html.matchAll(/data-cc-expand="([^"]+)"/g)].map(m => control({ccExpand: m[1]}));
  const root = {dataset: {ccModel: decodeAttr(encodedModel(html))}, matches: s => s === '[data-class-console]',
    querySelector: s => ({'[data-cc-trend]': select, '[data-cc-trend-body]': body, '[data-cc-status]': live})[s],
    querySelectorAll: s => s === '[data-cc-expand]' ? openers : []};
  const opened = [];
  function bind() { bindConsoleRegion(root, args => { opened.push(args); return null; }); }
  function open(kind) {
    const opener = openers.find(b => b.dataset.ccExpand === kind), before = opened.length;
    opener.fire('click'); assert.equal(opened.length, before + 1); assert.equal(opened.at(-1).opener, opener);
    return opened.at(-1);
  }
  return {root, select, body, live, openers, bind, open};
}

function mixed() {
  const first = exam(11, {p: subject('甲学科'), q: subject('乙学科')}, ['1', 2], {name: '起点样卷'});
  const last = exam(12, {p: subject('甲学科', 200), q: subject('乙学科')}, ['2', 3], {name: '末场样卷'});
  const students = [
    student(1, {11: record({p: 0, q: 0}, 0), 12: record({p: 200, q: 100}, 300)}), // 第二笔不属于参试班级。
    student('2', {11: record({p: 80, q: 80}, 160), 12: record({p: 100, q: 50}, 150)}),
    student(2, {11: record({p: 40, q: null}, 40), 12: record({p: 200, q: 100}, 300)}),
    student(2, {}),
    student(3, {11: record({p: 100, q: 100}, 200), 12: record({p: 0, q: 0}, 0)}),
    {class_id: 9, get exams() { throw Error('不应访问无关班级的考试记录'); }},
  ];
  return {first, last, st: {students}};
}

test('零分有效、缺科与无效分数不补零；五档含临界值且占比以完整人数为分母', () => {
  const e = exam(1, {p: subject('甲学科')});
  const students = [0, 59.9, 60, 70, 80, 90, 100, null, -1, 101, '40', Infinity].map(v => student(1, {1: record({p: v}, v)}));
  students.push(student(1, {1: record({p: 65}, null)})); // 有效学科，无有效总分。
  const html = renderClassConsole({students}, [e]), data = modelOf(html);
  assert.deepEqual(data.bins, [2, 1, 1, 1, 2]);
  assert.equal(data.columns[0].n, 7); assert.equal(data.subjects[0].n, 8);
  assert.deepEqual(kpi(html, '总分及格率'), ['71.4', '%']);
  assert.deepEqual(kpi(html, '总分优秀率'), ['42.9', '%']);
  assert.equal((panelOf(html, 'dist').match(/scope="row"/g) || []).length, 5);
  assert.match(panelOf(html, 'dist'), /conic-gradient/);
  assert.doesNotMatch(html, /NaN|Infinity|undefined|PRIVATE-PUPIL/);
});

test('区间：逐场班均等权、每人均值分档、学科按有效科次加权；每场只取参试班级', () => {
  const {st, first, last} = mixed(), html = renderClassConsole(st, [first, last]);
  const data = modelOf(html);
  assert.deepEqual(data.columns.map(c => [c.n, c.mean]), [[2, 40], [3, 50]]);
  assert.deepEqual(kpi(html, '逐场班均得分率的平均'), ['45', '%']); // 合并所有总分记录会错误得到 46%。
  assert.deepEqual(kpi(html, '最近一场完整总分'), ['3', '/ 4 人']);
  assert.deepEqual(data.bins, [2, 1, 0, 0, 1]); // 每人只计一次：0、65、100、0。
  assert.deepEqual(kpi(html, '区间及格率'), ['50', '%']);
  assert.deepEqual(kpi(html, '区间优秀率'), ['25', '%']);
  const [p, q] = data.subjects;
  assert.equal(p.mean, 45); assert.equal(q.mean, 46); assert.equal(q.n, 5);
  assert.deepEqual(q.cells.map(c => [c.mean, c.n]), [[40, 2], [50, 3]]);
  assert.deepEqual([p.pair.n, p.pair.delta, q.pair.n, q.pair.delta], [2, 15, 1, -30]);
  assert.deepEqual(kpi(html, '配对总分变化'), ['-30', '个百分点']);
  assert.match(html, /data-paper-exam="12" aria-label="查看最近一场试卷"/);
  assert.doesNotMatch(html, /data-report-dashboard|PRIVATE-PUPIL/);
});

test('未传历史列表时按输入场次绘图，前场只作配对基线；保留可见试卷按钮', () => {
  const {st, first, last} = mixed();
  Object.defineProperty(st, 'exams', {get() { throw Error('不能从全局考试列表补造走势'); }});
  const html = renderClassConsole(st, [last], first), data = modelOf(html), ui = fixture(html);
  assert.deepEqual(data.columns.map(c => c.name), ['末场样卷']);
  assert.deepEqual(kpi(html, '班均总分'), ['150', '分']);
  assert.deepEqual(kpi(html, '配对总分变化'), ['-30', '个百分点']);
  assert.match(html, /data-paper-exam="12" aria-label="查看本场试卷"/);
  assert.match(panelOf(html, 'trend'), /本场快照[\s\S]+末场样卷/);
  ui.bind(); const heat = ui.open('heat'), trend = ui.open('trend');
  assert.match(heat.content, /末场样卷/); assert.match(trend.content, /末场样卷/);
  assert.doesNotMatch(heat.content + trend.content, /起点样卷|cc-segment/);
  assert.equal(trend.context, '全部历史 · 1 场');
});

test('热力格区分有效 0%、未开考、无有效记录；总分科目组成变化与缺失均断线', () => {
  const a = subject('甲学科'), b = subject('乙学科');
  const exams = [exam(1, {a}), exam(2, {b}), exam(3, {a: subject('甲学科', 200), b}), exam(4, {a, b})];
  const students = [student(1, {1: record({a: 0}, 0), 2: record({b: 60}, 60), 3: record({a: 160, b: 20}, 180)})];
  const html = renderClassConsole({students}, exams), data = modelOf(html), ui = fixture(html);
  assert.match(html, /两场科目组成不同，不比较总分/);
  assert.deepEqual(data.subjects[0].cells, [{mean: 0, n: 1, full: 100}, null, {mean: 80, n: 1, full: 200}, {mean: null, n: 0, full: 100}]);
  assert.doesNotMatch(panelOf(html, 'trend'), /class="cc-segment"/);
  ui.bind(); const heat = ui.open('heat').content;
  assert.match(heat, /cc-level-0"[^>]+>0<small>1 人/);
  assert.match(heat, /class="cc-missing"[^>]+>—<small>未开考/);
  assert.match(heat, /class="cc-missing"[^>]+>—<small>无有效成绩/);
  ui.select.value = '1'; ui.select.fire('change');
  assert.doesNotMatch(ui.body.innerHTML, /class="cc-segment"/); // 不能跨未开考的第二场连线。
  assert.match(ui.open('trend').content, /未开考/);
});

test('科目相同但参试班级不重叠时不给配对变化，也不拿另一班的旧记录配对', () => {
  const courses = {a: subject('甲学科')}, exams = [exam(1, courses, [1]), exam(2, courses, [2])];
  const recs = {1: record({a: 20}, 20), 2: record({a: 80}, 80)};
  const html = renderClassConsole({students: [student(1, recs), student(2, recs)]}, exams);
  assert.deepEqual(kpi(html, '配对总分变化'), ['—', '']);
  assert.match(html, /两场无共同的完整总分样本/);
  assert.equal(modelOf(html).subjects[0].pair.delta, null);
  const ui = fixture(html); ui.bind(); assert.match(ui.open('subjects').content, /无共同有效样本/);
});

test('没有考试、没有参与班级或没有完整总分时不产生伪百分比、伪试卷或伪学生', () => {
  const noExams = renderClassConsole({students: []}, []);
  assert.match(noExams, /所选范围暂无考试/); assert.doesNotMatch(noExams, /data-paper-exam|data-cc-model/);
  const e = exam(9, {a: subject('测试科目')}); delete e.class_ids;
  const emptyScope = renderClassConsole({students: [student(1, {9: record({a: 99}, 99)})]}, [e]);
  assert.equal(modelOf(emptyScope).columns[0].mean, null);
  const html = renderClassConsole({students: [student(1, {})]}, [exam('invalid-id', {a: subject('测试科目')})]);
  for (const name of ['本场班均得分率', '班均总分', '总分及格率', '总分优秀率']) assert.deepEqual(kpi(html, name), ['—', '']);
  assert.doesNotMatch(html, /data-paper-exam|NaN|Infinity|undefined|conic-gradient/);
  const ui = fixture(html); ui.bind(); const dist = ui.open('distribution').content;
  assert.equal((dist.match(/<td>—<\/td>/g) || []).length, 5);
});

test('缩略限制行列，放大含全部场次与学科；连续有效场次可连线，放大保留选科', () => {
  const courses = Object.fromEntries(Array.from({length: 9}, (_, i) => [`k${i}`, subject(`合成学科${i + 1}`)]));
  const exams = Array.from({length: 30}, (_, i) => exam(i + 1, courses, [1], {name: `完整场名-${String(i + 1).padStart(2, '0')}`}));
  const records = Object.fromEntries(exams.map(e => [e.id, record(Object.fromEntries(Object.keys(courses).map(k => [k, e.id])), e.id * 9)]));
  const html = renderClassConsole({students: [student(1, records)]}, exams), ui = fixture(html);
  assert.equal((panelOf(html, 'heat').match(/scope="row"/g) || []).length, 6);
  assert.equal((panelOf(html, 'heat').match(/scope="col"/g) || []).length, 5); // 科目列 + 最近四场。
  assert.doesNotMatch(panelOf(html, 'heat'), /完整场名-01|合成学科9/);
  assert.equal((panelOf(html, 'trend').match(/class="cc-point"/g) || []).length, 6);
  ui.bind(); ui.bind(); ui.select.value = '9'; ui.select.fire('change');
  const heat = ui.open('heat'), t = ui.open('trend'), ledger = ui.open('subjects');
  assert.match(heat.content, /完整场名-01/); assert.match(heat.content, /完整场名-30/); assert.match(heat.content, /合成学科9/);
  assert.equal((heat.content.match(/scope="row"/g) || []).length, 9);
  assert.equal((heat.content.match(/scope="col"/g) || []).length, 31);
  assert.match(t.title, /合成学科9/); assert.match(t.context, /全部历史 · 30 场/);
  assert.equal((t.content.match(/scope="row"/g) || []).length, 30);
  assert.equal((t.content.match(/class="cc-segment"/g) || []).length, 29);
  assert.match(t.content, /完整场名-01/); assert.match(t.content, /完整场名-30/);
  assert.match(ledger.content, /合成学科9/); assert.match(ledger.content, /变化（百分点）/);
  assert.match(ui.body.innerHTML, /合成学科9/); assert.match(ui.live.textContent, /合成学科9/);
  assert.equal(ui.select.events.get('change').length, 1);
});

test('绑定页面容器或单个区域均幂等，两个区域的选科独立', () => {
  const {st, first, last} = mixed(), html = renderClassConsole(st, [first, last]);
  const a = fixture(html), b = fixture(html);
  const page = {querySelectorAll: s => { assert.equal(s, '[data-class-console]'); return [a.root, b.root]; }};
  bindClassConsole(page); bindClassConsole(a.root); bindClassConsole(page);
  for (const ui of [a, b]) {
    assert.equal(ui.select.events.get('change').length, 1);
    for (const opener of ui.openers) assert.equal(opener.events.get('click').length, 1);
  }
  a.select.value = '2'; a.select.fire('change');
  assert.match(a.body.innerHTML, /乙学科/); assert.equal(b.body.innerHTML, ''); assert.equal(b.select.value, '0');
});

test('考试名、简称、科目名在标签、属性和弹窗 HTML 中转义，聚合不包含个人明细', () => {
  const name = '<em data-demo="x">科&\'甲</em>', testName = '<b data-demo="y">场&乙</b>';
  const e = exam(17, {'key/<unsafe>': subject(name)}, [1], {name: testName, short: '</th>"&'});
  const st = {students: [student(1, {17: record({'key/<unsafe>': 0}, 0)})]};
  const html = renderClassConsole(st, [e]), data = modelOf(html), ui = fixture(html);
  assert.equal(data.subjects[0].name, name); assert.equal(data.columns[0].name, testName);
  assert.doesNotMatch(decodeAttr(encodedModel(html)), /PRIVATE-PUPIL|"class_id"|"exams"|"subs"|"id"|key\/<unsafe>/);
  ui.bind(); ui.select.value = '1'; ui.select.fire('change');
  const views = [html, ui.body.innerHTML, ...['distribution', 'subjects', 'heat', 'trend'].map(kind => ui.open(kind).content)];
  for (const view of views) assert.doesNotMatch(view, /<em data-demo|<b data-demo|<unsafe>|PRIVATE-PUPIL/);
  for (const view of [html, ui.open('heat').content, ui.open('trend').content]) {
    assert.match(view, /&lt;em data-demo=&quot;x&quot;&gt;科&amp;&#39;甲/);
    assert.match(view, /&lt;b data-demo=&quot;y&quot;&gt;场&amp;乙/);
  }
});


test('历史趋势、热力矩阵和放大明细不随统计范围变化；历史独有科目仍可选择', () => {
  const courses = {a: subject('常考科目'), b: subject('早期科目')};
  const first = exam(1, courses), gap = exam(2, courses), last = exam(3, {a: courses.a});
  const history = [first, gap, last];
  const st = {students: [student(1, {1: record({a: 0, b: 80}, 80), 3: record({a: 90}, 90)})]};
  const scopes = [[first], [last], [gap, last], history];
  const reports = scopes.map(scope => renderClassConsole(st, scope, null, history));
  const expected = modelOf(reports[0]).history;
  for (const [i, html] of reports.entries()) {
    const data = modelOf(html), ui = fixture(html);
    assert.deepEqual(data.history, expected);
    assert.equal(data.columns.length, scopes[i].length);
    assert.equal(panelOf(html, 'trend'), panelOf(reports[0], 'trend'));
    assert.equal(panelOf(html, 'heat'), panelOf(reports[0], 'heat'));
    ui.bind(); ui.select.value = '2'; ui.select.fire('change');
    const detail = ui.open('trend');
    assert.match(detail.title, /早期科目/);
    assert.equal(detail.context, '全部历史 · 3 场');
    assert.match(detail.content, /合成场次 1/);
    assert.match(detail.content, /无有效成绩/);
    assert.match(detail.content, /未开考/);
    assert.doesNotMatch(detail.content, /class="cc-segment"/);
    assert.match(ui.open('heat').content, /早期科目/);
  }
  assert.deepEqual(kpi(reports[0], '本场班均得分率'), ['40', '%']);
  assert.deepEqual(kpi(reports[1], '本场班均得分率'), ['90', '%']);
  assert.notDeepEqual(modelOf(reports[0]).bins, modelOf(reports[1]).bins);
  assert.deepEqual(expected.columns.map(c => c.mean), [40, null, 90]);
});

test('历史聚合遵守各场参与班级；显式空历史保持为空', () => {
  const {st, first, last} = mixed();
  const html = renderClassConsole(st, [last], first, [first, last]);
  assert.deepEqual(modelOf(html).history.columns.map(c => [c.n, c.mean]), [[2, 40], [3, 50]]);
  const empty = renderClassConsole(st, [last], first, []), ui = fixture(empty);
  assert.deepEqual(modelOf(empty).history, {columns: [], subjects: []});
  assert.match(panelOf(empty, 'trend'), /暂无历史考试记录/);
  assert.deepEqual(kpi(empty, '本场班均得分率'), ['50', '%']);
  ui.bind(); assert.match(ui.open('trend').content, /暂无历史考试记录/);
});
