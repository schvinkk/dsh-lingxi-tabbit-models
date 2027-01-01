# Security Policy

`dsh-lingxi-tabbit-models` 把 WPS 灵犀 / Tabbit 的账号会话接入 DeepSeek Harness（DSH），会接触登录态 Cookie 与 OpenAI 兼容接口，请特别重视凭据与网络边界安全。

## Supported Versions

| 版本 | 支持状态 |
| --- | --- |
| 最新 `main` / `v0.1.x` | 接受安全修复与凭据处理问题报告 |
| 较早版本 | 建议升级到最新版；不单独维护旧版本补丁 |

## Reporting a Vulnerability

请**不要**在公开 Issue 中发布 Cookie、JWT、账号信息、内网地址、可直接利用的 PoC 或绕过上游鉴权的细节。

优先使用 GitHub 的 **Private vulnerability reporting**（仓库已开启）或 **Security Advisory**；如不可用，请通过 GitHub 私下联系维护者，并包含：

- 受影响版本或 commit、Node / DSH 版本、操作系统；
- 部署方式（本机 DSH web / 反向代理 / 远程端口）；
- 不包含真实凭据的最小复现步骤；
- 影响范围（凭据泄露、未授权接口访问、跨站请求、路径/命令执行等）与修复建议。

我们会在确认后尽快评估修复；修复发布前请给予合理的协调披露时间。请仅测试你拥有或获得明确授权的账号与环境。

## Credential & Network Boundaries

- 凭据只通过 DSH `ctx.credentials` 保存在本机，不进仓库、日志、浏览器 localStorage 或第三方请求。
- 一键登录不读取、不传输、不保存密码；只在官方页面登录成功后读取会话 Cookie，并先校验再落库。
- `/api/dsh-lingxi-tabbit-models/*` 与 OpenAI 兼容端点由 DSH web 服务承载，默认只适合回环地址使用；暴露到 LAN / 公网前必须增加认证、限流与 HTTPS。
- 仓库门禁（`pnpm run gates`）会检查硬编码的 `wps_sid` / JWT、密码输入框和敏感词，并拦截源码 / 测试里的个人 Windows 用户目录绝对路径；提交前请先运行 `pnpm run gates`。
- `test/live-*.mjs` 等真机联调脚本不含任何本机路径：凭据文件与令牌位置一律通过环境变量传入（`LINGXI_CREDENTIALS_FILE`、`TABBIT_TOKEN_FILE`、`MUSEAI_TOKEN_FILE` 等，见 `test/README.md`），不会把电脑用户名、目录结构写进仓库。
- 如怀疑 Cookie 泄露：立即在官方站点退出登录 / 失效会话，在面板点「删除凭据」，再重新一键登录；同时检查 DSH 与反向代理日志是否被公开。
- 请勿把真实 Cookie 粘贴到 Issue、截图、调试日志或聊天记录。
