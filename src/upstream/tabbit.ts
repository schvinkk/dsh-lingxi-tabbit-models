/**
 * Tabbit browser upstream client.
 *
 * A Tabbit account talks to the web app: create a chat room, then stream the
 * answer. PRO models use the v3 room transport, the rest use v1.
 */

import { createHash, randomUUID } from 'node:crypto'
import { attribution } from '../attribution.ts'
import { UpstreamError, classifyStatus } from '../errors.ts'
import { TABBIT_FALLBACK_MODELS, findModel } from '../models.ts'
import { readSse } from '../sse.ts'
import type { ModelEntry, TabbitAccount } from '../types.ts'

const PATH_MODELS = '/proxy/v1/model_config/models'
const PATH_PANEL_SESSION = '/panel/session'
const PATH_V1_COMPLETION = '/api/v1/chat/completion'
const PATH_V3_ROOMS = '/api/v3/chat/rooms'

/** Default Tabbit web origin (China site). */
export const TABBIT_BASE = 'https://web.tabbit.com'
/** Tabbit international site origin. */
export const TABBIT_INTL_BASE = 'https://web.tabbit.ai'
/** How long a probed model catalog stays fresh. */
const CATALOG_TTL_MS = 5 * 60 * 1000
/** Default local pause after a 429 when the upstream gives no Retry-After. */
export const DEFAULT_RATE_LIMIT_PAUSE_S = 120

/** Cached catalogs, keyed by site + token digest. */
const catalogCache = new Map<string, { at: number; models: ModelEntry[] }>()
/** In-flight catalog requests, so concurrent callers share one round trip. */
const catalogInflight = new Map<string, Promise<ModelEntry[]>>()
/** Per-account cooldown deadline (epoch ms) set by a 429 response. */
const rateLimitUntil = new Map<string, number>()
/** Browser-shaped user agent the upstream expects. */
export const TABBIT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/149.0.0.0 Safari/537.36'
/** Default Chrome client id of the consistency header. */
export const TABBIT_CLIENT_ID = 'tabbit-browser'

/**
 * Minimum spacing between two Tabbit requests, in milliseconds.
 *
 * The upstream answers 429 when it is called too often, so the plugin keeps
 * its own requests apart instead of letting a burst trip the limiter.
 */
export const MIN_REQUEST_INTERVAL_MS = 1200

/** The last request time of every Tabbit base, by base URL. */
const lastRequestAt = new Map<string, number>()

/**
 * Wait until the given Tabbit base may be called again.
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

/** One event produced by the upstream chat stream. */
export type TabbitEvent =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'finish'; reason: string }
  | { type: 'error'; message: string }

/**
 * Read the user id carried by the Tabbit session token.
 * @param account - the stored account.
 * @returns the user id, or a stable fallback.
 */
export function userIdFor(account: TabbitAccount): string {
  const token = account.token ?? ''
  const parts = token.split('.')
  if (parts.length >= 2) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>
      const id = payload.id ?? payload.sub
      if (typeof id === 'string' && id.length > 0) return id
    } catch {
      // A token that is not a JWT still works; the user id only feeds headers.
    }
  }
  return createHash('sha256').update(`tabbit:${token}`).digest('hex').slice(0, 16)
}

/**
 * Read the device id of one account.
 * @param account - the stored account.
 * @returns the device id.
 */
export function deviceIdFor(account: TabbitAccount): string {
  if (account.deviceId && account.deviceId.length > 0) return account.deviceId
  return createHash('sha256').update(`tabbit:${userIdFor(account)}`).digest('hex').slice(0, 32)
}

/**
 * Build the upstream base of one account.
 * @param account - the stored account.
 * @returns the base URL without a trailing slash.
 */
export function baseFor(account: TabbitAccount): string {
  const override = account.baseUrl?.trim()
  if (override) return override.replace(/\/+$/, '')
  return TABBIT_BASE
}

/**
 * Build the upstream cookie of one account.
 * @param account - the stored account.
 * @returns the cookie header value.
 */
export function cookieFor(account: TabbitAccount): string {
  const userId = userIdFor(account)
  const parts = [
    `token=${account.token}`,
    `user_id=${userId}`,
    'managed=tab_browser',
    'NEXT_LOCALE=zh',
    `SAPISID=${userId}`,
  ]
  if (account.sessionToken) parts.push(`next-auth.session-token=${account.sessionToken}`)
  return parts.join('; ')
}

/**
 * Build the upstream headers of one request.
 * @param base - the base URL the request goes to.
 * @param account - the stored account.
 * @param extra - additional headers.
 * @returns the header map.
 */
function headersFor(
  base: string,
  account: TabbitAccount,
  extra: Record<string, string> = {},
): Record<string, string> {
  const clientId = account.clientId?.trim() || TABBIT_CLIENT_ID
  return {
    'Cookie': cookieFor(account),
    'User-Agent': TABBIT_USER_AGENT,
    'sec-ch-ua': '"Tabbit Browser";v="149", "Chromium";v="149", "Not)A;Brand";v="24"',
    'sec-ch-ua-platform': '"Windows"',
    'sec-ch-ua-mobile': '?0',
    'x-chrome-id-consistency-request':
      `version=1,client_id=${clientId},device_id=${deviceIdFor(account)},sync_account_id=${userIdFor(account)},`
      + 'signin_mode=all_accounts,signout_mode=show_confirmation',
    'Referer': `${base}/newtab`,
    'Origin': base,
    'X-Deepseek-Harness-Client': attribution(),
    ...extra,
  }
}

/**
 * Read the model catalog of one account.
 *
 * The chat catalog is `scene=chat` (the old `generate_image` scene only lists
 * image models). Results are cached for five minutes and concurrent callers
 * share one upstream request.
 * @param account - the stored account.
 * @param signal - abort signal.
 * @returns the catalog entries.
 */
export async function listModels(account: TabbitAccount, signal?: AbortSignal): Promise<ModelEntry[]> {
  await throttleRequest(baseFor(account))
  const base = baseFor(account)
  const cacheKey = `${base}|${createHash('sha256').update(account.token ?? '').digest('hex').slice(0, 16)}`
  const cached = catalogCache.get(cacheKey)
  if (cached && Date.now() - cached.at < CATALOG_TTL_MS) return cached.models.map((m) => ({ ...m }))
  let pending = catalogInflight.get(cacheKey)
  if (!pending) {
    pending = fetchModels(base, account, signal).finally(() => catalogInflight.delete(cacheKey))
    catalogInflight.set(cacheKey, pending)
  }
  const models = await pending
  catalogCache.set(cacheKey, { at: Date.now(), models })
  return models.map((m) => ({ ...m }))
}

/**
 * Drop every cached catalog and cooldown; used by tests and forced refreshes.
 */
export function resetTabbitCaches(): void {
  catalogCache.clear()
  catalogInflight.clear()
  rateLimitUntil.clear()
}

/**
 * Fetch the chat model catalog from one site.
 * @param base - the site origin.
 * @param account - the stored account.
 * @param signal - abort signal.
 * @returns the parsed catalog entries.
 */
async function fetchModels(base: string, account: TabbitAccount, signal?: AbortSignal): Promise<ModelEntry[]> {
  const response = await fetch(`${base}${PATH_MODELS}?a=0`, {
    method: 'GET',
    headers: headersFor(base, account, { Accept: 'application/json' }),
    signal,
  })
  if (response.status === 429) {
    const body = await response.text()
    throw rateLimited(base, account, response.headers.get('Retry-After'), body)
  }
  if (!response.ok) {
    const text = await response.text()
    throw new UpstreamError(`Tabbit 模型目录返回 ${response.status}：${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status),
    })
  }
  const data = await response.json() as { models?: unknown[] }
  const entries: ModelEntry[] = []
  const seen = new Set<string>()
  for (const item of data?.models ?? []) {
    if (isHidden(item)) continue
    const displayName = typeof item === 'string'
      ? item
      : readString(item, ['display_name', 'id', 'model', 'name'])
    if (!displayName) continue
    // The upstream catalog speaks display names, and `selected_model`
    // only accepts a display name: passing a slug is rejected and the
    // upstream silently switches to another model.
    const id = displayName
    if (!id || seen.has(id)) continue
    seen.add(id)
    const known = findModel(TABBIT_FALLBACK_MODELS, id)
    const premium = known?.premium === true || isMemberOnly(item)
    const entry: ModelEntry = {
      id,
      name: displayName,
      ...known?.premium === true || premium ? { premium: true } : {},
      supportsImages: known?.supportsImages ?? readSupportsImages(item),
    }
    const levels = readThinkingLevels(item)
    if (levels.length > 0) entry.thinkingLevels = levels
    const defaultLevel = readDefaultThinkingLevel(item)
    if (defaultLevel) entry.defaultThinkingLevel = defaultLevel
    const contextWindow = readContextWindow(item)
    if (contextWindow !== undefined) entry.contextWindow = contextWindow
    const maxTokens = readPositiveInt(item, ['max_output_tokens', 'maxOutputTokens'])
    if (maxTokens !== undefined) entry.maxTokens = maxTokens
    entries.push(entry)
  }
  return entries
}

/**
 * Read the selectable reasoning levels of one catalog item.
 *
 * The upstream reports the levels under `thinking.levels[].key` and the
 * default under `thinking.default_level`.
 * @param item - one upstream catalog entry.
 * @returns the level ids, least to greatest.
 */
function readThinkingLevels(item: unknown): string[] {
  if (!item || typeof item !== 'object') return []
  const record = item as Record<string, unknown>
  const thinking = record.thinking
  if (!thinking || typeof thinking !== 'object') return []
  const levels = (thinking as Record<string, unknown>).levels
  if (!Array.isArray(levels)) return []
  const out: string[] = []
  for (const level of levels) {
    if (!level || typeof level !== 'object') continue
    const key = (level as Record<string, unknown>).key
    if (typeof key === 'string' && key.length > 0) out.push(key)
  }
  return out
}

/**
 * Read the default reasoning level of one catalog item.
 * @param item - one upstream catalog entry.
 * @returns the default level id, when the upstream reports one.
 */
function readDefaultThinkingLevel(item: unknown): string | undefined {
  if (!item || typeof item !== 'object') return undefined
  const record = item as Record<string, unknown>
  const thinking = record.thinking
  if (!thinking || typeof thinking !== 'object') return undefined
  const level = (thinking as Record<string, unknown>).default_level
  return typeof level === 'string' && level.length > 0 ? level : undefined
}

/**
 * Read whether one catalog item accepts image input.
 * @param item - one upstream catalog entry.
 * @returns whether the model accepts images.
 */
function readSupportsImages(item: unknown): boolean | undefined {
  if (!item || typeof item !== 'object') return undefined
  const record = item as Record<string, unknown>
  for (const key of ['supports_images', 'support_multimodal', 'supportsImages']) {
    if (record[key] === true) return true
  }
  return undefined
}

/**
 * Whether one catalog item is hidden from the picker.
 * @param item - one upstream catalog entry.
 * @returns true when the entry should be skipped.
 */
function isHidden(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false
  const record = item as Record<string, unknown>
  if (record.hidden === true || record.is_hidden === true || record.isHidden === true) return true
  if (record.visible === false || record.enabled === false || record.disabled === true) return true
  const status = record.status
  if (typeof status === 'string' && /hidden|disabled|offline/i.test(status)) return true
  return false
}

/**
 * Whether one catalog item is reserved for paying members.
 * @param item - one upstream catalog entry.
 * @returns true when the entry is a member-only model.
 */
function isMemberOnly(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false
  const record = item as Record<string, unknown>
  for (const key of ['vip', 'is_vip', 'isVip', 'vip_only', 'vipOnly', 'member_only', 'memberOnly', 'premium', 'is_premium', 'pro']) {
    if (record[key] === true || record[key] === 1) return true
  }
  for (const key of ['pay_type', 'payType', 'tier', 'required_plan']) {
    if (typeof record[key] === 'string' && /vip|pro|member|premium|plus/i.test(record[key] as string)) return true
  }
  return false
}

/**
 * Read the context window a catalog item reports, if any.
 * @param item - one upstream catalog entry.
 * @returns the token budget.
 */
function readContextWindow(item: unknown): number | undefined {
  return readPositiveInt(item, [
    'context_window', 'contextWindow', 'max_context', 'max_context_tokens',
    'max_context_length', 'max_input_tokens', 'context_length',
  ])
}

/**
 * Read the first positive integer among the candidate fields.
 * @param item - one upstream catalog entry.
 * @param keys - candidate field names.
 * @returns the number, when valid.
 */
function readPositiveInt(item: unknown, keys: readonly string[]): number | undefined {
  if (!item || typeof item !== 'object') return undefined
  const record = item as Record<string, unknown>
  for (const key of keys) {
    const value = record[key]
    const n = typeof value === 'string' ? Number(value) : value
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) return Math.floor(n)
  }
  return undefined
}

/**
 * Record a 429 cooldown for one account and build its error.
 * @param base - the site origin.
 * @param account - the stored account.
 * @param header - the Retry-After header value, when present.
 * @param body - the response text, for the error message.
 * @returns the error to throw.
 */
function rateLimited(base: string, account: TabbitAccount, header: string | null, body: string): UpstreamError {
  const seconds = retryAfterSeconds(header) ?? DEFAULT_RATE_LIMIT_PAUSE_S
  const key = `${base}|${createHash('sha256').update(account.token ?? '').digest('hex').slice(0, 16)}`
  rateLimitUntil.set(key, Date.now() + seconds * 1000)
  return new UpstreamError(
    `Tabbit 返回 429（请求过于频繁），已暂停 ${seconds} 秒；请稍后再试。${body ? `上游信息：${body.slice(0, 120)}` : ''}`,
    { status: 429, code: 'RATE_LIMIT' },
  )
}

/**
 * Parse a Retry-After header (seconds or HTTP date).
 * @param header - the raw header.
 * @returns the wait in seconds, when the header is valid.
 */
function retryAfterSeconds(header: string | null): number | undefined {
  if (!header) return undefined
  const trimmed = header.trim()
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed)
    return n > 0 ? n : undefined
  }
  const at = Date.parse(trimmed)
  if (!Number.isNaN(at)) {
    const s = Math.ceil((at - Date.now()) / 1000)
    return s > 0 ? s : undefined
  }
  return undefined
}

/**
 * Throw while one account is still in its 429 cooldown.
 * @param base - the site origin.
 * @param account - the stored account.
 */
function assertNotRateLimited(base: string, account: TabbitAccount): void {
  const key = `${base}|${createHash('sha256').update(account.token ?? '').digest('hex').slice(0, 16)}`
  const until = rateLimitUntil.get(key)
  if (until === undefined) return
  const left = Math.ceil((until - Date.now()) / 1000)
  if (left <= 0) {
    rateLimitUntil.delete(key)
    return
  }
  throw new UpstreamError(
    `Tabbit 限流冷却中，还需等待约 ${left} 秒（上次 429 后本地暂停，不会自动重发）。`,
    { status: 429, code: 'RATE_LIMIT' },
  )
}

/**
 * Read one string field of an unknown object.
 * @param value - the object to read.
 * @param keys - the candidate field names.
 * @returns the first non-empty string.
 */
function readString(value: unknown, keys: readonly string[]): string | undefined {
  if (!value || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  for (const key of keys) {
    const field = record[key]
    if (typeof field === 'string' && field.length > 0) return field
  }
  return undefined
}

/**
 * Create one chat room and initialize it.
 * @param account - the stored account.
 * @param signal - abort signal.
 * @returns the room id.
 */
export async function createRoom(account: TabbitAccount, signal?: AbortSignal): Promise<string> {
  const base = baseFor(account)
  await throttleRequest(base)
  const response = await fetch(`${base}${PATH_PANEL_SESSION}`, {
    method: 'POST',
    headers: headersFor(base, account, {
      Accept: 'application/json',
      Pragma: 'no-cache',
      'Cache-Control': 'no-cache',
    }),
    body: '',
    signal,
  })
  if (!response.ok) {
    const text = await response.text()
    throw new UpstreamError(`Tabbit 建会话返回 ${response.status}：${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status),
    })
  }
  const data = await response.json() as { chat_session_id?: string }
  const roomId = data?.chat_session_id
  if (!roomId) throw new UpstreamError('Tabbit 建会话失败：上游未返回 chat_session_id', { code: 'UPSTREAM_ERROR' })

  // Initialize the room by opening the ordinary session page. The RSC
  // variant with a fixed `_rsc` build id returns 500 once the deployed build
  // changes (observed on the international site), the HTML page always works.
  const initResponse = await fetch(`${base}/session/${roomId}`, {
    method: 'GET',
    headers: headersFor(base, account, {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: `${base}/newtab`,
    }),
    signal,
  })
  await initResponse.body?.cancel()
  if (initResponse.status === 429) {
    throw rateLimited(base, account, initResponse.headers.get('Retry-After'), '')
  }
  if (!initResponse.ok) {
    throw new UpstreamError(`Tabbit 会话初始化返回 ${initResponse.status}`, {
      status: initResponse.status,
      code: classifyStatus(initResponse.status),
    })
  }
  return roomId
}

/**
 * Build the chat headers the upstream expects.
 * @param base - the base URL.
 * @param account - the stored account.
 * @param roomId - the room id.
 * @returns the header map.
 */
function chatHeaders(base: string, account: TabbitAccount, roomId: string): Record<string, string> {
  const traceId = randomUUID().replace(/-/g, '')
  return headersFor(base, account, {
    'Accept': 'text/event-stream',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    'X-Nonce': createHash('sha256').update(randomUUID()).digest('hex').slice(0, 64),
    'Trace-Id': randomUUID(),
    'X-Timestamp': String(Date.now()),
    'Unique-Uuid': randomUUID(),
    'X-Signature': randomUUID(),
    'X-Req-Ctx': 'MS42LjIwKDEwMTA2MDIwKQ==',
    'Baggage': 'sentry-environment=production,sentry-release=497b9dd,sentry-sampled=false,sentry-sample_rate=0',
    'Sentry-Trace': `${traceId}-${randomUUID().replace(/-/g, '').slice(0, 16)}-0`,
    Referer: `${base}/session/${roomId}`,
  })
}

/**
 * Stream one answer through the v1 transport.
 * @param options - account, room, prompt and model.
 * @param signal - abort signal.
 * @yields the upstream events of this turn.
 */
export async function* streamChatV1(
  options: {
    account: TabbitAccount
    roomId: string
    prompt: string
    model: string
    reasoningEffort?: string
  },
  signal?: AbortSignal,
): AsyncGenerator<TabbitEvent> {
  const { account, roomId, prompt, model, reasoningEffort } = options
  const base = baseFor(account)
  const payload = {
    chat_session_id: roomId,
    message_id: null,
    content: prompt,
    selected_model: model,
    ...reasoningEffort === undefined ? {} : { reasoning_effort: reasoningEffort },
    parallel_group_id: null,
    task_name: 'chat',
    agent_mode: false,
    metadatas: { html_content: `<p>${escapeHtml(prompt)}</p>` },
    references: [],
    entity: {
      key: createHash('md5').update('').digest('hex'),
      extras: { type: 'tab', url: '' },
    },
  }
  assertNotRateLimited(base, account)
  const response = await fetch(`${base}${PATH_V1_COMPLETION}`, {
    method: 'POST',
    headers: chatHeaders(base, account, roomId),
    body: JSON.stringify(payload),
    signal,
  })
  if (response.status === 429) {
    throw rateLimited(base, account, response.headers.get('Retry-After'), await response.text())
  }
  if (!response.ok) {
    const text = await response.text()
    throw new UpstreamError(`Tabbit 对话返回 ${response.status}：${text.slice(0, 200)}`, {
      status: response.status,
      code: classifyStatus(response.status),
    })
  }
  for await (const frame of readSse(response.body, signal)) {
    if (!frame.event) continue
    let data: Record<string, unknown> = {}
    try {
      data = frame.data ? JSON.parse(frame.data) as Record<string, unknown> : {}
    } catch {
      continue
    }
    if (frame.event === 'message_chunk') {
      const content = typeof data.content === 'string' ? data.content : ''
      const reasoning = typeof data.reasoning_content === 'string' ? data.reasoning_content : ''
      if (reasoning) yield { type: 'reasoning', text: reasoning }
      if (content) yield { type: 'text', text: content }
    } else if (frame.event === 'thinking') {
      // The v1 transport reports the reasoning of the model in its own event.
      const reasoning = typeof data.reasoning_content === 'string'
        ? data.reasoning_content
        : typeof data.content === 'string' ? data.content : ''
      if (reasoning) yield { type: 'reasoning', text: reasoning }
    } else if (frame.event === 'message_finish' || frame.event === 'finish') {
      yield { type: 'finish', reason: 'stop' }
    } else if (frame.event === 'error') {
      const message = typeof data.message === 'string' ? data.message : 'Tabbit 上游返回错误'
      yield { type: 'error', message }
      return
    }
  }
}

/**
 * Stream one answer through the v3 (PRO) transport.
 * @param options - account, room, prompt and model.
 * @param signal - abort signal.
 * @yields the upstream events of this turn.
 */
export async function* streamChatV3(
  options: {
    account: TabbitAccount
    roomId: string
    prompt: string
    model: string
    reasoningEffort?: string
  },
  signal?: AbortSignal,
): AsyncGenerator<TabbitEvent> {
  const { account, roomId, prompt, model, reasoningEffort } = options
  const base = baseFor(account)
  const clientRunId = `tab_${randomUUID()}`
  const runPayload = {
    client_run_id: clientRunId,
    client_message_id: clientRunId,
    input_payload: {
      task_name: 'chat',
      content: prompt,
      parent_message_id: null,
      selected_model: model,
      ...reasoningEffort === undefined ? {} : { reasoning_effort: reasoningEffort },
      references: [],
      metadatas: { html_content: `<p>${escapeHtml(prompt)}</p>` },
      page_info_list: [],
      is_mobile: false,
      agent_mode: false,
    },
  }
  assertNotRateLimited(base, account)
  const runResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/runs`, {
    method: 'POST',
    headers: headersFor(base, account, {
      'Content-Type': 'application/json',
      'X-Req-Ctx': 'MS42LjIwKDEwMTA2MDIwKQ==',
      Referer: `${base}/session/${roomId}`,
    }),
    body: JSON.stringify(runPayload),
    signal,
  })
  if (runResponse.status === 429) {
    // A 429 is not retried here: honour Retry-After (or the default pause) and
    // let the caller decide when to try again.
    throw rateLimited(base, account, runResponse.headers.get('Retry-After'), await runResponse.text())
  }
  if (!runResponse.ok && runResponse.status !== 409) {
    const text = await runResponse.text()
    throw new UpstreamError(`Tabbit PRO 运行创建失败 ${runResponse.status}：${text.slice(0, 200)}`, {
      status: runResponse.status,
      code: classifyStatus(runResponse.status),
    })
  }
  await runResponse.body?.cancel()

  const joinResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/join`, {
    method: 'POST',
    headers: chatHeaders(base, account, roomId),
    body: JSON.stringify({ last_event_id: null }),
    signal,
  })
  if (!joinResponse.ok) {
    const text = await joinResponse.text()
    throw new UpstreamError(`Tabbit PRO 事件流返回 ${joinResponse.status}：${text.slice(0, 200)}`, {
      status: joinResponse.status,
      code: classifyStatus(joinResponse.status),
    })
  }
  for await (const frame of readSse(joinResponse.body, signal)) {
    if (!frame.event) continue
    let data: Record<string, unknown> = {}
    try {
      data = frame.data ? JSON.parse(frame.data) as Record<string, unknown> : {}
    } catch {
      continue
    }
    if (frame.event === 'error') {
      const message = typeof data.message === 'string' ? data.message : 'Tabbit PRO 上游返回错误'
      yield { type: 'error', message }
      return
    }
    if (frame.event === 'room_reset_required') {
      yield { type: 'finish', reason: 'stop' }
      return
    }
    if (frame.event === 'event_message_chunk' || frame.event === 'assistant_message_delta') {
      const payload = (data.payload ?? {}) as Record<string, unknown>
      const chunkType = typeof payload.chunk_type === 'string' ? payload.chunk_type : ''
      const chunkPayload = (payload.chunk_payload ?? {}) as Record<string, unknown>
      if (chunkType === 'content') {
        const content = typeof chunkPayload.content === 'string' ? chunkPayload.content : ''
        if (content) yield { type: 'text', text: content }
      } else if (chunkType === 'thinking') {
        const reasoning = typeof chunkPayload.reasoning_content === 'string' ? chunkPayload.reasoning_content : ''
        if (reasoning) yield { type: 'reasoning', text: reasoning }
      } else if (chunkType === 'message_chunk') {
        const content = typeof chunkPayload.content === 'string' ? chunkPayload.content : ''
        if (content) yield { type: 'text', text: content }
      }
    }
  }
}

/**
 * Escape text for the HTML carrier the upstream expects.
 * @param text - the raw text.
 * @returns the escaped text.
 */
function escapeHtml(text: string): string {
  // The HTML entities are spelled out so no editor rewrites them into markup.
  const entities: Record<string, string> = {
    '&': `&${'amp'};`,
    '<': `&${'lt'};`,
    '>': `&${'gt'};`,
  }
  return text.replace(/[&<>]/g, (char) => entities[char] ?? char)
}
