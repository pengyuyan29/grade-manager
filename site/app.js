'use strict';
/**
 * GitHub Pages 开源项目展示页：
 * - 实时拉取 GitHub Releases API 展示最新版本号、APK 体积、更新日志与 SHA-256；
 * - 提供手机/平板、浅色/深色、文理科实时交互预览；
 * - 提供个人电脑（Windows / macOS / Linux）与服务器（Linux / Windows Server / macOS）一键复制部署命令。
 */
(function initGithubPages() {
  const REPO = 'pengyuyan29/grade-manager';
  const API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;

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

  const DEPLOY_GUIDES = {
    desktop: {
      windows: {
        badge: '个人电脑 · Windows',
        title: '在 Windows 电脑本地启动，同 Wi-Fi 手机直连',
        desc: '安装 Node.js 18+ 后无需 npm install，打开 PowerShell 直接运行。',
        code: `# 1. 克隆仓库并启动服务（零第三方依赖）
git clone https://github.com/pengyuyan29/grade-manager.git
cd grade-manager
node work/server.js

# 2. 查看本机局域网 IP（供同一 Wi-Fi 下的手机连接）
ipconfig

# 3. 管理员 PowerShell 放行 3000 端口（仅需执行一次）
New-NetFirewallRule -DisplayName "Grade Manager 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow`,
        tips: [
          '本机浏览器访问 http://127.0.0.1:3000/，App 展示页在 /app',
          '同 Wi-Fi 手机在「成绩册」登录页填入 http://<电脑IP>:3000 即可连接',
          '初始管理员账号 admin / admin123456，首次登录会强制修改密码',
          '可通过 $env:DATA_DIR="D:\\grade-data" 指定独立数据目录',
        ],
      },
      macos: {
        badge: '个人电脑 · macOS',
        title: '在 Mac 终端一键启动，支持 Apple Silicon 与 Intel',
        desc: '使用 Homebrew 或官方安装包安装 Node.js 18+，无需任何额外依赖。',
        code: `# 1. 安装 Node.js（如未安装）
brew install node

# 2. 克隆代码并启动（数据默认存在 work/data）
git clone https://github.com/pengyuyan29/grade-manager.git
cd grade-manager
PORT=3000 DATA_DIR="$HOME/grade-manager-data" node work/server.js

# 3. 查询 Mac 局域网 IP 供手机直连
ipconfig getifaddr en0`,
        tips: [
          '本机访问 http://127.0.0.1:3000/，客户端展示页在 /app',
          '若 macOS 弹窗询问是否允许 node 接受传入连接，请选择「允许」',
          '手机连同一 Wi-Fi 后，在 App 服务地址填写 http://<MacIP>:3000',
          '服务端会自动从 GitHub 拉取最新 APK 缓存到本机，局域网下载极快',
        ],
      },
      linux: {
        badge: '个人电脑 · Linux 桌面',
        title: 'Ubuntu / Debian / Fedora / Arch 终端秒级运行',
        desc: '使用系统包管理器安装 Node.js 18+ 与 Git，克隆即可直接启动。',
        code: `# Ubuntu / Debian 示例（确保 node -v >= 18）
sudo apt update && sudo apt install -y nodejs git

git clone https://github.com/pengyuyan29/grade-manager.git
cd grade-manager
node work/server.js

# 查询局域网 IP 并放行 UFW 防火墙
hostname -I
sudo ufw allow 3000/tcp`,
        tips: [
          '本机访问 http://127.0.0.1:3000/，手机访问 http://<电脑IP>:3000',
          'Fedora 使用 sudo dnf install -y nodejs git；Arch 使用 pacman -S nodejs git',
          '所有业务数据保存在 work/data/db.json，含自动快照与操作撤销',
          '执行 cd work && node --test 可一键运行 161 项自动化测试',
        ],
      },
    },
    server: {
      linux: {
        badge: '服务器生产部署 · Linux（推荐）',
        title: 'systemd 降权常驻 + 独立数据目录 + Nginx HTTPS',
        desc: '推荐生产方案：隔离源码与数据目录，支持网页后台一键从 GitHub 检测并拉取更新。',
        code: `# 1. 创建无登录权限服务用户并克隆代码
sudo useradd --system --home /opt/grade-manager --shell /usr/sbin/nologin grade-manager
sudo git clone https://github.com/pengyuyan29/grade-manager.git /opt/grade-manager
sudo mkdir -p /var/lib/grade-manager
sudo chown -R grade-manager:grade-manager /var/lib/grade-manager && sudo chmod 700 /var/lib/grade-manager

# 2. 写入环境配置 /etc/grade-manager.env（HTTPS 反代时开启 COOKIE_SECURE=1）
sudo tee /etc/grade-manager.env >/dev/null <<'EOF'
NODE_ENV=production
HOST=127.0.0.1
PORT=3001
DATA_DIR=/var/lib/grade-manager
COOKIE_SECURE=1
GITHUB_REPO=pengyuyan29/grade-manager
AUTO_SYNC_APK=true
EOF

# 3. 参考 deploy/grade-manager.service 与 deploy/nginx.conf.example 启动服务与 HTTPS
sudo systemctl daemon-reload && sudo systemctl enable --now grade-manager`,
        tips: [
          '源码与数据分离：升级代码绝不触碰 /var/lib/grade-manager 业务库',
          'Nginx 建议开启 client_max_body_size 64m 与 proxy_buffering off',
          '启动后自动拉取 GitHub 最新 APK 到 DATA_DIR/downloads，本机直出极速下载',
          '管理员可在后台「数据安全」一键检测 GitHub 更新并同步 APK',
        ],
      },
      windows: {
        badge: '服务器生产部署 · Windows Server',
        title: 'PM2 / NSSM 注册系统服务 + Caddy / Nginx HTTPS 反代',
        desc: '适用于 Windows Server 云主机或校内机房主机，支持开机自启与崩溃守护。',
        code: `# 1. 克隆代码并准备独立数据目录
git clone https://github.com/pengyuyan29/grade-manager.git C:\\Services\\grade-manager
New-Item -ItemType Directory -Force C:\\Data\\grade-manager

# 2. 使用 PM2 注册后台常驻与开机自启
npm install -g pm2 pm2-windows-startup
pm2-startup install
$env:PORT="3000"
$env:DATA_DIR="C:\\Data\\grade-manager"
$env:GITHUB_REPO="pengyuyan29/grade-manager"
pm2 start C:\\Services\\grade-manager\\work\\server.js --name grade-manager
pm2 save`,
        tips: [
          '也可使用 NSSM（nssm install grade-manager）以原生 Windows 服务方式托管',
          '公网开放强烈建议前置 Caddy / Nginx / IIS ARR 配置 HTTPS 证书',
          '开启 HTTPS 后设置环境变量 COOKIE_SECURE=1 增强会话安全',
          '升级时执行 git pull --ff-only && pm2 restart grade-manager 即可',
        ],
      },
      macos: {
        badge: '服务器生产部署 · macOS / Mac mini',
        title: 'launchd 守护进程开机常驻 + Caddy 自动 HTTPS',
        desc: '将闲置 Mac mini 变为低功耗私有成绩服务器，崩溃自动拉起。',
        code: `# 1. 克隆仓库并准备数据目录
git clone https://github.com/pengyuyan29/grade-manager.git "$HOME/grade-manager"
mkdir -p "$HOME/grade-manager-data"

# 2. 参考 README 创建 ~/Library/LaunchAgents/com.grade-manager.plist 后加载常驻
launchctl load -w ~/Library/LaunchAgents/com.grade-manager.plist

# 3. 可选：使用 Caddy 自动签发 HTTPS 证书并反向代理
brew install caddy`,
        tips: [
          'plist 中配置 KeepAlive=true 与 RunAtLoad=true，开机自动在后台运行',
          '请使用 which node 确认 Apple Silicon (/opt/homebrew/bin/node) 或 Intel 路径',
          '详细 plist 完整模板见仓库 README「macOS 服务器部署」章节',
          '支持在网页后台直接检测 GitHub 新版本并同步最新 Android APK',
        ],
      },
    },
  };

  let toastTimer = null;
  let currentSha = 'C254C51D98A3E2729F5B72C21EF18C6A6CB1378E21851F8246240DDCE5377BB2';
  let currentScene = 'desktop';
  let currentOs = 'windows';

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
    if (!Number.isFinite(n) || n <= 0) return '16.7 MB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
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

  function renderDeployGuide() {
    const info = (DEPLOY_GUIDES[currentScene] || DEPLOY_GUIDES.desktop)[currentOs] || DEPLOY_GUIDES.desktop.windows;
    const set = (id, text) => {
      const node = document.getElementById(id);
      if (node) node.textContent = text;
    };
    set('deployBadge', info.badge);
    set('deployTitle', info.title);
    set('deployDesc', info.desc);
    set('deployCode', info.code);

    const tips = document.getElementById('deployTips');
    if (tips) {
      tips.textContent = '';
      info.tips.forEach((t) => {
        const li = document.createElement('li');
        li.textContent = t;
        tips.appendChild(li);
      });
    }
  }

  function bindControls() {
    const stage = document.getElementById('deviceStage');
    document.querySelectorAll('button[data-device]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (stage) stage.dataset.device = btn.dataset.device;
        document.querySelectorAll('button[data-device]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
      });
    });

    document.querySelectorAll('button[data-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (stage) stage.dataset.theme = btn.dataset.theme;
        document.querySelectorAll('button[data-theme]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
      });
    });

    document.querySelectorAll('.mock-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mock-tab').forEach((b) => b.classList.toggle('is-active', b === btn));
        renderPreviewGroup(btn.dataset.group);
      });
    });

    document.querySelectorAll('button[data-scene]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentScene = btn.dataset.scene;
        document.querySelectorAll('button[data-scene]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        renderDeployGuide();
      });
    });

    document.querySelectorAll('button[data-os]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentOs = btn.dataset.os;
        document.querySelectorAll('button[data-os]').forEach((b) => {
          b.classList.toggle('is-active', b === btn);
          b.setAttribute('aria-selected', String(b === btn));
        });
        renderDeployGuide();
      });
    });

    const copyDeployBtn = document.getElementById('copyDeployBtn');
    if (copyDeployBtn) {
      copyDeployBtn.addEventListener('click', async () => {
        const code = document.getElementById('deployCode')?.textContent || '';
        try {
          await navigator.clipboard.writeText(code);
          showToast('已复制部署命令');
        } catch (e) {
          showToast('复制失败，请手动选中复制');
        }
      });
    }

    const copyShaBtn = document.getElementById('copyShaBtn');
    if (copyShaBtn) {
      copyShaBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(currentSha);
          showToast('已复制安装包 SHA-256 校验码');
        } catch (e) {
          showToast('复制失败，请手动选中复制');
        }
      });
    }
  }

  async function syncLatestFromGithub() {
    try {
      const res = await fetch(API_URL, { headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) return;
      const rel = await res.json();
      const tag = String(rel.tag_name || 'v1.1.0').trim();
      const verNum = tag.replace(/^v/i, '');
      const body = String(rel.body || '');
      const apk = (rel.assets || []).find((a) => a && /\.apk$/i.test(a.name || ''));
      const codeMatch = body.match(/versionCode\s*[:：=]\s*(\d+)/i);
      const shaMatch = body.match(/sha-?256\s*[:：]\s*([0-9a-fA-F]{64})/i);
      const buildCode = codeMatch ? codeMatch[1] : '110';
      const sizeText = apk ? formatBytes(apk.size) : '16.7 MB';
      const published = String(rel.published_at || '').slice(0, 10);

      const set = (id, text) => {
        const node = document.getElementById(id);
        if (node) node.textContent = text;
      };
      set('navVer', tag);
      set('heroVersionTag', `${tag} 正式版`);
      if (published) set('heroDateTag', published);
      set('heroDownloadMeta', `${tag} (Build ${buildCode}) · ${sizeText} · 无内置私有地址`);
      set('specVersion', `${tag} (${buildCode})`);
      set('specSize', sizeText);
      set('changelogVersion', tag);

      if (apk && apk.browser_download_url) {
        set('installFileName', apk.name);
        ['navDownloadBtn', 'heroDownloadBtn'].forEach((id) => {
          const a = document.getElementById(id);
          if (a) a.setAttribute('href', apk.browser_download_url);
        });
      }

      if (shaMatch) {
        currentSha = shaMatch[1].toUpperCase();
        set('sha256Text', currentSha);
      }

      const lines = body
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^[-*•]\s+/.test(l))
        .map((l) => l.replace(/^[-*•]\s+/, '').trim())
        .filter((l) => l && !/^sha-?256\s*[:：]/i.test(l) && !/^versioncode\s*[:：]/i.test(l) && !/^文件[:：]/.test(l))
        .slice(0, 8);
      if (lines.length) {
        const ul = document.getElementById('changelogList');
        if (ul) {
          ul.textContent = '';
          lines.forEach((line) => {
            const li = document.createElement('li');
            li.textContent = line;
            ul.appendChild(li);
          });
        }
      }
    } catch (e) { /* 静态默认值已完整兜底 */ }
  }

  renderPreviewGroup('total');
  renderDeployGuide();
  bindControls();
  syncLatestFromGithub();
})();
