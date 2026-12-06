'use strict';
/**
 * 移动端（Android）版本元数据与双源 APK 分发（自建服务器优先，失败自动回退 GitHub Release）。
 *
 * 查找顺序：
 *   1. DATA_DIR/downloads/<fileName>（本机热更新/自动从 GitHub 同步缓存）
 *   2. public/downloads/<fileName>
 *   3. <repo>/dist/android/<fileName>（本地开发/单机直出）
 *   4. 若本机均无安装包且已配置 GitHub 开源仓库，自动 302 回退至 GitHub Release 下载，
 *      同时在后台异步将 APK 拉取到 DATA_DIR/downloads，后续访客直接享受本机高速下载。
 */
const fs = require('fs');
const path = require('path');
const github = require('./github-release');

const WORK_DIR = path.resolve(__dirname, '..');
const PUBLIC_DOWNLOADS_DIR = path.join(WORK_DIR, 'public', 'downloads');
const DIST_ANDROID_DIR = path.resolve(WORK_DIR, '..', 'dist', 'android');
const SAFE_APK_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.apk$/;

let lastAutoSyncAttempt = 0;
const AUTO_SYNC_COOLDOWN_MS = 15 * 60 * 1000;

function dataDownloadsDir() {
  return path.join(process.env.DATA_DIR || path.join(WORK_DIR, 'data'), 'downloads');
}

function searchDirs() {
  return [dataDownloadsDir(), PUBLIC_DOWNLOADS_DIR, DIST_ANDROID_DIR];
}

function readJsonIfExists(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function resolveApkFile(fileName) {
  if (!fileName || !SAFE_APK_RE.test(fileName)) return null;
  for (const dir of searchDirs()) {
    const root = path.resolve(dir);
    const full = path.resolve(root, fileName);
    if (!full.startsWith(root + path.sep)) continue;
    try {
      const st = fs.statSync(full);
      if (st.isFile()) return { filePath: full, stat: st };
    } catch (e) { /* try next dir */ }
  }
  return null;
}

function normalizeStringList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((item) => String(item || '').trim()).filter(Boolean);
}

function autoSyncEnabled() {
  if (process.env.AUTO_SYNC_APK === 'false' || process.env.AUTO_SYNC_APK === '0') return false;
  if (process.env.NODE_ENV === 'test') return false;
  return Boolean(github.getGithubRepo());
}

function scheduleBackgroundSync() {
  if (!autoSyncEnabled()) return;
  const now = Date.now();
  if (now - lastAutoSyncAttempt < AUTO_SYNC_COOLDOWN_MS) return;
  lastAutoSyncAttempt = now;
  github.syncApkFromGitHub({ force: false }).catch(() => { /* 后台静默同步失败不阻断请求 */ });
}

function getLatestRelease() {
  const fromData = readJsonIfExists(path.join(dataDownloadsDir(), 'android-latest.json'));
  const fromPublic = readJsonIfExists(path.join(PUBLIC_DOWNLOADS_DIR, 'android-latest.json'));
  const raw = fromData || fromPublic || {};

  const versionName = String(raw.versionName || '1.2.0').trim();
  const versionCode = Number.isInteger(Number(raw.versionCode)) && Number(raw.versionCode) > 0
    ? Number(raw.versionCode)
    : 120;
  const minSupportedCode = Number.isInteger(Number(raw.minSupportedCode)) && Number(raw.minSupportedCode) > 0
    ? Number(raw.minSupportedCode)
    : 1;
  const fileName = SAFE_APK_RE.test(String(raw.fileName || '').trim())
    ? String(raw.fileName).trim()
    : `gradebook-${versionName}.apk`;
  const resolved = resolveApkFile(fileName);
  const configuredSize = Number(raw.sizeBytes);
  const sizeBytes = resolved
    ? resolved.stat.size
    : (Number.isFinite(configuredSize) && configuredSize > 0 ? configuredSize : 0);

  const repo = github.getGithubRepo();
  const defaultFallback = repo
    ? `https://github.com/${repo}/releases/download/v${versionName}/${fileName}`
    : '';
  const fallbackDownloadUrl = String(raw.fallbackDownloadUrl || defaultFallback).trim();
  const githubReleaseUrl = String(raw.githubReleaseUrl || (repo ? `https://github.com/${repo}/releases/latest` : '')).trim();

  return {
    platform: 'android',
    appName: String(raw.appName || '成绩册').trim(),
    versionName,
    versionCode,
    minSupportedCode,
    forceUpdate: !!raw.forceUpdate,
    releasedAt: String(raw.releasedAt || '').trim(),
    fileName,
    downloadUrl: String(raw.downloadUrl || `/downloads/${fileName}`).trim(),
    fallbackDownloadUrl,
    githubRepo: repo,
    githubReleaseUrl,
    pageUrl: String(raw.pageUrl || '/app.html').trim(),
    sha256: String(raw.sha256 || '').trim().toUpperCase(),
    sizeBytes,
    minAndroid: String(raw.minAndroid || 'Android 8.0+').trim(),
    highlights: normalizeStringList(raw.highlights),
    changelog: normalizeStringList(raw.changelog),
    localAvailable: !!resolved,
    available: !!resolved || Boolean(fallbackDownloadUrl),
  };
}

/**
 * 综合本机元数据与 GitHub 最新 Release（优先展示更高版本，同时保留自服直连 + GitHub 兜底地址）。
 */
async function getLatestReleaseAsync(opts = {}) {
  const local = getLatestRelease();
  if (opts.skipGitHub || !github.getGithubRepo()) return local;

  const remote = await github.fetchLatestRelease({ force: !!opts.force });
  if (!remote || !remote.apk) {
    if (!local.localAvailable) scheduleBackgroundSync();
    return local;
  }

  const remoteIsNewer = remote.versionCode > local.versionCode
    || (remote.versionCode === local.versionCode && github.compareSemver(remote.versionName, local.versionName) > 0);

  if (remoteIsNewer) {
    const localFile = resolveApkFile(remote.apk.fileName);
    if (!localFile) scheduleBackgroundSync();
    return {
      ...local,
      versionName: remote.versionName,
      versionCode: remote.versionCode,
      releasedAt: remote.releasedAt || local.releasedAt,
      fileName: remote.apk.fileName,
      downloadUrl: `/downloads/${remote.apk.fileName}`,
      fallbackDownloadUrl: remote.apk.downloadUrl,
      githubReleaseUrl: remote.htmlUrl,
      sha256: remote.sha256 || '',
      sizeBytes: localFile ? localFile.stat.size : (remote.apk.sizeBytes || local.sizeBytes),
      changelog: remote.changelog.length ? remote.changelog : local.changelog,
      localAvailable: !!localFile,
      available: !!localFile || Boolean(remote.apk.downloadUrl),
    };
  }

  if (!local.localAvailable) scheduleBackgroundSync();
  return {
    ...local,
    fallbackDownloadUrl: remote.apk.downloadUrl || local.fallbackDownloadUrl,
    githubReleaseUrl: remote.htmlUrl || local.githubReleaseUrl,
    available: local.localAvailable || Boolean(remote.apk.downloadUrl || local.fallbackDownloadUrl),
  };
}

async function streamApk(req, res, requestedName) {
  const release = getLatestRelease();
  const name = requestedName === 'latest.apk' ? release.fileName : requestedName;
  if (!SAFE_APK_RE.test(name)) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: '安装包不存在' }));
    return;
  }

  // 优先级 1：优先从本机服务器直接流式下发
  const found = resolveApkFile(name);
  if (found) {
    const { filePath, stat } = found;
    const size = stat.size;
    const etag = `W/"${size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;

    if (typeof req.setTimeout === 'function') req.setTimeout(10 * 60 * 1000);
    if (typeof res.setTimeout === 'function') res.setTimeout(10 * 60 * 1000);

    const baseHeaders = {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': `attachment; filename="${name}"`,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=300, must-revalidate',
      'X-Download-Source': 'local-server',
      ETag: etag,
    };

    if (String(req.headers['if-none-match'] || '').split(',').map((v) => v.trim()).includes(etag)) {
      res.writeHead(304, baseHeaders);
      res.end();
      return;
    }

    const rangeHeader = req.headers.range;
    let start = 0;
    let end = size - 1;
    let status = 200;

    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader.trim())) {
      const [rawStart, rawEnd] = rangeHeader.trim().slice(6).split('-');
      if (rawStart === '' && rawEnd !== '') {
        const suffix = parseInt(rawEnd, 10);
        start = Math.max(0, size - suffix);
        end = size - 1;
      } else {
        start = rawStart ? parseInt(rawStart, 10) : 0;
        end = rawEnd ? Math.min(size - 1, parseInt(rawEnd, 10)) : size - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= size) {
        res.writeHead(416, { 'Content-Range': `bytes */${size}` });
        res.end();
        return;
      }
      status = 206;
      baseHeaders['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }

    const chunkLength = end - start + 1;
    baseHeaders['Content-Length'] = chunkLength;
    res.writeHead(status, baseHeaders);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.destroyed) res.destroy();
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
    return;
  }

  // 优先级 2：本机无安装包时自动回退至 GitHub Release，并在后台异步拉取到本地
  const latest = await getLatestReleaseAsync();
  const fallback = latest.fallbackDownloadUrl;
  if (fallback && /^https?:\/\//i.test(fallback)) {
    scheduleBackgroundSync();
    res.writeHead(302, {
      Location: fallback,
      'Cache-Control': 'no-store',
      'X-Download-Source': 'github-fallback',
    });
    res.end();
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: '安装包暂未就绪，请稍后再试' }));
}

function warmApkFromGitHub() {
  if (!autoSyncEnabled()) return;
  const local = getLatestRelease();
  if (!local.localAvailable) {
    scheduleBackgroundSync();
  }
}

module.exports = {
  getLatestRelease,
  getLatestReleaseAsync,
  resolveApkFile,
  streamApk,
  warmApkFromGitHub,
  SAFE_APK_RE,
};
