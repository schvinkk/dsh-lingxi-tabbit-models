# 架构

```
┌──────────────────────── DSH 宿主进程 ────────────────────────┐
│  Node half (lib/index.js)                                     │
│    ├─ ctx.llm.registerAdapter(['lingxi-cn'],  adapter)        │
│    ├─ ctx.llm.registerAdapter(['lingxi-global'], adapter)      │
│    ├─ ctx.llm.registerAdapter(['tabbit'], adapter)             │
│    └─ ctx.webServer.register(...)  → 管理接口 + OpenAI 兼容   │
│                                                             │
│  ┌──────────┐   ┌───────────────┐   ┌────────────────────┐   │
│  │ accounts │   │    adapter    │   │      routes        │   │
│  │ 凭据读写 │◄──┤  流式翻译     │   │  状态/模型/账号    │   │
│  └────┬─────┘   └──────┬────────┘   └────────────────────┘   │
│       │                │                                     │
│  ctx.credentials   upstream/lingxi   upstream/tabbit         │
│       │            （session→run→chat） （room→v1/v3 chat）  │
└───────┼─────────────────────────────────────────────────────┘
        │
┌───────▼─────────────────────────────────────────────────────┐
│  Browser half (lib/client.js)                                │
│    sidebar.panellist → 图标                                  │
│    main              → 面板页（粘贴凭据、刷新模型）           │
└──────────────────────────────────────────────────────────────┘
```

## 分层

| 文件 | 职责 |
| --- | --- |
| `src/index.ts` | 入口：声明 `inject`，注册 provider 与路由，全部挂在 `ctx.effect()` 里并返回 disposer |
| `src/adapter.ts` | 适配器：把上游事件翻译成 DSH 的 `StreamChunk`（`block-start` / `text-delta` / `reasoning-delta` / `block-end` / `usage` / `finish`） |
| `src/upstream/lingxi.ts` | 灵犀协议实现：Cookie 拼装、设备指纹、session / run / chat 三步、SSE 解析、模型目录 |
| `src/upstream/tabbit.ts` | Tabbit 协议实现：JWT 取用户 id、建房、v1 与 v3 两种流式通道、429 退避、模型目录 |
| `src/accounts.ts` | 凭据存储：每个 provider 一条 `ctx.credentials` 记录，key 为 `dsh-lingxi-tabbit-models/<线路>` |
| `src/routes.ts` | HTTP 面：状态、模型、账号管理、OpenAI 兼容接口、独立 HTML 面板 |
| `src/prompt.ts` | 把 DSH 的消息结构压平成上游能吃的文本 |
| `src/models.ts` | 内置模型目录（上游不可用时兜底） |
| `src/sse.ts` | 极简 SSE 读取器 |
| `src/errors.ts` | 上游错误与状态分类 |
| `src/attribution.ts` | 归属头（DSH 要求每次上游请求都带） |
| `src/login/session.ts` | 登录会话状态机：复用 → 打开官方页 → 轮询 Cookie → 上游校验 → 写凭据库 |
| `src/login/tabbit.ts` | Tabbit 浏览器通道：调用官方 `tabbit-cli.exe` 打开登录页、读取浏览器上下文 Cookie |
| `src/login/browser.ts` | 独立浏览器通道：拉起 Chrome / Edge（专用 profile + 随机调试端口），CDP `Network.getAllCookies` 读 Cookie |

## 一键登录的时序

```
面板「一键登录」
      │  POST /accounts/<线路>/login
      ▼
LoginManager.start(route)
      │
      ├─ tabbit 通道 ──► 读 Tabbit 浏览器 Cookie
      │        ├─ 已登录 ──► 上游校验 ──► 写 ctx.credentials ──► done
      │        └─ 未登录 ──► 在 Tabbit 里打开官方登录页 ──► 每 2s 轮询 Cookie
      │
      └─ 兜底：独立浏览器通道 ──► 拉起 Chrome/Edge ──► 每 2s 轮询 CDP Cookie
               └─ 上游校验不通过 ──► 丢弃（不写库），提示重新登录
```

两条通道拿到 Cookie 后都走同一个 `verifyAccount()` 关卡：灵犀查余额接口、Tabbit 查模型接口，
上游认可才写入 `ctx.credentials`，因此无效登录态不会污染凭据库。

## 关键设计决定

1. **不 import 任何 `@deepseek-ai/*` 运行时包**。宿主 profile 里并没有 `dsh-llm`，
   所以适配器用结构化类型实现（`AdapterLike`），只用 `import type` 引用类型。
2. **凭据只在 `ctx.credentials`**，key 为 `dsh-lingxi-tabbit-models/<线路>`，
   面板与 HTTP 接口都不回显密钥内容，只回显「是否已配置」。
3. **模型列表双轨**：账号可用时取上游实时目录；取不到就回落到内置目录，保证 UI 不空。
4. **会话复用**：灵犀 session、Tabbit room 缓存在内存里 10 分钟，避免每轮都重建。
5. **归属头**：每个上游请求都带 `X-Deepseek-Harness-Client`，同时保留上游能接受的 `User-Agent`。
6. **打包用 esbuild 0.27.7**：`0.28.x` 解析「类字段 + generator 方法」会失败，
   代码里也因此把 `BlockEmitter` 写成闭包对象而不是带私有字段的类。
