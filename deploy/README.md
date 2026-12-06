# 服务器部署与加固参考

> 本目录提供 Linux + Nginx + systemd 生产部署与安全加固示例。启用前请将示例配置中的 `example.invalid` 与证书路径替换为您自己的域名和证书位置。

1. 创建无登录 shell 的 `grade-manager` 系统用户与组。源码由 root 管理，目录 0755、常规文件 0644；服务用户只读源码、可读写独立数据目录。
2. 数据目录默认位于 `work/data`，生产环境建议通过 `DATA_DIR=/var/lib/grade-manager` 隔离，目录权限设为 `0700`。
3. 替换 service 前核对 Node 的实际安装路径。建议应用只监听 `127.0.0.1`，由 Nginx 终结 HTTPS。
4. 配置域名、TLS 证书与 Nginx 后先执行 `nginx -t`。`COOKIE_SECURE=1` 只在 HTTPS 入口已就绪时启用，纯 HTTP 下浏览器不会发送 Secure Cookie。
5. 登录限流按受信 Nginx 写入的 `X-Real-IP` 区分来源：应用仅在连接来自 `127.0.0.1` 时信任该头。
6. 可在 systemd 环境变量中按需配置 `GITHUB_REPO`、`AUTO_SYNC_APK`、`SITE_ICP`、`SITE_POLICE`、`SITE_POLICE_CODE`、`TURNSTILE_SITE_KEY` 等参数。
