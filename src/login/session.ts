/**
 * One-click login sessions.
 *
 * A session drives the whole authorisation round trip:
 *
 * 1. the plugin reuses an existing Tabbit Browser session when the user is
 *    already signed in there (no window, no typing);
 * 2. otherwise it opens the official login page inside that same browser, the
 *    user signs in with their own account, and the plugin picks up the
 *    resulting session cookies;
 * 3. when Tabbit is not available, the plugin opens a controlled Chromium
 *    window instead and reads the cookies through the DevTools protocol;
 * 4. the captured cookies are verified against the upstream API and stored in
 *    the DSH credential vault.
 *
 * The user always signs in on the official site. The plugin never asks for a
 * password and never sends credentials anywhere except the upstream it talks
 * to.
 */

import { randomUUID } from 'node:crypto'
import { AccountStore } from '../accounts.ts'
import { LINGXI_CN_BASES, LINGXI_GLOBAL_BASES, fetchBalance } from '../upstream/lingxi.ts'
import { TABBIT_INTL_BASE, listModels as listTabbitModels } from '../upstream/tabbit.ts'
import type { LingxiAccount, ProviderRoute, StoredAccount, TabbitAccount } from '../types.ts'
import {
  closeBrowser,
  findBrowser,
  freePort,
  launchBrowser,
  profileDirFor,
  readCookies,
  readLocalStorage,
  waitForDevTools,
  type CapturedCookie,
  type LaunchedBrowser,
} from './browser.ts'
import { findTabbitCli, finishTabbitTask, tabbitRoundTrip, type TabbitCli } from './tabbit.ts'

/** The state of one login session. */
export type LoginState =
  | 'starting'
  | 'waiting'
  | 'need_login'
  | 'done'
  | 'timeout'
  | 'closed'
  | 'error'
  | 'canceled'

/** How the session captures the login state. */
export type LoginStrategy = 'tabbit' | 'browser' | 'manual'

/** Which capture strategy the user asked for. */
export type LoginMode = 'auto' | 'tabbit' | 'browser'

/** The dashboard-facing view of one session. */
export interface LoginSessionView {
  /** The session id. */
  id: string
  /** The provider route being authorised. */
  route: ProviderRoute
  /** The current state. */
  state: LoginState
  /** A Chinese status line for the dashboard. */
  message: string
  /** The capture strategy in use. */
  strategy: LoginStrategy
  /** The official page the user has to sign in on. */
  url: string
  /** When the session was created. */
  createdAt: number
  /** When the session expires. */
  expiresAt: number
}

/** The static login description of one route. */
export interface LoginSpec {
  /** The official page that hosts the sign-in. */
  url: string
  /** Cookie domain fragments accepted for this route. */
  domains: readonly string[]
  /** Cookie names kept from the browser jar. */
  names: readonly string[]
  /** The cookie that proves the user is signed in. */
  required: string
  /** A short Chinese hint shown next to the login button. */
  hint: string
}

/** The login description of every provider route. */
export const LOGIN_SPECS: Record<ProviderRoute, LoginSpec> = {
  'lingxi-cn': {
    url: 'https://lingxi.kdocs.cn/',
    domains: ['kdocs.cn', 'wps.cn', 'wps.com'],
    names: ['wps_sid', 'wpsua', 'csrf', 'uid'],
    required: 'wps_sid',
    hint: '点「一键登录」会打开 WPS 灵犀官方登录页，登录成功后自动接入。',
  },
  'lingxi-global': {
    url: 'https://museai.im/en-US/login',
    domains: ['museai.im'],
    names: ['musa_auth', 'musa_uid'],
    required: 'musa_auth',
    hint: '点「一键登录」会打开 MuseWork（WPS 灵犀国际版）官方登录页，登录成功后自动接入。',
  },
  tabbit: {
    // The domestic login page redirects to web.tabbit.ai when the request
    // comes from outside China, so both cookie domains must be accepted.
    url: 'https://web.tabbit.com/login',
    domains: ['tabbit.com', 'tabbit.ai'],
    names: ['token', 'next-auth.session-token', 'user_id', 'device_id'],
    required: 'token',
    hint: '点「一键登录」会打开 Tabbit 官方登录页，登录成功后自动接入（国内站与国际站自动识别）。',
  },
}

/** How long one login session may stay open. */
const SESSION_TTL_MS = 10 * 60 * 1000

/** How often the session checks the browser for cookies. */
const POLL_INTERVAL_MS = 2000

/** The internal state of one running session. */
interface Session {
  /** The session id. */
  id: string
  /** The provider route being authorised. */
  route: ProviderRoute
  /** The current state. */
  state: LoginState
  /** The Chinese status line. */
  message: string
  /** The capture strategy in use. */
  strategy: LoginStrategy
  /** The official page the user has to sign in on. */
  url: string
  /** When the session was created. */
  createdAt: number
  /** When the session expires. */
  expiresAt: number
  /** Whether the user asked to stop. */
  canceled: boolean
  /** The browser window, when one was spawned. */
  browser?: LaunchedBrowser
  /** The Tabbit client, when Tabbit is used. */
  tabbit?: TabbitCli
  /** The Tabbit task name. */
  task: string
  /** How many consecutive capture failures happened. */
  misses: number
  /** The capture strategy the user asked for. */
  mode: LoginMode
}

/**
 * Pick the cookies this plugin keeps from a browser jar.
 * @param cookies - every cookie of the browser.
 * @param spec - the login description of the route.
 * @returns the kept cookies, one entry per name.
 */
export function pickCookies(cookies: readonly CapturedCookie[], spec: LoginSpec): CapturedCookie[] {
  const kept = new Map<string, CapturedCookie>()
  for (const cookie of cookies) {
    if (!cookie?.name || !cookie.value) continue
    const domain = (cookie.domain ?? '').toLowerCase()
    if (!spec.domains.some((fragment) => domain.includes(fragment))) continue
    if (!spec.names.includes(cookie.name)) continue
    if (kept.has(cookie.name)) continue
    kept.set(cookie.name, cookie)
  }
  return [...kept.values()]
}

/**
 * Build the credential payload of one captured login state.
 * @param route - the provider route.
 * @param cookies - the captured cookies.
 * @returns the account payload, when the cookies are complete.
 */
export function accountFromCookies(
  route: ProviderRoute,
  cookies: readonly CapturedCookie[],
): StoredAccount | undefined {
  const byName = new Map(cookies.map((cookie) => [cookie.name, cookie.value]))
  if (route === 'tabbit') {
    const tokenCookie = cookies.find((cookie) => cookie.name === 'token')
    const token = byName.get('token')
    if (!token) return undefined
    const account: TabbitAccount = { token }
    const sessionToken = byName.get('next-auth.session-token')
    if (sessionToken) account.sessionToken = sessionToken
    const deviceId = byName.get('device_id')
    if (deviceId) account.deviceId = deviceId
    // Cookies captured on the international site belong to web.tabbit.ai.
    if ((tokenCookie?.domain ?? '').toLowerCase().includes('tabbit.ai')) {
      account.baseUrl = TABBIT_INTL_BASE
    }
    return account
  }
  if (route === 'lingxi-global') {
    // The international build authenticates with a Bearer token kept in the
    // `musa_auth` localStorage entry, not with wps_sid.
    const raw = byName.get('musa_auth')
    if (!raw) return undefined
    let token = raw
    try {
      const parsed = JSON.parse(raw) as { access_token?: string }
      if (typeof parsed.access_token === 'string' && parsed.access_token.length > 0) {
        token = parsed.access_token
      }
    } catch {
      // A raw token is accepted too.
    }
    const uid = byName.get('musa_uid')
    const account: LingxiAccount = { sid: token, cookie: '', accessToken: token, baseUrl: 'https://museai.im' }
    account.uid = uid && uid.length > 0 ? uid : `musa-${token.slice(-8)}`
    return account
  }
  const sid = byName.get('wps_sid')
  if (!sid) return undefined
  const header = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ')
  const account: LingxiAccount = { sid, cookie: header }
  const uid = byName.get('uid')
  account.uid = uid && uid.length > 0 ? uid : `sid-${sid.slice(-8)}`
  return account
}

/**
 * Verify one captured account against the upstream API.
 * @param route - the provider route.
 * @param account - the captured account.
 * @returns whether the upstream accepts the account.
 */
export async function verifyAccount(route: ProviderRoute, account: StoredAccount): Promise<boolean> {
  try {
    if (route === 'tabbit') {
      const models = await listTabbitModels(account as TabbitAccount)
      return Array.isArray(models)
    }
    const bases = route === 'lingxi-global' ? LINGXI_GLOBAL_BASES : LINGXI_CN_BASES
    const balance = await fetchBalance(account as LingxiAccount, bases, route === 'lingxi-global')
    return balance !== undefined
  } catch {
    return false
  }
}

/**
 * Runs the login sessions and stores the captured credentials.
 */
export class LoginManager {
  /** The credential store the captured accounts are written to. */
  readonly #store: AccountStore

  /** The running sessions, by id. */
  readonly #sessions = new Map<string, Session>()

  /**
   * @param store - the credential store of the plugin.
   */
  constructor(store: AccountStore) {
    this.#store = store
  }

  /**
   * Describe the login flow of one route.
   * @param route - the provider route.
   * @returns the static login description.
   */
  describe(route: ProviderRoute): { route: ProviderRoute; url: string; hint: string } {
    const spec = LOGIN_SPECS[route]
    return { route, url: spec.url, hint: spec.hint }
  }

  /**
   * Describe the login flow of every route.
   * @returns the login description of every route.
   */
  describeAll(): { route: ProviderRoute; url: string; hint: string }[] {
    return (Object.keys(LOGIN_SPECS) as ProviderRoute[]).map((route) => this.describe(route))
  }

  /**
   * Start a login session for one route.
   * @param route - the provider route to authorise.
   * @param mode - the capture strategy the user asked for.
   * @returns the session view.
   */
  async start(route: ProviderRoute, mode: LoginMode = 'auto'): Promise<LoginSessionView> {
    this.#cancelForRouteImpl(route)
    const spec = LOGIN_SPECS[route]
    const now = Date.now()
    const session: Session = {
      id: randomUUID(),
      route,
      state: 'starting',
      message: '正在准备登录窗口…',
      strategy: 'manual',
      url: spec.url,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
      canceled: false,
      task: `dsh-lingxi-login-${route}-${randomUUID().slice(0, 8)}`,
      misses: 0,
      mode,
    }
    this.#sessions.set(session.id, session)
    void this.#run(session)
    return this.#snapshot(session)
  }

  /**
   * Read one session.
   * @param id - the session id.
   * @returns the session view, when the session exists.
   */
  view(id: string): LoginSessionView | undefined {
    const session = this.#sessions.get(id)
    return session ? this.#snapshot(session) : undefined
  }

  /**
   * Read the newest session of one route.
   * @param route - the provider route.
   * @returns the session view, when a session exists.
   */
  viewForRoute(route: ProviderRoute): LoginSessionView | undefined {
    let newest: Session | undefined
    for (const session of this.#sessions.values()) {
      if (session.route !== route) continue
      if (!newest || session.createdAt > newest.createdAt) newest = session
    }
    return newest ? this.#snapshot(newest) : undefined
  }

  /**
   * Stop one session and close the browser window it opened.
   * @param id - the session id.
   */
  cancel(id: string): void {
    const session = this.#sessions.get(id)
    if (!session) return
    session.canceled = true
    session.state = 'canceled'
    session.message = '已取消登录。'
    this.#cleanup(session)
  }

  /**
   * Stop every running session.
   */
  dispose(): void {
    for (const session of this.#sessions.values()) {
      session.canceled = true
      this.#cleanup(session)
    }
    this.#sessions.clear()
  }

  /**
   * Build the dashboard view of one session.
   * @param session - the session.
   * @returns the session view.
   */
  #snapshot(session: Session): LoginSessionView {
    return {
      id: session.id,
      route: session.route,
      state: session.state,
      message: session.message,
      strategy: session.strategy,
      url: session.url,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
    }
  }

  /**
   * Stop the running sessions of one route.
   * @param route - the provider route.
   */
  #cancelForRouteImpl(route: ProviderRoute): void {
    for (const session of this.#sessions.values()) {
      if (session.route !== route) continue
      session.canceled = true
      session.state = 'canceled'
      this.#cleanup(session)
    }
  }

  /**
   * Close the browser window and the Tabbit task of one session.
   * @param session - the session.
   */
  #cleanup(session: Session): void {
    if (session.browser) {
      closeBrowser(session.browser)
      session.browser = undefined
    }
    if (session.tabbit) {
      const cli = session.tabbit
      const task = session.task
      void finishTabbitTask(cli, task)
      session.tabbit = undefined
    }
  }

  /**
   * Drive one session from start to finish.
   * @param session - the session to run.
   */
  async #run(session: Session): Promise<void> {
    const spec = LOGIN_SPECS[session.route]
    try {
      if (session.mode !== 'browser') {
        const finished = await this.#runTabbit(session, spec)
        if (finished || session.canceled) return
        if (session.mode === 'tabbit') {
          session.state = 'error'
          session.message = 'Tabbit 浏览器不可用，请改用「独立窗口登录」，或手动粘贴 Cookie。'
          this.#cleanup(session)
          return
        }
      }
      if (!(await this.#openBrowserWindow(session))) return
      await this.#pollBrowser(session, spec)
    } catch (error) {
      if (session.canceled) return
      session.state = 'error'
      session.message = `登录失败：${error instanceof Error ? error.message : String(error)}`
      this.#cleanup(session)
    }
  }

  /**
   * Capture the login state through the Tabbit browser.
   * @param session - the session to run.
   * @param spec - the login description of the route.
   * @returns whether the session finished (stored or stopped).
   */
  async #runTabbit(session: Session, spec: LoginSpec): Promise<boolean> {
    const cli = findTabbitCli()
    if (!cli) return false
    session.tabbit = cli
    session.strategy = 'tabbit'
    session.state = 'waiting'
    session.message = '正在检查 Tabbit 浏览器中的登录状态…'
    let cookies: CapturedCookie[] = []
    try {
      const round = await tabbitRoundTrip(cli, session.task, {
        requestId: `${session.id}-reuse`,
        domains: spec.domains,
        storageKeys: session.route === 'lingxi-global' ? ['musa_auth', 'musa_uid'] : [],
        timeoutMs: 45_000,
      })
      cookies = this.#capturedFromRound(session.route, round, spec)
    } catch {
      await finishTabbitTask(cli, session.task)
      session.tabbit = undefined
      return false
    }
    if (cookies.some((cookie) => cookie.name === spec.required)) {
      if (await this.#storeCaptured(session, cookies)) {
        this.#cleanup(session)
        return true
      }
      session.message = 'Tabbit 中的登录态已失效，请在浏览器里重新登录。'
    }
    session.state = 'need_login'
    session.message = '正在 Tabbit 浏览器中打开官方登录页…'
    try {
      await tabbitRoundTrip(cli, session.task, {
        requestId: `${session.id}-open`,
        url: session.url,
        domains: spec.domains,
        storageKeys: session.route === 'lingxi-global' ? ['musa_auth', 'musa_uid'] : [],
        timeoutMs: 60_000,
      })
    } catch {
      await finishTabbitTask(cli, session.task)
      session.tabbit = undefined
      return false
    }
    session.message = '已在 Tabbit 浏览器中打开登录页，请切到该标签页完成登录（每 2 秒自动检测）。'
    const finished = await this.#pollTabbit(session, spec)
    if (finished) {
      this.#cleanup(session)
      return true
    }
    await finishTabbitTask(cli, session.task)
    session.tabbit = undefined
    return false
  }

  /**
   * Build the captured entries of one round trip.
   *
   * The international build keeps its session in localStorage, so its round
   * trips report storage entries instead of usable cookies.
   * @param route - the provider route.
   * @param round - the round trip outcome.
   * @param spec - the login description of the route.
   * @returns the captured entries.
   */
  #capturedFromRound(
    route: ProviderRoute,
    round: { cookies: CapturedCookie[]; storage?: Record<string, string> },
    spec: LoginSpec,
  ): CapturedCookie[] {
    if (route !== 'lingxi-global') return pickCookies(round.cookies, spec)
    const out: CapturedCookie[] = []
    for (const [name, value] of Object.entries(round.storage ?? {})) {
      if (typeof value === 'string' && value.length > 0) {
        out.push({ name, value, domain: '.museai.im' })
      }
    }
    return out
  }

  /**
   * Read the international MuseWork login state.
   *
   * The international build keeps its session in the `musa_auth`
   * localStorage entry instead of a cookie, so the cookie jar of the login
   * window carries nothing usable.
   * @param port - the DevTools port.
   * @returns the captured entries.
   */
  async #readGlobalState(port: number): Promise<CapturedCookie[]> {
    const out: CapturedCookie[] = []
    const auth = await readLocalStorage(port, ['museai.im'], 'musa_auth')
    if (auth) out.push({ name: 'musa_auth', value: auth, domain: '.museai.im' })
    const uid = await readLocalStorage(port, ['museai.im'], 'musa_uid')
    if (uid) out.push({ name: 'musa_uid', value: uid, domain: '.museai.im' })
    return out
  }

  /**
   * Poll the Tabbit browser until the login state is captured.
   * @param session - the session to run.
   * @param spec - the login description of the route.
   * @returns whether the session finished.
   */
  async #pollTabbit(session: Session, spec: LoginSpec): Promise<boolean> {
    const cli = session.tabbit
    if (!cli) return false
    while (!session.canceled) {
      if (Date.now() > session.expiresAt) {
        session.state = 'timeout'
        session.message = '等待超时（10 分钟），已关闭登录页面，请重试。'
        return true
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
      if (session.canceled) return true
      try {
        const round = await tabbitRoundTrip(cli, session.task, {
          requestId: `${session.id}-poll-${Date.now()}`,
          domains: spec.domains,
          storageKeys: session.route === 'lingxi-global' ? ['musa_auth', 'musa_uid'] : [],
          timeoutMs: 45_000,
        })
        const cookies = this.#capturedFromRound(session.route, round, spec)
        if (!cookies.some((cookie) => cookie.name === spec.required)) {
          session.state = 'need_login'
          session.misses = 0
          continue
        }
        session.state = 'waiting'
        session.message = '已检测到登录状态，正在校验…'
        if (await this.#storeCaptured(session, cookies)) return true
        session.state = 'need_login'
        session.message = '抓到的登录态已失效，请在浏览器里重新登录。'
      } catch {
        session.misses += 1
        if (session.misses >= 3) return false
      }
    }
    return true
  }

  /**
   * Open the login page in a controlled browser window.
   * @param session - the session to run.
   * @returns whether the window is ready.
   */
  async #openBrowserWindow(session: Session): Promise<boolean> {
    const browser = findBrowser()
    if (!browser) {
      session.state = 'error'
      session.message = '没有找到 Chrome / Edge 浏览器，请先安装其一，或使用下方的手动粘贴方式。'
      return false
    }
    session.strategy = 'browser'
    session.state = 'waiting'
    session.message = `正在打开 ${browser.name} 登录窗口…`
    const port = await freePort()
    const profileDir = profileDirFor(session.route)
    session.browser = await launchBrowser({
      browser,
      url: session.url,
      profileDir,
      port,
    })
    const ready = await waitForDevTools(port, 20_000)
    if (!ready) {
      session.state = 'closed'
      session.message = `浏览器启动失败或已被关闭，详情见 ${session.browser.logPath}`
      this.#cleanup(session)
      return false
    }
    session.message = `已打开 ${browser.name} 窗口，请在该窗口登录；每 2 秒自动检测一次登录状态。`
    return true
  }

  /**
   * Poll the browser window until the login state is captured.
   * @param session - the session to run.
   * @param spec - the login description of the route.
   */
  async #pollBrowser(session: Session, spec: LoginSpec): Promise<void> {
    const browser = session.browser
    if (!browser) return
    while (!session.canceled) {
      if (Date.now() > session.expiresAt) {
        session.state = 'timeout'
        session.message = '等待超时（10 分钟），已关闭浏览器窗口，请重试。'
        this.#cleanup(session)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
      if (session.canceled) return
      try {
        const cookies = session.route === 'lingxi-global'
          ? await this.#readGlobalState(browser.port)
          : pickCookies(await readCookies(browser.port, spec.domains), spec)
        const required = cookies.find((cookie) => cookie.name === spec.required)
        if (!required) {
          session.state = 'need_login'
          session.misses = 0
          continue
        }
        session.state = 'waiting'
        session.message = '已检测到登录状态，正在校验…'
        const finished = await this.#storeCaptured(session, cookies)
        if (finished) {
          this.#cleanup(session)
          return
        }
        session.state = 'need_login'
        session.message = '抓到的登录态已失效，请在浏览器窗口里重新登录。'
      } catch {
        session.misses += 1
        if (session.misses >= 3) {
          session.state = 'closed'
          session.message = `浏览器窗口已关闭，详情见 ${browser.logPath}`
          this.#cleanup(session)
          return
        }
      }
    }
  }

  /**
   * Verify and store one captured login state.
   * @param session - the session that captured the cookies.
   * @param cookies - the captured cookies.
   * @returns whether the credentials were stored.
   */
  async #storeCaptured(session: Session, cookies: readonly CapturedCookie[]): Promise<boolean> {
    const account = accountFromCookies(session.route, cookies)
    if (!account) return false
    const valid = await verifyAccount(session.route, account)
    if (!valid) return false
    await this.#store.write(session.route, account)
    session.state = 'done'
    session.message = '授权成功，已保存凭据。'
    return true
  }
}
