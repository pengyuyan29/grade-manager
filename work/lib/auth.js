'use strict';
/**
 * 认证与权限：口令散列、会话、角色判定。
 * - 口令使用 scrypt + 随机盐，绝不存明文。
 * - 会话为 HMAC 签名的无状态 token，同时登记在数据库以便吊销。
 */
const crypto = require('crypto');
const store = require('./store');

const SESSION_DAYS = 7;
const COOKIE = 'gmsid';

function signKey() {
  let key = store.getSetting('secret_key', null);
  if (!key) {
    key = crypto.randomBytes(32).toString('hex');
    store.setSetting('secret_key', key);
    store.saveSync();
  }
  return key;
}

function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(password), s, 64).toString('hex');
  return { salt: s, hash: h };
}

/** 异步版散列：走 libuv 线程池，批量创建账号时不会阻塞事件循环。 */
function hashPasswordAsync(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), s, 64, (err, key) => {
      if (err) reject(err);
      else resolve({ salt: s, hash: key.toString('hex') });
    });
  });
}

function verifyPassword(password, salt, hash) {
  const h = crypto.scryptSync(String(password), salt, 64).toString('hex');
  const a = Buffer.from(h, 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function verifyPasswordAsync(password, salt, hash) {
  const result = await hashPasswordAsync(password, salt);
  const a = Buffer.from(result.hash, 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u(str) { return Buffer.from(String(str).replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }

function createSession(userId) {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const payload = b64u(JSON.stringify({ u: userId, e: exp, n: crypto.randomBytes(6).toString('hex') }));
  const sig = b64u(crypto.createHmac('sha256', signKey()).update(payload).digest());
  const token = payload + '.' + sig;
  store.insert('sessions', { token, user_id: userId, expires_at: exp, created_at: new Date().toISOString() });
  return token;
}

function parseToken(token) {
  if (!token || token.indexOf('.') < 0) return null;
  const [payload, sig] = token.split('.');
  const expect = b64u(crypto.createHmac('sha256', signKey()).update(payload).digest());
  if (sig !== expect) return null;
  let data;
  try { data = JSON.parse(unb64u(payload).toString('utf8')); } catch (e) { return null; }
  if (!data || !data.u || !data.e || data.e < Date.now()) return null;
  return data;
}

function destroySession(token) {
  if (!token) return;
  store.removeWhere('sessions', (s) => s.token === token);
}

function purgeExpired() {
  store.removeWhere('sessions', (s) => !s.expires_at || s.expires_at < Date.now());
}

/** 吊销某用户的全部会话（改密、停用、删除账号时使用）。 */
function revokeUserSessions(userId) {
  return store.removeWhere('sessions', (s) => Number(s.user_id) === Number(userId));
}

function getCookie(req, name) {
  const raw = req.headers['cookie'] || '';
  const parts = raw.split(';');
  for (const p of parts) {
    const i = p.indexOf('=');
    if (i < 0) continue;
    if (p.slice(0, i).trim() === name) {
      try { return decodeURIComponent(p.slice(i + 1).trim()); } catch (e) { return null; }
    }
  }
  return null;
}

function setCookieHeader(token, maxAgeSec) {
  const parts = [COOKIE + '=' + encodeURIComponent(token), 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (maxAgeSec) parts.push('Max-Age=' + maxAgeSec);
  if (process.env.COOKIE_SECURE === '1') parts.push('Secure');
  return parts.join('; ');
}

function clearCookieHeader() { return setCookieHeader('', 0) + '; Max-Age=0'; }

/** 从请求解析当前用户，失败返回 null。 */
function currentUser(req) {
  let token = getCookie(req, COOKIE);
  const h = req.headers['authorization'] || '';
  if (!token && h.indexOf('Bearer ') === 0) token = h.slice(7).trim();
  const data = parseToken(token);
  if (!data) return null;
  // 除签名校验外，还要求会话仍登记在库中：
  // 这样"退出登录""回滚备份""删除账号"才能让旧 token 真正失效。
  const sess = store.all('sessions').find((s) => s.token === token);
  if (!sess) return null;
  if (sess.expires_at && sess.expires_at < Date.now()) return null;
  if (Number(sess.user_id) !== Number(data.u)) return null;
  const user = store.get('users', data.u);
  if (!user || user.status === 'disabled') return null;
  return user;
}

/** 取当前请求的会话 token（用于登出）。 */
function requestToken(req) {
  let token = getCookie(req, COOKIE);
  const h = req.headers['authorization'] || '';
  if (!token && h.indexOf('Bearer ') === 0) token = h.slice(7).trim();
  return token || null;
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    class_id: u.class_id || null,
    student_id: u.student_id || null,
    must_change_password: !!u.must_change_password,
  };
}

function isAdmin(u) { return !!u && u.role === 'admin'; }
function isTeacher(u) { return !!u && (u.role === 'teacher' || u.role === 'admin'); }
function isStudent(u) { return !!u && u.role === 'student'; }

/** 教师可管理的班级 id 列表；管理员为全部。 */
function teacherClassIds(u) {
  if (!u) return [];
  if (isAdmin(u)) return store.all('classes').map((c) => c.id);
  const own = store.find('classes', (c) => (c.teacher_ids || []).indexOf(u.id) >= 0).map((c) => c.id);
  const extra = store.find('class_members', (m) => m.user_id === u.id && m.role === 'teacher').map((m) => m.class_id);
  return Array.from(new Set(own.concat(extra)));
}

function canManageClass(u, classId) {
  if (!u) return false;
  if (isAdmin(u)) return true;
  if (!isTeacher(u)) return false;
  return teacherClassIds(u).indexOf(Number(classId)) >= 0;
}

module.exports = {
  COOKIE, SESSION_DAYS,
  hashPassword, hashPasswordAsync, verifyPassword, verifyPasswordAsync, createSession, parseToken, destroySession, purgeExpired, revokeUserSessions,
  getCookie, setCookieHeader, clearCookieHeader, currentUser, requestToken, publicUser,
  isAdmin, isTeacher, isStudent, teacherClassIds, canManageClass,
};
