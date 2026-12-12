# 管理后台与 SVN 共用 Apache：部署准备

日期：2026-12-11。用户已选择复用 Apache，前提是不能影响现有 SVN。本轮交付配置与构建准备，配置尚未启用。

## 已确认的范围

同一套后台代码，测试、正式两个入口；数据库继续使用 CloudBase；新后台以重构玩家与资产协议为准。沿用已有 miao-admin 仓库和 codex/user-system-rebuild 工作区，当前不合并 main。资产管理功能和测试管理接口仍需开发，不把前端构建成功等同于后台可用。

## 方案选择

- 已选：复用现有 Apache，给两个新域名增加独立 VirtualHost 和静态目录；API 分别监听本机 3101、3100。保留现有 SVN 默认站点和 IP 访问方式。
- 未选：Nginx 接管 443 并代理 SVN，会额外改变 SVN 访问链路，不适合本轮约束。

## 目录与入口

| 环境 | 域名 | 静态目录 | API |
| --- | --- | --- | --- |
| 测试 | admin-test.sujiegame.com | /var/www/miao-admin/test/current | 127.0.0.1:3101 |
| 正式 | admin.sujiegame.com | /var/www/miao-admin/production/current | 127.0.0.1:3100 |

API 代码目录为 /opt/miao-api/{test,production}/current；各自环境文件为 /etc/miao-api/{test,production}.env，真实文件需限权并排除 Git。目标 CloudBase 环境、权限和数据隔离需在启用前明确，不复用默认生产目标、不复制或清理玩家数据。

## SVN 约束

当前 SVN 由 /etc/apache2/sites-available/svn-main.conf 提供，路由 /main，仓库 /srv/svn/main，公网使用 443。保留 apache2.conf、ports.conf、SVN 站点、认证文件及仓库内容。两个新增配置固定命名 zz-miao-admin-*.conf，加载顺序排在 svn-main.conf 后，确保 IP/未知主机的默认虚拟主机仍为 SVN。

本轮不启用站点、不加载模块、不改 DNS/防火墙、不重启或重载 Apache、不安装或升级服务。临时验证只在 /tmp 下生成隔离配置及测试证书，运行 apache2ctl -t/-S，不启动 Apache 实例。前后对照配置 SHA256、主进程 PID 和 /main/ 未认证响应。

实际启用是后续发布步骤：先备份配置、固定发布版本，验证配置和默认站点，再按独立清单安排一次 graceful reload；上线前后必须验证 SVN 原地址、证书与实际客户端读取。未认证 401 只证明入口及认证挑战仍存在，不能代替带凭据的 checkout/update/commit 验收，也不能承诺共享进程绝对零风险。

## 管理后台行为

前端统一请求相对路径 /admin/v1/*，Apache 将原路径转发给本环境 API；不重写 Origin。证书分别覆盖对应域名，保持 HttpOnly/Secure/SameSite 管理会话。ProxyRequests 关闭，代理仅到本机固定端口。SPA 刷新使用 FallbackResource；管理 API 失败不应返回页面假成功。两个后台域名拒绝 /main 路径。

构建使用 sh deploy/build-admin.sh test 或 production，输出到 dist/test、dist/production，均位于已有忽略目录；显式环境变量防止本机联调配置覆盖目标环境。此脚本不安装依赖、不修改页面或路由。

## 启用前缺项

1. 为两个域名创建 A 记录到 123.207.241.112，申请有效 HTTPS 证书；优先 DNS 验证，当前不为证书验证开放 80 或改 SVN TLS。
2. 确认各环境 CloudBase 数据目标和独立管理员账号、会话及密钥；数据库仍在 CloudBase。
3. 给重构入口 server.ts/loginApp 接入管理环境识别、鉴权及玩家读取；当前没有 /admin/v1，APP_ENV/ADMIN_* 模板并不代表当前入口已经读取或校验它们。
4. 配置 Node 运行时、独立服务用户和两份 API 制品；systemd 文件只是准备模板，当前不能直接启动得到完整后台。
5. 测试后台先通过登录、玩家查询、SPA 刷新、会话隔离与 SVN 共存验收，再单列正式发布清单。

## 参考

- https://httpd.apache.org/docs/2.4/vhosts/name-based.html
- https://httpd.apache.org/docs/2.4/mod/mod_proxy.html
- https://httpd.apache.org/docs/2.4/mod/mod_dir.html#fallbackresource
- https://httpd.apache.org/docs/2.4/stopping.html
