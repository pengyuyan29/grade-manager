# 成绩册 · Android (v1.1.0)

成绩管理系统的 Kotlin / Jetpack Compose 原生客户端，应用包名 `cn.gradebook.app`，支持 Android 8.0（API 26）及以上。开源发行版无硬编码默认服务地址，首次打开可一键填写自建公网 HTTPS 或局域网 HTTP 服务器地址。

## 核心亮点

- **纯无色高透液态玻璃与多端自适应**：Android 13+ 启用 AGSL 边缘光学折射；手机端为底部悬浮液态胶囊，平板端（≥ 840 dp）自动展开左右等高对齐 Bento 双栏与卡片内滚动。
- **总成绩 / 文科 / 理科三维度**：与服务端同源计算，支持单场与历次趋势切换，九科柔彩进度条自动标注同场班均线，统一数字强调色（`#2D5B94` / `#8EC5FC`）。
- **炫彩成就殿堂与自定义佩戴**：同步 76 项 5 档稀有度成就，默认在姓名后方佩戴最高价值成就徽章，支持前往殿堂自由切换。
- **双源自动检测更新与操作指引**：启动时优先检测当前服务器 `/api/app/version`，失败自动回退 GitHub Release；支持应用内进度条下载、SHA-256 校验与一键调起系统安装；全新安装与覆盖升级分别弹出交互式操作指引。

## 构建说明

在仓库根目录运行：

```powershell
# 构建开源版（无默认服务地址）
.\scripts\build-android.ps1

# 如需为自有服务构建预填地址版本
.\scripts\build-android.ps1 -DefaultServer "https://grades.example.com"
```

可通过环境变量 `GRADE_ANDROID_SDK` / `ANDROID_HOME` / `JAVA_HOME` 指定本地 JDK 21 与 Android 36 SDK；成品输出至 `dist/android/gradebook-1.1.0.apk`。

## 目录结构

- `app/src/main/java/cn/gradebook/app/ui/`：高透液态玻璃引擎、主题、图表、成就殿堂、更新与指引弹窗及四页界面
- `app/src/main/java/cn/gradebook/app/data/`：网络请求、数据模型、文理科计算、成就解析、加密会话与双源更新器
- `app/src/main/java/cn/gradebook/app/GradeViewModel.kt`：全局状态与同步逻辑
