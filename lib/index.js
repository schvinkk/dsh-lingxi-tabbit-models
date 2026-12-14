// src/accounts.ts
var OWNER = "dsh-lingxi-tabbit-models";
function recordKey(id) {
  return `${OWNER}/${id}`;
}
var AccountStore = class {
  #credentials;
  /**
   * @param credentials - the credential service from the plugin context.
   */
  constructor(credentials) {
    this.#credentials = credentials;
  }
  /**
   * Read the stored account of one route.
   * @param id - the provider route.
   * @returns the stored account, when one exists.
   */
  async read(id) {
    const record = await this.#credentials.readRecord(recordKey(id));
    const payload = record?.payload;
    if (!payload || typeof payload !== "object") return void 0;
    return payload;
  }
  /**
   * Store the account of one route, replacing any previous value.
   * @param id - the provider route.
   * @param account - the account payload to persist.
   */
  async write(id, account) {
    await this.#credentials.modifyRecord(recordKey(id), async () => ({
      kind: "grant",
      payload: account
    }));
  }
  /**
   * Remove the stored account of one route.
   * @param id - the provider route.
   */
  async remove(id) {
    await this.#credentials.deleteRecord(recordKey(id));
  }
};

// src/errors.ts
var UpstreamError = class extends Error {
  /** HTTP status observed at the upstream boundary, when there was one. */
  status;
  /** Stable failure code. */
  code;
  /**
   * @param message - human-readable failure text.
   * @param options - status, code and cause of the failure.
   */
  constructor(message, options = {}) {
    super(message, options.cause === void 0 ? void 0 : { cause: options.cause });
    this.name = "UpstreamError";
    this.status = options.status ?? 0;
    this.code = options.code ?? "UNKNOWN";
  }
};
function classifyStatus(status) {
  if (status === 401 || status === 403) return "UNAUTHORIZED";
  if (status === 404) return "NOT_FOUND";
  if (status === 429) return "RATE_LIMIT";
  if (status >= 500) return "UPSTREAM_UNAVAILABLE";
  return "UPSTREAM_ERROR";
}

// src/models.ts
var LINGXI_FALLBACK_MODELS = [
  { id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" }
];
var TABBIT_FALLBACK_MODELS = [
  { id: "best", name: "Best (\u81EA\u52A8\u9009\u62E9)" },
  { id: "kimi-k3", name: "Kimi K3", premium: true },
  { id: "longcat-2-0", name: "LongCat 2.0" },
  { id: "glm-5-2", name: "GLM 5.2" },
  { id: "qwen3-7-max", name: "Qwen3 7 Max" },
  { id: "kimi-k2-7-code", name: "Kimi K2.7 Code" },
  { id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", premium: true },
  { id: "deepseek-v4-flash", name: "DeepSeek V4 Flash" },
  { id: "doubao-seed-2-1-pro", name: "Doubao Seed 2.1 Pro", premium: true },
  { id: "doubao-seed-2-1-turbo", name: "Doubao Seed 2.1 Turbo" },
  { id: "minimax-m3", name: "MiniMax M3" },
  { id: "glm-5-1", name: "GLM 5.1" },
  { id: "glm-5v-turbo", name: "GLM 5V Turbo", supportsImages: true },
  { id: "kimi-k2-6", name: "Kimi K2.6" },
  { id: "kimi-k2-5", name: "Kimi K2.5" },
  { id: "minimax-m2-7", name: "MiniMax M2.7" },
  { id: "doubao-seed-2-0-lite", name: "Doubao Seed 2.0 Lite" },
  { id: "qwen3-5-plus", name: "Qwen3.5 Plus" },
  { id: "longcat-flash-chat", name: "LongCat Flash Chat" },
  { id: "longcat-flash-thinking", name: "LongCat Flash Thinking" }
];
var TABBIT_DISPLAY_NAME_IDS = {
  "\u9ED8\u8BA4": "best",
  "Kimi-K3": "kimi-k3",
  "LongCat-2.0": "longcat-2-0",
  "GLM-5.2": "glm-5-2",
  "Qwen3.7-Max": "qwen3-7-max",
  "Kimi-K2.7-Code": "kimi-k2-7-code",
  "DeepSeek-V4-Pro": "deepseek-v4-pro",
  "DeepSeek-V4-Flash": "deepseek-v4-flash",
  "Doubao-Seed-2.1-Pro": "doubao-seed-2-1-pro",
  "Doubao-Seed-2.1-Turbo": "doubao-seed-2-1-turbo",
  "MiniMax-M3": "minimax-m3",
  "GLM-5.1": "glm-5-1",
  "GLM-5V-Turbo": "glm-5v-turbo",
  "Kimi-K2.6": "kimi-k2-6",
  "Kimi-K2.5": "kimi-k2-5",
  "MiniMax-M2.7": "minimax-m2-7",
  "Doubao-Seed-2.0-lite": "doubao-seed-2-0-lite",
  "Qwen3.5-Plus": "qwen3-5-plus",
  "LongCat-Flash-Chat": "longcat-flash-chat",
  "LongCat-Flash-Thinking": "longcat-flash-thinking"
};
function tabbitModelId(displayName) {
  const known = TABBIT_DISPLAY_NAME_IDS[displayName];
  if (known) return known;
  return displayName.trim().toLowerCase().replace(/[\s.]+/g, "-");
}
function findModel(models, id) {
  return models.find((model) => model.id === id);
}
function isPremiumTabbitModel(id) {
  return TABBIT_FALLBACK_MODELS.some((model) => model.id === id && model.premium === true);
}

// src/prompt.ts
function flattenContent(content) {
  if (content === void 0 || content === null) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => flattenContent(part)).filter((part) => part.length > 0).join("\n");
  }
  if (typeof content !== "object") return String(content);
  const block = content;
  const type = typeof block.type === "string" ? block.type : "";
  if (type === "text" || type === "reasoning") {
    return typeof block.text === "string" ? block.text : "";
  }
  if (type === "tool-call") {
    const fn = block.function ?? {};
    const name2 = typeof fn.name === "string" ? fn.name : "tool";
    const args = typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments ?? {});
    return `[tool-call ${name2}] ${args}`;
  }
  if (type === "tool-result" || type === "tool-result-block") {
    return `[tool-result] ${typeof block.text === "string" ? block.text : ""}`;
  }
  if (type === "file") {
    const name2 = typeof block.name === "string" ? block.name : "file";
    return `[file ${name2}]`;
  }
  if (typeof block.text === "string") return block.text;
  return "";
}
function toPromptMessages(options) {
  const out = [];
  if (options.system && options.system.trim().length > 0) {
    out.push({ role: "system", content: options.system });
  }
  for (const raw of options.messages ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const message = raw;
    const role = typeof message.role === "string" ? message.role : "user";
    const content = flattenContent(message.content);
    if (content.trim().length === 0) continue;
    out.push({ role, content });
  }
  return out;
}
function toSinglePrompt(options) {
  const messages = toPromptMessages(options);
  return messages.map((message) => `[${message.role}]
${message.content}`).join("\n\n");
}

// src/upstream/lingxi.ts
import { createHash, randomUUID } from "node:crypto";

// src/attribution.ts
import { createRequire } from "node:module";
var HARNESS_PRODUCT = "deepseek-harness";
var HARNESS_URL = "https://github.com/deepseek-ai/deepseek-harness";
var PLUGIN_VERSION = "0.1.0";
function attribution() {
  let version = PLUGIN_VERSION;
  try {
    const require2 = createRequire(import.meta.url);
    const pkg = require2("../package.json");
    if (typeof pkg.version === "string" && pkg.version.length > 0) version = pkg.version;
  } catch {
  }
  return `${HARNESS_PRODUCT}/${version} (+${HARNESS_URL})`;
}

// src/sse.ts
async function* readSse(body, signal) {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let eventName;
  let dataLines = [];
  const dispatch = () => {
    if (dataLines.length === 0) {
      eventName = void 0;
      return void 0;
    }
    const frame = { data: dataLines.join("\n") };
    if (eventName !== void 0) frame.event = eventName;
    eventName = void 0;
    dataLines = [];
    return frame;
  };
  try {
    for (; ; ) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index = buffer.indexOf("\n");
      while (index >= 0) {
        const line = buffer.slice(0, index).replace(/\r$/, "");
        buffer = buffer.slice(index + 1);
        if (line === "") {
          const frame2 = dispatch();
          if (frame2) yield frame2;
        } else if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).replace(/^ /, ""));
        }
        index = buffer.indexOf("\n");
      }
    }
    const tail = buffer.trim();
    if (tail.startsWith("data:")) dataLines.push(tail.slice(5).replace(/^ /, ""));
    const frame = dispatch();
    if (frame) yield frame;
  } finally {
    reader.releaseLock?.();
  }
}

// src/upstream/lingxi.ts
var LX_SESSIONS = "/api/aioffice/v1/cowork/sessions";
var LX_RUNS = "/api/public/v1/credits/runs";
var LX_CHAT = "/api/public/v1/agent-runtime/chat/completions";
var LX_PLANS = "/api/aioffice/v1/sessions/plans";
var LINGXI_APP_VERSION = "1.3.36";
var LINGXI_CLIENT_TYPE = "lingxi_claw";
var LINGXI_CLIENT_LANG = "zh-CN";
var LINGXI_AGENT_VERSION = 2;
var LINGXI_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.7559.236 Electron/40.8.2 Safari/537.36 Lingxi Claw/1.3.36";
var LINGXI_CN_BASES = ["https://lingxi.kdocs.cn", "https://lingxi.wps.cn"];
var LINGXI_GLOBAL_BASES = ["https://lingxi.wps.cn", "https://lingxi.kdocs.cn"];
function deviceIdFor(account) {
  if (account.deviceId && account.deviceId.length > 0) return account.deviceId;
  const seed = account.uid && account.uid.length > 0 ? account.uid : account.sid;
  return createHash("sha256").update(`lingxi2api:${seed}`).digest("hex").slice(0, 32);
}
function basesFor(account, defaults) {
  const override = account.baseUrl?.trim();
  if (override) return [override.replace(/\/+$/, "")];
  return [...defaults];
}
function cookieFor(account) {
  const raw = (account.cookie ?? "").trim();
  const parts = [];
  if (raw) parts.push(raw.includes("wps_sid=") ? raw : `wps_sid=${account.sid}; ${raw}`);
  else parts.push(`wps_sid=${account.sid}`);
  parts.push("x-kso-app-name=win-lingxi-desktop");
  parts.push(`x-kso-app-version=${LINGXI_APP_VERSION}`);
  parts.push(`x-kso-device-id=${deviceIdFor(account)}`);
  if (account.uid && !raw.includes("uid=")) parts.push(`uid=${account.uid}`);
  return parts.join("; ");
}
function headersFor(base, account, extra = {}, accept = "application/json") {
  return {
    "Cookie": cookieFor(account),
    "Content-Type": "application/json",
    "Accept": accept,
    "X-Client-Type": LINGXI_CLIENT_TYPE,
    "X-Client-Lang": LINGXI_CLIENT_LANG,
    "X-Cc-Agent-Type": LINGXI_CLIENT_TYPE,
    "X-Request-Id": randomUUID(),
    "Referer": `${base}/`,
    "User-Agent": LINGXI_USER_AGENT,
    "X-Deepseek-Harness-Client": attribution(),
    ...extra
  };
}
async function lingxiJson(account, bases, path, options, signal) {
  let lastError;
  for (const base of bases) {
    let response;
    try {
      response = await fetch(`${base}${path}`, {
        method: options.method,
        headers: headersFor(base, account, options.extraHeaders),
        body: options.body === void 0 ? void 0 : JSON.stringify(options.body),
        signal
      });
    } catch (error) {
      lastError = error;
      continue;
    }
    const text = await response.text();
    let envelope = {};
    if (text.length > 0) {
      try {
        envelope = JSON.parse(text);
      } catch {
        envelope = {};
      }
    }
    if (!response.ok) {
      const detail = envelope.hint || envelope.msg || text.slice(0, 200);
      throw new UpstreamError(`\u7075\u7280\u63A5\u53E3 ${path} \u8FD4\u56DE ${response.status}\uFF1A${detail}`, {
        status: response.status,
        code: classifyStatus(response.status)
      });
    }
    const result = typeof envelope.result === "string" ? envelope.result.trim().toLowerCase() : "";
    const failedByResult = result !== "" && !["success", "ok", "0", "true"].includes(result);
    const failedByHint = Boolean(envelope.hint || envelope.msg) && envelope.data === void 0;
    if (failedByResult || failedByHint) {
      throw new UpstreamError(`\u7075\u7280\u63A5\u53E3 ${path} \u5931\u8D25\uFF1A${envelope.hint || envelope.msg || result}`, {
        status: response.status,
        code: "UPSTREAM_ERROR"
      });
    }
    return envelope.data;
  }
  throw new UpstreamError(`\u65E0\u6CD5\u8FDE\u63A5\u7075\u7280\u4E0A\u6E38\uFF08${bases.join("\u3001")}\uFF09\uFF1A${String(lastError)}`, {
    code: "NETWORK",
    cause: lastError
  });
}
async function resolveBase(account, bases, signal) {
  let lastError;
  for (const base of bases) {
    try {
      const response = await fetch(`${base}${LX_PLANS}`, {
        method: "GET",
        headers: headersFor(base, account),
        signal
      });
      await response.body?.cancel();
      return base;
    } catch (error) {
      lastError = error;
    }
  }
  throw new UpstreamError(`\u65E0\u6CD5\u8FDE\u63A5\u7075\u7280\u4E0A\u6E38\uFF08${bases.join("\u3001")}\uFF09\uFF1A${String(lastError)}`, {
    code: "NETWORK",
    cause: lastError
  });
}
async function createSession(account, base, signal) {
  const data = await lingxiJson(account, [base], LX_SESSIONS, {
    method: "POST",
    body: {
      session_type: "cowork_client",
      agent_version: LINGXI_AGENT_VERSION,
      env: {
        device_id: deviceIdFor(account),
        device_name: "dsh-lingxi-tabbit-models",
        work_space_dir: "/tmp"
      }
    }
  }, signal);
  const sessionId = data?.session_id;
  if (!sessionId) throw new UpstreamError("\u7075\u7280\u5EFA\u4F1A\u8BDD\u5931\u8D25\uFF1A\u4E0A\u6E38\u672A\u8FD4\u56DE session_id", { code: "UPSTREAM_ERROR" });
  return sessionId;
}
async function createRun(account, base, sessionId, model, text, signal) {
  const data = await lingxiJson(account, [base], LX_RUNS, {
    method: "POST",
    body: {
      client_request_id: String(Date.now()),
      session_id: sessionId,
      model_provider: "lingxi",
      model_id: model,
      agent_input: {
        text: text.length > 0 ? text : "hi",
        files: [],
        file_ids: [],
        expect_model: model,
        refs: [],
        permission_mode: "default",
        current_mode: "agent",
        browser_plugin_enabled: false
      }
    }
  }, signal);
  const runId = data?.run_id;
  if (!runId) throw new UpstreamError("\u7075\u7280\u9886\u53D6 run \u5931\u8D25\uFF1A\u4E0A\u6E38\u672A\u8FD4\u56DE run_id", { code: "UPSTREAM_ERROR" });
  return { runId, groupId: data?.group_id ?? "" };
}
async function* streamChat(options, signal) {
  const { account, base, sessionId, runId, model, messages } = options;
  const response = await fetch(`${base}${LX_CHAT}`, {
    method: "POST",
    headers: headersFor(base, account, {
      "x-cc-session-id": sessionId,
      "x-cc-run-id": runId
    }, "text/event-stream"),
    body: JSON.stringify({ model, messages, stream: true }),
    signal
  });
  if (!response.ok) {
    const text = await response.text();
    throw new UpstreamError(`\u7075\u7280\u5BF9\u8BDD\u8FD4\u56DE ${response.status}\uFF1A${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  for await (const frame of readSse(response.body, signal)) {
    if (frame.data === "[DONE]") break;
    let parsed;
    try {
      parsed = JSON.parse(frame.data);
    } catch {
      continue;
    }
    if (parsed.code && parsed.code.toLowerCase() !== "success") {
      yield { type: "error", message: parsed.message || "\u7075\u7280\u4E0A\u6E38\u8FD4\u56DE\u9519\u8BEF" };
      return;
    }
    if (parsed.usage) {
      const inputTokens = parsed.usage.prompt_tokens ?? 0;
      const outputTokens = parsed.usage.completion_tokens ?? 0;
      if (inputTokens + outputTokens > 0) {
        yield {
          type: "usage",
          usage: {
            inputTokens,
            outputTokens,
            cachedTokens: parsed.usage.cached_tokens
          }
        };
      }
    }
    const choice = parsed.choices?.[0];
    if (!choice) continue;
    if (choice.reasoning_content) yield { type: "reasoning", text: choice.reasoning_content };
    if (choice.text) yield { type: "text", text: choice.text };
    if (choice.finish_reason) yield { type: "finish", reason: choice.finish_reason };
  }
}
async function listModels(account, bases, signal) {
  const data = await lingxiJson(account, bases, LX_PLANS, {
    method: "GET"
  }, signal);
  return parsePlansModels(data?.models ?? []);
}
function parsePlansModels(models) {
  const out = [];
  for (const model of models) {
    let id = typeof model.key === "string" ? model.key : "";
    if (!id) {
      for (const key of ["model_id", "id", "model"]) {
        const value = model[key];
        if (typeof value === "string" && value.length > 0) {
          id = value;
          break;
        }
      }
    }
    if (!id || id.startsWith("plan_") || id === "auto") continue;
    const entry = { id, name: id };
    if (typeof model.name === "string" && model.name.length > 0) entry.name = model.name;
    for (const key of ["max_context_tokens", "max_input_tokens", "context_window"]) {
      const value = model[key];
      if (typeof value === "number" && value > 0) {
        entry.contextWindow = value;
        break;
      }
    }
    if (typeof model.max_new_tokens === "number" && model.max_new_tokens > 0) {
      entry.maxTokens = model.max_new_tokens;
    }
    if (typeof model.intro === "string" && model.intro.length > 0) entry.description = model.intro;
    if (model.support_multimodal === true) entry.supportsImages = true;
    out.push(entry);
  }
  return out;
}

// src/upstream/tabbit.ts
import { createHash as createHash2, randomUUID as randomUUID2 } from "node:crypto";
var PATH_MODELS = "/proxy/v1/model_config/models";
var PATH_PANEL_SESSION = "/panel/session";
var PATH_V1_COMPLETION = "/api/v1/chat/completion";
var PATH_V3_ROOMS = "/api/v3/chat/rooms";
var TABBIT_BASE = "https://web.tabbit.com";
var TABBIT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
var TABBIT_CLIENT_ID = "tabbit-browser";
function userIdFor(account) {
  const token = account.token ?? "";
  const parts = token.split(".");
  if (parts.length >= 2) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      const id = payload.id ?? payload.sub;
      if (typeof id === "string" && id.length > 0) return id;
    } catch {
    }
  }
  return createHash2("sha256").update(`tabbit:${token}`).digest("hex").slice(0, 16);
}
function deviceIdFor2(account) {
  if (account.deviceId && account.deviceId.length > 0) return account.deviceId;
  return createHash2("sha256").update(`tabbit:${userIdFor(account)}`).digest("hex").slice(0, 32);
}
function baseFor(account) {
  const override = account.baseUrl?.trim();
  if (override) return override.replace(/\/+$/, "");
  return TABBIT_BASE;
}
function cookieFor2(account) {
  const userId = userIdFor(account);
  const parts = [
    `token=${account.token}`,
    `user_id=${userId}`,
    "managed=tab_browser",
    "NEXT_LOCALE=zh",
    `SAPISID=${userId}`
  ];
  if (account.sessionToken) parts.push(`next-auth.session-token=${account.sessionToken}`);
  return parts.join("; ");
}
function headersFor2(base, account, extra = {}) {
  const clientId = account.clientId?.trim() || TABBIT_CLIENT_ID;
  return {
    "Cookie": cookieFor2(account),
    "User-Agent": TABBIT_USER_AGENT,
    "sec-ch-ua": '"Tabbit Browser";v="149", "Chromium";v="149", "Not)A;Brand";v="24"',
    "sec-ch-ua-platform": '"Windows"',
    "sec-ch-ua-mobile": "?0",
    "x-chrome-id-consistency-request": `version=1,client_id=${clientId},device_id=${deviceIdFor2(account)},sync_account_id=${userIdFor(account)},signin_mode=all_accounts,signout_mode=show_confirmation`,
    "Referer": `${base}/newtab`,
    "Origin": base,
    "X-Deepseek-Harness-Client": attribution(),
    ...extra
  };
}
async function listModels2(account, signal) {
  const base = baseFor(account);
  const response = await fetch(`${base}${PATH_MODELS}?a=0&scene=generate_image`, {
    method: "GET",
    headers: headersFor2(base, account, { Accept: "application/json" }),
    signal
  });
  if (!response.ok) {
    const text = await response.text();
    throw new UpstreamError(`Tabbit \u6A21\u578B\u76EE\u5F55\u8FD4\u56DE ${response.status}\uFF1A${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  const data = await response.json();
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of data?.models ?? []) {
    const displayName = typeof item === "string" ? item : readString(item, ["display_name", "id", "model", "name"]);
    if (!displayName) continue;
    const id = tabbitModelId(displayName);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const known = findModel(TABBIT_FALLBACK_MODELS, id);
    entries.push({
      id,
      name: displayName,
      premium: known?.premium,
      supportsImages: known?.supportsImages
    });
  }
  return entries;
}
function readString(value, keys) {
  if (!value || typeof value !== "object") return void 0;
  const record = value;
  for (const key of keys) {
    const field = record[key];
    if (typeof field === "string" && field.length > 0) return field;
  }
  return void 0;
}
async function createRoom(account, signal) {
  const base = baseFor(account);
  const response = await fetch(`${base}${PATH_PANEL_SESSION}`, {
    method: "POST",
    headers: headersFor2(base, account, {
      Accept: "application/json",
      Pragma: "no-cache",
      "Cache-Control": "no-cache"
    }),
    body: "",
    signal
  });
  if (!response.ok) {
    const text = await response.text();
    throw new UpstreamError(`Tabbit \u5EFA\u4F1A\u8BDD\u8FD4\u56DE ${response.status}\uFF1A${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  const data = await response.json();
  const roomId = data?.chat_session_id;
  if (!roomId) throw new UpstreamError("Tabbit \u5EFA\u4F1A\u8BDD\u5931\u8D25\uFF1A\u4E0A\u6E38\u672A\u8FD4\u56DE chat_session_id", { code: "UPSTREAM_ERROR" });
  const routerState = ["", { children: ["newtab", { children: ["__PAGE__", {}, null, null] }, null, null] }, null, null, true];
  const initResponse = await fetch(`${base}/session/${roomId}?_rsc=kfw4t`, {
    method: "GET",
    headers: headersFor2(base, account, {
      rsc: "1",
      "next-url": "/newtab",
      "next-router-state-tree": encodeURIComponent(JSON.stringify(routerState)),
      Accept: "*/*",
      Referer: `${base}/newtab`
    }),
    signal
  });
  await initResponse.body?.cancel();
  if (!initResponse.ok) {
    throw new UpstreamError(`Tabbit \u4F1A\u8BDD\u521D\u59CB\u5316\u8FD4\u56DE ${initResponse.status}`, {
      status: initResponse.status,
      code: classifyStatus(initResponse.status)
    });
  }
  return roomId;
}
function chatHeaders(base, account, roomId) {
  const traceId = randomUUID2().replace(/-/g, "");
  return headersFor2(base, account, {
    "Accept": "text/event-stream",
    "Content-Type": "application/json",
    "Cache-Control": "no-cache",
    "X-Nonce": createHash2("sha256").update(randomUUID2()).digest("hex").slice(0, 64),
    "Trace-Id": randomUUID2(),
    "X-Timestamp": String(Date.now()),
    "Unique-Uuid": randomUUID2(),
    "X-Signature": randomUUID2(),
    "X-Req-Ctx": "MS42LjIwKDEwMTA2MDIwKQ==",
    "Baggage": "sentry-environment=production,sentry-release=497b9dd,sentry-sampled=false,sentry-sample_rate=0",
    "Sentry-Trace": `${traceId}-${randomUUID2().replace(/-/g, "").slice(0, 16)}-0`,
    Referer: `${base}/session/${roomId}`
  });
}
async function* streamChatV1(options, signal) {
  const { account, roomId, prompt, model } = options;
  const base = baseFor(account);
  const payload = {
    chat_session_id: roomId,
    message_id: null,
    content: prompt,
    selected_model: model,
    parallel_group_id: null,
    task_name: "chat",
    agent_mode: false,
    metadatas: { html_content: `<p>${escapeHtml(prompt)}</p>` },
    references: [],
    entity: {
      key: createHash2("md5").update("").digest("hex"),
      extras: { type: "tab", url: "" }
    }
  };
  const response = await fetch(`${base}${PATH_V1_COMPLETION}`, {
    method: "POST",
    headers: chatHeaders(base, account, roomId),
    body: JSON.stringify(payload),
    signal
  });
  if (!response.ok) {
    const text = await response.text();
    throw new UpstreamError(`Tabbit \u5BF9\u8BDD\u8FD4\u56DE ${response.status}\uFF1A${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  for await (const frame of readSse(response.body, signal)) {
    if (!frame.event) continue;
    let data = {};
    try {
      data = frame.data ? JSON.parse(frame.data) : {};
    } catch {
      continue;
    }
    if (frame.event === "message_chunk") {
      const content = typeof data.content === "string" ? data.content : "";
      const reasoning = typeof data.reasoning_content === "string" ? data.reasoning_content : "";
      if (reasoning) yield { type: "reasoning", text: reasoning };
      if (content) yield { type: "text", text: content };
    } else if (frame.event === "message_finish" || frame.event === "finish") {
      yield { type: "finish", reason: "stop" };
    } else if (frame.event === "error") {
      const message = typeof data.message === "string" ? data.message : "Tabbit \u4E0A\u6E38\u8FD4\u56DE\u9519\u8BEF";
      yield { type: "error", message };
      return;
    }
  }
}
async function* streamChatV3(options, signal) {
  const { account, roomId, prompt, model } = options;
  const base = baseFor(account);
  const clientRunId = `tab_${randomUUID2()}`;
  const runPayload = {
    client_run_id: clientRunId,
    client_message_id: clientRunId,
    input_payload: {
      task_name: "chat",
      content: prompt,
      parent_message_id: null,
      selected_model: model,
      references: [],
      metadatas: { html_content: `<p>${escapeHtml(prompt)}</p>` },
      page_info_list: [],
      is_mobile: false,
      agent_mode: false
    }
  };
  let runResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/runs`, {
    method: "POST",
    headers: headersFor2(base, account, {
      "Content-Type": "application/json",
      "X-Req-Ctx": "MS42LjIwKDEwMTA2MDIwKQ==",
      Referer: `${base}/session/${roomId}`
    }),
    body: JSON.stringify(runPayload),
    signal
  });
  if (runResponse.status === 429) {
    const retryAfter = Math.max(10, Number(runResponse.headers.get("Retry-After") ?? "15") || 15);
    await runResponse.body?.cancel();
    await delay(retryAfter * 1e3, signal);
    runResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/runs`, {
      method: "POST",
      headers: headersFor2(base, account, {
        "Content-Type": "application/json",
        "X-Req-Ctx": "MS42LjIwKDEwMTA2MDIwKQ==",
        Referer: `${base}/session/${roomId}`
      }),
      body: JSON.stringify(runPayload),
      signal
    });
  }
  if (!runResponse.ok && runResponse.status !== 409) {
    const text = await runResponse.text();
    throw new UpstreamError(`Tabbit PRO \u8FD0\u884C\u521B\u5EFA\u5931\u8D25 ${runResponse.status}\uFF1A${text.slice(0, 200)}`, {
      status: runResponse.status,
      code: classifyStatus(runResponse.status)
    });
  }
  await runResponse.body?.cancel();
  const joinResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/join`, {
    method: "POST",
    headers: chatHeaders(base, account, roomId),
    body: JSON.stringify({ last_event_id: null }),
    signal
  });
  if (!joinResponse.ok) {
    const text = await joinResponse.text();
    throw new UpstreamError(`Tabbit PRO \u4E8B\u4EF6\u6D41\u8FD4\u56DE ${joinResponse.status}\uFF1A${text.slice(0, 200)}`, {
      status: joinResponse.status,
      code: classifyStatus(joinResponse.status)
    });
  }
  for await (const frame of readSse(joinResponse.body, signal)) {
    if (!frame.event) continue;
    let data = {};
    try {
      data = frame.data ? JSON.parse(frame.data) : {};
    } catch {
      continue;
    }
    if (frame.event === "error") {
      const message = typeof data.message === "string" ? data.message : "Tabbit PRO \u4E0A\u6E38\u8FD4\u56DE\u9519\u8BEF";
      yield { type: "error", message };
      return;
    }
    if (frame.event === "room_reset_required") {
      yield { type: "finish", reason: "stop" };
      return;
    }
    if (frame.event === "event_message_chunk" || frame.event === "assistant_message_delta") {
      const payload = data.payload ?? {};
      const chunkType = typeof payload.chunk_type === "string" ? payload.chunk_type : "";
      const chunkPayload = payload.chunk_payload ?? {};
      if (chunkType === "content") {
        const content = typeof chunkPayload.content === "string" ? chunkPayload.content : "";
        if (content) yield { type: "text", text: content };
      } else if (chunkType === "thinking") {
        const reasoning = typeof chunkPayload.reasoning_content === "string" ? chunkPayload.reasoning_content : "";
        if (reasoning) yield { type: "reasoning", text: reasoning };
      } else if (chunkType === "message_chunk") {
        const content = typeof chunkPayload.content === "string" ? chunkPayload.content : "";
        if (content) yield { type: "text", text: content };
      }
    }
  }
}
function escapeHtml(text) {
  const entities = {
    "&": `&${"amp"};`,
    "<": `&${"lt"};`,
    ">": `&${"gt"};`
  };
  return text.replace(/[&<>]/g, (char) => entities[char] ?? char);
}
async function delay(ms, signal) {
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

// src/adapter.ts
var ROUTE_LABELS = {
  "lingxi-cn": "WPS \u7075\u7280\uFF08\u56FD\u5185\u7248\uFF09",
  "lingxi-global": "WPS \u7075\u7280\uFF08\u6D77\u5916\u7248\uFF09",
  tabbit: "Tabbit \u6D4F\u89C8\u5668"
};
function createBlockEmitter() {
  let nextIndex = 0;
  let textIndex;
  let reasoningIndex;
  let textBuffer = "";
  let reasoningBuffer = "";
  return {
    *emitText(text) {
      if (textIndex === void 0) {
        textIndex = nextIndex++;
        yield { type: "block-start", index: textIndex, blockType: "text" };
      }
      textBuffer += text;
      yield { type: "text-delta", index: textIndex, text };
    },
    *emitReasoning(text) {
      if (reasoningIndex === void 0) {
        reasoningIndex = nextIndex++;
        yield { type: "block-start", index: reasoningIndex, blockType: "reasoning" };
      }
      reasoningBuffer += text;
      yield { type: "reasoning-delta", index: reasoningIndex, text };
    },
    *close() {
      if (textIndex !== void 0) {
        yield { type: "block-end", index: textIndex, block: { type: "text", text: textBuffer } };
        textIndex = void 0;
        textBuffer = "";
      }
      if (reasoningIndex !== void 0) {
        yield { type: "block-end", index: reasoningIndex, block: { type: "reasoning", text: reasoningBuffer } };
        reasoningIndex = void 0;
        reasoningBuffer = "";
      }
    }
  };
}
var SESSION_TTL_MS = 10 * 60 * 1e3;
var sessionCache = /* @__PURE__ */ new Map();
function readCachedSession(key) {
  const hit = sessionCache.get(key);
  if (!hit) return void 0;
  if (Date.now() - hit.at > SESSION_TTL_MS) {
    sessionCache.delete(key);
    return void 0;
  }
  return hit.id;
}
function writeCachedSession(key, id) {
  sessionCache.set(key, { id, at: Date.now() });
}
function mapFinishReason(reason) {
  if (reason === "length" || reason === "max_tokens" || reason === "max-tokens") return { kind: "max-tokens" };
  return { kind: "stop" };
}
async function requireAccount(store, route) {
  const account = await store.read(route);
  if (!account) {
    throw new UpstreamError(`${ROUTE_LABELS[route]} \u5C1A\u672A\u767B\u5F55\uFF1A\u8BF7\u5728\u63D2\u4EF6\u9762\u677F\u4E2D\u7C98\u8D34\u8D26\u53F7\u51ED\u636E`, {
      code: "MISSING_CREDENTIAL"
    });
  }
  return account;
}
async function* streamLingxi(route, store, options) {
  const account = await requireAccount(store, route);
  const defaults = route === "lingxi-cn" ? LINGXI_CN_BASES : LINGXI_GLOBAL_BASES;
  const bases = basesFor(account, defaults);
  const base = await resolveBase(account, bases, options.signal);
  const messages = toPromptMessages(options);
  const prompt = messages.map((message) => message.content).join("\n\n");
  const cacheKey = `${route}:${account.sid}`;
  let sessionId = readCachedSession(cacheKey);
  if (!sessionId) {
    sessionId = await createSession(account, base, options.signal);
    writeCachedSession(cacheKey, sessionId);
  }
  const run = await createRun(account, base, sessionId, options.model, prompt, options.signal);
  const emitter = createBlockEmitter();
  let finished = false;
  try {
    for await (const event of streamChat({
      account,
      base,
      sessionId,
      runId: run.runId,
      model: options.model,
      messages
    }, options.signal)) {
      if (event.type === "text") {
        yield* emitter.emitText(event.text);
      } else if (event.type === "reasoning") {
        yield* emitter.emitReasoning(event.text);
      } else if (event.type === "usage") {
        yield {
          type: "usage",
          usage: {
            inputTokens: event.usage.inputTokens,
            outputTokens: event.usage.outputTokens,
            totalTokens: event.usage.inputTokens + event.usage.outputTokens,
            cacheReadTokens: event.usage.cachedTokens
          }
        };
      } else if (event.type === "finish") {
        yield* emitter.close();
        yield { type: "finish", reason: mapFinishReason(event.reason) };
        finished = true;
        return;
      } else {
        yield* emitter.close();
        yield {
          type: "finish",
          reason: { kind: "error", failure: new UpstreamError(event.message, { code: "UPSTREAM_ERROR" }) }
        };
        finished = true;
        return;
      }
    }
  } catch (error) {
    yield* emitter.close();
    if (options.signal?.aborted) {
      yield { type: "finish", reason: { kind: "aborted", failure: error instanceof Error ? error : new Error(String(error)) } };
      finished = true;
      return;
    }
    throw error;
  }
  if (!finished) {
    yield* emitter.close();
    yield { type: "finish", reason: { kind: "stop" } };
  }
}
async function* streamTabbit(store, options) {
  const account = await requireAccount(store, "tabbit");
  const prompt = toSinglePrompt(options);
  const cacheKey = `tabbit:${account.token}`;
  let roomId = readCachedSession(cacheKey);
  if (!roomId) {
    roomId = await createRoom(account, options.signal);
    writeCachedSession(cacheKey, roomId);
  }
  const emitter = createBlockEmitter();
  const events = isPremiumTabbitModel(options.model) ? streamChatV3({ account, roomId, prompt, model: options.model }, options.signal) : streamChatV1({ account, roomId, prompt, model: options.model }, options.signal);
  try {
    for await (const event of events) {
      if (event.type === "text") {
        yield* emitter.emitText(event.text);
      } else if (event.type === "reasoning") {
        yield* emitter.emitReasoning(event.text);
      } else if (event.type === "finish") {
        yield* emitter.close();
        yield { type: "finish", reason: mapFinishReason(event.reason) };
        return;
      } else {
        yield* emitter.close();
        yield {
          type: "finish",
          reason: { kind: "error", failure: new UpstreamError(event.message, { code: "UPSTREAM_ERROR" }) }
        };
        return;
      }
    }
  } catch (error) {
    yield* emitter.close();
    if (options.signal?.aborted) {
      yield { type: "finish", reason: { kind: "aborted", failure: error instanceof Error ? error : new Error(String(error)) } };
      return;
    }
    throw error;
  }
  yield* emitter.close();
  yield { type: "finish", reason: { kind: "stop" } };
}
function createAdapter(route, store) {
  const adapter = {
    providerInfo(provider) {
      return { id: provider, name: ROUTE_LABELS[route] ?? provider };
    },
    providerRetryPolicy() {
      return void 0;
    },
    imageRequestPricing() {
      return void 0;
    },
    imageRequestTarget(_provider, _model, image) {
      return { width: image.width, height: image.height, maxBytes: image.bytes };
    },
    async listModels(provider) {
      const models = await listRouteModels(route, store);
      const seen = /* @__PURE__ */ new Set();
      const out = [];
      for (const model of models) {
        if (!model.id || seen.has(model.id)) continue;
        seen.add(model.id);
        out.push({
          provider,
          id: model.id,
          name: model.name || model.id,
          ...model.description === void 0 ? {} : { description: model.description }
        });
      }
      return out;
    },
    async resolveModel(provider, model, _signal) {
      const entry = await findRouteModel(route, store, model);
      const contextWindow = entry?.contextWindow;
      const maxTokens = entry?.maxTokens;
      return {
        provider,
        id: model,
        name: entry?.name || model,
        ...entry?.description === void 0 ? {} : { description: entry.description },
        ...typeof contextWindow === "number" && Number.isInteger(contextWindow) && contextWindow > 0 ? { context: { contextWindow } } : {},
        ...typeof maxTokens === "number" && Number.isSafeInteger(maxTokens) && maxTokens > 0 ? { defaultMaxTokens: maxTokens } : {}
      };
    },
    async prepareCall(provider, model, signal) {
      return {
        model: await adapter.resolveModel(provider, model, signal),
        stream: (options) => adapter.stream(options)
      };
    },
    stream(options) {
      return route === "tabbit" ? streamTabbit(store, options) : streamLingxi(route, store, options);
    }
  };
  return adapter;
}
async function findRouteModel(route, store, model) {
  const fallback = route === "tabbit" ? TABBIT_FALLBACK_MODELS : LINGXI_FALLBACK_MODELS;
  const local = fallback.find((entry) => entry.id === model);
  if (local) return local;
  const models = await listRouteModels(route, store);
  return models.find((entry) => entry.id === model);
}
async function listRouteModels(route, store) {
  const account = await store.read(route);
  const fallback = route === "tabbit" ? TABBIT_FALLBACK_MODELS : LINGXI_FALLBACK_MODELS;
  if (!account) {
    return [...fallback];
  }
  try {
    const live = route === "tabbit" ? await listModels2(account) : await listModels(account, basesFor(account, route === "lingxi-cn" ? LINGXI_CN_BASES : LINGXI_GLOBAL_BASES));
    return mergeCatalogs(fallback, live);
  } catch {
    return [...fallback];
  }
}
function mergeCatalogs(fallback, live) {
  const merged = new Map(fallback.map((model) => [model.id, { ...model }]));
  for (const model of live) {
    const known = merged.get(model.id);
    merged.set(model.id, known ? { ...known, ...model } : { ...model });
  }
  return [...merged.values()];
}

// src/routes.ts
import { randomUUID as randomUUID3 } from "node:crypto";

// src/types.ts
var PROVIDER_ROUTES = ["lingxi-cn", "lingxi-global", "tabbit"];

// src/routes.ts
var API_BASE = "/api/dsh-lingxi-tabbit-models";
function asRoute(value) {
  return PROVIDER_ROUTES.includes(value) ? value : void 0;
}
function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store"
  });
  res.end(payload);
}
async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
function readString2(body, key) {
  const value = body[key];
  if (typeof value !== "string") return void 0;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : void 0;
}
async function describeAccount(id, store) {
  const account = await store.read(id);
  if (!account) {
    return { id, label: ROUTE_LABELS[id], configured: false };
  }
  const record = account;
  const details = {};
  if (id === "tabbit") {
    if (typeof record.userId === "string") details.userId = record.userId;
    if (typeof record.deviceId === "string") details.deviceId = record.deviceId;
    if (typeof record.baseUrl === "string") details.baseUrl = record.baseUrl;
  } else {
    if (typeof record.uid === "string") details.uid = record.uid;
    if (typeof record.deviceId === "string") details.deviceId = record.deviceId;
    if (typeof record.baseUrl === "string") details.baseUrl = record.baseUrl;
  }
  return { id, label: ROUTE_LABELS[id], configured: true, details };
}
function qualifiedModel(route, model) {
  return `${route}/${model}`;
}
function splitModel(model) {
  const slash = model.indexOf("/");
  if (slash > 0) {
    const candidate = model.slice(0, slash);
    const route = asRoute(candidate);
    if (route) return { provider: route, model: model.slice(slash + 1) };
    return { error: `unknown provider: ${candidate}\uFF08\u53EF\u7528\uFF1A${PROVIDER_ROUTES.join("\u3001")}\uFF09` };
  }
  return { provider: "lingxi-cn", model };
}
function registerRoutes(ctx, store) {
  const disposers = [];
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/status`,
    handler: async (_req, res) => {
      const accounts = [];
      for (const route of PROVIDER_ROUTES) accounts.push(await describeAccount(route, store));
      sendJson(res, 200, { version: "0.1.0", accounts, routes: PROVIDER_ROUTES });
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/providers`,
    handler: async (_req, res) => {
      const registered = await ctx.llm.listProviders();
      const providers = registered.filter((provider) => PROVIDER_ROUTES.includes(provider.id)).map((provider) => ({ id: provider.id, name: provider.name }));
      sendJson(res, 200, { providers, expected: PROVIDER_ROUTES });
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "prefix",
    path: `${API_BASE}/accounts`,
    handler: async (req, res) => {
      const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
      const id = decodeURIComponent(pathname.slice(`${API_BASE}/accounts`.length).replace(/^\//, "").split("/")[0] ?? "");
      const route = asRoute(id);
      if (!route) {
        sendJson(res, 404, { error: `unknown account: ${id}` });
        return;
      }
      if (req.method === "DELETE") {
        await store.remove(route);
        sendJson(res, 200, await describeAccount(route, store));
        return;
      }
      if (req.method !== "POST" && req.method !== "PUT") {
        sendJson(res, 405, { error: "method not allowed" });
        return;
      }
      const body = await readJsonBody(req);
      const existing = await store.read(route);
      const merged = { ...existing ?? {} };
      for (const key of ["sid", "cookie", "uid", "deviceId", "baseUrl", "token", "sessionToken", "clientId", "userId"]) {
        const value = readString2(body, key);
        if (value !== void 0) merged[key] = value;
      }
      if (route === "tabbit") {
        const token = readString2(merged, "token");
        if (!token) {
          sendJson(res, 400, { error: "Tabbit \u9700\u8981 token\uFF08\u6D4F\u89C8\u5668 token cookie \u7684 JWT\uFF09" });
          return;
        }
      } else {
        const sid = readString2(merged, "sid");
        if (!sid && !readString2(merged, "cookie")) {
          sendJson(res, 400, { error: "WPS \u7075\u7280\u9700\u8981 wps_sid\uFF08Cookie \u4E2D wps_sid=... \u7684\u503C\uFF09" });
          return;
        }
      }
      await store.write(route, merged);
      sendJson(res, 200, await describeAccount(route, store));
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "prefix",
    path: `${API_BASE}/models`,
    handler: async (req, res) => {
      const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
      const id = decodeURIComponent(pathname.slice(`${API_BASE}/models`.length).replace(/^\//, "").split("/")[0] ?? "");
      const route = asRoute(id);
      if (!route) {
        sendJson(res, 404, { error: `unknown route: ${id}` });
        return;
      }
      const models = await listRouteModels(route, store);
      sendJson(res, 200, { route, models });
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/v1/models`,
    handler: async (_req, res) => {
      const data = [];
      for (const route of PROVIDER_ROUTES) {
        const models = await listRouteModels(route, store);
        for (const model of models) {
          data.push({ id: qualifiedModel(route, model.id), object: "model", owned_by: ROUTE_LABELS[route] });
        }
      }
      sendJson(res, 200, { object: "list", data });
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/v1/chat/completions`,
    handler: async (req, res) => {
      if (req.method !== "POST") {
        sendJson(res, 405, { error: "method not allowed" });
        return;
      }
      const body = await readJsonBody(req);
      const rawModel = readString2(body, "model") ?? "";
      if (!rawModel) {
        sendJson(res, 400, { error: "model is required" });
        return;
      }
      const split = splitModel(rawModel);
      if ("error" in split) {
        sendJson(res, 400, { error: split.error });
        return;
      }
      const { provider, model } = split;
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const stream = body.stream === true;
      const adapter = createRouteAdapter(provider, store);
      const options = {
        provider,
        model,
        messages,
        system: readString2(body, "system"),
        signal: void 0
      };
      const id = `chatcmpl-${randomUUID3()}`;
      const created = Math.floor(Date.now() / 1e3);
      try {
        if (!stream) {
          let content = "";
          for await (const chunk of adapter.stream(options)) {
            if (chunk.type === "text-delta") content += chunk.text;
          }
          sendJson(res, 200, {
            id,
            object: "chat.completion",
            created,
            model: rawModel,
            choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }]
          });
          return;
        }
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive"
        });
        const write = (payload) => {
          res.write(`data: ${JSON.stringify(payload)}

`);
        };
        for await (const chunk of adapter.stream(options)) {
          if (chunk.type === "text-delta") {
            write({
              id,
              object: "chat.completion.chunk",
              created,
              model: rawModel,
              choices: [{ index: 0, delta: { content: chunk.text }, finish_reason: null }]
            });
          } else if (chunk.type === "finish" && chunk.reason.kind === "error") {
            write({ error: { message: chunk.reason.failure.message, type: "upstream_error" } });
          }
        }
        write({
          id,
          object: "chat.completion.chunk",
          created,
          model: rawModel,
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }]
        });
        res.write("data: [DONE]\n\n");
        res.end();
      } catch (error) {
        if (!res.headersSent) {
          const message = error instanceof UpstreamError ? error.message : String(error);
          sendJson(res, 502, { error: { message, type: "upstream_error" } });
          return;
        }
        res.write(`data: ${JSON.stringify({ error: { message: String(error), type: "upstream_error" } })}

`);
        res.write("data: [DONE]\n\n");
        res.end();
      }
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/dashboard`,
    handler: (_req, res) => {
      const body = dashboardHtml();
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": Buffer.byteLength(body),
        "Cache-Control": "no-store"
      });
      res.end(body);
    }
  }));
  return () => {
    for (const dispose of disposers.reverse()) dispose();
  };
}
function createRouteAdapter(route, store) {
  return createAdapter(route, store);
}
function dashboardHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>\u7075\u7280 / Tabbit \u6A21\u578B</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; padding: 24px; font: 14px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p.sub { margin: 0 0 20px; opacity: .7; }
  section { border: 1px solid rgba(128,128,128,.35); border-radius: 10px; padding: 16px; margin-bottom: 16px; }
  section h2 { font-size: 15px; margin: 0 0 12px; }
  label { display: block; font-size: 12px; opacity: .75; margin: 8px 0 2px; }
  input, textarea { width: 100%; box-sizing: border-box; padding: 7px 9px; border-radius: 6px;
    border: 1px solid rgba(128,128,128,.45); background: transparent; color: inherit; font: inherit; }
  textarea { min-height: 64px; resize: vertical; }
  button { margin-top: 10px; margin-right: 8px; padding: 7px 14px; border-radius: 6px; cursor: pointer;
    border: 1px solid rgba(128,128,128,.45); background: rgba(128,128,128,.12); color: inherit; font: inherit; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .status { font-size: 12px; opacity: .8; }
  .ok { color: #2e9e5b; } .bad { color: #d9534f; }
  .models { margin-top: 10px; font-size: 12px; opacity: .85; }
  code { font-family: ui-monospace, Menlo, Consolas, monospace; }
</style>
</head>
<body>
<h1>\u7075\u7280 / Tabbit \u6A21\u578B</h1>
<p class="sub">\u7C98\u8D34\u4F60\u81EA\u5DF1\u7684\u8D26\u53F7\u51ED\u636E\u5373\u53EF\u4F7F\u7528 WPS \u7075\u7280\uFF08\u56FD\u5185\u7248 / \u6D77\u5916\u7248\uFF09\u4E0E Tabbit \u5185\u7F6E\u6A21\u578B\u3002\u51ED\u636E\u53EA\u4FDD\u5B58\u5728\u672C\u673A\u3002</p>
<div id="root"></div>
<script>
const BASE = ${JSON.stringify(API_BASE)};
const ROUTES = [
  { id: 'lingxi-cn', label: 'WPS \u7075\u7280\uFF08\u56FD\u5185\u7248\uFF09', fields: ['sid', 'cookie', 'uid', 'deviceId', 'baseUrl'],
    hint: 'wps_sid\uFF1A\u6D4F\u89C8\u5668\u767B\u5F55 lingxi.kdocs.cn \u540E\uFF0CCookie \u4E2D wps_sid \u7684\u503C\uFF1Bcookie\uFF1A\u6574\u6761 Cookie \u5B57\u7B26\u4E32\uFF08\u53EF\u9009\uFF09\u3002' },
  { id: 'lingxi-global', label: 'WPS \u7075\u7280\uFF08\u6D77\u5916\u7248\uFF09', fields: ['sid', 'cookie', 'uid', 'deviceId', 'baseUrl'],
    hint: '\u6D77\u5916\u7248\u8D26\u53F7\u7684 wps_sid\uFF1BbaseUrl \u53EF\u586B https://lingxi.wps.cn \u6216\u5BF9\u5E94\u7684\u6D77\u5916\u7AD9\u70B9\u3002' },
  { id: 'tabbit', label: 'Tabbit \u6D4F\u89C8\u5668', fields: ['token', 'sessionToken', 'deviceId', 'clientId', 'baseUrl'],
    hint: 'token\uFF1Aweb.tabbit.com \u7684 token Cookie\uFF08JWT\uFF09\uFF1BsessionToken\uFF1Anext-auth.session-token\u3002' },
];
const root = document.getElementById('root');
function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const key in attrs || {}) {
    if (key === 'text') node.textContent = attrs[key];
    else node.setAttribute(key, attrs[key]);
  }
  for (const child of children || []) node.appendChild(child);
  return node;
}
async function call(path, options) {
  const res = await fetch(BASE + path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}
function render() {
  root.textContent = '';
  for (const route of ROUTES) {
    const section = el('section', {});
    section.appendChild(el('h2', { text: route.label }));
    section.appendChild(el('div', { class: 'status', text: route.hint }));
    const inputs = {};
    for (const field of route.fields) {
      section.appendChild(el('label', { text: field }));
      const input = el('input', { type: 'text', autocomplete: 'off', spellcheck: 'false' });
      inputs[field] = input;
      section.appendChild(input);
    }
    const status = el('div', { class: 'status', text: '\u8BFB\u53D6\u4E2D\u2026' });
    const models = el('div', { class: 'models' });
    const row = el('div', { class: 'row' });
    const save = el('button', { text: '\u4FDD\u5B58\u51ED\u636E' });
    const remove = el('button', { text: '\u5220\u9664\u51ED\u636E' });
    const refresh = el('button', { text: '\u5237\u65B0\u6A21\u578B' });
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        const payload = {};
        for (const field of route.fields) if (inputs[field].value.trim()) payload[field] = inputs[field].value.trim();
        await call('/accounts/' + route.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        status.textContent = '\u5DF2\u4FDD\u5B58\u3002';
        status.className = 'status ok';
      } catch (error) {
        status.textContent = '\u4FDD\u5B58\u5931\u8D25\uFF1A' + error.message;
        status.className = 'status bad';
      } finally { save.disabled = false; }
    });
    remove.addEventListener('click', async () => {
      try {
        await call('/accounts/' + route.id, { method: 'DELETE' });
        status.textContent = '\u5DF2\u5220\u9664\u3002';
        status.className = 'status';
      } catch (error) {
        status.textContent = '\u5220\u9664\u5931\u8D25\uFF1A' + error.message;
        status.className = 'status bad';
      }
    });
    refresh.addEventListener('click', async () => {
      models.textContent = '\u8BFB\u53D6\u6A21\u578B\u4E2D\u2026';
      try {
        const data = await call('/models/' + route.id);
        models.textContent = '\u6A21\u578B\uFF1A' + data.models.map((m) => m.id).join('\u3001');
      } catch (error) { models.textContent = '\u8BFB\u53D6\u5931\u8D25\uFF1A' + error.message; }
    });
    row.appendChild(save); row.appendChild(remove); row.appendChild(refresh);
    section.appendChild(row); section.appendChild(status); section.appendChild(models);
    root.appendChild(section);
    call('/status').then((data) => {
      const entry = data.accounts.find((item) => item.id === route.id);
      status.textContent = entry && entry.configured ? '\u5DF2\u914D\u7F6E\u51ED\u636E\u3002' : '\u5C1A\u672A\u914D\u7F6E\u51ED\u636E\u3002';
      status.className = entry && entry.configured ? 'status ok' : 'status';
    }).catch((error) => { status.textContent = '\u72B6\u6001\u8BFB\u53D6\u5931\u8D25\uFF1A' + error.message; status.className = 'status bad'; });
  }
}
render();
</script>
</body>
</html>`;
}

// src/index.ts
var name = "dsh-lingxi-tabbit-models";
var inject = ["credentials", "llm", "webServer"];
function apply(ctx) {
  ctx.effect(() => {
    const store = new AccountStore(ctx.credentials);
    const handles = PROVIDER_ROUTES.map((route) => ctx.llm.registerAdapter([route], createAdapter(route, store)));
    const disposeRoutes = registerRoutes(ctx, store);
    return () => {
      disposeRoutes();
      for (const handle of handles) handle();
    };
  });
}
export {
  apply,
  inject,
  name
};
