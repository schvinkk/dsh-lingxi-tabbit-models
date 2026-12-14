/** Error shape shared by both upstreams. */

/** An upstream failure with the facts the runtime needs to report it. */
export class UpstreamError extends Error {
  /** HTTP status observed at the upstream boundary, when there was one. */
  readonly status: number
  /** Stable failure code. */
  readonly code: string

  /**
   * @param message - human-readable failure text.
   * @param options - status, code and cause of the failure.
   */
  constructor(message: string, options: { status?: number; code?: string; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'UpstreamError'
    this.status = options.status ?? 0
    this.code = options.code ?? 'UNKNOWN'
  }
}

/**
 * Map an HTTP status to a stable failure code.
 * @param status - the observed status.
 * @returns the failure code.
 */
export function classifyStatus(status: number): string {
  if (status === 401 || status === 403) return 'UNAUTHORIZED'
  if (status === 404) return 'NOT_FOUND'
  if (status === 429) return 'RATE_LIMIT'
  if (status >= 500) return 'UPSTREAM_UNAVAILABLE'
  return 'UPSTREAM_ERROR'
}
