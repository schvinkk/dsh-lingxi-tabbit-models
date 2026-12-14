/**
 * Tabbit browser upstream client.
 *
 * A Tabbit account talks to the web app: create a chat room, then stream the
 * answer. PRO models use the v3 room transport, the rest use v1.
 */

import { createHash, randomUUID } from 'node:crypto'
import { attribution } from '../attribution.ts'
import { UpstreamError, classifyStatus } from '../errors.ts'
import { TABBIT_FALLBACK_MODELS, findModel, tabbitModelId } from '../models.ts'
import { readSse } from '../sse.ts'
import type { ModelEntry, TabbitAccount } from '../types.ts'

const PATH_MODELS = '/proxy/v1/model_config/models'
const PATH_PANEL_SESSION = '/panel/session'
const PATH_V1_COMPLETION = '/api/v1/chat/completion'
const PATH_V3_ROOMS = '/api/v3/chat/rooms'

/** Default Tabbit web origin. */
export const TABBIT_BASE = 'https://web.tabbit.com'
/** Browser-shaped user agent the upstream expects. */
export const TABBIT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Chrome/149.0.0.0 Safari/537.36'
/** Default Chrome client id of the consistency header. */
export const TABBIT_CLIENT_ID = 'tabbit-browser'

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
 * @param account - the stored account.
 * @param signal - abort signal.
 * @returns the catalog entries.
 */
export async function listModels(account: TabbitAccount, signal?: AbortSignal): Promise<ModelEntry[]> {
  const base = baseFor(account)
  const response = await fetch(`${base}${PATH_MODELS}?a=0&scene=generate_image`, {
    method: 'GET',
    headers: headersFor(base, account, { Accept: 'application/json' }),
    signal,
  })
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
    const displayName = typeof item === 'string'
      ? item
      : readString(item, ['display_name', 'id', 'model', 'name'])
    if (!displayName) continue
    const id = tabbitModelId(displayName)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const known = findModel(TABBIT_FALLBACK_MODELS, id)
    entries.push({
      id,
      name: displayName,
      premium: known?.premium,
      supportsImages: known?.supportsImages,
    })
  }
  return entries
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

  const routerState = ['', { children: ['newtab', { children: ['__PAGE__', {}, null, null] }, null, null] }, null, null, true]
  const initResponse = await fetch(`${base}/session/${roomId}?_rsc=kfw4t`, {
    method: 'GET',
    headers: headersFor(base, account, {
      rsc: '1',
      'next-url': '/newtab',
      'next-router-state-tree': encodeURIComponent(JSON.stringify(routerState)),
      Accept: '*/*',
      Referer: `${base}/newtab`,
    }),
    signal,
  })
  await initResponse.body?.cancel()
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
  options: { account: TabbitAccount; roomId: string; prompt: string; model: string },
  signal?: AbortSignal,
): AsyncGenerator<TabbitEvent> {
  const { account, roomId, prompt, model } = options
  const base = baseFor(account)
  const payload = {
    chat_session_id: roomId,
    message_id: null,
    content: prompt,
    selected_model: model,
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
  const response = await fetch(`${base}${PATH_V1_COMPLETION}`, {
    method: 'POST',
    headers: chatHeaders(base, account, roomId),
    body: JSON.stringify(payload),
    signal,
  })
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
  options: { account: TabbitAccount; roomId: string; prompt: string; model: string },
  signal?: AbortSignal,
): AsyncGenerator<TabbitEvent> {
  const { account, roomId, prompt, model } = options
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
      references: [],
      metadatas: { html_content: `<p>${escapeHtml(prompt)}</p>` },
      page_info_list: [],
      is_mobile: false,
      agent_mode: false,
    },
  }
  let runResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/runs`, {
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
    const retryAfter = Math.max(10, Number(runResponse.headers.get('Retry-After') ?? '15') || 15)
    await runResponse.body?.cancel()
    await delay(retryAfter * 1000, signal)
    runResponse = await fetch(`${base}${PATH_V3_ROOMS}/${roomId}/runs`, {
      method: 'POST',
      headers: headersFor(base, account, {
        'Content-Type': 'application/json',
        'X-Req-Ctx': 'MS42LjIwKDEwMTA2MDIwKQ==',
        Referer: `${base}/session/${roomId}`,
      }),
      body: JSON.stringify(runPayload),
      signal,
    })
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

/**
 * Wait for a while, honouring an abort signal.
 * @param ms - the delay in milliseconds.
 * @param signal - abort signal.
 */
async function delay(ms: number, signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    }, { once: true })
  })
}
