'use strict';
/**
 * 成绩册 Android 客户端展示页交互与服务端版本信息实时同步。
 */
(function initAppShowcase() {
  const PREVIEW_DATA = {
    total: {
      sub: '第二次月考 · 全部九科',
      label: '本场总分',
      score: '886.5',
      full: '/ 1050',
      pct: 84,
      rank: '第 3 名',
      delta: '↑ 较上次 +4',
      trendTag: '连续 3 场上升',
      line: 'M8 50 C 52 46, 78 36, 120 28 C 162 20, 194 22, 232 10',
      area: 'M8 50 C 52 46, 78 36, 120 28 C 162 20, 194 22, 232 10 L 232 62 L 8 62 Z',
      subjects: [
        { name: '语文', score: 126, full: 150, avg: 74, color: '#5B8FF9' },
        { name: '数学', score: 138, full: 150, avg: 76, color: '#5AD8A6' },
        { name: '英语', score: 132, full: 150, avg: 78, color: '#9B86F7' },
        { name: '物理', score: 89, full: 100, avg: 72, color: '#F6A95F' },
        { name: '化学', score: 86, full: 100, avg: 75, color: '#EC79A6' },
        { name: '历史', score: 84, full: 100, avg: 73, color: '#56C2D6' },
      ],
    },
    science: {
      sub: '第二次月考 · 理科六科',
      label: '理科总分',
      score: '653.5',
      full: '/ 750',
      pct: 87,
      rank: '第 2 名',
      delta: '↑ 较上次 +3',
      trendTag: '理科优势显著',
      line: 'M8 46 C 54 40, 80 30, 120 22 C 162 18, 194 16, 232 8',
      area: 'M8 46 C 54 40, 80 30, 120 22 C 162 18, 194 16, 232 8 L 232 62 L 8 62 Z',
      subjects: [
        { name: '语文', score: 126, full: 150, avg: 74, color: '#5B8FF9' },
        { name: '数学', score: 138, full: 150, avg: 76, color: '#5AD8A6' },
        { name: '英语', score: 132, full: 150, avg: 78, color: '#9B86F7' },
        { name: '物理', score: 89, full: 100, avg: 72, color: '#F6A95F' },
        { name: '化学', score: 86, full: 100, avg: 75, color: '#EC79A6' },
        { name: '生物', score: 82.5, full: 100, avg: 74, color: '#7AC97E' },
      ],
    },
    arts: {
      sub: '第二次月考 · 文科六科',
      label: '文科总分',
      score: '629.0',
      full: '/ 750',
      pct: 84,
      rank: '第 5 名',
      delta: '↑ 较上次 +2',
      trendTag: '稳步提升中',
      line: 'M8 52 C 52 48, 82 42, 120 32 C 162 28, 194 24, 232 16',
      area: 'M8 52 C 52 48, 82 42, 120 32 C 162 28, 194 24, 232 16 L 232 62 L 8 62 Z',
      subjects: [
        { name: '语文', score: 126, full: 150, avg: 74, color: '#5B8FF9' },
        { name: '数学', score: 138, full: 150, avg: 76, color: '#5AD8A6' },
        { name: '英语', score: 132, full: 150, avg: 78, color: '#9B86F7' },
        { name: '政治', score: 78, full: 100, avg: 71, color: '#6FB3F2' },
        { name: '历史', score: 84, full: 100, avg: 73, color: '#56C2D6' },
        { name: '地理', score: 71, full: 100, avg: 69, color: '#F3C65F' },
      ],
    },
  };

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('pageToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-show'), 2200);
  }

  function formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '约 18 MB';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(n / 1024) + ' KB';
  }

  function renderPreviewGroup(groupKey) {
    const data = PREVIEW_DATA[groupKey] || PREVIEW_DATA.total;
    const set = (id, text) => {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    };
    set('mockExamSub', data.sub);
    set('mockScoreLabel', data.label);
    set('mockScoreVal', data.score);
    set('mockScoreFull', data.full);
    set('mockRankVal', data.rank);
    set('mockDeltaVal', data.delta);
    set('mockRingPct', data.pct + '%');
    set('mockTrendTag', data.trendTag);

    const ring = document.getElementById('mockRingCircle');
    if (ring) {
      const c = 2 * Math.PI * 22;
      ring.style.strokeDasharray = c.toFixed(2);
      ring.style.strokeDashoffset = (c * (1 - data.pct / 100)).toFixed(2);
    }
    const line = document.getElementById('mockTrendLine');
    const area = document.getElementById('mockTrendArea');
    if (line) line.setAttribute('d', data.line);
    if (area) area.setAttribute('d', data.area);

    const list = document.getElementById('mockSubjectList');
    if (list) {
      list.textContent = '';
      data.subjects.forEach((s) => {
        const pct = Math.min(100, Math.round((s.score / s.full) * 100));
        const item = document.createElement('div');
        item.className = 'mock-sub-item';

        const head = document.createElement('div');
        head.className = 'mock-sub-head';

        const left = document.createElement('span');
        left.className = 'mock-sub-name';
        const dot = document.createElement('span');
        dot.className = 'mock-sub-dot';
        dot.style.background = s.color;
        left.appendChild(dot);
        left.appendChild(document.createTextNode(s.name));

        const right = document.createElement('span');
        right.className = 'mock-sub-score';
        right.appendChild(document.createTextNode(String(s.score) + ' '));
        const em = document.createElement('em');
        em.textContent = '/ ' + s.full;
        right.appendChild(em);

        head.appendChild(left);
        head.appendChild(right);

        const track = document.createElement('div');
        track.className = 'mock-bar-track';

        const fill = document.createElement('div');
        fill.className = 'mock-bar-fill';
        fill.style.width = pct + '%';
        fill.style.background = `linear-gradient(90deg, ${s.color}bb, ${s.color})`;

        const avg = document.createElement('div');
        avg.className = 'mock-bar-avg';
        avg.style.left = s.avg + '%';

        track.appendChild(fill);
        track.appendChild(avg);

        item.appendChild(head);
        item.appendChild(track);
        list.appendChild(item);
      });
    }
  }

  function bindStageControls() {
    const stage = document.getElementById('deviceStage');
    if (!stage) return;

    document.querySelectorAll('[data-device]').forEach((btn) => {
      if (btn.tagName !== 'BUTTON') return;
      btn.addEventListener('click', () => {
        stage.dataset.device = btn.dataset.device;
        document.querySelectorAll('button[data-device]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
      });
    });

    document.querySelectorAll('[data-theme]').forEach((btn) => {
      if (btn.tagName !== 'BUTTON') return;
      btn.addEventListener('click', () => {
        stage.dataset.theme = btn.dataset.theme;
        document.querySelectorAll('button[data-theme]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
      });
    });

    document.querySelectorAll('.mock-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mock-tab').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderPreviewGroup(btn.dataset.group);
      });
    });
  }

  async function loadReleaseMetadata() {
    let shaValue = '';
    try {
      const res = await fetch('/api/app/version', { cache: 'no-store' });
      if (!res.ok) throw new Error('status ' + res.status);
      const info = await res.json();
      const ver = 'v' + (info.versionName || '1.1.0');
      const code = info.versionCode || 110;
      const sizeText = formatBytes(info.sizeBytes);
      const downloadUrl = info.downloadUrl || '/downloads/gradebook-1.1.0.apk';

      const set = (id, text) => {
        const node = document.getElementById(id);
        if (node) node.textContent = text;
      };
      set('navVer', ver);
      set('heroVersionTag', `${ver} 正式版`);
      set('heroDateTag', info.releasedAt || '最新发布');
      const sourceText = info.localAvailable ? '本机高速直连' : (info.fallbackDownloadUrl ? 'GitHub Release 镜像' : '等待同步');
      set('heroDownloadMeta', `${ver} (Build ${code}) · ${sizeText} · ${sourceText}`);
      set('specVersion', `${ver} (${code})`);
      set('specSize', sizeText);
      set('specMinAndroid', info.minAndroid || 'Android 8.0+');
      set('changelogVersion', ver);
      if (info.fileName) set('installFileName', info.fileName);

      ['navDownloadBtn', 'heroDownloadBtn'].forEach((id) => {
        const a = document.getElementById(id);
        if (!a) return;
        a.setAttribute('href', downloadUrl);
        if (info.fileName) a.setAttribute('download', info.fileName);
        if (info.available === false) a.classList.add('is-unavailable');
      });

      const ghBtn = document.getElementById('githubFallbackBtn');
      if (ghBtn && info.fallbackDownloadUrl) {
        ghBtn.hidden = false;
        ghBtn.setAttribute('href', info.fallbackDownloadUrl);
      }

      const note = document.getElementById('availabilityNote');
      if (note && info.available === false) {
        note.hidden = false;
        note.textContent = '提示：当前服务器暂未缓存 APK，且尚未检测到已发布的 GitHub Release 附件。';
      }

      if (Array.isArray(info.changelog) && info.changelog.length) {
        const list = document.getElementById('changelogList');
        if (list) {
          list.textContent = '';
          info.changelog.forEach((line) => {
            const li = document.createElement('li');
            li.textContent = line;
            list.appendChild(li);
          });
        }
      }

      shaValue = info.sha256 || '';
      set('sha256Text', shaValue || '发布包上传后自动展示');
    } catch (e) {
      const sha = document.getElementById('sha256Text');
      if (sha) sha.textContent = '暂无法读取校验码';
    }

    const copyBtn = document.getElementById('copyShaBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        if (!shaValue) {
          showToast('当前暂无可复制的 SHA-256 校验码');
          return;
        }
        try {
          await navigator.clipboard.writeText(shaValue);
          showToast('已复制安装包 SHA-256 校验码');
        } catch (e) {
          showToast('复制失败，请手动选中复制');
        }
      });
    }
  }

  async function loadSiteFooter() {
    const links = document.getElementById('footerLinks');
    if (!links) return;
    try {
      const res = await fetch('/api/site-config', { cache: 'no-store' });
      if (!res.ok) return;
      const cfg = await res.json();
      if (cfg.icp) {
        const a = document.createElement('a');
        a.href = 'https://beian.miit.gov.cn/';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = cfg.icp;
        links.appendChild(a);
      }
      if (cfg.police) {
        const a = document.createElement('a');
        a.href = cfg.policeCode
          ? `https://beian.mps.gov.cn/#/query/webSearch?code=${encodeURIComponent(cfg.policeCode)}`
          : 'https://beian.mps.gov.cn/';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = cfg.police;
        links.appendChild(a);
      }
    } catch (e) { /* ignore */ }
  }

  renderPreviewGroup('total');
  bindStageControls();
  loadReleaseMetadata();
  loadSiteFooter();
})();
