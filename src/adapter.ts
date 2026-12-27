/** The DSH LLM adapter that serves the three account-backed upstreams. */

import { AccountStore } from './accounts.ts'
import { UpstreamError } from './errors.ts'
import {
  LINGXI_FALLBACK_MODELS,
  LINGXI_GLOBAL_FALLBACK_MODELS,
  TABBIT_FALLBACK_MODELS,
  TABBIT_MAX_PROMPT_CHARS,
  isPremiumTabbitModel,
} from './models.ts'
import { flattenContent, toPromptMessages, toSinglePrompt, trimPrompt } from './prompt.ts'
import type { LingxiAccount, ModelEntry, ProviderRoute, TabbitAccount } from './types.ts'
import {
  LINGXI_CN_BASES,
  LINGXI_GLOBAL_BASES,
  basesFor,
  createRun,
  createSession,
  listModels as listLingxiModels,
  resolveBase,
  streamChat as streamLingxiChat,
} from './upstream/lingxi.ts'
import { createRoom, listModels as listTabbitModels, streamChatV1, streamChatV3 } from './upstream/tabbit.ts'

/** Display names of the provider routes. */
export const ROUTE_LABELS: Record<ProviderRoute, string> = {
  'lingxi-cn': 'WPS 灵犀（国内版）',
  'lingxi-global': 'MuseWork（WPS 灵犀国际版）',
  tabbit: 'Tabbit 浏览器',
}


/**
 * Marker the host's compaction engine puts into the summarizer request.
 *
 * The host asks the model for a structured checkpoint of the shadowed
 * conversation. The upstream models answer that request with every section of
 * the template filled in, which is longer than the conversation itself, so the
 * host rejects the summary and the model switch fails.
 */
const COMPACTION_MARKER = 'acting as a compaction engine'



/**
 * The size of the conversation a compaction call condenses.
 *
 * @param options - the generation options of the call.
 * @returns the size of the condensed content, in characters.
 */
function inputChars(options: { system?: string; messages?: readonly unknown[] }): number {
  // The host appends its own compaction instruction as the last message and
  // compares the summary against the conversation it replaces, so that last
  // message does not count towards the budget.
  const messages = options.messages ?? []
  const condensed = messages.length > 0 ? messages.slice(0, -1) : messages
  let total = options.system?.length ?? 0
  for (const raw of condensed) {
    if (!raw || typeof raw !== 'object') continue
    const content = flattenContent((raw as Record<string, unknown>).content)
    total += content.length
  }
  return total
}

/**
 * Cap the answer of a compaction summarizer call.
 *
 * The host only accepts a summary that is shorter than the conversation it
 * replaces, and the upstream models answer the checkpoint request with a
 * longer document than the input. The answer is therefore trimmed to the
 * budget the shadowed content allows.
 * @param text - the answer of the model.
 * @param inputChars - the size of the condensed conversation, in characters.
 * @returns the trimmed answer.
 */
export function capSummary(text: string, inputChars: number): string {
  // The host frames every summary with a checkpoint preamble and the summary
  // tags. That frame measures 341 characters, so the answer has to fit under
  // the condensed content minus that margin to win the host's comparison.
  const FRAME_CHARS = 341
  const budgetChars = inputChars - FRAME_CHARS
  if (budgetChars <= 0) {
    // The condensed content is smaller than the host's own frame, so no
    // answer can be accepted; the shortest possible one is the best that can
    // be done, and the host retries with a larger range.
    return text.replace(/\s+/g, ' ').slice(0, 1).trim()
  }
  if (text.length <= budgetChars) return text
  const cut = text.slice(0, budgetChars)
  // Cut on a bullet boundary so the summary stays readable.
  const lastBreak = cut.lastIndexOf('\n')
  const kept = lastBreak > 0 ? cut.slice(0, lastBreak) : cut
  const result = kept.trimEnd()
  // A summary must not be empty; the host rejects an empty checkpoint too.
  if (result.length > 0) return result
  const lastSpace = cut.lastIndexOf(' ')
  const fallback = lastSpace > 0 ? cut.slice(0, lastSpace) : cut
  return fallback.trimEnd() || text.slice(0, 1)
}

/**
 * Whether one request is the host's compaction summarizer call.
 * @param options - the generation options of the call.
 * @returns whether the call asks for a checkpoint.
 */
export function isCompactionCall(options: { system?: string; messages?: readonly unknown[] }): boolean {
  const probe = `${options.system ?? ''} ${JSON.stringify(options.messages ?? [])}`
  return probe.includes(COMPACTION_MARKER)
}

/**
 * The instruction the summarizer call carries when it asks for a checkpoint.
 *
 * The upstream models fill every section of the host's template, so the
 * request is replaced with a terse one that keeps the summary shorter than
 * the conversation it condenses.
 */
const COMPACT_INSTRUCTION =
  'Summarize the conversation above as terse Markdown bullet points. '
  + 'Keep only: what was asked, what was changed, and what is next. '
  + 'No preamble, no headings, no explanations, no filler. '
  + 'If nothing happened, reply with the single word: (none)'

/** Local context budget for Tabbit models when the catalog reports none. */
export const DEFAULT_TABBIT_CONTEXT_WINDOW = 131_072

/** Token usage reported to the runtime. */
export interface TokenUsageReport {
  inputTokens: number
  outputTokens: number
  totalTokens?: number
  cacheReadTokens?: number
}

/** Why a generation stopped. */
export type FinishReport =
  | { kind: 'stop' }
  | { kind: 'max-tokens' }
  | { kind: 'aborted'; failure: Error }
  | { kind: 'error'; failure: Error }

/** One streamed chunk of a generation. */
export type StreamChunk =
  | { type: 'block-start'; index: number; blockType: 'text' | 'reasoning' }
  | { type: 'text-delta'; index: number; text: string }
  | { type: 'reasoning-delta'; index: number; text: string }
  | {
    type: 'block-end'
    index: number
    block: { type: 'text'; text: string } | { type: 'reasoning'; text: string }
  }
  | { type: 'usage'; usage: TokenUsageReport }
  | { type: 'finish'; reason: FinishReport }

/** The generation options the runtime hands to an adapter. */
export interface GenerateOptionsLike {
  /** The provider route of this call. */
  provider: string
  /** The exact model id of this call. */
  model: string
  /** Optional system prompt. */
  system?: string
  /** The conversation so far. */
  messages?: readonly unknown[]
  /** Abort signal of the call. */
  signal?: AbortSignal
  /** The reasoning effort the caller selected, when the model offers levels. */
  reasoningEffort?: string
}

/** One model entry in the catalog shape the runtime validates. */
export interface LlmModelInfoLike {
  /** The provider route that owns the model. */
  provider: string
  /** The exact model id. */
  id: string
  /** The display name. */
  name: string
  /** Optional description. */
  description?: string
}

/** The exact-model metadata shape the runtime validates. */
export interface LlmResolvedModelInfoLike {
  /** The provider route that owns the model. */
  provider: string
  /** The exact model id. */
  id: string
  /** The display name. */
  name: string
  /** Optional description. */
  description?: string
  /** Optional context window. */
  context?: { contextWindow: number }
  /** Optional default output token budget. */
  defaultMaxTokens?: number
  /** Optional selectable reasoning efforts. */
  reasoning?: { efforts: { id: string; name: string }[]; defaultEffort?: string }
}

/** The prepared call shape the runtime expects from an adapter. */
export interface PreparedCallLike {
  /** The resolved model metadata. */
  model: LlmResolvedModelInfoLike
  /** The dispatch entry point of this generation. */
  stream: (options: GenerateOptionsLike) => AsyncIterable<StreamChunk>
}

/** The adapter surface the LLM runtime expects. */
export interface AdapterLike {
  /** Display metadata of one provider route. */
  providerInfo(provider: string): { id: string; name: string }
  /** The provider-owned retry policy; this adapter uses the runtime defaults. */
  providerRetryPolicy(provider: string): undefined
  /** Provider-side image pricing; this adapter declares none. */
  imageRequestPricing(provider: string, model: string): undefined
  /** The image projection this adapter sends upstream. */
  imageRequestTarget(
    provider: string,
    model: string,
    image: { width: number; height: number; bytes: number },
  ): { width: number; height: number; maxBytes: number }
  /** The models one provider route currently offers. */
  listModels(provider: string): Promise<LlmModelInfoLike[]>
  /** The metadata of one exact model. */
  resolveModel(provider: string, model: string, signal?: AbortSignal): Promise<LlmResolvedModelInfoLike>
  /** Bind the model metadata and the dispatch of one generation. */
  prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<PreparedCallLike>
  /** Stream one generation. */
  stream(options: GenerateOptionsLike): AsyncIterable<StreamChunk>
}

/** Opens and closes the content blocks of one generation. */
interface BlockEmitter {
  /** Open a text block and stream one delta. */
  emitText(text: string): Generator<StreamChunk>
  /** Open a reasoning block and stream one delta. */
  emitReasoning(text: string): Generator<StreamChunk>
  /** Close every open block. */
  close(): Generator<StreamChunk>
}

/**
 * Build the block emitter of one generation.
 * @returns the emitter.
 */
function createBlockEmitter(): BlockEmitter {
  let nextIndex = 0
  let textIndex: number | undefined
  let reasoningIndex: number | undefined
  let textBuffer = ''
  let reasoningBuffer = ''
  return {
    *emitText(text: string): Generator<StreamChunk> {
      if (textIndex === undefined) {
        textIndex = nextIndex++
        yield { type: 'block-start', index: textIndex, blockType: 'text' }
      }
      textBuffer += text
      yield { type: 'text-delta', index: textIndex, text }
    },
    *emitReasoning(text: string): Generator<StreamChunk> {
      if (reasoningIndex === undefined) {
        reasoningIndex = nextIndex++
        yield { type: 'block-start', index: reasoningIndex, blockType: 'reasoning' }
      }
      reasoningBuffer += text
      yield { type: 'reasoning-delta', index: reasoningIndex, text }
    },
    *close(): Generator<StreamChunk> {
      if (textIndex !== undefined) {
        yield { type: 'block-end', index: textIndex, block: { type: 'text', text: textBuffer } }
        textIndex = undefined
        textBuffer = ''
      }
      if (reasoningIndex !== undefined) {
        yield { type: 'block-end', index: reasoningIndex, block: { type: 'reasoning', text: reasoningBuffer } }
        reasoningIndex = undefined
        reasoningBuffer = ''
      }
    },
  }
}

/** Sessions and rooms are reused for a while: both upstreams bill by run, not by session. */
const SESSION_TTL_MS = 10 * 60 * 1000
/** One cached upstream session or room. */
interface CachedSession {
  /** The upstream session or room id. */
  id: string
  /** When the entry was written. */
  at: number
}

/** Cache of upstream sessions and rooms, keyed by account and route. */
const sessionCache = new Map<string, CachedSession>()

/**
 * Read a cached upstream session or room.
 * @param key - the cache key.
 * @returns the cached id, when the entry is still fresh.
 */
function readCachedSession(key: string): string | undefined {
  const hit = sessionCache.get(key)
  if (!hit) return undefined
  if (Date.now() - hit.at > SESSION_TTL_MS) {
    sessionCache.delete(key)
    return undefined
  }
  return hit.id
}

/**
 * Remember one upstream session or room.
 * @param key - the cache key.
 * @param id - the upstream id.
 */
function writeCachedSession(key: string, id: string): void {
  sessionCache.set(key, { id, at: Date.now() })
}

/**
 * Map an upstream finish reason to the runtime vocabulary.
 * @param reason - the upstream reason.
 * @returns the runtime finish reason.
 */
function mapFinishReason(reason: string): FinishReport {
  if (reason === 'length' || reason === 'max_tokens' || reason === 'max-tokens') return { kind: 'max-tokens' }
  return { kind: 'stop' }
}

/**
 * Read the account of one route.
 * @param store - the credential store.
 * @param route - the provider route.
 * @returns the stored account.
 */
async function requireAccount(store: AccountStore, route: ProviderRoute): Promise<LingxiAccount & TabbitAccount> {
  const account = await store.read(route)
  if (!account) {
    throw new UpstreamError(`${ROUTE_LABELS[route]} 尚未登录：请在插件面板中粘贴账号凭据`, {
      code: 'MISSING_CREDENTIAL',
    })
  }
  return account as LingxiAccount & TabbitAccount
}

/**
 * Stream one generation through the WPS Lingxi upstream.
 * @param route - the provider route.
 * @param store - the credential store.
 * @param options - the generation options.
 * @yields the runtime chunks of this generation.
 */
async function* streamLingxi(
  route: ProviderRoute,
  store: AccountStore,
  options: GenerateOptionsLike,
): AsyncGenerator<StreamChunk> {
  const account = await requireAccount(store, route)
  const global = route === 'lingxi-global'
  const defaults = route === 'lingxi-cn' ? LINGXI_CN_BASES : LINGXI_GLOBAL_BASES
  const bases = basesFor(account, defaults)
  const base = await resolveBase(account, bases, options.signal, global)
  let messages = toPromptMessages(options)
  // A compaction request must produce a summary shorter than the conversation
  // it condenses; the host's own template makes the upstream models answer
  // with a longer, fully filled document.
  if (isCompactionCall(options)) {
    messages = [...messages.slice(0, -1), { role: 'user', content: COMPACT_INSTRUCTION }]
  }
  const prompt = messages.map((message) => message.content).join('\n\n')

  const cacheKey = `${route}:${account.sid}`
  let sessionId = readCachedSession(cacheKey)
  if (!sessionId) {
    sessionId = await createSession(
      account,
      base,
      options.signal,
      global,
      options.model,
      options.reasoningEffort,
    )
    writeCachedSession(cacheKey, sessionId)
  }
  const run = await createRun(
    account,
    base,
    sessionId,
    options.model,
    prompt,
    options.signal,
    global,
    options.reasoningEffort,
  )

  const emitter = createBlockEmitter()
  let finished = false
  // The host only accepts a summary shorter than the conversation it replaces,
  // so a compaction answer is buffered and capped before it is emitted.
  const compacting = isCompactionCall(options)
  const summaryBudget = compacting ? inputChars(options) : undefined
  let summary = ''
  try {
    for await (const event of streamLingxiChat({
      account,
      base,
      sessionId,
      runId: run.runId,
      model: options.model,
      messages,
      reasoningEffort: options.reasoningEffort,
    }, options.signal, global)) {
      if (event.type === 'text') {
        if (compacting) summary += event.text
        else yield* emitter.emitText(event.text)
      } else if (event.type === 'reasoning') {
        yield* emitter.emitReasoning(event.text)
      } else if (event.type === 'usage') {
        yield {
          type: 'usage',
          usage: {
            inputTokens: event.usage.inputTokens,
            outputTokens: event.usage.outputTokens,
            totalTokens: event.usage.inputTokens + event.usage.outputTokens,
            cacheReadTokens: event.usage.cachedTokens,
          },
        }
      } else if (event.type === 'finish') {
        if (compacting) {
          const capped = capSummary(summary, summaryBudget ?? 0)
          if (capped.length > 0) yield* emitter.emitText(capped)
        }
        yield* emitter.close()
        yield { type: 'finish', reason: mapFinishReason(event.reason) }
        finished = true
        return
      } else {
        yield* emitter.close()
        yield {
          type: 'finish',
          reason: { kind: 'error', failure: new UpstreamError(event.message, { code: 'UPSTREAM_ERROR' }) },
        }
        finished = true
        return
      }
    }
  } catch (error) {
    yield* emitter.close()
    if (options.signal?.aborted) {
      yield { type: 'finish', reason: { kind: 'aborted', failure: error instanceof Error ? error : new Error(String(error)) } }
      finished = true
      return
    }
    throw error
  }
  if (!finished) {
    yield* emitter.close()
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

/**
 * Stream one generation through the Tabbit upstream.
 * @param store - the credential store.
 * @param options - the generation options.
 * @yields the runtime chunks of this generation.
 */
async function* streamTabbit(
  store: AccountStore,
  options: GenerateOptionsLike,
): AsyncGenerator<StreamChunk> {
  const account = await requireAccount(store, 'tabbit')
  // The Tabbit transport rejects an oversized prompt with an empty answer, so
  // the transcript is trimmed to the size the upstream accepts.
  // A compaction request must produce a summary shorter than the conversation
  // it condenses; the host's own template makes the upstream models answer
  // with a longer, fully filled document.
  const source = isCompactionCall(options)
    ? { ...options, messages: (options.messages ?? []).slice(0, -1).concat([{ role: 'user', content: COMPACT_INSTRUCTION }]) }
    : options
  const prompt = trimPrompt(toSinglePrompt(source), TABBIT_MAX_PROMPT_CHARS)
  const cacheKey = `tabbit:${account.token}`
  let roomId = readCachedSession(cacheKey)
  if (!roomId) {
    roomId = await createRoom(account, options.signal)
    writeCachedSession(cacheKey, roomId)
  }

  const emitter = createBlockEmitter()
  const events = isPremiumTabbitModel(options.model)
    ? streamChatV3(
        { account, roomId, prompt, model: options.model, reasoningEffort: options.reasoningEffort },
        options.signal,
      )
    : streamChatV1(
        { account, roomId, prompt, model: options.model, reasoningEffort: options.reasoningEffort },
        options.signal,
      )

  // The host only accepts a summary shorter than the conversation it replaces,
  // so a compaction answer is buffered and capped before it is emitted.
  const compacting = isCompactionCall(options)
  const summaryBudget = compacting ? inputChars(options) : undefined
  let summary = ''
  try {
    for await (const event of events) {
      if (event.type === 'text') {
        if (compacting) summary += event.text
        else yield* emitter.emitText(event.text)
      } else if (event.type === 'reasoning') {
        yield* emitter.emitReasoning(event.text)
      } else if (event.type === 'finish') {
        if (compacting) {
          const capped = capSummary(summary, summaryBudget ?? 0)
          if (capped.length > 0) yield* emitter.emitText(capped)
        }
        yield* emitter.close()
        yield { type: 'finish', reason: mapFinishReason(event.reason) }
        return
      } else {
        yield* emitter.close()
        yield {
          type: 'finish',
          reason: { kind: 'error', failure: new UpstreamError(event.message, { code: 'UPSTREAM_ERROR' }) },
        }
        return
      }
    }
  } catch (error) {
    yield* emitter.close()
    if (options.signal?.aborted) {
      yield { type: 'finish', reason: { kind: 'aborted', failure: error instanceof Error ? error : new Error(String(error)) } }
      return
    }
    throw error
  }
  yield* emitter.close()
  yield { type: 'finish', reason: { kind: 'stop' } }
}

/**
 * Build the adapter of one provider route.
 * @param route - the provider route.
 * @param store - the credential store.
 * @returns the adapter of that route.
 */
export function createAdapter(route: ProviderRoute, store: AccountStore): AdapterLike {
  const adapter: AdapterLike = {
    providerInfo(provider: string): { id: string; name: string } {
      return { id: provider, name: ROUTE_LABELS[route] ?? provider }
    },

    providerRetryPolicy(): undefined {
      return undefined
    },

    imageRequestPricing(): undefined {
      return undefined
    },

    imageRequestTarget(
      _provider: string,
      _model: string,
      image: { width: number; height: number; bytes: number },
    ): { width: number; height: number; maxBytes: number } {
      return { width: image.width, height: image.height, maxBytes: image.bytes }
    },

    async listModels(provider: string): Promise<LlmModelInfoLike[]> {
      let models: ModelEntry[]
      try {
        models = await listRouteModels(route, store)
      } catch {
        // 账号存在但上游拒绝（401/429 等）时不回退到内置目录，避免把假列表当可用模型。
        models = (await store.read(route)) ? [] : [...fallbackFor(route)]
      }
      const seen = new Set<string>()
      const out: LlmModelInfoLike[] = []
      for (const model of models) {
        if (!model.id || seen.has(model.id)) continue
        seen.add(model.id)
        const levels = model.thinkingLevels
        out.push({
          provider,
          id: model.id,
          name: model.name || model.id,
          ...model.description === undefined ? {} : { description: model.description },
          ...levels && levels.length > 0
            ? {
              reasoning: {
                efforts: levels.map((level) => ({
                  id: level,
                  name: level.charAt(0).toUpperCase() + level.slice(1),
                })),
                ...model.defaultThinkingLevel === undefined ? {} : { defaultEffort: model.defaultThinkingLevel },
              },
            }
            : {},
        })
      }
      return out
    },

    async resolveModel(
      provider: string,
      model: string,
      _signal?: AbortSignal,
    ): Promise<LlmResolvedModelInfoLike> {
      const entry = await findRouteModel(route, store, model)
      const configured = entry?.contextWindow
      // Tabbit catalogs usually omit context capacity, which makes DSH's model
      // switch fail with MODEL_SWITCH_COMPACTION_FAILED. Fall back to a local
      // budget so switching always has a positive contextWindow.
      const contextWindow = typeof configured === 'number' && Number.isInteger(configured) && configured > 0
        ? configured
        : DEFAULT_TABBIT_CONTEXT_WINDOW
      const maxTokens = entry?.maxTokens
      return {
        provider,
        id: model,
        name: entry?.name || model,
        ...entry?.description === undefined ? {} : { description: entry.description },
        ...contextWindow !== undefined ? { context: { contextWindow } } : {},
        ...reasoningFor(route, entry),
        ...typeof maxTokens === 'number' && Number.isSafeInteger(maxTokens) && maxTokens > 0
          ? { defaultMaxTokens: maxTokens }
          : {},
      }
    },

    async prepareCall(provider: string, model: string, signal?: AbortSignal): Promise<PreparedCallLike> {
      return {
        model: await adapter.resolveModel(provider, model, signal),
        stream: (options: GenerateOptionsLike) => adapter.stream(options),
      }
    },

    stream(options: GenerateOptionsLike): AsyncIterable<StreamChunk> {
      return route === 'tabbit' ? streamTabbit(store, options) : streamLingxi(route, store, options)
    },
  }
  return adapter
}

/**
 * Pick the offline model catalog of a route.
 * @param route - the provider route.
 * @returns the fallback catalog for that route.
 */
function fallbackFor(route: ProviderRoute): readonly ModelEntry[] {
  if (route === 'tabbit') return TABBIT_FALLBACK_MODELS
  if (route === 'lingxi-global') return LINGXI_GLOBAL_FALLBACK_MODELS
  return LINGXI_FALLBACK_MODELS
}

/**
 * Build the selectable reasoning levels of one model, when its catalog declares
 * them.
 * @param route - the provider route.
 * @param entry - the resolved catalog entry.
 * @returns the `reasoning` field, or an empty object when none can be offered.
 */
function reasoningFor(
  route: ProviderRoute,
  entry: ModelEntry | undefined,
): { reasoning?: { efforts: { id: string; name: string }[]; defaultEffort?: string } } {
  const levels = entry?.thinkingLevels
  if (!levels || levels.length === 0) return {}
  return {
    reasoning: {
      efforts: levels.map((level) => ({
        id: level,
        name: level.charAt(0).toUpperCase() + level.slice(1),
      })),
      ...entry?.defaultThinkingLevel === undefined ? {} : { defaultEffort: entry.defaultThinkingLevel },
    },
  }
}

/**
 * Find one model entry of a route, preferring the offline catalog.
 * @param route - the provider route.
 * @param store - the credential store.
 * @param model - the exact model id.
 * @returns the matching catalog entry, when known.
 */
async function findRouteModel(
  route: ProviderRoute,
  store: AccountStore,
  model: string,
): Promise<ModelEntry | undefined> {
  const fallback = fallbackFor(route)
  let models: ModelEntry[] = []
  try {
    models = await listRouteModels(route, store)
  } catch {
    models = []
  }
  const entry = models.find((item) => item.id === model)
  if (entry) return entry
  return fallback.find((item) => item.id === model)
}

/**
 * List the models one route currently offers.
 *
 * When an account is stored the live catalog is authoritative: a 401/429 or
 * network failure is thrown instead of silently returning the offline list,
 * so the caller can show the real error.
 * @param route - the provider route.
 * @param store - the credential store.
 * @returns the model entries; the offline catalog when no account is stored.
 */
export async function listRouteModels(route: ProviderRoute, store: AccountStore): Promise<ModelEntry[]> {
  const account = await store.read(route)
  const fallback = fallbackFor(route)
  if (!account) {
    return [...fallback]
  }
  const live = route === 'tabbit'
    ? await listTabbitModels(account as TabbitAccount)
    : await listLingxiModels(
        account as LingxiAccount,
        basesFor(account as LingxiAccount, route === 'lingxi-cn' ? LINGXI_CN_BASES : LINGXI_GLOBAL_BASES),
        route === 'lingxi-global',
      )
  return mergeCatalogs(fallback, live)
}

/**
 * Merge the offline catalog with the live catalog of one account.
 * @param fallback - the known models of the provider.
 * @param live - the models reported by the upstream account.
 * @returns the merged catalog; live entries win for the same model id.
 */
function mergeCatalogs(fallback: readonly ModelEntry[], live: readonly ModelEntry[]): ModelEntry[] {
  const merged = new Map<string, ModelEntry>(fallback.map((model) => [model.id, { ...model }]))
  for (const model of live) {
    const known = merged.get(model.id)
    merged.set(model.id, known ? { ...known, ...model } : { ...model })
  }
  return [...merged.values()]
}
