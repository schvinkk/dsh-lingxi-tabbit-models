/**
 * Product attribution carried on every upstream request.
 *
 * The harness sends its own identity as `User-Agent` on provider traffic. These
 * upstreams reject requests that do not look like their desktop client, so the
 * browser-shaped `User-Agent` stays in place and the harness identity travels
 * in a dedicated header instead.
 */

import { createRequire } from 'node:module'

/** Product token identifying the harness. */
export const HARNESS_PRODUCT = 'deepseek-harness'

/** Repository home of the harness. */
export const HARNESS_URL = 'https://github.com/deepseek-ai/deepseek-harness'

/** Plugin version, used so upstream logs can name the integration. */
export const PLUGIN_VERSION = '0.1.2'

/**
 * Build the attribution value sent on every upstream request.
 * @returns the `product/version (+url)` token.
 */
export function attribution(): string {
  let version = PLUGIN_VERSION
  try {
    const require = createRequire(import.meta.url)
    const pkg = require('../package.json') as { version?: string }
    if (typeof pkg.version === 'string' && pkg.version.length > 0) version = pkg.version
  } catch {
    // A missing manifest is not fatal: the fallback version still identifies us.
  }
  return `${HARNESS_PRODUCT}/${version} (+${HARNESS_URL})`
}
