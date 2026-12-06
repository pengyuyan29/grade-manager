# 成绩管理系统 & 成绩册 Android 客户端

零第三方依赖的 Node.js 成绩管理系统（教师端 + 学生端 + 多维学情分析 + 76 项成长成就 + 试卷讲评）与原生 Jetpack Compose Android 客户端「成绩册」。网页端与移动端统一采用纯无色高透液态玻璃与柔和阴影视觉体系，支持个人电脑与服务器开箱自部署。

## 核心特性

- **统一高透液态玻璃视觉**：网页端与 Android 客户端（手机胶囊导航 / 平板双栏 Bento）保持一致的无色高透材质、统一数字强调色（`#2D5B94`）与九科柔彩进度条。
- **总成绩 / 文科 / 理科三维度分析**：单场与历次趋势自由切换总分、文科（语数英政史地）、理科（语数英物化生），自动计算班级排名与同场班均对照。
- **炫彩成就殿堂与徽章佩戴**：内置 76 项 5 档稀有度成长成就，手机端默认佩戴最高价值徽章在姓名旁并支持自由更换。
- **GitHub 自动更新与双源 APK 分发**：
  - 管理员可在后台「数据安全 → 系统版本与 GitHub 同步」一键检测 GitHub 新版本、自动快照备份并拉取更新。
  - 官网 `/app`（`/app.html`）提供 App 展示与下载页；任意人部署后服务端自动从 GitHub Release 拉取最新 APK 到本机缓存，访客下载**优先走本机服务器，失败自动回退 GitHub Release**。
- **开源友好（无硬编码默认服务器）**：GitHub 发行版 APK 不内置任何私有域名，首次打开支持一键填写自建公网 HTTPS 或局域网 HTTP 服务器地址，并附新安装/升级操作指引。

## 快速自部署（个人电脑 / 服务器）

环境要求：**Node.js 18+**（零 npm 外部依赖，无需安装数据库）。

```bash
git clone https://github.com/pengyuyan29/grade-manager.git
cd grade-manager
# 可选：参考 .env.example 设置 PORT / DATA_DIR / GITHUB_REPO
node work/server.js
```

启动后访问：
- 网页端主页：`http://localhost:3000/`
- Android 客户端展示与下载页：`http://localhost:3000/app`

首次启动会自动初始化示例管理员账号（详见终端日志或 `work/lib/seed.js`），请登录后第一时间修改默认密码。

## Android 客户端构建

```powershell
# 构建开源版（无默认服务地址，首次打开自定义填写）
.\scripts\build-android.ps1

# 如需为自有域名构建预填地址版本：
.\scripts\build-android.ps1 -DefaultServer "https://your-domain.com"
```

成品输出至 `dist/android/gradebook-1.1.0.apk`。

## 测试

```bash
# 服务端与前端模块单元测试
cd work && node --test
```

## 目录结构

- `work/server.js`：Node.js HTTP 入口
- `work/lib/`：API、权限、排名、文理科计算、成就评估、GitHub 更新与 APK 分发
- `work/public/`：网页端单页应用与 `/app` 客户端展示下载页
- `work/android/`：原生 Kotlin + Jetpack Compose Android 客户端
- `work/test/`：服务端与前端自动化测试套件
