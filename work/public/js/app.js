/**
 * 成绩管理系统 · 前端应用（单页）
 */
import { api } from './api.js';
import {
  esc, fmt, valid, rate, avg, signed, gpa, download, toast, modal, confirmDialog, $, $$, debounce, pct,
} from './util.js';
import * as A from './analysis.js';
import { definitions as scoreGroupDefinitions, calculate as calculateScoreGroups, scoreGroupsReport } from './score-groups.js';
import { scoreLeaderboard, bindScoreLeaderboards } from './score-leaderboard.js';
import * as R from './recap-stories.js';
import * as SCOPE from './scope.js';
import * as ACH from './achievement.js';
import { publicationView } from './publications.js';
import { paperView, resetPaperView } from './papers.js';
import { icon, navGroup, pageIntro, studentProfile } from './design.js';
import { avatar } from './avatar.js';
import * as UI from './report-ui.js';
import {analysisDetail, bindAnalysisDetails, closeAnalysisDialog} from './analysis-dialog.js';
import {classRateText, classReportShell, classStatsTable, classDetailIndex, bindClassNavigation, clearClassNavigation} from './class-page.js';
import { bindPersonalReview, personalReviewSection } from './personal-review.js';
import { dashboardHtml, bindDashboard } from './dashboard.js';
import { disposeFluidCharts } from './charts.js';
import {personalReportModel, renderPersonalReport} from './personal-report.js';

/** Routes already drawn with the redesigned page layout; other routes keep their legacy `.content` frame. */
const REDESIGNED_VIEWS = new Set(['dashboard']);

/* ------------------------------ 状态 ------------------------------ */
const S = {
  user: null,
  bootstrap: null,
  classes: [],
  exams: [],
  currentClassId: null,
  scope: null,
  dataset: null,
  datasetClassId: null,
  view: '',
  ctx: {},
  authTab: 'login',
  publicClasses: [],
  authNotice: '',
};

function navItems() {
  if (isStudent()) {
    return [
      { key: 'person', label: '我的成绩' },
      { key: 'papers', label: '我的试卷' },
      { key: 'achievements', label: '我的成就' },
      { key: 'recap', label: '我的回顾' },
      { key: 'career', label: '生涯规划' },
      { key: 'me', label: '个人中心' },
    ];
  }
  const items = [
    { key: 'dashboard', label: '概览' },
    { key: 'classes', label: '班级' },
    { key: 'students', label: '学生' },
    { key: 'exams', label: '考试' },
    { key: 'scores', label: '成绩录入' },
    { key: 'analysis', label: '班级分析' },
    { key: 'papers', label: '试卷讲评' },
    { key: 'person', label: '个人分析' },
    { key: 'achievements', label: '成就' },
    { key: 'recap', label: '我的回顾' },
    { key: 'publications', label: '回顾发布' },
    { key: 'career', label: '生涯规划' },
  ];
  if (isAdmin()) items.push({ key: 'users', label: '账号管理' });
  items.push({ key: 'safety', label: '数据安全' });
  items.push({ key: 'me', label: '个人中心' });
  return items;
}

const isAdmin = () => S.user && S.user.role === 'admin';
const isTeacher = () => S.user && (S.user.role === 'teacher' || S.user.role === 'admin');
const isStudent = () => S.user && S.user.role === 'student';

/* ------------------------------ 数据加载 ------------------------------ */
async function loadBootstrap() {
  const b = await api.bootstrap();
  if (isStudent() && S.bootstrap && S.bootstrap.access_key !== b.access_key) S.ctx.recapEid = null;
  S.bootstrap = b;
  if (isStudent()) scheduleAccessExpiry(b.access_expires_at);
  S.classes = b.classes || [];
  S.exams = b.exams || [];
  if (!S.currentClassId || !S.classes.some((c) => c.id === S.currentClassId)) {
    S.currentClassId = S.classes.length ? S.classes[0].id : null;
  }
}

async function ensureDataset(force) {
  if (!S.currentClassId) { S.dataset = { exams: [], students: [], classStats: {}, classes: [] }; A.setData(S.dataset); return; }
  if (!force && S.dataset && S.datasetClassId === S.currentClassId) { A.setData(S.dataset); return; }
  const ds = await api.dataset(S.currentClassId);
  S.dataset = ds;
  S.datasetClassId = S.currentClassId;
  A.setData(ds);
  S.exams = ds.exams || S.exams;
}

function currentClass() { return S.classes.find((c) => c.id === S.currentClassId) || null; }

let accessExpiryTimer = null;
function clearStudentData() {
  if (!isStudent()) return;
  S.dataset = null; S.datasetClassId = null; S.scope = null; S.ctx = {};
  A.setData({exams:[],students:[],classes:[],classStats:{}});
}
function scheduleAccessExpiry(at) {
  clearTimeout(accessExpiryTimer);
  if (!at) return;
  const delay = Date.parse(at) - Date.now();
  if (delay >= 0) accessExpiryTimer = setTimeout(() => { if(isStudent() && S.view === 'recap') render(); }, Math.min(delay + 50, 2147483647));
}
async function refreshStudentAccess() {
  if (!isStudent() || document.visibilityState !== 'visible') return;
  try {
    const b=await api.bootstrap();
    if (b.access_key !== (S.bootstrap||{}).access_key) {
      S.ctx.recapEid = null;
      S.bootstrap = b;
      scheduleAccessExpiry(b.access_expires_at);
      if (S.view === 'recap') await render();
    }
  } catch (e) { if(e.status===401){clearStudentData();S.user=null;render();} }
}
setInterval(refreshStudentAccess, 15000);
document.addEventListener('visibilitychange', refreshStudentAccess);

function studentAccessEmpty() {
  return `<div class="access-closed"><span class="access-symbol" aria-hidden="true">${icon('clock')}</span><h3>这一场回顾，等待老师开启</h3><p>${esc((S.bootstrap&&S.bootstrap.access&&S.bootstrap.access.message)||'老师暂未开放考试回顾。')}</p><a class="btn" href="#/person">查看我的全部成绩</a><span>回顾由老师管理开放范围，成绩查询不受影响。</span></div>`;
}

/* ------------------------------ 考试查看范围 ------------------------------ */
const SCOPE_KEY = 'gm.scope';

function classTerm() { const c = currentClass(); return (c && c.term) || ''; }

function readScopeStore() {
  try { return JSON.parse(localStorage.getItem(SCOPE_KEY) || '{}') || {}; } catch (e) { return {}; }
}

function loadScope() {
  const m = readScopeStore();
  return m[String(S.currentClassId)] || 'latest';
}

function saveScope(token) {
  try {
    const m = readScopeStore();
    m[String(S.currentClassId)] = token;
    localStorage.setItem(SCOPE_KEY, JSON.stringify(m));
  } catch (e) { /* 忽略隐私模式等写入失败 */ }
}

/** 把 S.scope 解析成实际考试列表；范围指向的考试不存在时自动回退。 */
function syncScope() {
  const all = A.getState().exams;
  if (!all.length) { S.scope = 'latest'; return { token: 'latest', exams: [], label: '', single: false, fellback: false }; }
  if (!S.scope) S.scope = loadScope();
  const r = SCOPE.resolveScope(S.scope, all, { classTerm: classTerm() });
  S.scope = r.token;
  return r;
}

/** 范围选择条（各分析页共用）。 */
function scopeBarHtml(opts) {
  const o = opts || {};
  const all = A.getState().exams;
  if (!all.length) return '';
  const ctx = { classTerm: classTerm() };
  const token = o.token || S.scope || 'latest';
  const resolved = SCOPE.resolveScope(token, all, ctx);
  const groups = SCOPE.scopeOptions(all, ctx, { singleOnly: !!o.singleOnly });
  const body = groups.map((g) => `<optgroup label="${esc(g.label)}">${g.items.map((it) => `<option value="${esc(it.token)}"${it.token === resolved.token ? ' selected' : ''}>${esc(it.label)}</option>`).join('')}</optgroup>`).join('');
  const span = SCOPE.scopeSpan(resolved.exams);
  const isRangeToken = /^(all|curterm|curyear|term:|year:)/.test(resolved.token);
  const tag = o.tag || (resolved.single
    ? (isRangeToken ? '区间仅 1 场 · 按单场展示' : '单场快照')
    : `区间聚合 · ${resolved.exams.length} 场`);
  return `<div class="scopebar">
    <span class="sb-l">${esc(o.title || '查看范围')}</span>
    <select id="scopeSel" aria-label="考试查看范围">${body}</select>
    <span class="sb-tag">${esc(tag)}</span>
    ${span ? `<span class="sb-span">${esc(span)}</span>` : ''}
    ${resolved.label ? `<span class="sb-note">当前：${esc(resolved.label)}</span>` : ''}
  </div>`;
}

/** 新版页面的范围选择：只输出 <select id="scopeSel">，状态标签由页面自己摆放。 */
function scopeSelect(opts) {
  const o = opts || {};
  const all = A.getState().exams;
  if (!all.length) return null;
  const ctx = { classTerm: classTerm() };
  const resolved = SCOPE.resolveScope(o.token || S.scope || 'latest', all, ctx);
  const groups = SCOPE.scopeOptions(all, ctx, { singleOnly: !!o.singleOnly });
  const body = groups.map((g) => `<optgroup label="${esc(g.label)}">${g.items.map((it) => `<option value="${esc(it.token)}"${it.token === resolved.token ? ' selected' : ''}>${esc(it.label)}</option>`).join('')}</optgroup>`).join('');
  const isRangeToken = /^(all|curterm|curyear|term:|year:)/.test(resolved.token);
  return {
    html: `<select id="scopeSel" aria-label="${esc(o.label || '考试查看范围')}">${body}</select>`,
    tag: resolved.single ? (isRangeToken ? '区间仅 1 场' : '单场快照') : `区间聚合 · ${resolved.exams.length} 场`,
    span: SCOPE.scopeSpan(resolved.exams),
  };
}

function bindScopeBar(onChange) {
  const sel = document.getElementById('scopeSel');
  if (!sel) return;
  sel.addEventListener('change', async () => {
    const view = S.view, classId = S.currentClassId;
    const trends = ['[data-cc-trend]', '[data-dashboard-trend]']
      .map(selector => [selector, document.querySelector(selector)?.value]);
    S.scope = sel.value;
    saveScope(S.scope);
    if (onChange) { onChange(S.scope); return; }
    await render();
    if (S.view !== view || S.currentClassId !== classId) return;
    for (const [selector, value] of trends) {
      const control = document.querySelector(selector);
      if (!control || ![...control.options].some(option => option.value === value)) continue;
      control.value = value;
      control.dispatchEvent(new Event('change'));
    }
  });
}

/** 二维数组 → CSV 文本（带 BOM，Excel 直接打开不乱码）。 */
function rowsToCsv(rows) {
  return '\ufeff' + rows.map((r) => r.map((c) => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
}

/** 仪表盘卡片下方的补充指标行。items: [{ l, v }] */
function miniRow(items) {
  return `<div class="minirow">${(items || []).map((x) => `<span><b>${esc(x.v)}</b>${esc(x.l)}</span>`).join('')}</div>`;
}

/** 一组得分率的极值（用于指标行）。 */
function rateExtent(rates) {
  const ok = (rates || []).filter(valid);
  return ok.length ? { max: Math.max(...ok), min: Math.min(...ok) } : { max: null, min: null };
}

/* ------------------------------ 路由 ------------------------------ */
function go(view) {
  if (location.hash.slice(2) === view) { render(); return; }
  location.hash = '#/' + view;
}

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  return h || '';
}

window.addEventListener('hashchange', () => render());

/* ------------------------------ 渲染入口 ------------------------------ */
/**
 * 渲染序号：登录/切班/hash 变化可能并发触发多次 render（例如 boot 里改 hash 又直接 render），
 * 后发起的渲染会把 viewAfter 覆盖掉，导致先完成的渲染「有 DOM 没事件」。这里只认最新一次。
 */
let renderSeq = 0;

async function render() {
  closeAnalysisDialog();
  clearClassNavigation();
  const app = document.getElementById('app');
  if (!S.user) { renderAuth(app); return; }
  if (S.user.must_change_password) { renderPasswordGate(app); return; }
  const seq = ++renderSeq;
  const priorView = S.view;
  const focusedId = document.activeElement && document.activeElement.id;
  const focusedTrend = document.activeElement?.dataset.trend;
  app.setAttribute('aria-busy', 'true');
  const loadingTimer=setTimeout(()=>{
    if(seq!==renderSeq || priorView===parseHash())return;
    const main=app.querySelector('.app-main');
    if(main&&!main.querySelector('.route-skeleton'))main.insertAdjacentHTML('beforeend','<div class="route-skeleton" role="status" aria-label="正在加载页面"><span>正在整理学习记录…</span><i></i><div><i></i><i></i><i></i></div><i></i></div>');
  },200);
  try {
    await loadBootstrap();
    const route = parseHash();
    let view = route || (isStudent() ? 'person' : 'dashboard');
    const allowed = navItems().map((x) => x.key);
    if (allowed.indexOf(view) < 0) view = allowed[0];
    const inner = await viewHtml(view);
    if (seq !== renderSeq) return; // 已被更新的渲染取代，丢弃本次结果（避免旧视图覆盖新视图 / 抢走事件绑定）
    S.view = view;
    document.getElementById('recapStory')?._cleanup?.();
    disposeFluidCharts();
    app.innerHTML = shellHtml(view, inner);
    bindShell();
    if (typeof viewAfter === 'function') { const f = viewAfter; viewAfter = null; f(); }
    if (/^(personSel|prevStu|nextStu|scopeSel)$/.test(focusedId || '')) {
      let target = document.getElementById(focusedId);
      if (target && target.disabled) target = document.getElementById('personSel');
      if (target) target.focus({ preventScroll: true });
    }
    UI.bindReportUi();
    if(focusedTrend) [...app.querySelectorAll('[data-trend]')].find(b=>b.dataset.trend===focusedTrend)?.focus({preventScroll:true});
    animateCounts(app);
    if (priorView !== view) window.scrollTo(0, 0);
  } catch (e) {
    if (seq !== renderSeq) return;
    if (e && e.status === 401) { S.user = null; renderAuth(app); return; }
    if (e && e.body && e.body.code === 'PASSWORD_CHANGE_REQUIRED') { S.user = (await api.me()).user; renderPasswordGate(app); return; }
    app.innerHTML = shellHtml(S.view || 'dashboard', `<div class="card"><h3>出错了</h3><p>${esc(e.message || '加载失败')}</p></div>`);
    bindShell();
  } finally {
    clearTimeout(loadingTimer);
    if (seq === renderSeq) { app.removeAttribute('aria-busy'); app.querySelector('.route-skeleton')?.remove(); }
  }
}

let viewAfter = null;

/* 统计数字滚动增长（尊重"减少动态效果"设置） */
function animateCounts(root) {
  if (!root) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const els = root.querySelectorAll('.stat-tile .v, .ov .big, .xk .v, .count-value');
  els.forEach((el) => {
    if (el.dataset.counted) return;
    if (el.children.length) return; // 含子标签的（如 "512 <small>分</small>"）不改写
    const raw = el.textContent.trim();
    const m = raw.match(/^([^\d]*)(\d+(?:\.\d+)?)(.*)$/s);
    if (!m) return;
    const num = parseFloat(m[2]);
    if (!isFinite(num) || num === 0) return;
    const dec = (m[2].split('.')[1] || '').length;
    const dur = 640; const t0 = performance.now();
    const show = (v) => { el.textContent = m[1] + v.toFixed(dec) + m[3]; };
    el.dataset.counted = '1';
    show(0);
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      show(num * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(tick); else el.textContent = raw;
    };
    requestAnimationFrame(tick);
  });
}

/* ------------------------------ 登录（内部账号，注册已关闭） ------------------------------ */
let disposeTurnstile;

function renderAuth(app) {
  disposeTurnstile?.();
  app.innerHTML = `
  <div class="auth-wrap login-page">
    <div class="auth-card login-card">
      <aside class="auth-aside">
        <div class="aa-brand" aria-hidden="true"><img class="brand-app-icon" src="favicon.svg" alt="" width="38" height="38"></div>
        <div class="aa-story">
          <h1>成绩管理系统</h1>
          <ul class="aa-foot"><li>成绩记录</li><li>学情分析</li><li>成长回顾</li></ul>
        </div>
        <div class="gradebook-art" aria-hidden="true">
          <div class="gradebook-cover">
            <div class="gradebook-page">
              <span class="gradebook-heading"></span>
              <div class="gradebook-bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
            </div>
          </div>
        </div>
      </aside>
      <div class="auth-main">
        <div class="auth-head">
          <h2>账号登录</h2>
          <p>使用教师或学生账号进入系统</p>
        </div>
        <div class="auth-body">
          <div id="authForm"></div>
          ${S.authNotice ? `<p class="auth-notice" role="status">${esc(S.authNotice)}</p>` : ''}
          <a class="auth-app-banner" href="app.html">
            <span class="auth-app-icon" aria-hidden="true">${icon('smartphone')}</span>
            <span class="auth-app-copy"><b>下载成绩册 Android 客户端</b><small>v1.4.3 · 手机/平板自适应 · 自动检测更新</small></span>
            <span class="auth-app-go" aria-hidden="true">${icon('arrow')}</span>
          </a>
        </div>
      </div>
    </div>
    <footer class="site-icp" id="siteIcpFooter">
      <a href="app.html">Android 客户端展示与下载</a>
    </footer>
  </div>`;

  loadSiteFooter(app.querySelector('#siteIcpFooter'));
  const box = app.querySelector('#authForm');
  box.innerHTML = formLogin();
  disposeTurnstile = bindLogin(box.querySelector('form'));
}

async function loadSiteFooter(container) {
  if (!container) return;
  try {
    const cfg = await api.get('/api/site-config');
    if (!container.isConnected || !cfg) return;
    if (cfg.icp) {
      const a = document.createElement('a');
      a.href = 'https://beian.miit.gov.cn/';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = cfg.icp;
      container.appendChild(a);
    }
    if (cfg.police) {
      const a = document.createElement('a');
      a.href = cfg.policeCode
        ? `https://beian.mps.gov.cn/#/query/webSearch?code=${encodeURIComponent(cfg.policeCode)}`
        : 'https://beian.mps.gov.cn/';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = cfg.police;
      container.appendChild(a);
    }
  } catch (e) { /* 忽略公开配置读取失败 */ }
}

function formLogin() {
  return `<form class="login-form">
    <div class="field"><label for="loginUsername">账号</label><div class="login-input">${icon('users')}<input id="loginUsername" name="username" type="text" autocomplete="username" placeholder="请输入账号" required></div></div>
    <div class="field"><label for="loginPassword">密码</label><div class="login-input">${icon('key')}<input id="loginPassword" name="password" type="password" autocomplete="current-password" placeholder="请输入密码" required></div></div>
    <div id="turnstileBox"></div>
    <div id="turnstileStatus" hidden><span role="status"></span>
      <button type="button" class="btn small ghost" hidden>重试</button>
    </div>
    <button class="btn primary wide login-submit" type="submit">登录${icon('arrow')}</button>
  </form>`;
}

let turnstileLoad;
function loadTurnstile() {
  if (turnstileLoad) return turnstileLoad;
  turnstileLoad = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('人机验证组件加载失败'));
    };
    const timer = setTimeout(fail, 12000);
    script.onerror = fail;
    script.onload = () => {
      if (!window.turnstile?.render) { fail(); return; }
      clearTimeout(timer);
      resolve(window.turnstile);
    };
    document.head.appendChild(script);
  }).catch((err) => {
    turnstileLoad = null;
    throw err;
  });
  return turnstileLoad;
}

function bindLogin(form) {
  const host = form.querySelector('#turnstileBox');
  const status = form.querySelector('#turnstileStatus');
  const message = status.querySelector('span');
  const retry = status.querySelector('button');
  const challenge = { needsToken: true, token: '', reset, dispose };
  let widget;
  let widgetId = null;

  function showStatus(text = '', canRetry = false) {
    message.textContent = text;
    retry.hidden = !canRetry;
    status.hidden = !text;
  }

  function failed() {
    challenge.token = '';
    showStatus('人机验证暂时失败，请重试。', true);
    return true;
  }

  async function mount() {
    showStatus('正在加载人机验证…');
    try {
      const cfg = await api.get('/api/captcha-config');
      if (!host.isConnected) return;
      if (cfg?.enabled === false) {
        challenge.needsToken = false;
        showStatus();
        return;
      }
      if (!cfg?.siteKey) throw new Error('缺少人机验证配置');
      widget = await loadTurnstile();
      if (!host.isConnected) return;
      showStatus();
      widgetId = widget.render(host, {
        sitekey: cfg.siteKey,
        size: form.clientWidth < 300 ? 'compact' : 'flexible',
        theme: 'light',
        retry: 'never',
        callback: (token) => { challenge.token = token; showStatus(); },
        'expired-callback': () => { challenge.token = ''; },
        'error-callback': failed,
        'timeout-callback': failed,
      });
    } catch {
      failed();
    }
  }

  function reset() {
    challenge.token = '';
    showStatus();
    widget.reset(widgetId);
  }

  function dispose() {
    if (widgetId !== null) widget.remove(widgetId);
    widgetId = null;
  }

  retry.addEventListener('click', () => {
    if (widgetId === null) mount();
    else reset();
  });
  form.addEventListener('submit', (event) => onLogin(event, challenge));
  mount();
  return dispose;
}

async function onLogin(e, challenge) {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector('button[type=submit]');
  if (btn.disabled) return;
  const token = challenge.token;
  if (challenge.needsToken && !token) {
    toast('请先完成人机验证', 'err');
    return;
  }
  btn.disabled = true;
  try {
    const r = await api.login(f.username.value.trim(), f.password.value, { token: token || undefined });
    S.user = r.user;
    toast('登录成功，欢迎回来', 'ok');
    await enterApp();
    challenge.dispose();
  } catch (err) {
    if (token && f.isConnected) challenge.reset();
    toast(err.status === 503 ? '人机验证服务暂时不可用，请稍后重试' : err.message, 'err');
  } finally { btn.disabled = false; }
}

async function enterApp() {
  S.dataset = null; S.datasetClassId = null;
  if (S.user.must_change_password) { await render(); return; }
  await loadBootstrap();
  go(isStudent() ? 'person' : 'dashboard');
  await render();
}

function renderPasswordGate(app) {
  app.innerHTML = `<div class="auth-wrap"><section class="auth-card password-gate"><span class="section-eyebrow">账号安全</span><h1>设置你的专属密码</h1><p>首次登录需要修改初始密码，完成后即可查看学习记录。</p><form id="passwordGate"><div class="field"><label for="gateOld">初始密码</label><input id="gateOld" name="oldPassword" type="password" autocomplete="current-password" required></div><div class="field"><label for="gateNew">新密码</label><input id="gateNew" name="newPassword" type="password" minlength="6" autocomplete="new-password" required><small>至少 6 位，与初始密码不同</small></div><div class="field"><label for="gateConfirm">再次输入新密码</label><input id="gateConfirm" name="confirmPassword" type="password" autocomplete="new-password" required></div><p id="gateError" role="alert"></p><button class="btn primary wide" type="submit">保存并继续</button></form><button class="btn ghost wide" id="gateLogout">退出账号</button></section></div>`;
  app.querySelector('#passwordGate').addEventListener('submit', async e => {
    e.preventDefault(); const form = e.target, button = form.querySelector('button');
    const error = app.querySelector('#gateError'); error.textContent = '';
    if (form.newPassword.value !== form.confirmPassword.value) { error.textContent = '两次输入的新密码不一致'; return; }
    button.disabled = true;
    try { await api.changePassword(form.oldPassword.value, form.newPassword.value); S.user = (await api.me()).user; await enterApp(); }
    catch (err) { error.textContent = err.message; button.disabled = false; }
  });
  app.querySelector('#gateLogout').addEventListener('click', async () => { await api.logout(); S.user = null; await render(); });
}

/* ------------------------------ 外壳 ------------------------------ */
function shellHtml(view, inner) {
  const items = navItems();
  const cur = items.find(x => x.key === view) || items[0];
  const cls = currentClass();
  const redesigned = REDESIGNED_VIEWS.has(view);
  const homeLink = isStudent() ? '#/person' : '#/dashboard';
  const rootLabel = isStudent() ? '我的学习空间' : '教学空间';
  const avatarKey = isStudent() ? `student-${S.user.student_id}` : `user-${S.user.id}`;
  const quickKeys = isStudent() ? ['person','achievements','recap'] : ['dashboard','scores','analysis','papers'];
  const quick = items.filter(x => quickKeys.includes(x.key));
  const current = x => x.key === view ? ' aria-current="page"' : '';
  const groups = [...new Set(items.map(x => navGroup(x.key)))];
  const navLink = x => `<a href="#/${x.key}"${current(x)}>${icon(x.key)}<span>${esc(x.label)}</span></a>`;
  const tabLink = x => `<a href="#/${x.key}"${current(x)}><span class="app-tab-icon">${icon(x.key)}</span><span>${esc(x.label)}</span></a>`;
  const sheetLink = x => `<a href="#/${x.key}"${current(x)}><span class="app-sheet-icon">${icon(x.key)}</span><span>${esc(x.label)}</span></a>`;
  const classSwitch = isTeacher() && S.classes.length > 1
    ? `<label class="app-class is-switch" title="切换班级"><span>${esc(cls ? cls.name : '选择班级')}</span>${icon('chevronsUpDown')}<select id="classPicker" aria-label="切换班级">${S.classes.map(c => `<option value="${c.id}" ${c.id === S.currentClassId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>`
    : (cls ? `<span class="app-class">${esc(cls.name)}</span>` : '');
  const pageName = esc(cur ? cur.label : '');
  return `<div class="shell app" data-view="${view}">
    <a class="skip-link" href="#mainContent">跳至页面内容</a>
    <aside class="app-sidebar">
      <a href="${homeLink}" class="app-brand"><span class="app-logo"><img src="favicon.svg" alt="" width="32" height="32"></span><span><b>成绩管理系统</b><small>${esc((cls && cls.school) || rootLabel)}</small></span></a>
      <nav class="app-nav" aria-label="主要功能">${groups.map(g => `<div class="app-nav-group"><span class="app-nav-label">${g}</span>${items.filter(x => navGroup(x.key) === g).map(navLink).join('')}</div>`).join('')}</nav>
      <a class="app-sidebar-download" href="app.html" target="_blank" rel="noopener">
        <span class="app-dl-icon" aria-hidden="true">${icon('smartphone')}</span>
        <span class="app-dl-copy"><b>下载 Android App</b><small>v1.4.3 展示与安装</small></span>
      </a>
    </aside>
    <div class="app-main">
      <header class="app-topbar">
        <a class="app-logo app-topbar-logo" href="${homeLink}" aria-label="成绩管理系统首页"><img src="favicon.svg" alt="" width="32" height="32"></a>
        <div class="app-crumbs"><span class="app-crumb-root">${rootLabel}</span>${classSwitch ? `<span class="app-crumb-sep" aria-hidden="true">/</span>${classSwitch}` : ''}<span class="app-crumb-sep" aria-hidden="true">/</span>${redesigned ? `<span class="app-crumb-current" aria-current="page">${pageName}</span>` : `<h2 class="app-crumb-current">${pageName}</h2>`}</div>
        <div class="app-user"><span class="app-avatar" aria-hidden="true">${avatar(avatarKey)}</span><span class="app-user-name"><b>${esc(S.user.name || S.user.username)}</b><small>${roleName(S.user.role)}</small></span><button class="ui-btn ui-btn-ghost ui-btn-icon" id="logoutBtn" aria-label="退出登录" title="退出登录">${icon('logout')}</button></div>
      </header>
      <main class="app-content" id="mainContent" tabindex="-1">${redesigned ? inner : `<div class="content${view === 'analysis' || view === 'person' ? ' report-page' : ''}">${pageIntro(view)}${inner}</div>`}</main>
      <div class="app-tabbar" style="--tabs:${quick.length}">
        <nav aria-label="快捷导航">${quick.map(tabLink).join('')}</nav>
        <details class="app-menu" id="mobileMenu"><summary${quick.some(x => x.key === view) ? '' : ' class="is-current"'}><span class="app-tab-icon">${icon('menu')}</span><span>全部</span></summary>
          <nav aria-label="全部功能">${groups.map(g => `<span class="app-sheet-label">${g}</span>${items.filter(x => navGroup(x.key) === g).map(sheetLink).join('')}`).join('')}<span class="app-sheet-label">移动端</span><a href="app.html" target="_blank" rel="noopener"><span class="app-sheet-icon">${icon('smartphone')}</span><span>下载 Android App</span></a></nav>
        </details>
      </div>
    </div></div>`;
}

function roleName(r) { return r === 'admin' ? '管理员' : r === 'teacher' ? '教师' : '学生'; }

function alignMobileNav() {
  const sheet = document.querySelector('#mobileMenu[open] nav');
  const active = sheet && sheet.querySelector('[aria-current="page"]');
  if (active) active.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('toggle', e => { if (e.target && e.target.id === 'mobileMenu') alignMobileNav(); }, true);

function bindShell() {
  document.querySelectorAll('[data-paper-exam]').forEach(button => button.addEventListener('click', () => { resetPaperView(Number(button.dataset.paperExam), S.user.id); go('papers'); }));
  alignMobileNav();
  document.querySelector('.skip-link')?.addEventListener('click', e => {
    e.preventDefault();
    document.getElementById('mainContent').focus();
  });
  // 宽图在手机上保留标签字号，通过局部滚动查看，不撑宽整页。
  document.querySelectorAll('.content svg.chart').forEach((svg) => {
    if (!svg.viewBox.baseVal || svg.viewBox.baseVal.width < 500 || svg.parentElement.classList.contains('chart-scroll')) return;
    const wrap = document.createElement('div');
    wrap.className = 'chart-scroll';
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', (svg.getAttribute('aria-label') || '图表') + '，可左右滚动');
    svg.before(wrap);
    wrap.appendChild(svg);
    const hint = document.createElement('p');
    hint.className = 'chart-scroll-hint';
    hint.innerHTML = `${icon('scroll')} 左右滑动查看完整图表`;
    wrap.after(hint);
  });
  const lo = document.getElementById('logoutBtn');
  if (lo) lo.addEventListener('click', async () => {
    try { await api.logout(); } catch (e) { /* ignore */ }
    S.user = null; S.dataset = null; S.datasetClassId = null;
    location.hash = '';
    renderAuth(document.getElementById('app'));
  });
  document.querySelectorAll('#classPicker, #personClassPicker').forEach(cp => cp.addEventListener('change', async () => {
    S.currentClassId = Number(cp.value);
    S.dataset = null;
    S.scope = null;
    S.ctx = {};
    await ensureDataset(true);
    render();
  }));
}

document.addEventListener('keydown', (e) => {
  const menu = document.getElementById('mobileMenu');
  if (e.key === 'Escape' && menu && menu.open) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
});

function issueListHtml(issues, showAll = false) {
  if (!issues.length) return '<div class="empty">未发现口径或完整性问题。</div>';
  const item = (x) => `<div class="issue"><span class="t">${esc(x.name)} · ${esc(x.type)}</span><br>${esc(x.note)}</div>`;
  if (showAll) return issues.map(item).join('');
  return issues.slice(0, 6).map(item).join('') + (issues.length > 6
    ? `<details class="issue-more"><summary>查看其余 ${issues.length - 6} 项检查结果</summary><div class="issue-list">${issues.slice(6).map(item).join('')}</div></details>` : '');
}

/* ------------------------------ 各视图 ------------------------------ */

async function viewHtml(view) {
  viewAfter = null;
  switch (view) {
    case 'dashboard': return viewDashboard();
    case 'classes': return viewClasses();
    case 'students': return viewStudents();
    case 'exams': return viewExams();
    case 'scores': return viewScores();
    case 'analysis': return viewAnalysis();
    case 'papers': {
      const result = await paperView({ user: S.user, exams: S.exams, classId: S.currentClassId, onChanged: () => { S.dataset = null; render(); } });
      viewAfter = result.bind; return result.html;
    }
    case 'person': return viewPerson();
    case 'recap': return viewRecap();
    case 'publications': {
      const result=await publicationView({classId:S.currentClassId,exams:S.exams,className:(currentClass()||{}).name,
        onChanged:()=>{S.dataset=null;render();},onPreview:(id)=>{S.ctx.previewPublication=id;S.ctx.recapTheme='follow';go('recap');}});
      viewAfter=result.bind; return result.html;
    }
    case 'career': return viewCareer();
    case 'achievements': return viewAchievements();
    case 'users': return viewUsers();
    case 'safety': return viewSafety();
    case 'me': return viewMe();
    default: return '<div class="card">页面不存在</div>';
  }
}

/* ---- 生涯规划（子项目：嵌入专栏站，不脱离系统外壳） ---- */
function viewCareer() {
  return `<section class="career-embed" aria-label="生涯规划专栏">
    <iframe class="career-frame" src="shengya/index.html?embed=1" title="从选科到就业 · 生涯规划专栏" loading="lazy"></iframe>
  </section>`;
}

/* ---- 概览 ---- */
async function viewDashboard() {
  await ensureDataset();
  const gst = (S.bootstrap && S.bootstrap.stats) || {};
  const res = syncScope();
  const scoped = res.exams.slice().reverse();
  const history = A.getState().exams;

  const cls = currentClass();
  const scope = scopeSelect();
  let summary = null;
  let bands = [];
  if (res.exams.length) {
    const exam = res.exams[0];
    const ov = A.rangeOverview(res.exams);
    const r = res.single ? A.examAvgRate(exam) : ov;
    const rates = res.single ? A.totalRates(exam.id) : A.rangeBoard(res.exams).map(x => x.a.avgRate);
    summary = {
      title: res.single ? exam.name : SCOPE.scopeSpan(res.exams) + ' · 阶段观察',
      value: r.avg,
      hasData: valid(r.avg),
      note: res.single ? '只统计完整总分' : '逐场班均得分率的平均',
      metrics: res.single ? [
        { label: '完整总分', value: r.n, unit: '人' },
        { label: '部分录入或无记录', value: Math.max(0, A.getState().students.length - r.n), unit: '人' },
        { label: '最高得分率', value: fmt(r.max), unit: '%' },
      ] : [
        { label: '范围内考试', value: res.exams.length, unit: '场' },
        { label: '最好一次', value: ov.best ? fmt(ov.best.avg) : '—', unit: '%' },
        { label: '最弱一次', value: ov.worst ? fmt(ov.worst.avg) : '—', unit: '%' },
      ],
    };
    bands = A.bandCounts(rates);
  }

  const model = {
    className: cls ? cls.name : '',
    classMeta: cls ? [cls.grade, cls.term].filter(Boolean) : [],
    classStudents: cls ? A.getState().students.length : null,
    stats: { classes: gst.classes || 0, students: gst.students || 0, exams: gst.exams || 0 },
    scopeSelect: scope ? scope.html : '',
    scope: { tag: scope ? scope.tag : '', span: scope ? scope.span : '' },
    summary,
    trend: history.map(e => ({ label: e.short || e.name, name: e.name, ...A.examAvgRate(e) })),
    bands,
    bandCaption: res.single ? '本场参考人数' : '有成绩的学生',
    exams: scoped.slice(0, 12).map(e => ({ id: e.id, name: e.name, term: e.term || '', date: e.date || '', subjects: Object.keys(e.subjects || {}).length, full: e.total_full })),
    scopedCount: scoped.length,
    classes: S.classes.map(c => ({ id: c.id, name: c.name, grade: c.grade || '', term: c.term || '' })),
  };

  viewAfter = () => {
    bindScopeBar();
    bindDashboard(document.getElementById('mainContent'), model);
    $$('[data-class]').forEach((a) => a.addEventListener('click', () => { S.currentClassId = Number(a.dataset.class); S.dataset = null; S.scope = null; }));
    $$('[data-exam]').forEach((a) => a.addEventListener('click', () => { S.ctx.scoresExamId = Number(a.dataset.exam); S.scope = 'exam:' + a.dataset.exam; saveScope(S.scope); }));
  };
  return dashboardHtml(model);
}

function managementHeading(title, count = '', actions = '') {
  return `<header class="management-head">
    <div class="management-title"><h1>${esc(title)}</h1>${count ? `<span class="tag">${esc(count)}</span>` : ''}</div>
    ${actions ? `<div class="management-actions">${actions}</div>` : ''}
  </header>`;
}

function managementScope(label, options) {
  const scope = scopeSelect({ ...options, label });
  return scope ? `<div class="management-scope"><label for="scopeSel">${esc(label)}</label>${scope.html}</div>` : '';
}

/* ---- 班级 ---- */
async function viewClasses() {
  let open = [];
  if (isTeacher() && !isAdmin()) {
    try { const r = await api.openClasses(); open = r.classes || []; } catch (e) { /* ignore */ }
  }
  const rows = S.classes.map((c) => `
    <li class="class-record" data-row="${c.id}">
      <div class="class-record-title">${icon('classes')}<b>${esc(c.name)}</b></div>
      <dl><div><dt>学校</dt><dd>${esc(c.school || '—')}</dd></div><div><dt>年级</dt><dd>${esc(c.grade || '—')}</dd></div>
      <div><dt>学期</dt><dd>${esc(c.term || '—')}</dd></div></dl>
      <div class="class-record-actions"><button class="btn small ghost icon-only" data-edit="${c.id}" aria-label="编辑" title="编辑">${icon('edit')}</button>
      <button class="btn small ghost icon-only" data-del="${c.id}" aria-label="删除" title="删除">${icon('trash')}</button></div>
    </li>`).join('');

  viewAfter = () => {
    const add = document.getElementById('addClassBtn');
    if (add) add.addEventListener('click', () => classForm());
    $$('[data-edit]').forEach((b) => b.addEventListener('click', () => classForm(S.classes.find((c) => c.id === Number(b.dataset.edit)))));
    $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const c = S.classes.find((x) => x.id === Number(b.dataset.del));
      const ok = await confirmDialog('删除班级', `将删除「${c.name}」及其全部学生、考试与成绩数据。删除后可在「数据安全」中一键撤销，确认删除？`);
      if (!ok) return;
      try { await api.deleteClass(c.id); toast('已删除', 'ok'); S.dataset = null; render(); } catch (e) { toast(e.message, 'err'); }
    }));
    $$('[data-claim]').forEach((b) => b.addEventListener('click', async () => {
      try { await api.claimClass(Number(b.dataset.claim)); toast('认领成功', 'ok'); S.dataset = null; render(); } catch (e) { toast(e.message, 'err'); }
    }));
  };

  async function classForm(c) {
    let teachers = [];
    if (isAdmin()) {
      try { const r = await api.users(); teachers = (r.users || []).filter((u) => u.role === 'teacher'); } catch (e) { /* ignore */ }
    }
    const m = modal(c ? '编辑班级' : '新建班级', `
      <div class="field"><label>班级名称</label><input id="cName" type="text" value="${esc(c ? c.name : '')}" placeholder="如 高一1班"></div>
      <div class="row-fields">
        <div class="field"><label>学校</label><input id="cSchool" type="text" value="${esc(c ? c.school : '')}" placeholder="如 示范中学"></div>
        <div class="field"><label>年级</label><input id="cGrade" type="text" value="${esc(c ? c.grade : '')}" placeholder="如 2026级"></div>
        <div class="field"><label>学期</label><input id="cTerm" type="text" value="${esc(c ? c.term : '')}" placeholder="如 高一上"></div>
      </div>
      ${isAdmin() && teachers.length ? `<div class="field"><label>归属教师（可多选）</label>
        <div style="display:flex;flex-wrap:wrap;gap:10px">${teachers.map((t) => `<label style="display:flex;align-items:center;gap:5px;font-size:13px"><input type="checkbox" value="${t.id}" style="width:auto;min-height:auto" ${(!c || (c.teacher_ids || []).indexOf(t.id) >= 0) ? 'checked' : ''}> ${esc(t.name || t.username)}</label>`).join('')}</div></div>` : ''}`,
      { footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="cSave">保存</button>` });
    m.querySelector('#cSave').addEventListener('click', async () => {
      const payload = {
        name: m.querySelector('#cName').value.trim(), school: m.querySelector('#cSchool').value.trim(),
        grade: m.querySelector('#cGrade').value.trim(), term: m.querySelector('#cTerm').value.trim(),
      };
      if (!payload.name) { toast('请填写班级名称', 'err'); return; }
      const boxes = m.querySelectorAll('.modal-body input[type=checkbox]');
      if (isAdmin() && boxes.length) payload.teacher_ids = Array.from(boxes).filter((x) => x.checked).map((x) => Number(x.value));
      try {
        if (c) await api.updateClass(c.id, payload); else await api.createClass(payload);
        m.remove(); toast('已保存', 'ok'); render();
      } catch (e) { toast(e.message, 'err'); }
    });
  }

  return `
  ${managementHeading('班级管理', `${S.classes.length} 个班级`, `<button class="btn primary" id="addClassBtn">${icon('plus')}新建班级</button>`)}
  <div class="card">
    ${S.classes.length ? `<ul class="class-records">${rows}</ul>` : '<div class="empty">还没有班级，点击「新建班级」添加。</div>'}
    
  </div>
  ${open.length ? `<div class="card"><h3>可认领的班级 <span class="tag">${open.length} 个</span></h3>
    <div class="twrap"><table><thead><tr><th class="l">班级</th><th>学校</th><th>年级</th><th>学生数</th><th>操作</th></tr></thead><tbody>
    ${open.map((c) => `<tr><td class="l">${esc(c.name)}</td><td>${esc(c.school || '—')}</td><td>${esc(c.grade || '—')}</td><td>${c.students}</td>
      <td><button class="btn small primary" data-claim="${c.id}">认领</button></td></tr>`).join('')}
    </tbody></table></div>
    <p class="hint">认领后即可管理该班级的学生、考试与成绩。</p></div>` : ''}`;
}

/* ---- 学生 ---- */
async function viewStudents() {
  if (!S.currentClassId) return `${managementHeading('学生名册')}<div class="card"><div class="empty">创建班级后即可添加学生。 <a class="btn small" href="#/classes">班级管理</a></div></div>`;
  const r = await api.students(S.currentClassId);
  const list = r.students || [];
  const noAcc = list.filter((s) => !s.account).length;
  const rows = list.map((s) => `
    <tr>
      <td class="roster-name l">${esc(s.name)}</td>
      <td class="roster-number"><span class="roster-label" aria-hidden="true">学号 </span>${esc(s.sno || '—')}</td>
      <td class="roster-sex"><span class="roster-label" aria-hidden="true">性别 </span>${esc(s.sex || '—')}</td>
      <td class="roster-status">${s.account ? `<span class="badge up">已开通 ${esc(s.account)}</span>` : '<span class="badge flat">未开通</span>'}</td>
      <td class="roster-actions"><div class="roster-tools"><button class="btn small ghost icon-only" data-edit="${s.id}" aria-label="编辑${esc(s.name)}" title="编辑">${icon('edit')}</button>
          ${s.account ? '' : `<button class="btn small ghost icon-only" data-mk="${s.id}" aria-label="为${esc(s.name)}开通账号" title="开通账号">${icon('key')}</button>`}
          <button class="btn small ghost icon-only" data-del="${s.id}" aria-label="删除${esc(s.name)}" title="删除">${icon('trash')}</button></div></td>
    </tr>`).join('');

  viewAfter = () => {
    document.getElementById('addStu').addEventListener('click', () => stuForm());
    document.getElementById('impStu').addEventListener('click', () => importForm());
    document.getElementById('mkAcc').addEventListener('click', () => mkForm(null));
    $$('[data-mk]').forEach((b) => b.addEventListener('click', () => mkForm(Number(b.dataset.mk))));
    $$('[data-edit]').forEach((b) => b.addEventListener('click', () => stuForm(list.find((s) => s.id === Number(b.dataset.edit)))));
    $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const s = list.find((x) => x.id === Number(b.dataset.del));
      const ok = await confirmDialog('删除学生', `将删除「${s.name}」及其全部成绩与登录账号。删除后可在「数据安全」中一键撤销，确认？`);
      if (!ok) return;
      try { await api.deleteStudent(s.id); toast('已删除', 'ok'); render(); } catch (e) { toast(e.message, 'err'); }
    }));
  };

  function stuForm(s) {
    const m = modal(s ? '编辑学生' : '新增学生', `
      <div class="row-fields">
        <div class="field"><label>姓名</label><input id="sName" type="text" value="${esc(s ? s.name : '')}"></div>
        <div class="field"><label>学号</label><input id="sSno" type="text" value="${esc(s ? s.sno : '')}"></div>
        <div class="field"><label>性别</label><input id="sSex" type="text" value="${esc(s ? s.sex : '')}" placeholder="男/女"></div>
      </div>`, { footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="sSave">保存</button>` });
    m.querySelector('#sSave').addEventListener('click', async () => {
      const payload = { name: m.querySelector('#sName').value.trim(), sno: m.querySelector('#sSno').value.trim(), sex: m.querySelector('#sSex').value.trim(), class_id: S.currentClassId };
      if (!payload.name) { toast('请填写姓名', 'err'); return; }
      try {
        if (s) await api.updateStudent(s.id, payload); else await api.createStudent(payload);
        m.remove(); toast('已保存', 'ok'); render();
      } catch (e) { toast(e.message, 'err'); }
    });
  }

  function importForm() {
    const m = modal('批量导入名单', `
      <p class="hint" style="margin:0 0 10px">每行一名学生，支持「姓名」「学号」「性别」三列。可直接从 Excel 复制后粘贴（制表符分隔），也可粘贴 CSV 文本。</p>
      <textarea id="impText" placeholder="姓名\t学号\t性别&#10;张三\t1901\t男&#10;李四\t1902\t女"></textarea>
      <p class="hint">首行可为表头（姓名/学号/性别），也可直接是数据行。已存在的同名同号学生会被跳过。</p>`,
      { width: 620, footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="impGo">开始导入</button>` });
    m.querySelector('#impGo').addEventListener('click', async () => {
      const text = m.querySelector('#impText').value;
      if (!text.trim()) { toast('请粘贴内容', 'err'); return; }
      try {
        const res = await api.importStudents({ class_id: S.currentClassId, text });
        m.remove(); toast(`导入完成：新增 ${res.added} 人，跳过 ${res.skipped} 人`, 'ok'); render();
      } catch (e) { toast(e.message, 'err'); }
    });
  }

  /* 批量开通学生账号：账号 = 学号，初始密码默认 123456 */
  function mkForm(onlyId) {
    const one = onlyId ? list.find((s) => s.id === onlyId) : null;
    if (onlyId && !one) return;
    const cls = currentClass();
    const allCount = S.classes.reduce((n, c) => n + (Number(c.students) || 0), 0) || list.length;
    const m = modal(one ? '开通账号' : '批量开通学生账号', `
      <p class="hint" style="margin:0 0 12px">账号即学生学号，开通后学生可用「学号 + 初始密码」登录查看自己的成绩分析。已开通的学生会自动跳过，可放心重复执行。</p>
      ${one ? `<div class="field"><label>学生</label><input type="text" value="${esc(one.name)}（${esc(one.sno || '缺学号')}）" disabled></div>` : `
      <div class="field"><label>范围</label>
        <label style="display:flex;gap:8px;align-items:center;font-weight:400;margin-bottom:6px"><input type="radio" name="mkScope" value="cur" checked> 当前班级（${esc(cls ? cls.name : '')}，${list.length} 人，其中 ${noAcc} 人未开通）</label>
        <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="radio" name="mkScope" value="all"> 全部班级（${allCount} 人）</label>
      </div>`}
      <div class="field"><label>初始密码</label><input id="mkPwd" type="text" value="123456"></div>
      <p class="hint">逐人计算密码散列，人数较多时请稍等片刻；建议提醒学生首次登录后修改密码。</p>`,
      { width: 580, footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="mkGo">${one ? '开通' : '开始开通'}</button>` });
    const go = m.querySelector('#mkGo');
    go.addEventListener('click', async () => {
      const password = m.querySelector('#mkPwd').value.trim();
      if (password.length < 6) { toast('初始密码至少 6 位', 'err'); return; }
      const payload = { password };
      if (one) payload.student_ids = [one.id];
      else if (m.querySelector('input[name=mkScope]:checked').value !== 'all') payload.class_id = S.currentClassId;
      go.disabled = true; go.textContent = '正在开通…';
      try {
        const res = await api.createStudentAccounts(payload);
        m.remove();
        showAccountResult(res);
        render();
      } catch (e) { go.disabled = false; go.textContent = '重试'; toast(e.message, 'err'); }
    });
  }

  function showAccountResult(res) {
    const clsName = (id) => { const c = S.classes.find((x) => Number(x.id) === Number(id)); return c ? c.name : ''; };
    const made = res.created || [], conflicts = res.conflicts || [], skipped = res.skipped || [];
    const csvText = '\ufeff姓名,账号,初始密码,班级\n' + made.map((x) => `${x.name},${x.username},${res.password},${clsName(x.class_id)}`).join('\n') + (made.length ? '\n' : '');
    const rowsHtml = made.map((x) => `<tr><td class="l">${esc(x.name)}</td><td><b>${esc(x.username)}</b></td><td>${esc(res.password)}</td><td>${esc(clsName(x.class_id) || '—')}</td></tr>`).join('');
    const conflictHtml = conflicts.length ? `
      <div style="margin-top:14px;padding:12px 14px;border-radius:var(--radius-sm);background:#fdecec">
        <b style="color:var(--down);font-size:13px">需要注意 ${conflicts.length} 人</b>
        <ul style="margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.9">${conflicts.map((x) => `<li>${esc(x.name)}（${esc(x.sno || '无学号')}）：${esc(x.reason)}</li>`).join('')}</ul>
      </div>` : '';
    const skipHtml = skipped.length ? `<p class="hint" style="margin:12px 0 0">已跳过 ${skipped.length} 人：${esc(skipped.slice(0, 6).map((x) => x.name + '（' + x.reason + '）').join('、'))}${skipped.length > 6 ? ' 等' : ''}</p>` : '';

    const m = modal('开通结果', `
      <p style="margin:0 0 12px;font-size:15px">共处理 <b>${res.total}</b> 名学生，成功开通 <b style="color:var(--up)">${made.length}</b> 个账号${made.length ? `，初始密码 <b>${esc(res.password)}</b>` : ''}。</p>
      ${made.length ? `<div class="twrap" style="max-height:320px;overflow:auto"><table><thead><tr><th class="l">姓名</th><th>账号（学号）</th><th>初始密码</th><th>班级</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>` : '<div class="empty">本次没有新建账号。</div>'}
      ${skipHtml}${conflictHtml}`,
      { width: 660, footer: `${made.length ? `<button class="btn" id="mkCsv">导出账号表 CSV</button><button class="btn ghost" id="mkCopy">复制名单</button>` : ''}<button class="btn ghost" data-close>关闭</button>` });
    const csvBtn = m.querySelector('#mkCsv');
    if (csvBtn) csvBtn.addEventListener('click', () => {
      const cls = currentClass();
      download(`学生账号_${cls ? cls.name : '全部'}_${new Date().toISOString().slice(0, 10)}.csv`, csvText, 'text/csv');
      toast('已导出账号表', 'ok');
    });
    const copyBtn = m.querySelector('#mkCopy');
    if (copyBtn) copyBtn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(csvText.replace(/^\ufeff/, '')); toast('已复制，可直接粘贴到 Excel', 'ok'); }
      catch (e) { toast('复制失败，请改用导出 CSV', 'err'); }
    });
  }

  return `
  ${managementHeading('学生名册', `${list.length} 人`, `
    <button class="btn" id="impStu">${icon('upload')}批量导入</button>
    <button class="btn" id="mkAcc" title="批量建号${noAcc ? ' · ' + noAcc + ' 人未开通' : ''}">${icon('users')}批量建号</button>
    <button class="btn primary" id="addStu">${icon('plus')}新增学生</button>`)}
  <div class="card roster-panel">
    ${list.length ? `<div class="twrap roster-wrap"><table aria-label="学生名册"><thead><tr><th class="l">姓名</th><th>学号</th><th>性别</th><th>账号状态</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">名册为空，点击「批量导入」粘贴学生名单。</div>'}
    
  </div>`;
}

/* ---- 考试 ---- */
async function viewExams() {
  await ensureDataset();
  const st = A.getState();
  const all = st.exams;
  const res = syncScope();
  const list = res.exams;
  const rows = list.slice().reverse().map((e) => `
    <tr>
      <td class="l"><b>${esc(e.name)}</b><br><span class="hint">${esc(e.short || '')}</span></td>
      <td>${esc(e.term || '—')}</td><td>${esc(e.date || '—')}</td>
      <td>${Object.keys(e.subjects || {}).map((k) => esc(e.subjects[k].name)).join('、')}</td>
      <td>${e.total_full}</td>
      <td>${(e.class_ids || []).map((id) => esc((S.classes.find((c) => c.id === id) || {}).name || id)).join('、')}</td>
      <td><button class="btn small ghost icon-only" data-edit="${e.id}" aria-label="编辑" title="编辑">${icon('edit')}</button>
          <button class="btn small ghost icon-only" data-del="${e.id}" aria-label="删除" title="删除">${icon('trash')}</button></td>
    </tr>`).join('');

  viewAfter = () => {
    bindScopeBar();
    $$('[data-open-exam]').forEach(a=>a.addEventListener('click',()=>{S.ctx.scoresExamId=Number(a.dataset.openExam);S.scope='exam:'+a.dataset.openExam;saveScope(S.scope);}));
    document.getElementById('addExam').addEventListener('click', () => examForm());
    $$('[data-edit]').forEach((b) => b.addEventListener('click', () => examForm(all.find((e) => String(e.id) === String(b.dataset.edit)))));
    $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const e = all.find((x) => String(x.id) === String(b.dataset.del));
      const ok = await confirmDialog('删除考试', `将删除「${e.name}」及其全部成绩。删除后可在「数据安全」中一键撤销，确认？`);
      if (!ok) return;
      try { await api.deleteExam(e.id); toast('已删除', 'ok'); S.dataset = null; render(); } catch (err) { toast(err.message, 'err'); }
    }));
  };

  function examForm(e) {
    const subjects = e ? Object.entries(e.subjects).map(([code, v]) => ({ code, name: v.name, full: v.full })) : [{ code: 'yw', name: '语文', full: 150 }, { code: 'sx', name: '数学', full: 150 }, { code: 'yy', name: '英语', full: 150 }];
    const combos = e ? Object.entries(e.combos || {}).map(([k, v]) => ({ key: k, name: v.name, subjects: v.subjects })) : [];
    const m = modal(e ? '编辑考试' : '新建考试', `
      <div class="row-fields">
        <div class="field"><label>考试名称</label><input id="eName" type="text" value="${esc(e ? e.name : '')}" placeholder="如 高一第一次考试"></div>
        <div class="field"><label>简称</label><input id="eShort" type="text" value="${esc(e ? e.short : '')}" placeholder="如 第一次"></div>
        <div class="field"><label>学期</label><input id="eTerm" type="text" list="termOpts" value="${esc(e ? e.term : '')}" placeholder="如 高一上"><datalist id="termOpts">${['高一上', '高一下', '高二上', '高二下', '高三上', '高三下'].map((t) => `<option value="${t}"></option>`).join('')}</datalist></div>
        <div class="field"><label>考试日期</label><input id="eDate" type="date" value="${esc(e ? e.date : '')}"></div>
      </div>
      <div class="field"><label>参与班级</label>
        <div id="eClasses" style="display:flex;flex-wrap:wrap;gap:10px">${S.classes.map((c) => `<label style="display:flex;align-items:center;gap:5px;font-size:13px"><input type="checkbox" value="${c.id}" style="width:auto;min-height:auto" ${(!e || (e.class_ids || []).indexOf(c.id) >= 0) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}</div>
        <p class="hint" style="margin-top:4px">勾选多个班级即为年级统考，系统会跨班计算「级名次」。</p>
      </div>
      <div class="field"><label>科目与满分</label>
        <div style="display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap">
          <button class="btn small" type="button" data-preset="six">理科六科（语数英+物化生）</button>
          <button class="btn small" type="button" data-preset="arts">文科六科（语数英+政史地）</button>
          <button class="btn small" type="button" data-preset="chinese9">九科（+政史地）</button>
          <button class="btn small icon-only" type="button" id="addSubj" aria-label="添加科目" title="添加科目">${icon('plus')}</button>
        </div>
        <div id="subjList"></div>
      </div>
      <div class="field"><label>选科组合（可选）</label>
        <div id="comboList"></div>
        <button class="btn small icon-only" type="button" id="addCombo" style="margin-top:6px" aria-label="添加组合" title="添加组合">${icon('plus')}</button>
        <p class="hint">用于「选科组合对比」，例如 物化生＝语数英+物化生，历史组合＝语数英+政史地。</p>
      </div>`,
      { width: 700, footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="eSave">保存</button>` });

    const state = { subjects: subjects.slice(), combos: combos.slice() };
    const PRESETS = {
      arts: [['yw', '语文', 150], ['sx', '数学', 150], ['yy', '英语', 150], ['zz', '政治', 100], ['ls', '历史', 100], ['dl', '地理', 100]],
      six: [['yw', '语文', 150], ['sx', '数学', 150], ['yy', '英语', 150], ['wl', '物理', 100], ['hx', '化学', 100], ['sw', '生物', 100]],
      chinese9: [['yw', '语文', 150], ['sx', '数学', 150], ['yy', '英语', 150], ['wl', '物理', 100], ['hx', '化学', 100], ['sw', '生物', 100], ['zz', '政治', 100], ['ls', '历史', 100], ['dl', '地理', 100]],
    };
    function drawSubjects() {
      const box = m.querySelector('#subjList');
      box.innerHTML = state.subjects.map((s, i) => `
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
          <input type="text" data-i="${i}" data-f="name" value="${esc(s.name)}" style="flex:2" placeholder="科目名">
          <input type="number" data-i="${i}" data-f="full" value="${s.full}" style="flex:1;max-width:110px" placeholder="满分">
          <button class="btn small ghost icon-only" type="button" data-rm="${i}" aria-label="删除" title="删除">${icon('trash')}</button>
        </div>`).join('') || '<div class="hint">请添加科目</div>';
      box.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
        state.subjects[Number(inp.dataset.i)][inp.dataset.f] = inp.dataset.f === 'full' ? Number(inp.value) || 0 : inp.value;
      }));
      box.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { state.subjects.splice(Number(b.dataset.rm), 1); drawSubjects(); }));
    }
    function drawCombos() {
      const box = m.querySelector('#comboList');
      box.innerHTML = state.combos.map((c, i) => `
        <div style="border:1px solid var(--line);border-radius:10px;padding:10px;margin-bottom:8px">
          <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
            <input type="text" data-ci="${i}" value="${esc(c.name)}" style="flex:1" placeholder="组合名称">
            <button class="btn small ghost icon-only" type="button" data-crm="${i}" aria-label="删除" title="删除">${icon('trash')}</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px">${state.subjects.map((s) => `<label style="display:flex;align-items:center;gap:4px;font-size:12.5px"><input type="checkbox" data-ci="${i}" data-code="${s.code || s.name}" style="width:auto;min-height:auto" ${c.subjects.indexOf(s.code || s.name) >= 0 ? 'checked' : ''}> ${esc(s.name)}</label>`).join('')}</div>
        </div>`).join('') || '<div class="hint">未设置选科组合</div>';
      box.querySelectorAll('[data-ci]').forEach((el) => el.addEventListener('change', () => {
        const i = Number(el.dataset.ci);
        if (el.type === 'checkbox') {
          const code = el.dataset.code;
          const arr = state.combos[i].subjects;
          const k = arr.indexOf(code);
          if (el.checked && k < 0) arr.push(code); else if (!el.checked && k >= 0) arr.splice(k, 1);
        } else state.combos[i].name = el.value;
      }));
      box.querySelectorAll('[data-crm]').forEach((b) => b.addEventListener('click', () => { state.combos.splice(Number(b.dataset.crm), 1); drawCombos(); }));
    }
    drawSubjects(); drawCombos();

    m.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
      state.subjects = PRESETS[b.dataset.preset].map(([code, name, full]) => ({ code, name, full }));
      drawSubjects(); drawCombos();
    }));
    m.querySelector('#addSubj').addEventListener('click', () => { state.subjects.push({ code: '', name: '', full: 100 }); drawSubjects(); drawCombos(); });
    m.querySelector('#addCombo').addEventListener('click', () => { state.combos.push({ key: '', name: '组合' + (state.combos.length + 1), subjects: [] }); drawCombos(); });

    m.querySelector('#eSave').addEventListener('click', async () => {
      const classIds = Array.from(m.querySelectorAll('#eClasses input:checked')).map((x) => Number(x.value));
      if (!classIds.length) { toast('请至少选择一个班级', 'err'); return; }
      const name = m.querySelector('#eName').value.trim();
      if (!name) { toast('请填写考试名称', 'err'); return; }
      const subs = {};
      state.subjects.forEach((s) => {
        const nm = String(s.name).trim();
        if (!nm) return;
        const code = s.code || CODE_OF[nm] || ('s' + Object.keys(subs).length);
        subs[code] = { name: nm, full: Number(s.full) || 100 };
      });
      if (!Object.keys(subs).length) { toast('请至少设置一个科目', 'err'); return; }
      const comboObj = {};
      state.combos.forEach((c, i) => {
        const cs = c.subjects.filter((k) => subs[k]);
        if (!cs.length) return;
        comboObj[c.key || ('c' + (i + 1))] = { name: c.name || ('组合' + (i + 1)), subjects: cs };
      });
      const payload = {
        name, short: m.querySelector('#eShort').value.trim() || name.slice(0, 4),
        term: m.querySelector('#eTerm').value.trim(), date: m.querySelector('#eDate').value,
        class_ids: classIds, subjects: subs, combos: comboObj,
      };
      try {
        if (e) await api.updateExam(e.id, payload); else await api.createExam(payload);
        m.remove(); toast('已保存', 'ok'); S.dataset = null; render();
      } catch (err) { toast(err.message, 'err'); }
    });
  }

  return `
  ${managementHeading('考试管理', `${list.length} / ${all.length} 场`, `<button class="btn primary" id="addExam">${icon('plus')}新建考试</button>`)}
  <div class="card">
    ${managementScope('查看范围')}
    ${list.length ? `${UI.examTimeline(list,st.students)}${UI.disclosure('exam-table','表格与删除操作','保留完整考试字段与原有管理操作',`<div class="twrap"><table><thead><tr><th class="l">考试</th><th>学期</th><th>日期</th><th>科目</th><th>总分</th><th>参与班级</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div>`)} ` : `<div class="empty">${all.length ? '该范围内没有考试，可以切换查看范围或新建考试。' : '还没有考试安排，点击「新建考试」添加。'}</div>`}
  </div>`;
}

const CODE_OF = { 语文: 'yw', 数学: 'sx', 英语: 'yy', 物理: 'wl', 化学: 'hx', 生物: 'sw', 政治: 'zz', 历史: 'ls', 地理: 'dl', 技术: 'js' };

/* ---- 成绩录入 ---- */
async function viewScores() {
  await ensureDataset();
  const st = A.getState();
  if (!st.exams.length) return `${managementHeading('成绩录入')}<div class="card"><div class="empty">创建考试后即可录入成绩。 <a class="btn small" href="#/exams">考试管理</a></div></div>`;
  let res = syncScope();
  if (S.ctx.scoresExamId && st.exams.some((e) => String(e.id) === String(S.ctx.scoresExamId))) {
    S.scope = 'exam:' + S.ctx.scoresExamId;
    saveScope(S.scope);
    res = syncScope();
  }
  const eid = res.exams[res.exams.length - 1].id;
  S.ctx.scoresExamId = eid;
  const r = await api.examScores(eid);
  const exam = r.exam;
  const subKeys = Object.keys(exam.subjects);
  const scoreGroupDefs = scoreGroupDefinitions(exam);

  const head = `<tr><th class="l">姓名</th>${subKeys.map((k) => `<th>${esc(exam.subjects[k].name)}<br><span class="hint">/${exam.subjects[k].full}</span></th>`).join('')}${scoreGroupDefs.map(group => `<th>${group.name}<br><span class="hint">${group.available ? "/" + fmt(group.full) : "本场未开齐"}</span></th><th>班/级</th>`).join('')}</tr>`;
  const body = r.rows.map((row) => `<tr data-sid="${row.student_id}">
    <td class="name">${esc(row.name)}<br><span class="hint">${esc(row.sno || '')}</span></td>
    ${subKeys.map((k) => `<td><input type="number" min="0" max="${exam.subjects[k].full}" step="0.5" inputmode="decimal" data-k="${k}" value="${valid(((row.subs || {})[k] || {}).s) ? ((row.subs[k]).s) : ''}" placeholder="—"></td>`).join('')}
    ${scoreGroupDefs.map(group => {
      const value = (row.score_groups || calculateScoreGroups(exam, row))[group.key];
      return `<td class="calc" data-group="${group.key}">${fmt(value.s, 1)}</td><td class="calc" data-group-rank="${group.key}">${valid(value.cr) ? value.cr + '/' + (valid(value.gr) ? value.gr : '—') : '—'}</td>`;
    }).join('')}
  </tr>`).join('');

  const mobileSubject = subKeys.includes(S.ctx.scoreMobileSubject) ? S.ctx.scoreMobileSubject : subKeys[0];
  S.ctx.scoreMobileSubject = mobileSubject;
  const mobileSubjectOptions = subKeys.map((k) => `<option value="${esc(k)}" ${k === mobileSubject ? 'selected' : ''}>${esc(exam.subjects[k].name)}</option>`).join('');
  function mobileSummaryHtml(row) {
    const groups = row.score_groups || calculateScoreGroups(exam, row);
    return scoreGroupDefs.map((group) => {
      const value = groups[group.key] || {};
      return `<span>${esc(group.name)} <b>${valid(value.s) ? fmt(value.s, 1) : '—'}</b></span>`;
    }).join('');
  }
  function mobileCardHtml(row, key) {
    const value = (row.subs || {})[key] || {};
    const search = [row.name || '', row.sno || ''].join(' ').toLocaleLowerCase();
    return `<article class="mobile-score-card" data-mobile-sid="${row.student_id}" data-search="${esc(search)}">
      <header><b>${esc(row.name)}</b><small>${esc(row.sno || '')}</small></header>
      <label class="mobile-score-field"><span>${esc(exam.subjects[key].name)} / ${fmt(exam.subjects[key].full)}</span>
        <input type="number" min="0" max="${exam.subjects[key].full}" step="0.5" inputmode="decimal" data-mobile-score="1" data-sid="${row.student_id}" data-k="${esc(key)}" value="${valid(value.s) ? esc(value.s) : ''}" placeholder="缺考留空" aria-label="${esc(row.name)} ${esc(exam.subjects[key].name)}成绩">
      </label><div class="mobile-score-summary">${mobileSummaryHtml(row)}</div>
    </article>`;
  }
  function renderMobileScores() {
    const list = document.getElementById('mobileScoreList');
    if (!list) return;
    const key = document.getElementById('scoreMobileSubject')?.value || mobileSubject;
    const rows = r.rows.map((row) => {
      const tr = document.querySelector('#entryGrid tbody tr[data-sid="' + row.student_id + '"]');
      const subs = { ...(row.subs || {}) };
      tr?.querySelectorAll('input[data-k]').forEach((input) => { subs[input.dataset.k] = { s: input.value.trim() === '' ? null : Number(input.value) }; });
      return { ...row, subs, score_groups: calculateScoreGroups(exam, { subs }) };
    });
    list.innerHTML = rows.map((row) => mobileCardHtml(row, key)).join('');
    const query = (document.getElementById('scoreMobileSearch')?.value || '').trim().toLocaleLowerCase();
    list.querySelectorAll('.mobile-score-card').forEach((card) => { card.hidden = !!query && !card.dataset.search.includes(query); });
  }
  function setScoreStatus(text, dirty = false) {
    const status = document.getElementById('scoreMobileStatus');
    if (status) { status.textContent = text; status.classList.toggle('is-dirty', dirty); }
  }
  function markScoresDirty() { setScoreStatus('有未保存修改', true); }
  function updateMobileScoreCard(tr) {
    const card = document.querySelector('.mobile-score-card[data-mobile-sid="' + tr.dataset.sid + '"]');
    if (!card) return;
    const key = document.getElementById('scoreMobileSubject')?.value || mobileSubject;
    const tableInput = [...tr.querySelectorAll('input[data-k]')].find((input) => input.dataset.k === key);
    const mobileInput = [...card.querySelectorAll('input[data-mobile-score]')].find((input) => input.dataset.k === key);
    if (tableInput && mobileInput && document.activeElement !== mobileInput) mobileInput.value = tableInput.value;
    const subs = Object.fromEntries([...tr.querySelectorAll('input[data-k]')].map((input) => [input.dataset.k, { s: input.value.trim() === '' ? null : Number(input.value) }]));
    const summary = card.querySelector('.mobile-score-summary');
    if (summary) summary.innerHTML = mobileSummaryHtml({ subs, score_groups: calculateScoreGroups(exam, { subs }) });
  }

  viewAfter = () => {
    const saveBar = document.querySelector('.mobile-score-save');
    if (saveBar) document.querySelector('.shell')?.appendChild(saveBar);
    bindScopeBar(() => { S.ctx.scoresExamId = null; render(); });
    document.getElementById('saveScores').addEventListener('click', save);
    document.getElementById('saveScoresSticky').addEventListener('click', save);
    const mobileSubjectSelect = document.getElementById('scoreMobileSubject');
    mobileSubjectSelect.addEventListener('change', () => { S.ctx.scoreMobileSubject = mobileSubjectSelect.value; renderMobileScores(); });
    document.getElementById('scoreMobileSearch').addEventListener('input', renderMobileScores);
    const mobileList = document.getElementById('mobileScoreList');
    mobileList.addEventListener('input', (event) => {
      const input = event.target.closest('input[data-mobile-score]');
      if (!input) return;
      const row = document.querySelector('#entryGrid tbody tr[data-sid="' + input.dataset.sid + '"]');
      const tableInput = row && [...row.querySelectorAll('input[data-k]')].find((item) => item.dataset.k === input.dataset.k);
      if (!row || !tableInput) return;
      tableInput.value = input.value;
      recalcRow(row); updateMobileScoreCard(row); markScoresDirty();
    });
    renderMobileScores();
    document.getElementById('pasteScores').addEventListener('click', pasteDialog);
    document.getElementById('importScores').addEventListener('click', importDialog);
    document.getElementById('exportScores').addEventListener('click', async () => {
      try { const res = await api.exportCsv(S.currentClassId, eid); download(`${exam.name}_成绩明细.csv`, res.csv); } catch (e) { toast(e.message, 'err'); }
    });
    const grid = document.getElementById('entryGrid');
    grid.addEventListener('input', (ev) => {
      if (ev.target.tagName !== 'INPUT') return;
      const row = ev.target.closest('tr');
      recalcRow(row); updateMobileScoreCard(row); markScoresDirty();
    });
    // 支持 Tab/Enter 在网格中移动（浏览器默认已支持 Tab）
  };

  function recalcRow(tr) {
    const subs = {};
    tr.querySelectorAll('input[data-k]').forEach(input => { subs[input.dataset.k] = { s: input.value.trim() === '' ? null : Number(input.value) }; });
    const groups = calculateScoreGroups(exam, { subs });
    tr.querySelectorAll('[data-group]').forEach(cell => { cell.textContent = fmt(groups[cell.dataset.group].s, 1); });
    tr.querySelectorAll('[data-group-rank]').forEach(cell => { cell.textContent = '待保存'; });
  }

  async function save() {
    const rows = $$('#entryGrid tbody tr').map((tr) => {
      const subs = {};
      tr.querySelectorAll('input').forEach((i) => { const v = i.value.trim(); subs[i.dataset.k] = v === '' ? null : Number(v); });
      return { student_id: Number(tr.dataset.sid), subs };
    });
    if (!rows.length) { toast('没有可保存的数据', 'err'); return; }
    const buttons = [...document.querySelectorAll('#saveScores, #saveScoresSticky')];
    buttons.forEach((button) => { button.disabled = true; });
    setScoreStatus('正在保存…');
    try {
      const res = await api.saveScores(eid, rows);
      toast(`保存成功（${res.saved} 条），排名已自动重算`, 'ok');
      S.dataset = null;
      await render();
    } catch (e) { setScoreStatus('保存失败，修改仍保留', true); toast(e.message, 'err'); } finally {
      document.querySelectorAll('#saveScores, #saveScoresSticky').forEach((button) => { button.disabled = false; });
    }
  }

  function pasteDialog() {
    const m = modal('从 Excel 粘贴成绩', `
      <p class="hint" style="margin:0 0 10px">从 Excel 中复制「姓名 + 各科分数」区域后粘贴到下方。第一列须为姓名（或学号），后续列按当前考试的科目顺序排列。</p>
      <textarea id="pasteText" placeholder="姓名\t语文\t数学\t英语&#10;张三\t104\t111\t118"></textarea>`,
      { width: 640, footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="pasteGo">应用到表格</button>` });
    m.querySelector('#pasteGo').addEventListener('click', () => {
      const text = m.querySelector('#pasteText').value.replace(/\r/g, '');
      if (!text.trim()) { toast('请粘贴内容', 'err'); return; }
      const lines = text.split('\n').filter((l) => l.trim());
      const delim = lines[0].indexOf('\t') >= 0 ? '\t' : ',';
      let start = 0;
      const first = lines[0].split(delim).map((x) => x.trim());
      if (first[0] && !/^\d/.test(first[0]) && !isNaN(0)) { /* 判断表头 */ }
      const rowsByName = new Map();
      lines.forEach((line, idx) => {
        const parts = line.split(delim).map((x) => x.trim());
        if (idx === 0 && (parts[0] === '姓名' || parts[0] === '名字')) { start = 1; return; }
        rowsByName.set(parts[0], parts);
      });
      let hit = 0;
      $$('#entryGrid tbody tr').forEach((tr) => {
        const nm = tr.querySelector('.name').childNodes[0].textContent.trim();
        const parts = rowsByName.get(nm);
        if (!parts) return;
        subKeys.forEach((k, i) => {
          const v = parts[i + 1];
          const inp = tr.querySelector(`input[data-k="${k}"]`);
          if (inp && v !== undefined && v !== '' && Number.isFinite(Number(v))) inp.value = v;
        });
        recalcRow(tr);
        hit += 1;
      });
      m.remove();
      if (hit) { renderMobileScores(); markScoresDirty(); }
      toast(`已填充 ${hit} 名学生的成绩，请核对后点击保存`, hit ? 'ok' : 'err');
    });
  }

  function importDialog() {
    const m = modal('导入成绩（CSV/文本）', `
      <p class="hint" style="margin:0 0 10px">粘贴带表头的成绩表：包含「姓名」列（建议同时有「学号」列），以及以科目名命名的分数列。系统会自动匹配并写入，随后重算排名。</p>
      <textarea id="impT" placeholder="姓名,学号,语文,数学,英语&#10;张三,1901,104,111,118" style="min-height:180px"></textarea>`,
      { width: 660, footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="impGo">导入</button>` });
    m.querySelector('#impGo').addEventListener('click', async () => {
      const text = m.querySelector('#impT').value;
      if (!text.trim()) { toast('请粘贴内容', 'err'); return; }
      try {
        const res = await api.importScores(eid, { text });
        let msg = `导入成功 ${res.saved} 条`;
        if (res.unmatched && res.unmatched.length) msg += `，未匹配 ${res.unmatched.length} 条（${res.unmatched.slice(0, 5).join('、')}…）`;
        toast(msg, 'ok');
        m.remove(); S.dataset = null; render();
      } catch (e) { toast(e.message, 'err'); }
    });
  }

  return `
  ${managementHeading('成绩录入', `${r.rows.length} 人`, `
    <button class="btn" id="pasteScores" title="从 Excel 粘贴">${icon('copy')}粘贴成绩</button>
    <button class="btn" id="importScores">${icon('upload')}导入 CSV</button>
    <button class="btn" id="exportScores">${icon('download')}导出</button>
    <button class="btn primary" id="saveScores">${icon('save')}保存成绩</button>`)}
  <div class="card">
    ${managementScope('录入考试', { singleOnly: true, token: 'exam:' + eid })}
    <div class="mobile-score-workflow" aria-label="手机成绩录入">
      <div class="mobile-score-controls"><label for="scoreMobileSubject">录入科目</label><select id="scoreMobileSubject">${mobileSubjectOptions}</select>
        <label for="scoreMobileSearch">查找学生</label><input id="scoreMobileSearch" type="search" placeholder="输入姓名或学号"></div>
      <div id="mobileScoreList" class="mobile-score-list"></div>
    </div>
    <div id="entryGridWrap" class="twrap" style="max-height:64dvh;overflow:auto">
      <table class="entry-table" id="entryGrid"><thead>${head}</thead><tbody>${body}</tbody></table>
    </div>
    <div class="mobile-score-save"><span id="scoreMobileStatus" aria-live="polite">已保存</span><button class="btn primary" id="saveScoresSticky">${icon('save')}保存成绩</button></div>
  </div>`;
}

/* ---- 班级分析 ---- */
async function viewAnalysis() {
  await ensureDataset();
  const st = A.getState();
  const className = currentClass()?.name || '当前班级';
  const header = controls => UI.reportHeading('班级成绩分析', '', controls);
  if (!st.exams.length) return classReportShell(className, header('') + `<div class="empty ca-empty">本班还没有考试，暂时无法生成分析。<br><a class="btn" href="#/exams">前往考试管理</a></div>`);
  const res = syncScope();
  const scopeName = res.single ? res.exams[0].name : `${res.token === 'all' ? '全部考试' : res.label || '所选范围'} · ${res.exams.length} 场`;
  const nav = UI.reportNav([['class-overview','总览'],['class-subjects','学科表现'],['class-students','学生表现'],['class-evidence','详细证据']]);
  const groupDetail = analysisDetail('文理科与总成绩', `逐场查看文科、理科和总成绩的完整人数、均分及极值。`, scoreGroupsReport(res.exams, st.students, st.classStats), '查看分类汇总')
    + analysisDetail('班级成长轨迹', '', `<div class="card">${A.rangeClassTrend(st.exams)}</div>`, '放大趋势图', { context: `全部历史 · ${st.exams.length} 场` });
  const exportCard = `<div class="ca-export"><span>${esc(scopeName)}</span><button type="button" class="btn small icon-only" id="expClass" aria-label="导出成绩明细 CSV" title="导出成绩明细 CSV">${icon('download')}</button></div>`;

  viewAfter = () => {
    const page = document.querySelector('.ca-page');
    bindScopeBar();
    bindClassNavigation(page);
    bindAnalysisDetails(page);
    bindScoreLeaderboards(document, {
      students: st.students, exams: res.exams,
      previousExam: res.single ? st.exams[st.exams.findIndex(exam => String(exam.id) === String(res.exams[0].id)) - 1] : null,
      onChange: kind => { S.ctx.scoreBoardKind = kind; },
    });
    const b = document.getElementById('expClass');
    if (b) b.addEventListener('click', () => {
      const rows = A.exportRows(A.getState().students, res.exams);
      download(`${(currentClass() || {}).name || '班级'}_${res.single ? res.exams[0].name : '区间'}_成绩明细.csv`, rowsToCsv(rows));
      toast(`已导出 ${rows.length - 1} 行`, 'ok');
    });
  };

  const body = res.single ? analysisSingle(st, res.exams[0], groupDetail, exportCard)
    : analysisRange(st, res.exams, groupDetail, exportCard);
  return classReportShell(`${className} · ${scopeName}`, header(scopeBarHtml({ title:'查看范围' })) + nav + body);
}

/** 单场：本次快照 + 与上一场对比。 */
function analysisSingle(st, curE, groupDetail, exportCard) {
  const eid = curE.id;
  const all = st.exams;
  const idx = all.findIndex((e) => String(e.id) === String(eid));
  const prevE = idx > 0 ? all[idx - 1] : null;

  // 名次变化榜
  let chg = '<div class="empty">暂无可用的上一场名次记录。</div>';
  if (prevE) {
    const list = UI.rankChanges(st.students,prevE,curE);
    chg = A.hbars([...new Map(list.slice(0,8).concat(list.slice(-8).reverse()).map(x=>[x.id,x])).values()], '记录级名次变化（正值=名次上升）');
  }

  // 分布
  const scores = A.completeTotalScores(eid);
  const dist = A.distChart(scores, 50) + `<p class="hint">完整总分 ${scores.length} 人 · 总分均分 ${fmt(avg(scores))} · 最高 ${fmt(scores[0], 0)} · 最低 ${fmt(scores[scores.length - 1], 0)}</p>`;

  // 仪表盘 + 得分率构成
  const singleRates = A.totalRates(eid);
  const singleExt = rateExtent(singleRates);
  const vizRow = `<div class="grid c2">
    <div class="card"><h3>班均得分率 <span class="tag">${esc(curE.name)}</span></h3>
      <div class="viz">${A.gauge(A.examAvgRate(curE).avg, { label: '本场总分得分率', title: '本场班均得分率仪表盘' })}</div>
      ${miniRow([{ l: '完整总分', v: singleRates.length }, { l: '最高', v: classRateText(singleExt.max) }, { l: '最低', v: classRateText(singleExt.min) }])}
      <p class="hint">班内完整总分得分率的均值；部分录入不计入。</p></div>
    <div class="card"><h3>得分率构成 <span class="tag">${scores.length} 人</span></h3>
      ${A.donutChart(A.bandCounts(singleRates), { title: '本场总分得分率四档', unit: '人', small: '参考人数' })}
      <p class="hint">优秀 ≥80%、良好 70~80%、及格 60~70%、待提高 &lt;60%。</p></div>
  </div>`;

  // 分类成绩榜：仅切换榜单，保留其余图表的总成绩口径。
  const leaderboard = scoreLeaderboard(st.students, [curE], { kind: S.ctx.scoreBoardKind, previousExam: prevE });

  // 各科统计
  const subRows = A.ekeys(eid).map((k) => {
    const t = A.subjectStat(eid, k);
    return `<tr><td class="l">${esc(A.subjName(k))}</td><td>${A.fullOf(eid, k)}</td><td>${fmt(t.avg)}</td>
      <td>${fmt(t.max)} / ${fmt(t.min)}</td><td class="ca-names">${(t.maxNames || []).map(esc).join('、') || '—'}</td>
      <td>${t.n ? fmt((t.pass / t.n) * 100) + '%' : '—'}</td><td>${t.n ? fmt((t.exc / t.n) * 100) + '%' : '—'}</td></tr>`;
  }).join('');

  // 偏科榜
  const pks = A.classStudents(eid).map((s) => ({ s, v: A.rankDispersion(eid, s) })).filter((x) => valid(x.v)).sort((a, b) => b.v - a.v).slice(0, 10);
  const pm = Math.max(1, ...pks.map((x) => x.v));
  const pkHtml = pks.map(({ s, v }) => `<div class="pkrow"><span class="nm">${esc(s.name)}</span><span class="tr"><i style="width:${(v / pm) * 100}%"></i></span><span class="vl">${fmt(v)}</span></div>`).join('') || '<div class="empty">暂无数据</div>';

  // 选科倾向
  let nw = 0; let nl = 0;
  A.classStudents(eid).forEach((s) => {
    const c = (s.exams[String(eid)] || {}).combos || {};
    if (c.wlh && valid(c.wlh.gr) && c.lscomb && valid(c.lscomb.gr)) { if (c.wlh.gr < c.lscomb.gr) nw += 1; else nl += 1; }
  });

  const issues = A.audit([curE]);
  const koujing = `${esc(curE.name)}：${Object.values(curE.subjects).map(s => esc(s.name) + ' ' + fmt(s.full)).join('、')}；总分满分 ${fmt(curE.total_full)}。`;

  const subjects = analysisDetail('各科统计', '查看各科均分、最高 / 最低分、及格率与优秀率。',
    classStatsTable('单场学科统计',['科目','满分','均分','最高 / 最低','最高分获得者','及格率','优秀率'],subRows,'及格线为单科满分的 60%，优秀线为 80%。各科只统计有效成绩。'),'查看完整表')
    + analysisDetail('单科横向观察', '', A.subjectSweep(st.exams),'查看对照', { context: `全部历史 · ${st.exams.length} 场` });
  const students = `${leaderboard}` + analysisDetail('名次变化与学科均衡','查看记录级名次变化，以及学生各科学业表现的差异。',
    `<div class="card"><h3>级名次变化榜</h3>${chg}<p class="hint">仅展示记录名次之差。各场参考范围可能不同，不能据此断定进步。</p></div><div class="card"><h3>学科名次离散度前 10</h3>${pkHtml}<p class="hint">至少 3 科有可比名次；按各科参考人数换算相对位置。</p></div>`,'查看依据');
  const evidence = groupDetail
    + analysisDetail('成绩分布与得分率构成', `${scores.length} 人有完整总分。`, `${vizRow}<div class="card"><h3>总分分布</h3>${dist}</div>`, '放大分布图')
    + analysisDetail('选科组合观察','仅比较两组均有有效记录的级名次。',`<div class="xk"><div>物化生组合名次更优<div class="v">${nw} 人</div></div><div>历史组合名次不低于物化生<div class="v">${nl} 人</div></div></div><p class="hint">同名次归入后一组。选科还需结合兴趣与目标专业。</p>`,'查看组合')
    + analysisDetail('数据检查与统计口径', `${issues.length} 项检查结果；核对本场科目与满分。`, `${issueListHtml(issues, true)}<p class="hint">${koujing}<br>跨考试比较使用得分率；同分名次并列。检查不改动任何成绩。</p>`,'查看检查');
  return `<div class="ca-overview" id="class-overview" tabindex="-1">${UI.classHighlights(st,[curE],prevE)}</div>`
    + classDetailIndex({subjects, students, evidence, exportCard});
}

/** 区间：多场考试折成一份统计，跨卷一律用得分率。 */
function analysisRange(st, ex, groupDetail, exportCard) {
  const ov = A.rangeOverview(ex);
  const span = SCOPE.scopeSpan(ex);

  // 下方原有分布继续使用总成绩；分类榜单独按所选类别计算。
  const board = A.rangeBoard(ex);
  const leaderboard = scoreLeaderboard(st.students, ex, { kind: S.ctx.scoreBoardKind });

  // 平均得分率分布
  const rates = board.map((x) => x.a.avgRate).filter(valid);
  const dist = A.distChart(rates, 10, '%') + `<p class="hint">参考 ${rates.length} 人 · 区间平均得分率 ${classRateText(avg(rates))} · 最高 ${classRateText(rates[0])} · 最低 ${classRateText(rates[rates.length - 1])}</p>`;

  // 各科区间统计
  const keys = Array.from(new Set(ex.flatMap((e) => Object.keys(e.subjects || {}))))
    .sort((a, b) => st.ALL.indexOf(a) - st.ALL.indexOf(b));
  const subRows = keys.map((k) => {
    const t = A.rangeSubjectStat(ex, k);
    return `<tr><td class="l">${esc(A.subjName(k))}</td><td>${t.exams}/${ex.length}</td>
      <td>${t.multiFull ? '不一' : t.full}</td><td>${fmt(t.rawAvg)}</td><td><b>${classRateText(t.avgRate)}</b></td>
      <td>${classRateText(t.minRate)} ~ ${classRateText(t.maxRate)}</td><td class="ca-names">${(t.topNames || []).slice(0, 3).map(esc).join('、') || '—'}</td>
      <td>${t.n ? fmt((t.pass / t.n) * 100) + '%' : '—'}</td><td>${t.n ? fmt((t.exc / t.n) * 100) + '%' : '—'}</td></tr>`;
  }).join('');

  // 偏科榜（区间平均）
  const pks = st.students.map((s) => ({ s, v: A.rangeDispersion(ex, s) })).filter((x) => valid(x.v)).sort((a, b) => b.v - a.v).slice(0, 10);
  const pm = Math.max(1, ...pks.map((x) => x.v));
  const pkHtml = pks.map(({ s, v }) => `<div class="pkrow"><span class="nm">${esc(s.name)}</span><span class="tr"><i style="width:${(v / pm) * 100}%"></i></span><span class="vl">${fmt(v)}</span></div>`).join('') || '<div class="empty">暂无数据</div>';

  // 选科倾向（区间平均名次）
  let nw = 0; let nl = 0;
  st.students.forEach((s) => {
    const avgGr = (ck) => {
      const vs = ex.map((e) => {
        const c = ((s.exams[String(e.id)] || {}).combos || {})[ck];
        return c && valid(c.gr) ? c.gr : null;
      }).filter(valid);
      return vs.length ? avg(vs) : null;
    };
    const a1 = avgGr('wlh');
    const a2 = avgGr('lscomb');
    if (valid(a1) && valid(a2)) { if (a1 < a2) nw += 1; else nl += 1; }
  });

  const issues = A.audit(ex);
  const koujing = ex.map((e) => `· ${esc(e.name)}${e.term ? `（${esc(e.term)}）` : ''}：${Object.values(e.subjects).map(s => esc(s.name) + ' ' + fmt(s.full)).join('、')}，总分满分 ${fmt(e.total_full)}`).join('<br>');

  // 仪表盘 + 得分率构成（区间口径：先折得分率再取平均）
  const boardRates = rates;
  const boardExt = rateExtent(boardRates);
  const vizRow = `<div class="grid c2">
    <div class="card"><h3>区间班均得分率 <span class="tag">${esc(span)}</span></h3>
      <div class="viz">${A.gauge(ov.avg, { label: '区间平均得分率', title: '区间班均得分率仪表盘' })}</div>
      ${miniRow([{ l: '参考人数', v: boardRates.length }, { l: '最高', v: classRateText(boardExt.max) }, { l: '最低', v: classRateText(boardExt.min) }])}
      <p class="hint">先按各场满分把分数折成得分率，再对场次取平均；与绝对分不作横向加总。</p></div>
    <div class="card"><h3>人均得分率构成 <span class="tag">${boardRates.length} 人</span></h3>
      ${A.donutChart(A.bandCounts(boardRates), { title: '区间人均得分率四档', unit: '人', small: '人均得分率' })}
      <p class="hint">按每人区间平均得分率分档：优秀 ≥80%、良好 70~80%、及格 60~70%、待提高 &lt;60%。</p></div>
  </div>`;

  const subjects = analysisDetail('各科区间统计', `${ex.length} 场考试，查看每科的覆盖场次、均值与得分率区间。`,
    classStatsTable('区间学科统计',['科目','覆盖场次','满分','平均分','平均得分率','得分率区间','最高得分率获得者','及格率','优秀率'],subRows,'满分不同时，原始均分仅作参考。及格率和优秀率按各场满分判定，未开考科目不计入。'),'查看完整表')
    + analysisDetail('单科横向观察','',A.subjectSweep(st.exams),'查看对照', { context: `全部历史 · ${st.exams.length} 场` });
  const students = `${leaderboard}` + analysisDetail('学科均衡观察','区间内学科名次离散度前 10 名；按有效样本计算。',pkHtml,'查看依据');
  const evidence = groupDetail
    + analysisDetail('得分分布与等级构成','逐场班均与每人的区间平均得分率分别展示。',`${vizRow}<div class="card"><h3>人均区间得分率分布</h3>${dist}</div>`,'放大分布图')
    + analysisDetail('选科组合观察','按区间内两组有效组合级名次的均值对照。',`<div class="xk"><div>物化生组合名次更优<div class="v">${nw} 人</div></div><div>历史组合名次不低于物化生<div class="v">${nl} 人</div></div></div><p class="hint">同名次归入后一组。选科还需结合兴趣与目标专业。</p>`,'查看组合')
    + analysisDetail('数据检查与统计口径',`${issues.length} 项检查结果；逐场核对满分。`,`${issueListHtml(issues, true)}<p class="hint">${koujing}<br>比较前先按各场满分折算；检查不改动任何成绩。</p>`,'查看检查');
  return `<div class="ca-overview" id="class-overview" tabindex="-1">${UI.classHighlights(st,ex)}</div>`
    + classDetailIndex({subjects, students, evidence, exportCard});
}

/* ---- 个人分析 ---- */
async function viewPerson() {
  await ensureDataset();
  const st = A.getState();
  const header = (student,controls='') => UI.reportHeading(isStudent()?'我的复盘':'个人分析',
    [currentClass()?.name,student?.name].filter(Boolean).join(' · '),controls);
  if (!st.exams.length) {
    const empty = header(isStudent()?st.students[0]:null) + '<div class="card"><div class="empty">当前班级还没有考试数据。</div></div>';
    if (!isStudent() || !st.students.length) return empty;
    const user = S.user;
    viewAfter = () => bindPersonalReview(document.getElementById('person-review'), {
      user, student: st.students[0], exams: [], scopeExams: [],
    });
    return empty + personalReviewSection;
  }
  let students = st.students;
  if (!students.length) return header(null) + '<div class="card"><div class="empty">没有可查看的学生。</div></div>';
  const res = syncScope();
  const ex = res.exams, history = st.exams;
  const trendSubjects = A.rangeSubjects(history);
  const scopeControl = scopeSelect();
  const ordered = A.orderedStudents();
  const displaySubjects = A.rangeSubjects(ex);
  const s = students.find((x) => String(x.id) === String(S.ctx.personStudentId)) || ordered[0];
  const personIndex = ordered.findIndex((x) => x.id === s.id);
  S.ctx.personStudentId = s.id;
  const xs = A.studentExams(s, ex);
  const cur = res.single ? ex[0] : xs[xs.length - 1];
  // 历史走势与对照场独立取数；均值、分布和导出使用所选范围。
  const analysisOptions = { baselineExams: history };
  const prev = A.previousExamFor(s, cur, analysisOptions.baselineExams);
  const rc = cur ? s.exams[String(cur.id)] : null;
  const curRate = A.totalRateFor(cur, rc);
  const rp = prev ? s.exams[String(prev.id)] : null;
  const eid = cur ? cur.id : null;
  const studentUser = isStudent() ? S.user : null;

  const reportModel = personalReportModel(s,cur,ex,res.single,history);
  const cls = currentClass();
  const classControl = isTeacher() && S.classes.length > 1
    ? '<select id="personClassPicker" aria-label="分析班级">' + S.classes.map(c => '<option value="' + esc(c.id) + '"' + (c.id === S.currentClassId ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select>' + icon('chevronDown')
    : '<b class="pa-class-value">' + esc(cls?.name || '当前班级') + '</b>';
  const studentControl = isStudent()
    ? '<b class="pa-self-value">' + esc(s.name) + (s.sno ? ' · ' + esc(s.sno) : '') + '</b>'
    : '<select id="personSel" aria-label="分析学生">' + ordered.map(x => '<option value="' + esc(x.id) + '"' + (x.id === s.id ? ' selected' : '') + '>' + esc(x.name) + (x.sno ? ' · ' + esc(x.sno) : '') + '</option>').join('') + '</select>' + icon('chevronDown');
  const stepper = isStudent() ? '' : '<button class="ui-btn ui-btn-icon" id="prevStu"' + (personIndex === 0 ? ' disabled' : '') + ' aria-label="上一位学生" title="上一位学生">' + icon('previous') + '</button><button class="ui-btn ui-btn-icon" id="nextStu"' + (personIndex === ordered.length - 1 ? ' disabled' : '') + ' aria-label="下一位学生" title="下一位学生">' + icon('next') + '</button>';
  const filters = '<section class="pa-filters" aria-label="分析范围"><div class="pa-field pa-class-field"><span>班级</span>' + classControl + '</div><div class="pa-field pa-scope-field"><label for="scopeSel">考试</label>' + (scopeControl?.html || '') + icon('chevronDown') + '</div><div class="pa-field pa-student-field"><span>学生</span>' + studentControl + '</div><div class="pa-filter-tools">' + stepper + '<button class="ui-btn ui-btn-icon pa-export-mobile" data-person-export aria-label="导出成绩明细" title="导出成绩明细">' + icon('download') + '</button></div></section>';
  const title = isStudent() ? '我的成绩分析' : '个人成绩分析';
  const context = [cls?.name,cls?.grade,cls?.term].filter(Boolean).map(esc).join(' · ');
  const actions = '<button class="ui-btn" id="expPerson" data-person-export>' + icon('download') + '导出成绩明细</button>'
    + (res.single && cur ? '<button class="ui-btn ui-btn-primary" data-paper-exam="' + esc(cur.id) + '">' + icon('papers') + (isStudent() ? '查看试卷' : '试卷讲评') + '</button>' : '<button class="ui-btn ui-btn-primary" data-report-jump="person-subjects">' + icon('papers') + '查看学科明细</button>')
    + (studentUser ? '<button class="ui-btn" data-report-jump="person-review">考后复盘</button>' : '');
  const pageHeading = '<header class="pa-heading"><div><h1>' + title + '</h1><p>' + context + '</p></div><div class="pa-heading-actions">' + actions + '</div></header>';

  // 仅在有可比记录时显示对照场；缺科不会产生一个伪总分得分率。
  const ov = examCard(cur, rc, true) + (prev ? examCard(prev, rp, false) : '');

  // 趋势
  const historyRecords = A.studentExams(s, history);
  const avail = trendSubjects.filter((k) => historyRecords.some((e) => valid(((s.exams[String(e.id)]?.subs || {})[k] || {}).s)));
  const trendView = S.ctx.trendView && (S.ctx.trendView === 'all' || avail.indexOf(S.ctx.trendView) >= 0) ? S.ctx.trendView : 'all';
  S.ctx.trendView = trendView;
  const pills = ['all'].concat(avail).map((k) => `<button class="${trendView === k ? 'primary' : ''} small btn" data-trend="${k}">${k === 'all' ? '全部' : esc(A.subjName(k))}</button>`).join('');
  const legend = `<div class="legend">${(trendView === 'all' ? avail : [trendView]).map((k) => `<span><i style="background:${A.subjColor(k)}"></i>${esc(A.subjName(k))}</span>`).join('')}</div>`;
  let trendBody;
  if (trendView !== 'all') {
    trendBody = legend + A.trendLines(s, trendView, history)
      + `<div class="twrap" style="margin-top:8px"><table><thead><tr><th>考试</th><th>分数/满分</th><th>得分率</th><th>班名</th><th>级名</th></tr></thead><tbody>`
      + history.map((e) => {
        const r2 = s.exams[String(e.id)] || {}; const sub = (r2.subs || {})[trendView] || {}; const full = A.fullOf(e.id, trendView); const v = rate(sub.s, full);
        return `<tr><td class="l">${esc(e.short)}</td><td>${fmt(sub.s)} / ${full == null ? '—' : full}</td><td>${valid(v) ? fmt(v) + '%' : '缺考'}</td><td>${sub.cr == null ? '—' : sub.cr}</td><td>${sub.gr == null ? '—' : sub.gr}</td></tr>`;
      }).join('') + '</tbody></table></div>';
  } else {
    trendBody = legend + A.trendLines(s, 'all', history)
      + `<details><summary>查看数值明细</summary><div class="twrap"><table><thead><tr><th>科目</th>${history.map((e) => `<th>${esc(e.short)}</th>`).join('')}<th>末vs初/百分点</th></tr></thead><tbody>`
      + trendSubjects.map((k) => {
        const vs = history.map((e) => rate(((s.exams[String(e.id)]?.subs || {})[k] || {}).s, A.fullOf(e.id, k)));
        const vv = vs.filter(valid); const chg = vv.length > 1 ? vv[vv.length - 1] - vv[0] : null;
        return `<tr><td class="l">${esc(A.subjName(k))}</td>${vs.map((v) => `<td>${valid(v) ? fmt(v) + '%' : '—'}</td>`).join('')}<td>${valid(chg) ? signed(chg) : '—'}</td></tr>`;
      }).join('') + '</tbody></table></div></details>';
  }

  // 本次各科
  let bars9 = '<div class="empty">本次缺考，没有可显示的单科成绩。</div>';
  let tblDetail = '';
  let radarBox = '<div class="empty">本次缺考，暂无雷达图。</div>';
  let xuanke = '<div class="empty">本次无选科组合数据。</div>';
  if (rc) {
    const eks = A.ekeys(eid);
    bars9 = `<div class="legend"><span><i style="background:var(--line-strong)"></i>班均</span><span><i style="background:var(--primary)"></i>本人</span></div>`
      + A.comparisonChart(eid, eks, (k) => rate(A.subjectStat(eid, k).avg, A.fullOf(eid, k)), (k) => rate(((rc.subs || {})[k] || {}).s, A.fullOf(eid, k)), '班均', '本人');
    tblDetail = `<thead><tr><th class="l">科目</th><th>分数/满分</th><th>得分率</th><th>GPA</th><th>班均分</th><th>与班均差</th><th>班名</th><th>级名</th></tr></thead><tbody>`
      + eks.map((k) => {
        const sub = (rc.subs || {})[k] || {}; const stt = A.subjectStat(eid, k);
        const d = valid(sub.s) && valid(stt.avg) ? sub.s - stt.avg : null;
        return `<tr><td class="l">${esc(A.subjName(k))}</td><td><b>${fmt(sub.s)}</b>/${A.fullOf(eid, k)}</td><td>${valid(sub.s) ? fmt(rate(sub.s, A.fullOf(eid, k))) + '%' : '—'}</td><td>${valid(sub.s) ? fmt(gpa(rate(sub.s, A.fullOf(eid, k))), 1) : '—'}</td><td>${fmt(stt.avg)}</td><td class="${valid(d) ? (d >= 0 ? 'above' : 'below') : ''}">${signed(d)}</td><td>${sub.cr == null ? '—' : sub.cr}</td><td>${sub.gr == null ? '—' : sub.gr}</td></tr>`;
      }).join('') + '</tbody>';
    radarBox = `<div class="legend"><span><i style="background:var(--primary)"></i>本人</span><span><i style="background:var(--primary-2);border-radius:3px"></i>班均</span></div>` + A.radar(eid, s);
    const c = (rc.combos || {});
    const comboDefs = (cur && cur.combos) || {};
    if (c.wlh && c.lscomb) {
      const rec = valid(c.wlh.gr) && valid(c.lscomb.gr) ? (c.wlh.gr < c.lscomb.gr ? '物化生组合' : '历史组合') : null;
      const dGr = valid(c.wlh.gr) && valid(c.lscomb.gr) ? Math.abs(c.lscomb.gr - c.wlh.gr) : null;
      const dS = valid(c.wlh.s) && valid(c.lscomb.s) ? Math.abs(c.lscomb.s - c.wlh.s) : null;
      const wlSubs = (comboDefs.wlh && comboDefs.wlh.subjects) || ['yw', 'sx', 'yy', 'wl', 'hx', 'sw'];
      const lsSubs = (comboDefs.lscomb && comboDefs.lscomb.subjects) || ['yw', 'sx', 'yy', 'zz', 'ls', 'dl'];
      const common = wlSubs.filter((k) => lsSubs.includes(k));
      const electOf = (ks) => ks.filter((k) => !common.includes(k));
      const wlElect = electOf(wlSubs), lsElect = electOf(lsSubs);
      const subInfo = (k) => ((rc.subs || {})[k]) || {};
      const sumSel = (ks) => { let t = 0, any = false; ks.forEach((k) => { const v = subInfo(k).s; if (valid(v)) { t += v; any = true; } }); return any ? Math.round(t * 100) / 100 : null; };
      const wlSum = sumSel(wlElect), lsSum = sumSel(lsElect);
      const byCr = (a, b) => { const x = subInfo(a).cr, y = subInfo(b).cr; return (valid(x) ? x : 9e9) - (valid(y) ? y : 9e9); };
      const bestOf = (ks) => ks.slice().sort(byCr)[0];
      const worstOf = (ks) => ks.slice().sort((a, b) => byCr(b, a))[0];
      const sname = (k) => esc(A.subjName(k));
      const comboRows = (cks) => cks.map((k) => { const q = subInfo(k); return `<tr><td class="l">${sname(k)}</td><td><b>${fmt(q.s)}</b></td><td>${q.cr == null ? '—' : q.cr}</td><td>${q.gr == null ? '—' : q.gr}</td></tr>`; }).join('');
      const comboTable = (cks, label) => {
        const el = electOf(cks), cm = cks.filter((k) => common.includes(k));
        const elSum = sumSel(el), cmSum = sumSel(cm);
        return `<table><thead><tr><th class="l">${esc(label)}</th><th>分数</th><th>班名</th><th>级名</th></tr></thead><tbody>`
          + (cm.length ? `<tr><td class="l hint" colspan="4">共同科目（语数英）</td></tr>` + comboRows(cm) + `<tr><td class="l">共同小计</td><td>${fmt(cmSum)}</td><td>—</td><td>—</td></tr>` : '')
          + `<tr><td class="l hint" colspan="4">选考科目</td></tr>` + comboRows(el)
          + `<tr><td class="l"><b>选考三科小计</b></td><td><b>${fmt(elSum)}</b></td><td>—</td><td>—</td></tr></tbody></table>`;
      };
      const ev = [];
      if (valid(wlSum) && valid(lsSum)) ev.push(`选考三科小计（不含共同的语数英）：${esc((comboDefs.lscomb || {}).name || '历史组合')}合计 <b>${fmt(lsSum)}</b> 分，${esc((comboDefs.wlh || {}).name || '物化生组合')}合计 <b>${fmt(wlSum)}</b> 分，相差 ${signed(lsSum - wlSum)} 分`);
      const wb = bestOf(wlElect), ww = worstOf(wlElect), lb = bestOf(lsElect);
      if (wb && ww) ev.push(`${esc((comboDefs.wlh || {}).name || '物化生组合')}组内：最强 ${sname(wb)}（班名 ${subInfo(wb).cr == null ? '—' : subInfo(wb).cr}），最弱 ${sname(ww)}（班名 ${subInfo(ww).cr == null ? '—' : subInfo(ww).cr}）`);
      if (lb) ev.push(`${esc((comboDefs.lscomb || {}).name || '历史组合')}组内最强：${sname(lb)}（班名 ${subInfo(lb).cr == null ? '—' : subInfo(lb).cr}）`);
      xuanke = `<div class="xk">
        <div><div class="hint">${esc((comboDefs.wlh || {}).name || '物化生组合')}</div><div class="v">${fmt(c.wlh.s, 1)}</div><div class="hint">组合级名 ${fmt(c.wlh.gr, 0)}</div></div>
        <div><div class="hint">${esc((comboDefs.lscomb || {}).name || '历史组合')}</div><div class="v">${fmt(c.lscomb.s, 1)}</div><div class="hint">组合级名 ${fmt(c.lscomb.gr, 0)}</div></div></div>
        ${rec ? `<div class="rec">建议：<b>${rec}</b>：组合级名 ${fmt(rec === '历史组合' ? c.lscomb.gr : c.wlh.gr, 0)} vs ${fmt(rec === '历史组合' ? c.wlh.gr : c.lscomb.gr, 0)}${dGr != null ? `，领先 ${fmt(dGr, 0)} 名` : ''}${dS != null ? ` / ${fmt(dS, 1)} 分` : ''}。依据见下方明细；选科还需结合兴趣与目标专业。</div>` : ''}
        <details><summary>依据明细（逐科分数 / 班名 / 级名）</summary>
          <div class="twrap">${comboTable(wlSubs, (comboDefs.wlh || {}).name || '物化生组合')}${comboTable(lsSubs, (comboDefs.lscomb || {}).name || '历史组合')}</div>
          ${ev.length ? '<div class="diag">' + ev.map((x) => `<p>· ${x}</p>`).join('') + '</div>' : ''}
          <p class="hint">组合分 = 语数英 + 该组选考三科；两组合共享语数英，对比核心在选考三科的小计与名次。数据来自本场考试成绩。</p>
        </details>`;
    }
  }

  viewAfter = () => {
    bindScopeBar();
    const sel = document.getElementById('personSel');
    if (sel) sel.addEventListener('change', () => { S.ctx.personStudentId = sel.value; render(); });
    const pv = document.getElementById('prevStu'); const nx = document.getElementById('nextStu');
    if (pv) pv.addEventListener('click', () => move(-1));
    if (nx) nx.addEventListener('click', () => move(1));
    document.querySelectorAll('[data-person-export]').forEach(ep => ep.addEventListener('click', () => {
      const rows = A.exportRows([s], ex);
      download(`${s.name}_${res.single ? ex[0].name : '区间'}_成绩明细.csv`, rowsToCsv(rows));
    }));
    $$('[data-trend]').forEach((b) => b.addEventListener('click', () => { S.ctx.trendView = b.dataset.trend; render(); }));
    if (achArchive) bindPillCard(achArchive);
    if (studentUser) bindPersonalReview(document.getElementById('person-review'), {
      user: studentUser, student: s, exams: st.exams, scopeExams: ex, scopeLabel: res.label, current: cur,
    });
  };
  function move(d) {
    const n = ordered[personIndex + d];
    if (n) { S.ctx.personStudentId = n.id; render(); }
  }

  // 个人仪表盘 + 学科等级构成
  const myRate = res.single
    ? curRate
    : (A.rangeStudent(s, ex) || {}).avgRate;
  const myRates = [];
  xs.forEach((e) => {
    const subs = (s.exams[String(e.id)] || {}).subs || {};
    displaySubjects.forEach((k) => {
      const v = rate((subs[k] || {}).s, A.fullOf(e.id, k));
      if (valid(v)) myRates.push(v);
    });
  });
  const myExt = rateExtent(myRates);
  const vizRow = `<div class="grid c2 person-viz">
    <div class="card"><h3>得分率仪表盘 <span class="tag">${esc(s.name)}</span></h3>
      <div class="viz">${A.gauge(myRate, { label: res.single ? '本次总分得分率' : '区间平均得分率', title: '个人得分率仪表盘' })}</div>
      ${miniRow([{ l: '有效科次', v: myRates.length }, { l: '最高', v: fmt(myExt.max) + '%' }, { l: '最低', v: fmt(myExt.min) + '%' }])}
      <p class="hint">${res.single ? '本次考试总分得分率' : '区间内各场总分得分率的平均'}；指标为范围内各科得分率的极值。</p></div>
    <div class="card"><h3>学科等级构成 <span class="tag">${myRates.length} 科次</span></h3>
      ${A.donutChart(A.bandCounts(myRates), { title: '本人学科等级构成', unit: '次', small: '有效科次' })}
      <p class="hint">按范围内每场考试各科的得分率分档，可看出稳定的强项与短板各占多少科次。</p></div>
  </div>`;

  const rangeCard = res.single ? '' : `<div class="card"><h3>区间小结 <span class="tag">${esc(SCOPE.scopeSpan(ex))}</span></h3>
    <div class="diag">${A.rangeSelfSummary(s, ex)}</div></div>`;

  const rankHistory = A.rankTrend(s, history);

  // 成就印记：胶囊云（服务端求值，这里只渲染）
  const achArchive = await loadArchive(s.id);
  const achCard = achArchive ? achPillCardHtml(achArchive) : '';
  const profile = studentProfile({student:s,className:currentClass()?.name,examName:cur?.name,score:rc?.total?.s,full:cur?.total_full,rateValue:curRate,partial:!!rc&&!valid(curRate),rank:rc?.total?.cr,count:cur&&A.takers(cur.id)});
  const subjectDetails = UI.subjectCards(s,cur) + bars9 + (tblDetail ? '<div class="twrap"><table>' + tblDetail + '</table></div>' : '');
  const extraTrend = '<div class="pills">' + pills + '</div>' + trendBody + (rankHistory ? '<h3 style="margin-top:18px">总分排名走势</h3>' + rankHistory : '');
  const reviewLink = studentUser ? '<a href="#person-review" data-report-jump="person-review">考后复盘 →</a>' : '';
  return '<div class="pa-page">' + pageHeading + filters + renderPersonalReport(reportModel)
    + '<section class="pa-more-analysis" id="person-details" tabindex="-1"><header class="pa-more-heading"><h2>更多分析</h2>' + reviewLink + '</header>'
    + '<div id="person-subject-details" tabindex="-1">' + UI.disclosure('person-subject-table','与班均对比及完整学科明细','',subjectDetails) + '</div>'
    + UI.personalObservation(s,cur,ex,res.single,{canReview:!!studentUser})
    + UI.disclosure('person-score-groups','文理科与总成绩','',scoreGroupsReport(ex,st.students,st.classStats,s))
    + UI.disclosure('person-trend-chart','学科与排名走势','',extraTrend)
    + UI.disclosure('person-diagnosis','详细学习观察与考试快照','',profile + '<div class="person-insights"><div class="diag">' + A.diagnose(s,ex,analysisOptions) + '</div><div class="ov">' + ov + '</div></div>' + rangeCard)
    + UI.disclosure('person-visuals','得分率、学科构成与雷达','',vizRow + '<div class="card"><h3>各科得分率雷达</h3>' + radarBox + '</div>')
    + UI.disclosure('person-combinations','选科组合对比','',xuanke)
    + UI.disclosure('person-summary','一页总结与成就印记','', '<div class="diag">' + A.termSummary(s,ex,analysisOptions) + '</div>' + achCard)
    + '</section>' + (studentUser ? personalReviewSection : '') + '</div>';

}

function examCard(e, rec, isCur) {
  if (!e) return '';
  const heading = `<h4>${esc(e.name)}${isCur ? ' · 当前' : ' · 对照'}${e.date ? ` <span class="tag">${esc(e.date)}</span>` : ''}</h4>`;
  if (!rec) return `<div class="exam">${heading}<div class="row">本场没有成绩记录。</div></div>`;
  const total = rec.total || {};
  const pct = A.totalRateFor(e, rec);
  const n = A.takers(e.id);
  const top = valid(total.cr) && n ? Math.ceil(total.cr / n * 100) : null;
  return `<div class="exam">${heading}
    <div class="big">${fmt(total.s)}${valid(pct) ? `<small> /${fmt(e.total_full)}</small>` : '<small> 部分录入</small>'}</div>
    ${valid(pct) ? `<div class="bar"><i style="width:${pct}%"></i></div><div class="row">完整总分得分率 ${fmt(pct)}%</div>` : '<div class="row">只显示已录分数，不计算总分得分率。</div>'}
    <div class="row">记录名次：班 ${fmt(total.cr,0)}${top ? `（前${top}%）` : ''}　级 ${fmt(total.gr,0)}</div></div>`;
}

/* ---- 我的回顾 ---- */
/* ---- 成就 ---- */

async function viewAchievements() {
  return isStudent() ? viewMyAchievements() : viewClassAchievements();
}

/** 分类筛选 chips（含数量）。 */
function achCatChips(meta, items, filter) {
  const unlockedN = items.filter((x) => x.unlocked).length;
  const cats = [
    { key: 'all', label: `全部 ${items.length}` },
    { key: 'unlocked', label: `已解锁 ${unlockedN}` },
  ].concat(
    meta.cats.map((c) => ({ key: c.key, label: `${c.label} ${items.filter((x) => x.cat === c.key).length}` })),
  );
  return cats.map((c) => `<button type="button" class="chip${c.key === filter ? ' on' : ''}" data-cat="${esc(c.key)}">${esc(c.label)}</button>`).join('');
}

function achWallHtml(items, filter) {
  const raw = filter === 'unlocked'
    ? items.filter((x) => x.unlocked)
    : (filter && filter !== 'all' ? items.filter((x) => x.cat === filter) : items);
  const list = raw.slice().sort((a, b) => (Number(!!b.unlocked) - Number(!!a.unlocked))
    || (Number(b.status === 'active') - Number(a.status === 'active'))
    || ((b.points || 0) - (a.points || 0))
    || ((b.progress || 0) - (a.progress || 0)));
  if (!list.length) return '<div class="empty">该分类下暂无成就。</div>';
  return list.map((x, i) => ACH.badgeHtml(x, i)).join('');
}

/** 徽章墙 → 点击弹详情；教师榜 → 点击看某学生明细。 */
function bindAchievements(items) {
  const wall = document.getElementById('achWall');
  const filterBox = document.getElementById('achFilter');
  const openDetail = (id) => {
    const it = items.find((x) => x.id === id);
    if (it) modal('成就详情', ACH.detailHtml(it), { width: 540, footer: false });
  };
  if (filterBox && wall) {
    filterBox.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      S.achFilter = b.dataset.cat;
      filterBox.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b));
      wall.innerHTML = achWallHtml(items, S.achFilter);
    });
  }
  if (wall) {
    wall.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ach]');
      if (b) openDetail(b.dataset.ach);
    });
  }
  const lvCard = document.querySelector('.lvcard');
  if (lvCard) {
    lvCard.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ach]');
      if (b) openDetail(b.dataset.ach);
    });
  }
  const board = document.getElementById('achBoard');
  if (board) {
    board.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-ach-stu]');
      if (!b) return;
      const w = modal('读取中…', '<div class="empty">正在读取该学生的成就档案…</div>', { width: 640, footer: false });
      try {
        const r = await api.studentAchievements(b.dataset.achStu);
        const h = w.querySelector('.modal-head h3');
        if (h) h.textContent = r.archive.name + ' · 成就殿堂';
        const body = w.querySelector('.modal-body');
        if (body) {
          body.innerHTML = ACH.levelCardHtml(r.archive)
            + `<div class="ach-wall" style="margin-top:12px">${achWallHtml(r.archive.items, 'all')}</div>`;
          body.addEventListener('click', (ev) => {
            const btn = ev.target.closest('[data-ach]');
            if (!btn) return;
            const target = (r.archive.items || []).find((x) => x.id === btn.dataset.ach);
            if (target) modal('成就详情', ACH.detailHtml(target), { width: 540, footer: false });
          });
        }
      } catch (err) {
        const body = w.querySelector('.modal-body');
        if (body) body.innerHTML = `<div class="empty">${esc(err.message)}</div>`;
      }
    });
  }
}

/* 学生：个人徽章墙 */
async function viewMyAchievements() {
  const r = await api.myAchievements();
  const ar = r.archive;
  if (!ar) return '<div class="card"><div class="empty">暂无成绩与成就记录。</div></div>';
  if (!S.achFilter) S.achFilter = 'all';
  viewAfter = () => bindAchievements(ar.items);

  const activeList = ar.items.filter((x) => x.unlocked && x.status === 'active');
  const timedActive = activeList.filter((x) => x.mode === 'timed');
  const nextUp = ar.items.filter((x) => !x.unlocked).sort((a, b) => b.progress - a.progress).slice(0, 6);

  return `
  ${ACH.levelCardHtml(ar)}
  <div class="achievement-layout"><div class="achievement-column"><div class="card" style="margin-top:14px">
    <h3>徽章墙 <span class="tag">已解锁 ${ar.unlocked} / ${ar.total} 枚 · 生效 ${ar.active} 枚</span></h3>
    <div class="ach-filter" id="achFilter">${achCatChips(r.meta, ar.items, S.achFilter)}</div>
    <div class="ach-wall" id="achWall">${achWallHtml(ar.items, S.achFilter)}</div>
  </div>
  </div><div class="achievement-column">
    <div class="card"><h3>稀有度分布 <span class="tag">已解锁</span></h3>${ACH.rarityDonut(ar.items)}</div>
    <div class="card"><h3>限时称号 <span class="tag">${timedActive.length} 枚生效中</span></h3>
      ${timedActive.length ? `<div class="ach-mini">${timedActive.map((x) => `<div class="am-row"><span class="am-dot" style="background:${x.color}"></span><span class="am-n">${esc(x.name)}</span><span class="am-m">已连续 ${x.hold} ${esc(x.unit || '场')}</span></div>`).join('')}</div>` : '<div class="empty">暂无限时称号生效中。</div>'}

    </div>
  <div class="card" style="margin-top:14px"><h3>下一个目标 <span class="tag">按完成度</span></h3>
    ${nextUp.length ? `<div class="ach-mini">${nextUp.map((x) => `<div class="am-row"><span class="am-dot" style="background:${x.color}"></span><span class="am-n">${esc(x.name)}</span><span class="am-m">${x.value}/${x.goal} ${esc(x.unit)}</span></div>`).join('')}</div>` : '<div class="empty">全部成就都已解锁。</div>'}
  </div></div></div>`;
}

/* 教师：班级成就总览 */
async function viewClassAchievements() {
  if (!S.currentClassId) return '<div class="card"><h3>还没有班级</h3><p class="hint">请先在「班级」页创建班级并录入学生成绩。</p></div>';
  const box = await api.classAchievements(S.currentClassId);
  viewAfter = () => bindAchievements([]);

  const n = box.students.length || 1;
  const avgPts = Math.round(avg(box.students.map((s) => s.points)) || 0);
  const avgUnlock = box.tally.reduce((a, b) => a + b.unlocked, 0) / n;
  const top = box.students[0];
  const cls = currentClass();

  const tiles = [
    { l: '成就总数', v: box.total, f: '8 维度 · 5 档稀有度' },
    { l: '参与人数', v: n, f: (cls && cls.name) || '本班学生' },
    { l: '人均成就点', v: avgPts, f: top ? `最高 ${top.name} · ${top.points} 点` : '—' },
    { l: '人均解锁', v: fmt(avgUnlock, 1), f: '枚 / 人' },
  ];

  return `
  <div class="grid c4 workspace-stats">${tiles.map((t) => `<div class="stat-tile" title="${esc(t.f)}"><div class="l">${esc(t.l)}</div><div class="v">${esc(String(t.v))}</div></div>`).join('')}</div>
  <div class="achievement-layout"><div class="achievement-column">
    <div class="card"><h3>班级成就榜 <span class="tag">${box.students.length} 人 · 按成就点</span></h3><div id="achBoard">${ACH.classBoardHtml(box)}</div></div>
    <div class="card"><h3>解锁率 <span class="tag">易 → 难</span></h3>${ACH.tallyHtml(box)}</div>
  </div><div class="achievement-column">
    <div class="card"><h3>等级分布 <span class="tag">${box.students.length} 人</span></h3>${ACH.levelBarsHtml(box)}</div>
    <div class="card"><h3>稀有度构成 <span class="tag">全班累计解锁</span></h3>${ACH.classRarityHtml(box)}</div>
  </div></div>`;
}

/* ---- 成就胶囊（个人分析页 / 回顾成就页共用） ---- */

const PILL_LIMIT = 18;

/** 「成就印记」卡：胶囊云 + 展开/收起。无已解锁成就时返回空串。 */
function achPillCardHtml(archive) {
  const list = ACH.sortPills((archive.items || []).filter((x) => x.unlocked));
  if (!list.length) return '';
  const all = !!S.ctx.achPillAll;
  const shown = all ? list : list.slice(0, PILL_LIMIT);
  const activeN = list.filter((x) => x.status === 'active').length;
  const expiredN = list.length - activeN;
  return `<div class="card" id="achCard">
    <h3>成就印记 <span class="tag">${esc(archive.level.label)} · ${archive.points} 点</span></h3>
    <div class="ach-pills" id="achPills">${ACH.pillCloudHtml(shown, { sorted: false, interactive: true, tagFor: ACH.pillTag })}</div>
    <div class="ach-pill-foot">
      ${list.length > PILL_LIMIT ? `<button class="btn small ghost" id="achMore">${all ? '收起' : `展开全部 ${list.length} 枚`}</button>` : ''}
      <span class="hint">已解锁 ${list.length} 枚 · 生效 ${activeN} 枚${expiredN ? ` · 已失效 ${expiredN} 枚` : ''}</span>
    </div>
  </div>`;
}

/** 绑定胶囊卡的点击与展开。 */
function bindPillCard(archive) {
  const box = document.getElementById('achPills');
  if (box) {
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ach]');
      if (!b) return;
      const it = (archive.items || []).find((x) => x.id === b.dataset.ach);
      if (it) modal('成就详情', ACH.detailHtml(it), { width: 540, footer: false });
    });
  }
  const more = document.getElementById('achMore');
  if (more) {
    more.addEventListener('click', () => {
      S.ctx.achPillAll = !S.ctx.achPillAll;
      const host = document.getElementById('achCard');
      if (host) host.outerHTML = achPillCardHtml(archive);
      bindPillCard(archive);
    });
  }
}

/** 取某生的成就档案：学生取自己，教师取指定学生。失败返回 null（不阻塞页面）。 */
async function loadArchive(studentId) {
  try {
    const ab = isStudent() || !studentId ? await api.myAchievements() : await api.studentAchievements(studentId);
    return ab.archive || null;
  } catch (e) {
    return null;
  }
}

async function viewRecap() {
  let studentRecap=null;
  if (isStudent()) {
    studentRecap=await api.recapDataset();
    A.setData(studentRecap.dataset);
  } else await ensureDataset();
  let preview=null;
  if(isTeacher() && S.ctx.previewPublication) {
    preview=await api.publicationPreview(S.ctx.previewPublication);
    A.setData(preview.dataset);
  }
  const st=A.getState();
  if(!st.exams.length)return isStudent()?studentAccessEmpty():'<div class="card"><div class="empty">当前班级还没有考试数据。</div></div>';
  const ordered=A.orderedStudents();
  const student=st.students.find(x=>String(x.id)===String(S.ctx.recapStudentId))||ordered[0];
  if(!student)return '<div class="card"><div class="empty">没有可查看的学生。</div></div>';
  S.ctx.recapStudentId=student.id;
  const res=(preview||isStudent())?SCOPE.resolveScope('all',st.exams,{classTerm:classTerm()}):syncScope();
  const exams=res.exams;
  const current=exams.find(e=>String(e.id)===String(S.ctx.recapEid))||exams[exams.length-1];
  if(!current)return '<div class="card"><div class="empty">该范围内暂无考试。</div></div>';
  S.ctx.recapEid=current.id;
  const publication=preview?preview.publication:((studentRecap?studentRecap.dataset:S.dataset||{}).publication_by_exam||{})[String(current.id)];
  const choice=S.ctx.recapTheme||'follow';
  const theme=R.themeFor(choice==='follow'?(publication&&publication.theme)||'rotate':choice,current);
  const archive=studentRecap?studentRecap.archive:preview?(preview.archives||[]).find(a=>Number(a.student_id)===Number(student.id)):await loadArchive(student.id);
  const publications=preview?Object.fromEntries(exams.map(e=>[String(e.id),preview.publication])):(studentRecap?studentRecap.dataset:S.dataset||{}).publication_by_exam||{};
  const reading=UI.readingProgress(S.user.id,student.id,current.id,publication&&publication.id,theme);
  const shelf=UI.recapShelf(exams,{userId:S.user.id,studentId:student.id,publications,themes:R.THEMES,themeFor:R.themeFor,choice,currentId:current.id,isStudent:isStudent()});
  const story=R.examStory(student,current.id,exams,(archive&&archive.items)||[]).join('');
  const picker=isStudent()?'':`<div class="field"><label for="recapSel">预览学生</label><select id="recapSel">${ordered.map(s=>`<option value="${s.id}"${s.id===student.id?' selected':''}>${esc(s.name)}${s.sno?' · '+esc(s.sno):''}</option>`).join('')}</select></div>`;
  const themeOptions='<option value="follow">跟随场次主题</option>'+Object.entries(R.THEMES).map(([key,name])=>`<option value="${key}"${choice===key?' selected':''}>${name}</option>`).join('');
  const notice=preview?`<div class="scope-notice">留档版本 #${preview.publication.id} · ${esc(preview.publication.actor)} <button class="btn small" id="leaveArchive">返回当前成绩</button></div>`:isStudent()?`<div class="scope-notice">本场开放至 ${new Date(publication.ends_at).toLocaleString('zh-CN',{timeZone:'Asia/Hong_Kong',hour12:false})}</div>`:`<div class="scope-notice">教师预览 <a class="btn icon-only" href="#/publications" aria-label="管理回顾开放范围" title="管理回顾开放范围">${icon('arrow')}</a></div>`;
  viewAfter=()=>{
    bindScopeBar(()=>{S.ctx.recapEid=null;render();});
    const sel=document.getElementById('recapSel');if(sel)sel.addEventListener('change',()=>{S.ctx.recapStudentId=sel.value;render();});
    document.getElementById('recapTheme').addEventListener('change',e=>{S.ctx.recapTheme=e.target.value;render();});
    document.querySelectorAll('[data-rexam]').forEach(b=>b.addEventListener('click',()=>{S.ctx.recapEid=b.dataset.rexam;S.ctx.openRecap=true;render();}));
    const leave=document.getElementById('leaveArchive');if(leave)leave.addEventListener('click',()=>{delete S.ctx.previewPublication;render();});
    R.buildStory(document.getElementById('recapStory'),document.getElementById('recapDots'),story,{initialPage:reading.page,onProgress:(page,total)=>{reading.save(page,total);const progress=document.querySelector(`.recap-book[data-rexam="${current.id}"] .book-progress`);if(progress)progress.textContent=`读到 ${page+1} / ${total}`;}});
    if(S.ctx.openRecap){delete S.ctx.openRecap;const reader=document.getElementById('recapStory');reader.closest('.recap-experience').scrollIntoView({block:'start',behavior:'auto'});reader.focus({preventScroll:true});}
  };
  return `<header class="recap-intro"><h2>考试回顾</h2></header>${notice}
    ${preview||isStudent()||st.exams.length===1?'':scopeBarHtml({title:'回顾范围'})}
    <div class="recap-settings">${picker}<div class="field"><label for="recapTheme">阅读主题</label><select id="recapTheme">${themeOptions}</select></div></div>
    <div class="recap-layout">${shelf}
    <article class="recap-experience" data-theme="${theme}"><header class="recap-reader-head"><span>${R.THEMES[theme]} · ${esc(current.term||'阶段记录')}</span><span>${esc(student.name)}</span></header>
      <div class="recap-reader" id="recapStory" tabindex="0" role="region" aria-label="考试回顾阅读区"></div>
      <footer class="recap-reader-foot"><div class="recap-navigation"><button class="btn small icon-only" data-story-prev aria-label="上一页" title="上一页">${icon('previous')}</button><span class="recap-page-status" aria-live="polite"></span><button class="btn small icon-only" data-story-next aria-label="下一页" title="下一页">${icon('next')}</button></div><nav class="recap-dots" id="recapDots" aria-label="回顾章节"></nav></footer></article></div>`;
}

/* ---- 账号管理（管理员） ---- */
async function viewUsers() {
  const r = await api.users();
  const list = r.users || [];
  const rows = list.map((u) => `
    <tr>
      <td class="l">${esc(u.username)}</td><td>${esc(u.name || '')}</td>
      <td><span class="role-badge ${u.role}">${roleName(u.role)}</span></td>
      <td>${u.status === 'disabled' ? '<span class="badge down">已停用</span>' : '<span class="badge up">正常</span>'}</td>
      <td class="hint">${esc((u.created_at || '').slice(0, 10))}</td>
      <td>
        <button class="btn small ghost icon-only" data-pw="${u.id}" aria-label="重置密码" title="重置密码">${icon('key')}</button>
        <button class="btn small ghost" data-tg="${u.id}" data-status="${u.status}">${u.status === 'disabled' ? '启用' : '停用'}</button>
        ${u.role !== 'admin' ? `<button class="btn small ghost icon-only" data-del="${u.id}" aria-label="删除" title="删除">${icon('trash')}</button>` : ''}
      </td>
    </tr>`).join('');

  viewAfter = () => {
    document.getElementById('addUser').addEventListener('click', addUserForm);
    $$('[data-pw]').forEach((b) => b.addEventListener('click', () => {
      const u = list.find((x) => x.id === Number(b.dataset.pw));
      const m = modal('重置密码', `<div class="field"><label>为 ${esc(u.username)} 设置新密码</label><input id="npw" type="text" placeholder="至少6位"></div>`,
        { footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="pwGo">确认重置</button>` });
      m.querySelector('#pwGo').addEventListener('click', async () => {
        const p = m.querySelector('#npw').value;
        if (p.length < 6) { toast('密码至少 6 位', 'err'); return; }
        try { await api.updateUser(u.id, { password: p }); m.remove(); toast('已重置', 'ok'); } catch (e) { toast(e.message, 'err'); }
      });
    }));
    $$('[data-tg]').forEach((b) => b.addEventListener('click', async () => {
      const status = b.dataset.status === 'disabled' ? 'active' : 'disabled';
      try { await api.updateUser(Number(b.dataset.tg), { status }); toast('已更新', 'ok'); render(); } catch (e) { toast(e.message, 'err'); }
    }));
    $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog('删除账号', '该账号将无法再登录。删除后可在「数据安全」中一键撤销，确认删除？');
      if (!ok) return;
      try { await api.deleteUser(Number(b.dataset.del)); toast('已删除', 'ok'); render(); } catch (e) { toast(e.message, 'err'); }
    }));
  };

  function addUserForm() {
    const m = modal('新建账号', `
      <div class="row-fields">
        <div class="field"><label>账号</label><input id="uName" type="text" placeholder="3-20位字母数字"></div>
        <div class="field"><label>姓名</label><input id="uReal" type="text"></div>
        <div class="field"><label>角色</label><select id="uRole"><option value="teacher">教师</option><option value="admin">管理员</option></select></div>
        <div class="field"><label>初始密码</label><input id="uPw" type="text" placeholder="至少6位"></div>
      </div>
      <p class="hint">新账号首次登录后需要修改密码。</p>`,
      { footer: `<button class="btn ghost" data-close>取消</button><button class="btn primary" id="uGo">创建</button>` });
    m.querySelector('#uGo').addEventListener('click', async () => {
      try {
        await api.createUser({
          username: m.querySelector('#uName').value.trim(), name: m.querySelector('#uReal').value.trim(),
          role: m.querySelector('#uRole').value, password: m.querySelector('#uPw').value,
        });
        m.remove(); toast('已创建', 'ok'); render();
      } catch (e) { toast(e.message, 'err'); }
    });
  }

  return `
<div class="card">
    <h3>账号列表 <span class="tag">${list.length} 个</span>
      <button class="btn primary small icon-only" id="addUser" style="margin-left:auto" aria-label="新建账号" title="新建账号">${icon('plus')}</button></h3>
    <div class="twrap"><table><thead><tr><th class="l">账号</th><th>姓名</th><th>角色</th><th>状态</th><th>创建日期</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

/* ---- 数据安全：快照回滚 + 操作撤销 ---- */
function fmtSize(n) {
  if (!n) return '—';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}
function backupTagLabel(tag) {
  const map = {
    auto: '自动快照', daily: '每日快照', manual: '手动备份',
    'pre-class-delete': '删除班级前', 'pre-exam-delete': '删除考试前', 'pre-restore': '回滚前备份',
  };
  return map[tag] || tag || '快照';
}
function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function viewSafety() {
  const admin = isAdmin();
  let backups = [], totalSize = 0, policy = null, records = [], sysUpdate = null;
  if (admin) {
    try { const r = await api.backups(); backups = r.backups || []; totalSize = r.total_size || 0; policy = r.policy; } catch (e) { /* ignore */ }
    try { sysUpdate = await api.systemUpdate(false); } catch (e) { /* ignore */ }
  }
  try { const r = await api.undoList(); records = r.records || []; } catch (e) { /* ignore */ }

  viewAfter = () => {
    const mk = document.getElementById('mkBackup');
    if (mk) mk.addEventListener('click', async () => {
      try { await api.createBackup(); toast('已创建手动备份', 'ok'); render(); } catch (e) { toast(e.message, 'err'); }
    });
    const ex = document.getElementById('exportAll');
    if (ex) ex.addEventListener('click', async () => {
      try {
        const r = await api.backup();
        download('成绩管理系统_备份_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(r.db, null, 1), 'application/json');
        toast('已导出全库文件', 'ok');
      } catch (e) { toast(e.message, 'err'); }
    });

    $$('[data-dl]').forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api.backupFile(b.dataset.dl); download(b.dataset.dl, r.content, 'application/json'); toast('已开始下载', 'ok'); } catch (e) { toast(e.message, 'err'); }
    }));

    $$('[data-rollback]').forEach((b) => b.addEventListener('click', async () => {
      const name = b.dataset.rollback;
      const ok = await confirmDialog('回滚到该快照', `将用快照「${name}」整体覆盖当前数据（账号、班级、学生、考试、成绩）。回滚前系统会自动把当前状态另存一份，可再回滚回来。恢复后所有人需重新登录。确认继续？`);
      if (!ok) return;
      try {
        const r = await api.restoreBackup(name);
        toast(`已回滚：${r.counts.students} 名学生 / ${r.counts.exams} 场考试`, 'ok');
        setTimeout(() => { S.user = null; S.dataset = null; location.hash = ''; renderAuth(document.getElementById('app')); }, 1200);
      } catch (e) { toast(e.message, 'err'); }
    }));

    $$('[data-delbk]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await confirmDialog('删除快照', `删除快照「${b.dataset.delbk}」？删除后无法再回滚到该时间点。`);
      if (!ok) return;
      try { await api.deleteBackup(b.dataset.delbk); toast('已删除', 'ok'); render(); } catch (e) { toast(e.message, 'err'); }
    }));

    $$('[data-undo]').forEach((b) => b.addEventListener('click', async () => {
      const rec = records.find((x) => String(x.id) === String(b.dataset.undo));
      if (!rec) return;
      const ok = await confirmDialog('撤销操作', `将撤销「${rec.desc}」，数据还原到该操作之前。确认继续？`);
      if (!ok) return;
      try {
        await api.undoApply(rec.id);
        toast('已撤销并还原', 'ok');
        S.dataset = null;
        render();
      } catch (e) { toast(e.message, 'err'); }
    }));

    const rs = document.getElementById('restoreBtn');
    if (rs) rs.addEventListener('click', () => {
      const m = modal('从备份文本恢复', `
        <p class="hint" style="margin:0 0 10px;color:var(--down)">此操作会用备份内容整体覆盖现有数据（账号、班级、学生、考试、成绩）。恢复前系统会自动保存当前状态。恢复后所有用户都需要重新登录。</p>
        <textarea id="restoreText" placeholder="粘贴此前导出的备份 JSON"></textarea>`,
        { width: 660, footer: `<button class="btn ghost" data-close>取消</button><button class="btn danger" id="rsGo">确认恢复</button>` });
      m.querySelector('#rsGo').addEventListener('click', async () => {
        const txt = m.querySelector('#restoreText').value;
        let parsed = null;
        try { parsed = JSON.parse(txt); } catch (e) { toast('JSON 格式不正确', 'err'); return; }
        const ok = await confirmDialog('确认恢复', '现有全部数据将被覆盖，恢复前会自动备份当前状态。确认继续？');
        if (!ok) return;
        try {
          const res = await api.restore(parsed.db || parsed);
          toast(`已恢复：${res.counts.students} 名学生 / ${res.counts.exams} 场考试`, 'ok');
          m.remove();
          setTimeout(() => { S.user = null; S.dataset = null; location.hash = ''; renderAuth(document.getElementById('app')); }, 1200);
        } catch (e) { toast(e.message, 'err'); }
      });
    });

    const chkUpd = document.getElementById('checkGhUpdate');
    if (chkUpd) chkUpd.addEventListener('click', async () => {
      chkUpd.disabled = true;
      try {
        const res = await api.systemUpdate(true);
        toast(res.hasUpdate ? `发现新版本 v${res.latestVersion}` : `当前已是最新版本 v${res.currentVersion}`, 'ok');
        render();
      } catch (e) { toast(e.message, 'err'); } finally { chkUpd.disabled = false; }
    });

    const syncApk = document.getElementById('syncGhApk');
    if (syncApk) syncApk.addEventListener('click', async () => {
      syncApk.disabled = true;
      try {
        const res = await api.syncApkFromGitHub(true);
        toast(res.manifest ? `已同步 ${res.manifest.fileName} 到本机服务器` : '同步完成', 'ok');
        render();
      } catch (e) { toast(e.message, 'err'); } finally { syncApk.disabled = false; }
    });

    const applyUpd = document.getElementById('applyGhUpdate');
    if (applyUpd) applyUpd.addEventListener('click', async () => {
      const ok = await confirmDialog('从 GitHub 更新服务端', '更新前系统会自动为数据库创建安全快照，且不会覆盖 data/ 业务数据。拉取新代码后请重启 Node 服务生效，确认继续？');
      if (!ok) return;
      applyUpd.disabled = true;
      try {
        const res = await api.applySystemUpdate();
        toast(res.restartRequired ? '代码已拉取完成，请重启服务使新版本生效' : '服务端代码已是最新', 'ok');
        render();
      } catch (e) { toast(e.message, 'err'); } finally { applyUpd.disabled = false; }
    });
  };

  const undoRows = records.map((r) => `
    <tr>
      <td class="l">${esc(r.desc || r.action)}</td>
      <td>${esc(r.actor || '')} <span class="tag">${roleName(r.role)}</span></td>
      <td>${esc(fmtTime(r.at))}</td>
      <td><button class="btn small primary" data-undo="${r.id}">撤销</button></td>
    </tr>`).join('');

  const backupRows = backups.map((b) => `
    <tr>
      <td class="l">${esc(backupTagLabel(b.tag))}${b.kind === 'daily' ? ' <span class="tag">每日</span>' : ''}</td>
      <td>${esc(fmtTime(b.at))}</td>
      <td>${fmtSize(b.size)}</td>
      <td class="nowrap">
        <button class="btn small ghost" data-dl="${esc(b.name)}">下载</button>
        <button class="btn small ghost" data-rollback="${esc(b.name)}">回滚</button>
        <button class="btn small ghost icon-only" data-delbk="${esc(b.name)}" aria-label="删除" title="删除">${icon('trash')}</button>
      </td>
    </tr>`).join('');

  return `
  <div class="card"><h3>最近操作 <span class="tag">可撤销 ${records.length} 条</span></h3>
    
    ${records.length ? `<div class="twrap"><table><thead><tr><th class="l">操作内容</th><th>操作人</th><th>时间</th><th>操作</th></tr></thead><tbody>${undoRows}</tbody></table></div>`
      : '<div class="empty">暂无可撤销的操作。删除或导入数据后会出现在这里。</div>'}
  </div>
  ${admin ? `
  <div class="card"><h3>系统版本与 GitHub 同步
    <span class="tag">${sysUpdate && sysUpdate.hasUpdate ? `可升级 v${esc(sysUpdate.latestVersion)}` : `v${esc((sysUpdate && sysUpdate.currentVersion) || '1.4.3')}`}</span>
    <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn small ghost" id="checkGhUpdate">检测 GitHub 更新</button>
      <button class="btn small ghost" id="syncGhApk">同步最新 APK 到本机</button>
      ${sysUpdate && sysUpdate.git && sysUpdate.git.available ? `<button class="btn small primary" id="applyGhUpdate">拉取最新代码</button>` : ''}
    </div></h3>
    <p class="hint" style="margin-top:0">
      开源仓库：${sysUpdate && sysUpdate.githubRepo ? `<a href="${esc(sysUpdate.githubUrl)}" target="_blank" rel="noopener noreferrer">${esc(sysUpdate.githubRepo)}</a>` : '未配置（可通过环境变量 GITHUB_REPO 指定）'}
      · 当前版本 <b>v${esc((sysUpdate && sysUpdate.currentVersion) || '1.4.3')}</b>
      ${sysUpdate && sysUpdate.latestVersion ? ` · GitHub 最新 <b>v${esc(sysUpdate.latestVersion)}</b>` : ''}
      · 安装包下载优先由本机服务器直出，本机缺失时自动回退 GitHub Release 并后台缓存。
    </p>
  </div>
  <div class="card"><h3>快照备份 <span class="tag">${backups.length} 份 / 共 ${fmtSize(totalSize)}</span>
    <div style="margin-left:auto;display:flex;gap:8px">
      <button class="btn small" id="exportAll">导出全库文件</button>
      <button class="btn primary small" id="mkBackup">立即创建快照</button>
    </div></h3>
    
    ${backups.length ? `<div class="twrap"><table><thead><tr><th class="l">类型</th><th>时间</th><th>大小</th><th>操作</th></tr></thead><tbody>${backupRows}</tbody></table></div>`
      : '<div class="empty">还没有快照，点击右上角「立即创建快照」。</div>'}
  </div>
  <div class="card"><h3>从备份文本恢复</h3>
    
    <button class="btn ghost" id="restoreBtn">粘贴备份 JSON 恢复</button>
  </div>` : ''}`;
}

/* ---- 个人中心 ---- */
function viewMe() {
  viewAfter = () => {
    const f = document.getElementById('pwForm');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (f.newPassword.value !== f.confirm.value) { toast('两次输入的新密码不一致', 'err'); return; }
      try {
        await api.changePassword(f.oldPassword.value, f.newPassword.value);
        toast('密码已修改', 'ok');
        f.reset();
      } catch (err) { toast(err.message, 'err'); }
    });
    const gs = document.getElementById('goSafety');
    if (gs) gs.addEventListener('click', () => go('safety'));
  };
  const cls = currentClass();
  return `
  <div class="account-layout"><div class="account-column">
    <div class="card"><h3>账号信息</h3>
      <table>
        <tr><td class="l">账号</td><td>${esc(S.user.username)}</td></tr>
        <tr><td class="l">姓名</td><td>${esc(S.user.name || '')}</td></tr>
        <tr><td class="l">角色</td><td><span class="role-badge ${S.user.role}">${roleName(S.user.role)}</span></td></tr>
        ${cls ? `<tr><td class="l">当前班级</td><td>${esc(cls.name)}</td></tr>` : ''}
      </table>
      ${S.user.must_change_password ? '<p class="hint" style="color:var(--down)">您正在使用初始密码，请尽快修改。</p>' : ''}
    </div>
    ${isTeacher() ? `<div class="card account-safety"><h3>数据安全</h3><button class="btn icon-only" id="goSafety" aria-label="前往数据安全" title="前往数据安全">${icon('safety')}</button></div>` : ''}
    <div class="card account-app-card">
      <div class="account-app-head">
        <span class="account-app-icon" aria-hidden="true">${icon('smartphone')}</span>
        <div><h3>成绩册 Android 客户端</h3><p class="hint">v1.4.3 正式版 · 支持手机与平板双端、自动检测更新</p></div>
      </div>
      <a class="btn ghost" href="app.html" target="_blank" rel="noopener">查看展示页与下载</a>
    </div></div><div class="account-column"><div class="card"><h3>修改密码</h3>
      <form id="pwForm">
        <div class="field"><label>原密码</label><input name="oldPassword" type="password" required></div>
        <div class="field"><label>新密码</label><input name="newPassword" type="password" required placeholder="至少6位"></div>
        <div class="field"><label>确认新密码</label><input name="confirm" type="password" required></div>
        <button class="btn primary" type="submit">保存</button>
      </form>
    </div>
  </div></div>
`;
}

/* ------------------------------ 启动 ------------------------------ */
async function boot() {
  try {
    const r = await api.me();
    if (r && r.user) { S.user = r.user; location.hash = location.hash || '#/' + (isStudent() ? 'person' : 'dashboard'); }
  } catch (e) { /* 未登录 */ }
  await render();
}

boot();
