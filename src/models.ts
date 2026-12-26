/** Model catalogs used before an upstream account has been probed. */

import type { ModelEntry } from './types.ts'

/** Models the WPS Lingxi desktop client exposes, used when the account is offline. */
export const LINGXI_FALLBACK_MODELS: readonly ModelEntry[] = [
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash' },
]

/** Models the Tabbit browser exposes, used when the account is offline. */
export const TABBIT_FALLBACK_MODELS: readonly ModelEntry[] = [
  { id: 'best', name: 'Best (自动选择)' },
  { id: 'kimi-k3', name: 'Kimi K3', premium: true },
  { id: 'longcat-2-0', name: 'LongCat 2.0' },
  { id: 'glm-5-2', name: 'GLM 5.2' },
  { id: 'qwen3-7-max', name: 'Qwen3 7 Max' },
  { id: 'kimi-k2-7-code', name: 'Kimi K2.7 Code' },
  { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', premium: true },
  { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash' },
  { id: 'doubao-seed-2-1-pro', name: 'Doubao Seed 2.1 Pro', premium: true },
  { id: 'doubao-seed-2-1-turbo', name: 'Doubao Seed 2.1 Turbo' },
  { id: 'minimax-m3', name: 'MiniMax M3' },
  { id: 'glm-5-1', name: 'GLM 5.1' },
  { id: 'glm-5v-turbo', name: 'GLM 5V Turbo', supportsImages: true },
  { id: 'kimi-k2-6', name: 'Kimi K2.6' },
  { id: 'kimi-k2-5', name: 'Kimi K2.5' },
  { id: 'minimax-m2-7', name: 'MiniMax M2.7' },
  { id: 'doubao-seed-2-0-lite', name: 'Doubao Seed 2.0 Lite' },
  { id: 'qwen3-5-plus', name: 'Qwen3.5 Plus' },
  { id: 'longcat-flash-chat', name: 'LongCat Flash Chat' },
  { id: 'longcat-flash-thinking', name: 'LongCat Flash Thinking' },
]

/**
 * Display names returned by the Tabbit model catalog, mapped to the model ids
 * the Tabbit chat API expects. The upstream catalog speaks display names, but
 * `selected_model` only accepts ids.
 */
export const TABBIT_DISPLAY_NAME_IDS: Readonly<Record<string, string>> = {
  '默认': 'best',
  // 国际站把默认模型显示为 Default，提交值也必须是 Default（小写 default 会被拒）。
  'Default': 'Default',
  'Kimi-K3': 'kimi-k3',
  'LongCat-2.0': 'longcat-2-0',
  'GLM-5.2': 'glm-5-2',
  'Qwen3.7-Max': 'qwen3-7-max',
  'Kimi-K2.7-Code': 'kimi-k2-7-code',
  'DeepSeek-V4-Pro': 'deepseek-v4-pro',
  'DeepSeek-V4-Flash': 'deepseek-v4-flash',
  'Doubao-Seed-2.1-Pro': 'doubao-seed-2-1-pro',
  'Doubao-Seed-2.1-Turbo': 'doubao-seed-2-1-turbo',
  'MiniMax-M3': 'minimax-m3',
  'GLM-5.1': 'glm-5-1',
  'GLM-5V-Turbo': 'glm-5v-turbo',
  'Kimi-K2.6': 'kimi-k2-6',
  'Kimi-K2.5': 'kimi-k2-5',
  'MiniMax-M2.7': 'minimax-m2-7',
  'Doubao-Seed-2.0-lite': 'doubao-seed-2-0-lite',
  'Qwen3.5-Plus': 'qwen3-5-plus',
  'LongCat-Flash-Chat': 'longcat-flash-chat',
  'LongCat-Flash-Thinking': 'longcat-flash-thinking',
}

/**
 * Convert one Tabbit display name into the model id used by the chat API.
 * @param displayName - the display name from the Tabbit catalog.
 * @returns the canonical model id.
 */
export function tabbitModelId(displayName: string): string {
  const known = TABBIT_DISPLAY_NAME_IDS[displayName]
  if (known) return known
  return displayName.trim().toLowerCase().replace(/[\s.]+/g, '-')
}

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
