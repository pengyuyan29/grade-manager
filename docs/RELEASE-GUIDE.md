# Android 版本迭代与固定签名发布规范

为避免因开发环境切换或临时 `debug.keystore` 重建导致 APK 签名漂移（从而无法覆盖安装），本项目实行**单一版本源 + 永久固定 Release 签名 + 证书指纹硬校验**机制。

---

## 一、永久固定签名管理（核心红线）

1. **正式密钥库位置**（已被 `.gitignore` 忽略，**严禁提交至 Git 仓库**）：
   - 密钥库文件：`work/android/signing/gradebook-release.jks`（PKCS12，RSA 2048，有效期 30 年）
   - 本地凭据文件：`work/android/signing/signing.properties`（参考 `signing.properties.example`）
2. **公钥指纹锁定文件**（提交到仓库，用于防呆校验）：
   - `work/android/signing/expected-cert-sha256.txt`
   - 每次通过 `.\scripts\build-android.ps1` 构建 APK 时，脚本会自动调用 `apksigner verify --print-certs` 校验实际签名指纹；若与 `expected-cert-sha256.txt` 不一致，**立即报错中止，拒绝产出错误签名的安装包**。
3. **CI / 新电脑复用方式**：
   - 将 `gradebook-release.jks` 离线妥善备份（如加密网盘 / 密码管理器），切勿丢失；
   - 在新机器恢复该文件与 `signing.properties`，或在 CI/CD 中设置 4 个环境变量：
     - `GRADEBOOK_KEYSTORE_PATH`
     - `GRADEBOOK_KEYSTORE_PASSWORD`
     - `GRADEBOOK_KEY_ALIAS`
     - `GRADEBOOK_KEY_PASSWORD`
4. **注意首次从旧 Debug 签名迁移**：
   - `v1.1.0` 及以前如曾安装过临时 `Android Debug` 签名包，升级到首次正式签名版 `v1.2.0` 时需**卸载旧 Debug 包一次**；从 `v1.2.0` 开始的所有后续版本均使用同一永久正式签名，可永久无缝覆盖升级。

---

## 二、语义化版本迭代规范

1. **版本定义遵循 SemVer `MAJOR.MINOR.PATCH`**：
   - `PATCH`（如 `1.2.0 → 1.2.1`）：Bug 修复、UI 细节微调、安全补丁
   - `MINOR`（如 `1.2.0 → 1.3.0`）：新增功能、视觉与交互升级、兼容旧服务端 API
   - `MAJOR`（如 `1.x.x → 2.0.0`）：架构大升级或不兼容旧协议（可配合 `minSupportedCode` / `forceUpdate`）
2. **`versionCode` 必须严格单调递增**：
   - 与服务端 `work/lib/github-release.js` 的 `semverToVersionCode` 保持一致：`MAJOR * 100 + MINOR * 10 + PATCH`（例如 `1.2.0 → 120`，`1.2.1 → 121`，`1.3.0 → 130`）。
3. **需要同步更新的文件**：
   - `work/android/version.properties`（Android 唯一版本源）
   - `work/package.json`（服务端版本号）
   - `work/public/downloads/android-latest.json`（运行 `build-android.ps1 -UpdateManifest` 自动回写版本、体积、SHA-256；只需补充 `changelog` / `highlights`）

---

## 三、本机构建环境复用规范（杜绝重复下载 Gradle / SDK）

`scripts/android-env.ps1` 会优先复用系统已安装与已配置的全局工具链，**绝不会在项目 `.tools/` 内重新创建隔离的 `gradle-home` 重复下载 Gradle 或依赖缓存**：

1. **Android SDK (`ANDROID_HOME`)**：优先使用系统环境变量 `ANDROID_HOME` / `ANDROID_SDK_ROOT`（需含 `platforms/android-36` 与 `build-tools/36.0.0`），缺失时才回退探测其他候选目录。
2. **JDK (`JAVA_HOME`)**：优先使用系统 `JAVA_HOME`，未设置时自动探测 `C:\Program Files\Java\jdk-21` / `jdk-17` 或 Android Studio JBR。
3. **Gradle 缓存 (`GRADLE_USER_HOME`)**：严格沿用系统环境变量 `GRADLE_USER_HOME`（若未配置则使用标准 `%USERPROFILE%\.gradle`），全机共享依赖缓存。
4. **Gradle 9.1.0 可执行程序复用**：按以下顺序查找本机已解压好的 `gradle.bat`，找到即直接调用，跳过 `gradlew` 下载：
   - 环境变量 `GRADE_GRADLE_BIN`（可在项目根目录创建 `.env.android.local` 固定，已被 `.gitignore` 忽略）
   - `%GRADLE_USER_HOME%\wrapper\dists\gradle-9.1.0-all`
   - `%USERPROFILE%\.gradle\wrapper\dists\gradle-9.1.0-all`
   - 本机已存在的共享缓存目录

如需显式锁定路径，可在仓库根目录新建 `.env.android.local`（不会入库）：
```dotenv
ANDROID_HOME=F:\CherryStdio\musicplayer\.tools\android-sdk
GRADLE_USER_HOME=E:\Documents\VScode\money\.tools\gradle-home
JAVA_HOME=C:\Program Files\Java\jdk-21
GRADE_GRADLE_BIN=F:\CherryStdio\musicplayer\shared-backend\.build\gradle-home\wrapper\dists\gradle-9.1.0-all\7wzd0jkjit61aq2p43wpjgij9\gradle-9.1.0\bin\gradle.bat
```

---

## 四、本地构建与验证

在仓库根目录执行以下命令，生成正式签名包，更新下载清单、服务端与站点页面，运行 Android 和 Node 测试。三个跳过选项让发布脚本停在本地验证阶段。

```powershell
.\scripts\publish-release.ps1 -Build -SkipGitPush -SkipGitHubRelease -SkipServer
```

检查 `dist/android/` 下的 APK 与 `work/public/downloads/android-latest.json` 中的文件名、大小和 SHA-256。已部署实例优先读取 `DATA_DIR/downloads/` 的清单，线上升级时需要同时同步清单与安装包。

## 五、标准一键全链路发布命令（持久化流水线）

以后每次迭代版本，**只需修改 `work/android/version.properties` 与 `work/public/downloads/android-latest.json` 中的更新日志，然后执行一条命令即可完成全链路同步与发布**，不再出现“只打了包但官网 / 服务器 / GitHub Release 还停留在旧版本”的问题：

```powershell
# 一键完成：正式固定签名构建 → 证书指纹核验 → 全站页面/版本同步 → Node测试 → Git推送+Tag → GitHub Release上传APK → 生产服务器部署与APK同步
.\scripts\publish-release.ps1 -Build -CommitMessage "release: v1.x.y <更新概要>"
```

若 APK 已通过 `.\scripts\build-android.ps1 -Variant Release -UpdateManifest` 构建完成，直接执行发布（免重复编译）：
```powershell
.\scripts\publish-release.ps1 -CommitMessage "release: v1.x.y <更新概要>"
```

`publish-release.ps1` 会自动完成以下 6 步并校验每一步结果：
1. **固定签名与指纹防呆**：校验 `dist/android/gradebook-<ver>.apk` 的正式证书 SHA-256 必须与 `work/android/signing/expected-cert-sha256.txt` 一致。
2. **全仓库页面同步**（`scripts/sync-version.ps1`）：自动更新 `work/package.json`、`work/lib/app-release.js`、服务端下载页 `work/public/app.html`、GitHub Pages 官网 `site/index.html` 与 `site/app.js`、`README.md`。
3. **全量自动化测试**：执行 `cd work && node --test`，全部通过才允许发布。
4. **Git 推送与 GitHub Pages 触发**：检查无敏感私钥泄漏后提交、`git tag v<ver>` 并推送 `main` 与标签（自动触发 `.github/workflows/pages.yml` 更新 GitHub Pages）。
5. **GitHub Release 发布**：通过 `gh release` 自动创建/更新 `v<ver>`，附带更新日志、`versionCode`、`SHA-256`、证书指纹，并上传 `gradebook-<ver>.apk`。
6. **生产服务器自动部署与 APK 同步**：若本机存在 `scripts/release_local.py`，自动执行代码灰度校验、Node 22 远端测试、原子更新、同步最新 APK 与 `android-latest.json` 至服务器 `data/downloads/`，并清理旧版 APK 及实时核验 `/api/app/version` 与 `/app` 页面。
