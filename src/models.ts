/** Model catalogs used before an upstream account has been probed. */

import type { ModelEntry } from './types.ts'

/**
 * Sane defaults applied when a fallback or live entry omits context limits,
 * so the runtime compactor never sees a zero-capacity model (which aborts the
 * whole turn with "no context capacity … configure contextWindow").
 */
/**
 * Context window used when a catalog entry omits one.
 *
 * The value is deliberately larger than the smallest upstream limit: the host
 * derives its compaction threshold from the window minus the reserved output
 * minus a fixed headroom, so a window below that headroom leaves no budget at
 * all and every model switch fails to compact.
 */
export const DEFAULT_CONTEXT_WINDOW = 131072
/**
 * Output budget reserved per request.
 *
 * The host reserves these tokens out of the context window before it decides
 * when to compact, so an oversized reservation shrinks the compaction
 * threshold and makes compaction fire on tiny histories.
 */
export const DEFAULT_MAX_TOKENS = 8192

/**
 * Context window of the MuseWork (museai.im) build.
 *
 * Measured live: the international surface accepts prompts of at least
 * 1,140,000 characters (about 285,000 tokens) and rejects nothing below that,
 * so the window is declared from that measurement.
 */
export const LINGXI_GLOBAL_CONTEXT_WINDOW = 262144
/**
 * Context window of the WPS Lingxi domestic build.
 *
 * Measured live: the domestic surface answers prompts of 1,600,000 characters
 * (about 400,000 tokens) without complaint.
 */
export const LINGXI_CN_CONTEXT_WINDOW = 1048576

/**
 * Context window of the Tabbit browser build.
 *
 * The Tabbit chat transport accepts at most roughly 20,000 characters (about
 * 5,000 tokens) of input and answers nothing above that, so the plugin trims
 * every prompt it sends to stay inside the limit.
 *
 * The declared window is deliberately larger than that input limit, because
 * the host derives its compaction threshold from the window minus the
 * reserved output minus a fixed headroom of 65,536 tokens. A window at or
 * below the headroom leaves no budget at all, and then every model switch
 * fails with "no pressure budget" instead of compacting.
 */
export const TABBIT_CONTEXT_WINDOW = 131072
/**
 * Maximum prompt size the Tabbit transport accepts, in characters.
 *
 * Measured live: 20,000 characters still answers, 20,500 does not.
 */
export const TABBIT_MAX_PROMPT_CHARS = 19000

/**
 * Models the WPS Lingxi domestic desktop client exposes, used when the account
 * is offline. Captured live from `GET /api/aioffice/v1/sessions/plans` on
 * lingxi.kdocs.cn — every entry carries the real context window / max output.
 */
export const LINGXI_FALLBACK_MODELS: readonly ModelEntry[] = [
  { id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'deepseek-v4-pro-0813', name: 'DeepSeek V4 Pro', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'qwen3.8_flash', name: 'Qwen3.8-Flash', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'qwen4_max', name: 'Qwen4-Max', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'mimo-v2.6-pro', name: 'Xiaomi MiMo-V2.6 Pro', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true },
  { id: 'GLM-5.4', name: 'GLM-5.4', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'GLM-5.3-Flash', name: 'GLM-5.3-Flash', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'GLM-5.3', name: 'GLM-5.3', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'minimax_m4', name: 'MiniMax-M4', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'doubao_seed_2_1_pro_260628', name: 'Doubao-Seed-2.1 Pro', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'kimi-k3', name: 'Kimi-K3', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'kimi-k3.1-pro', name: 'Kimi-K3.1 Pro', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low' },
  { id: 'hy4', name: 'Hy4', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true },
  { id: 'hy4-flash', name: 'Hy4-Flash', contextWindow: LINGXI_CN_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS, supportsImages: true },
]

/**
 * Models MuseWork (the WPS Lingxi international build at museai.im) exposes.
 * Distinct from the domestic catalog: names, ids and the upstream host all
 * differ. Context / max output are conservative defaults here; a live probe of
 * `GET /api/v1/sessions/plans` refines them once the account is configured.
 */
export const LINGXI_GLOBAL_FALLBACK_MODELS: readonly ModelEntry[] = [
  { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', supportsImages: true, thinkingLevels: ['low', 'medium', 'high', 'extra_high', 'max'], defaultThinkingLevel: 'medium', contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', supportsImages: true, thinkingLevels: ['low', 'medium', 'high', 'extra_high', 'max'], defaultThinkingLevel: 'medium', contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', supportsImages: true, thinkingLevels: ['low', 'medium', 'high', 'extra_high', 'max'], defaultThinkingLevel: 'medium', contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', supportsImages: true, thinkingLevels: ['low', 'medium', 'high', 'extra_high', 'max'], defaultThinkingLevel: 'medium', contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', supportsImages: true, thinkingLevels: ['low', 'medium', 'high', 'extra_high', 'max'], defaultThinkingLevel: 'medium', contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'deepseek-v4-1-flash', name: 'DeepSeek V4.1 Flash', supportsImages: true, thinkingLevels: ['low', 'medium', 'high'], defaultThinkingLevel: 'medium', contextWindow: LINGXI_GLOBAL_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
]

/**
 * Models the Tabbit browser exposes, used when the account is offline. Ids are
 * the exact display names the Tabbit chat API's `selected_model` expects, and
 * each entry carries the selectable reasoning levels the live catalog reports.
 */
export const TABBIT_FALLBACK_MODELS: readonly ModelEntry[] = [
  { id: '默认', name: '默认', supportsImages: true, contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'DeepSeek-V4.1-Flash-1214', name: 'DeepSeek-V4.1-Flash-1214', supportsImages: true, thinkingLevels: ['off', 'low', 'high', 'max'], defaultThinkingLevel: 'low', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Qwen4-Max', name: 'Qwen4-Max', premium: true, supportsImages: true, thinkingLevels: ['off', 'low', 'high', 'xhigh'], defaultThinkingLevel: 'high', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Kimi-K3.1-Pro', name: 'Kimi-K3.1-Pro', premium: true, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'high', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'GLM-5.4', name: 'GLM-5.4', thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'MiniMax-M4', name: 'MiniMax-M4', premium: true, supportsImages: true, thinkingLevels: ['low', 'medium', 'high', 'xhigh', 'max'], defaultThinkingLevel: 'low', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Kimi-K3', name: 'Kimi-K3', premium: true, supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'high', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Hy4', name: 'Hy4', supportsImages: true, thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'GLM-5.3-FlashX', name: 'GLM-5.3-FlashX', supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'max', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'GLM-5.3-Flash', name: 'GLM-5.3-Flash', supportsImages: true, thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'low', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'GLM-5.3', name: 'GLM-5.3', thinkingLevels: ['low', 'high', 'max'], defaultThinkingLevel: 'max', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Qwen3.8-Max', name: 'Qwen3.8-Max', thinkingLevels: ['off', 'low', 'medium', 'xhigh'], defaultThinkingLevel: 'medium', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'MiMo-V2.6-Pro', name: 'MiMo-V2.6-Pro', supportsImages: true, thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'MiMo-V2.6-Flash', name: 'MiMo-V2.6-Flash', supportsImages: true, thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Qwen3.7-Max', name: 'Qwen3.7-Max', thinkingLevels: ['off', 'low', 'medium', 'xhigh'], defaultThinkingLevel: 'medium', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Kimi-K2.7-Code', name: 'Kimi-K2.7-Code', supportsImages: true, thinkingLevels: ['on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'DeepSeek-V4-Pro', name: 'DeepSeek-V4-Pro', thinkingLevels: ['off', 'low', 'high', 'max'], defaultThinkingLevel: 'high', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'LongCat-2.0', name: 'LongCat-2.0', thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Doubao-Seed-2.1-Pro', name: 'Doubao-Seed-2.1-Pro', supportsImages: true, thinkingLevels: ['off', 'low', 'medium', 'high'], defaultThinkingLevel: 'high', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Doubao-Seed-2.1-Turbo', name: 'Doubao-Seed-2.1-Turbo', supportsImages: true, thinkingLevels: ['off', 'low', 'medium', 'high'], defaultThinkingLevel: 'high', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'MiniMax-M3', name: 'MiniMax-M3', supportsImages: true, thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Kimi-K2.6', name: 'Kimi-K2.6', supportsImages: true, thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'Qwen3.5-Plus', name: 'Qwen3.5-Plus', supportsImages: true, thinkingLevels: ['off', 'low', 'medium', 'xhigh'], defaultThinkingLevel: 'medium', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'GLM-5.1', name: 'GLM-5.1', thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'GLM-5.2', name: 'GLM-5.2', thinkingLevels: ['off', 'high', 'max'], defaultThinkingLevel: 'max', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
  { id: 'GLM-5V-Turbo', name: 'GLM-5V-Turbo', supportsImages: true, thinkingLevels: ['off', 'on'], defaultThinkingLevel: 'on', contextWindow: TABBIT_CONTEXT_WINDOW, maxTokens: DEFAULT_MAX_TOKENS },
]

/**
 * Look up one model in a catalog.
 * @param models - the catalog to search.
 * @param id - the model id.
 * @returns the matching entry, when present.
 */
export function findModel(models: readonly ModelEntry[], id: string): ModelEntry | undefined {
  return models.find((model) => model.id === id)
}

/**
 * Whether a Tabbit model needs the v3 (PRO) transport.
 * @param id - the model id.
 * @returns true when the model is a PRO model.
 */
export function isPremiumTabbitModel(id: string): boolean {
  return TABBIT_FALLBACK_MODELS.some((model) => model.id === id && model.premium === true)
}
