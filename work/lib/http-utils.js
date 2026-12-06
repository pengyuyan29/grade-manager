'use strict';
const fs = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const net = require('net');
const { promisify } = require('util');
const gzip = promisify(zlib.gzip);
const cache = new Map();
const attempts = new Map();
const WINDOW_MS = 60000;
function error(status, message) { return Object.assign(new Error(message), { status }); }

function normalizeIp(value) {
  const ip = String(value || '').trim();
  if (!ip) return '';
  const mapped = /^::ffff:/i.test(ip) ? ip.slice(7) : ip;
  return net.isIP(mapped) ? mapped : '';
}

/** 仅在本机反向代理后信任 X-Real-IP，避免客户端伪造来源 IP。 */
function getClientIp(req) {
  const remote = normalizeIp(req && req.socket && req.socket.remoteAddress) || 'unknown';
  if (remote !== '127.0.0.1' && remote !== '::1') return remote;
  return normalizeIp(req.headers && req.headers['x-real-ip']) || remote;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0, failed = false;
    const chunks = [];
    const fail = (e) => { if (!failed) { failed = true; reject(e); } };
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > 12 * 1024 * 1024) { fail(error(413, '请求内容超过 12 MB 限制')); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (failed) return;
      if (!size) { resolve({}); return; }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!(req.headers['content-type'] || '').includes('application/json')) { resolve({ text: raw }); return; }
      try {
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
        resolve(data);
      } catch (e) { fail(error(400, '请求 JSON 格式不正确')); }
    });
    req.on('aborted', () => fail(error(400, '请求已中断')));
    req.on('error', () => fail(error(400, '请求读取失败')));
  });
}

/** 读取原始二进制请求体（图片/压缩包上传）。 */
function readRawBody(req, limit = 80 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0, failed = false;
    const chunks = [];
    const fail = (e) => { if (!failed) { failed = true; reject(e); } };
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) { fail(error(413, '上传内容超过大小限制')); return; }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on('aborted', () => fail(error(400, '上传已中断')));
    req.on('error', () => fail(error(400, '上传读取失败')));
  });
}

function guardRequest(req, pathname) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (req.headers['sec-fetch-site'] === 'cross-site') throw error(403, '不允许跨站请求');
    const origin = req.headers.origin;
    if (origin) {
      let host;
      try { host = new URL(origin).host; } catch (e) { throw error(403, '请求来源无效'); }
      if (host !== req.headers.host) throw error(403, '不允许跨站请求');
    }
  }
  if (req.method !== 'POST' || !/^\/api\/auth\/(login|register\/)/.test(pathname)) return;
  const now = Date.now();
  for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
  const key = getClientIp(req);
  let value = attempts.get(key);
  if (!value) {
    if (attempts.size >= 10000) throw error(429, '登录请求繁忙，请稍后重试');
    value = { count: 0, until: now + WINDOW_MS };
    attempts.set(key, value);
  }
  if (++value.count > 30) throw error(429, '登录或注册过于频繁，请一分钟后重试');
}

function acceptsGzip(header) {
  return String(header || '').split(',').some((part) => {
    const [name, ...params] = part.trim().split(';');
    if (name.toLowerCase() !== 'gzip') return false;
    const q = params.find((p) => p.trim().startsWith('q='));
    return !q || Number(q.trim().slice(2)) > 0;
  });
}

async function serveStatic(req, res, pathname, publicDir, mime, options = {}) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch (e) { throw error(400, '请求路径编码不正确'); }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').some((part) => part.startsWith('.'))) throw error(403, 'Forbidden');
  let file = path.resolve(publicDir, '.' + (decoded === '/' ? '/index.html' : decoded));
  if (!file.startsWith(publicDir + path.sep)) throw error(403, 'Forbidden');
  let st;
  try { st = await fs.stat(file); if (!st.isFile()) throw new Error(); }
  catch (e) {
    if (path.extname(decoded)) throw error(404, '静态文件不存在');
    file = path.join(publicDir, 'index.html');
    st = await fs.stat(file);
  }
  const ext = path.extname(file).toLowerCase();
  if (!mime[ext]) throw error(404, '静态文件不存在');
  const real = await fs.realpath(file);
  const realRoot = await fs.realpath(publicDir);
  const relativeReal = path.relative(realRoot, real);
  if (relativeReal === '..' || relativeReal.startsWith('..' + path.sep) || path.isAbsolute(relativeReal)) throw error(403, 'Forbidden');
  const tag = 'W/"' + st.size.toString(16) + '-' + st.mtimeMs.toString(16) + '"';
  const headers = { 'Content-Type': mime[ext], 'Cache-Control': 'public, max-age=0, must-revalidate', ETag: tag, Vary: 'Accept-Encoding' };
  if (options.private) headers['Cache-Control'] = 'private, no-store';
  if (String(req.headers['if-none-match'] || '').split(',').map((v) => v.trim()).includes(tag)) {
    res.writeHead(304, headers); res.end(); return;
  }
  let item = cache.get(file);
  if (!item || item.tag !== tag) {
    const raw = await fs.readFile(file);
    item = { tag, raw, zipped: /\.(html|css|m?js|json|svg|txt|csv)$/.test(ext) && raw.length > 1024 ? await gzip(raw) : null };
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(file, item);
  }
  const compress = item.zipped && acceptsGzip(req.headers['accept-encoding']);
  const body = compress ? item.zipped : item.raw;
  if (compress) headers['Content-Encoding'] = 'gzip';
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

module.exports = { readBody, readRawBody, guardRequest, serveStatic, getClientIp };
