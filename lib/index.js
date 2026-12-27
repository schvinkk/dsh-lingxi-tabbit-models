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
var DEFAULT_MAX_TOKENS = 8192;
var LINGXI_GLOBAL_CONTEXT_WINDOW = 262144;
var LINGXI_CN_CONTEXT_WINDOW = 1048576;
var TABBIT_CONTEXT_WINDOW = 131072;
var TABBIT_MAX_PROMPT_CHARS = 19e3;
var LINGXI_FALLBACK_MODELS = [
  { id: "deepseek-v4.1-flash-1214", name: "DeepSeek V4.1 Flash", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "deepseek-v4-pro-0813", name: "DeepSeek V4 Pro", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "qwen3.8_flash", name: "Qwen3.8-Flash", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "qwen4_max", name: "Qwen4-Max", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "mimo-v2.6-pro", name: "Xiaomi MiMo-V2.6 Pro", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true },
  { id: "GLM-5.4", name: "GLM-5.4", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "GLM-5.3-Flash", name: "GLM-5.3-Flash", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "GLM-5.3", name: "GLM-5.3", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "minimax_m4", name: "MiniMax-M4", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "doubao_seed_2_1_pro_260628", name: "Doubao-Seed-2.1 Pro", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "kimi-k3", name: "Kimi-K3", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "kimi-k3.1-pro", name: "Kimi-K3.1 Pro", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low" },
  { id: "hy4", name: "Hy4", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true },
  { id: "hy4-flash", name: "Hy4-Flash", contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true }
];
var LINGXI_GLOBAL_FALLBACK_MODELS = [
  { id: "gpt-6.3-astra", name: "GPT-6.3 Astra", supportsImages: true, thinkingLevels: ["low", "medium", "high", "extra_high", "max"], defaultThinkingLevel: "medium", contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "gpt-6.2-astra", name: "GPT-6.2 Astra", supportsImages: true, thinkingLevels: ["low", "medium", "high", "extra_high", "max"], defaultThinkingLevel: "medium", contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", supportsImages: true, thinkingLevels: ["low", "medium", "high", "extra_high", "max"], defaultThinkingLevel: "medium", contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "gpt-6.1-terra", name: "GPT-6.1 Terra", supportsImages: true, thinkingLevels: ["low", "medium", "high", "extra_high", "max"], defaultThinkingLevel: "medium", contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "gpt-6-luna", name: "GPT-6 Luna", supportsImages: true, thinkingLevels: ["low", "medium", "high", "extra_high", "max"], defaultThinkingLevel: "medium", contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "deepseek-v4-1-flash", name: "DeepSeek V4.1 Flash", supportsImages: true, thinkingLevels: ["low", "medium", "high"], defaultThinkingLevel: "medium", contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS }
];
var TABBIT_FALLBACK_MODELS = [
  { id: "默认", name: "默认", supportsImages: true, contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "DeepSeek-V4.1-Flash-1214", name: "DeepSeek-V4.1-Flash-1214", supportsImages: true, thinkingLevels: ["off", "low", "high", "max"], defaultThinkingLevel: "low", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Qwen4-Max", name: "Qwen4-Max", premium: true, supportsImages: true, thinkingLevels: ["off", "low", "high", "xhigh"], defaultThinkingLevel: "high", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Kimi-K3.1-Pro", name: "Kimi-K3.1-Pro", premium: true, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "high", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "GLM-5.4", name: "GLM-5.4", thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "MiniMax-M4", name: "MiniMax-M4", premium: true, supportsImages: true, thinkingLevels: ["low", "medium", "high", "xhigh", "max"], defaultThinkingLevel: "low", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Kimi-K3", name: "Kimi-K3", premium: true, supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "high", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Hy4", name: "Hy4", supportsImages: true, thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "GLM-5.3-FlashX", name: "GLM-5.3-FlashX", supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "max", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "GLM-5.3-Flash", name: "GLM-5.3-Flash", supportsImages: true, thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "low", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "GLM-5.3", name: "GLM-5.3", thinkingLevels: ["low", "high", "max"], defaultThinkingLevel: "max", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Qwen3.8-Max", name: "Qwen3.8-Max", thinkingLevels: ["off", "low", "medium", "xhigh"], defaultThinkingLevel: "medium", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "MiMo-V2.6-Pro", name: "MiMo-V2.6-Pro", supportsImages: true, thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "MiMo-V2.6-Flash", name: "MiMo-V2.6-Flash", supportsImages: true, thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Qwen3.7-Max", name: "Qwen3.7-Max", thinkingLevels: ["off", "low", "medium", "xhigh"], defaultThinkingLevel: "medium", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Kimi-K2.7-Code", name: "Kimi-K2.7-Code", supportsImages: true, thinkingLevels: ["on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "DeepSeek-V4-Pro", name: "DeepSeek-V4-Pro", thinkingLevels: ["off", "low", "high", "max"], defaultThinkingLevel: "high", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "LongCat-2.0", name: "LongCat-2.0", thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Doubao-Seed-2.1-Pro", name: "Doubao-Seed-2.1-Pro", supportsImages: true, thinkingLevels: ["off", "low", "medium", "high"], defaultThinkingLevel: "high", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Doubao-Seed-2.1-Turbo", name: "Doubao-Seed-2.1-Turbo", supportsImages: true, thinkingLevels: ["off", "low", "medium", "high"], defaultThinkingLevel: "high", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "MiniMax-M3", name: "MiniMax-M3", supportsImages: true, thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Kimi-K2.6", name: "Kimi-K2.6", supportsImages: true, thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "Qwen3.5-Plus", name: "Qwen3.5-Plus", supportsImages: true, thinkingLevels: ["off", "low", "medium", "xhigh"], defaultThinkingLevel: "medium", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "GLM-5.1", name: "GLM-5.1", thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "GLM-5.2", name: "GLM-5.2", thinkingLevels: ["off", "high", "max"], defaultThinkingLevel: "max", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: "GLM-5V-Turbo", name: "GLM-5V-Turbo", supportsImages: true, thinkingLevels: ["off", "on"], defaultThinkingLevel: "on", contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS }
];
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
function trimPrompt(prompt, maxChars) {
  if (prompt.length <= maxChars) return prompt;
  const marker = "\n\n[... 较早的对话已省略 ...]\n\n";
  const budget = Math.max(0, maxChars - marker.length);
  return marker + prompt.slice(prompt.length - budget);
}

// src/upstream/lingxi.ts
import { createHash, randomUUID } from "node:crypto";

// src/attribution.ts
import { createRequire } from "node:module";
var HARNESS_PRODUCT = "deepseek-harness";
var HARNESS_URL = "https://github.com/deepseek-ai/deepseek-harness";
var PLUGIN_VERSION = "0.1.6";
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
var LX_CN = {
  sessions: "/api/aioffice/v1/cowork/sessions",
  runs: "/api/public/v1/credits/runs",
  chat: "/api/public/v1/agent-runtime/chat/completions",
  plans: "/api/aioffice/v1/sessions/plans",
  balance: "/api/public/v1/credits/balance"
};
var LX_GLOBAL = {
  sessions: "/api/v1/sessions",
  chat: "/api/v1/chat/completions",
  plans: "/api/v1/sessions/models",
  balance: "/api/v1/credits/balance",
  agents: "/api/v1/agents"
};
function pathsFor(global) {
  return global ? LX_GLOBAL : LX_CN;
}
var MAX_RESERVED_OUTPUT_TOKENS = 8192;
var MIN_REQUEST_INTERVAL_MS = 1200;
var lastRequestAt = /* @__PURE__ */ new Map();
async function throttleRequest(base) {
  const previous = lastRequestAt.get(base) ?? 0;
  const wait = previous + MIN_REQUEST_INTERVAL_MS - Date.now();
  lastRequestAt.set(base, Date.now());
  if (wait <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt.set(base, Date.now());
}
function isGlobalBase(base) {
  return /^https?:\/\/[^/]*museai\.im(?:\/|$)/i.test(base);
}
var LINGXI_APP_VERSION = "1.3.36";
var LINGXI_CLIENT_TYPE = "lingxi_claw";
var LINGXI_CLIENT_LANG = "zh-CN";
var LINGXI_AGENT_VERSION = 2;
var LINGXI_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.7559.236 Electron/40.8.2 Safari/537.36 Lingxi Claw/1.3.36";
var LINGXI_CN_BASES = ["https://lingxi.kdocs.cn", "https://lingxi.wps.cn"];
var LINGXI_GLOBAL_BASES = ["https://museai.im"];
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
  if (isGlobalBase(account.baseUrl ?? "")) return raw;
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
  const global = isGlobalBase(base);
  const bearer = account.accessToken?.trim();
  return {
    "Cookie": cookieFor(account),
    ...global && bearer ? { "Authorization": `Bearer ${bearer}` } : {},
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
    await throttleRequest(base);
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
      throw new UpstreamError(`灵犀接口 ${path} 返回 ${response.status}：${detail}`, {
        status: response.status,
        code: classifyStatus(response.status)
      });
    }
    const result = typeof envelope.result === "string" ? envelope.result.trim().toLowerCase() : "";
    const failedByResult = result !== "" && !["success", "ok", "0", "true"].includes(result);
    const failedByHint = Boolean(envelope.hint || envelope.msg) && envelope.data === void 0;
    if (failedByResult || failedByHint) {
      throw new UpstreamError(`灵犀接口 ${path} 失败：${envelope.hint || envelope.msg || result}`, {
        status: response.status,
        code: "UPSTREAM_ERROR"
      });
    }
    return envelope.data;
  }
  throw new UpstreamError(`无法连接灵犀上游（${bases.join("、")}）：${String(lastError)}`, {
    code: "NETWORK",
    cause: lastError
  });
}
async function resolveBase(account, bases, signal, global = false) {
  let lastError;
  for (const base of bases) {
    try {
      const response = await fetch(`${base}${pathsFor(global).plans}`, {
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
  throw new UpstreamError(`无法连接灵犀上游（${bases.join("、")}）：${String(lastError)}`, {
    code: "NETWORK",
    cause: lastError
  });
}
var GLOBAL_REASONING_EFFORTS = ["low", "medium", "high", "extra_high", "max"];
function normalizeGlobalEffort(effort, fallback = "medium") {
  if (effort === void 0) return fallback;
  const wanted = effort.trim().toLowerCase();
  if (GLOBAL_REASONING_EFFORTS.includes(wanted)) return wanted;
  if (wanted === "minimal") return "low";
  if (wanted === "off" || wanted === "none" || wanted === "xhigh") return "low";
  if (wanted === "ultra" || wanted === "maximum") return "max";
  return fallback;
}
async function resolveGlobalAgent(account, base, signal) {
  const data = await lingxiJson(account, [base], LX_GLOBAL.agents, {
    method: "GET"
  }, signal);
  const agent = data?.agents?.[0];
  const agentId = agent?.agent_id;
  const channelId = agent?.channels?.[0]?.channel_id;
  if (!agentId || !channelId) {
    throw new UpstreamError("MuseWork 未返回 agent_id/channel_id，请重新登录", { code: "UPSTREAM_ERROR" });
  }
  return { agentId, channelId };
}
async function createSession(account, base, signal, global = false, model, reasoningEffort) {
  if (global || isGlobalBase(base)) {
    const { agentId, channelId } = await resolveGlobalAgent(account, base, signal);
    const globalData = await lingxiJson(account, [base], LX_GLOBAL.sessions, {
      method: "POST",
      body: {
        agent_id: agentId,
        channel_id: channelId,
        ...model === void 0 ? {} : { model_key: model },
        reasoning_effort: normalizeGlobalEffort(reasoningEffort)
      }
    }, signal);
    const globalSessionId = globalData?.session_id;
    if (!globalSessionId) {
      throw new UpstreamError("MuseWork 建会话失败：上游未返回 session_id", { code: "UPSTREAM_ERROR" });
    }
    return globalSessionId;
  }
  const data = await lingxiJson(account, [base], LX_CN.sessions, {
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
  if (!sessionId) throw new UpstreamError("灵犀建会话失败：上游未返回 session_id", { code: "UPSTREAM_ERROR" });
  return sessionId;
}
async function createRun(account, base, sessionId, model, text, signal, global = false, reasoningEffort) {
  if (global || isGlobalBase(base)) {
    return { runId: `global-${Date.now()}`, groupId: "" };
  }
  const data = await lingxiJson(account, [base], LX_CN.runs, {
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
      },
      ...reasoningEffort === void 0 ? {} : { reasoning_effort: reasoningEffort }
    }
  }, signal);
  const runId = data?.run_id;
  if (!runId) throw new UpstreamError("灵犀领取 run 失败：上游未返回 run_id", { code: "UPSTREAM_ERROR" });
  return { runId, groupId: data?.group_id ?? "" };
}
async function* streamGlobalChat(options, signal) {
  const { account, base, sessionId, model, messages, reasoningEffort } = options;
  const { agentId, channelId } = await resolveGlobalAgent(account, base, signal);
  const prompt = messages.map((message) => message.content).join("\n\n");
  const url = new URL(base + LX_GLOBAL.chat);
  url.searchParams.set("session_id", sessionId);
  url.searchParams.set("trigger_surface", "in_app");
  url.searchParams.set("is_first", "true");
  const response = await fetch(url.toString(), {
    method: "POST",
    headers: headersFor(base, account, {}, "text/event-stream"),
    body: JSON.stringify({
      content: [{ type: "text", text: prompt.length > 0 ? prompt : "hi" }],
      user_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      channel_id: channelId,
      agent_id: agentId,
      model_key: model,
      reasoning_effort: normalizeGlobalEffort(reasoningEffort),
      subscribe_stream: true
    }),
    signal
  });
  if (!response.ok) {
    const text = await response.text();
    throw new UpstreamError("MuseWork 对话返回 " + response.status + "：" + text.slice(0, 200), {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  let finished = false;
  for await (const frame of readSse(response.body, signal)) {
    if (frame.data === "[DONE]") break;
    let parsed;
    try {
      parsed = JSON.parse(frame.data);
    } catch {
      continue;
    }
    const event = parsed.event ?? frame.event;
    const payload = parsed.payload;
    if (event === "component.content" && payload) {
      const reasoningDelta = payload.delta ?? "";
      if (parsed.component_type === "reasoning" && reasoningDelta.length > 0) {
        yield { type: "reasoning", text: reasoningDelta };
      } else {
        const delta = payload.content_delta ?? reasoningDelta;
        if (delta.length > 0) yield { type: "text", text: delta };
      }
    } else if (event === "error" || event === "run.error") {
      yield { type: "error", message: payload?.content ?? "MuseWork 上游返回错误" };
      return;
    } else if (event === "blocking.notice") {
      const notice = parsed.content;
      yield {
        type: "error",
        message: notice?.message ?? notice?.title ?? "MuseWork 上游拒绝了本次请求"
      };
      return;
    } else if ((event === "run.end" || event === "turn.end") && !finished) {
      finished = true;
      yield { type: "finish", reason: "stop" };
    }
  }
  if (!finished) yield { type: "finish", reason: "stop" };
}
async function* streamChat(options, signal, global = false) {
  const { account, base, sessionId, runId, model, messages, reasoningEffort } = options;
  if (global || isGlobalBase(base)) {
    yield* streamGlobalChat({ account, base, sessionId, model, messages, reasoningEffort }, signal);
    return;
  }
  const response = await fetch(`${base}${LX_CN.chat}`, {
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
    throw new UpstreamError(`灵犀对话返回 ${response.status}：${text.slice(0, 200)}`, {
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
      yield { type: "error", message: parsed.message || "灵犀上游返回错误" };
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
async function listModels(account, bases, global = false, signal) {
  const data = await lingxiJson(account, bases, pathsFor(global).plans, {
    method: "GET"
  }, signal);
  const models = data?.models ?? [];
  return global ? parseGlobalModels(models) : parsePlansModels(models);
}
function parseGlobalModels(models) {
  const out = [];
  for (const model of models) {
    const id = typeof model.key === "string" ? model.key : "";
    if (!id) continue;
    const entry = { id, name: typeof model.name === "string" && model.name.length > 0 ? model.name : id };
    if (typeof model.description === "string" && model.description.length > 0) entry.description = model.description;
    if (model.supports_images === true) entry.supportsImages = true;
    const levels = model.reasoning_efforts;
    if (Array.isArray(levels)) {
      const picked = levels.filter((level) => typeof level === "string" && level.length > 0);
      if (picked.length > 0) entry.thinkingLevels = picked;
    }
    const fallbackLevel = model.default_reasoning_effort;
    if (typeof fallbackLevel === "string" && fallbackLevel.length > 0) entry.defaultThinkingLevel = fallbackLevel;
    if (model.available === false) {
      entry.description = (entry.description ? entry.description + " " : "") + "（当前不可用）";
    }
    out.push(entry);
  }
  return out;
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
      entry.maxTokens = Math.min(model.max_new_tokens, MAX_RESERVED_OUTPUT_TOKENS);
    }
    if (typeof model.intro === "string" && model.intro.length > 0) entry.description = model.intro;
    if (model.support_multimodal === true) entry.supportsImages = true;
    const levels = model.reasoning_efforts;
    if (Array.isArray(levels)) {
      const picked = levels.filter((level) => typeof level === "string" && level.length > 0);
      if (picked.length > 0) entry.thinkingLevels = picked;
    }
    const fallbackLevel = model.default_reasoning_effort;
    if (typeof fallbackLevel === "string" && fallbackLevel.length > 0) entry.defaultThinkingLevel = fallbackLevel;
    out.push(entry);
  }
  return out;
}
async function fetchBalance(account, bases, global = false, signal) {
  const data = await lingxiJson(account, bases, pathsFor(global).balance, {
    method: "GET"
  }, signal);
  return data ?? void 0;
}

// src/upstream/tabbit.ts
import { createHash as createHash2, randomUUID as randomUUID2 } from "node:crypto";
var PATH_MODELS = "/proxy/v1/model_config/models";
var PATH_PANEL_SESSION = "/panel/session";
var PATH_V1_COMPLETION = "/api/v1/chat/completion";
var PATH_V3_ROOMS = "/api/v3/chat/rooms";
var TABBIT_BASE = "https://web.tabbit.com";
var TABBIT_INTL_BASE = "https://web.tabbit.ai";
var CATALOG_TTL_MS = 5 * 60 * 1e3;
var DEFAULT_RATE_LIMIT_PAUSE_S = 120;
var catalogCache = /* @__PURE__ */ new Map();
var catalogInflight = /* @__PURE__ */ new Map();
var rateLimitUntil = /* @__PURE__ */ new Map();
var TABBIT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";
var TABBIT_CLIENT_ID = "tabbit-browser";
var MIN_REQUEST_INTERVAL_MS2 = 1200;
var lastRequestAt2 = /* @__PURE__ */ new Map();
async function throttleRequest2(base) {
  const previous = lastRequestAt2.get(base) ?? 0;
  const wait = previous + MIN_REQUEST_INTERVAL_MS2 - Date.now();
  lastRequestAt2.set(base, Date.now());
  if (wait <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt2.set(base, Date.now());
}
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
  await throttleRequest2(baseFor(account));
  const base = baseFor(account);
  const cacheKey = `${base}|${createHash2("sha256").update(account.token ?? "").digest("hex").slice(0, 16)}`;
  const cached = catalogCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CATALOG_TTL_MS) return cached.models.map((m) => ({ ...m }));
  let pending = catalogInflight.get(cacheKey);
  if (!pending) {
    pending = fetchModels(base, account, signal).finally(() => catalogInflight.delete(cacheKey));
    catalogInflight.set(cacheKey, pending);
  }
  const models = await pending;
  catalogCache.set(cacheKey, { at: Date.now(), models });
  return models.map((m) => ({ ...m }));
}
async function fetchModels(base, account, signal) {
  const response = await fetch(`${base}${PATH_MODELS}?a=0`, {
    method: "GET",
    headers: headersFor2(base, account, { Accept: "application/json" }),
    signal
  });
  if (response.status === 429) {
    const body = await response.text();
    throw rateLimited(base, account, response.headers.get("Retry-After"), body);
  }
  if (!response.ok) {
    const text = await response.text();
    throw new UpstreamError(`Tabbit 模型目录返回 ${response.status}：${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  const data = await response.json();
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of data?.models ?? []) {
    if (isHidden(item)) continue;
    const displayName = typeof item === "string" ? item : readString(item, ["display_name", "id", "model", "name"]);
    if (!displayName) continue;
    const id = displayName;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const known = findModel(TABBIT_FALLBACK_MODELS, id);
    const premium = known?.premium === true || isMemberOnly(item);
    const entry = {
      id,
      name: displayName,
      ...known?.premium === true || premium ? { premium: true } : {},
      supportsImages: known?.supportsImages ?? readSupportsImages(item)
    };
    const levels = readThinkingLevels(item);
    if (levels.length > 0) entry.thinkingLevels = levels;
    const defaultLevel = readDefaultThinkingLevel(item);
    if (defaultLevel) entry.defaultThinkingLevel = defaultLevel;
    const contextWindow = readContextWindow(item);
    if (contextWindow !== void 0) entry.contextWindow = contextWindow;
    const maxTokens = readPositiveInt(item, ["max_output_tokens", "maxOutputTokens"]);
    if (maxTokens !== void 0) entry.maxTokens = maxTokens;
    entries.push(entry);
  }
  return entries;
}
function readThinkingLevels(item) {
  if (!item || typeof item !== "object") return [];
  const record = item;
  const thinking = record.thinking;
  if (!thinking || typeof thinking !== "object") return [];
  const levels = thinking.levels;
  if (!Array.isArray(levels)) return [];
  const out = [];
  for (const level of levels) {
    if (!level || typeof level !== "object") continue;
    const key = level.key;
    if (typeof key === "string" && key.length > 0) out.push(key);
  }
  return out;
}
function readDefaultThinkingLevel(item) {
  if (!item || typeof item !== "object") return void 0;
  const record = item;
  const thinking = record.thinking;
  if (!thinking || typeof thinking !== "object") return void 0;
  const level = thinking.default_level;
  return typeof level === "string" && level.length > 0 ? level : void 0;
}
function readSupportsImages(item) {
  if (!item || typeof item !== "object") return void 0;
  const record = item;
  for (const key of ["supports_images", "support_multimodal", "supportsImages"]) {
    if (record[key] === true) return true;
  }
  return void 0;
}
function isHidden(item) {
  if (!item || typeof item !== "object") return false;
  const record = item;
  if (record.hidden === true || record.is_hidden === true || record.isHidden === true) return true;
  if (record.visible === false || record.enabled === false || record.disabled === true) return true;
  const status = record.status;
  if (typeof status === "string" && /hidden|disabled|offline/i.test(status)) return true;
  return false;
}
function isMemberOnly(item) {
  if (!item || typeof item !== "object") return false;
  const record = item;
  for (const key of ["vip", "is_vip", "isVip", "vip_only", "vipOnly", "member_only", "memberOnly", "premium", "is_premium", "pro"]) {
    if (record[key] === true || record[key] === 1) return true;
  }
  for (const key of ["pay_type", "payType", "tier", "required_plan"]) {
    if (typeof record[key] === "string" && /vip|pro|member|premium|plus/i.test(record[key])) return true;
  }
  return false;
}
function readContextWindow(item) {
  return readPositiveInt(item, [
    "context_window",
    "contextWindow",
    "max_context",
    "max_context_tokens",
    "max_context_length",
    "max_input_tokens",
    "context_length"
  ]);
}
function readPositiveInt(item, keys) {
  if (!item || typeof item !== "object") return void 0;
  const record = item;
  for (const key of keys) {
    const value = record[key];
    const n = typeof value === "string" ? Number(value) : value;
    if (typeof n === "number" && Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return void 0;
}
function rateLimited(base, account, header, body) {
  const seconds = retryAfterSeconds(header) ?? DEFAULT_RATE_LIMIT_PAUSE_S;
  const key = `${base}|${createHash2("sha256").update(account.token ?? "").digest("hex").slice(0, 16)}`;
  rateLimitUntil.set(key, Date.now() + seconds * 1e3);
  return new UpstreamError(
    `Tabbit 返回 429（请求过于频繁），已暂停 ${seconds} 秒；请稍后再试。${body ? `上游信息：${body.slice(0, 120)}` : ""}`,
    { status: 429, code: "RATE_LIMIT" }
  );
}
function retryAfterSeconds(header) {
  if (!header) return void 0;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return n > 0 ? n : void 0;
  }
  const at = Date.parse(trimmed);
  if (!Number.isNaN(at)) {
    const s = Math.ceil((at - Date.now()) / 1e3);
    return s > 0 ? s : void 0;
  }
  return void 0;
}
function assertNotRateLimited(base, account) {
  const key = `${base}|${createHash2("sha256").update(account.token ?? "").digest("hex").slice(0, 16)}`;
  const until = rateLimitUntil.get(key);
  if (until === void 0) return;
  const left = Math.ceil((until - Date.now()) / 1e3);
  if (left <= 0) {
    rateLimitUntil.delete(key);
    return;
  }
  throw new UpstreamError(
    `Tabbit 限流冷却中，还需等待约 ${left} 秒（上次 429 后本地暂停，不会自动重发）。`,
    { status: 429, code: "RATE_LIMIT" }
  );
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
  await throttleRequest2(base);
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
    throw new UpstreamError(`Tabbit 建会话返回 ${response.status}：${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  const data = await response.json();
  const roomId = data?.chat_session_id;
  if (!roomId) throw new UpstreamError("Tabbit 建会话失败：上游未返回 chat_session_id", { code: "UPSTREAM_ERROR" });
  const initResponse = await fetch(`${base}/session/${roomId}`, {
    method: "GET",
    headers: headersFor2(base, account, {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      Referer: `${base}/newtab`
    }),
    signal
  });
  await initResponse.body?.cancel();
  if (initResponse.status === 429) {
    throw rateLimited(base, account, initResponse.headers.get("Retry-After"), "");
  }
  if (!initResponse.ok) {
    throw new UpstreamError(`Tabbit 会话初始化返回 ${initResponse.status}`, {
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
  const { account, roomId, prompt, model, reasoningEffort } = options;
  const base = baseFor(account);
  const payload = {
    chat_session_id: roomId,
    message_id: null,
    content: prompt,
    selected_model: model,
    ...reasoningEffort === void 0 ? {} : { reasoning_effort: reasoningEffort },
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
  assertNotRateLimited(base, account);
  const response = await fetch(`${base}${PATH_V1_COMPLETION}`, {
    method: "POST",
    headers: chatHeaders(base, account, roomId),
    body: JSON.stringify(payload),
    signal
  });
  if (response.status === 429) {
    throw rateLimited(base, account, response.headers.get("Retry-After"), await response.text());
  }
  if (!response.ok) {
    const text = await response.text();
    throw new UpstreamError(`Tabbit 对话返回 ${response.status}：${text.slice(0, 200)}`, {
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
    } else if (frame.event === "thinking") {
      const reasoning = typeof data.reasoning_content === "string" ? data.reasoning_content : typeof data.content === "string" ? data.content : "";
      if (reasoning) yield { type: "reasoning", text: reasoning };
    } else if (frame.event === "message_finish" || frame.event === "finish") {
      yield { type: "finish", reason: "stop" };
    } else if (frame.event === "error") {
      const message = typeof data.message === "string" ? data.message : "Tabbit 上游返回错误";
      yield { type: "error", message };
      return;
    }
  }
}
async function* streamChatV3(options, signal) {
  const { account, roomId, prompt, model, reasoningEffort } = options;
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
      ...reasoningEffort === void 0 ? {} : { reasoning_effort: reasoningEffort },
      references: [],
      metadatas: { html_content: `<p>${escapeHtml(prompt)}</p>` },
      page_info_list: [],
      is_mobile: false,
      agent_mode: false
    }
  };
  assertNotRateLimited(base, account);
  const runResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/runs`, {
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
    throw rateLimited(base, account, runResponse.headers.get("Retry-After"), await runResponse.text());
  }
  if (!runResponse.ok && runResponse.status !== 409) {
    const text = await runResponse.text();
    throw new UpstreamError(`Tabbit PRO 运行创建失败 ${runResponse.status}：${text.slice(0, 200)}`, {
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
    throw new UpstreamError(`Tabbit PRO 事件流返回 ${joinResponse.status}：${text.slice(0, 200)}`, {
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
      const message = typeof data.message === "string" ? data.message : "Tabbit PRO 上游返回错误";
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

// src/adapter.ts
var ROUTE_LABELS = {
  "lingxi-cn": "WPS 灵犀（国内版）",
  "lingxi-global": "MuseWork（WPS 灵犀国际版）",
  tabbit: "Tabbit 浏览器"
};
var COMPACTION_MARKER = "acting as a compaction engine";
function inputChars(options) {
  const messages = options.messages ?? [];
  const condensed = messages.length > 0 ? messages.slice(0, -1) : messages;
  let total = options.system?.length ?? 0;
  for (const raw of condensed) {
    if (!raw || typeof raw !== "object") continue;
    const content = flattenContent(raw.content);
    total += content.length;
  }
  return total;
}
function capSummary(text, inputChars2) {
  const FRAME_CHARS = 341;
  const budgetChars = inputChars2 - FRAME_CHARS;
  if (budgetChars <= 0) {
    return text.replace(/\s+/g, " ").slice(0, 1).trim();
  }
  if (text.length <= budgetChars) return text;
  const cut = text.slice(0, budgetChars);
  const lastBreak = cut.lastIndexOf("\n");
  const kept = lastBreak > 0 ? cut.slice(0, lastBreak) : cut;
  const result = kept.trimEnd();
  if (result.length > 0) return result;
  const lastSpace = cut.lastIndexOf(" ");
  const fallback = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  return fallback.trimEnd() || text.slice(0, 1);
}
function isCompactionCall(options) {
  const probe = `${options.system ?? ""} ${JSON.stringify(options.messages ?? [])}`;
  return probe.includes(COMPACTION_MARKER);
}
var COMPACT_INSTRUCTION = "Summarize the conversation above as terse Markdown bullet points. Keep only: what was asked, what was changed, and what is next. No preamble, no headings, no explanations, no filler. If nothing happened, reply with the single word: (none)";
var DEFAULT_TABBIT_CONTEXT_WINDOW = 131072;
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
    throw new UpstreamError(`${ROUTE_LABELS[route]} 尚未登录：请在插件面板中粘贴账号凭据`, {
      code: "MISSING_CREDENTIAL"
    });
  }
  return account;
}
async function* streamLingxi(route, store, options) {
  const account = await requireAccount(store, route);
  const global = route === "lingxi-global";
  const defaults = route === "lingxi-cn" ? LINGXI_CN_BASES : LINGXI_GLOBAL_BASES;
  const bases = basesFor(account, defaults);
  const base = await resolveBase(account, bases, options.signal, global);
  let messages = toPromptMessages(options);
  if (isCompactionCall(options)) {
    messages = [...messages.slice(0, -1), { role: "user", content: COMPACT_INSTRUCTION }];
  }
  const prompt = messages.map((message) => message.content).join("\n\n");
  const cacheKey = `${route}:${account.sid}`;
  let sessionId = readCachedSession(cacheKey);
  if (!sessionId) {
    sessionId = await createSession(
      account,
      base,
      options.signal,
      global,
      options.model,
      options.reasoningEffort
    );
    writeCachedSession(cacheKey, sessionId);
  }
  const run = await createRun(
    account,
    base,
    sessionId,
    options.model,
    prompt,
    options.signal,
    global,
    options.reasoningEffort
  );
  const emitter = createBlockEmitter();
  let finished = false;
  const compacting = isCompactionCall(options);
  const summaryBudget = compacting ? inputChars(options) : void 0;
  let summary = "";
  try {
    for await (const event of streamChat({
      account,
      base,
      sessionId,
      runId: run.runId,
      model: options.model,
      messages,
      reasoningEffort: options.reasoningEffort
    }, options.signal, global)) {
      if (event.type === "text") {
        if (compacting) summary += event.text;
        else yield* emitter.emitText(event.text);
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
        if (compacting) {
          const capped = capSummary(summary, summaryBudget ?? 0);
          if (capped.length > 0) yield* emitter.emitText(capped);
        }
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
  const source = isCompactionCall(options) ? { ...options, messages: (options.messages ?? []).slice(0, -1).concat([{ role: "user", content: COMPACT_INSTRUCTION }]) } : options;
  const prompt = trimPrompt(toSinglePrompt(source), TABBIT_MAX_PROMPT_CHARS);
  const cacheKey = `tabbit:${account.token}`;
  let roomId = readCachedSession(cacheKey);
  if (!roomId) {
    roomId = await createRoom(account, options.signal);
    writeCachedSession(cacheKey, roomId);
  }
  const emitter = createBlockEmitter();
  const events = isPremiumTabbitModel(options.model) ? streamChatV3(
    { account, roomId, prompt, model: options.model, reasoningEffort: options.reasoningEffort },
    options.signal
  ) : streamChatV1(
    { account, roomId, prompt, model: options.model, reasoningEffort: options.reasoningEffort },
    options.signal
  );
  const compacting = isCompactionCall(options);
  const summaryBudget = compacting ? inputChars(options) : void 0;
  let summary = "";
  try {
    for await (const event of events) {
      if (event.type === "text") {
        if (compacting) summary += event.text;
        else yield* emitter.emitText(event.text);
      } else if (event.type === "reasoning") {
        yield* emitter.emitReasoning(event.text);
      } else if (event.type === "finish") {
        if (compacting) {
          const capped = capSummary(summary, summaryBudget ?? 0);
          if (capped.length > 0) yield* emitter.emitText(capped);
        }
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
      let models;
      try {
        models = await listRouteModels(route, store);
      } catch {
        models = await store.read(route) ? [] : [...fallbackFor(route)];
      }
      const seen = /* @__PURE__ */ new Set();
      const out = [];
      for (const model of models) {
        if (!model.id || seen.has(model.id)) continue;
        seen.add(model.id);
        const levels = model.thinkingLevels;
        out.push({
          provider,
          id: model.id,
          name: model.name || model.id,
          ...model.description === void 0 ? {} : { description: model.description },
          ...levels && levels.length > 0 ? {
            reasoning: {
              efforts: levels.map((level) => ({
                id: level,
                name: level.charAt(0).toUpperCase() + level.slice(1)
              })),
              ...model.defaultThinkingLevel === void 0 ? {} : { defaultEffort: model.defaultThinkingLevel }
            }
          } : {}
        });
      }
      return out;
    },
    async resolveModel(provider, model, _signal) {
      const entry = await findRouteModel(route, store, model);
      const configured = entry?.contextWindow;
      const contextWindow = typeof configured === "number" && Number.isInteger(configured) && configured > 0 ? configured : DEFAULT_TABBIT_CONTEXT_WINDOW;
      const maxTokens = entry?.maxTokens;
      return {
        provider,
        id: model,
        name: entry?.name || model,
        ...entry?.description === void 0 ? {} : { description: entry.description },
        ...contextWindow !== void 0 ? { context: { contextWindow } } : {},
        ...reasoningFor(route, entry),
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
function fallbackFor(route) {
  if (route === "tabbit") return TABBIT_FALLBACK_MODELS;
  if (route === "lingxi-global") return LINGXI_GLOBAL_FALLBACK_MODELS;
  return LINGXI_FALLBACK_MODELS;
}
function reasoningFor(route, entry) {
  const levels = entry?.thinkingLevels;
  if (!levels || levels.length === 0) return {};
  return {
    reasoning: {
      efforts: levels.map((level) => ({
        id: level,
        name: level.charAt(0).toUpperCase() + level.slice(1)
      })),
      ...entry?.defaultThinkingLevel === void 0 ? {} : { defaultEffort: entry.defaultThinkingLevel }
    }
  };
}
async function findRouteModel(route, store, model) {
  const fallback = fallbackFor(route);
  let models = [];
  try {
    models = await listRouteModels(route, store);
  } catch {
    models = [];
  }
  const entry = models.find((item) => item.id === model);
  if (entry) return entry;
  return fallback.find((item) => item.id === model);
}
async function listRouteModels(route, store) {
  const account = await store.read(route);
  const fallback = fallbackFor(route);
  if (!account) {
    return [...fallback];
  }
  const live = route === "tabbit" ? await listModels2(account) : await listModels(
    account,
    basesFor(account, route === "lingxi-cn" ? LINGXI_CN_BASES : LINGXI_GLOBAL_BASES),
    route === "lingxi-global"
  );
  return mergeCatalogs(fallback, live);
}
function mergeCatalogs(fallback, live) {
  const merged = new Map(fallback.map((model) => [model.id, { ...model }]));
  for (const model of live) {
    const known = merged.get(model.id);
    merged.set(model.id, known ? { ...known, ...model } : { ...model });
  }
  return [...merged.values()];
}

// src/login/session.ts
import { randomUUID as randomUUID3 } from "node:crypto";

// src/login/browser.ts
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
var WINDOWS_BROWSER_PATHS = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
  "C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe"
];
var UNIX_BROWSER_PATHS = [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/microsoft-edge",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium"
];
function fileExists(filePath) {
  try {
    return existsSync(filePath);
  } catch {
    return false;
  }
}
function findBrowser() {
  const override = (process.env.DSH_LINGXI_BROWSER ?? process.env.LINGXI_BROWSER ?? "").trim();
  if (override && fileExists(override)) {
    return { path: override, name: "自定义浏览器" };
  }
  const localAppData = process.env.LOCALAPPDATA ?? "";
  const candidates = [];
  if (localAppData) {
    candidates.push(
      join(localAppData, "Google", "Chrome", "Application", "chrome.exe"),
      join(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"),
      join(localAppData, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
    );
  }
  candidates.push(...WINDOWS_BROWSER_PATHS);
  candidates.push(...UNIX_BROWSER_PATHS);
  for (const candidate of candidates) {
    if (!fileExists(candidate)) continue;
    const label = candidate.toLowerCase();
    const name2 = label.includes("edge") ? "Microsoft Edge" : label.includes("brave") ? "Brave" : "Google Chrome";
    return { path: candidate, name: name2 };
  }
  return void 0;
}
async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => {
        if (port > 0) resolve(port);
        else reject(new Error("没有可用端口"));
      });
    });
  });
}
function profileDirFor(route) {
  const home = process.env.DSH_HOME?.trim() || join(homedir(), ".dsh");
  const base = join(home, "plugin-data", "dsh-lingxi-tabbit-models", "browser-profile", route);
  try {
    mkdirSync(base, { recursive: true });
    return base;
  } catch {
    const fallback = join(tmpdir(), "dsh-lingxi-tabbit-models", route);
    mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}
async function launchBrowser(options) {
  const logPath = join(options.profileDir, "launch.log");
  const log = createWriteStream(logPath, { flags: "a" });
  const args = [
    `--remote-debugging-port=${options.port}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${options.profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-sync",
    "--disable-features=Translate",
    options.url
  ];
  const child = spawn(options.browser.path, args, {
    detached: true,
    stdio: ["ignore", log.fd, log.fd],
    windowsHide: false
  });
  child.unref();
  log.write(`
=== launch ${(/* @__PURE__ */ new Date()).toISOString()} ${options.browser.path} ${args.join(" ")}
`);
  return {
    process: child,
    port: options.port,
    profileDir: options.profileDir,
    logPath,
    name: options.browser.name
  };
}
function closeBrowser(launched) {
  if (!launched) return;
  const pid = launched.process.pid;
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/T", "/F", "/PID", String(pid)], { stdio: "ignore", windowsHide: true }).unref();
    } else {
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        launched.process.kill("SIGTERM");
      }
    }
  } catch {
  }
}
async function listTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(3e3)
  });
  if (!response.ok) throw new Error(`CDP /json/list 返回 ${response.status}`);
  const data = await response.json();
  return Array.isArray(data) ? data : [];
}
async function browserVersion(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
    signal: AbortSignal.timeout(3e3)
  });
  if (!response.ok) throw new Error(`CDP /json/version 返回 ${response.status}`);
  return await response.json();
}
async function waitForDevTools(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await browserVersion(port);
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  return false;
}
async function cdpCommand(wsUrl, method, timeoutMs = 1e4, params) {
  const socket = new WebSocket(wsUrl);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("CDP 连接超时")), 8e3);
      socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      socket.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new Error("CDP 连接失败"));
      }, { once: true });
    });
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("CDP 读取超时")), timeoutMs);
      socket.addEventListener("message", (event) => {
        const raw = typeof event.data === "string" ? event.data : String(event.data);
        let frame;
        try {
          frame = JSON.parse(raw);
        } catch {
          return;
        }
        if (frame.id !== 1) return;
        clearTimeout(timer);
        if (frame.error) reject(new Error(frame.error.message ?? "CDP 调用失败"));
        else resolve(frame.result ?? {});
      });
      socket.send(JSON.stringify({ id: 1, method, ...params === void 0 ? {} : { params } }));
    });
  } finally {
    try {
      socket.close();
    } catch {
    }
  }
}
async function readCookies(port, urlHints) {
  let targets = [];
  try {
    targets = await listTargets(port);
  } catch {
    targets = [];
  }
  const pages = targets.filter((target) => target.type === "page" && target.webSocketDebuggerUrl);
  const preferred = pages.find((target) => urlHints.some((hint) => (target.url ?? "").includes(hint))) ?? pages[0];
  if (preferred?.webSocketDebuggerUrl) {
    try {
      const result2 = await cdpCommand(preferred.webSocketDebuggerUrl, "Network.getAllCookies");
      const cookies2 = result2.cookies;
      if (Array.isArray(cookies2)) return cookies2;
    } catch {
    }
  }
  const version = await browserVersion(port);
  if (!version.webSocketDebuggerUrl) throw new Error("浏览器没有暴露 DevTools 调试端点");
  const result = await cdpCommand(version.webSocketDebuggerUrl, "Storage.getCookies");
  const cookies = result.cookies;
  if (!Array.isArray(cookies)) throw new Error("读取 Cookie 失败");
  return cookies;
}
async function readLocalStorage(port, urlHints, key) {
  let targets = [];
  try {
    targets = await listTargets(port);
  } catch {
    return void 0;
  }
  const page = targets.find((target) => target.type === "page" && target.webSocketDebuggerUrl);
  const candidates = page ? [page] : targets.filter((target) => target.webSocketDebuggerUrl);
  for (const target of candidates) {
    try {
      const result = await cdpCommand(target.webSocketDebuggerUrl, "Runtime.evaluate", 1e4, {
        expression: "localStorage.getItem(" + JSON.stringify(key) + ")",
        returnByValue: true
      });
      const value = result.result?.value;
      if (typeof value === "string" && value.length > 0) return value;
    } catch {
    }
  }
  return void 0;
}

// src/login/tabbit.ts
import { spawn as spawn2 } from "node:child_process";
import { existsSync as existsSync2, readdirSync, readFileSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join2 } from "node:path";
function readJsonFile(filePath) {
  try {
    if (!existsSync2(filePath)) return void 0;
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : void 0;
  } catch {
    return void 0;
  }
}
function findTabbitCli() {
  const localAppData = process.env.LOCALAPPDATA ?? "";
  const home = homedir2();
  const candidates = [];
  if (localAppData) {
    candidates.push(join2(localAppData, "Tabbit", "LocalAgent", "bin", "tabbit-cli.exe"));
    const instancesDir = join2(localAppData, "Tabbit", "LocalAgent", "instances");
    try {
      for (const entry of readdirSync(instancesDir)) {
        const record = readJsonFile(join2(instancesDir, entry));
        const cliPath = record?.cliPath;
        if (typeof cliPath === "string" && cliPath) candidates.push(cliPath);
      }
      const launcherTarget = readJsonFile(join2(localAppData, "Tabbit", "LocalAgent", "bin", "launcher-target.json"));
      const targetPath = launcherTarget?.cliPath;
      if (typeof targetPath === "string" && targetPath) candidates.push(targetPath);
    } catch {
    }
  }
  candidates.push(
    join2(home, "Library", "Application Support", "Tabbit", "LocalAgent", "bin", "tabbit-cli"),
    "/Applications/Tabbit Browser.app/Contents/MacOS/tabbit-cli"
  );
  for (const candidate of candidates) {
    try {
      if (!existsSync2(candidate)) continue;
      if (!cliMatchesBrowser(candidate)) continue;
      return { path: candidate, source: candidate };
    } catch {
    }
  }
  return void 0;
}
function cliMatchesBrowser(cliPath) {
  const match = /[\\/](?:Tabbit ?Browser|Application)[\\/](\d+\.\d+\.\d+\.\d+)/i.exec(cliPath);
  if (!match) return true;
  const release = match[1];
  const appDirs = [
    process.env.LOCALAPPDATA ? join2(process.env.LOCALAPPDATA, "Tabbit Browser", "Application") : "",
    "D:\\Tabbit Browser\\Application"
  ];
  for (const dir of appDirs) {
    if (!dir) continue;
    try {
      if (!existsSync2(dir)) continue;
      if (readdirSync(dir).some((entry) => entry === release)) return true;
    } catch {
    }
  }
  return false;
}
async function runCli(cli, args, stdin, timeoutMs) {
  return await new Promise((resolve, reject) => {
    const child = spawn2(cli.path, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("Tabbit 命令执行超时"));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && !stdout.trim()) {
        reject(new Error(stderr.trim() || `Tabbit 命令退出码 ${code}`));
        return;
      }
      resolve(stdout);
    });
    child.stdin.end(stdin);
  });
}
function parsePayload(stdout) {
  const lines = stdout.split(/\r?\n/).filter((line) => line.trim().startsWith("{"));
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index]);
    } catch {
    }
  }
  throw new Error("Tabbit 返回内容无法解析");
}
async function tabbitRoundTrip(cli, task, options) {
  const timeoutMs = options.timeoutMs ?? 9e4;
  const host = options.url ? new URL(options.url).host : "";
  const code = `
const key = '__dshLingxiLogin'
globalThis[key] = globalThis[key] || { error: null }
const state = globalThis[key]
const target = ${JSON.stringify(options.url ?? "")}
const host = ${JSON.stringify(host)}
const domains = ${JSON.stringify((options.domains ?? []).map((value2) => value2.toLowerCase()))}
let opened = false
if (target) {
  try {
    const pages = await context.pages()
    let found = pages.find((item) => host && (item.url() || '').includes(host))
    if (!found) {
      found = await context.newPage()
      await found.goto(target, { waitUntil: 'domcontentloaded', timeout: 45000 })
    }
    opened = true
  } catch (error) {
    state.error = String(error && error.message ? error.message : error)
  }
}
let cookies = []
let currentUrl = ''
try {
  const all = await context.cookies()
  cookies = domains.length
    ? all.filter((cookie) => domains.some((fragment) => (cookie.domain || '').toLowerCase().includes(fragment)))
    : all
  const pages = await context.pages()
  const targetPage = pages.find((item) => host && (item.url() || '').includes(host))
  currentUrl = targetPage ? targetPage.url() : ''
  const storage = {}
  if (targetPage) {
    for (const key of ${JSON.stringify(options.storageKeys ?? [])}) {
      try {
        const value = await targetPage.evaluate((name) => localStorage.getItem(name), key)
        if (typeof value === 'string' && value.length > 0) storage[key] = value
      } catch (error) {
        state.error = String(error && error.message ? error.message : error)
      }
    }
  }
} catch (error) {
  state.error = String(error && error.message ? error.message : error)
}
return {
  opened,
  error: state.error || null,
  url: currentUrl,
  cookies: cookies.map((cookie) => ({ name: cookie.name, value: cookie.value, domain: cookie.domain })),
}
`;
  const stdout = await runCli(
    cli,
    ["nodejs", "--task", task, "--request-id", options.requestId, "--timeout-ms", String(timeoutMs)],
    code,
    timeoutMs + 15e3
  );
  const payload = parsePayload(stdout);
  const result = payload.result;
  if (!result || typeof result !== "object") {
    throw new Error(`Tabbit 执行失败：${JSON.stringify(payload).slice(0, 200)}`);
  }
  const status = typeof result.status === "string" ? result.status : void 0;
  if (status && status !== "succeeded") {
    throw new Error(`Tabbit 执行失败（${status}）：${JSON.stringify(result).slice(0, 200)}`);
  }
  const value = result.value ?? {};
  return {
    opened: Boolean(value.opened),
    cookies: Array.isArray(value.cookies) ? value.cookies : [],
    storage: value.storage ?? {},
    url: typeof value.url === "string" ? value.url : void 0,
    error: typeof value.error === "string" ? value.error : void 0
  };
}
async function finishTabbitTask(cli, task) {
  try {
    await runCli(cli, ["finish", "--task", task, "--discard"], "", 3e4);
  } catch {
  }
}

// src/login/session.ts
var LOGIN_SPECS = {
  "lingxi-cn": {
    url: "https://lingxi.kdocs.cn/",
    domains: ["kdocs.cn", "wps.cn", "wps.com"],
    names: ["wps_sid", "wpsua", "csrf", "uid"],
    required: "wps_sid",
    hint: "点「一键登录」会打开 WPS 灵犀官方登录页，登录成功后自动接入。"
  },
  "lingxi-global": {
    url: "https://museai.im/en-US/login",
    domains: ["museai.im"],
    names: ["musa_auth", "musa_uid"],
    required: "musa_auth",
    hint: "点「一键登录」会打开 MuseWork（WPS 灵犀国际版）官方登录页，登录成功后自动接入。"
  },
  tabbit: {
    // The domestic login page redirects to web.tabbit.ai when the request
    // comes from outside China, so both cookie domains must be accepted.
    url: "https://web.tabbit.com/login",
    domains: ["tabbit.com", "tabbit.ai"],
    names: ["token", "next-auth.session-token", "user_id", "device_id"],
    required: "token",
    hint: "点「一键登录」会打开 Tabbit 官方登录页，登录成功后自动接入（国内站与国际站自动识别）。"
  }
};
var SESSION_TTL_MS2 = 10 * 60 * 1e3;
var POLL_INTERVAL_MS = 2e3;
function pickCookies(cookies, spec) {
  const kept = /* @__PURE__ */ new Map();
  for (const cookie of cookies) {
    if (!cookie?.name || !cookie.value) continue;
    const domain = (cookie.domain ?? "").toLowerCase();
    if (!spec.domains.some((fragment) => domain.includes(fragment))) continue;
    if (!spec.names.includes(cookie.name)) continue;
    if (kept.has(cookie.name)) continue;
    kept.set(cookie.name, cookie);
  }
  return [...kept.values()];
}
function accountFromCookies(route, cookies) {
  const byName = new Map(cookies.map((cookie) => [cookie.name, cookie.value]));
  if (route === "tabbit") {
    const tokenCookie = cookies.find((cookie) => cookie.name === "token");
    const token = byName.get("token");
    if (!token) return void 0;
    const account2 = { token };
    const sessionToken = byName.get("next-auth.session-token");
    if (sessionToken) account2.sessionToken = sessionToken;
    const deviceId = byName.get("device_id");
    if (deviceId) account2.deviceId = deviceId;
    if ((tokenCookie?.domain ?? "").toLowerCase().includes("tabbit.ai")) {
      account2.baseUrl = TABBIT_INTL_BASE;
    }
    return account2;
  }
  if (route === "lingxi-global") {
    const raw = byName.get("musa_auth");
    if (!raw) return void 0;
    let token = raw;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed.access_token === "string" && parsed.access_token.length > 0) {
        token = parsed.access_token;
      }
    } catch {
    }
    const uid2 = byName.get("musa_uid");
    const account2 = { sid: token, cookie: "", accessToken: token, baseUrl: "https://museai.im" };
    account2.uid = uid2 && uid2.length > 0 ? uid2 : `musa-${token.slice(-8)}`;
    return account2;
  }
  const sid = byName.get("wps_sid");
  if (!sid) return void 0;
  const header = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
  const account = { sid, cookie: header };
  const uid = byName.get("uid");
  account.uid = uid && uid.length > 0 ? uid : `sid-${sid.slice(-8)}`;
  return account;
}
async function verifyAccount(route, account) {
  try {
    if (route === "tabbit") {
      const models = await listModels2(account);
      return Array.isArray(models);
    }
    const bases = route === "lingxi-global" ? LINGXI_GLOBAL_BASES : LINGXI_CN_BASES;
    const balance = await fetchBalance(account, bases, route === "lingxi-global");
    return balance !== void 0;
  } catch {
    return false;
  }
}
var LoginManager = class {
  /** The credential store the captured accounts are written to. */
  #store;
  /** The running sessions, by id. */
  #sessions = /* @__PURE__ */ new Map();
  /**
   * @param store - the credential store of the plugin.
   */
  constructor(store) {
    this.#store = store;
  }
  /**
   * Describe the login flow of one route.
   * @param route - the provider route.
   * @returns the static login description.
   */
  describe(route) {
    const spec = LOGIN_SPECS[route];
    return { route, url: spec.url, hint: spec.hint };
  }
  /**
   * Describe the login flow of every route.
   * @returns the login description of every route.
   */
  describeAll() {
    return Object.keys(LOGIN_SPECS).map((route) => this.describe(route));
  }
  /**
   * Start a login session for one route.
   * @param route - the provider route to authorise.
   * @param mode - the capture strategy the user asked for.
   * @returns the session view.
   */
  async start(route, mode = "auto") {
    this.#cancelForRouteImpl(route);
    const spec = LOGIN_SPECS[route];
    const now = Date.now();
    const session = {
      id: randomUUID3(),
      route,
      state: "starting",
      message: "正在准备登录窗口…",
      strategy: "manual",
      url: spec.url,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS2,
      canceled: false,
      task: `dsh-lingxi-login-${route}-${randomUUID3().slice(0, 8)}`,
      misses: 0,
      mode
    };
    this.#sessions.set(session.id, session);
    void this.#run(session);
    return this.#snapshot(session);
  }
  /**
   * Read one session.
   * @param id - the session id.
   * @returns the session view, when the session exists.
   */
  view(id) {
    const session = this.#sessions.get(id);
    return session ? this.#snapshot(session) : void 0;
  }
  /**
   * Read the newest session of one route.
   * @param route - the provider route.
   * @returns the session view, when a session exists.
   */
  viewForRoute(route) {
    let newest;
    for (const session of this.#sessions.values()) {
      if (session.route !== route) continue;
      if (!newest || session.createdAt > newest.createdAt) newest = session;
    }
    return newest ? this.#snapshot(newest) : void 0;
  }
  /**
   * Stop one session and close the browser window it opened.
   * @param id - the session id.
   */
  cancel(id) {
    const session = this.#sessions.get(id);
    if (!session) return;
    session.canceled = true;
    session.state = "canceled";
    session.message = "已取消登录。";
    this.#cleanup(session);
  }
  /**
   * Stop every running session.
   */
  dispose() {
    for (const session of this.#sessions.values()) {
      session.canceled = true;
      this.#cleanup(session);
    }
    this.#sessions.clear();
  }
  /**
   * Build the dashboard view of one session.
   * @param session - the session.
   * @returns the session view.
   */
  #snapshot(session) {
    return {
      id: session.id,
      route: session.route,
      state: session.state,
      message: session.message,
      strategy: session.strategy,
      url: session.url,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt
    };
  }
  /**
   * Stop the running sessions of one route.
   * @param route - the provider route.
   */
  #cancelForRouteImpl(route) {
    for (const session of this.#sessions.values()) {
      if (session.route !== route) continue;
      session.canceled = true;
      session.state = "canceled";
      this.#cleanup(session);
    }
  }
  /**
   * Close the browser window and the Tabbit task of one session.
   * @param session - the session.
   */
  #cleanup(session) {
    if (session.browser) {
      closeBrowser(session.browser);
      session.browser = void 0;
    }
    if (session.tabbit) {
      const cli = session.tabbit;
      const task = session.task;
      void finishTabbitTask(cli, task);
      session.tabbit = void 0;
    }
  }
  /**
   * Drive one session from start to finish.
   * @param session - the session to run.
   */
  async #run(session) {
    const spec = LOGIN_SPECS[session.route];
    try {
      if (session.mode !== "browser") {
        const finished = await this.#runTabbit(session, spec);
        if (finished || session.canceled) return;
        if (session.mode === "tabbit") {
          session.state = "error";
          session.message = "Tabbit 浏览器不可用，请改用「独立窗口登录」，或手动粘贴 Cookie。";
          this.#cleanup(session);
          return;
        }
      }
      if (!await this.#openBrowserWindow(session)) return;
      await this.#pollBrowser(session, spec);
    } catch (error) {
      if (session.canceled) return;
      session.state = "error";
      session.message = `登录失败：${error instanceof Error ? error.message : String(error)}`;
      this.#cleanup(session);
    }
  }
  /**
   * Capture the login state through the Tabbit browser.
   * @param session - the session to run.
   * @param spec - the login description of the route.
   * @returns whether the session finished (stored or stopped).
   */
  async #runTabbit(session, spec) {
    const cli = findTabbitCli();
    if (!cli) return false;
    session.tabbit = cli;
    session.strategy = "tabbit";
    session.state = "waiting";
    session.message = "正在检查 Tabbit 浏览器中的登录状态…";
    let cookies = [];
    try {
      const round = await tabbitRoundTrip(cli, session.task, {
        requestId: `${session.id}-reuse`,
        domains: spec.domains,
        storageKeys: session.route === "lingxi-global" ? ["musa_auth", "musa_uid"] : [],
        timeoutMs: 45e3
      });
      cookies = this.#capturedFromRound(session.route, round, spec);
    } catch {
      await finishTabbitTask(cli, session.task);
      session.tabbit = void 0;
      return false;
    }
    if (cookies.some((cookie) => cookie.name === spec.required)) {
      if (await this.#storeCaptured(session, cookies)) {
        this.#cleanup(session);
        return true;
      }
      session.message = "Tabbit 中的登录态已失效，请在浏览器里重新登录。";
    }
    session.state = "need_login";
    session.message = "正在 Tabbit 浏览器中打开官方登录页…";
    try {
      await tabbitRoundTrip(cli, session.task, {
        requestId: `${session.id}-open`,
        url: session.url,
        domains: spec.domains,
        storageKeys: session.route === "lingxi-global" ? ["musa_auth", "musa_uid"] : [],
        timeoutMs: 6e4
      });
    } catch {
      await finishTabbitTask(cli, session.task);
      session.tabbit = void 0;
      return false;
    }
    session.message = "已在 Tabbit 浏览器中打开登录页，请切到该标签页完成登录（每 2 秒自动检测）。";
    const finished = await this.#pollTabbit(session, spec);
    if (finished) {
      this.#cleanup(session);
      return true;
    }
    await finishTabbitTask(cli, session.task);
    session.tabbit = void 0;
    return false;
  }
  /**
   * Build the captured entries of one round trip.
   *
   * The international build keeps its session in localStorage, so its round
   * trips report storage entries instead of usable cookies.
   * @param route - the provider route.
   * @param round - the round trip outcome.
   * @param spec - the login description of the route.
   * @returns the captured entries.
   */
  #capturedFromRound(route, round, spec) {
    if (route !== "lingxi-global") return pickCookies(round.cookies, spec);
    const out = [];
    for (const [name2, value] of Object.entries(round.storage ?? {})) {
      if (typeof value === "string" && value.length > 0) {
        out.push({ name: name2, value, domain: ".museai.im" });
      }
    }
    return out;
  }
  /**
   * Read the international MuseWork login state.
   *
   * The international build keeps its session in the `musa_auth`
   * localStorage entry instead of a cookie, so the cookie jar of the login
   * window carries nothing usable.
   * @param port - the DevTools port.
   * @returns the captured entries.
   */
  async #readGlobalState(port) {
    const out = [];
    const auth = await readLocalStorage(port, ["museai.im"], "musa_auth");
    if (auth) out.push({ name: "musa_auth", value: auth, domain: ".museai.im" });
    const uid = await readLocalStorage(port, ["museai.im"], "musa_uid");
    if (uid) out.push({ name: "musa_uid", value: uid, domain: ".museai.im" });
    return out;
  }
  /**
   * Poll the Tabbit browser until the login state is captured.
   * @param session - the session to run.
   * @param spec - the login description of the route.
   * @returns whether the session finished.
   */
  async #pollTabbit(session, spec) {
    const cli = session.tabbit;
    if (!cli) return false;
    while (!session.canceled) {
      if (Date.now() > session.expiresAt) {
        session.state = "timeout";
        session.message = "等待超时（10 分钟），已关闭登录页面，请重试。";
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (session.canceled) return true;
      try {
        const round = await tabbitRoundTrip(cli, session.task, {
          requestId: `${session.id}-poll-${Date.now()}`,
          domains: spec.domains,
          storageKeys: session.route === "lingxi-global" ? ["musa_auth", "musa_uid"] : [],
          timeoutMs: 45e3
        });
        const cookies = this.#capturedFromRound(session.route, round, spec);
        if (!cookies.some((cookie) => cookie.name === spec.required)) {
          session.state = "need_login";
          session.misses = 0;
          continue;
        }
        session.state = "waiting";
        session.message = "已检测到登录状态，正在校验…";
        if (await this.#storeCaptured(session, cookies)) return true;
        session.state = "need_login";
        session.message = "抓到的登录态已失效，请在浏览器里重新登录。";
      } catch {
        session.misses += 1;
        if (session.misses >= 3) return false;
      }
    }
    return true;
  }
  /**
   * Open the login page in a controlled browser window.
   * @param session - the session to run.
   * @returns whether the window is ready.
   */
  async #openBrowserWindow(session) {
    const browser = findBrowser();
    if (!browser) {
      session.state = "error";
      session.message = "没有找到 Chrome / Edge 浏览器，请先安装其一，或使用下方的手动粘贴方式。";
      return false;
    }
    session.strategy = "browser";
    session.state = "waiting";
    session.message = `正在打开 ${browser.name} 登录窗口…`;
    const port = await freePort();
    const profileDir = profileDirFor(session.route);
    session.browser = await launchBrowser({
      browser,
      url: session.url,
      profileDir,
      port
    });
    const ready = await waitForDevTools(port, 2e4);
    if (!ready) {
      session.state = "closed";
      session.message = `浏览器启动失败或已被关闭，详情见 ${session.browser.logPath}`;
      this.#cleanup(session);
      return false;
    }
    session.message = `已打开 ${browser.name} 窗口，请在该窗口登录；每 2 秒自动检测一次登录状态。`;
    return true;
  }
  /**
   * Poll the browser window until the login state is captured.
   * @param session - the session to run.
   * @param spec - the login description of the route.
   */
  async #pollBrowser(session, spec) {
    const browser = session.browser;
    if (!browser) return;
    while (!session.canceled) {
      if (Date.now() > session.expiresAt) {
        session.state = "timeout";
        session.message = "等待超时（10 分钟），已关闭浏览器窗口，请重试。";
        this.#cleanup(session);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (session.canceled) return;
      try {
        const cookies = session.route === "lingxi-global" ? await this.#readGlobalState(browser.port) : pickCookies(await readCookies(browser.port, spec.domains), spec);
        const required = cookies.find((cookie) => cookie.name === spec.required);
        if (!required) {
          session.state = "need_login";
          session.misses = 0;
          continue;
        }
        session.state = "waiting";
        session.message = "已检测到登录状态，正在校验…";
        const finished = await this.#storeCaptured(session, cookies);
        if (finished) {
          this.#cleanup(session);
          return;
        }
        session.state = "need_login";
        session.message = "抓到的登录态已失效，请在浏览器窗口里重新登录。";
      } catch {
        session.misses += 1;
        if (session.misses >= 3) {
          session.state = "closed";
          session.message = `浏览器窗口已关闭，详情见 ${browser.logPath}`;
          this.#cleanup(session);
          return;
        }
      }
    }
  }
  /**
   * Verify and store one captured login state.
   * @param session - the session that captured the cookies.
   * @param cookies - the captured cookies.
   * @returns whether the credentials were stored.
   */
  async #storeCaptured(session, cookies) {
    const account = accountFromCookies(session.route, cookies);
    if (!account) return false;
    const valid = await verifyAccount(session.route, account);
    if (!valid) return false;
    await this.#store.write(session.route, account);
    session.state = "done";
    session.message = "授权成功，已保存凭据。";
    return true;
  }
};

// src/routes.ts
import { randomUUID as randomUUID4 } from "node:crypto";

// src/checkin.ts
async function upstreamJson(base, path, headers, init) {
  const response = await fetch(`${base}${path}`, {
    method: init?.method ?? "GET",
    headers: { ...headers, "Content-Type": "application/json", Accept: "application/json" },
    body: init?.body === void 0 ? void 0 : JSON.stringify(init.body)
  });
  const text = await response.text();
  if (!response.ok) {
    throw new UpstreamError(`上游 ${path} 返回 ${response.status}：${text.slice(0, 160)}`, {
      status: response.status,
      code: classifyStatus(response.status)
    });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new UpstreamError(`上游 ${path} 返回了非 JSON 内容`, { code: "UPSTREAM_ERROR" });
  }
}
async function domesticState(account) {
  const base = basesFor(account, LINGXI_CN_BASES)[0];
  const headers = { Cookie: cookieFor(account) };
  const tasks = await upstreamJson(
    base,
    "/api/public/v1/tasks",
    headers
  );
  const list = tasks?.data?.tasks ?? [];
  const out = [];
  for (const raw of list) {
    const key = typeof raw.task_key === "string" ? raw.task_key : "";
    if (!key) continue;
    const status = typeof raw.status === "string" ? raw.status : "";
    out.push({
      key,
      title: typeof raw.title === "string" ? raw.title : key,
      claimable: status === "claimable",
      claimed: status === "claimed",
      reward: typeof raw.reward_amount === "number" ? raw.reward_amount : void 0
    });
  }
  let balance;
  let unit = "智点";
  try {
    const credits = await upstreamJson(
      base,
      "/api/public/v1/credits/balance",
      headers
    );
    const live = credits?.data?.total_balance;
    if (typeof live === "number") balance = live;
  } catch {
  }
  const daily = out.find((task) => task.key === "daily_check_in");
  return {
    route: "lingxi-cn",
    supported: true,
    message: daily?.claimed === true ? "今日已签到" : "今日可签到",
    balance,
    unit,
    tasks: out,
    at: Date.now()
  };
}
async function domesticClaim(account) {
  const base = basesFor(account, LINGXI_CN_BASES)[0];
  const headers = { Cookie: cookieFor(account) };
  const result = await upstreamJson(
    base,
    "/api/public/v1/tasks/daily_check_in/claim",
    headers,
    { method: "POST" }
  );
  const reward = result?.data?.reward_amount;
  return { claimed: true, message: `签到成功，获得 ${reward ?? ""} 智点`.trim() };
}
async function globalState(account) {
  const base = basesFor(account, LINGXI_GLOBAL_BASES)[0];
  const headers = {};
  const bearer = account.accessToken?.trim();
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  const overview = await upstreamJson(base, "/api/v1/rewards-center/overview", headers);
  const tasks = await upstreamJson(
    base,
    "/api/v1/rewards-center/tasks",
    headers
  );
  const out = [];
  for (const raw of tasks?.data?.items ?? []) {
    const key = typeof raw.task_type === "string" ? raw.task_type : "";
    if (!key) continue;
    const status = typeof raw.status === "string" ? raw.status : "";
    const rewards = Array.isArray(raw.rewards) ? raw.rewards : [];
    const first = rewards[0];
    out.push({
      key,
      title: typeof raw.title_key === "string" ? raw.title_key : key,
      claimable: status === "claimable",
      claimed: status === "claimed",
      reward: typeof first?.credits === "number" ? first.credits : void 0
    });
  }
  let balance;
  try {
    const credits = await upstreamJson(
      base,
      "/api/v1/credits/balance",
      headers
    );
    balance = credits?.data?.[0]?.remaining_credits;
  } catch {
  }
  const checkinAvailable = overview?.data?.checkin?.available === true;
  return {
    route: "lingxi-global",
    supported: true,
    message: checkinAvailable ? "今日可签到" : "今日暂无可签到任务",
    balance,
    unit: "Credits",
    tasks: out,
    at: Date.now()
  };
}
function describeCheckInError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("ACCOUNT_BANNED") || message.includes("Account has been banned")) {
    return "上游把这个账号封禁了，请到官网申诉或换一个账号";
  }
  if (message.includes("credit_shortage") || message.includes("Not Enough Credits")) {
    return "上游余额不足，需要在官网充值或升级套餐";
  }
  return message;
}
async function readCheckInState(route, account) {
  if (route === "tabbit") {
    return {
      route,
      supported: false,
      message: "Tabbit 浏览器不消耗积分，没有签到",
      tasks: [],
      at: Date.now()
    };
  }
  if (route === "lingxi-global") return globalState(account);
  return domesticState(account);
}
async function claimCheckIn(route, account) {
  if (route === "tabbit") {
    const state2 = await readCheckInState(route, account);
    return { route, claimed: false, message: state2.message, state: state2 };
  }
  if (route === "lingxi-global") {
    const state2 = await globalState(account);
    const claimable = state2.tasks.filter((task) => task.claimable);
    return {
      route,
      claimed: false,
      message: claimable.length > 0 ? `有 ${claimable.length} 个可领取任务，需要在 museai.im 的奖励中心领取` : "今日暂无可领取的奖励",
      state: state2
    };
  }
  const claim = await domesticClaim(account);
  const state = await domesticState(account);
  return { route, claimed: claim.claimed, message: claim.message, state };
}

// src/selftest.ts
var SHORT_PROMPT = "Say exactly: hello world";
var REASONING_PROMPT = "What is 17*23? Think it through step by step.";
var COMPACTION_MARKER2 = "acting as a compaction engine";
async function step(name2, run) {
  const started = Date.now();
  try {
    const detail = await run();
    return { name: name2, ok: true, detail, ms: Date.now() - started };
  } catch (error) {
    const message = describeCheckInError(error);
    return { name: name2, ok: false, detail: message.slice(0, 300), ms: Date.now() - started };
  }
}
async function runSelfTest(route, store) {
  const adapter = createAdapter(route, store);
  const steps = [];
  const account = await store.read(route);
  steps.push(await step("账号", async () => {
    if (!account) throw new UpstreamError("尚未配置该路由的账号", { code: "MISSING_CREDENTIAL" });
    return "已配置";
  }));
  if (!account) {
    return { route, ok: false, steps, at: Date.now() };
  }
  steps.push(await step("额度", async () => {
    const state = await readCheckInState(route, account);
    if (!state.supported) return "该上游不消耗额度";
    return state.balance === void 0 ? state.message : `余额 ${state.balance} ${state.unit ?? ""}，${state.message}`;
  }));
  steps.push(await step("模型目录", async () => {
    const models2 = await listRouteModels(route, store);
    if (models2.length === 0) throw new UpstreamError("上游没有返回任何模型", { code: "UPSTREAM_ERROR" });
    return `${models2.length} 个模型`;
  }));
  const models = await listRouteModels(route, store).catch(() => []);
  const withLevels = models.find((entry) => (entry.thinkingLevels ?? []).length > 0);
  const model = withLevels?.id ?? models[0]?.id;
  if (!model) {
    steps.push(await step("对话", async () => {
      throw new UpstreamError("没有可用的模型", { code: "UPSTREAM_ERROR" });
    }));
    return { route, ok: false, steps, at: Date.now() };
  }
  steps.push(await step("对话", async () => {
    let text = "";
    for await (const chunk of adapter.stream({
      provider: route,
      model,
      messages: [{ role: "user", content: SHORT_PROMPT }]
    })) {
      if (chunk.type === "text-delta") text += chunk.text;
    }
    if (text.trim().length === 0) {
      throw new UpstreamError(
        "上游没有返回任何文本（常见原因：账号额度不足、被限流，或模型不可用）",
        { code: "UPSTREAM_ERROR" }
      );
    }
    return `返回「${text.trim().slice(0, 40)}」`;
  }));
  const info = await adapter.resolveModel(route, model);
  const efforts = info.reasoning?.efforts ?? [];
  steps.push({
    name: "测试模型",
    ok: true,
    detail: `${model}${withLevels === void 0 ? "（该目录没有带等级��模型）" : ""}`,
    ms: 0
  });
  if (efforts.length > 0) {
    steps.push(await step("思考等级", async () => {
      const level = efforts[0];
      let reasoning = 0;
      for await (const chunk of adapter.stream({
        provider: route,
        model,
        messages: [{ role: "user", content: REASONING_PROMPT }],
        reasoningEffort: level.id
      })) {
        if (chunk.type === "reasoning-delta") reasoning += chunk.text.length;
      }
      return `可选 ${efforts.map((item) => item.id).join("/")}，实测 ${level.id} 推理 ${reasoning} 字符`;
    }));
  } else {
    steps.push({ name: "思考等级", ok: true, detail: "该模型没有可选等级", ms: 0 });
  }
  steps.push(await step("上下文", async () => {
    const window = info.context?.contextWindow;
    if (typeof window !== "number" || window <= 0) {
      throw new UpstreamError("未声明 contextWindow，切换模型时会压缩失败", { code: "UPSTREAM_ERROR" });
    }
    return `窗口 ${window} token，预留 ${info.defaultMaxTokens ?? 0} token`;
  }));
  steps.push(await step("长对话", async () => {
    const filler = "x ".repeat(4e3);
    const messages = Array.from({ length: 20 }, (_, index) => ({ role: "user", content: `第 ${index} 轮：${filler}` }));
    messages.push({ role: "user", content: SHORT_PROMPT });
    let text = "";
    for await (const chunk of adapter.stream({ provider: route, model, messages })) {
      if (chunk.type === "text-delta") text += chunk.text;
    }
    if (text.trim().length === 0) {
      throw new UpstreamError("长对话没有返回任何文本（常见原因：账号额度不足或被限流）", { code: "UPSTREAM_ERROR" });
    }
    return `${messages.length} 条消息仍有回复`;
  }));
  steps.push(await step("切换模型压缩", async () => {
    const shadowed = "The user asked to fix the plugin and three defects were found. " + "The first one made every international request fail. ".repeat(3);
    const instruction = "You are now acting as a compaction engine for this AI coding assistant. Condense the conversation ABOVE into a structured checkpoint.";
    let summary = "";
    for await (const chunk of adapter.stream({
      provider: route,
      model,
      messages: [
        { role: "user", content: shadowed },
        { role: "user", content: instruction }
      ]
    })) {
      if (chunk.type === "text-delta") summary += chunk.text;
    }
    if (!summary.includes(COMPACTION_MARKER2)) {
    }
    const summaryTokens = Math.ceil(summary.length / 4);
    const shadowedTokens = Math.ceil(shadowed.length / 4);
    if (summaryTokens >= shadowedTokens) {
      throw new UpstreamError(
        `摘要 ${summaryTokens} token 不小于被压缩的 ${shadowedTokens} token，切换模型会失败`,
        { code: "UPSTREAM_ERROR" }
      );
    }
    return `摘要 ${summaryTokens} token < 被压缩 ${shadowedTokens} token`;
  }));
  return { route, ok: steps.every((item) => item.ok), steps, at: Date.now() };
}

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
    return { error: `unknown provider: ${candidate}（可用：${PROVIDER_ROUTES.join("、")}）` };
  }
  return { provider: "lingxi-cn", model };
}
async function handleLogin(req, res, login, route, rest) {
  const spec = LOGIN_SPECS[route];
  const sessionId = rest.startsWith("login/") ? decodeURIComponent(rest.slice("login/".length)) : void 0;
  if (req.method === "POST" && !sessionId) {
    const body = await readJsonBody(req);
    const requested = typeof body.mode === "string" ? body.mode : "auto";
    const mode = requested === "tabbit" || requested === "browser" ? requested : "auto";
    const session = await login.start(route, mode);
    sendJson(res, 200, { session, url: spec.url, hint: spec.hint });
    return;
  }
  if (req.method === "GET") {
    const session = sessionId ? login.view(sessionId) : login.viewForRoute(route);
    sendJson(res, 200, { session: session ?? null, url: spec.url, hint: spec.hint });
    return;
  }
  if (req.method === "DELETE") {
    if (sessionId) login.cancel(sessionId);
    else {
      const current = login.viewForRoute(route);
      if (current) login.cancel(current.id);
    }
    sendJson(res, 200, { cancelled: true });
    return;
  }
  sendJson(res, 405, { error: "method not allowed" });
}
function registerRoutes(ctx, store, login) {
  const disposers = [];
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/status`,
    handler: async (_req, res) => {
      const accounts = [];
      for (const route of PROVIDER_ROUTES) accounts.push(await describeAccount(route, store));
      sendJson(res, 200, { version: PLUGIN_VERSION, accounts, routes: PROVIDER_ROUTES });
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
    kind: "exact",
    path: `${API_BASE}/login-info`,
    handler: async (_req, res) => {
      sendJson(res, 200, { routes: login.describeAll() });
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "prefix",
    path: `${API_BASE}/accounts`,
    handler: async (req, res) => {
      const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
      const tail = pathname.slice(`${API_BASE}/accounts`.length).replace(/^\//, "");
      const segments = tail.split("/");
      const id = decodeURIComponent(segments[0] ?? "");
      const rest = segments.slice(1).join("/");
      const route = asRoute(id);
      if (!route) {
        sendJson(res, 404, { error: `unknown account: ${id}` });
        return;
      }
      if (rest === "login" || rest.startsWith("login/")) {
        await handleLogin(req, res, login, route, rest);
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
      for (const key of ["sid", "cookie", "uid", "deviceId", "baseUrl", "accessToken", "token", "sessionToken", "clientId", "userId"]) {
        const value = readString2(body, key);
        if (value !== void 0) merged[key] = value;
      }
      if (route === "tabbit") {
        const token = readString2(merged, "token");
        if (!token) {
          sendJson(res, 400, { error: "Tabbit 需要 token（浏览器 token cookie 的 JWT）" });
          return;
        }
      } else {
        const sid = readString2(merged, "sid");
        if (!sid && !readString2(merged, "cookie")) {
          sendJson(res, 400, { error: "WPS 灵犀需要 wps_sid（Cookie 中 wps_sid=... 的值）" });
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
      try {
        const models = await listRouteModels(route, store);
        sendJson(res, 200, { route, models });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        sendJson(res, 502, { error: message, route, models: [] });
      }
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/resolve-debug`,
    handler: async (req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const route = asRoute(url.searchParams.get("route") ?? "");
      const model = url.searchParams.get("model") ?? "";
      if (!route || !model) {
        sendJson(res, 400, { error: "route and model are required" });
        return;
      }
      const adapter = createRouteAdapter(route, store);
      const info = await adapter.resolveModel(route, model);
      sendJson(res, 200, { route, model, info });
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/v1/models`,
    handler: async (_req, res) => {
      const data = [];
      for (const route of PROVIDER_ROUTES) {
        let models;
        try {
          models = await listRouteModels(route, store);
        } catch {
          continue;
        }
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
      const id = `chatcmpl-${randomUUID4()}`;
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
    path: `${API_BASE}/checkin`,
    handler: async (req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const route = asRoute(url.searchParams.get("route") ?? "");
      if (!route) {
        sendJson(res, 400, { error: "route is required" });
        return;
      }
      const account = await store.read(route);
      if (!account) {
        sendJson(res, 400, { error: "该路由尚未配置账号" });
        return;
      }
      try {
        if (req.method === "POST") {
          const result = await claimCheckIn(route, account);
          sendJson(res, 200, result);
          return;
        }
        const state = await readCheckInState(route, account);
        sendJson(res, 200, state);
      } catch (error) {
        sendJson(res, 502, { error: describeCheckInError(error) });
      }
    }
  }));
  disposers.push(ctx.webServer.register({
    kind: "exact",
    path: `${API_BASE}/selftest`,
    handler: async (req, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const route = asRoute(url.searchParams.get("route") ?? "");
      if (!route) {
        sendJson(res, 400, { error: "route is required" });
        return;
      }
      try {
        const report = await runSelfTest(route, store);
        sendJson(res, 200, report);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        sendJson(res, 502, { error: message });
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
<title>灵犀 / Tabbit 模型</title>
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
<h1>灵犀 / Tabbit 模型</h1>
<p class="sub">点「一键登录」即可接入 WPS 灵犀（国内版）、MuseWork（WPS 灵犀国际版）与 Tabbit 内置模型。凭据只保存在本机。</p>
<div id="root"></div>
<script>
const BASE = ${JSON.stringify(API_BASE)};
const ROUTES = [
  { id: 'lingxi-cn', label: 'WPS 灵犀（国内版）', fields: ['sid', 'cookie', 'uid', 'deviceId', 'baseUrl'],
    hint: 'wps_sid：浏览器登录 lingxi.kdocs.cn 后，Cookie 中 wps_sid 的值；cookie：整条 Cookie 字符串（可选）。' },
  { id: 'lingxi-global', label: 'MuseWork（WPS 灵犀国际版）', fields: ['accessToken', 'uid', 'baseUrl'],
    hint: 'MuseWork（museai.im）登录后的 access_token（浏览器 localStorage 的 musa_auth 里的 access_token）；baseUrl 默认 https://museai.im。' },
  { id: 'tabbit', label: 'Tabbit 浏览器', fields: ['token', 'sessionToken', 'deviceId', 'clientId', 'baseUrl'],
    hint: 'token：web.tabbit.com（国际站 web.tabbit.ai）的 token Cookie（JWT）；sessionToken：next-auth.session-token。' },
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
    const status = el('div', { class: 'status', text: '读取中…' });
    const models = el('div', { class: 'models' });
    const row = el('div', { class: 'row' });
    const save = el('button', { text: '保存凭据' });
    const remove = el('button', { text: '删除凭据' });
    const refresh = el('button', { text: '刷新模型' });
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        const payload = {};
        for (const field of route.fields) if (inputs[field].value.trim()) payload[field] = inputs[field].value.trim();
        await call('/accounts/' + route.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        status.textContent = '已保存。';
        status.className = 'status ok';
      } catch (error) {
        status.textContent = '保存失败：' + error.message;
        status.className = 'status bad';
      } finally { save.disabled = false; }
    });
    remove.addEventListener('click', async () => {
      try {
        await call('/accounts/' + route.id, { method: 'DELETE' });
        status.textContent = '已删除。';
        status.className = 'status';
      } catch (error) {
        status.textContent = '删除失败：' + error.message;
        status.className = 'status bad';
      }
    });
    refresh.addEventListener('click', async () => {
      models.textContent = '读取模型中…';
      try {
        const data = await call('/models/' + route.id);
        models.textContent = '模型：' + data.models.map((m) => m.id).join('、');
      } catch (error) { models.textContent = '读取失败：' + error.message; }
    });
    row.appendChild(save); row.appendChild(remove); row.appendChild(refresh);
    section.appendChild(row); section.appendChild(status); section.appendChild(models);
    root.appendChild(section);
    call('/status').then((data) => {
      const entry = data.accounts.find((item) => item.id === route.id);
      status.textContent = entry && entry.configured ? '已配置凭据。' : '尚未配置凭据。';
      status.className = entry && entry.configured ? 'status ok' : 'status';
    }).catch((error) => { status.textContent = '状态读取失败：' + error.message; status.className = 'status bad'; });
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
    const login = new LoginManager(store);
    const handles = PROVIDER_ROUTES.map((route) => ctx.llm.registerAdapter([route], createAdapter(route, store)));
    const disposeRoutes = registerRoutes(ctx, store, login);
    return () => {
      disposeRoutes();
      login.dispose();
      for (const handle of handles) handle();
    };
  });
}
export {
  apply,
  inject,
  name
};
