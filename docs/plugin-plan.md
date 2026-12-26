# dsh-lingxi-tabbit-models 插件计划

> 每个阶段只有在上一阶段决策已确定并通过后，才进入下一阶段。

## 阶段 0：目标与能力面

- [x] 插件名：`dsh-lingxi-tabbit-models`
- [x] 一句话目标：把用户自己的 WPS 灵犀（国内版 / 海外版）与 Tabbit 账号接入 DSH 当作大模型 provider 使用
- [x] 能力面清单：HTTP 路由（管理接口 + OpenAI 兼容接口）、LLM provider 注册、浏览器 UI（侧边栏图标 + 完整页面面板）、凭据存储
- [x] 目标 profile：`web`

## 阶段 1：形态决策

- [x] 形态：`bundle-client`
- [x] 分发方式：git 源（`github:schvinkk/dsh-lingxi-tabbit-models#main`），本地目录用于自测
- [x] 包管理器：pnpm

## 阶段 2：脚手架

- [x] 已运行 `scripts/scaffold.py`
- [x] `pnpm install` 通过（pnpm 11 需要 `pnpm-workspace.yaml` 的 `allowBuilds.esbuild`）
- [x] `pnpm run bundle` 通过（esbuild 固定 0.27.7：0.28.x 解析「类字段 + generator 方法」会报错）
- [x] `pnpm run gates` 通过

## 阶段 3：业务实现

- [x] Node half 完成：`src/index.ts` 注册 `lingxi-cn` / `lingxi-global` / `tabbit` 三条线路，并挂载 HTTP 路由
- [x] client half 完成：`src/client/index.ts` 注册 `sidebar.panellist` 图标 + `main` 面板页
- [x] `inject` 已声明所有 `ctx.*` 服务（Node：`credentials` / `llm` / `webServer`；client：`slots`）
- [x] 未手改 `lib/`

## 阶段 4：本地验证

- [x] `npm pack --dry-run` 内容正确（10 个文件：lib/index.js、lib/client.js、cordis.patch.yml、docs/*、README.md、LICENSE）
- [x] 本地安装冒烟通过：profile `web` 内 `link:` 安装后，`/status`、`/providers`、`/models/<线路>`、`/accounts/<线路>`、`/v1/models`、`/v1/chat/completions` 全部返回预期结果（假凭据 → 上游 401 → 502；未知 provider → 400）
- [x] 浏览器无 slot crash：侧边栏出现「灵犀 / Tabbit 模型」入口，面板渲染三张线路卡片，无 “slot entry crashed”

## 阶段 5：发布准备

- [x] Git 仓库与 remote 就绪：`https://github.com/schvinkk/dsh-lingxi-tabbit-models`（公开仓库）
- [x] README 使用真实安装 ref：`github:schvinkk/dsh-lingxi-tabbit-models#main`
- [x] README 有截图（UI 插件）：`docs/screenshot.png`
- [x] 构建产物已提交（`lib/index.js`、`lib/client.js`）

## 阶段 6：发布与最终验证

- [x] 已推送到目标 ref / 已发布：`main` 分支，提交 `0ac0d7b`
- [x] 从目标 ref 重新安装并验证通过：profile 依赖改为 `github:schvinkk/dsh-lingxi-tabbit-models#main`（pnpm 解析到 `codeload.github.com/.../0ac0d7b` tarball），插件重新挂载后 `/status` 与 `/providers` 返回三条线路，冒烟用例全绿
- [x] 仓库元信息：描述、topics（dsh / deepseek-harness / llm / wps / lingxi / tabbit / openai-compatible / plugin）已设置

> 已知环境问题：本机 Tabbit 浏览器的 loopback 网络层故障，页面内 `fetch` 到 `127.0.0.1:18632` 会一直挂起（DSH 自带的其它接口同样受影响），与本插件无关；Node 侧与 Playwright 的 request 上下文访问同一接口均为 200。

## 阶段 7：一键登录（官方页面授权）

- [x] 登录会话模型：`src/login/session.ts`（状态机 `starting → waiting/need_login → done｜error｜timeout｜closed｜canceled`，10 分钟上限，每 2 秒轮询）
- [x] Tabbit 复用路径：`src/login/tabbit.ts` 走官方 `tabbit-cli.exe`（不依赖 `dsh-tabbit` 插件）；已登录则直接复用会话，未登录则在 Tabbit 里打开官方登录页
- [x] 独立窗口路径：`src/login/browser.ts` 拉起 Chrome / Edge（插件专用 profile 目录 + 随机调试端口），通过 CDP `Network.getAllCookies` 读 Cookie
- [x] 凭据白名单：灵犀 `wps_sid` / `wpsua` / `csrf` / `uid`；Tabbit `token` / `next-auth.session-token` / `user_id` / `device_id`
- [x] 校验关卡：抓到 Cookie 后先向上游打一次真实接口（灵犀查余额、Tabbit 查模型），**上游认了才写入凭据库**
- [x] HTTP 接口：`POST /accounts/<线路>/login`（body `mode=auto|tabbit|browser`）、`GET /accounts/<线路>/login[/<会话 id>]`、`DELETE /accounts/<线路>/login`、`GET /login-info`
- [x] 面板：一键登录 / 独立窗口登录 / 打开官网 / 取消 + 2 秒轮询状态，保留手动粘贴作为兜底
- [x] 实测：Tabbit 复用路径端到端通过（捕获 token → 上游校验通过 → 入库）；独立窗口路径可拉起 Edge 并读取 Cookie；伪造的 `wps_sid` 被校验拦下、未入库


## 阶段 8：Tabbit 国际站修复（issue #1，0.1.3）

- [x] 登录与 Cookie 识别同时接受 `tabbit.com` 与 `tabbit.ai`，登录页改 `https://web.tabbit.com/login`；捕获到 `.ai` 域 Cookie 时账号自动带 `baseUrl=https://web.tabbit.ai`
- [x] 模型目录改用 `scene=chat`（原 `generate_image` 只返回图片模型），过滤隐藏项、按会员字段标 `premium`，读取目录里的 `context_window`；结果缓存 5 分钟并合并并发请求
- [x] 会话初始化改用普通 `/session/<id>` HTML 页面，不再依赖固定 `_rsc` build id
- [x] 429 遵守 `Retry-After`，缺省本地暂停 120 秒并记录冷却，不自动重发；冷却期内请求快速失败
- [x] `resolveModel()` 始终返回 `contextWindow`：目录没给时用本地预算 131072，修复切换模型 `MODEL_SWITCH_COMPACTION_FAILED`
- [x] 有账号但上游 401/429 时 `/models/<线路>` 返回 502 真实错误，不再回退 20 个内置模型误导
- [x] `pnpm build` / `pnpm gates` 通过，stub fetch 冒烟验证目录解析、缓存与 429 冷却
