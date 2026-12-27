/**
 * WPS Lingxi upstream client.
 *
 * The desktop client talks to Lingxi in three steps: open a cowork session,
 * claim one run per turn, then stream the chat completion. Sessions are reused,
 * runs are not.
 */

import { createHash, randomUUID } from 'node:crypto'
import { attribution } from '../attribution.ts'
import { UpstreamError, classifyStatus } from '../errors.ts'
import { readSse } from '../sse.ts'
import type { LingxiAccount, ModelEntry } from '../types.ts'

/** Domestic (lingxi.kdocs.cn / lingxi.wps.cn) endpoint paths. */
const LX_CN = {
  sessions: '/api/aioffice/v1/cowork/sessions',
  runs: '/api/public/v1/credits/runs',
  chat: '/api/public/v1/agent-runtime/chat/completions',
  plans: '/api/aioffice/v1/sessions/plans',
  balance: '/api/public/v1/credits/balance',
} as const

/**
 * International (museai.im) endpoint paths — a separate `/api/v1` REST surface
 * that does NOT use the domestic aioffice/public-v1 paths.
 */
const LX_GLOBAL = {
  sessions: '/api/v1/sessions',
  chat: '/api/v1/chat/completions',
  plans: '/api/v1/sessions/models',
  balance: '/api/v1/credits/balance',
  agents: '/api/v1/agents',
} as const

/** Pick the path set for a build. */
function pathsFor(global: boolean): typeof LX_CN {
  return global ? LX_GLOBAL : LX_CN
}

/**
 * Upper bound of the output budget the host reserves per request.
 *
 * The host subtracts this reservation from the context window before it
 * computes its compaction threshold, so a large value leaves no pressure
 * budget and every model switch fails to compact.
 */
export const MAX_RESERVED_OUTPUT_TOKENS = 8192

/**
 * Minimum spacing between two requests of the same upstream, in milliseconds.
 *
 * The MuseWork surface bans accounts that call it too often, so the plugin
 * keeps its own requests apart instead of letting a burst of checks trip the
 * upstream's rate limiter.
 */
export const MIN_REQUEST_INTERVAL_MS = 1200

/** The last request time of every upstream base, by base URL. */
const lastRequestAt = new Map<string, number>()

/**
 * Wait until the given upstream may be called again.
 * @param base - the upstream base URL.
 * @returns a promise that resolves when the call may go out.
 */
export async function throttleRequest(base: string): Promise<void> {
  const previous = lastRequestAt.get(base) ?? 0
  const wait = previous + MIN_REQUEST_INTERVAL_MS - Date.now()
  lastRequestAt.set(base, Date.now())
  if (wait <= 0) return
  await new Promise((resolve) => setTimeout(resolve, wait))
  lastRequestAt.set(base, Date.now())
}

/** True when a base URL points at the international MuseWork host. */
function isGlobalBase(base: string): boolean {
  return /^https?:\/\/[^/]*museai\.im(?:\/|$)/i.test(base)
}

/** Desktop client version the upstream expects. */
export const LINGXI_APP_VERSION = '1.3.36'
/** Client type the upstream expects. */
export const LINGXI_CLIENT_TYPE = 'lingxi_claw'
/** Client language the upstream expects. */
export const LINGXI_CLIENT_LANG = 'zh-CN'
/** Agent version the upstream expects. */
export const LINGXI_AGENT_VERSION = 2
/** Desktop-shaped user agent; the upstream rejects bare browser agents. */
export const LINGXI_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/144.0.7559.236 Electron/40.8.2 Safari/537.36 Lingxi Claw/1.3.36'

/** Default bases of the domestic build. */
export const LINGXI_CN_BASES: readonly string[] = ['https://lingxi.kdocs.cn', 'https://lingxi.wps.cn']
/** Default bases of the overseas build; an account may point at another host. */
export const LINGXI_GLOBAL_BASES: readonly string[] = ['https://museai.im']

/** One message sent to the upstream chat endpoint. */
export interface LingxiMessage {
  /** Conversation role. */
  role: string
  /** Flattened text. */
  content: string
}

/** One event produced by the upstream chat stream. */
export type LingxiEvent =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'usage'; usage: { inputTokens: number; outputTokens: number; cachedTokens?: number } }
  | { type: 'finish'; reason: string }
  | { type: 'error'; message: string }

/**
 * Derive the stable device fingerprint of one account.
 *
 * The upstream binds a session to a device, so the same account must keep the
 * same id across restarts.
 * @param account - the stored account.
 * @returns the device id sent to the upstream.
 */
export function deviceIdFor(account: LingxiAccount): string {
  if (account.deviceId && account.deviceId.length > 0) return account.deviceId
  const seed = account.uid && account.uid.length > 0 ? account.uid : account.sid
  return createHash('sha256').update(`lingxi2api:${seed}`).digest('hex').slice(0, 32)
}

/**
 * Build the upstream bases of one account.
 * @param account - the stored account.
 * @param defaults - the route defaults.
 * @returns the ordered bases to try.
 */
export function basesFor(account: LingxiAccount, defaults: readonly string[]): string[] {
  const override = account.baseUrl?.trim()
  if (override) return [override.replace(/\/+$/, '')]
  return [...defaults]
}

/**
 * Build the upstream cookie of one account.
 * @param account - the stored account.
 * @returns the cookie header value.
 */
export function cookieFor(account: LingxiAccount): string {
  const raw = (account.cookie ?? '').trim()
  // The international build authenticates with a Bearer token, not wps_sid.
  if (isGlobalBase(account.baseUrl ?? '')) return raw
  const parts: string[] = []
  if (raw) parts.push(raw.includes('wps_sid=') ? raw : `wps_sid=${account.sid}; ${raw}`)
  else parts.push(`wps_sid=${account.sid}`)
  parts.push('x-kso-app-name=win-lingxi-desktop')
  parts.push(`x-kso-app-version=${LINGXI_APP_VERSION}`)
  parts.push(`x-kso-device-id=${deviceIdFor(account)}`)
  if (account.uid && !raw.includes('uid=')) parts.push(`uid=${account.uid}`)
  return parts.join('; ')
}

/**
 * Build the upstream headers of one request.
 * @param base - the base URL the request goes to.
 * @param account - the stored account.
 * @param extra - additional headers.
 * @param accept - the accept header value.
 * @returns the header map.
 */
function headersFor(
  base: string,
  account: LingxiAccount,
  extra: Record<string, string> = {},
  accept = 'application/json',
): Record<string, string> {
  const global = isGlobalBase(base)
  const bearer = account.accessToken?.trim()
  return {
    'Cookie': cookieFor(account),
    ...global && bearer ? { 'Authorization': `Bearer ${bearer}` } : {},
    'Content-Type': 'application/json',
    'Accept': accept,
    'X-Client-Type': LINGXI_CLIENT_TYPE,
    'X-Client-Lang': LINGXI_CLIENT_LANG,
    'X-Cc-Agent-Type': LINGXI_CLIENT_TYPE,
    'X-Request-Id': randomUUID(),
    'Referer': `${base}/`,
    'User-Agent': LINGXI_USER_AGENT,
    'X-Deepseek-Harness-Client': attribution(),
    ...extra,
  }
}

/** The envelope every Lingxi endpoint answers with. */
interface LingxiEnvelope {
  result?: string
  v7code?: number
  hint?: string
  msg?: string
  data?: unknown
}

/**
 * Perform one JSON request against the Lingxi upstream.
 * @param account - the stored account.
 * @param bases - the bases to try.
 * @param path - the endpoint path.
 * @param options - method, body and extra headers.
 * @param signal - abort signal.
 * @returns the `data` member of the envelope.
 */
async function lingxiJson<T>(
  account: LingxiAccount,
  bases: readonly string[],
  path: string,
  options: { method: string; body?: unknown; extraHeaders?: Record<string, string> },
  signal?: AbortSignal,
): Promise<T> {
  let lastError: unknown
  for (const base of bases) {
    await throttleRequest(base)
    let response: Response
    try {
      response = await fetch(`${base}${path}`, {
        method: options.method,
        headers: headersFor(base, account, options.extraHeaders),
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal,
      })
    } catch (error) {
      lastError = error
      continue
    }
    const text = await response.text()
    let envelope: LingxiEnvelope = {}
    if (text.length > 0) {
      try {
        envelope = JSON.parse(text) as LingxiEnvelope
      } catch {
        envelope = {}
      }
    }
    if (!response.ok) {
      const detail = envelope.hint || envelope.msg || text.slice(0, 200)
      throw new UpstreamError(`灵犀接口 ${path} 返回 ${response.status}：${detail}`, {
        status: response.status,
        code: classifyStatus(response.status),
      })
    }
    const result = typeof envelope.result === 'string' ? envelope.result.trim().toLowerCase() : ''
    const failedByResult = result !== '' && !['success', 'ok', '0', 'true'].includes(result)
    const failedByHint = Boolean((envelope.hint || envelope.msg)) && envelope.data === undefined
    if (failedByResult || failedByHint) {
      throw new UpstreamError(`灵犀接口 ${path} 失败：${envelope.hint || envelope.msg || result}`, {
        status: response.status,
        code: 'UPSTREAM_ERROR',
      })
    }
    return envelope.data as T
  }
  throw new UpstreamError(`无法连接灵犀上游（${bases.join('、')}）：${String(lastError)}`, {
    code: 'NETWORK',
    cause: lastError,
  })
}

/**
 * Find the base that answers for one account.
 * @param account - the stored account.
 * @param bases - the bases to try.
 * @param signal - abort signal.
 * @returns the responsive base URL.
 */
export async function resolveBase(
  account: LingxiAccount,
  bases: readonly string[],
  signal?: AbortSignal,
  global = false,
): Promise<string> {
  let lastError: unknown
  for (const base of bases) {
    try {
      const response = await fetch(`${base}${pathsFor(global).plans}`, {
        method: 'GET',
        headers: headersFor(base, account),
        signal,
      })
      await response.body?.cancel()
      return base
    } catch (error) {
      lastError = error
    }
  }
  throw new UpstreamError(`无法连接灵犀上游（${bases.join('、')}）：${String(lastError)}`, {
    code: 'NETWORK',
    cause: lastError,
  })
}

/** Reasoning-effort values the international MuseWork surface accepts. */
const GLOBAL_REASONING_EFFORTS = ['low', 'medium', 'high', 'extra_high', 'max'] as const

/**
 * Normalize one reasoning effort for the international MuseWork build.
 *
 * The upstream rejects the whole session request with 400 when the effort is
 * missing or outside its own vocabulary, so an unset or foreign level is
 * mapped onto the closest accepted one.
 * @param effort - the requested effort.
 * @param fallback - the level to use when the request carries none.
 * @returns an accepted effort id.
 */
export function normalizeGlobalEffort(effort: string | undefined, fallback = 'medium'): string {
  if (effort === undefined) return fallback
  const wanted = effort.trim().toLowerCase()
  if ((GLOBAL_REASONING_EFFORTS as readonly string[]).includes(wanted)) return wanted
  if (wanted === 'minimal') return 'low'
  if (wanted === 'off' || wanted === 'none' || wanted === 'xhigh') return 'low'
  if (wanted === 'ultra' || wanted === 'maximum') return 'max'
  return fallback
}

/** One agent of the international MuseWork account. */
interface GlobalAgent {
  /** The agent id sent to the upstream. */
  agent_id: string
  /** The web channels of this agent. */
  channels?: { channel_id: string; channel_type?: string }[]
}

/**
 * Read the agent and the web channel of one international account.
 *
 * The international surface has no standalone channel list: a bare
 * `/api/v1/channels` call is rejected with 400. The channel id is nested
 * inside the agent record of `/api/v1/agents`.
 * @param account - the stored account.
 * @param base - the resolved base URL.
 * @param signal - abort signal.
 * @returns the agent id and the channel id.
 */
export async function resolveGlobalAgent(
  account: LingxiAccount,
  base: string,
  signal?: AbortSignal,
): Promise<{ agentId: string; channelId: string }> {
  const data = await lingxiJson<{ agents?: GlobalAgent[] }>(account, [base], LX_GLOBAL.agents, {
    method: 'GET',
  }, signal)
  const agent = data?.agents?.[0]
  const agentId = agent?.agent_id
  const channelId = agent?.channels?.[0]?.channel_id
  if (!agentId || !channelId) {
    throw new UpstreamError('MuseWork 未返回 agent_id/channel_id，请重新登录', { code: 'UPSTREAM_ERROR' })
  }
  return { agentId, channelId }
}

/**
 * Open one cowork session.
 * @param account - the stored account.
 * @param base - the resolved base URL.
 * @param signal - abort signal.
 * @returns the session id.
 */
export async function createSession(
  account: LingxiAccount,
  base: string,
  signal?: AbortSignal,
  global = false,
  model?: string,
  reasoningEffort?: string,
): Promise<string> {
  if (global || isGlobalBase(base)) {
    const { agentId, channelId } = await resolveGlobalAgent(account, base, signal)
    const globalData = await lingxiJson<{ session_id?: string }>(account, [base], LX_GLOBAL.sessions, {
      method: 'POST',
      body: {
        agent_id: agentId,
        channel_id: channelId,
        ...model === undefined ? {} : { model_key: model },
        reasoning_effort: normalizeGlobalEffort(reasoningEffort),
      },
    }, signal)
    const globalSessionId = globalData?.session_id
    if (!globalSessionId) {
      throw new UpstreamError('MuseWork 建会话失败：上游未返回 session_id', { code: 'UPSTREAM_ERROR' })
    }
    return globalSessionId
  }
  const data = await lingxiJson<{ session_id?: string }>(account, [base], LX_CN.sessions, {
    method: 'POST',
    body: {
      session_type: 'cowork_client',
      agent_version: LINGXI_AGENT_VERSION,
      env: {
        device_id: deviceIdFor(account),
        device_name: 'dsh-lingxi-tabbit-models',
        work_space_dir: '/tmp',
      },
    },
  }, signal)
  const sessionId = data?.session_id
  if (!sessionId) throw new UpstreamError('灵犀建会话失败：上游未返回 session_id', { code: 'UPSTREAM_ERROR' })
  return sessionId
}

/** One claimed run: the unit the upstream bills per turn. */
export interface LingxiRun {
  /** The run id. */
  runId: string
  /** The conversation group id. */
  groupId: string
}

/**
 * Claim one run for the current turn.
 * @param account - the stored account.
 * @param base - the resolved base URL.
 * @param sessionId - the cowork session id.
 * @param model - the requested model id.
 * @param text - the prompt text of this turn.
 * @param signal - abort signal.
 * @returns the claimed run.
 */
export async function createRun(
  account: LingxiAccount,
  base: string,
  sessionId: string,
  model: string,
  text: string,
  signal?: AbortSignal,
  global = false,
  reasoningEffort?: string,
): Promise<LingxiRun> {
  if (global || isGlobalBase(base)) {
    // The international surface has no run-claim endpoint; the chat call
    // carries the turn on its own.
    return { runId: `global-${Date.now()}`, groupId: '' }
  }
  const data = await lingxiJson<{ run_id?: string; group_id?: string }>(account, [base], LX_CN.runs, {
    method: 'POST',
    body: {
      client_request_id: String(Date.now()),
      session_id: sessionId,
      model_provider: 'lingxi',
      model_id: model,
      agent_input: {
        text: text.length > 0 ? text : 'hi',
        files: [],
        file_ids: [],
        expect_model: model,
        refs: [],
        permission_mode: 'default',
        current_mode: 'agent',
        browser_plugin_enabled: false,
      },
      ...reasoningEffort === undefined ? {} : { reasoning_effort: reasoningEffort },
    },
  }, signal)
  const runId = data?.run_id
  if (!runId) throw new UpstreamError('灵犀领取 run 失败：上游未返回 run_id', { code: 'UPSTREAM_ERROR' })
  return { runId, groupId: data?.group_id ?? '' }
}

/** One frame of the upstream chat stream. */
interface LingxiFrame {
  code?: string
  message?: string
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
    cached_tokens?: number
  }
  choices?: {
    text?: string
    reasoning_content?: string
    finish_reason?: string
  }[]
}

/** One frame of the international MuseWork event stream. */
interface GlobalFrame {
  /** The event name, e.g. `component.content`. */
  event?: string
  /** The kind of the streamed component: `reply` or `reasoning`. */
  component_type?: string
  /** The event payload. */
  payload?: {
    /** The streamed text delta of a reply component. */
    content_delta?: string
    /** The streamed delta of a reasoning component. */
    delta?: string
    /** The payload kind: `text` or `reasoning`. */
    type?: string
    /** The complete text of the finished component. */
    content?: string
  }
}

/**
 * Stream one chat completion of the international MuseWork build.
 *
 * The international surface answers with its own event protocol instead of
 * the OpenAI-style `choices` frames of the domestic build: text arrives as
 * `component.content` deltas and the whole answer is repeated in the
 * matching `component.end` frame.
 * @param options - the account, base, session, model and messages.
 * @param signal - abort signal.
 * @yields the upstream events of this turn.
 */
async function* streamGlobalChat(
  options: {
    account: LingxiAccount
    base: string
    sessionId: string
    model: string
    messages: LingxiMessage[]
    reasoningEffort?: string
  },
  signal?: AbortSignal,
): AsyncGenerator<LingxiEvent> {
  const { account, base, sessionId, model, messages, reasoningEffort } = options
  const { agentId, channelId } = await resolveGlobalAgent(account, base, signal)
  const prompt = messages.map((message) => message.content).join('\n\n')
  const url = new URL(base + LX_GLOBAL.chat)
  url.searchParams.set('session_id', sessionId)
  url.searchParams.set('trigger_surface', 'in_app')
  url.searchParams.set('is_first', 'true')
  const response = await fetch(url.toString(), {
    method: 'POST',
    headers: headersFor(base, account, {}, 'text/event-stream'),
    body: JSON.stringify({
      content: [{ type: 'text', text: prompt.length > 0 ? prompt : 'hi' }],
      user_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      channel_id: channelId,
      agent_id: agentId,
      model_key: model,
      reasoning_effort: normalizeGlobalEffort(reasoningEffort),
      subscribe_stream: true,
    }),
    signal,
  })
  if (!response.ok) {
    const text = await response.text()
    throw new UpstreamError('MuseWork 对话返回 ' + response.status + '：' + text.slice(0, 200), {
      status: response.status,
      code: classifyStatus(response.status),
    })
  }
  let finished = false
  for await (const frame of readSse(response.body, signal)) {
    if (frame.data === '[DONE]') break
    let parsed: GlobalFrame
    try {
      parsed = JSON.parse(frame.data) as GlobalFrame
    } catch {
      continue
    }
    const event = parsed.event ?? frame.event
    const payload = parsed.payload
    if (event === 'component.content' && payload) {
      // The upstream marks the reasoning stream with the component type
      // `reasoning`; its deltas arrive in `payload.delta`, while the reply
      // text arrives in `payload.content_delta`.
      const reasoningDelta = payload.delta ?? ''
      if (parsed.component_type === 'reasoning' && reasoningDelta.length > 0) {
        yield { type: 'reasoning', text: reasoningDelta }
      } else {
        const delta = payload.content_delta ?? reasoningDelta
        if (delta.length > 0) yield { type: 'text', text: delta }
      }
    } else if (event === 'error' || event === 'run.error') {
      yield { type: 'error', message: payload?.content ?? 'MuseWork 上游返回错误' }
      return
    } else if (event === 'blocking.notice') {
      // The upstream reports an exhausted balance as a blocking notice rather
      // than an error, so it has to be surfaced here; otherwise the turn ends
      // with an empty answer.
      const notice = (parsed as { content?: { message?: string; title?: string } }).content
      yield {
        type: 'error',
        message: notice?.message ?? notice?.title ?? 'MuseWork 上游拒绝了本次请求',
      }
      return
    } else if ((event === 'run.end' || event === 'turn.end') && !finished) {
      finished = true
      yield { type: 'finish', reason: 'stop' }
    }
  }
  if (!finished) yield { type: 'finish', reason: 'stop' }
}

/**
 * Stream one chat completion.
 * @param options - account, base, session, run, model and messages.
 * @param signal - abort signal.
 * @yields the upstream events of this turn.
 */
export async function* streamChat(
  options: {
    account: LingxiAccount
    base: string
    sessionId: string
    runId: string
    model: string
    messages: LingxiMessage[]
    reasoningEffort?: string
  },
  signal?: AbortSignal,
  global = false,
): AsyncGenerator<LingxiEvent> {
  const { account, base, sessionId, runId, model, messages, reasoningEffort } = options
  if (global || isGlobalBase(base)) {
    yield* streamGlobalChat({ account, base, sessionId, model, messages, reasoningEffort }, signal)
    return
  }
  const response = await fetch(`${base}${LX_CN.chat}`, {
    method: 'POST',
    headers: headersFor(base, account, {
      'x-cc-session-id': sessionId,
      'x-cc-run-id': runId,
    }, 'text/event-stream'),
    body: JSON.stringify({ model, messages, stream: true }),
    signal,
  })
  if (!response.ok) {
    const text = await response.text()
    throw new UpstreamError(`灵犀对话返回 ${response.status}：${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status),
    })
  }
  for await (const frame of readSse(response.body, signal)) {
    if (frame.data === '[DONE]') break
    let parsed: LingxiFrame
    try {
      parsed = JSON.parse(frame.data) as LingxiFrame
    } catch {
      continue
    }
    if (parsed.code && parsed.code.toLowerCase() !== 'success') {
      yield { type: 'error', message: parsed.message || '灵犀上游返回错误' }
      return
    }
    if (parsed.usage) {
      const inputTokens = parsed.usage.prompt_tokens ?? 0
      const outputTokens = parsed.usage.completion_tokens ?? 0
      if (inputTokens + outputTokens > 0) {
        yield {
          type: 'usage',
          usage: {
            inputTokens,
            outputTokens,
            cachedTokens: parsed.usage.cached_tokens,
          },
        }
      }
    }
    const choice = parsed.choices?.[0]
    if (!choice) continue
    if (choice.reasoning_content) yield { type: 'reasoning', text: choice.reasoning_content }
    if (choice.text) yield { type: 'text', text: choice.text }
    if (choice.finish_reason) yield { type: 'finish', reason: choice.finish_reason }
  }
}

/**
 * Read the model catalog of one account.
 * @param account - the stored account.
 * @param bases - the bases to try.
 * @param signal - abort signal.
 * @returns the catalog entries.
 */
export async function listModels(
  account: LingxiAccount,
  bases: readonly string[],
  global = false,
  signal?: AbortSignal,
): Promise<ModelEntry[]> {
  const data = await lingxiJson<{ models?: Record<string, unknown>[] }>(account, bases, pathsFor(global).plans, {
    method: 'GET',
  }, signal)
  const models = data?.models ?? []
  return global ? parseGlobalModels(models) : parsePlansModels(models)
}

/**
 * Parse the model catalog of the international MuseWork build.
 *
 * The international catalog reports `key` (the model key sent to the
 * upstream), `name`, `available`, `reasoning_efforts` and
 * `default_reasoning_effort`.
 * @param models - the raw model entries.
 * @returns the catalog entries.
 */
export function parseGlobalModels(models: readonly Record<string, unknown>[]): ModelEntry[] {
  const out: ModelEntry[] = []
  for (const model of models) {
    const id = typeof model.key === 'string' ? model.key : ''
    if (!id) continue
    const entry: ModelEntry = { id, name: typeof model.name === 'string' && model.name.length > 0 ? model.name : id }
    if (typeof model.description === 'string' && model.description.length > 0) entry.description = model.description
    if (model.supports_images === true) entry.supportsImages = true
    const levels = model.reasoning_efforts
    if (Array.isArray(levels)) {
      const picked = levels.filter((level): level is string => typeof level === 'string' && level.length > 0)
      if (picked.length > 0) entry.thinkingLevels = picked
    }
    const fallbackLevel = model.default_reasoning_effort
    if (typeof fallbackLevel === 'string' && fallbackLevel.length > 0) entry.defaultThinkingLevel = fallbackLevel
    if (model.available === false) {
      entry.description = (entry.description ? entry.description + ' ' : '') + '（当前不可用）'
    }
    out.push(entry)
  }
  return out
}

/**
 * Parse the Lingxi plans payload.
 * @param models - the raw model entries.
 * @returns the catalog entries.
 */
export function parsePlansModels(models: readonly Record<string, unknown>[]): ModelEntry[] {
  const out: ModelEntry[] = []
  for (const model of models) {
    let id = typeof model.key === 'string' ? model.key : ''
    if (!id) {
      for (const key of ['model_id', 'id', 'model']) {
        const value = model[key]
        if (typeof value === 'string' && value.length > 0) {
          id = value
          break
        }
      }
    }
    if (!id || id.startsWith('plan_') || id === 'auto') continue
    const entry: ModelEntry = { id, name: id }
    if (typeof model.name === 'string' && model.name.length > 0) entry.name = model.name
    for (const key of ['max_context_tokens', 'max_input_tokens', 'context_window']) {
      const value = model[key]
      if (typeof value === 'number' && value > 0) {
        entry.contextWindow = value
        break
      }
    }
    if (typeof model.max_new_tokens === 'number' && model.max_new_tokens > 0) {
      // The host reserves the reported output budget out of the context window
      // before it decides when to compact, so a huge upstream value shrinks
      // the compaction threshold until every model switch fails to compact.
      entry.maxTokens = Math.min(model.max_new_tokens, MAX_RESERVED_OUTPUT_TOKENS)
    }
    if (typeof model.intro === 'string' && model.intro.length > 0) entry.description = model.intro
    if (model.support_multimodal === true) entry.supportsImages = true
    const levels = model.reasoning_efforts
    if (Array.isArray(levels)) {
      const picked = levels.filter((level): level is string => typeof level === 'string' && level.length > 0)
      if (picked.length > 0) entry.thinkingLevels = picked
    }
    const fallbackLevel = model.default_reasoning_effort
    if (typeof fallbackLevel === 'string' && fallbackLevel.length > 0) entry.defaultThinkingLevel = fallbackLevel
    out.push(entry)
  }
  return out
}

/**
 * Read the credit balance of one account.
 * @param account - the stored account.
 * @param bases - the bases to try.
 * @param signal - abort signal.
 * @returns the raw balance payload.
 */
export async function fetchBalance(
  account: LingxiAccount,
  bases: readonly string[],
  global = false,
  signal?: AbortSignal,
): Promise<Record<string, unknown> | undefined> {
  const data = await lingxiJson<Record<string, unknown> | undefined>(account, bases, pathsFor(global).balance, {
    method: 'GET',
  }, signal)
  return data ?? undefined
}
