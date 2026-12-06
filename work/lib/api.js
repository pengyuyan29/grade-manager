'use strict';
/** REST API 路由与业务处理。 */
const store = require('./store');
const auth = require('./auth');
const rank = require('./rank');
const scoreGroups = require('../public/score-groups-core');
const csv = require('./csv');
const undo = require('./undo');
const ach = require('./achievement');
const publications = require('./publications');
const papers = require('./papers');
const paperAccess = require('./paper-access');
const { getClientIp } = require('./http-utils');
const captcha = require('./captcha');
const appRelease = require('./app-release');
const githubRelease = require('./github-release');

/* ----------------------------- 工具 ----------------------------- */

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function bad(msg) { return new HttpError(400, msg); }
function noAuth(msg) { return new HttpError(401, msg || '请先登录'); }
function forbidden(msg) { return new HttpError(403, msg || '没有权限执行该操作'); }
function notFound(msg) { return new HttpError(404, msg || '资源不存在'); }

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function str(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function scoreValue(value, subject, key) {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return null;
  const n = (typeof value === 'number' || typeof value === 'string') ? Number(value) : NaN;
  const full = Number(subject.full);
  if (!Number.isFinite(n) || n < 0 || (Number.isFinite(full) && n > full)) {
    throw bad((subject.name || key) + '成绩必须是 0 到 ' + full + ' 之间的数字');
  }
  return n;
}
function toInt(v) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; }

/* --------------------------- 可见范围 --------------------------- */

function visibleClassIds(user) {
  if (auth.isAdmin(user)) return store.all('classes').map((c) => c.id);
  if (auth.isTeacher(user)) return auth.teacherClassIds(user);
  if (auth.isStudent(user)) {
    const st = user.student_id ? store.get('students', user.student_id) : null;
    return st ? [Number(st.class_id)] : [];
  }
  return [];
}

function assertClassAccess(user, classId) {
  if (auth.isAdmin(user)) return;
  if (auth.isTeacher(user)) {
    if (auth.teacherClassIds(user).indexOf(Number(classId)) < 0) throw forbidden('你无权管理该班级');
    return;
  }
  throw forbidden('只有教师可以执行该操作');
}

function assertStudentAccess(user, studentId) {
  if (auth.isTeacher(user)) {
    const st = store.get('students', studentId);
    if (!st) throw notFound('学生不存在');
    if (auth.isAdmin(user)) return st;
    if (auth.teacherClassIds(user).indexOf(Number(st.class_id)) < 0) throw forbidden('你无权访问该学生');
    return st;
  }
  if (auth.isStudent(user)) {
    if (Number(user.student_id) !== Number(studentId)) throw forbidden('只能查看自己的成绩');
    return store.get('students', studentId);
  }
  throw forbidden();
}

/* --------------------------- 数据组装 --------------------------- */

function scoreGroupsForExam(exam) {
  const rows = store.all('scores').filter(row => Number(row.exam_id) === Number(exam.id));
  const ranked = scoreGroups.rank(exam, rows, store.all('students'));
  // 历史导入可能带有全校名次，不能用系统内的少量班级重排后冒充原始级名次。
  const definitions = scoreGroups.definitions(exam);
  rows.forEach(row => {
    const groups = ranked.get(Number(row.student_id));
    if (!row.imported || !groups) return;
    definitions.forEach(group => {
      const value = groups[group.key];
      if (!value.complete) return;
      let recorded = group.key === 'total' ? row.total : null;
      if (group.key !== 'total') {
        const combo = Object.keys(exam.combos || {}).find(key => {
          const keys = (exam.combos[key] || {}).subjects || [];
          return keys.length === group.subjects.length && new Set(keys).size === keys.length && group.subjects.every(k => keys.includes(k));
        });
        recorded = combo && (row.combos || {})[combo];
      }
      if (!recorded || recorded.s !== value.s) return;
      ['cr', 'gr'].forEach(field => {
        if (Number.isInteger(recorded[field]) && recorded[field] > 0) {
          value[field] = recorded[field];
          value[field + '_source'] = 'recorded';
        }
      });
    });
  });
  return ranked;
}

function examPublic(e) {
  return {
    id: e.id, name: e.name, short: e.short, term: e.term || '', date: e.date || '',
    subjects: e.subjects || {}, total_full: e.total_full,
    has_subject_ranks: !!e.has_subject_ranks, combos: e.combos || {},
    class_ids: (e.class_ids || []).map(Number),
    order_index: e.order_index || 0,
  };
}

function examSort(list) {
  return list.slice().sort((a, b) => {
    const k = (a.order_index || 0) - (b.order_index || 0);
    if (k !== 0) return k;
    return String(a.date || '').localeCompare(String(b.date || '')) || a.id - b.id;
  });
}

/** 计算班级层面统计（供学生端展示班均、排名等不泄露他人明细的信息）。 */
function computeClassStats(exams, students, scoreRows, groupMaps) {
  const byExam = {};
  exams.forEach((e) => {
    const subKeys = Object.keys(e.subjects || {});
    const rows = scoreRows.filter((r) => Number(r.exam_id) === Number(e.id));
    const subs = {};
    subKeys.forEach((k) => {
      const vals = rows.map((r) => numOrNull((r.subs || {})[k] ? (r.subs || {})[k].s : null)).filter((v) => v !== null);
      const mx = vals.length ? Math.max(...vals) : null;
      const full = (e.subjects[k] || {}).full || 100;
      const maxNames = mx === null ? [] : rows.filter((r) => (r.subs || {})[k] && (r.subs || {})[k].s === mx)
        .map((r) => (students.find((s) => s.id === r.student_id) || {}).name).filter(Boolean);
      subs[k] = {
        n: vals.length,
        avg: vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100 : null,
        max: mx,
        min: vals.length ? Math.min(...vals) : null,
        maxNames,
        pass: vals.filter((v) => v >= full * 0.6).length,
        exc: vals.filter((v) => v >= full * 0.8).length,
      };
    });
    const totals = rows.map((r) => numOrNull((r.total || {}).s)).filter((v) => v !== null).sort((a, b) => b - a);
    byExam[String(e.id)] = {
      takers: rows.length,
      subs,
      total: {
        n: totals.length,
        avg: totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 100) / 100 : null,
        max: totals.length ? totals[0] : null,
        min: totals.length ? totals[totals.length - 1] : null,
      },
      totalBoard: totals,
      score_groups: scoreGroups.stats(rows.map(row => groupMaps.get(Number(e.id)).get(Number(row.student_id)))),
      students: students.map((s) => ({ id: s.id, name: s.name })),
    };
  });
  return byExam;
}

/** 构建前端分析所需的数据集。 */
function buildDataset(user, opts) {
  opts = opts || {};
  if (auth.isStudent(user) && !store.get('students', user.student_id)) throw forbidden('学生档案不存在');
  const classIds = visibleClassIds(user).map(Number);
  let wantClasses = classIds;
  if (opts.class_id) {
    const cid = Number(opts.class_id);
    if (classIds.indexOf(cid) >= 0) wantClasses = [cid];
    else throw forbidden('你无权查看该班级');
  }

  let exams = examSort(store.all('exams').filter((e) => (e.class_ids || []).map(Number).some((c) => wantClasses.indexOf(c) >= 0)));
  if (opts.exam_ids && opts.exam_ids.length) {
    const set = new Set(opts.exam_ids.map(Number));
    exams = exams.filter((e) => set.has(Number(e.id)));
  }
  const examIds = exams.map((e) => e.id);

  const allStudents = store.all('students').filter((s) => wantClasses.indexOf(Number(s.class_id)) >= 0);
  let students = allStudents;
  if (auth.isStudent(user)) students = allStudents.filter((s) => Number(s.id) === Number(user.student_id));

  const studentIds = new Set(allStudents.map((s) => s.id));
  const allScores = store.all('scores').filter((r) => examIds.indexOf(Number(r.exam_id)) >= 0 && studentIds.has(r.student_id));
  const groupMaps = new Map(exams.map(e => [Number(e.id), scoreGroupsForExam(e)]));
  const myScores = auth.isStudent(user) ? allScores.filter((r) => Number(r.student_id) === Number(user.student_id)) : allScores;

  const byStudent = new Map();
  students.forEach((s) => byStudent.set(s.id, {}));
  myScores.forEach((r) => {
    const box = byStudent.get(r.student_id);
    if (!box) return;
    box[String(r.exam_id)] = {
      subs: r.subs || {},
      total: r.total || { s: null, cr: null, gr: null },
      combos: r.combos || {},
      score_groups: groupMaps.get(Number(r.exam_id)).get(Number(r.student_id)),
      extra: auth.isStudent(user) ? {} : (r.extra || {}),
    };
  });

  const myStudent = auth.isStudent(user) && user.student_id ? store.get('students', user.student_id) : null;
  const publicationThemes = {};
  wantClasses.forEach(cid => publications.latestFor(cid).forEach((row,id) => {
    if(!publicationThemes[id])publicationThemes[id]={id:row.id,theme:row.theme,ends_at:row.ends_at};
  }));
  const classStats = computeClassStats(exams, allStudents, allScores, groupMaps);
  if (auth.isStudent(user)) {
    Object.values(classStats).forEach(box => {
      delete box.students;
      Object.values(box.subs || {}).forEach(sub => { sub.maxNames = []; });
    });
  }

  return {
    me: {
      ...auth.publicUser(user),
      student: myStudent ? { id: myStudent.id, name: myStudent.name, sno: myStudent.sno, class_id: myStudent.class_id } : null,
    },
    classes: store.all('classes').filter((c) => wantClasses.indexOf(Number(c.id)) >= 0)
      .map((c) => ({ id: c.id, name: c.name, school: c.school || '', grade: c.grade || '', term: c.term || '' })),
    exams: exams.map(e => auth.isStudent(user) ? {...examPublic(e),class_ids:wantClasses} : examPublic(e)),
    publication_by_exam: publicationThemes,
    classStats,
    students: students.map((s) => ({
      id: s.id, name: s.name, sno: s.sno || '', class_id: s.class_id,
      exams: byStudent.get(s.id) || {},
    })),
  };
}

/* ---------------------------- 路由表 ---------------------------- */
/* 每条: [method, path(regex), 角色(null=公开/'any'), handler(ctx)->data] */

function matchPath(pattern, pathname) {
  const m = pattern.exec(pathname);
  if (!m) return null;
  const params = {};
  for (let i = 1; i < m.length; i += 1) params[i - 1] = decodeURIComponent(m[i]);
  return params;
}

const routes = [];

function add(method, pattern, role, handler) {
  const re = new RegExp('^' + pattern.replace(/\//g, '\\/').replace(/\(([^)]*)\)/g, '([^/]+)') + '$');
  routes.push({ method, pattern, re, role, handler });
}

/* ---- 认证 ---- */

/* 登录防爆破（内存计数，重启即清）：
   - 同一 IP+账号：15 分钟窗口内失败达 5 次 → 锁定 15 分钟
   - 同一 IP：每分钟最多 15 次登录请求
   - 用户不存在时也执行等价 scrypt 计算，防止时序差异枚举账号 */
const loginFail = new Map();   // key(ip|username) -> { count, windowStart, lockUntil }
const loginIpHits = new Map(); // ip -> { count, windowStart }
const FAIL_WINDOW = 15 * 60000, FAIL_MAX = 5, LOCK_MS = 15 * 60000;
const IP_WINDOW = 60000, IP_MAX = 15;
const DUMMY_SALT = '00000000000000000000000000000000';

function loginGuard(req, username) {
  const ip = getClientIp(req);
  const now = Date.now();
  let ipHit = loginIpHits.get(ip);
  if (!ipHit || now - ipHit.windowStart > IP_WINDOW) ipHit = { count: 0, windowStart: now };
  ipHit.count += 1;
  loginIpHits.set(ip, ipHit);
  if (ipHit.count > IP_MAX) throw new HttpError(429, '请求过于频繁，请稍后再试');
  const key = ip + '|' + username;
  const rec = loginFail.get(key);
  if (rec && rec.lockUntil && rec.lockUntil > now) throw new HttpError(429, '失败次数过多，请 15 分钟后再试');
  return key;
}

function loginFailOnce(key) {
  const now = Date.now();
  const rec = loginFail.get(key) || { count: 0, windowStart: now, lockUntil: 0 };
  if (now - rec.windowStart > FAIL_WINDOW) { rec.count = 0; rec.windowStart = now; }
  rec.count += 1;
  if (rec.count >= FAIL_MAX) rec.lockUntil = now + LOCK_MS;
  loginFail.set(key, rec);
}

add('POST', '/api/auth/login', null, async (ctx) => {
  const username = str(ctx.body.username).toLowerCase();
  const password = String(ctx.body.password || '');
  if (!username || !password) throw bad('请输入账号与密码');
  // 人机验证开启时先核验票据，再计入防爆破计数（避免被他人拼 IP 连坐）
  if (captcha.enabled()) {
    await captcha.verify(ctx.body.captchaToken, getClientIp(ctx.req));
  }
  const key = loginGuard(ctx.req, username);
  const user = store.all('users').find((u) => String(u.username).toLowerCase() === username);
  if (!user) {
    await auth.hashPasswordAsync(password, DUMMY_SALT);
    loginFailOnce(key);
    throw new HttpError(401, '账号或密码不正确');
  }
  if (!await auth.verifyPasswordAsync(password, user.salt, user.hash)) {
    loginFailOnce(key);
    throw new HttpError(401, '账号或密码不正确');
  }
  if (store.get('users', user.id) !== user) throw new HttpError(401, '账号状态已变更，请重新登录');
  if (user.status === 'disabled') throw forbidden('该账号已被停用，请联系管理员');
  loginFail.delete(key);
  const token = auth.createSession(user.id);
  store.log('login', '用户 ' + user.username);
  return { token, user: auth.publicUser(user) };
});

add('POST', '/api/auth/logout', null, (ctx) => {
  auth.destroySession(ctx.token);
  return { ok: true };
});

add('GET', '/api/auth/me', null, (ctx) => ({ user: auth.publicUser(ctx.user) }));

/* 登录页获取人机验证配置；未配置 Turnstile 时 enabled 为 false，前端不渲染小组件。 */
add('GET', '/api/captcha-config', null, () => ({ enabled: captcha.enabled(), siteKey: captcha.siteKey() }));

/* 移动端（Android）最新版本信息与下载元数据（公开，无需登录）。 */
add('GET', '/api/app/version', null, () => appRelease.getLatestReleaseAsync());
add('GET', '/api/app/latest', null, () => appRelease.getLatestReleaseAsync());

/* 站点公开配置（备案号与开源仓库由环境变量注入，便于个人自部署去隐私）。 */
add('GET', '/api/site-config', null, () => ({
  version: githubRelease.getCurrentWebVersion(),
  githubRepo: githubRelease.getGithubRepo(),
  icp: String(process.env.SITE_ICP || '').trim(),
  police: String(process.env.SITE_POLICE || '').trim(),
  policeCode: String(process.env.SITE_POLICE_CODE || '').trim(),
}));

/* 管理员：检测 GitHub 开源仓库版本更新、拉取 APK 至本机、或在 Git 部署环境下安全升级。 */
add('GET', '/api/system/update', 'admin', (ctx) => githubRelease.checkSystemUpdate({ force: ctx.query.force === '1' }));
add('POST', '/api/system/sync-apk', 'admin', async (ctx) => {
  const res = await githubRelease.syncApkFromGitHub({ force: !!ctx.body.force, throwOnError: true });
  store.log('system.sync-apk', res.manifest ? res.manifest.fileName : 'skip');
  return res;
});
add('POST', '/api/system/update/apply', 'admin', async () => {
  const res = await githubRelease.applySystemUpdate(store);
  store.log('system.update', res.currentVersion);
  return res;
});

/* 开放注册已按安全策略关闭：仅允许管理员/教师后台创建内部账号（见 /api/users、/api/students:import 等）。 */

add('POST', '/api/auth/change-password', 'any', (ctx) => {
  const oldP = String(ctx.body.oldPassword || '');
  const newP = String(ctx.body.newPassword || '');
  if (newP.length < 6) throw bad('新密码至少 6 位');
  if (newP === oldP) throw bad('新密码不能与初始密码相同');
  if (!auth.verifyPassword(oldP, ctx.user.salt, ctx.user.hash)) throw bad('原密码不正确');
  const { salt, hash } = auth.hashPassword(newP);
  store.update('users', ctx.user.id, { salt, hash, must_change_password: false });
  store.removeWhere('sessions', (s) => Number(s.user_id) === Number(ctx.user.id) && s.token !== ctx.token);
  return { ok: true };
});

/* ---- 概览 ---- */

add('GET', '/api/bootstrap', 'any', (ctx) => {
  if (auth.isStudent(ctx.user)) {
    const ds = buildDataset(ctx.user);
    const recap = publications.studentRecapDataset(ctx.user);
    return {me:auth.publicUser(ctx.user),classes:ds.classes,exams:ds.exams,stats:{classes:ds.classes.length,students:1,exams:ds.exams.length},
      access_key:recap.access_key,access_expires_at:recap.access_expires_at,access:recap.access};
  }
  const classIds = visibleClassIds(ctx.user).map(Number);
  const classes = store.all('classes').filter((c) => classIds.indexOf(Number(c.id)) >= 0)
    .map((c) => ({ id: c.id, name: c.name, school: c.school || '', grade: c.grade || '', term: c.term || '' }));
  const exams = examSort(store.all('exams').filter((e) => (e.class_ids || []).map(Number).some((c) => classIds.indexOf(c) >= 0))).map(examPublic);
  const students = store.all('students').filter((s) => classIds.indexOf(Number(s.class_id)) >= 0);
  return {
    me: auth.publicUser(ctx.user),
    classes, exams,
    stats: { classes: classes.length, students: students.length, exams: exams.length },
  };
});

add('GET', '/api/dataset', 'any', (ctx) => {
  const examIds = ctx.query.exam_ids ? String(ctx.query.exam_ids).split(',').map((x) => Number(x)).filter((x) => x) : null;
  return buildDataset(ctx.user, { class_id: ctx.query.class_id, exam_ids: examIds });
});

// 回顾独立受发布期限约束；成绩数据集始终按本人和所属班级返回完整历史。
add('GET', '/api/recap/dataset', 'any', (ctx) => {
  if (!auth.isStudent(ctx.user)) throw forbidden('该接口仅供学生查看自己的回顾');
  return {dataset:publications.studentRecapDataset(ctx.user,{class_id:ctx.query.class_id}),
    archive:publications.studentAchievements(ctx.user).archive};
});

/* ---- 班级 ---- */

add('GET', '/api/classes', 'any', (ctx) => {
  if(auth.isStudent(ctx.user)) {
    const ds=buildDataset(ctx.user);
    return {classes:ds.classes.map(c=>({...c,teacher_ids:[],students:store.all('students').filter(s=>Number(s.class_id)===Number(c.id)).length,exams:ds.exams.length}))};
  }
  const ids = visibleClassIds(ctx.user).map(Number);
  return {
    classes: store.all('classes').filter((c) => ids.indexOf(Number(c.id)) >= 0).map((c) => ({
      id: c.id, name: c.name, school: c.school || '', grade: c.grade || '', term: c.term || '',
      teacher_ids: c.teacher_ids || [],
      students: store.all('students').filter((s) => Number(s.class_id) === Number(c.id)).length,
      exams: store.all('exams').filter((e) => (e.class_ids || []).map(Number).indexOf(Number(c.id)) >= 0).length,
    })),
  };
});

add('POST', '/api/classes', 'teacher', (ctx) => {
  const name = str(ctx.body.name);
  if (!name) throw bad('请填写班级名称');
  const c = store.insert('classes', {
    name, school: str(ctx.body.school), grade: str(ctx.body.grade), term: str(ctx.body.term),
    teacher_ids: ctx.user.role === 'admin' ? [] : [ctx.user.id],
    created_at: new Date().toISOString(),
  });
  store.log('class.create', name);
  return { class: c };
});

add('POST', '/api/classes/(\\d+)/update', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  assertClassAccess(ctx.user, id);
  const patch = {};
  ['name', 'school', 'grade', 'term'].forEach((k) => { if (ctx.body[k] !== undefined) patch[k] = str(ctx.body[k]); });
  if (ctx.body.teacher_ids !== undefined && auth.isAdmin(ctx.user)) {
    const ids = (ctx.body.teacher_ids || []).map(Number).filter((x) => x);
    if (ids.some((uid) => {
      const u = store.get('users', uid);
      return !u || !auth.isTeacher(u);
    })) throw bad('教师账号不存在');
    patch.teacher_ids = ids;
  }
  const c = store.update('classes', id, patch);
  if (!c) throw notFound('班级不存在');
  store.log('class.update', String(id));
  return { class: c };
});

/** 无归属班级（供教师认领）。 */
add('GET', '/api/open-classes', 'teacher', () => ({
  classes: store.all('classes').filter((c) => !(c.teacher_ids || []).length)
    .map((c) => ({ id: c.id, name: c.name, school: c.school || '', grade: c.grade || '', students: store.all('students').filter((s) => Number(s.class_id) === Number(c.id)).length })),
}));

add('POST', '/api/classes/(\\d+)/claim', 'teacher', (ctx) => {
  if (auth.isAdmin(ctx.user)) throw bad('管理员无需认领，可直接管理全部班级');
  const id = toInt(ctx.params[0]);
  const c = store.get('classes', id);
  if (!c) throw notFound('班级不存在');
  const tids = c.teacher_ids || [];
  if (tids.length && tids.indexOf(ctx.user.id) < 0) throw forbidden('该班级已有归属教师');
  if (tids.indexOf(ctx.user.id) < 0) tids.push(ctx.user.id);
  store.update('classes', id, { teacher_ids: tids });
  store.log('class.claim', ctx.user.username + ' -> ' + c.name);
  return { class: store.get('classes', id) };
});

add('POST', '/api/classes/(\\d+)/delete', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  assertClassAccess(ctx.user, id);
  const cls = store.get('classes', id);
  if (!cls) throw notFound('班级不存在');

  // 危险操作：动手前先落一份快照，并记录逆操作以便一键撤销
  if (!store.snapshot('pre-class-delete')) throw new HttpError(503, '备份失败，已取消删除');
  const tx = undo.tx();
  const students = store.find('students', (s) => Number(s.class_id) === id);
  const studentIds = students.map((s) => s.id);
  const relatedExams = store.find('exams', (e) => (e.class_ids || []).map(Number).includes(id));
  const exams = relatedExams.filter((e) => (e.class_ids || []).map(Number).every((c) => c === id));
  const sharedExams = relatedExams.filter((e) => !exams.includes(e));
  const examIds = exams.map((e) => e.id);
  const scores = store.find('scores', (r) => examIds.indexOf(Number(r.exam_id)) >= 0 || studentIds.indexOf(Number(r.student_id)) >= 0);
  const accounts = store.find('users', (u) => u.role === 'student' && studentIds.indexOf(Number(u.student_id)) >= 0);
  const accountIds = accounts.map((u) => u.id);
  const members = store.find('class_members', (m) => Number(m.class_id) === id);

  students.forEach((s) => undo.beforeRemove(tx, 'students', s));
  exams.forEach((e) => undo.beforeRemove(tx, 'exams', e));
  sharedExams.forEach((e) => undo.beforeUpdate(tx, 'exams', e));
  scores.forEach((r) => undo.beforeRemove(tx, 'scores', r));
  accounts.forEach((u) => undo.beforeRemove(tx, 'users', u));
  members.forEach((m) => undo.beforeRemove(tx, 'class_members', m));
  undo.beforeRemove(tx, 'classes', cls);

  store.removeWhere('scores', (r) => examIds.indexOf(Number(r.exam_id)) >= 0 || studentIds.indexOf(Number(r.student_id)) >= 0);
  store.removeWhere('class_members', (m) => Number(m.class_id) === id);
  store.removeWhere('exams', (e) => examIds.indexOf(Number(e.id)) >= 0);
  sharedExams.forEach((e) => {
    store.update('exams', e.id, { class_ids: e.class_ids.filter((c) => Number(c) !== id) });
    rank.recomputeExam(e.id);
  });
  // 同步注销这些学生已注册的账号，避免残留孤儿账号
  store.removeWhere('users', (u) => u.role === 'student' && studentIds.indexOf(Number(u.student_id)) >= 0);
  store.removeWhere('sessions', (s) => accountIds.indexOf(Number(s.user_id)) >= 0);
  store.removeWhere('students', (s) => Number(s.class_id) === id);
  store.remove('classes', id);

  const entry = undo.commit(tx, {
    actor: ctx.user, action: 'class.delete', class_ids: Array.from(new Set([id, ...sharedExams.flatMap((e) => e.class_ids.map(Number))])),
    desc: `删除班级「${cls.name}」（${students.length} 名学生 / ${exams.length} 场考试）`,
  });
  store.log('class.delete', String(id));
  return { ok: true, undo_id: entry ? entry.id : null };
});

/* ---- 学生 ---- */

add('GET', '/api/students', 'any', (ctx) => {
  const ids = visibleClassIds(ctx.user).map(Number);
  let list = store.all('students').filter((s) => ids.indexOf(Number(s.class_id)) >= 0);
  if (auth.isStudent(ctx.user)) list = list.filter((s) => Number(s.id) === Number(ctx.user.student_id));
  if (ctx.query.class_id) list = list.filter((s) => Number(s.class_id) === Number(ctx.query.class_id));
  const users = store.all('users');
  return {
    students: list.map((s) => {
      const acc = users.find((u) => Number(u.student_id) === Number(s.id) && u.role === 'student');
      return { id: s.id, name: s.name, sno: s.sno || '', sex: s.sex || '', class_id: s.class_id, account: acc ? acc.username : null };
    }),
  };
});

add('POST', '/api/students', 'teacher', (ctx) => {
  const classId = toInt(ctx.body.class_id);
  if (!classId) throw bad('请选择班级');
  assertClassAccess(ctx.user, classId);
  const name = str(ctx.body.name);
  if (!name) throw bad('请填写姓名');
  const s = store.insert('students', {
    class_id: classId, name, sno: str(ctx.body.sno), sex: str(ctx.body.sex),
    created_at: new Date().toISOString(),
  });
  return { student: s };
});

add('POST', '/api/students/import', 'teacher', (ctx) => {
  const classId = toInt(ctx.body.class_id);
  if (!classId) throw bad('请选择班级');
  assertClassAccess(ctx.user, classId);
  const text = String(ctx.body.text || '');
  if (!text.trim()) throw bad('没有可导入的内容');
  const rows = csv.parseAuto(text);
  if (!rows.length) throw bad('没有可导入的内容');
  // 识别表头
  let header = rows[0].map((x) => str(x));
  let start = 1;
  const findCol = (names) => header.findIndex((h) => names.some((n) => h === n || h.indexOf(n) >= 0));
  let iName = findCol(['姓名', '名字', '学生']);
  let iSno = findCol(['学号', '考号', '编号']);
  let iSex = findCol(['性别']);
  if (iName < 0) { // 无表头，按 姓名,学号,性别
    iName = 0; iSno = 1; iSex = 2; start = 0;
    header = [];
  }
  const existing = store.all('students');
  let added = 0, skipped = 0;
  const toInsert = [];
  for (let r = start; r < rows.length; r += 1) {
    const row = rows[r];
    const name = str(row[iName]);
    if (!name) continue;
    const sno = iSno >= 0 ? str(row[iSno]) : '';
    if (existing.some((s) => Number(s.class_id) === classId && s.name === name && (!sno || s.sno === sno))) { skipped += 1; continue; }
    if (toInsert.some((s) => s.name === name && s.sno === sno)) { skipped += 1; continue; }
    toInsert.push({ class_id: classId, name, sno, sex: iSex >= 0 ? str(row[iSex]) : '', created_at: new Date().toISOString() });
  }
  let entry = null;
  if (toInsert.length) {
    const tx = undo.tx();
    const created = store.insertMany('students', toInsert);
    created.forEach((s) => undo.afterInsert(tx, 'students', s));
    entry = undo.commit(tx, {
      actor: ctx.user, action: 'student.import', class_ids: [classId],
      desc: `批量导入名单（新增 ${created.length} 人）`,
    });
  }
  added = toInsert.length;
  store.log('student.import', '班级' + classId + ' 新增' + added + ' 跳过' + skipped);
  return { added, skipped, undo_id: entry ? entry.id : null };
});

/**
 * 批量为学生开通登录账号：账号 = 学号，初始密码默认 123456。
 * 幂等：已开通账号 / 缺学号 / 学号重复或被占用 的学生会被跳过并给出原因，可放心重复执行。
 * 散列走异步线程池并限制并发，避免阻塞事件循环。
 */
let accountsBusy = false;
add('POST', '/api/students/accounts', 'teacher', async (ctx) => {
  if (accountsBusy) throw new HttpError(409, '上一次批量开通仍在进行中，请稍候再试');
  const password = str(ctx.body.password) || '123456';
  if (password.length < 6) throw bad('初始密码至少 6 位');
  const classId = toInt(ctx.body.class_id);
  if (classId) assertClassAccess(ctx.user, classId);
  const scope = (classId ? [classId] : visibleClassIds(ctx.user)).map(Number);
  if (!scope.length) throw bad('没有可操作的班级');

  const onlyIds = Array.isArray(ctx.body.student_ids) ? ctx.body.student_ids.map(Number).filter((x) => x) : [];
  const list = store.all('students')
    .filter((s) => scope.indexOf(Number(s.class_id)) >= 0)
    .filter((s) => !onlyIds.length || onlyIds.indexOf(Number(s.id)) >= 0)
    .slice()
    .sort((a, b) => (Number(a.class_id) - Number(b.class_id)) || String(a.sno || '').localeCompare(String(b.sno || ''), 'zh'));
  if (!list.length) throw bad('所选范围内没有学生');

  const users = store.all('users');
  const taken = new Map();               // 小写账号 -> 占用者
  users.forEach((u) => taken.set(String(u.username).toLowerCase(), u));
  const bound = new Set(users.filter((u) => u.role === 'student' && u.student_id).map((u) => Number(u.student_id)));

  const skipped = [], conflicts = [], planned = new Map(), toInsert = [];
  list.forEach((s) => {
    const sno = str(s.sno);
    if (!sno) { skipped.push({ name: s.name, sno: '', reason: '缺少学号' }); return; }
    if (sno.length < 3 || sno.length > 20 || !/^[a-zA-Z0-9_]+$/.test(sno)) {
      conflicts.push({ name: s.name, sno, reason: '学号不能直接作为账号（需 3-20 位字母、数字或下划线）' });
      return;
    }
    if (bound.has(Number(s.id))) { skipped.push({ name: s.name, sno, reason: '已开通账号' }); return; }
    const key = sno.toLowerCase();
    if (planned.has(key)) { conflicts.push({ name: s.name, sno, reason: '与「' + planned.get(key).name + '」学号重复' }); return; }
    const owner = taken.get(key);
    if (owner) { conflicts.push({ name: s.name, sno, reason: '该学号已被账号「' + owner.username + '」占用' }); return; }
    planned.set(key, s);
    toInsert.push(s);
  });

  const created = [];
  let entry = null;
  if (toInsert.length) {
    accountsBusy = true;
    let rows;
    try {
      // 分批并发散列（线程池大小有限，控制在 8 个在途）
      rows = new Array(toInsert.length);
      let cursor = 0;
      const worker = async () => {
        for (;;) {
          const i = cursor; cursor += 1;
          if (i >= toInsert.length) return;
          const s = toInsert[i];
          const { salt, hash } = await auth.hashPasswordAsync(password);
          rows[i] = {
            username: str(s.sno), name: s.name, role: 'student', salt, hash, status: 'active',
            class_id: s.class_id, student_id: s.id, must_change_password: true,
            created_at: new Date().toISOString(),
          };
        }
      };
      await Promise.all(Array.from({ length: Math.min(8, toInsert.length) }, worker));
    } finally {
      accountsBusy = false;
    }
    const tx = undo.tx();
    const made = store.insertMany('users', rows);
    made.forEach((u) => {
      undo.afterInsert(tx, 'users', u);
      created.push({ id: u.id, name: u.name, username: u.username, class_id: u.class_id });
    });
    entry = undo.commit(tx, {
      actor: ctx.user, action: 'student.accounts', class_ids: scope,
      desc: `批量开通学生账号（${created.length} 个，账号=学号）`,
    });
    store.log('student.accounts', '开通 ' + created.length + ' 个学生账号');
  }
  return { created, skipped, conflicts, password, total: list.length, undo_id: entry ? entry.id : null };
});

add('POST', '/api/students/(\\d+)/update', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  assertStudentAccess(ctx.user, id);
  const patch = {};
  ['name', 'sno', 'sex'].forEach((k) => { if (ctx.body[k] !== undefined) patch[k] = str(ctx.body[k]); });
  if (ctx.body.class_id !== undefined) {
    const cid = toInt(ctx.body.class_id);
    assertClassAccess(ctx.user, cid);
    patch.class_id = cid;
  }
  const s = store.update('students', id, patch);
  if (!s) throw notFound('学生不存在');
  return { student: s };
});

add('POST', '/api/students/(\\d+)/delete', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  const st = assertStudentAccess(ctx.user, id);
  if (!st) throw notFound('学生不存在');
  const tx = undo.tx();
  const scores = store.find('scores', (r) => Number(r.student_id) === id);
  const accounts = store.find('users', (u) => Number(u.student_id) === id && u.role === 'student');
  const accountIds = accounts.map((u) => u.id);

  scores.forEach((r) => undo.beforeRemove(tx, 'scores', r));
  accounts.forEach((u) => undo.beforeRemove(tx, 'users', u));
  undo.beforeRemove(tx, 'students', st);

  store.removeWhere('scores', (r) => Number(r.student_id) === id);
  store.removeWhere('users', (u) => Number(u.student_id) === id && u.role === 'student');
  store.removeWhere('sessions', (s) => accountIds.indexOf(Number(s.user_id)) >= 0);
  store.remove('students', id);

  const entry = undo.commit(tx, {
    actor: ctx.user, action: 'student.delete', class_ids: [st.class_id],
    desc: `删除学生「${st.name}」（含 ${scores.length} 条成绩${accounts.length ? '、账号已注销' : ''}）`,
  });
  return { ok: true, undo_id: entry ? entry.id : null };
});

/* ---- 考试 ---- */

add('GET', '/api/exams', 'any', (ctx) => {
  if (auth.isStudent(ctx.user)) {
    const ds = buildDataset(ctx.user,{class_id:ctx.query.class_id});
    return {exams:ds.exams.map(e=>({...e,score_count:ds.students[0].exams[String(e.id)] ? 1 : 0}))};
  }
  const ids = visibleClassIds(ctx.user).map(Number);
  let list = store.all('exams').filter((e) => (e.class_ids || []).map(Number).some((c) => ids.indexOf(c) >= 0));
  if (ctx.query.class_id) list = list.filter((e) => (e.class_ids || []).map(Number).indexOf(Number(ctx.query.class_id)) >= 0);
  return {
    exams: examSort(list).map((e) => Object.assign(examPublic(e), {
      score_count: store.all('scores').filter((r) => Number(r.exam_id) === Number(e.id)).length,
    })),
  };
});

const SUBJECT_PRESETS = {
  chinese9: { 语文: 150, 数学: 150, 英语: 150, 物理: 100, 化学: 100, 生物: 100, 政治: 100, 历史: 100, 地理: 100 },
  six: { 语文: 150, 数学: 150, 英语: 150, 物理: 100, 化学: 100, 生物: 100 },
};
const SUBJECT_CODES = { 语文: 'yw', 数学: 'sx', 英语: 'yy', 物理: 'wl', 化学: 'hx', 生物: 'sw', 政治: 'zz', 历史: 'ls', 地理: 'dl', 技术: 'js', 体育: 'ty', 音乐: 'yin', 美术: 'ms' };
const CODE_NAMES = Object.keys(SUBJECT_CODES).reduce((acc, n) => { acc[SUBJECT_CODES[n]] = n; return acc; }, {});

function normalizeSubjects(input) {
  // input: {code|name: full} 或 [{name,full,code}]
  const out = {};
  if (Array.isArray(input)) {
    input.forEach((s) => {
      const name = str(s.name);
      if (!name) return;
      const code = str(s.code) || SUBJECT_CODES[name] || ('s' + Object.keys(out).length);
      out[code] = { name, full: numOrNull(s.full) || 100 };
    });
    return out;
  }
  if (input && typeof input === 'object') {
    Object.keys(input).forEach((k) => {
      const v = input[k];
      if (v && typeof v === 'object') out[k] = { name: v.name || CODE_NAMES[k] || k, full: numOrNull(v.full) || 100 };
      else out[k] = { name: CODE_NAMES[k] || k, full: numOrNull(v) || 100 };
    });
  }
  return out;
}

function normalizeCombos(input, subjects) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  Object.keys(input).forEach((k) => {
    const v = input[k] || {};
    const subs = (v.subjects || []).filter((c) => subjects[c]);
    if (!subs.length) return;
    out[k] = { name: v.name || k, subjects: subs };
  });
  return out;
}

add('POST', '/api/exams', 'teacher', (ctx) => {
  const b = ctx.body;
  const classIds = (b.class_ids || []).map(Number).filter((x) => x);
  if (!classIds.length) throw bad('请选择参与班级');
  classIds.forEach((c) => assertClassAccess(ctx.user, c));
  const name = str(b.name);
  if (!name) throw bad('请填写考试名称');
  let subjects = normalizeSubjects(b.subjects);
  if (!Object.keys(subjects).length && b.preset && SUBJECT_PRESETS[b.preset]) {
    subjects = normalizeSubjects(SUBJECT_PRESETS[b.preset]);
  }
  if (!Object.keys(subjects).length) throw bad('请至少设置一个科目');
  const totalFull = Object.keys(subjects).reduce((s, k) => s + (subjects[k].full || 0), 0);
  const maxOrder = store.all('exams').reduce((m, e) => Math.max(m, e.order_index || 0), 0);
  const e = store.insert('exams', {
    class_ids: classIds, name, short: str(b.short) || name.slice(0, 4),
    term: str(b.term), date: str(b.date),
    subjects, total_full: numOrNull(b.total_full) || totalFull,
    has_subject_ranks: b.has_subject_ranks !== false,
    combos: normalizeCombos(b.combos, subjects),
    order_index: maxOrder + 1,
    created_at: new Date().toISOString(),
  });
  store.log('exam.create', name);
  return { exam: examPublic(e) };
});

add('POST', '/api/exams/(\\d+)/update', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  const e = store.get('exams', id);
  if (!e) throw notFound('考试不存在');
  (e.class_ids || []).forEach((c) => assertClassAccess(ctx.user, c));
  const b = ctx.body;
  const patch = {};
  if (b.class_ids) {
    const classIds = b.class_ids.map(Number).filter((x) => x);
    classIds.forEach((c) => assertClassAccess(ctx.user, c));
    patch.class_ids = classIds;
  }
  ['name', 'short', 'term', 'date'].forEach((k) => { if (b[k] !== undefined) patch[k] = str(b[k]); });
  if (b.subjects) {
    const subjects = normalizeSubjects(b.subjects);
    if (!Object.keys(subjects).length) throw bad('请至少设置一个科目');
    patch.subjects = subjects;
    patch.combos = normalizeCombos(b.combos || e.combos, subjects);
    patch.total_full = numOrNull(b.total_full) || Object.keys(subjects).reduce((s, k) => s + (subjects[k].full || 0), 0);
  }
  if (b.order_index !== undefined) patch.order_index = toInt(b.order_index) || e.order_index;
  const updated = store.update('exams', id, patch);
  if (b.subjects) rank.recomputeExamSync(id);
  return { exam: examPublic(updated) };
});

add('POST', '/api/exams/(\\d+)/delete', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  const e = store.get('exams', id);
  if (!e) throw notFound('考试不存在');
  (e.class_ids || []).forEach((c) => assertClassAccess(ctx.user, c));

  if (!store.snapshot('pre-exam-delete')) throw new HttpError(503, '备份失败，已取消删除');
  const tx = undo.tx();
  const scores = store.find('scores', (r) => Number(r.exam_id) === id);
  scores.forEach((r) => undo.beforeRemove(tx, 'scores', r));
  undo.beforeRemove(tx, 'exams', e);

  store.removeWhere('scores', (r) => Number(r.exam_id) === id);
  store.remove('exams', id);

  const entry = undo.commit(tx, {
    actor: ctx.user, action: 'exam.delete', class_ids: (e.class_ids || []).map(Number),
    desc: `删除考试「${e.name}」（含 ${scores.length} 条成绩）`,
  });
  store.log('exam.delete', String(id));
  return { ok: true, undo_id: entry ? entry.id : null };
});

/* ---- 成绩 ---- */

function assertExamAccess(user, examId) {
  const e = store.get('exams', examId);
  if (!e) throw notFound('考试不存在');
  const ids = visibleClassIds(user).map(Number);
  if (!(e.class_ids || []).map(Number).some((c) => ids.indexOf(c) >= 0)) throw forbidden('你无权访问该考试');
  return e;
}

add('GET', '/api/exams/(\\d+)/scores', 'any', (ctx) => {
  const id = toInt(ctx.params[0]);
  if (auth.isStudent(ctx.user)) {
    const ds = buildDataset(ctx.user,{exam_ids:[id]});
    const exam = ds.exams.find(e=>Number(e.id)===id);
    if (!exam) throw forbidden('你无权查看该场考试');
    const s=ds.students[0], rec=s.exams[String(id)];
    return {exam,rows:[{student_id:s.id,name:s.name,sno:s.sno,class_id:s.class_id,class_name:(ds.classes[0]||{}).name||'',
      subs:rec?rec.subs:{},total:rec?rec.total:null,combos:rec?rec.combos:{},score_groups:rec?rec.score_groups:{},extra:{},has_data:!!rec}]};
  }
  const e = assertExamAccess(ctx.user, id);
  const visible = new Set(visibleClassIds(ctx.user).map(Number));
  let students = store.all('students').filter((s) => visible.has(Number(s.class_id)) && (e.class_ids || []).map(Number).includes(Number(s.class_id)));
  if (auth.isStudent(ctx.user)) students = students.filter((s) => Number(s.id) === Number(ctx.user.student_id));
  const scores = store.all('scores').filter((r) => Number(r.exam_id) === id);
  const map = new Map(scores.map((r) => [r.student_id, r]));
  const groupedScores = scoreGroupsForExam(e);
  const classesById = new Map(store.all('classes').map((c) => [c.id, c]));
  return {
    exam: examPublic(e),
    rows: students.map((s) => {
      const r = map.get(s.id);
      return {
        student_id: s.id, name: s.name, sno: s.sno || '',
        class_id: s.class_id, class_name: (classesById.get(s.class_id) || {}).name || '',
        subs: r ? r.subs : {},
        total: r ? r.total : null,
        combos: r ? r.combos : {},
        score_groups: groupedScores.get(Number(s.id)) || scoreGroups.calculate(e, null),
        extra: r ? r.extra : {},
        has_data: !!r,
      };
    }),
  };
});

add('POST', '/api/exams/(\\d+)/scores', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  const e = assertExamAccess(ctx.user, id);
  (e.class_ids || []).forEach((c) => assertClassAccess(ctx.user, c));
  const rowsIn = Array.isArray(ctx.body.rows) ? ctx.body.rows : [];
  if (!rowsIn.length) throw bad('没有需要保存的成绩');
  const subKeys = Object.keys(e.subjects || {});
  const existing = new Map(store.all('scores').filter((r) => Number(r.exam_id) === id).map((r) => [r.student_id, r]));
  const valid = new Set(store.all('students').filter((s) => (e.class_ids || []).map(Number).indexOf(Number(s.class_id)) >= 0).map((s) => s.id));
  const tx = undo.tx();
  let saved = 0, removed = 0;
  // 先校验整批，再写入，避免后面的坏数据导致前面部分落库。
  rowsIn.forEach((row) => {
    if (!row || typeof row !== 'object' || !valid.has(toInt(row.student_id))) throw bad('学生不属于本场考试');
    subKeys.forEach((k) => scoreValue(row.subs ? row.subs[k] : null, e.subjects[k], k));
  });
  rowsIn.forEach((row) => {
    const sid = toInt(row.student_id);
    if (!sid || !valid.has(sid)) return;
    const subs = {};
    let any = false;
    subKeys.forEach((k) => {
      const v = scoreValue(row.subs ? row.subs[k] : null, e.subjects[k], k);
      subs[k] = { s: v, cr: null, gr: null };
      if (v !== null) any = true;
    });
    const prev = existing.get(sid);
    if (!any) {
      if (prev) { undo.beforeRemove(tx, 'scores', prev); store.remove('scores', prev.id); removed += 1; existing.delete(sid); }
      return;
    }
    const extra = Object.assign({}, prev && prev.extra ? prev.extra : {});
    if (row.extra && typeof row.extra === 'object') Object.assign(extra, row.extra);
    if (prev) {
      undo.beforeUpdate(tx, 'scores', prev);
      const next = store.update('scores', prev.id, { subs, extra, imported: false, updated_at: new Date().toISOString() });
      existing.set(sid, next);
    } else {
      const created = store.insert('scores', { exam_id: id, student_id: sid, subs, total: {}, combos: {}, extra, imported: false, updated_at: new Date().toISOString() });
      undo.afterInsert(tx, 'scores', created);
      existing.set(sid, created);
    }
    saved += 1;
  });
  rank.recomputeExamSync(id);
  const entry = undo.commit(tx, {
    actor: ctx.user, action: 'score.save', class_ids: (e.class_ids || []).map(Number),
    desc: `录入「${e.name}」成绩（保存 ${saved} 条${removed ? '，清空 ' + removed + ' 条' : ''}）`,
  });
  store.log('score.save', '考试' + id + ' 保存' + saved + '条');
  return { saved, removed, undo_id: entry ? entry.id : null };
});

add('POST', '/api/exams/(\\d+)/scores/import', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  const e = assertExamAccess(ctx.user, id);
  (e.class_ids || []).forEach((c) => assertClassAccess(ctx.user, c));
  const rows = Array.isArray(ctx.body.rows) ? ctx.body.rows : null;
  const text = ctx.body.text;
  let table = rows;
  if (!table) {
    if (!String(text || '').trim()) throw bad('没有可导入的内容');
    table = csv.parseAuto(String(text));
  }
  if (!table.length) throw bad('没有可导入的内容');

  const subKeys = Object.keys(e.subjects || {});
  const subjects = store.all('students').filter((s) => (e.class_ids || []).map(Number).indexOf(Number(s.class_id)) >= 0);
  const bySno = new Map();
  subjects.filter((s) => s.sno).forEach((s) => {
    if (!bySno.has(s.sno)) bySno.set(s.sno, []);
    bySno.get(s.sno).push(s);
  });
  const byName = new Map();
  subjects.forEach((s) => { if (!byName.has(s.name)) byName.set(s.name, []); byName.get(s.name).push(s); });

  // 列映射：按表头科目名匹配
  const header = table[0].map((x) => str(x));
  const colOf = {};
  let iName = header.findIndex((h) => h.indexOf('姓名') >= 0 || h === 'name');
  let iSno = header.findIndex((h) => h.indexOf('学号') >= 0 || h.indexOf('考号') >= 0);
  let dataStart = 1;
  subKeys.forEach((k) => {
    const nm = (e.subjects[k] || {}).name || k;
    let idx = header.findIndex((h) => h === nm || h.indexOf(nm) >= 0);
    if (idx < 0) idx = header.findIndex((h) => h.toUpperCase() === k.toUpperCase());
    if (idx >= 0) colOf[k] = idx;
  });
  if (!Object.keys(colOf).length) {
    // 没有表头：按 姓名,学号 顺序 + 科目顺序
    iName = 0; iSno = -1; dataStart = 0;
    // 检测是否第一列是姓名
    const first = table[0][0];
    if (byName.has(str(first)) || bySno.has(str(first))) { iName = 0; dataStart = 0; }
    subKeys.forEach((k, i) => { colOf[k] = (iName >= 0 ? 1 : 0) + i; });
  }
  if (iName < 0) { // 无姓名列，只能靠学号
    iName = -1;
  }

  const existing = new Map(store.all('scores').filter((r) => Number(r.exam_id) === id).map((r) => [r.student_id, r]));
  const tx = undo.tx();
  let saved = 0, unmatched = [];
  const pending = [];
  for (let r = dataStart; r < table.length; r += 1) {
    const row = table[r];
    let st = null;
    const sno = iSno >= 0 ? str(row[iSno]) : '';
    const nm = iName >= 0 ? str(row[iName]) : '';
    const identifierIsSno = iSno < 0 && !byName.has(nm) && bySno.has(nm);
    let candidates = sno ? (bySno.get(sno) || []) : (identifierIsSno ? bySno.get(nm) : (byName.get(nm) || []));
    if (nm && !identifierIsSno) candidates = candidates.filter((s) => s.name === nm);
    if (candidates.length === 1) st = candidates[0];
    if (!st) { if (nm || sno) unmatched.push(nm || sno); continue; }
    const prev = existing.get(st.id);
    const subs = Object.assign({}, prev ? prev.subs : {});
    let any = false;
    subKeys.forEach((k) => {
      if (colOf[k] === undefined) return;
      const v = scoreValue(row[colOf[k]], e.subjects[k], k);
      subs[k] = { s: v, cr: null, gr: null };
      if (v !== null) any = true;
    });
    if (!any) continue;
    pending.push({ st, subs });
  }
  for (const { st, subs } of pending) {
    const prev = existing.get(st.id);
    if (prev) {
      undo.beforeUpdate(tx, 'scores', prev);
      existing.set(st.id, store.update('scores', prev.id, { subs, imported: true, updated_at: new Date().toISOString() }));
    } else {
      const created = store.insert('scores', { exam_id: id, student_id: st.id, subs, total: {}, combos: {}, extra: {}, imported: true, updated_at: new Date().toISOString() });
      undo.afterInsert(tx, 'scores', created);
      existing.set(st.id, created);
    }
    saved += 1;
  }
  rank.recomputeExamSync(id);
  const entry = undo.commit(tx, {
    actor: ctx.user, action: 'score.import', class_ids: (e.class_ids || []).map(Number),
    desc: `导入「${e.name}」成绩（${saved} 条${unmatched.length ? '，' + unmatched.length + ' 条未匹配' : ''}）`,
  });
  store.log('score.import', '考试' + id + ' 导入' + saved + '条');
  return { saved, unmatched, undo_id: entry ? entry.id : null };
});

/* ---- 导出 ---- */

add('GET', '/api/export', 'any', (ctx) => {
  const classId = toInt(ctx.query.class_id);
  const examId = toInt(ctx.query.exam_id);
  if (!classId) throw bad('请指定班级');
  const ids = visibleClassIds(ctx.user).map(Number);
  if (ids.indexOf(Number(classId)) < 0) throw forbidden('你无权导出该班级');
  if (auth.isStudent(ctx.user)) {
    const ds=buildDataset(ctx.user,{class_id:classId,exam_ids:examId?[examId]:null});
    if (!ds.exams.length) throw forbidden('没有可导出的考试');
    const out=[['姓名','学号','考试','科目','分数','满分','班名次','级名次']];
    ds.students.forEach(s=>ds.exams.forEach(e=>{
      const r=s.exams[String(e.id)]; if(!r)return;
      Object.keys(e.subjects||{}).forEach(k=>{const sub=(r.subs||{})[k]||{};out.push([s.name,s.sno,e.name,e.subjects[k].name,sub.s,e.subjects[k].full,sub.cr,sub.gr]);});
      scoreGroups.definitions(e).forEach(group => {
        const value = (r.score_groups || {})[group.key] || scoreGroups.calculate(e, r)[group.key];
        out.push([s.name,s.sno,e.name,group.name,value.s,group.full,value.cr,value.gr]);
      });
    }));
    return {csv:'\ufeff'+csv.stringify(out)};
  }
  let students = store.all('students').filter((s) => Number(s.class_id) === Number(classId));
  if (auth.isStudent(ctx.user)) students = students.filter((s) => Number(s.id) === Number(ctx.user.student_id));
  let exams = examSort(store.all('exams').filter((e) => (e.class_ids || []).map(Number).indexOf(Number(classId)) >= 0));
  if (examId) exams = exams.filter((e) => Number(e.id) === Number(examId));
  const out = [['姓名', '学号', '考试', '科目', '分数', '满分', '班名次', '级名次']];
  const scores = store.all('scores');
  exams.forEach((e) => {
    const groupedScores = scoreGroupsForExam(e);
    students.forEach((s) => {
      const r = scores.find((x) => Number(x.exam_id) === Number(e.id) && Number(x.student_id) === Number(s.id));
      if (!r) return;
      Object.keys(e.subjects).forEach((k) => {
        const sub = (r.subs || {})[k] || {};
        out.push([s.name, s.sno || '', e.name, (e.subjects[k] || {}).name || k,
          sub.s === null || sub.s === undefined ? '' : sub.s, e.subjects[k].full,
          sub.cr === null || sub.cr === undefined ? '' : sub.cr, sub.gr === null || sub.gr === undefined ? '' : sub.gr]);
      });
      const groups = groupedScores.get(Number(s.id)) || scoreGroups.calculate(e, r);
      scoreGroups.definitions(e).forEach(group => {
        const value = groups[group.key];
        out.push([s.name, s.sno || '', e.name, group.name, value.s, group.full, value.cr, value.gr]);
      });
    });
  });
  return { csv: '\ufeff' + csv.stringify(out) };
});

/* ---- 用户管理（管理员） ---- */

add('GET', '/api/users', 'admin', (ctx) => ({
  users: store.all('users').map((u) => ({
    id: u.id, username: u.username, name: u.name, role: u.role, status: u.status,
    class_id: u.class_id || null, student_id: u.student_id || null,
    created_at: u.created_at,
  })),
  teacherCode: store.getSetting('teacher_code', ''),
}));

add('POST', '/api/users', 'admin', (ctx) => {
  const username = str(ctx.body.username).toLowerCase();
  const password = String(ctx.body.password || '');
  const role = str(ctx.body.role) === 'admin' ? 'admin' : (str(ctx.body.role) === 'student' ? 'student' : 'teacher');
  const name = str(ctx.body.name);
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw bad('账号需为 3-20 位字母、数字或下划线');
  if (password.length < 6) throw bad('密码至少 6 位');
  if (store.all('users').some((u) => String(u.username).toLowerCase() === username)) throw bad('该账号已存在');
  const { salt, hash } = auth.hashPassword(password);
  let studentId = null, classId = null;
  if (role === 'student') {
    studentId = toInt(ctx.body.student_id);
    if (!studentId) throw bad('学生账号需绑定学生档案');
    const st = store.get('students', studentId);
    if (!st) throw bad('学生档案不存在');
    classId = st.class_id;
  }
  const u = store.insert('users', {
    username, name: name || username, role, salt, hash, status: 'active',
    class_id: classId, student_id: studentId, must_change_password: true,
    created_at: new Date().toISOString(),
  });
  store.log('user.create', username + '/' + role);
  return { user: auth.publicUser(u) };
});

add('POST', '/api/users/(\\d+)/update', 'admin', (ctx) => {
  const id = toInt(ctx.params[0]);
  const u = store.get('users', id);
  if (!u) throw notFound('账号不存在');
  const patch = {};
  if (ctx.body.status !== undefined) patch.status = str(ctx.body.status) === 'disabled' ? 'disabled' : 'active';
  if (ctx.body.role !== undefined) patch.role = ['admin', 'teacher', 'student'].indexOf(str(ctx.body.role)) >= 0 ? str(ctx.body.role) : u.role;
  if (ctx.body.name !== undefined) patch.name = str(ctx.body.name);
  if (ctx.body.password) {
    if (String(ctx.body.password).length < 6) throw bad('密码至少 6 位');
    const { salt, hash } = auth.hashPassword(String(ctx.body.password));
    patch.salt = salt; patch.hash = hash; patch.must_change_password = true;
  }
  const updated = store.update('users', id, patch);
  if (!updated) throw notFound('账号不存在');
  // 被停用或重置密码后，强制其已登录的会话失效
  if (patch.status === 'disabled' || ctx.body.password) auth.revokeUserSessions(id);
  store.log('user.update', String(id));
  return { ok: true };
});

add('POST', '/api/users/(\\d+)/delete', 'admin', (ctx) => {
  const id = toInt(ctx.params[0]);
  if (id === ctx.user.id) throw bad('不能删除当前登录账号');
  const u = store.get('users', id);
  if (!u) throw notFound('账号不存在');
  const tx = undo.tx();
  undo.beforeRemove(tx, 'users', u);
  store.removeWhere('sessions', (s) => Number(s.user_id) === id);
  store.remove('users', id);
  const entry = undo.commit(tx, {
    actor: ctx.user, action: 'user.delete', class_ids: [],
    desc: `删除账号「${u.username}」（${u.name || ''}）`,
  });
  return { ok: true, undo_id: entry ? entry.id : null };
});

add('POST', '/api/admin/teacher-code/rotate', 'admin', () => {
  const crypto = require('crypto');
  const code = 'T-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  store.setSetting('teacher_code', code);
  store.saveSync();
  return { teacherCode: code };
});

/* ---- 系统维护 ---- */

add('GET', '/api/backup', 'admin', () => ({
  db: store.raw(),
  exported_at: new Date().toISOString(),
}));

/** 从粘贴的备份 JSON 恢复整库（管理员）。高风险操作：会整体覆盖当前数据。 */
add('POST', '/api/restore', 'admin', (ctx) => {
  const db = ctx.body && ctx.body.db;
  if (!db || typeof db !== 'object' || !Array.isArray(db.users) || !Array.isArray(db.classes)) {
    throw bad('备份内容格式不正确');
  }
  const guard = store.snapshot('pre-restore'); // 恢复前先给当前状态留退路
  if (!guard) throw new HttpError(503, '备份失败，已取消恢复');
  const counts = store.replaceAll(db);
  store.log('db.restore', 'users=' + counts.users);
  return { ok: true, counts, guard: guard ? guard.name : null };
});

/* ---- 快照备份与回滚（管理员） ---- */

add('GET', '/api/backups', 'admin', () => {
  const list = store.listBackups();
  return {
    dir: 'data/backups',
    backups: list,
    policy: { rolling: 15, daily: 30, interval: '数据变更后每 5 分钟' },
    total_size: list.reduce((s, x) => s + (x.size || 0), 0),
  };
});

add('POST', '/api/backups/create', 'admin', (ctx) => {
  const s = store.snapshot('manual');
  if (!s) throw new HttpError(500, '快照创建失败，请检查磁盘空间');
  store.log('backup.create', s.name);
  return { backup: s };
});

/** 下载某份快照（返回文本内容，前端另存为文件）。 */
add('GET', '/api/backups/file', 'admin', (ctx) => {
  const name = str(ctx.query.name);
  const text = store.readBackup(name);
  if (text === null) throw notFound('快照不存在');
  return { name, content: text };
});

/** 回滚到某份快照。回滚前会先自动备份当前状态，可再次回滚。 */
add('POST', '/api/backups/restore', 'admin', (ctx) => {
  const name = str(ctx.body.name);
  if (!name) throw bad('请指定要回滚的快照');
  let res = null;
  try {
    res = store.restoreFromSnapshot(name);
  } catch (e) {
    throw bad(e.message || '回滚失败');
  }
  store.log('backup.restore', name);
  return { ok: true, source: res.source, guard: res.guard, counts: res.counts };
});

add('POST', '/api/backups/delete', 'admin', (ctx) => {
  const name = str(ctx.body.name);
  if (!name) throw bad('请指定要删除的快照');
  if (!store.deleteBackup(name)) throw notFound('快照不存在或删除失败');
  store.log('backup.delete', name);
  return { ok: true };
});

/* ---- 操作撤销（教师 / 管理员） ---- */

add('GET', '/api/undo', 'teacher', (ctx) => ({
  records: undo.listFor(ctx.user, auth),
  limit: 50,
}));

add('POST', '/api/undo/(\\d+)', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  const entry = undo.getEntry(id);
  if (!entry) throw notFound('该操作记录不存在');
  if (entry.undone_at) throw bad('该操作已经被撤销过了');

  // 权限：管理员可撤销任何记录；教师只能撤销自己管辖范围内的
  if (!auth.isAdmin(ctx.user)) {
    const mine = auth.teacherClassIds(ctx.user).map(Number);
    const scope = (entry.class_ids || []).map(Number);
    if (!scope.length || !scope.every((c) => mine.indexOf(c) >= 0)) throw forbidden('你无权撤销该操作');
  }
  const exams = undo.apply(entry);
  exams.forEach((eid) => { try { rank.recomputeExamSync(eid); } catch (e) { /* ignore */ } });
  store.log('undo.apply', '#' + id + ' ' + (entry.desc || entry.action));
  return { ok: true, restored_exams: exams };
});

add('POST', '/api/exams/(\\d+)/recompute', 'teacher', (ctx) => {
  const id = toInt(ctx.params[0]);
  assertExamAccess(ctx.user, id);
  const n = rank.recomputeExamSync(id);
  return { updated: n };
});

/* ---- 成就 ---- */

/** 成就字典（前端渲染徽章墙用；定义与展示口径同源）。 */
function achMeta() {
  return {
    rarities: ach.RARITY,
    cats: ach.CATS,
    levels: ach.LEVELS,
    total: ach.ACHIEVEMENTS.length,
  };
}

add('GET', '/api/achievements/meta', 'any', () => achMeta());

/** 学生本人档案：先同步其班级，再取自己那一行。 */
add('GET', '/api/achievements/me', 'any', (ctx) => {
  if (!ctx.user.student_id) throw bad('仅学生账号可查看个人成就档案');
  if (auth.isStudent(ctx.user)) {
    const own=store.get('students',ctx.user.student_id);
    if (!own) throw forbidden('学生档案不存在');
    const box=ach.evaluateClass(own.class_id);
    return {archive:box.students.find(r=>Number(r.student_id)===Number(own.id))||null,
      exams:box.exams,class:{id:box.class.id,name:box.class.name},meta:achMeta()};
  }
  const box = ach.syncClass(store.get('students', ctx.user.student_id).class_id);
  const archive = box.students.find((r) => String(r.student_id) === String(ctx.user.student_id));
  if (!archive) throw notFound('未找到该学生的成绩档案');
  return { archive, meta: achMeta(), exams: box.exams, class: box.class };
});

/** 教师：班级成就总览（每人摘要 + 每枚成就解锁率），不带逐人明细以控制体积。 */
add('GET', '/api/achievements', 'teacher', (ctx) => {
  const cid = toInt(ctx.query.class_id);
  if (!cid) throw bad('缺少 class_id');
  assertClassAccess(ctx.user, cid);
  const box = ach.syncClass(cid);

  const tally = new Map();
  box.students.forEach((r) => r.items.forEach((it) => {
    if (!tally.has(it.id)) {
      tally.set(it.id, {
        id: it.id, name: it.name, cat: it.cat, rarity: it.rarity, mode: it.mode, desc: it.desc,
        unlocked: 0, active: 0, progressSum: 0,
      });
    }
    const t = tally.get(it.id);
    if (it.unlocked) t.unlocked += 1;
    if (it.unlocked && it.status === 'active') t.active += 1;
    t.progressSum += it.progress || 0;
  }));

  const total = box.students.length || 1;
  const rows = Array.from(tally.values()).map((t) => ({
    ...t,
    total: box.students.length,
    rate: Math.round((t.unlocked / total) * 100),
    avgProgress: Math.round(t.progressSum / total),
  }));

  const byLevel = {};
  box.students.forEach((r) => { byLevel[r.level.key] = (byLevel[r.level.key] || 0) + 1; });

  return {
    class: box.class,
    exams: box.exams,
    meta: achMeta(),
    sync: box.sync,
    total: achMeta().total,
    tally: rows,
    byLevel,
    students: box.students.map((r) => ({
      student_id: r.student_id, name: r.name, points: r.points, level: r.level,
      unlocked: r.unlocked, active: r.active, total: r.total,
    })).sort((a, b) => b.points - a.points || String(a.name).localeCompare(String(b.name), 'zh-CN')),
  };
});

/** 教师：查看某个学生的完整徽章明细。 */
add('GET', '/api/achievements/student/(\\d+)', 'teacher', (ctx) => {
  const sid = toInt(ctx.params[0]);
  const st = store.get('students', sid);
  if (!st) throw notFound('学生不存在');
  assertClassAccess(ctx.user, st.class_id);
  const box = ach.syncClass(st.class_id);
  const archive = box.students.find((r) => String(r.student_id) === String(sid));
  if (!archive) throw notFound('未找到该学生的成绩档案');
  return { archive, meta: achMeta(), exams: box.exams, class: box.class };
});

add('GET', '/api/publications', 'teacher', (ctx) => {
  const ids=visibleClassIds(ctx.user).map(Number), cid=Number(ctx.query.class_id)||null;
  if(cid)assertClassAccess(ctx.user,cid);
  return {publications:store.all('publications').filter(r=>ids.includes(Number(r.class_id))&&(!cid||Number(r.class_id)===cid))
    .slice().reverse().map(r=>publications.summary(r)),themes:publications.THEMES};
});
add('POST', '/api/publications', 'teacher', (ctx) => {
  const cid=Number(ctx.body.class_id); assertClassAccess(ctx.user,cid);
  if (!store.get('classes',cid)) throw notFound('班级不存在');
  const inputIds=ctx.body.exam_ids;
  if(!Array.isArray(inputIds)||!inputIds.length)throw bad('请选择要开放的考试');
  const ids=[...new Set(inputIds.map(Number))];
  ids.forEach(id=>{const e=store.get('exams',id);if(!e||!(e.class_ids||[]).map(Number).includes(cid))throw bad('考试不属于该班级');});
  const snapshot=buildDataset(ctx.user,{class_id:cid,exam_ids:ids});
  delete snapshot.me;
  return {publication:publications.create(ctx.user,ctx.body,snapshot)};
});
add('POST', '/api/publications/(\\d+)/revoke', 'teacher', (ctx) => ({publication:publications.revoke(ctx.user,Number(ctx.params[0]))}));
add('GET', '/api/publications/(\\d+)/preview', 'teacher', (ctx) => {
  const row=publications.getManaged(ctx.user,Number(ctx.params[0]));
  const ds=row.snapshot,scores=[];
  ds.students.forEach(s=>Object.entries(s.exams).forEach(([eid,r])=>scores.push({...r,student_id:s.id,exam_id:Number(eid)})));
  const archives=ach.evaluateClass(row.class_id,{students:ds.students,exams:ds.exams,scores}).students;
  return {publication:publications.summary(row),dataset:JSON.parse(JSON.stringify(ds)),archives};
});

/* ---- 试卷（逐题卷面与答题卡） ---- */

add('GET', '/api/papers', 'any', (ctx) => ({
  papers: store.all('papers').filter(p => paperAccess.canRead(ctx.user, p)).sort((a, b) => Number(b.id) - Number(a.id)).map(p => papers.paperPublic(paperAccess.forUser(ctx.user, p))),
}));

add('POST', '/api/papers/preview', 'teacher', (ctx) => papers.previewReport(ctx.body.paper, ctx.body.exam_id, ctx.body.class_id, ctx.user));

add('POST', '/api/papers/import', 'teacher', (ctx) => {
  const data = (ctx.body && ctx.body.paper) ? ctx.body.paper : ctx.body;
  const row = papers.importReport(data, ctx.body.exam_id, ctx.body.class_id, ctx.user, ctx.body.confirmation);
  return { paper: papers.paperPublic(row) };
});

add('GET', '/api/papers/(\\d+)', 'any', (ctx) => {
  const p = paperAccess.requirePaper(ctx.user, ctx.params[0]);
  const out = { paper: paperAccess.forUser(ctx.user, p) };
  if (ctx.user && auth.isStudent(ctx.user) && ctx.user.student_id) {
    out.my_answers = papers.answersOf(p.id, ctx.user.student_id);
  }
  return out;
});

add('GET', '/api/papers/(\\d+)/answers', 'teacher', (ctx) => {
  paperAccess.requirePaper(ctx.user, ctx.params[0]);
  return { answers: papers.answersList(Number(ctx.params[0])).filter(a => {
    const student = store.get('students', a.student_id);
    return student && (auth.isAdmin(ctx.user) || auth.canManageClass(ctx.user, student.class_id));
  }) };
});

add('GET', '/api/papers/(\\d+)/answers/(\\d+)', 'any', (ctx) => {
  const paperId = Number(ctx.params[0]), studentId = Number(ctx.params[1]);
  const paper = paperAccess.requirePaper(ctx.user, paperId);
  const target = store.get('students', studentId);
  if (!target || !paperAccess.classIds(paper).includes(Number(target.class_id))) throw notFound('该学生不属于试卷班级');
  if (auth.isStudent(ctx.user)) {
    if (Number(ctx.user.student_id) !== studentId) throw forbidden('只能查看自己的作答');
  } else if (auth.isTeacher(ctx.user)) {
    const st = store.get('students', studentId);
    if (!st) throw notFound('学生不存在');
    if (!auth.isAdmin(ctx.user) && auth.teacherClassIds(ctx.user).indexOf(Number(st.class_id)) < 0) throw forbidden('你无权访问该学生');
  } else {
    throw noAuth();
  }
  const st = store.get('students', studentId);
  const images = {};
  for (const [code, files] of Object.entries(paper.images && paper.images.answer || {})) images[code] = files.filter(file => Number((paper.image_owners || {})[file]) === studentId);
  return { answers: papers.answersOf(paperId, studentId), student: st ? st.name : '', images };
});

add('POST', '/api/papers/(\\d+)/images', 'teacher', (ctx) => {
  paperAccess.requirePaper(ctx.user, ctx.params[0], true);
  const body = ctx.body;
  if (!body || !Buffer.isBuffer(body) || !body.length) throw bad('请上传图片或 ZIP 压缩包');
  return papers.importImages(Number(ctx.params[0]), String(ctx.query.name || ''), body, ctx.query.student_id);
});

add('POST', '/api/papers/(\\d+)/image-ownership', 'teacher', ctx => {
  const paper = paperAccess.requirePaper(ctx.user, ctx.params[0], true);
  const student = store.get('students', Number(ctx.body.student_id));
  if (!student || !paperAccess.classIds(paper).includes(Number(student.class_id))) throw bad('请选择试卷班级内的学生');
  const files = ctx.body.files;
  const available = Object.values(paper.images && paper.images.answer || {}).flat();
  if (!Array.isArray(files) || !files.length || files.some(file => typeof file !== 'string' || !available.includes(file))) throw bad('请选择有效的作答图');
  const owners = { ...(paper.image_owners || {}) };
  files.forEach(file => { owners[file] = student.id; });
  store.update('papers', paper.id, { image_owners: owners });
  store.log('paper.image-ownership', '已核对试卷 ' + paper.id + ' 的 ' + files.length + ' 张作答图归属');
  return { updated: files.length };
});

add('DELETE', '/api/papers/(\\d+)', 'teacher', (ctx) => {
  paperAccess.requirePaper(ctx.user, ctx.params[0], true);
  return papers.removePaper(Number(ctx.params[0]));
});

add('POST', '/api/papers/(\\d+)/advice', 'teacher', (ctx) => {
  paperAccess.requirePaper(ctx.user, ctx.params[0], true);
  return { paper: papers.paperPublic(papers.updateAdvice(Number(ctx.params[0]), ctx.body.summary, ctx.body.advice)) };
});

module.exports = { routes, matchPath, HttpError, buildDataset, visibleClassIds, examPublic, examSort };
