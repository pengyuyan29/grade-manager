# 简历编辑器 · Android 平板版

应用包名为 `cn.resumestudio.pad`，最低支持 Android 8.0，编辑界面由系统 Android WebView 渲染。建议使用支持 HTML dialog 和 Web Crypto 的新版 WebView。

应用内置 [简历编辑器](https://resume.660304.xyz/) 的加密入口。打开应用后用网站原密码解锁。编辑、草稿和 A4 预览可离线使用。草稿保存遵循编辑器的「记住本机草稿」设置，跨设备同步使用原站的 `/api/vault`。已有浏览器本地草稿可以通过编辑器的 JSON 备份导入。

宽窗口并列显示结构、画布与格式面板。窗口宽度降到 920 CSS 像素及以下时，切换到区块编辑，设置改用抽屉，A4 预览可随时打开。照片和备份通过系统文件选择器导入。导出 JSON 或 HTML 时可选择目标文件夹，导出 PDF 时在 Android 打印界面选择「另存为 PDF」。

## 本机构建

在仓库根目录执行以下命令。

```powershell
./scripts/build-resume-android.ps1
```

脚本复用成绩册配置中的 JDK、Android 36 SDK、Gradle 9.1.0 和依赖缓存，以离线模式构建并验证签名。安装包位于 `dist/android/resume-studio-pad-1.0.0.apk`。首次正式构建为应用生成独立签名，后续覆盖安装应保留并备份 `.tools/resume-signing/`。

`snapshot/index.html` 保存应用使用的线上加密页面。升级编辑器时替换此文件、核对解锁逻辑及云同步路径，再修改版本号并重新打包。Android 适配样式和系统文件操作位于 `src/main/assets/` 与 `MainActivity.java`。

