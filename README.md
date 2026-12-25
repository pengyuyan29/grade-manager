<div align="center">

<img src="work/public/favicon.svg" width="88" height="88" alt="成绩管理系统 & 成绩册 Logo" />

# 成绩管理系统 & 成绩册

**开源、零第三方依赖、数据完全自控的现代化成绩管理与学情分析平台（Web 网页端 + 原生 Android 手机/平板客户端）**

<p>
  <a href="https://pengyuyan29.github.io/grade-manager/">
    <img src="https://img.shields.io/badge/项目官网-GitHub%20Pages-2d5b94?style=for-the-badge&logo=googlechrome&logoColor=white" alt="项目官网" />
  </a>
  <a href="https://github.com/pengyuyan29/grade-manager/releases/latest">
    <img src="https://img.shields.io/github/v/release/pengyuyan29/grade-manager?style=for-the-badge&color=16a34a&label=最新正式版" alt="Latest Release" />
  </a>
  <a href="https://grade.202991001.xyz/">
    <img src="https://img.shields.io/badge/学生单机版-grade.202991001.xyz-7c3aed?style=for-the-badge" alt="个人单机版" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/开源协议-MIT-0f172a?style=for-the-badge" alt="MIT License" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2018%20%E9%9B%B6%E4%BE%9D%E8%B5%96-3c873a?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 18+" />
  <img src="https://img.shields.io/badge/Android-8.0%2B%20Compose-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android 8.0+" />
  <img src="https://img.shields.io/badge/自动化测试-162%20Passed-0284c7?style=flat-square" alt="162 Tests Passed" />
  <img src="https://img.shields.io/badge/数据存储-100%25%20本地自控-f59e0b?style=flat-square" alt="本地自控" />
  <img src="https://img.shields.io/badge/包名-cn.gradebook.app-64748b?style=flat-square" alt="Package Name" />
</p>

<p>
  <a href="https://pengyuyan29.github.io/grade-manager/"><strong>🌐 班级版官网</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/pengyuyan29/grade-manager/releases/latest"><strong>⬇️ 下载 Android 客户端</strong></a>
  &nbsp;·&nbsp;
  <a href="#-核心特性"><strong>✨ 核心特性</strong></a>
  &nbsp;·&nbsp;
  <a href="#-快速部署"><strong>🚀 快速部署</strong></a>
  &nbsp;·&nbsp;
  <a href="#-版本选择班级版-vs-个人单机版"><strong>🔀 版本对比</strong></a>
  &nbsp;·&nbsp;
  <a href="#-android-客户端与源码构建"><strong>📱 客户端指南</strong></a>
</p>

</div>

---

> [!TIP]
> **如果你只是学生个人想离线管理自己的成绩，无需搭建服务器** 👉 请直接使用同系列独立单机应用 **[成绩册 · 个人版（grade.202991001.xyz）](https://grade.202991001.xyz/)**（仓库：[`pengyuyan29/gradebook-personal`](https://github.com/pengyuyan29/gradebook-personal)），支持四大查分平台同步与 Excel/CSV 全班成绩单离线解析，且可与本应用同机共存。

---

## 🔒 开源承诺与数据安全

1. **零第三方依赖、单进程开箱即用**：服务端全部基于 Node.js 原生内置模块编写，无需 `npm install`，无需安装 MySQL / Redis 等外部数据库，下载代码即可启动。
2. **数据 100% 归部署者所有**：账号、班级、考试、成绩、答题卡扫描件与自动快照均保存在本地 `DATA_DIR`（默认 `work/data/`），**无任何云端上报、无遥测统计、无第三方追踪**。
3. **开源客户端无硬编码私有地址**：GitHub Releases 发布的 `gradebook-*.apk` 不内置任何私人服务器地址，首次启动可自由绑定公网 HTTPS 或局域网 HTTP 实例。
4. **生产级容灾保护**：原子落盘 + 40ms 写入合并 + 每 5 分钟滚动快照（保留 15 份）+ 每日快照（保留 30 天）+ 危险操作前强制快照与可逆操作一键撤销。

---

## ✨ 核心特性

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🧊 双端统一液态玻璃视觉</h3>
      <ul>
        <li>网页端与 Android 客户端（手机悬浮胶囊 / 平板双栏 Bento）统一采用纯无色高透液态玻璃、柔和浮起阴影与九科柔彩视觉。</li>
        <li>Android 端支持实时调节<strong>玻璃不透明度（5%–90%）</strong>与<strong>模糊强度（20%–240%）</strong>，更新弹窗、操作指引、外观设置与成就殿堂全面升级为高可读磨砂玻璃。</li>
        <li>全端长考试标题与页面标题支持单行自动横向滚动（marquee），不再换行撑高卡片。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📊 教师管理与三维度学情分析</h3>
      <ul>
        <li><strong>严格权限隔离</strong>：教师可管理班级、批量导入/录入成绩、讲评试卷与核对答题卡归属；学生仅可查阅本人成绩、匿名同场班均与个人成长档案。</li>
        <li><strong>总分 / 文科 / 理科三口径</strong>：自动派生文理组合与同分并列排名，支持按学期、学年或单场切换个人 vs 班均双线趋势、名次轨迹与九科热力矩阵。</li>
        <li>教师编辑成绩保留原始小数精度与屏幕旋转草稿；详情见 <a href="work/android/README.md">Android 客户端说明</a>。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🏆 76 枚双端成就殿堂与闪光小徽章</h3>
      <ul>
        <li>8 维度 × 5 档稀有度（普通 / 稀有 / 史诗 / 传说 / 神话）+ 永久/限时双时效，含个人与班级集体荣誉。</li>
        <li>Web 网页端与 Android 双端同步升级为<strong>移动端 3 列正方形大徽章方阵</strong>（星辉纹章占满 ~76%，点击弹出磨砂详情与获得历史）。</li>
        <li>姓名后方展示<strong>纯图标动态闪光小徽章</strong>（微型稀有度几何纹章 + 全息扫光 + 微星芒），学生可在成就殿堂自由切换佩戴。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>📖 考试/学年回顾与双源自动更新</h3>
      <ul>
        <li><strong>考试回顾 & 学年回顾</strong>：教师按场次或学年一键开放、预览留档或撤回，学生端按开放快照生成沉浸式回顾卡片。</li>
        <li><strong>双源 APK 高速分发</strong>：实例启动自动缓存 GitHub Release 最新安装包，访问 <code>&lt;你的站点&gt;/app</code> 优先本机直出，缺失自动 302 回退 GitHub。</li>
        <li>网页后台「数据安全 → 系统版本与 GitHub 同步」支持一键检测更新、同步本机 APK 与备份后拉取代码升级。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🔀 版本选择：班级版 vs 个人单机版

| 对比维度 | **成绩管理系统 · 班级版**（本仓库） | **成绩册 · 个人版**（[`gradebook-personal`](https://github.com/pengyuyan29/gradebook-personal)） |
| :--- | :--- | :--- |
| **定位** | 面向教师、班主任与全班师生的自托管系统 | 面向学生个人 / 家长的纯单机离线客户端 |
| **架构** | 零依赖 Node.js 服务端 + Web SPA + Android App | 纯 Android 本地离线，无需服务器 |
| **数据录入** | 教师后台批量导入/录入、试卷与答题卡管理 | 新教育 / 好分数 / 智学网 / 七天网络同步 + Excel/CSV 全班成绩单离线导入 |
| **成就与回顾** | 76 枚个人+班级成就 · 教师控权发布考试/学年回顾 | 69 枚离线个人成就 · 随时本地生成考试/学年回顾 |
| **官方展示页** | **[https://pengyuyan29.github.io/grade-manager/](https://pengyuyan29.github.io/grade-manager/)** | **[https://grade.202991001.xyz/](https://grade.202991001.xyz/)** |

---

## 🚀 快速部署

> 前置要求：**Node.js 18 或更高版本**（推荐 Node.js 20 / 22 LTS），全程无需 `npm install`。

### 30 秒本地体验（Windows / macOS / Linux）

```bash
git clone https://github.com/pengyuyan29/grade-manager.git
cd grade-manager
node work/server.js
```

启动后打开浏览器访问 **`http://127.0.0.1:3000/`**（App 展示下载页：**`http://127.0.0.1:3000/app`**）。
- 首次启动会自动创建管理员 **`admin`**（默认密码 `admin123456`，首次登录强制修改）以及一套 16 名合成学生的演示班级。
- 同一 Wi-Fi 下的手机/平板打开「成绩册」App，填写 `http://<电脑局域网IP>:3000` 即可直连。

<details>
<summary><strong>💻 桌面端完整指引（Windows 防火墙 / macOS / Linux 局域网连接）</strong></summary>

#### Windows 电脑
```powershell
# 自定义端口与独立数据目录
$env:PORT = "3000"
$env:DATA_DIR = "D:\grade-data"
node work/server.js

# 放行局域网入站访问（管理员 PowerShell，仅需一次）
New-NetFirewallRule -DisplayName "Grade Manager 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```
在 PowerShell 运行 `ipconfig` 获取局域网 IPv4 地址（如 `192.168.1.20`），手机端填 `http://192.168.1.20:3000` 即可。

#### macOS 电脑
```bash
PORT=3000 DATA_DIR="$HOME/grade-manager-data" node work/server.js
ipconfig getifaddr en0   # 查看 Wi-Fi 局域网 IP（有线网可试 en1）
```

#### Linux 桌面
```bash
# Ubuntu / Debian
sudo apt update && sudo apt install -y nodejs git
# 查看局域网 IP 并放行端口
hostname -I
sudo ufw allow 3000/tcp
node work/server.js
```

</details>

<details>
<summary><strong>🐧 Linux 生产服务器部署（推荐：systemd + Nginx + HTTPS）</strong></summary>

仓库 [`deploy/`](./deploy/) 内置了安全加固的 `systemd` 与 `Nginx` 配置模板。

#### 1. 创建低权限用户、克隆代码与数据目录
```bash
sudo useradd --system --home /opt/grade-manager --shell /usr/sbin/nologin grade-manager
sudo git clone https://github.com/pengyuyan29/grade-manager.git /opt/grade-manager
sudo mkdir -p /var/lib/grade-manager
sudo chown -R grade-manager:grade-manager /var/lib/grade-manager
sudo chmod 700 /var/lib/grade-manager
```

#### 2. 创建环境变量文件 `/etc/grade-manager.env`
```bash
sudo tee /etc/grade-manager.env >/dev/null <<'EOF'
NODE_ENV=production
HOST=127.0.0.1
PORT=3001
DATA_DIR=/var/lib/grade-manager
COOKIE_SECURE=1
GITHUB_REPO=pengyuyan29/grade-manager
AUTO_SYNC_APK=true
# ADMIN_PASSWORD=请替换为强密码
# SITE_ICP=
# SITE_POLICE=
# SITE_POLICE_CODE=
EOF
sudo chmod 600 /etc/grade-manager.env
```

#### 3. 注册并启动 `systemd` 服务
参考 [`deploy/grade-manager.service`](./deploy/grade-manager.service) 写入 `/etc/systemd/system/grade-manager.service`（确认 `ExecStart` 与 `which node` 一致）：
```ini
[Unit]
Description=Grade Manager
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=grade-manager
Group=grade-manager
WorkingDirectory=/opt/grade-manager/work
EnvironmentFile=/etc/grade-manager.env
ExecStart=/usr/bin/node /opt/grade-manager/work/server.js
Restart=always
RestartSec=3
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/grade-manager

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now grade-manager
sudo systemctl status grade-manager
```

#### 4. 配置 Nginx 反向代理与 HTTPS
参考 [`deploy/nginx.conf.example`](./deploy/nginx.conf.example) 反代至 `http://127.0.0.1:3001`（建议配置 `client_max_body_size 64m` 与 `proxy_buffering off`），配合 Certbot 签发免费 HTTPS 证书后执行 `sudo nginx -t && sudo systemctl reload nginx`。
> 如仅在内网纯 HTTP 部署，请将 `COOKIE_SECURE` 设为 `0` 或删除该行。

</details>

<details>
<summary><strong>🪟 Windows Server / 🍎 Mac mini 常驻部署</strong></summary>

#### Windows Server（PM2 / NSSM）
```powershell
npm install -g pm2 pm2-windows-startup
pm2-startup install
$env:PORT="3000"; $env:DATA_DIR="C:\Data\grade-manager"; $env:GITHUB_REPO="pengyuyan29/grade-manager"
pm2 start C:\Services\grade-manager\work\server.js --name grade-manager
pm2 save
```
也可使用 [NSSM](https://nssm.cc/) 图形化注册为 Windows 服务，前端配合 Caddy / Nginx / IIS ARR 反代 HTTPS。

#### macOS / Mac mini（launchd）
创建 `~/Library/LaunchAgents/com.grade-manager.plist`（将 `<USER>` 与 `node` 路径替换为本机实际路径）：
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.grade-manager</string>
  <key>ProgramArguments</key>
  <array>
    <string>/opt/homebrew/bin/node</string>
    <string>/Users/<USER>/grade-manager/work/server.js</string>
  </array>
  <key>WorkingDirectory</key><string>/Users/<USER>/grade-manager/work</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PORT</key><string>3000</string>
    <key>HOST</key><string>0.0.0.0</string>
    <key>DATA_DIR</key><string>/Users/<USER>/grade-manager-data</string>
    <key>GITHUB_REPO</key><string>pengyuyan29/grade-manager</string>
    <key>AUTO_SYNC_APK</key><string>true</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
```
```bash
launchctl load -w ~/Library/LaunchAgents/com.grade-manager.plist
```

</details>

---

## 📱 Android 客户端与源码构建

### 1. 安装与连接
- **从自建站点下载（推荐）**：访问 `https://<你的域名>/app`（本机高速直出，缺失自动回退 GitHub Release）。
- **从 GitHub Releases 下载**：前往 [Releases](https://github.com/pengyuyan29/grade-manager/releases/latest) 获取 `gradebook-1.4.3.apk`。
- **首次配置地址**：打开 App 在登录页点击 **「点击配置您的服务器地址」**，公网填 `https://your-domain.com`，局域网填 `http://192.168.x.x:3000`。

### 2. 自行构建正式版 Release APK

> [!IMPORTANT]
> **构建规范**：日常构建与发版**一律仅打固定签名正式版 Release APK，不再构建 Debug 包**（脚本已自动执行单元测试、Android Lint 与证书指纹校验，详见 [`docs/RELEASE-GUIDE.md`](./docs/RELEASE-GUIDE.md)）。

```powershell
# 构建开源通用正式版（无默认服务地址）
powershell -ExecutionPolicy Bypass -File .\scripts\build-android.ps1 -Variant Release -UpdateManifest

# 为学校 / 个人域名构建预填服务地址的定制正式版
powershell -ExecutionPolicy Bypass -File .\scripts\build-android.ps1 -Variant Release -DefaultServer "https://grades.example.com"
```

---

## ⚙️ 环境变量与日常维护

<details>
<summary><strong>点击展开：完整环境变量表（参考 <code>.env.example</code>）</strong></summary>

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP 监听端口 |
| `HOST` | `0.0.0.0` | 监听网卡地址（Nginx 反代建议 `127.0.0.1`） |
| `DATA_DIR` | `work/data` | 业务数据、快照备份、试卷图片与 APK 缓存目录 |
| `ADMIN_PASSWORD` | `admin123456` | 全新空库首次启动初始管理员密码（首次登录强制修改） |
| `COOKIE_SECURE` | `0` | 设为 `1` 时启用 `Secure` Cookie（仅 HTTPS 环境开启） |
| `GITHUB_REPO` | `pengyuyan29/grade-manager` | 检测更新与同步 APK 的 GitHub 仓库，设为 `off` 关闭外网请求 |
| `GITHUB_TOKEN` | 空 | 可选，提高服务器访问 GitHub API 的速率上限 |
| `AUTO_SYNC_APK` | `true` | 启动或本机缺失 APK 时自动从 GitHub Release 拉取缓存 |
| `CF_TURNSTILE_SITEKEY` / `CF_TURNSTILE_SECRETKEY` | 空 | 可选 Cloudflare Turnstile 人机验证，留空则关闭 |
| `SITE_ICP` / `SITE_POLICE` / `SITE_POLICE_CODE` | 空 | 可选页脚 ICP / 公安备案信息，留空则隐藏 |

</details>

- **一键升级**：使用 `git clone` 部署时，管理员在网页后台 **「数据安全 → 系统版本与 GitHub 同步」** 即可自动备份后拉取新版代码与最新 APK；或在服务器执行 `git pull --ff-only && sudo systemctl restart grade-manager`。
- **运行自动化测试**：`cd work && node --test`（共 162 项服务端与前端测试）。

---

## 📁 项目结构与开源协议

```text
grade-manager/
├── README.md                    # 本文档
├── LICENSE                      # MIT 开源许可证
├── .env.example                 # 环境变量配置示例
├── deploy/                      # Linux systemd 与 Nginx 生产加固模板
├── site/                        # GitHub Pages 项目官网源码
├── scripts/                     # Release 构建、版本同步与一键发版脚本
└── work/
    ├── server.js                # Node.js 零依赖 HTTP 服务入口
    ├── package.json             # 服务端版本元数据
    ├── lib/                     # 认证、排名、文理科、成就、GitHub 更新与 APK 分发
    ├── public/                  # 网页端单页应用 + /app 客户端展示下载页
    ├── android/                 # Kotlin + Jetpack Compose 原生 Android 客户端
    └── test/                    # 162 项服务端与前端自动化测试
```

本项目基于 **[MIT License](./LICENSE)** 开源发布。欢迎 Star ⭐、Fork、提交 Issue 或 Pull Request！
