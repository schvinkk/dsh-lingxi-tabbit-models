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

const LX_SESSIONS = '/api/aioffice/v1/cowork/sessions'
const LX_RUNS = '/api/public/v1/credits/runs'
const LX_CHAT = '/api/public/v1/agent-runtime/chat/completions'
const LX_PLANS = '/api/aioffice/v1/sessions/plans'
const LX_BALANCE = '/api/public/v1/credits/balance'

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
export const LINGXI_GLOBAL_BASES: readonly string[] = ['https://lingxi.wps.cn', 'https://lingxi.kdocs.cn']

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
  return {
    'Cookie': cookieFor(account),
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
): Promise<string> {
  let lastError: unknown
  for (const base of bases) {
    try {
      const response = await fetch(`${base}${LX_PLANS}`, {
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
): Promise<string> {
  const data = await lingxiJson<{ session_id?: string }>(account, [base], LX_SESSIONS, {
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
): Promise<LingxiRun> {
  const data = await lingxiJson<{ run_id?: string; group_id?: string }>(account, [base], LX_RUNS, {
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
  },
  signal?: AbortSignal,
): AsyncGenerator<LingxiEvent> {
  const { account, base, sessionId, runId, model, messages } = options
  const response = await fetch(`${base}${LX_CHAT}`, {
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
  signal?: AbortSignal,
): Promise<ModelEntry[]> {
  const data = await lingxiJson<{ models?: Record<string, unknown>[] }>(account, bases, LX_PLANS, {
    method: 'GET',
  }, signal)
  return parsePlansModels(data?.models ?? [])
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
      entry.maxTokens = model.max_new_tokens
    }
    if (typeof model.intro === 'string' && model.intro.length > 0) entry.description = model.intro
    if (model.support_multimodal === true) entry.supportsImages = true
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
  signal?: AbortSignal,
): Promise<Record<string, unknown> | undefined> {
  const data = await lingxiJson<Record<string, unknown> | undefined>(account, bases, LX_BALANCE, {
    method: 'GET',
  }, signal)
  return data ?? undefined
}
