<h1 align="center">dsh-lingxi-tabbit-models</h1>

<p align="center"><strong>用你自己的 WPS 灵犀 / Tabbit 账号，在 DeepSeek Harness 里直接调用这些账号自带的大模型</strong></p>

<p align="center">
  <code>WPS 灵犀（国内版）</code> · <code>WPS 灵犀（海外版）</code> · <code>Tabbit 浏览器</code> · OpenAI 兼容接口
</p>

---

## 这是什么

一个 DeepSeek Harness（DSH）插件，把 **账号型** 大模型服务接进 DSH 的模型选择器：

| Provider 线路 | 上游 | 需要的凭据 |
| --- | --- | --- |
| `lingxi-cn` | WPS 灵犀 国内版（`lingxi.kdocs.cn`） | `wps_sid`（Cookie） |
| `lingxi-global` | WPS 灵犀 海外版（`lingxi.wps.cn`，可在面板覆盖 baseUrl） | `wps_sid`（Cookie） |
| `tabbit` | Tabbit 浏览器内置模型（`web.tabbit.com`） | `token`（JWT Cookie）、`next-auth.session-token` |

装好之后：

- DSH 的模型下拉里会多出三条线路，模型列表在账号可用时取自上游实时接口；
- 面板里粘贴凭据 → 保存 → 立刻能用；
- 额外附带一个 **OpenAI 兼容接口**，可以拿任何 OpenAI SDK / curl 直接调。

> 凭据只存在本机 DSH 的凭据存储里（`ctx.credentials`，`dsh-lingxi-tabbit-models/<线路>` 记录），不写进仓库、不上传第三方。

## 面板长这样

![DSH 里的「灵犀 / Tabbit 模型」面板](docs/screenshot.png)

三条线路各一张卡片：粘贴凭据 → 保存凭据 → 刷新模型看当前可用模型。

## 安装

### git 源（推荐）

```sh
dsh plugin --profile web add "github:schvinkk/dsh-lingxi-tabbit-models#main"
```

装完 **重启 web**（bundle 形态需要重启才能重组插件树）。

### 本地目录

```sh
cd /path/to/dsh-lingxi-tabbit-models
pnpm install
pnpm run bundle
dsh plugin --profile web add .
```

## 面板在哪

左侧边栏出现「**灵犀 / Tabbit 模型**」图标，点开就是面板：

- 三个账号卡片，各自粘贴凭据 → 「保存凭据」；
- 「刷新模型」看这条线路当前能用的模型；
- 「删除凭据」清掉本机保存的账号。

面板打不开时，也可以直接访问 <http://127.0.0.1:18632/api/dsh-lingxi-tabbit-models/dashboard>（纯 HTML 版，功能一样）。

## 怎么拿凭据

### WPS 灵犀

1. 浏览器登录 <https://lingxi.kdocs.cn>（国内版）或对应海外站点；
2. F12 → Network → 任取一个请求 → Request Headers → `Cookie`；
3. 复制 `wps_sid=xxxx` 里的 **值**（只要 `xxxx`，不要 `wps_sid=` 前缀）；
4. 粘贴到面板的 `wps_sid` 输入框；`uid` 可以不填，插件会自己派生设备指纹。

也可以把整条 Cookie 直接粘到 `完整 Cookie` 字段，插件会和 `wps_sid` 合并。

> 灵犀会话与设备指纹绑定。换了设备指纹要重新粘贴凭据；凭据过期（通常是 `wps_sid` 失效）同样重新粘贴即可。

### Tabbit

1. 浏览器登录 <https://web.tabbit.com>；
2. F12 → Application → Cookies → `https://web.tabbit.com`；
3. 复制 `token` 的值（形如 `xxx.yyy.zzz` 的 JWT）；
4. 顺手复制 `next-auth.session-token`（可选，但建议一起给）；
5. 粘贴进面板。JWT 里带的用户 id、device id 插件会自动解析。

## 在 DSH 里怎么用

1. 新建会话，在模型选择器里选 `WPS 灵犀（国内版）` / `WPS 灵犀（海外版）` / `Tabbit 浏览器`；
2. 选一个模型，直接聊天；
3. 面板里点「刷新模型」可以看到这条线路的完整模型表。

部分模型是会员专属（例如 Tabbit 的 `kimi-k3`、`deepseek-v4-pro`、`doubao-seed-2-1-pro`），能不能用取决于你自己的账号权益，插件不做任何绕过。

## OpenAI 兼容接口

插件在 web 服务上暴露了一组接口（默认 `http://127.0.0.1:18632`）：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/dsh-lingxi-tabbit-models/status` | 三条线路的账号状态（不含任何密钥） |
| `GET` | `/api/dsh-lingxi-tabbit-models/models/<线路>` | 该线路的模型列表 |
| `POST` | `/api/dsh-lingxi-tabbit-models/accounts/<线路>` | 保存凭据（JSON 字段见面板） |
| `DELETE` | `/api/dsh-lingxi-tabbit-models/accounts/<线路>` | 删除凭据 |
| `GET` | `/api/dsh-lingxi-tabbit-models/v1/models` | OpenAI 风格模型表 |
| `POST` | `/api/dsh-lingxi-tabbit-models/v1/chat/completions` | OpenAI 风格对话（支持 `stream`） |
| `GET` | `/api/dsh-lingxi-tabbit-models/dashboard` | 独立 HTML 面板 |

模型 id 形如 `lingxi-cn/deepseek-v4.1-flash`、`tabbit/kimi-k3`。

```sh
curl http://127.0.0.1:18632/api/dsh-lingxi-tabbit-models/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"tabbit/qwen3-7-max","messages":[{"role":"user","content":"用一句话介绍你自己"}]}'
```

```python
from openai import OpenAI

client = OpenAI(
    base_url="http://127.0.0.1:18632/api/dsh-lingxi-tabbit-models/v1",
    api_key="not-needed",
)
resp = client.chat.completions.create(
    model="lingxi-cn/deepseek-v4.1-flash",
    messages=[{"role": "user", "content": "你好"}],
)
print(resp.choices[0].message.content)
```

## 架构

```
src/index.ts        Node 入口：注册 3 条 provider 线路 + HTTP 路由
src/adapter.ts      LLM 适配器：把上游流翻译成 DSH 的 StreamChunk
src/upstream/lingxi.ts  灵犀协议：session → run → chat completions（SSE）
src/upstream/tabbit.ts  Tabbit 协议：room → v1/v3 completion（SSE）
src/accounts.ts     凭据存储（ctx.credentials）
src/routes.ts       管理接口 + OpenAI 兼容接口 + 独立面板
src/client/         浏览器面板（侧边栏图标 + 完整页面）
```

细节见 [docs/architecture.md](docs/architecture.md)，上游协议梳理见 [docs/upstream-protocols.md](docs/upstream-protocols.md)。

## 合规与边界（请认真读）

- 这个插件 **只使用你自己的账号**，不提供、不内置、不共享任何账号或凭据；凭据永远留在本机。
- 灵犀与 Tabbit 都是按账号积分 / 会员权益计费的，插件只是替你调用你自己的账号，**产生的消耗算在你头上**。
- 灵犀的 `wps_sid`、Tabbit 的 `token` 属于账号登录态，**不要**提交到任何仓库、issue 或聊天里。
- 自动化调用上游可能违反其服务条款，请自行评估风险；条款变化时这个插件也可能随时失效。
- 插件不会绕过限流、不会并发轰炸，上游返回 429 时按 `Retry-After` 退避。

## 开发

```sh
pnpm install
pnpm run bundle   # 产出 lib/index.js 与 lib/client.js
pnpm run gates    # 仓库门禁
pnpm run watch    # 改 src/ 时自动重建
```

- 不要手改 `lib/`，它由 `scripts/build.mjs` 生成，并且会随仓库提交。
- `esbuild` 固定在 `0.27.7`：`0.28.x` 解析「类字段 + generator 方法」会报错。
- 不声明任何 `@deepseek-ai/*` 运行时依赖，只用 `import type` + 结构化类型适配。

## 参考

- [ketion/lingxi2api-panel](https://github.com/ketion/lingxi2api-panel)（Go，WPS 灵犀账号池 → OpenAI 兼容网关）
- [hoinata/tabbit2api](https://github.com/hoinata/tabbit2api)（Python，Tabbit → OpenAI 兼容网关）

协议细节与上游实现对照阅读更省事；本插件是独立实现，只借用了公开可观察的请求形态。

## 常见问题

**装完没反应 / 模型列表里没有这几条线路？**
bundle 形态需要**重启 web**（插件树在启动时组装）。另外 DSH 会校验插件内容：如果你手动改过安装目录里的文件，或插件升级后内容变了，DSH 会把它标记为“未批准”，需要在 **Settings → Plugins** 里重新批准一次。

**海外版线路连不上？**
海外版默认打 `https://lingxi.wps.cn`。如果你的账号站点不是这个（比如 WorkBuddy / CodeBuddy 域名），在面板的 `baseUrl` 字段里覆盖成实际域名即可。

**凭据过期了？**
灵犀的 `wps_sid`、Tabbit 的 `token` 都会过期。重新登录上游站点 → 复制新的 Cookie → 面板里「保存凭据」覆盖即可，不需要重装插件。

**面板一直显示「读取中…」？**
先在浏览器直接打开 <http://127.0.0.1:18632/api/dsh-lingxi-tabbit-models/status>：能返回 JSON 就说明插件正常，是浏览器到本机端口的网络问题；返回 401/404 才需要回头查插件是否装好。

## 已验证环境

- DSH `0.2.2-rc.5`，profile `web`
- Node 侧接口冒烟：`/status`、`/providers`、`/models/<线路>`、`/accounts/<线路>`（增删）、`/v1/models`、`/v1/chat/completions`（流式 / 非流式）均返回预期
- 面板：侧边栏入口渲染、三个线路卡片渲染、状态读取与凭据保存 / 删除按钮可用
- 安装方式：`pnpm` 直接从 `github:schvinkk/dsh-lingxi-tabbit-models#main` 解析安装

## License

MIT，见 [LICENSE](LICENSE)。
