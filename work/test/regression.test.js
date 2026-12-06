'use strict';
const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-regression-'));
const store = require('../lib/store');
const auth = require('../lib/auth');
const api = require('../lib/api');
const undo = require('../lib/undo');
const rank = require('../lib/rank');
const { getClientIp } = require('../lib/http-utils');
const admin = { id: 1, role: 'admin', username: 'testadmin' };
const teacher = { id: 2, role: 'teacher', username: 'testteacher' };
function fixture() {
  return {
    users: [admin, teacher], settings: { secret_key: 'test-only-signing-key', teacher_code: 'TEST' }, counters: { users: 2, classes: 2, students: 3, exams: 1, scores: 3 },
    classes: [{ id: 1, name: 'A', teacher_ids: [2] }, { id: 2, name: 'B', teacher_ids: [] }],
    students: [{ id: 1, name: '同名', sno: '001', class_id: 1 }, { id: 2, name: '同名', sno: '002', class_id: 1 }, { id: 3, name: '另一班', sno: '003', class_id: 2 }],
    exams: [{ id: 1, name: '联考', class_ids: [1, 2], subjects: { sx: { name: '数学', full: 100 }, yw: { name: '语文', full: 100 } }, total_full: 200 }],
    scores: [1, 2, 3].map((id) => ({ id, exam_id: 1, student_id: id, subs: { sx: { s: 60 + id }, yw: { s: 70 } }, total: { s: 130 + id }, extra: {}, combos: {} })),
  };
}
function call(method, pathname, body = {}, user = admin) {
  const route = api.routes.find((r) => r.method === method && r.re.test(pathname));
  assert.ok(route, pathname);
  return route.handler({ body, user, params: route.re.exec(pathname).slice(1), query: {}, req: { headers: {} }, token: null });
}
beforeEach(() => store.replaceAll(fixture()));
after(() => store.saveSync());

test('客户端 IP 只信任本机代理写入的 X-Real-IP', () => {
  const make = (remoteAddress, headers = {}) => ({ socket: { remoteAddress }, headers });
  assert.equal(getClientIp(make('127.0.0.1', { 'x-real-ip': '198.51.100.7' })), '198.51.100.7');
  assert.equal(getClientIp(make('::1', { 'x-real-ip': '198.51.100.7' })), '198.51.100.7');
  assert.equal(getClientIp(make('::ffff:127.0.0.1', { 'x-real-ip': '198.51.100.7' })), '198.51.100.7');
  assert.equal(getClientIp(make('203.0.113.5', { 'x-real-ip': '198.51.100.7' })), '203.0.113.5');
  assert.equal(getClientIp(make('127.0.0.1', { 'x-real-ip': 'not-an-ip' })), '127.0.0.1');
  assert.equal(getClientIp(make('127.0.0.1', { 'x-forwarded-for': '203.0.113.9' })), '127.0.0.1');
});

test('教师读取联考只返回管辖班级；学生只返回自己', () => {
  assert.deepEqual(call('GET', '/api/exams/1/scores', {}, teacher).rows.map((r) => r.student_id), [1, 2]);
  call('POST','/api/publications',{class_id:1,exam_ids:[1],ends_at:new Date(Date.now()+3600000).toISOString()});
  assert.deepEqual(call('GET', '/api/exams/1/scores', {}, { id: 9, role: 'student', student_id: 1 }).rows.map((r) => r.student_id), [1]);
});
test('删除班级保留共享考试、其他班成绩并重算排名，管理员可撤销', () => {
  const result = call('POST', '/api/classes/1/delete');
  assert.deepEqual(store.get('exams', 1).class_ids, [2]);
  assert.equal(store.all('scores').length, 1);
  assert.equal(store.get('scores', 3).total.gr, 1);
  call('POST', '/api/undo/' + result.undo_id);
  assert.deepEqual(store.get('exams', 1).class_ids, [1, 2]);
  assert.equal(store.all('scores').length, 3);
  assert.equal(store.all('students').length, 3);
});
test('无权撤销跨班操作，也不会在列表泄露该记录', () => {
  const tx = undo.tx(); undo.beforeUpdate(tx, 'exams', store.get('exams', 1));
  const entry = undo.commit(tx, { actor: admin, class_ids: [1, 2] });
  assert.equal(undo.listFor(teacher, auth).length, 0);
  assert.throws(() => call('POST', '/api/undo/' + entry.id, {}, teacher), { status: 403 });
});
test('拒绝越界和无效分数，整批均不部分写入', () => {
  for (const value of [-1, 101, 'oops', true]) {
    assert.throws(() => call('POST', '/api/exams/1/scores', { rows: [{ student_id: 1, subs: { sx: 90 } }, { student_id: 2, subs: { sx: value } }] }), { status: 400 });
    assert.equal(store.get('scores', 1).subs.sx.s, 61);
  }
});
test('零分和缺考被正确保存，空白不转成零', () => {
  call('POST', '/api/exams/1/scores', { rows: [{ student_id: 1, subs: { sx: 0, yw: '  ' } }] });
  assert.equal(store.get('scores', 1).subs.sx.s, 0);
  assert.equal(store.get('scores', 1).subs.yw.s, null);
});
test('重名导入不猜测学生；唯一学号可以匹配', () => {
  assert.equal(call('POST', '/api/exams/1/scores/import', { text: '姓名,数学\n同名,88' }).saved, 0);
  assert.equal(store.get('scores', 1).subs.sx.s, 61);
  assert.equal(call('POST', '/api/exams/1/scores/import', { text: '姓名,学号,数学\n同名,002,88' }).saved, 1);
  assert.equal(store.get('scores', 2).subs.sx.s, 88);
});
test('部分科目导入保留其他科目', () => {
  call('POST', '/api/exams/1/scores/import', { text: '学号,数学\n001,88' });
  assert.equal(store.get('scores', 1).subs.sx.s, 88);
  assert.equal(store.get('scores', 1).subs.yw.s, 70);
});
test('重复学号、姓名与学号不符时不猜测匹配', () => {
  store.update('students', 2, { sno: '001' });
  assert.equal(call('POST', '/api/exams/1/scores/import', { text: '学号,数学\n001,88' }).saved, 0);
  assert.equal(call('POST', '/api/exams/1/scores/import', { text: '姓名,学号,数学\n错误姓名,003,88' }).saved, 0);
});
test('无表头时支持学号和科目顺序', () => {
  assert.equal(call('POST', '/api/exams/1/scores/import', { text: '001,88,89' }).saved, 1);
  assert.equal(store.get('scores', 1).subs.yw.s, 89);
});
test('修改密码保留当前会话并撤销其他设备会话', () => {
  store.update('users', 1, auth.hashPassword('test-old-password'));
  const current = auth.createSession(1); auth.createSession(1);
  const route = api.routes.find((r) => r.pattern === '/api/auth/change-password');
  route.handler({ user: store.get('users', 1), token: current, body: { oldPassword: 'test-old-password', newPassword: 'test-new-password' } });
  assert.deepEqual(store.all('sessions').map((s) => s.token), [current]);
});
test('导入后段无效分数不会写入前段数据', () => {
  assert.throws(() => call('POST', '/api/exams/1/scores/import', { text: '学号,数学\n001,88\n002,101' }), { status: 400 });
  assert.equal(store.get('scores', 1).subs.sx.s, 61);
});
test('学生与教师开放注册入口保持关闭，账号由后台发放', () => {
  assert.equal(api.routes.some(r => /\/auth\/register\//.test(r.pattern)), false);
});
test('畸形 Cookie 不导致异常', () => {
  assert.equal(auth.currentUser({ headers: { cookie: 'gmsid=%ZZ' } }), null);
});
test('异步密码校验正确，并列排名为 1,2,2,4', async () => {
  const p = auth.hashPassword('test-password');
  assert.equal(await auth.verifyPasswordAsync('test-password', p.salt, p.hash), true);
  assert.equal(await auth.verifyPasswordAsync('wrong', p.salt, p.hash), false);
  assert.deepEqual([...rank.assignRanks([90, 80, 80, 70].map((value, key) => ({ key, value }))).values()], [1, 2, 2, 4]);
});
test('备份失败阻止删除与恢复', () => {
  const original = store.snapshot; store.snapshot = () => null;
  try {
    assert.throws(() => call('POST', '/api/classes/1/delete'), { status: 503 });
    assert.throws(() => call('POST', '/api/exams/1/delete'), { status: 503 });
    assert.throws(() => call('POST', '/api/restore', { db: fixture() }), { status: 503 });
    assert.equal(store.all('students').length, 3);
  } finally { store.snapshot = original; }
});
test('滚动备份清理保留手工备份和操作前快照', () => {
  fs.mkdirSync(store.BACKUP_DIR, { recursive: true });
  for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(store.BACKUP_DIR, 'auto-test-' + i + '.json'), '{}');
  fs.writeFileSync(path.join(store.BACKUP_DIR, 'manual-test.json'), '{}');
  store.pruneBackups();
  assert.ok(fs.existsSync(path.join(store.BACKUP_DIR, 'manual-test.json')));
  assert.ok(store.listBackups().filter((b) => b.kind === 'rolling').length <= 15);
});
test('损坏数据库不会被静默初始化覆盖', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-broken-'));
  const file = path.join(dir, 'db.json'); fs.writeFileSync(file, '{broken');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATA_DIR: dir, PORT: '0' }, stdio: 'ignore' });
    child.on('error', reject);
    child.on('exit', (code) => { try { assert.notEqual(code, 0); assert.equal(fs.readFileSync(file, 'utf8'), '{broken'); resolve(); } catch (e) { reject(e); } });
  });
});

function rawRequest(port, target, headers = {}, method = 'GET', body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: target, method, headers }, (res) => {
      const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject); req.end(body);
  });
}
test('HTTP 集成：压缩、缓存、异常路径、备份访问、CSRF、请求大小和限流', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-http-'));
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(fixture()));
  const probe = http.createServer(); await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port; await new Promise((r) => probe.close(r));
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATA_DIR: dir, HOST: '127.0.0.1', PORT: String(port) }, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error('startup timeout')), 10000); child.stdout.on('data', () => { clearTimeout(timeout); resolve(); }); child.once('error', reject); });
  try {
    const js = await rawRequest(port, '/js/app.js', { 'Accept-Encoding': 'gzip' });
    assert.equal(js.status, 200); assert.equal(js.headers['content-encoding'], 'gzip');
    assert.ok(js.body.length < fs.statSync(path.join(__dirname, '../public/js/app.js')).size / 2);
    assert.equal((await rawRequest(port, '/js/app.js', { 'If-None-Match': js.headers.etag })).status, 304);
    assert.equal((await rawRequest(port, '/js/app.js', {}, 'HEAD')).body.length, 0);
    assert.equal((await rawRequest(port, '/js/app.js', { 'Accept-Encoding': 'gzip;q=0' })).headers['content-encoding'], undefined);
    assert.equal((await rawRequest(port, '/%ZZ')).status, 400);
    assert.equal((await rawRequest(port, '/js/app.js.bak-20261013102914')).status, 404);
    assert.equal((await rawRequest(port, '/%2e%2e/server.js')).status, 403);
    assert.equal((await rawRequest(port, '/api/auth/me', { Cookie: 'gmsid=%ZZ' })).status, 200);
    assert.equal((await rawRequest(port, '/api/auth/login', { Origin: 'https://untrusted.example' }, 'POST', '{}')).status, 403);
    assert.equal((await rawRequest(port, '/api/auth/login', { 'Content-Type': 'application/json' }, 'POST', '{')).status, 400);
    assert.equal((await rawRequest(port, '/api/auth/login', { 'Content-Type': 'application/json' }, 'POST', 'null')).status, 400);
    assert.equal((await rawRequest(port, '/api/unknown', { 'Content-Type': 'application/json' }, 'POST', 'x'.repeat(12 * 1024 * 1024 + 1))).status, 413);
    let last;
    for (let i = 0; i < 31; i++) last = await rawRequest(port, '/api/auth/login', { 'Content-Type': 'application/json' }, 'POST', '{}');
    assert.equal(last.status, 429);
    assert.equal((await rawRequest(port, '/api/auth/login', { 'Content-Type': 'application/json', 'X-Real-IP': '198.51.100.7' }, 'POST', '{}')).status, 400);
    assert.equal((await rawRequest(port, '/')).status, 200);
  } finally { child.kill(); await new Promise((r) => child.once('exit', r)); }
});

test('未配置 Turnstile 时配置接口返回 enabled:false 且登录不受影响', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-cap0-'));
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(fixture()));
  const probe = http.createServer(); await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port; await new Promise((r) => probe.close(r));
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATA_DIR: dir, HOST: '127.0.0.1', PORT: String(port) }, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error('startup timeout')), 10000); child.stdout.on('data', () => { clearTimeout(timeout); resolve(); }); child.once('error', reject); });
  try {
    const cfgRes = await rawRequest(port, '/api/captcha-config');
    assert.equal(cfgRes.status, 200);
    const cfg = JSON.parse(cfgRes.body.toString('utf8'));
    assert.equal(cfg.enabled, false);
    assert.equal(cfg.siteKey, '');
    assert.doesNotMatch((await rawRequest(port, '/')).headers['content-security-policy'], /challenges\.cloudflare\.com/);
  } finally { child.kill(); await new Promise((r) => child.once('exit', r)); }
});

test('开启 Turnstile 后：配置接口下发 siteKey，登录缺 token 返回 400', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-cap-'));
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(fixture()));
  const probe = http.createServer(); await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port; await new Promise((r) => probe.close(r));
  const env = { ...process.env, DATA_DIR: dir, HOST: '127.0.0.1', PORT: String(port),
    CF_TURNSTILE_SITEKEY: '0x4AAAA-site-key', CF_TURNSTILE_SECRETKEY: '0x4AAA-secret-key' };
  const child = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((resolve, reject) => { const timeout = setTimeout(() => reject(new Error('startup timeout')), 10000); child.stdout.on('data', () => { clearTimeout(timeout); resolve(); }); child.once('error', reject); });
  try {
    const cfgRes = await rawRequest(port, '/api/captcha-config');
    assert.equal(cfgRes.status, 200);
    const cfg = JSON.parse(cfgRes.body.toString('utf8'));
    assert.deepEqual(cfg, { enabled: true, siteKey: '0x4AAAA-site-key' });
    const policy = (await rawRequest(port, '/')).headers['content-security-policy'];
    assert.match(policy, /script-src 'self' https:\/\/challenges\.cloudflare\.com;/);
    assert.match(policy, /frame-src 'self' https:\/\/challenges\.cloudflare\.com;/);
    const noToken = await rawRequest(port, '/api/auth/login', { 'Content-Type': 'application/json' }, 'POST', JSON.stringify({ username: 'someone', password: 'whatever' }));
    assert.equal(noToken.status, 400);
    assert.equal(JSON.parse(noToken.body.toString('utf8')).error, '请先完成人机验证');
  } finally { child.kill(); await new Promise((r) => child.once('exit', r)); }
});

test('Turnstile 在核对密码前拒绝无效或重复票据，验证成功后才登录', async (t) => {
  const keys = ['CF_TURNSTILE_SITEKEY', 'CF_TURNSTILE_SECRETKEY'];
  const previous = keys.map((key) => process.env[key]);
  keys.forEach((key, index) => { process.env[key] = ['test-site', 'test-secret'][index]; });
  t.after(() => keys.forEach((key, index) => {
    if (previous[index] === undefined) delete process.env[key];
    else process.env[key] = previous[index];
  }));

  store.update('users', admin.id, auth.hashPassword('test-password'));
  const used = new Set();
  const siteverify = t.mock.method(globalThis, 'fetch', async (url, { method, body }) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(method, 'POST');
    assert.equal(body.get('secret'), 'test-secret');
    const token = body.get('response');
    if (token === 'outage') throw new Error('Network unavailable');
    if (used.has(token)) return Response.json({ success: false, 'error-codes': ['timeout-or-duplicate'] });
    used.add(token);
    return Response.json({ success: token === 'valid-token', 'error-codes': [] });
  });

  const login = (captchaToken) => call('POST', '/api/auth/login', {
    username: admin.username, password: 'test-password', captchaToken,
  });
  await assert.rejects(() => login('x'.repeat(2049)), { status: 400 });
  assert.equal(siteverify.mock.callCount(), 0);
  await assert.rejects(() => login('invalid-token'), { status: 400 });
  await assert.rejects(() => login('outage'), { status: 503, message: /Siteverify: transport after \d+ms/ });
  const result = await login('valid-token');
  assert.equal(result.user.username, admin.username);
  assert.ok(result.token);
  await assert.rejects(() => login('valid-token'), { status: 400 });
});
