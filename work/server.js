'use strict';
/**
 * 成绩管理系统 · HTTP 服务入口
 * 纯 Node 内置模块实现，无第三方依赖。
 * 监听 PORT（默认 3000），绑定 0.0.0.0。
 */
const http = require('http');
const path = require('path');
const url = require('url');
const httpUtils = require('./lib/http-utils');

const store = require('./lib/store');
const auth = require('./lib/auth');
const seed = require('./lib/seed');
const api = require('./lib/api');
const paperAccess = require('./lib/paper-access');
const captcha = require('./lib/captcha');
const appRelease = require('./lib/app-release');

seed.bootstrap();
auth.purgeExpired();
store.startAutoBackup();

const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const TURNSTILE_SOURCE = captcha.enabled() ? ` ${captcha.ORIGIN}` : '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const readBody = httpUtils.readBody;
function serveStatic(req, res, pathname) {
  return httpUtils.serveStatic(req, res, pathname, PUBLIC_DIR, MIME);
}

/* 试卷图片（答题卡扫描件）静态目录：data/papers，前缀 /paper-files/ */
const PAPERS_DIR = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'papers');
function servePaperFiles(req, res, pathname) {
  const user = auth.currentUser(req);
  if (!user) { sendJson(res, 401, { error: '请先登录' }); return Promise.resolve(); }
  try {
    if (user.must_change_password) { const e = new Error('请先修改初始密码'); e.status = 403; throw e; }
    const match = decodeURIComponent(pathname).match(/^\/paper-files\/(\d+)\/([a-z0-9_]+\.(?:png|jpe?g))$/i);
    if (!match) { const e = new Error('图片不存在'); e.status = 404; throw e; }
    const paper = paperAccess.requirePaper(user, match[1]);
    if (!paperAccess.canImage(user, paper, match[2])) { const e = new Error('你无权访问该答题卡'); e.status = 403; throw e; }
    return httpUtils.serveStatic(req, res, '/' + match[1] + '/' + match[2], PAPERS_DIR, MIME, { private: true });
  } catch (e) { return Promise.reject(e); }
}

const RANK = { null: 0, any: 1, teacher: 2, admin: 3 };

/* 这些路径的 POST 请求体是二进制（图片/压缩包），不走 JSON 解析 */
const RAW_BODY_RE = /^\/api\/papers\/\d+\/images$/;

async function handleApi(req, res, pathname, query) {
  const isRaw = req.method === 'POST' && RAW_BODY_RE.test(pathname);
  const body = isRaw
    ? await httpUtils.readRawBody(req)
    : ((req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') ? await readBody(req) : {});
  const user = auth.currentUser(req);
  const token = auth.requestToken(req);

  let route = null;
  let params = null;
  for (const r of api.routes) {
    if (r.method !== req.method) continue;
    const m = r.re.exec(pathname);
    if (m) { route = r; params = m.slice(1).map((x) => x); break; }
  }
  if (!route) { sendJson(res, 404, { error: '接口不存在' }); return; }

  const need = RANK[route.role === undefined ? 'any' : route.role] || 0;
  if (need > 0 && !user) { sendJson(res, 401, { error: '请先登录' }); return; }
  if (need === RANK.admin && !auth.isAdmin(user)) { sendJson(res, 403, { error: '需要管理员权限' }); return; }
  if (need === RANK.teacher && !auth.isTeacher(user)) { sendJson(res, 403, { error: '需要教师权限' }); return; }
  if (user && user.must_change_password && !['/api/auth/me', '/api/auth/logout', '/api/auth/change-password'].includes(pathname)) {
    sendJson(res, 403, { error: '请先修改初始密码', code: 'PASSWORD_CHANGE_REQUIRED' }); return;
  }

  try {
    const ctx = { req, res, user, token, params: params || [], query, body };
    const data = await route.handler(ctx);
    if (pathname === '/api/auth/login' || pathname.indexOf('/register/') >= 0) {
      if (data && data.token) res.setHeader('Set-Cookie', auth.setCookieHeader(data.token, auth.SESSION_DAYS * 86400));
    }
    if (pathname === '/api/auth/logout') res.setHeader('Set-Cookie', auth.clearCookieHeader());
    sendJson(res, 200, data === undefined ? { ok: true } : data);
  } catch (e) {
    const status = e && e.status ? e.status : 500;
    if (status >= 500) console.error('[api] ' + pathname, e);
    sendJson(res, status, { error: status < 500 && e.message ? e.message : '服务器内部错误' });
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self'${TURNSTILE_SOURCE}; frame-src 'self'${TURNSTILE_SOURCE}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'`);
  let parsed;
  try {
    parsed = url.parse(req.url, true);
    httpUtils.guardRequest(req, parsed.pathname || '/');
  } catch (e) { sendJson(res, e.status || 400, { error: e.message || '请求格式不正确' }); return; }
  const pathname = parsed.pathname || '/';
  if (pathname === '/paper-files' || pathname.indexOf('/paper-files/') === 0) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('Method Not Allowed'); return; }
    servePaperFiles(req, res, pathname).catch((e) => {
      if (!res.destroyed && !res.headersSent) sendJson(res, e.status || 500, { error: e.status ? e.message : '服务器内部错误' });
    });
    return;
  }
  if (pathname.indexOf('/api/') === 0) {
    handleApi(req, res, pathname, parsed.query).catch((e) => {
      console.error('[api] 未捕获异常', e);
      if (!res.destroyed && !res.headersSent) sendJson(res, e.status || 500, { error: e.status && e.status < 500 ? e.message : '服务器内部错误' });
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('Method Not Allowed'); return; }
  if (pathname === '/app' || pathname === '/app/' || pathname === '/download' || pathname === '/download/') {
    serveStatic(req, res, '/app.html').catch((e) => {
      if (!res.destroyed && !res.headersSent) sendJson(res, e.status || 500, { error: e.status ? e.message : '服务器内部错误' });
    });
    return;
  }
  const apkMatch = pathname.match(/^\/downloads\/([^/]+\.apk)$/);
  if (apkMatch) {
    Promise.resolve(appRelease.streamApk(req, res, decodeURIComponent(apkMatch[1]))).catch((e) => {
      if (!res.destroyed && !res.headersSent) sendJson(res, e.status || 500, { error: e.status ? e.message : '安装包下载失败' });
    });
    return;
  }
  serveStatic(req, res, pathname).catch((e) => {
    if (!res.destroyed && !res.headersSent) sendJson(res, e.status || 500, { error: e.status ? e.message : '服务器内部错误' });
  });
});

server.requestTimeout = 30000;
server.headersTimeout = 15000;

server.listen(PORT, HOST, () => {
  console.log('成绩管理系统已启动: http://' + HOST + ':' + PORT);
  console.log('数据目录: ' + store.DATA_DIR);
  appRelease.warmApkFromGitHub();
});

/* 每小时清理过期会话，降低 sessions 集合膨胀与旧 token 残留风险 */
setInterval(() => { try { auth.purgeExpired(); store.save(); } catch (e) { /* ignore */ } }, 3600000).unref();

/* ---- 兜底落盘：保证进程退出/异常时最近写入不丢 ---- */
let exiting = false;
function flushAndExit(code) {
  if (exiting) return;
  exiting = true;
  try { store.saveSync(); } catch (e) { console.error('[store] 退出前落盘失败', e.message); }
  process.exit(code);
}

process.on('SIGTERM', () => flushAndExit(0));
process.on('SIGINT', () => flushAndExit(0));
process.on('SIGHUP', () => flushAndExit(0));

process.on('uncaughtException', (err) => {
  console.error('[fatal] 未捕获异常', err);
  flushAndExit(1);
});

process.on('unhandledRejection', (reason) => {
  // 未处理的 Promise 拒绝不致命，但同样先把数据落盘，避免延迟写入丢失
  console.error('[fatal] 未处理的 Promise 拒绝', reason);
  try { store.saveSync(); } catch (e) { /* ignore */ }
});

process.on('exit', () => {
  try { store.saveSync(); } catch (e) { /* ignore */ }
});
