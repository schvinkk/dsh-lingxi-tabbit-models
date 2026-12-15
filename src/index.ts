/** Host half: account-backed providers for WPS Lingxi and Tabbit. */

import { AccountStore } from './accounts.ts'
import { createAdapter } from './adapter.ts'
import { LoginManager } from './login/session.ts'
import { registerRoutes } from './routes.ts'
import { PROVIDER_ROUTES } from './types.ts'

/** Plugin name reported to the runtime. */
export const name = 'dsh-lingxi-tabbit-models'

/** Services this half needs. */
export const inject = ['credentials', 'llm', 'webServer']

/**
 * Register the three provider routes and the HTTP surface.
 * @param ctx - the plugin context.
 */
export function apply(ctx: any): void {
  ctx.effect(() => {
    const store = new AccountStore(ctx.credentials)
    const login = new LoginManager(store)
    const handles = PROVIDER_ROUTES.map((route) =>
      ctx.llm.registerAdapter([route], createAdapter(route, store)))
    const disposeRoutes = registerRoutes(ctx, store, login)
    return () => {
      disposeRoutes()
      login.dispose()
      for (const handle of handles) handle()
    }
  })
}
