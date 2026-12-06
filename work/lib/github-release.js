'use strict';
/**
 * GitHub Releases 集成：
 * 1. 检测开源仓库最新 Release（供服务端版本升级与安卓 APK 双源兜底）；
 * 2. 将最新 Android APK 从 GitHub 拉取并校验缓存至本地 DATA_DIR/downloads；
 * 3. 支持管理员在 Git 部署环境下安全拉取最新代码（更新前自动快照数据库，绝不触碰 data/）。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);
const WORK_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WORK_DIR, '..');
const PKG_PATH = path.join(WORK_DIR, 'package.json');

const DEFAULT_GITHUB_REPO = 'pengyuyan29/grade-manager';
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 6000;
const SAFE_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SAFE_APK_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,120}\.apk$/;

let releaseCache = { repo: '', fetchedAt: 0, data: null };
let inFlightFetch = null;
let inFlightSync = null;

function getGithubRepo() {
  const raw = String(process.env.GITHUB_REPO || DEFAULT_GITHUB_REPO).trim();
  if (!raw || raw.toLowerCase() === 'none' || raw.toLowerCase() === 'off') return '';
  return SAFE_REPO_RE.test(raw) ? raw : '';
}

function getCurrentWebVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
    return String(pkg.version || '1.1.0').trim();
  } catch (e) {
    return '1.1.0';
  }
}

function compareSemver(a, b) {
  const parts = (v) => String(v || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0]
    .split('.')
    .map((x) => parseInt(x, 10) || 0);
  const pa = parts(a);
  const pb = parts(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function semverToVersionCode(versionName) {
  const nums = String(versionName || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0]
    .split('.')
    .map((x) => parseInt(x, 10) || 0);
  const major = nums[0] || 0;
  const minor = nums[1] || 0;
  const patch = nums[2] || 0;
  return major * 100 + minor * 10 + patch;
}

function parseChangelogFromBody(body) {
  return String(body || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[-*•]\s+/.test(line))
    .map((line) => line.replace(/^[-*•]\s+/, '').trim())
    .filter((line) => line && !/^sha-?256\s*[:：]/i.test(line) && !/^versioncode\s*[:：]/i.test(line))
    .slice(0, 12);
}

function parseSha256FromBody(body) {
  const match = String(body || '').match(/sha-?256\s*[:：]\s*([0-9a-fA-F]{64})/i);
  return match ? match[1].toUpperCase() : '';
}

function parseVersionCodeFromBody(body, versionName) {
  const match = String(body || '').match(/versionCode\s*[:：=]\s*(\d{1,9})/i);
  if (match) return parseInt(match[1], 10);
  return semverToVersionCode(versionName);
}

function normalizeGithubRelease(raw, repo) {
  if (!raw || typeof raw !== 'object') return null;
  const tagName = String(raw.tag_name || '').trim();
  const versionName = tagName.replace(/^v/i, '') || String(raw.name || '').replace(/^v/i, '').trim();
  if (!versionName) return null;
  const body = String(raw.body || '');
  const assets = Array.isArray(raw.assets) ? raw.assets : [];
  const apkAsset = assets.find((a) => a && SAFE_APK_RE.test(String(a.name || '').trim())) || null;

  return {
    repo,
    tagName: tagName || `v${versionName}`,
    versionName,
    versionCode: parseVersionCodeFromBody(body, versionName),
    releasedAt: String(raw.published_at || raw.created_at || '').slice(0, 10),
    htmlUrl: String(raw.html_url || `https://github.com/${repo}/releases`).trim(),
    changelog: parseChangelogFromBody(body),
    sha256: parseSha256FromBody(body),
    apk: apkAsset
      ? {
          fileName: String(apkAsset.name).trim(),
          downloadUrl: String(apkAsset.browser_download_url || '').trim(),
          sizeBytes: Number(apkAsset.size) || 0,
        }
      : null,
  };
}

function httpGetJson(targetUrl, timeoutMs = REQUEST_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const transport = parsed.protocol === 'http:' ? http : https;
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': `grade-manager/${getCurrentWebVersion()}`,
    };
    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    const req = transport.get(parsed, { headers, timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        httpGetJson(new URL(res.headers.location, parsed).toString(), timeoutMs).then(resolve, reject);
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const err = new Error(`GitHub API 请求失败（HTTP ${res.statusCode}）`);
          err.status = res.statusCode;
          reject(err);
          return;
        }
        try {
          resolve(JSON.parse(text));
        } catch (e) {
          reject(new Error('GitHub API 返回格式异常'));
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error('连接 GitHub 超时'));
    });
    req.on('error', reject);
  });
}

function downloadFileWithRedirect(targetUrl, destPath, expectedSha256 = '', maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const transport = parsed.protocol === 'http:' ? http : https;
    const headers = {
      'User-Agent': `grade-manager/${getCurrentWebVersion()}`,
      Accept: 'application/octet-stream',
    };
    const req = transport.get(parsed, { headers, timeout: 60000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (maxRedirects <= 0) {
          reject(new Error('下载重定向次数过多'));
          return;
        }
        const nextUrl = new URL(res.headers.location, parsed).toString();
        downloadFileWithRedirect(nextUrl, destPath, expectedSha256, maxRedirects - 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`下载 APK 失败（HTTP ${res.statusCode}）`));
        return;
      }

      const partPath = `${destPath}.part`;
      const hash = crypto.createHash('sha256');
      let sizeBytes = 0;
      const out = fs.createWriteStream(partPath);

      const fail = (err) => {
        out.destroy();
        try { fs.unlinkSync(partPath); } catch (e) { /* ignore */ }
        reject(err);
      };

      res.on('data', (chunk) => {
        sizeBytes += chunk.length;
        hash.update(chunk);
      });
      res.on('error', fail);
      out.on('error', fail);
      out.on('finish', () => {
        const sha256 = hash.digest('hex').toUpperCase();
        if (sizeBytes <= 0) {
          fail(new Error('下载到的安装包为空'));
          return;
        }
        if (expectedSha256 && sha256 !== expectedSha256.toUpperCase()) {
          fail(new Error('GitHub 安装包 SHA-256 校验未通过'));
          return;
        }
        try {
          fs.renameSync(partPath, destPath);
          resolve({ sizeBytes, sha256 });
        } catch (e) {
          fail(e);
        }
      });
      res.pipe(out);
    });
    req.on('timeout', () => req.destroy(new Error('从 GitHub 下载安装包超时')));
    req.on('error', reject);
  });
}

async function fetchLatestRelease(opts = {}) {
  const repo = getGithubRepo();
  if (!repo) return null;
  const now = Date.now();
  if (!opts.force && releaseCache.repo === repo && now - releaseCache.fetchedAt < CACHE_TTL_MS) {
    return releaseCache.data;
  }
  if (inFlightFetch && !opts.force) return inFlightFetch;

  const apiBase = String(process.env.GITHUB_API_BASE || 'https://api.github.com').replace(/\/+$/, '');
  const endpoint = `${apiBase}/repos/${repo}/releases/latest`;

  inFlightFetch = httpGetJson(endpoint, opts.timeoutMs || REQUEST_TIMEOUT_MS)
    .then((raw) => {
      const normalized = normalizeGithubRelease(raw, repo);
      releaseCache = { repo, fetchedAt: Date.now(), data: normalized };
      return normalized;
    })
    .catch((err) => {
      if (opts.throwOnError) throw err;
      // 避免离线环境下每次请求都卡住，缓存空结果 2 分钟
      releaseCache = { repo, fetchedAt: Date.now() - (CACHE_TTL_MS - 120000), data: releaseCache.repo === repo ? releaseCache.data : null };
      return releaseCache.data;
    })
    .finally(() => {
      inFlightFetch = null;
    });

  return inFlightFetch;
}

function dataDownloadsDir() {
  return path.join(process.env.DATA_DIR || path.join(WORK_DIR, 'data'), 'downloads');
}

async function syncApkFromGitHub(opts = {}) {
  if (inFlightSync) return inFlightSync;
  inFlightSync = (async () => {
    const release = await fetchLatestRelease({ force: !!opts.force, throwOnError: !!opts.throwOnError });
    if (!release || !release.apk || !release.apk.downloadUrl) {
      if (opts.throwOnError) throw new Error('GitHub 仓库暂无可下载的 Android APK Release 附件');
      return { synced: false, reason: 'no_apk_asset' };
    }
    const dir = dataDownloadsDir();
    fs.mkdirSync(dir, { recursive: true });
    const targetPath = path.join(dir, release.apk.fileName);

    let sizeBytes = release.apk.sizeBytes;
    let sha256 = release.sha256;
    const alreadyExists = fs.existsSync(targetPath) && fs.statSync(targetPath).size > 0;
    if (!alreadyExists || opts.force) {
      const dl = await downloadFileWithRedirect(release.apk.downloadUrl, targetPath, release.sha256);
      sizeBytes = dl.sizeBytes;
      sha256 = dl.sha256;
    } else {
      const stat = fs.statSync(targetPath);
      sizeBytes = stat.size;
      if (!sha256) {
        sha256 = crypto.createHash('sha256').update(fs.readFileSync(targetPath)).digest('hex').toUpperCase();
      }
    }

    const manifest = {
      platform: 'android',
      appName: '成绩册',
      versionName: release.versionName,
      versionCode: release.versionCode,
      minSupportedCode: 1,
      forceUpdate: false,
      releasedAt: release.releasedAt,
      fileName: release.apk.fileName,
      downloadUrl: `/downloads/${release.apk.fileName}`,
      fallbackDownloadUrl: release.apk.downloadUrl,
      githubReleaseUrl: release.htmlUrl,
      pageUrl: '/app.html',
      sha256,
      sizeBytes,
      minAndroid: 'Android 8.0+',
      changelog: release.changelog,
      syncedFromGitHubAt: new Date().toISOString(),
    };
    const manifestTmp = path.join(dir, 'android-latest.json.tmp');
    fs.writeFileSync(manifestTmp, JSON.stringify(manifest, null, 2), 'utf8');
    fs.renameSync(manifestTmp, path.join(dir, 'android-latest.json'));
    return { synced: true, manifest };
  })().finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}

async function detectGitRepo() {
  const gitDir = path.join(REPO_ROOT, '.git');
  if (!fs.existsSync(gitDir)) return { available: false, branch: '', dirty: false };
  try {
    const [{ stdout: branchOut }, { stdout: statusOut }] = await Promise.all([
      execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: REPO_ROOT, timeout: 5000 }),
      execFileAsync('git', ['status', '--porcelain'], { cwd: REPO_ROOT, timeout: 5000 }),
    ]);
    return {
      available: true,
      branch: branchOut.trim(),
      dirty: statusOut.trim().length > 0,
    };
  } catch (e) {
    return { available: false, branch: '', dirty: false };
  }
}

async function checkSystemUpdate(opts = {}) {
  const currentVersion = getCurrentWebVersion();
  const repo = getGithubRepo();
  const [release, git] = await Promise.all([
    fetchLatestRelease({ force: !!opts.force, throwOnError: false }),
    detectGitRepo(),
  ]);

  const latestVersion = release ? release.versionName : null;
  const hasUpdate = !!(latestVersion && compareSemver(latestVersion, currentVersion) > 0);

  return {
    currentVersion,
    latestVersion: latestVersion || currentVersion,
    hasUpdate,
    githubRepo: repo,
    githubUrl: repo ? `https://github.com/${repo}` : '',
    releaseUrl: release ? release.htmlUrl : (repo ? `https://github.com/${repo}/releases` : ''),
    releasedAt: release ? release.releasedAt : '',
    changelog: release ? release.changelog : [],
    apkRemote: release && release.apk ? {
      versionName: release.versionName,
      fileName: release.apk.fileName,
      sizeBytes: release.apk.sizeBytes,
      downloadUrl: release.apk.downloadUrl,
    } : null,
    git,
    checkedAt: new Date().toISOString(),
  };
}

async function applySystemUpdate(store) {
  const git = await detectGitRepo();
  if (!git.available) {
    const err = new Error('当前目录不是 Git 仓库，请通过 git clone 部署或手动拉取最新 Release 覆盖代码目录（保留 data/）');
    err.status = 400;
    throw err;
  }
  if (git.dirty) {
    const err = new Error('检测到本地代码存在未提交修改，为保护你的改动已中止自动更新，请先整理工作区后重试');
    err.status = 409;
    throw err;
  }
  if (store && typeof store.snapshot === 'function') {
    if (!store.snapshot('pre-system-update')) {
      const err = new Error('更新前数据库自动备份失败，已中止更新');
      err.status = 503;
      throw err;
    }
  }

  await execFileAsync('git', ['fetch', '--tags', 'origin'], { cwd: REPO_ROOT, timeout: 45000 });
  const { stdout } = await execFileAsync('git', ['pull', '--ff-only'], { cwd: REPO_ROOT, timeout: 60000 });
  let apkSynced = false;
  try {
    const res = await syncApkFromGitHub({ force: false });
    apkSynced = !!(res && res.synced);
  } catch (e) { /* APK 同步失败不影响主代码更新结果 */ }

  return {
    ok: true,
    output: stdout.trim() || '已是最新代码',
    currentVersion: getCurrentWebVersion(),
    apkSynced,
    restartRequired: !/Already up to date/i.test(stdout),
  };
}

function resetCacheForTest() {
  releaseCache = { repo: '', fetchedAt: 0, data: null };
  inFlightFetch = null;
  inFlightSync = null;
}

module.exports = {
  DEFAULT_GITHUB_REPO,
  getGithubRepo,
  getCurrentWebVersion,
  compareSemver,
  semverToVersionCode,
  normalizeGithubRelease,
  fetchLatestRelease,
  syncApkFromGitHub,
  checkSystemUpdate,
  applySystemUpdate,
  resetCacheForTest,
};
