'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

const appRelease = require('../lib/app-release');
const githubRelease = require('../lib/github-release');

test('默认版本元数据返回与当前发布清单一致的正式版信息与双源下载路径', () => {
  const prev = process.env.DATA_DIR;
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-rel-empty-'));
  process.env.DATA_DIR = emptyDir;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    const info = appRelease.getLatestRelease();
    assert.equal(info.platform, 'android');
    assert.equal(info.versionName, pkg.version);
    assert.ok(Number.isInteger(info.versionCode) && info.versionCode >= 120);
    assert.equal(info.downloadUrl, `/downloads/gradebook-${pkg.version}.apk`);
    assert.ok(info.fallbackDownloadUrl.includes(`releases/download/v${pkg.version}/gradebook-${pkg.version}.apk`));
    assert.equal(info.pageUrl, '/app.html');
    assert.ok(info.highlights.length >= 3);
    assert.ok(info.changelog.length >= 3);
  } finally {
    if (prev === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prev;
    fs.rmSync(emptyDir, { recursive: true, force: true });
  }
});

test('DATA_DIR/downloads 热更新覆盖元数据并支持完整/断点续传下载与路径防护', async () => {
  const prev = process.env.DATA_DIR;
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-rel-data-'));
  const dlDir = path.join(tmpData, 'downloads');
  fs.mkdirSync(dlDir, { recursive: true });
  const fakeApk = Buffer.from('PK\x03\x04GRADEBOOK-TEST-APK-PAYLOAD-1234567890');
  fs.writeFileSync(path.join(dlDir, 'gradebook-9.9.9.apk'), fakeApk);
  fs.writeFileSync(
    path.join(dlDir, 'android-latest.json'),
    JSON.stringify({
      versionName: '9.9.9',
      versionCode: 999,
      forceUpdate: true,
      fileName: 'gradebook-9.9.9.apk',
      downloadUrl: '/downloads/gradebook-9.9.9.apk',
      changelog: ['测试热更新'],
    }),
  );
  process.env.DATA_DIR = tmpData;

  const srv = http.createServer((req, res) => {
    const name = decodeURIComponent((req.url || '').replace(/^\/downloads\//, ''));
    Promise.resolve(appRelease.streamApk(req, res, name)).catch(() => {
      if (!res.headersSent) { res.writeHead(500); res.end(); }
    });
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;

  try {
    const info = appRelease.getLatestRelease();
    assert.equal(info.versionName, '9.9.9');
    assert.equal(info.versionCode, 999);
    assert.equal(info.forceUpdate, true);
    assert.equal(info.localAvailable, true);
    assert.equal(info.available, true);
    assert.equal(info.sizeBytes, fakeApk.length);

    // 完整下载（优先本机服务器）
    const fullRes = await fetch(`http://127.0.0.1:${port}/downloads/latest.apk`);
    assert.equal(fullRes.status, 200);
    assert.equal(fullRes.headers.get('content-type'), 'application/vnd.android.package-archive');
    assert.equal(fullRes.headers.get('x-download-source'), 'local-server');
    const fullBuf = Buffer.from(await fullRes.arrayBuffer());
    assert.deepEqual(fullBuf, fakeApk);

    // Range 断点续传
    const partRes = await fetch(`http://127.0.0.1:${port}/downloads/gradebook-9.9.9.apk`, {
      headers: { Range: 'bytes=0-9' },
    });
    assert.equal(partRes.status, 206);
    assert.equal(partRes.headers.get('content-range'), `bytes 0-9/${fakeApk.length}`);
    const partBuf = Buffer.from(await partRes.arrayBuffer());
    assert.deepEqual(partBuf, fakeApk.subarray(0, 10));

    // 路径穿越拒绝
    const badRes = await fetch(`http://127.0.0.1:${port}/downloads/..%2Fsecret.apk`);
    assert.equal(badRes.status, 404);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    if (prev === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prev;
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});

test('本机缺失 APK 时自动 302 回退至 GitHub Release，并支持自动同步缓存到本机', async () => {
  const prevData = process.env.DATA_DIR;
  const prevApiBase = process.env.GITHUB_API_BASE;
  const prevRepo = process.env.GITHUB_REPO;
  const prevAutoSync = process.env.AUTO_SYNC_APK;

  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'grade-gh-sync-'));
  const fakeApk = Buffer.from('PK\x03\x04GITHUB-RELEASE-APK-V130-CONTENT');
  const sha = crypto.createHash('sha256').update(fakeApk).digest('hex').toUpperCase();

  const mockGh = http.createServer((req, res) => {
    const port = mockGh.address().port;
    if (req.url === '/repos/demo/grade-manager/releases/latest') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        tag_name: 'v1.3.0',
        published_at: '2026-12-20T08:00:00Z',
        html_url: 'https://github.com/demo/grade-manager/releases/tag/v1.3.0',
        body: `- 新增 GitHub 自动同步\nversionCode: 130\nSHA-256: ${sha}`,
        assets: [
          {
            name: 'fixture-gradebook-1.3.0.apk',
            browser_download_url: `http://127.0.0.1:${port}/assets/fixture-gradebook-1.3.0.apk`,
            size: fakeApk.length,
          },
        ],
      }));
      return;
    }
    if (req.url === '/assets/fixture-gradebook-1.3.0.apk') {
      res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': fakeApk.length });
      res.end(fakeApk);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => mockGh.listen(0, '127.0.0.1', resolve));
  const ghPort = mockGh.address().port;

  process.env.DATA_DIR = tmpData;
  process.env.GITHUB_API_BASE = `http://127.0.0.1:${ghPort}`;
  process.env.GITHUB_REPO = 'demo/grade-manager';
  process.env.AUTO_SYNC_APK = 'false';
  githubRelease.resetCacheForTest();

  const dlSrv = http.createServer((req, res) => {
    const name = decodeURIComponent((req.url || '').replace(/^\/downloads\//, ''));
    Promise.resolve(appRelease.streamApk(req, res, name)).catch(() => {
      if (!res.headersSent) { res.writeHead(500); res.end(); }
    });
  });
  await new Promise((resolve) => dlSrv.listen(0, '127.0.0.1', resolve));
  const dlPort = dlSrv.address().port;

  try {
    // 1. 本机没有 fixture-gradebook-1.3.0.apk，返回 302 回退到 GitHub Release 资产地址
    const redirectRes = await fetch(`http://127.0.0.1:${dlPort}/downloads/fixture-gradebook-1.3.0.apk`, { redirect: 'manual' });
    await redirectRes.body?.cancel();
    assert.equal(redirectRes.status, 302);
    assert.equal(redirectRes.headers.get('x-download-source'), 'github-fallback');
    assert.equal(redirectRes.headers.get('location'), `http://127.0.0.1:${ghPort}/assets/fixture-gradebook-1.3.0.apk`);

    // 2. 执行同步从 GitHub 拉取并校验 SHA-256 落盘到 DATA_DIR/downloads
    const syncRes = await githubRelease.syncApkFromGitHub({ force: true, throwOnError: true });
    assert.equal(syncRes.synced, true);
    assert.equal(syncRes.manifest.versionName, '1.3.0');
    assert.equal(syncRes.manifest.sha256, sha);

    // 3. 再次下载时改为由本机服务器直接 200 输出
    const localRes = await fetch(`http://127.0.0.1:${dlPort}/downloads/fixture-gradebook-1.3.0.apk`, { redirect: 'manual' });
    assert.equal(localRes.status, 200);
    assert.equal(localRes.headers.get('x-download-source'), 'local-server');
    assert.deepEqual(Buffer.from(await localRes.arrayBuffer()), fakeApk);
  } finally {
    await new Promise((resolve) => dlSrv.close(resolve));
    await new Promise((resolve) => mockGh.close(resolve));
    if (prevData === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prevData;
    if (prevApiBase === undefined) delete process.env.GITHUB_API_BASE; else process.env.GITHUB_API_BASE = prevApiBase;
    if (prevRepo === undefined) delete process.env.GITHUB_REPO; else process.env.GITHUB_REPO = prevRepo;
    if (prevAutoSync === undefined) delete process.env.AUTO_SYNC_APK; else process.env.AUTO_SYNC_APK = prevAutoSync;
    githubRelease.resetCacheForTest();
    fs.rmSync(tmpData, { recursive: true, force: true });
  }
});
