import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreLeaderboard, scoreLeaderboardModel, scoreBoardDetail, bindScoreLeaderboards } from '../public/js/score-leaderboard.js';

// Synthetic roster: a tie spans the preview boundary, a zero, two unranked rows and one ineligible class.
const exam = { id: 1, name: '合成<春> & "测试"', class_ids: [7], subjects: { yw: { full: 100 } } };
const pad = id => String(id).padStart(4, '0');
function roster() {
  const list = Array.from({ length: 44 }, (_, index) => {
    const id = index + 1;
    const score = id === 42 ? 0 : id === 6 ? 95 : 100 - id;
    const record = { subs: { yw: { s: id === 43 ? null : score } }, score_groups: { total: { s: score, cr: id, gr: 100 + id, gr_source: 'recorded' } } };
    return { id, name: id === 1 ? '<示例>&"一"' : `合成${pad(id)}`, sno: `LAB-${pad(id)}`, class_id: 7, exams: id === 44 ? {} : { 1: record } };
  });
  return [...list, { ...list[0], id: 45, name: '考外合成记录', class_id: 8 }];
}
const ids = html => Array.from(html.matchAll(/data-board-student="(\d+)"/g), match => Number(match[1]));
const cells = (html, id) => Array.from(html.match(new RegExp(`<tr data-board-student="${id}">([\\s\\S]*?)</tr>`))[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g), match => match[1]);

// Only the component's onMount boundary is faked; the real rendering, event callbacks and ranked rows run unchanged.
function mount(detail) {
  let focused = false;
  const input = Object.assign(new EventTarget(), { value: '', focus() { focused = true; } });
  const clear = Object.assign(new EventTarget(), { disabled: true });
  const count = {}, tbody = {};
  const elements = { '[data-score-board-search]': input, '[data-score-board-clear]': clear, '[data-score-board-count]': count, '[data-score-board-rows]': tbody };
  detail.onMount({ querySelector: selector => elements[selector] });
  return { input, clear, count, tbody, focused: () => focused,
    search(value) { input.value = value; input.dispatchEvent(new Event('input')); },
  };
}

test('44 条仅在页面输出前 5 条，不序列化余下姓名或学号，完整人数与预览分母独立', () => {
  const html = scoreLeaderboard(roster(), [exam]);
  assert.deepEqual(ids(html), [1, 2, 3, 4, 5]);
  assert.match(html, /预览 5\/44 条/);
  assert.match(html, /42 人有完整成绩/);
  assert.match(html, /data-score-board-open="total" aria-haspopup="dialog"/);
  assert.match(html, /合成&lt;春&gt; &amp; &quot;测试&quot;/);
  assert.match(html, /&lt;示例&gt;&amp;&quot;一&quot;/);
  assert.doesNotMatch(html, /合成0006|合成0044|考外合成记录|LAB-|<示例>/);
});

test('完整榜单沿用全部六列与排名口径，保留跨预览边界的并列、零分和缺录状态', () => {
  const detail = scoreBoardDetail(scoreLeaderboardModel(roster(), [exam]));
  const html = detail.content;
  assert.match(detail.title, /总成绩榜.*完整榜单/);
  assert.ok(detail.context.includes(exam.name)); // A text field, not HTML.
  assert.match(detail.context, /42 人有完整成绩/);
  assert.doesNotMatch(html, /class="sb-note"/);
  assert.equal([...html.matchAll(/<th scope="col">/g)].length, 6);
  for (const label of ['本榜名次', '姓名', '总成绩 / 满分', '得分率', '班 / 级名次', '级名次变化']) assert.ok(html.includes(`>${label}</th>`));
  assert.match(html, /显示 44\/44 条/);
  assert.equal(ids(html).length, 44);
  assert.deepEqual(cells(html, 6), ['5', '合成0006', '95 / 100', '95%', '6 / 106', '—']);
  assert.equal(cells(html, 7)[0], '7');
  assert.equal(cells(html, 42)[2], '0 / 100');
  assert.equal(cells(html, 43)[2], '缺科 / 部分录入');
  assert.equal(cells(html, 44)[2], '无记录');
  assert.match(html, /&lt;示例&gt;&amp;&quot;一&quot;/);
  assert.doesNotMatch(html, /data-score-kind=|考外合成记录|LAB-|<示例>/);
});

test('按姓名或学号筛选保留原名次；空结果不回显输入，清除恢复顺序、计数及输入焦点', () => {
  const list = roster(), before = JSON.stringify(list);
  const detail = scoreBoardDetail(scoreLeaderboardModel(list, [exam]));
  const ui = mount(detail);
  ui.search('  ｌａｂ-0006  ');
  assert.deepEqual(ids(ui.tbody.innerHTML), [6]);
  assert.deepEqual(cells(ui.tbody.innerHTML, 6), cells(detail.content, 6));
  assert.equal(ui.count.textContent, '显示 1/44 条');
  assert.equal(ui.clear.disabled, false);
  ui.search('合成004');
  assert.deepEqual(ids(ui.tbody.innerHTML), [40, 41, 42, 43, 44]);
  ui.search('<示例>');
  assert.deepEqual(ids(ui.tbody.innerHTML), [1]);
  assert.doesNotMatch(ui.tbody.innerHTML, /<示例>/);
  ui.search('"><svg onload=x>');
  assert.deepEqual(ids(ui.tbody.innerHTML), []);
  assert.match(ui.tbody.innerHTML, /colspan="6".*未找到匹配的学生/);
  assert.doesNotMatch(ui.tbody.innerHTML, /svg|onload/);
  assert.equal(ui.count.textContent, '显示 0/44 条');
  ui.clear.dispatchEvent(new Event('click'));
  assert.equal(ui.input.value, '');
  assert.equal(ui.clear.disabled, true);
  assert.equal(ui.focused(), true);
  assert.equal(ui.count.textContent, '显示 44/44 条');
  assert.deepEqual(ids(ui.tbody.innerHTML), ids(detail.content));
  assert.equal(JSON.stringify(list), before);
});

test('区间切换只更新本榜：摘要与完整表分别沿用所选类别排序和可用场次', () => {
  const keys = ['yw', 'sx', 'yy', 'zz', 'ls', 'dl', 'wl', 'hx', 'sw'];
  const subjects = Object.fromEntries(keys.map(k => [k, { full: 100 }]));
  const exams = [{ ...exam, subjects }, { ...exam, id: 2, name: '合成末场', subjects: { ...subjects, zz: { full: 0 } } }];
  const list = roster().slice(0, 7).map(s => {
    const record = { subs: Object.fromEntries(keys.map((key, i) => [key, { s: i < 3 ? 50 : i < 6 ? 100 - s.id : s.id }])) };
    return { ...s, exams: { 1: record, 2: record } };
  });
  list.push({ id: 8, name: '无有效场次', class_id: 7, exams: {} });
  let click, selected, focus;
  const node = { dataset: {}, contains: () => true, innerHTML: scoreLeaderboard(list, exams, { kind: 'science' }),
    addEventListener(type, fn) { assert.equal(type, 'click'); click = fn; }, querySelector(sel) { return { focus() { focus = sel; } }; } };
  bindScoreLeaderboards({ querySelectorAll: () => [node] }, { students: list, exams, onChange: k => { selected = k; } });
  assert.deepEqual(ids(node.innerHTML), [7, 6, 5, 4, 3]);
  assert.match(node.innerHTML, /data-score-board-open="science"/);
  click({ target: { closest: () => ({ dataset: { scoreKind: 'arts' } }) } });
  assert.equal(selected, 'arts');
  assert.equal(focus, '[data-score-kind="arts"]');
  assert.match(node.innerHTML, /data-score-board-open="arts"/);
  assert.match(node.innerHTML, /预览 5\/7 条/);
  assert.deepEqual(ids(node.innerHTML), [1, 2, 3, 4, 5]);
  const detail = scoreBoardDetail(scoreLeaderboardModel(list, exams, 'arts'));
  assert.match(detail.title, /文科成绩区间榜/);
  assert.ok(detail.context.includes(`${exam.name} 至 合成末场（2 场考试）`));
  assert.match(detail.context, /1 场可用考试/);
  assert.match(detail.content, /完整 \/ 可用场次/);
  assert.match(detail.content, /平均得分率/);
  assert.deepEqual(ids(detail.content), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(cells(detail.content, 1)[2], '1 / 1');
  assert.doesNotMatch(detail.content, /无有效场次/);
});

test('无完整成绩和未开齐是不同空态；有单场缺录行仍可在完整表查看，不给虚假名次', () => {
  const missing = roster().slice(42, 44);
  const summary = scoreLeaderboard(missing, [exam]);
  assert.deepEqual(ids(summary), []);
  assert.match(summary, /预览 0\/2 条/);
  assert.match(summary, /没有该类别的完整成绩/);
  assert.match(summary, /查看完整榜单/);
  const detail = scoreBoardDetail(scoreLeaderboardModel(missing, [exam]));
  assert.deepEqual(ids(detail.content), [43, 44]);
  assert.equal(cells(detail.content, 43)[0], '—');
  const unavailable = scoreLeaderboard(roster(), [exam], { kind: 'arts' });
  assert.match(unavailable, /未开齐文科成绩所需科目/);
  assert.match(unavailable, /预览 0\/0 条/);
  assert.doesNotMatch(unavailable, /data-board-student|data-score-board-open/);
  assert.match(scoreLeaderboard([], []), /当前范围没有考试/);
  assert.match(scoreLeaderboard([], [exam]), /没有该类别的完整成绩/);
});

test('首次展开及切回同一类别沿用摘要排名；考试范围不同则不复用之前的快照', () => {
  const list = roster();
  const records = list[0].exams;
  let reads = 0;
  Object.defineProperty(list[0], 'exams', { get() { reads++; return records; } });
  function bind(html, exams) {
    let click;
    const changes = [];
    const node = { innerHTML: html, dataset: {}, contains: () => true, querySelector: () => null,
      addEventListener(type, fn) { assert.equal(type, 'click'); click = fn; } };
    bindScoreLeaderboards({ querySelectorAll: () => [node] }, { students: list, exams, onChange: k => changes.push(k) });
    // No document in Node: the shared dialog can return null; no replacement page UI is inserted.
    return { node, changes, press(dataset) { click({ target: { closest: () => ({ dataset }) } }); } };
  }
  const html = scoreLeaderboard(list, [exam]);
  const initial = reads;
  assert.ok(initial > 0);
  const ui = bind(html, [exam]);
  ui.press({ scoreBoardOpen: 'total' });
  assert.equal(reads, initial);
  assert.equal(ui.node.innerHTML, html);
  assert.deepEqual(ui.changes, []);
  ui.press({ scoreKind: 'arts' });
  const afterArts = reads;
  assert.ok(afterArts > initial);
  ui.press({ scoreKind: 'total' });
  ui.press({ scoreBoardOpen: 'total' });
  assert.equal(reads, afterArts);
  assert.deepEqual(ui.changes, ['arts', 'total']);
  const other = bind(scoreLeaderboard(list, [exam]), [{ ...exam, id: 2, name: '合成新范围' }]);
  other.press({ scoreKind: 'total' });
  assert.match(other.node.innerHTML, /合成新范围/);
  assert.match(other.node.innerHTML, /0 人有完整成绩/);
  assert.deepEqual(ids(other.node.innerHTML), []);
});
