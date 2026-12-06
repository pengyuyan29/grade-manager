'use strict';
/**
 * 可逆操作记录（撤销引擎）。
 *
 * 思路：每次危险写操作前，把"如何撤销"记下来——不记业务语义，只记逆操作。
 *   - 新增了一行  -> 撤销时删掉它      (op: 'insert')
 *   - 删除了一行  -> 撤销时把它插回去  (op: 'remove')
 *   - 改了一行    -> 撤销时还原旧值    (op: 'update')
 * 撤销时按 ops 逆序执行即可完整回滚。
 *
 * 记录持久化在 db.undo，最多保留 50 条。
 */
const store = require('./store');

const MAX_ENTRIES = 50;   // 最多保留的可撤销记录
const MAX_OPS = 3000;     // 单条记录最多承载的逆操作数（防止极端情况撑爆存储）

function tx() { return { ops: [] }; }

function clone(o) { return o === undefined ? o : JSON.parse(JSON.stringify(o)); }

function push(t, op) {
  if (t.ops.length >= MAX_OPS) return;
  t.ops.push(op);
}

/** 记录"即将新增一行"：撤销 = 删除。 */
function afterInsert(t, coll, row) {
  if (!t || !row) return;
  push(t, { op: 'insert', coll, id: row.id, row: clone(row) });
}

/** 记录"即将删除一行"：撤销 = 恢复。 */
function beforeRemove(t, coll, row) {
  if (!t || !row) return;
  push(t, { op: 'remove', coll, id: row.id, row: clone(row) });
}

/** 记录"即将覆盖一行"：撤销 = 还原为当前（旧）值。 */
function beforeUpdate(t, coll, row) {
  if (!t || !row) return;
  push(t, { op: 'update', coll, id: row.id, row: clone(row) });
}

/** 提交一条可撤销记录。没有任何逆操作时返回 null。 */
function commit(t, meta) {
  if (!t || !t.ops.length) return null;
  const d = store.ensure();
  if (!Array.isArray(d.undo)) d.undo = [];
  meta = meta || {};
  const actor = meta.actor || null;
  const entry = {
    id: store.nextId('undo'),
    at: new Date().toISOString(),
    actor_id: actor ? actor.id : null,
    actor: actor ? (actor.name || actor.username || '') : '系统',
    role: actor ? actor.role : '',
    action: meta.action || '',
    desc: meta.desc || '',
    class_ids: (meta.class_ids || []).map(Number).filter((x) => x),
    count: t.ops.length,
    ops: t.ops,
    undone_at: null,
  };
  d.undo.push(entry);
  if (d.undo.length > MAX_ENTRIES) d.undo.splice(0, d.undo.length - MAX_ENTRIES);
  store.save();
  return entry;
}

function restoreRow(coll, row) {
  const d = store.ensure();
  if (!Array.isArray(d[coll])) d[coll] = [];
  const i = d[coll].findIndex((r) => String(r.id) === String(row.id));
  if (i >= 0) d[coll][i] = Object.assign({}, d[coll][i], clone(row));
  else d[coll].push(clone(row));
  // 保证自增计数器不倒退，避免后续新增发生 id 冲突
  if (!d.counters[coll] || Number(d.counters[coll]) < Number(row.id)) d.counters[coll] = Number(row.id);
}

/**
 * 执行撤销。返回本次撤销影响到的考试 id 列表（供上层重算排名）。
 * 注意：不会自行判断权限与是否已撤销，由调用方负责。
 */
function apply(entry) {
  const touched = new Set();
  const ops = entry.ops.slice().reverse();
  ops.forEach((o) => {
    if (o.op === 'insert') {
      store.remove(o.coll, o.id);
    } else if (o.op === 'remove') {
      restoreRow(o.coll, o.row);
    } else if (o.op === 'update') {
      const cur = store.get(o.coll, o.id);
      if (cur) store.update(o.coll, o.id, clone(o.row));
      else restoreRow(o.coll, o.row);
    }
    if (o.coll === 'scores' && o.row && o.row.exam_id) touched.add(Number(o.row.exam_id));
    if (o.coll === 'exams') touched.add(Number(o.id));
  });
  entry.undone_at = new Date().toISOString();
  store.saveSync();
  return Array.from(touched).filter((x) => x);
}

/** 某用户可见的可撤销记录（管理员看全部；教师只看自己管辖班级的）。 */
function listFor(user, auth) {
  const all = store.all('undo');
  const out = [];
  for (let i = all.length - 1; i >= 0; i -= 1) {
    const e = all[i];
    if (e.undone_at) continue;
    if (auth && !auth.isAdmin(user)) {
      const mine = auth.teacherClassIds(user).map(Number);
      if (!(e.class_ids || []).length || !(e.class_ids || []).every((c) => mine.indexOf(Number(c)) >= 0)) continue;
    }
    out.push({
      id: e.id, at: e.at, actor: e.actor, role: e.role,
      action: e.action, desc: e.desc, class_ids: e.class_ids,
      count: e.count || (e.ops || []).length,
    });
    if (out.length >= 30) break;
  }
  return out;
}

function getEntry(id) { return store.get('undo', id); }

module.exports = { tx, afterInsert, beforeRemove, beforeUpdate, commit, apply, listFor, getEntry };
