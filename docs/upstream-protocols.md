# 上游协议梳理

本插件不依赖任何第三方网关服务，直接按上游网页/客户端使用的接口形态调用。以下是梳理出来的关键点，便于后续维护时对照。

## WPS 灵犀

### 站点

- 国内版：`https://lingxi.kdocs.cn`
- 海外版：`https://lingxi.wps.cn`

两条线路默认各自尝试上面两个域名（面板里可以用 `baseUrl` 覆盖）。

### 凭据与设备指纹

- Cookie 里必须有 `wps_sid`；插件还会补上 `x-kso-app-name=win-lingxi-desktop`、
  `x-kso-app-version=1.3.36`、`x-kso-device-id=<deviceId>`（有 `uid` 时再加 `uid=`）。
- `deviceId` = `sha256("lingxi2api:" + (uid || sid)).slice(0, 32)`，并随账号持久化。
  会话与设备指纹绑定，换设备就要重新登录。

### 三步调用链

1. **建会话** `POST /api/aioffice/v1/cowork/sessions`

   ```json
   {
     "session_type": "cowork_client",
     "agent_version": 2,
     "env": { "device_id": "…", "device_name": "…", "work_space_dir": "/tmp" }
   }
   ```

   返回 `data.session_id`。

2. **领 run** `POST /api/public/v1/credits/runs`

   ```json
   {
     "client_request_id": "…",
     "session_id": "…",
     "model_provider": "lingxi",
     "model_id": "deepseek-v4.1-flash",
     "agent_input": {
       "text": "…", "files": [], "file_ids": [],
       "expect_model": "…", "refs": [],
       "permission_mode": "default", "current_mode": "agent",
       "browser_plugin_enabled": false
     }
   }
   ```

   返回 `data.run_id`、`data.group_id`。**积分是在这一层扣的**，所以每轮只领一个 run。

3. **对话** `POST /api/public/v1/agent-runtime/chat/completions`

   请求头额外带 `x-cc-session-id`、`x-cc-run-id`，`Accept: text/event-stream`；
   请求体 `{ "model": "…", "messages": [...], "stream": true }`。

### 响应形态

外层信封：`{ result, v7code, hint, msg, data }`；`code` 不是 `Success` 即为错误。

SSE 每帧：

```json
{
  "code": "Success",
  "message": "…",
  "usage": { "prompt_tokens": 1, "completion_tokens": 2, "total_tokens": 3, "cached_tokens": 0 },
  "choices": [{ "text": "增量文本", "reasoning_content": "增量思考", "finish_reason": "stop" }]
}
```

`choices[0].text` 是 **增量**（不是累积全文），所以可以逐帧拼。

### 模型目录

`GET /api/aioffice/v1/sessions/plans` → `data.models[]`，每项含
`key`、`name`、`multiplier`、`max_context_tokens`、`max_new_tokens`、`reasoning_efforts`、
`support_multimodal`、`intro`。`key` 以 `plan_` 或 `auto` 开头的条目要跳过。

## Tabbit

### 站点与凭据

- 站点：`https://web.tabbit.com`
- Cookie：`token`（JWT，用户 id 来自 payload 的 `id` / `sub`）、
  `next-auth.session-token`、`managed=tab_browser`、`NEXT_LOCALE=zh`、`SAPISID=<user id>`。

### 调用链

1. **建房** `POST /panel/session` → `chat_session_id`；
   再 `GET /session/{id}?_rsc=kfw4t`（带 `rsc: 1`、`next-url`、`next-router-state-tree`）做一次 RSC 初始化。
2. **v1 对话** `POST /api/v1/chat/completion`（SSE）

   ```json
   {
     "chat_session_id": "…", "message_id": null, "content": "…",
     "selected_model": "qwen3-7-max", "parallel_group_id": null,
     "task_name": "chat", "agent_mode": false,
     "metadatas": { "html_content": "<p>…</p>" },
     "references": [], "entity": { "key": "<md5('') >", "extras": { "type": "tab", "url": "" } }
   }
   ```

   事件：`message_chunk`（`content` / `reasoning_content`）、`message_finish` / `finish`、`error`。
3. **v3 对话（PRO 模型）** `POST /api/v3/chat/rooms/{id}/runs` + `POST /api/v3/chat/rooms/{id}/join`

   `runs` 请求体带 `client_run_id: tab_<uuid>`、`client_message_id`、
   `input_payload{ task_name, content, parent_message_id, selected_model, references, metadatas, page_info_list, is_mobile, agent_mode }`；
   `join` 请求体 `{ "last_event_id": null }`，随后读 SSE。

   事件：`event_message_chunk` / `assistant_message_delta`（`chunk_type` 为 `content` / `thinking` / `message_chunk`），
   以及 `room_reset_required`（需要重置房间）。

### 限流

上游 429 时读 `Retry-After`，至少等 10 秒再重试（v3 的 run 请求已内置一次退避重试）。

### 模型目录

`GET /proxy/v1/model_config/models?a=0&scene=generate_image` → 每项含 `id` / `model` / `display_name` / `name`。
内置兜底目录共 20 个模型，其中 `kimi-k3`、`deepseek-v4-pro`、`doubao-seed-2-1-pro` 是会员专属。

## 归属头

DSH 的 LLM 运行时要求每次上游请求带归属头。插件自带头：

```
X-Deepseek-Harness-Client: deepseek-harness/<version> (+https://github.com/deepseek-ai/deepseek-harness)
```

同时保留上游兼容的 `User-Agent`（伪装成桌面客户端），否则灵犀 / Tabbit 会拒绝。
