/** Shared value types for the account-backed model plugin. */

/** Provider routes this plugin registers with the DSH LLM runtime. */
export const PROVIDER_ROUTES = ['lingxi-cn', 'lingxi-global', 'tabbit'] as const

/** One registered provider route. */
export type ProviderRoute = (typeof PROVIDER_ROUTES)[number]

/** A stored WPS Lingxi account. */
export interface LingxiAccount {
  /** `wps_sid` cookie value of the signed-in WPS session. */
  sid: string
  /** Full `Cookie` header copied from the browser, used verbatim when present. */
  cookie?: string
  /** WPS user id, when the user also copied it. */
  uid?: string
  /** Bearer token of the international MuseWork build (localStorage `musa_auth`). */
  accessToken?: string
  /** Stable device fingerprint bound to this account. */
  deviceId?: string
  /** Override the upstream base URL (overseas builds may serve another host). */
  baseUrl?: string
}

/** A stored Tabbit account. */
export interface TabbitAccount {
  /** `token` cookie: the Tabbit session JWT. */
  token: string
  /** `next-auth.session-token` cookie, when the browser has one. */
  sessionToken?: string
  /** Device id used for the Chrome consistency header. */
  deviceId?: string
  /** Chrome client id used for the Chrome consistency header. */
  clientId?: string
  /** Override the upstream base URL. */
  baseUrl?: string
}

/** Either account shape, as stored in the credential record payload. */
export type StoredAccount = LingxiAccount | TabbitAccount

/** One model offered by an upstream account. */
export interface ModelEntry {
  /** Model id sent to the upstream API. */
  id: string
  /** Human-readable model name. */
  name: string
  /** Optional one-line description. */
  description?: string
  /** Provider context window in tokens, when the upstream reports one. */
  contextWindow?: number
  /** Maximum output tokens, when the upstream reports one. */
  maxTokens?: number
  /** Whether the model accepts image input. */
  supportsImages?: boolean
  /** Whether the model needs the Tabbit v3 (PRO) transport. */
  premium?: boolean
  /** Selectable reasoning-effort level ids the upstream offers, least to greatest. */
  thinkingLevels?: readonly string[]
  /** The upstream's default reasoning-effort level for this model. */
  defaultThinkingLevel?: string
}

/** Dashboard-facing account state. */
export interface AccountStatus {
  /** Which route the account belongs to. */
  id: ProviderRoute
  /** Human-readable route name. */
  label: string
  /** Whether a credential record exists. */
  configured: boolean
  /** Short line about the stored account. */
  detail?: string
  /** Last upstream error, when the status probe failed. */
  error?: string
}
