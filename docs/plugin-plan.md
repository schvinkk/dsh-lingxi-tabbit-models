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

