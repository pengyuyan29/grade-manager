'use strict';
/**
 * 轻量 JSON 文件数据库。
 * 无需外部依赖，原子写入，支持并发读与串行写。
 * 数据文件默认位于 <项目>/data/db.json，可用环境变量 DATA_DIR 覆盖。
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

const COLLECTIONS = ['users', 'classes', 'class_members', 'students', 'exams', 'scores', 'sessions', 'auditlog', 'undo', 'achievements', 'publications', 'papers', 'paper_answers'];

/* ---- 快照策略参数 ---- */
const ROLLING_KEEP = 15;                    // 保留最近 15 份滚动快照
const ROLLING_INTERVAL_MS = 5 * 60 * 1000;  // 数据变更后最快 5 分钟打一次滚动快照
const DAILY_KEEP_DAYS = 30;                 // 每日快照保留 30 天
const TICK_MS = 60 * 1000;                  // 调度器检查间隔

function emptyDb() {
  const db = { settings: {}, counters: {} };
  COLLECTIONS.forEach((c) => { db[c] = []; });
  return db;
}

// 写入合并窗口（毫秒）：小窗口可显著减少磁盘写次数。可经环境变量覆盖，便于验证兜底落盘。
const FLUSH_DELAY_MS = parseInt(process.env.FLUSH_DELAY_MS, 10) > 0 ? parseInt(process.env.FLUSH_DELAY_MS, 10) : 40;

let db = null;
let flushTimer = null;
let dirty = false;         // 自上次滚动快照以来是否有数据变更
let lastRollingAt = 0;     // 上次滚动快照时间
let lastDailyKey = '';     // 已生成每日快照的日期
let tickTimer = null;

function load() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (e) { /* ignore */ }
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      db = Object.assign(emptyDb(), JSON.parse(raw));
      COLLECTIONS.forEach((c) => { if (!Array.isArray(db[c])) db[c] = []; });
      if (!db.settings || typeof db.settings !== 'object') db.settings = {};
      if (!db.counters || typeof db.counters !== 'object') db.counters = {};
    } catch (e) {
      // 数据文件损坏时保留备份，避免静默丢数据
      const bak = DB_FILE + '.broken-' + Date.now();
      try { fs.copyFileSync(DB_FILE, bak); } catch (e2) { /* ignore */ }
      console.error('[store] db.json 解析失败，已备份到 ' + bak);
      db = null;
      throw new Error('数据文件损坏，停止启动以保护原始数据：' + bak);
    }
  } else {
    db = emptyDb();
  }
  return db;
}

function flushNow() {
  if (!db) throw new Error('数据库未成功加载，拒绝覆盖数据文件');
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 0), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

function save() {
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try { flushNow(); } catch (e) { console.error('[store] 写入失败', e.message); }
  }, FLUSH_DELAY_MS);
}

function saveSync() {
  dirty = true; // 仍需纳入下一次滚动快照
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  flushNow();
}

function ensure() { if (!db) load(); return db; }

function raw() { return ensure(); }

function all(coll) { return ensure()[coll] || []; }

function find(coll, fn) { return all(coll).filter(fn); }

function get(coll, id) { return all(coll).find((r) => String(r.id) === String(id)) || null; }

function nextId(coll) {
  const d = ensure();
  const n = (d.counters[coll] || 0) + 1;
  d.counters[coll] = n;
  return n;
}

function insert(coll, obj) {
  const d = ensure();
  const row = Object.assign({ id: nextId(coll) }, obj);
  d[coll].push(row);
  save();
  return row;
}

function insertMany(coll, arr) {
  const d = ensure();
  const rows = arr.map((o) => Object.assign({ id: nextId(coll) }, o));
  d[coll].push(...rows);
  save();
  return rows;
}

function update(coll, id, patch) {
  const d = ensure();
  const i = d[coll].findIndex((r) => String(r.id) === String(id));
  if (i < 0) return null;
  d[coll][i] = Object.assign({}, d[coll][i], patch);
  save();
  return d[coll][i];
}

function remove(coll, id) {
  const d = ensure();
  const i = d[coll].findIndex((r) => String(r.id) === String(id));
  if (i < 0) return false;
  d[coll].splice(i, 1);
  save();
  return true;
}

function removeWhere(coll, fn) {
  const d = ensure();
  const before = d[coll].length;
  d[coll] = d[coll].filter((r) => !fn(r));
  save();
  return before - d[coll].length;
}

function getSetting(key, def) {
  const d = ensure();
  return Object.prototype.hasOwnProperty.call(d.settings, key) ? d.settings[key] : def;
}

function setSetting(key, val) {
  const d = ensure();
  d.settings[key] = val;
  save();
  return val;
}

function log(action, detail) {
  const d = ensure();
  d.auditlog.push({ id: nextId('auditlog'), at: new Date().toISOString(), action, detail });
  if (d.auditlog.length > 2000) d.auditlog.splice(0, d.auditlog.length - 2000);
  save();
}

/* --------------------------- 快照与回滚 --------------------------- */
/**
 * 快照策略：
 *  - 滚动快照(auto)：数据变更后每 5 分钟最多一份，保留最近 15 份。
 *  - 每日快照(daily-YYYY-MM-DD)：每天一份，保留 30 天。
 *  - 操作前快照(pre-*)：删除班级/考试、整库恢复等危险操作前手动打点。
 */

function ensureBackupDir() {
  try { fs.mkdirSync(BACKUP_DIR, { recursive: true }); } catch (e) { /* ignore */ }
}

/** 只允许简单文件名，杜绝目录穿越。 */
function safeBackupName(name) {
  const n = String(name || '');
  if (!/^[A-Za-z0-9._-]{1,120}\.json$/.test(n)) return null;
  if (n.indexOf('..') >= 0) return null;
  return n;
}

function backupFileName(tag) {
  const d = new Date();
  const safe = String(tag || 'auto').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'auto';
  if (safe === 'daily') return 'daily-' + d.toISOString().slice(0, 10) + '.json';
  return safe + '-' + d.toISOString().replace(/[:.]/g, '-') + '.json';
}

/** 立即写一份快照，返回 { name, size, at, tag }，失败返回 null。 */
function snapshot(tag) {
  ensure();
  ensureBackupDir();
  const name = backupFileName(tag);
  const file = path.join(BACKUP_DIR, name);
  const tmp = file + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(db), 'utf8');
    fs.renameSync(tmp, file);
  } catch (e) {
    console.error('[store] 快照写入失败: ' + e.message);
    return null;
  }
  pruneBackups();
  let size = 0;
  try { size = fs.statSync(file).size; } catch (e) { /* ignore */ }
  return { name, size, at: new Date().toISOString(), tag: String(tag || 'auto') };
}

/** 列出全部快照（按时间倒序）。 */
function listBackups() {
  ensureBackupDir();
  let files = [];
  try { files = fs.readdirSync(BACKUP_DIR); } catch (e) { return []; }
  const out = [];
  files.forEach((name) => {
    if (!/\.json$/.test(name)) return;
    const full = path.join(BACKUP_DIR, name);
    let st = null;
    try { st = fs.statSync(full); } catch (e) { return; }
    if (!st.isFile()) return;
    out.push({
      name,
      size: st.size,
      at: new Date(st.mtimeMs).toISOString(),
      kind: name.indexOf('daily-') === 0 ? 'daily' : (name.indexOf('auto-') === 0 ? 'rolling' : 'manual'),
      tag: name.replace(/-\d{4}-\d{2}-\d{2}.*/, ''),
    });
  });
  out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return out;
}

function tryUnlink(name) {
  const n = safeBackupName(name);
  if (!n) return false;
  try { fs.unlinkSync(path.join(BACKUP_DIR, n)); return true; } catch (e) { return false; }
}

/** 按保留策略清理：滚动快照留最近 15 份，每日快照留 30 天。 */
function pruneBackups() {
  const list = listBackups();
  const now = Date.now();
  let rollingSeen = 0;
  list.forEach((x) => {
    if (x.kind === 'daily') {
      if (now - Date.parse(x.at) > DAILY_KEEP_DAYS * 86400000) tryUnlink(x.name);
    } else if (x.kind === 'rolling') {
      rollingSeen += 1;
      if (rollingSeen > ROLLING_KEEP) tryUnlink(x.name);
    }
  });
  return list.length;
}

/** 读取快照文本内容（含文件名安全校验）。 */
function readBackup(name) {
  const n = safeBackupName(name);
  if (!n) return null;
  const file = path.resolve(BACKUP_DIR, n);
  if (file.indexOf(path.resolve(BACKUP_DIR)) !== 0) return null;
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { return null; }
}

function deleteBackup(name) { return tryUnlink(name); }

/** 用整体数据替换当前库（恢复用）。恢复后强制所有会话失效。 */
function replaceAll(parsed) {
  const d = ensure();
  COLLECTIONS.forEach((c) => { d[c] = Array.isArray(parsed[c]) ? parsed[c] : []; });
  d.settings = (parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : {};
  d.counters = (parsed.counters && typeof parsed.counters === 'object') ? parsed.counters : {};
  d.sessions = [];
  saveSync();
  return {
    users: d.users.length, classes: d.classes.length, students: d.students.length,
    exams: d.exams.length, scores: d.scores.length,
  };
}

/** 从某份快照恢复。恢复前会先自动把当前状态另存为 pre-restore 快照。 */
function restoreFromSnapshot(name) {
  const text = readBackup(name);
  if (text === null) throw new Error('快照不存在或名称不合法');
  let parsed = null;
  try { parsed = JSON.parse(text); } catch (e) { throw new Error('快照内容已损坏，无法解析'); }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users)) throw new Error('快照内容格式不正确');
  const guard = snapshot('pre-restore');
  if (!guard) throw new Error('备份失败，已取消恢复');
  const counts = replaceAll(parsed);
  return { ok: true, source: name, guard: guard ? guard.name : null, counts };
}

/* --------------------------- 自动快照调度 --------------------------- */

function tick() {
  const d = ensure();
  const today = new Date().toISOString().slice(0, 10);
  if (today !== lastDailyKey) {
    lastDailyKey = today;
    if (d.users && d.users.length && !fs.existsSync(path.join(BACKUP_DIR, 'daily-' + today + '.json'))) snapshot('daily');
  }
  if (dirty && Date.now() - lastRollingAt >= ROLLING_INTERVAL_MS) {
    if (snapshot('auto')) { lastRollingAt = Date.now(); dirty = false; }
  }
}

/** 启动后台调度器（幂等）。 */
function startAutoBackup() {
  if (tickTimer) return;
  const first = setTimeout(() => { try { tick(); } catch (e) { console.error('[store] 快照调度异常', e.message); } }, 3000);
  if (first.unref) first.unref();
  tickTimer = setInterval(() => {
    try { tick(); } catch (e) { console.error('[store] 快照调度异常', e.message); }
  }, TICK_MS);
  if (tickTimer.unref) tickTimer.unref();
}

module.exports = {
  COLLECTIONS, DATA_DIR, DB_FILE, BACKUP_DIR,
  load, save, saveSync, raw, ensure,
  all, find, get, nextId, insert, insertMany, update, remove, removeWhere,
  getSetting, setSetting, log,
  snapshot, listBackups, readBackup, deleteBackup, pruneBackups,
  replaceAll, restoreFromSnapshot, startAutoBackup,
};
