# 管理后台发布

## 分支与环境

2026-12-12起按用户确定的规则执行：测试后台只能从 `dev` 构建发布，正式后台只能从 `main` 构建发布。同一套代码在测试验收后再进入正式分支；不得从功能分支直接发布。

| 环境 | Git分支 | 构建命令 | 后台地址 | 管理API |
| --- | --- | --- | --- | --- |
| 测试 | dev | npm run build:test | https://admin-test.sujiegame.com | 127.0.0.1:3101 |
| 正式 | main | npm run build:prod | https://admin.sujiegame.com | 127.0.0.1:3100 |

`deploy/build-admin.sh` 在类型检查和构建前验证分支；环境不匹配、功能分支或 detached HEAD 均退出，不生成新包。发布统一使用上述显式命令，旧 `npm run build` 只是通用本地构建，不作为发布入口。已有产物不能因为一次被拒绝的构建就当作新版本发布。

产物分别为 `dist/test`、`dist/production`，均使用同源 `/admin/v1/*`；部署端仍需核对源提交、环境响应和产物。分支规则不代替数据库与服务配置隔离。新版服务必须显式配置APP_ENV=test或production；三个玩家相关集合由环境固定选择，缺环境不能回落。

## 公告管理

测试分支后台入口为 /announcements。登录后需要 config:read 权限，新增、编辑和图片上传需要 config:write。投放平台清单来自管理 API，图片上传使用 /admin/v1/announcements/images。管理 API 和游戏 API 应同时接入对应环境的公告集合。目录、WebP 工作流和测试步骤见服务端仓库 docs/公告投放与图片目录.md。

## 已完成与待完成

测试后台与管理API已部署，支持重构玩家资料、单金币余额、体力、四种道具、进度和分平台榜，以及轻量资产调整。新版游戏配套请求和手机调整同步已验证。详细协议、迁移和验证见服务端 `docs/verification/2026-12-12-single-wallet.md`；更早的只读后台或分来源金币说明均为历史记录。

同一CloudBase中的正式独立集合及四位旧微信授权玩家预建已完成；测试集合保持现状。正式域名、证书和运行实例仍需逐项落实。正式账密按用户要求先与测试相同，仅私有暂存，不进Git；正式服务未启用。本次收口不部署或合并main。

## 目录与模板

| 环境 | 前端目录 | API目录 | 服务端私有配置 | systemd |
| --- | --- | --- | --- | --- |
| 测试 | /var/www/miao-admin/test/current | /opt/miao-api/test/current | /etc/miao-api/test.env | miao-api@test |
| 正式 | /var/www/miao-admin/production/current | /opt/miao-api/production/current | /etc/miao-api/production.env | miao-api@production |

`apache/zz-miao-admin-*.conf` 为独立虚拟站点；`systemd/miao-api@.service` 为进程模板；`env/*.env.example` 仅含占位配置。真实密钥只存在服务端。两个API运行时均用 `NODE_ENV=production`，以 `APP_ENV=test|production` 区分，监听127.0.0.1；数据继续留在CloudBase，不能通过更换页面域名实现数据隔离。

## SVN保留条件

- 不改变原SVN地址、仓库、认证、权限、证书或默认443站点。
- 代理与SPA回退限制在各自新VirtualHost；后台域名拒绝 `/main/`。新增站点文件名保持 `zz-` 前缀，排在 `svn-main.conf` 后。
- 安装新正式站点前保存配置基线，核对证书、监听端口、API鉴权及环境，再运行Apache语法和虚拟站点检查。
- 需要加载新站点时只在明确发布步骤中安排graceful，不stop/restart；前后核对原SVN默认站点、认证挑战及现有客户端读取。异常仅撤回新增后台站点，不改SVN解决问题。
- 本轮Git收口与分支规则调整不修改服务器配置，也不加载Apache。
