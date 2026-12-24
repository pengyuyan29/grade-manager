# 成绩管理系统 & 成绩册 Android 客户端

<p align="center">
  <img src="work/public/favicon.svg" width="80" height="80" alt="成绩册 Logo" />
</p>

<p align="center">
  <strong>开源、零第三方依赖、数据完全自控的现代化成绩管理与学情分析系统（网页端 + 原生 Android 手机/平板客户端）</strong>
</p>

<p align="center">
  <a href="https://pengyuyan29.github.io/grade-manager/"><img src="https://img.shields.io/badge/项目展示页-GitHub%20Pages-2d5b94?style=flat-square" alt="GitHub Pages" /></a>
  <a href="https://github.com/pengyuyan29/grade-manager/releases/latest"><img src="https://img.shields.io/github/v/release/pengyuyan29/grade-manager?style=flat-square&color=42bd8a&label=最新版本" alt="Latest Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/开源协议-MIT-blue?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A5%2018%20(%E9%9B%B6%E4%BE%9D%E8%B5%96)-3c873a?style=flat-square" alt="Node.js 18+" />
  <img src="https://img.shields.io/badge/Android-8.0%2B%20Compose-3ddc84?style=flat-square" alt="Android 8.0+" />
</p>

- **在线项目展示与下载页（GitHub Pages）**：https://pengyuyan29.github.io/grade-manager/
- **最新 Android 安装包下载（Releases）**：https://github.com/pengyuyan29/grade-manager/releases/latest

---

## 开源说明与隐私承诺

本项目基于 **[MIT License](./LICENSE)** 完全公开开源，适合教师、班主任、教研组或个人在自己的电脑或服务器上独立部署：

1. **零第三方依赖、开箱即用**：服务端全部由 Node.js 原生内置模块编写，无需 `npm install`，无需安装 MySQL / Redis 等外部数据库，单进程即可稳定运行。
2. **数据 100% 归部署者所有**：所有账号、班级、考试、成绩、答题卡扫描件与自动备份均保存在你本地的 `DATA_DIR`（默认 `work/data/`）中，**无任何云端上报、无遥测统计、无第三方追踪**。
3. **客户端无硬编码私有地址**：GitHub Releases 发布的 Android 安装包（`gradebook-*.apk`）不内置任何私人服务器地址，首次打开可自由填写你部署的公网 HTTPS 或局域网 HTTP 地址。
4. **开放协作与二次开发**：允许自由 Fork、修改定制、用于个人或学校内部教学场景，欢迎提交 Issue 反馈问题或发起 Pull Request 共同完善。

---

## 核心特性

- **双端统一高透液态玻璃视觉**：网页端与 Android 客户端（手机悬浮胶囊 / 平板双栏 Bento）统一采用纯无色高透玻璃、柔和浮起阴影、核心数字强调色（`#2D5B94`）与九科柔彩进度条。
- **教师与学生权限隔离**：教师支持班级管理、名单与成绩批量导入/录入、试卷讲评与答题卡归属管理；学生仅可查看本人成绩、匿名同场班均与个人成长档案。
- **总成绩 / 文科 / 理科三维度洞察**：单场快照与历次趋势一键切换总分、文科（语数英政史地）、理科（语数英物化生），自动计算班级排名、得分率与优劣势学科诊断。
- **Android 学情分析**。首页可查看得分、班排、年排和较上场的变化。分析页支持按学期、学年或单场筛选，用双线趋势对比个人与班均，点击学科热力图查看逐场明细。教师可查看班级分布、及格率和优秀率，编辑成绩时保留原始精度与旋转前的草稿。详见 [Android 使用说明](work/android/README.md)。
- **考试回顾与学年回顾**。在 Android 首页点击「回顾」，按场次翻阅得分、名次和成就，或按学年查看代表考试和各科变化。教师可按场次或学年开放回顾、预览留档和撤回。学生的回顾只使用当前开放的成绩快照。
- **76 项成长成就与炫彩徽章佩戴**：内置 5 档稀有度（普通 / 稀有 / 史诗 / 传说 / 神话）成长成就体系；Android 端默认佩戴最高价值徽章在姓名后方，支持在成就殿堂自由更换。
- **GitHub 自动更新与双源 APK 分发**：
  - 任意部署实例启动后自动从 GitHub Releases 拉取最新 Android 安装包缓存至本机。
  - 访问 `<你的站点>/app` 下载客户端时**优先本机服务器高速直出，失败自动 302 回退 GitHub Release**；Android App 内置版本自动检测与双源下载安装。
  - 管理员可在网页后台「数据安全 → 系统版本与 GitHub 同步」一键检测新版本、拉取最新 APK，或在 Git 克隆部署下自动备份数据库后拉取更新。
- **内置数据保护**：原子落盘、40ms 写入合并、每 5 分钟滚动快照（保留 15 份）+ 每日快照（保留 30 天）、危险操作前强制快照与可逆操作一键撤销。

---

## 目录导航

- [一、个人电脑本地部署（Windows / macOS / Linux 桌面）](#一个人电脑本地部署windows--macos--linux-桌面)
  - [1. Windows 电脑部署](#1-windows-电脑部署)
  - [2. macOS 电脑部署](#2-macos-电脑部署)
  - [3. Linux 桌面电脑部署](#3-linux-桌面电脑部署)
- [二、服务器长期生产部署（Linux / Windows Server / macOS）](#二服务器长期生产部署linux--windows-server--macos)
  - [1. Linux 服务器部署（推荐：systemd + Nginx + HTTPS）](#1-linux-服务器部署推荐systemd--nginx--https)
  - [2. Windows Server 服务器部署](#2-windows-server-服务器部署)
  - [3. macOS 服务器 / Mac mini 常驻部署](#3-macos-服务器--mac-mini-常驻部署)
- [三、Android 客户端安装、连接与自行构建](#三android-客户端安装连接与自行构建)
- [四、环境变量完整说明](#四环境变量完整说明)
- [五、首次登录、升级与日常维护](#五首次登录升级与日常维护)
- [六、项目结构与开源协议](#六项目结构与开源协议)

---

## 一、个人电脑本地部署（Windows / macOS / Linux 桌面）

适合单人使用、教室电脑本地管理，或家庭/办公室同一 Wi-Fi 局域网内用手机、平板直接访问。

> 前置要求：**Node.js 18 或更高版本**（推荐 Node.js 20 / 22 LTS），全程无需 `npm install`。

### 1. Windows 电脑部署

1. **安装 Node.js 与 Git**
   - 从 https://nodejs.org/ 下载并安装 LTS 版本（一路下一步即可）。
   - 可选安装 Git（https://git-scm.com/），或直接在 GitHub 页面点击 `Code → Download ZIP` 解压到本地目录（例如 `D:\grade-manager`）。
2. **获取代码并启动**
   打开 **PowerShell** 或 **命令提示符（CMD）**：
   ```powershell
   git clone https://github.com/pengyuyan29/grade-manager.git
   cd grade-manager
   node work/server.js
   ```
   如需指定端口或独立数据目录（PowerShell）：
   ```powershell
   $env:PORT = "3000"
   $env:DATA_DIR = "D:\grade-data"
   node work/server.js
   ```
3. **本机访问与局域网手机连接**
   - 本机浏览器打开：`http://127.0.0.1:3000/`（App 展示下载页：`http://127.0.0.1:3000/app`）。
   - 查看电脑局域网 IP：在 PowerShell 运行 `ipconfig`，找到当前 Wi-Fi / 以太网下的 `IPv4 地址`（例如 `192.168.1.20`）。
   - 放行 Windows 防火墙（管理员 PowerShell，仅需一次）：
     ```powershell
     New-NetFirewallRule -DisplayName "Grade Manager 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
     ```
   - 手机连接同一 Wi-Fi 后，打开「成绩册」App，在登录页点击**服务地址**填写 `http://192.168.1.20:3000` 即可直连。

---

### 2. macOS 电脑部署

1. **安装 Node.js**
   - 方式一（Homebrew）：`brew install node`
   - 方式二：前往 https://nodejs.org/ 下载 Apple Silicon / Intel 官方安装包。
2. **获取代码并启动**
   打开「终端（Terminal）」：
   ```bash
   git clone https://github.com/pengyuyan29/grade-manager.git
   cd grade-manager
   node work/server.js
   ```
   自定义端口与数据目录：
   ```bash
   PORT=3000 DATA_DIR="$HOME/grade-manager-data" node work/server.js
   ```
3. **本机访问与局域网手机连接**
   - 本机浏览器打开：`http://127.0.0.1:3000/`（App 展示下载页：`http://127.0.0.1:3000/app`）。
   - 查看 Mac 局域网 IP：
     ```bash
     ipconfig getifaddr en0   # Wi-Fi；如为有线网可试 en1
     ```
   - 若系统弹出「是否允许 node 接受传入网络连接」，点击**允许**。
   - 同一 Wi-Fi 下的手机/平板在 App 中填写 `http://<Mac的IP>:3000` 即可连接。

---

### 3. Linux 桌面电脑部署

适用 Ubuntu Desktop、Debian、Fedora、Arch、Manjaro、Deepin 等发行版。

1. **安装 Node.js 18+**
   ```bash
   # Ubuntu / Debian（如系统源版本低于 18，建议通过 nvm 或 NodeSource 安装）
   sudo apt update && sudo apt install -y nodejs git

   # Fedora
   sudo dnf install -y nodejs git

   # Arch / Manjaro
   sudo pacman -S nodejs git
   ```
   确认版本：`node -v`（需 `>= v18.0.0`）。
2. **获取代码并启动**
   ```bash
   git clone https://github.com/pengyuyan29/grade-manager.git
   cd grade-manager
   node work/server.js
   ```
3. **局域网访问**
   - 查看局域网 IP：`hostname -I`
   - 如开启了 `ufw` 防火墙，放行 3000 端口：`sudo ufw allow 3000/tcp`
   - 手机在 App 中填写 `http://<电脑IP>:3000` 即可使用。

---

## 二、服务器长期生产部署（Linux / Windows Server / macOS）

适合学校、班级或个人在云服务器 / VPS / 校内主机上 7×24 小时公网或内网运行，强烈建议配合 **HTTPS 域名** 与 **独立数据目录**。

### 1. Linux 服务器部署（推荐：systemd + Nginx + HTTPS）

仓库已在 [`deploy/`](./deploy/) 目录下内置了安全加固的 `systemd` 与 `Nginx` 配置模板。

#### 第一步：准备 Node.js、低权限用户与代码目录
```bash
# 1. 创建专用的无登录系统用户
sudo useradd --system --home /opt/grade-manager --shell /usr/sbin/nologin grade-manager

# 2. 克隆代码到 /opt/grade-manager（保留 Git 目录以便后台一键从 GitHub 更新）
sudo git clone https://github.com/pengyuyan29/grade-manager.git /opt/grade-manager

# 3. 创建独立数据目录（存放 db.json、backups、papers 和自动缓存的 APK）
sudo mkdir -p /var/lib/grade-manager
sudo chown -R grade-manager:grade-manager /var/lib/grade-manager
sudo chmod 700 /var/lib/grade-manager
```

#### 第二步：创建环境配置文件 `/etc/grade-manager.env`
```bash
sudo tee /etc/grade-manager.env >/dev/null <<'EOF'
NODE_ENV=production
HOST=127.0.0.1
PORT=3001
DATA_DIR=/var/lib/grade-manager
COOKIE_SECURE=1
GITHUB_REPO=pengyuyan29/grade-manager
AUTO_SYNC_APK=true
# 可选：首次启动管理员初始密码（不填默认 admin123456，登录后强制修改）
# ADMIN_PASSWORD=请替换为强密码
# 可选：网站页脚备案信息
# SITE_ICP=
# SITE_POLICE=
# SITE_POLICE_CODE=
EOF
sudo chmod 600 /etc/grade-manager.env
```

#### 第三步：注册并启动 systemd 守护进程
确认本机 Node 路径（`which node`），写入 `/etc/systemd/system/grade-manager.service`（可参考 [`deploy/grade-manager.service`](./deploy/grade-manager.service)）：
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

启用并启动服务：
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now grade-manager
sudo systemctl status grade-manager
```

#### 第四步：配置 Nginx 反向代理与 HTTPS 证书
参考 [`deploy/nginx.conf.example`](./deploy/nginx.conf.example)，将 `server_name` 替换为你的域名并反代至 `http://127.0.0.1:3001`（建议开启 `client_max_body_size 64m` 与 `proxy_buffering off` 以便高速上传答题卡和下载 APK），使用 Certbot 签发免费 HTTPS 证书后重载 Nginx：
```bash
sudo nginx -t && sudo systemctl reload nginx
```
> **提示**：如仅在内网纯 HTTP 部署，请将 `COOKIE_SECURE` 设为 `0` 或删除该行，否则浏览器不会在 HTTP 下发送 Secure Cookie。

---

### 2. Windows Server 服务器部署

1. 安装 Node.js 18+ LTS，将仓库克隆至例如 `C:\Services\grade-manager`，创建独立数据目录 `C:\Data\grade-manager`。
2. 推荐使用 **[NSSM](https://nssm.cc/)** 或 **PM2** 将服务注册为 Windows 系统服务（开机自启、崩溃自动拉起）：
   - **方式 A（PM2）**：
     ```powershell
     npm install -g pm2 pm2-windows-startup
     pm2-startup install
     $env:PORT="3000"; $env:DATA_DIR="C:\Data\grade-manager"; $env:GITHUB_REPO="pengyuyan29/grade-manager"
     pm2 start C:\Services\grade-manager\work\server.js --name grade-manager
     pm2 save
     ```
   - **方式 B（NSSM 图形化注册）**：执行 `nssm install grade-manager`，Application Path 填 `C:\Program Files\nodejs\node.exe`，Arguments 填 `C:\Services\grade-manager\work\server.js`，AppEnvironmentExtra 填入 `PORT=3000`、`DATA_DIR=C:\Data\grade-manager` 等变量。
3. 如需公网 HTTPS 域名访问，在前面挂载 **Caddy**（自动申请 Let's Encrypt 证书）或 **Nginx / IIS ARR** 反向代理至 `127.0.0.1:3000`，同时配置 `COOKIE_SECURE=1`。

---

### 3. macOS 服务器 / Mac mini 常驻部署

适合用闲置 Mac mini 作为家庭或教研室长期服务器，使用 macOS 原生 `launchd` 实现后台常驻与开机自启：

1. 克隆仓库至 `/Users/<你的用户名>/grade-manager`，准备数据目录 `/Users/<你的用户名>/grade-manager-data`。
2. 新建 `~/Library/LaunchAgents/com.grade-manager.plist`（将 `<USER>` 与 `node` 路径替换为 `which node` 的实际输出）：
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
     <key>StandardOutPath</key><string>/tmp/grade-manager.out.log</string>
     <key>StandardErrorPath</key><string>/tmp/grade-manager.err.log</string>
   </dict>
   </plist>
   ```
3. 加载并启动：
   ```bash
   launchctl load -w ~/Library/LaunchAgents/com.grade-manager.plist
   ```
   如需公网 HTTPS，可在前端配置 Caddy（`brew install caddy`）反向代理至 `127.0.0.1:3000`。

---

## 三、Android 客户端安装、连接与自行构建

### 1. 直接下载安装（推荐）
- **从你部署的网站下载**：访问 `http(s)://<你的服务地址>/app`（部署后服务端会自动从 GitHub 拉取最新 APK 缓存至本机；如本机未缓存则自动跳转 GitHub Release 下载）。
- **从 GitHub Releases 下载**：前往 https://github.com/pengyuyan29/grade-manager/releases/latest 下载 `gradebook-1.4.3.apk`。

### 2. 首次配置自建服务器地址
- 开源发行版 APK **不内置任何默认服务地址**。
- 安装打开后，在登录页点击**「点击配置您的服务器地址」**输入：
  - 公网部署：`https://your-domain.com`（公网地址强制要求 HTTPS）
  - 电脑/局域网部署：`http://192.168.x.x:3000` 或 `http://127.0.0.1:3000`（局域网私有 IP 与本机允许 HTTP）
- 连接成功后即可使用账号密码登录；首次安装或覆盖升级均会自动弹出交互式操作指引。

### 3. 从源码自行构建 Android APK
需准备 **JDK 17/21** 与 **Android 36 SDK**。构建脚本会自动复用系统已配置的 `ANDROID_HOME`、`JAVA_HOME`、`GRADLE_USER_HOME` 及本机已有 Gradle（也可在根目录创建 `.env.android.local` 显式指定，详见 [RELEASE-GUIDE.md](./docs/RELEASE-GUIDE.md)），不会重复下载环境：
```powershell
# 构建正式固定签名开源通用版（无默认服务地址）
.\scripts\build-android.ps1 -Variant Release

# 如需为学校/个人域名构建预填地址的定制安装包：
.\scripts\build-android.ps1 -Variant Release -DefaultServer "https://grades.example.com"
```
成品输出至 `dist/android/gradebook-<版本号>.apk`（正式签名与版本迭代规范见 [`docs/RELEASE-GUIDE.md`](./docs/RELEASE-GUIDE.md)）。

---

## 四、环境变量完整说明

参考 [`.env.example`](./.env.example)：

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | HTTP 监听端口 |
| `HOST` | `0.0.0.0` | 监听网卡地址（Nginx 反代部署建议设为 `127.0.0.1`） |
| `DATA_DIR` | `work/data` | 业务数据、快照备份、试卷图片与 APK 缓存目录 |
| `ADMIN_PASSWORD` | `admin123456` | 全新空库首次启动时的初始管理员密码（首次登录强制修改） |
| `COOKIE_SECURE` | `0` | 设为 `1` 时登录 Cookie 添加 `Secure` 标记（仅 HTTPS 启用） |
| `GITHUB_REPO` | `pengyuyan29/grade-manager` | 检测更新与同步 APK 的 GitHub 仓库，设为 `off` 可关闭外网访问 |
| `GITHUB_TOKEN` | 空 | 可选，用于提高服务器请求 GitHub API 的速率限制 |
| `AUTO_SYNC_APK` | `true` | 启动或首次下载缺失本机 APK 时，是否自动从 GitHub Release 拉取缓存 |
| `CF_TURNSTILE_SITEKEY` / `CF_TURNSTILE_SECRETKEY` | 空 | 可选 Cloudflare Turnstile 人机验证配置，留空则自动关闭验证码 |
| `SITE_ICP` / `SITE_POLICE` / `SITE_POLICE_CODE` | 空 | 可选页脚 ICP / 公安备案号，留空则不显示 |

---

## 五、首次登录、升级与日常维护

- **初始账号**：全新部署首次启动会自动创建管理员 `admin`（默认密码 `admin123456`，首次登录必须修改）并导入一套 16 名合成示例学生的演示班级（可直接删除后新建真实班级）。
- **如何升级服务端**：
  - **后台一键同步**：使用 `git clone` 部署时，管理员可登录网页端进入 **「数据安全 → 系统版本与 GitHub 同步」**，点击检测更新 → 拉取最新代码（更新前自动快照数据库，绝不触碰 `data/`），随后重启 Node 服务生效；点击「同步最新 APK 到本机」即可刷新本机下载源。
  - **命令行升级**：
    ```bash
    git pull --ff-only
    # Linux systemd: sudo systemctl restart grade-manager
    ```
- **运行自动化测试**：
  ```bash
  cd work && node --test
  ```

---

## 六、项目结构与开源协议

```text
.
├── README.md                    # 本文档
├── LICENSE                      # MIT 开源许可证
├── .env.example                 # 环境变量配置示例
├── deploy/                      # Linux systemd 与 Nginx 生产加固示例
├── site/                        # GitHub Pages 项目展示与下载页源码
├── scripts/                     # Android 构建与测试辅助脚本
└── work/
    ├── server.js                # Node.js 零依赖 HTTP 服务入口
    ├── package.json             # 服务端版本元数据
    ├── lib/                     # 认证、排名、文理科、成就、GitHub 更新与 APK 分发
    ├── public/                  # 网页端单页应用 + /app 客户端展示下载页
    ├── android/                 # Kotlin + Jetpack Compose 原生 Android 客户端
    └── test/                    # 161 项服务端与前端自动化测试
```

本项目采用 **[MIT License](./LICENSE)** 开源发布。欢迎 Star、Fork、提交 Issue 或 Pull Request！
