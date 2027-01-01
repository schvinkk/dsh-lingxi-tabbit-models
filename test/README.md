# live 联调脚本（test/）

`test/live-*.mjs`、`test/compaction-repro.mjs`、`test/final-verify.mjs` 是作者本机做真机联调用的脚本：它们会读取**你自己账号**的凭据并真实请求灵犀 / Tabbit 上游，**不是**可离线运行的单元测试。

## 重要：脚本里不写任何本机路径

仓库里不保存个人电脑路径、Windows 用户名或凭据文件位置。所有路径都通过环境变量传入（见 `test/_live.mjs`），缺少变量时脚本会直接提示退出，不会去猜路径。

| 环境变量 | 含义 | 默认值 |
| --- | --- | --- |
| `LINGXI_CREDENTIALS_FILE` | DSH 凭据文件（`.credentials.yaml`，含 `lingxi-cn` / `lingxi-global` / `tabbit` 三段） | 必填 |
| `TABBIT_TOKEN_FILE` | Tabbit 令牌 JSON（`{ "token": "..." }`） | `<系统临时目录>/tabbit_tok.json` |
| `MUSEAI_TOKEN_FILE` | 灵犀国际站令牌 JSON（`{ "access": "...", "uid": "..." }`） | `<系统临时目录>/museai_tok.json` |
| `LINGXI_PLUGIN_ENTRY` | 已部署插件的 `index.js` 路径 | 本仓库 `lib/index.js` |
| `DSH_COMPACTION_SRC` | `@deepseek-ai/dsh-compaction-basic/src` 目录（仅 `final-verify.mjs` 需要） | 必填（该脚本） |

## 各脚本做什么

| 脚本 | 作用 |
| --- | --- |
| `live-selftest.mjs` | 调已部署插件的 `/selftest` 端点，逐路由检查连通性与步骤结果 |
| `live-checkin.mjs` | 走插件的 `/checkin` 端点查询并尝试领取每日签到 |
| `live-checkin-selftest.mjs` | 先签到再跑三条线路的 `/selftest`，一次看完整状态 |
| `live-routes.mjs` | 三条线路各发一条真实请求，核对模型解析与推理档位 |
| `live-tabbit-long.mjs` | 超长对话、compaction 摘要、普通短请求三种场景 |
| `compaction-repro.mjs` | 复现宿主切换模型时的 compaction 阈值问题 |
| `final-verify.mjs` | 用宿主 compaction 源码里的真实阈值，按多种历史长度验证摘要是否被宿主接受 |

## 运行示例（PowerShell）

```powershell
$env:LINGXI_CREDENTIALS_FILE = "$env:USERPROFILE\...\credentials.yaml"
$env:TABBIT_TOKEN_FILE = "$env:TEMP\tabbit_tok.json"
node test/live-selftest.mjs tabbit
```

## 安全提醒

- 这些脚本只在你自己的机器上、只对你自己登录的账号使用。
- 不要在 Issue / PR 里贴出脚本输出中的 Cookie、token、uid 或请求头。
- 仓库门禁（`pnpm run gates`）会拦截源码与测试里出现的个人 Windows 用户目录绝对路径。
