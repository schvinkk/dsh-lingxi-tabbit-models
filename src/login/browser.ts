/**
 * Browser automation for the one-click login flow.
 *
 * The plugin opens the upstream login page in a controlled Chromium window
 * (Chrome / Edge / Brave), lets the user sign in with their own account, and
 * then reads the resulting session cookies through the Chrome DevTools
 * Protocol. Nothing typed by the user is ever seen by the plugin: only the
 * cookie jar of the target site is read.
 *
 * The same shape as the upstream `lingxi2api-panel` browser login, ported to
 * Node with no third-party dependency (Node's built-in `WebSocket` speaks the
 * CDP wire protocol directly).
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { createWriteStream, existsSync, mkdirSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

/** One cookie as reported by the DevTools protocol. */
export interface CapturedCookie {
  /** Cookie name. */
  name: string
  /** Cookie value. */
  value: string
  /** Cookie domain, with the leading dot for host-wide cookies. */
  domain: string
}

/** A browser executable found on this machine. */
export interface BrowserExecutable {
  /** Absolute path of the executable. */
  path: string
  /** Display name shown to the user. */
  name: string
}

/** A running login browser. */
export interface LaunchedBrowser {
  /** The spawned process. */
  process: ChildProcess
  /** The DevTools port the browser listens on. */
  port: number
  /** The dedicated profile directory. */
  profileDir: string
  /** Where the browser log is written. */
  logPath: string
  /** Display name of the browser. */
  name: string
}

const WINDOWS_BROWSER_PATHS: readonly string[] = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  'C:\\Program Files (x86)\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
]

const UNIX_BROWSER_PATHS: readonly string[] = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
]

/**
 * Check whether one path points at an existing file.
 * @param filePath - the path to test.
 * @returns whether the file exists.
 */
function fileExists(filePath: string): boolean {
  try {
    return existsSync(filePath)
  } catch {
    return false
  }
}

/**
 * Find a Chromium browser on this machine.
 *
 * The `DSH_LINGXI_BROWSER` environment variable wins, so a user can point the
 * plugin at any Chromium build (including a portable one).
 * @returns the browser executable, when one is available.
 */
export function findBrowser(): BrowserExecutable | undefined {
  const override = (process.env.DSH_LINGXI_BROWSER ?? process.env.LINGXI_BROWSER ?? '').trim()
  if (override && fileExists(override)) {
    return { path: override, name: '自定义浏览器' }
  }
  const localAppData = process.env.LOCALAPPDATA ?? ''
  const candidates: string[] = []
  if (localAppData) {
    candidates.push(
      join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      join(localAppData, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    )
  }
  candidates.push(...WINDOWS_BROWSER_PATHS)
  candidates.push(...UNIX_BROWSER_PATHS)
  for (const candidate of candidates) {
    if (!fileExists(candidate)) continue
    const label = candidate.toLowerCase()
    const name = label.includes('edge') ? 'Microsoft Edge' : label.includes('brave') ? 'Brave' : 'Google Chrome'
    return { path: candidate, name }
  }
  return undefined
}

/**
 * Reserve a free TCP port on the loopback interface.
 * @returns the port number.
 */
export async function freePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => {
        if (port > 0) resolve(port)
        else reject(new Error('没有可用端口'))
      })
    })
  })
}

/**
 * Build the directory that holds the dedicated browser profile.
 *
 * The profile is kept between runs so the user signs in only once; it lives
 * outside the workspace because Chrome refuses remote debugging on the default
 * profile directory (Chrome 136+).
 * @param route - the provider route the profile belongs to.
 * @returns the profile directory.
 */
export function profileDirFor(route: string): string {
  const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  const base = join(home, 'plugin-data', 'dsh-lingxi-tabbit-models', 'browser-profile', route)
  try {
    mkdirSync(base, { recursive: true })
    return base
  } catch {
    const fallback = join(tmpdir(), 'dsh-lingxi-tabbit-models', route)
    mkdirSync(fallback, { recursive: true })
    return fallback
  }
}

/**
 * Start a browser window on the given page with remote debugging enabled.
 * @param options - the browser, page, and profile to use.
 * @returns the launched browser handle.
 */
export async function launchBrowser(options: {
  browser: BrowserExecutable
  url: string
  profileDir: string
  port: number
}): Promise<LaunchedBrowser> {
  const logPath = join(options.profileDir, 'launch.log')
  const log = createWriteStream(logPath, { flags: 'a' })
  const args = [
    `--remote-debugging-port=${options.port}`,
    '--remote-allow-origins=*',
    `--user-data-dir=${options.profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--disable-features=Translate',
    options.url,
  ]
  const child = spawn(options.browser.path, args, {
    detached: true,
    stdio: ['ignore', log.fd, log.fd],
    windowsHide: false,
  })
  child.unref()
  log.write(`\n=== launch ${new Date().toISOString()} ${options.browser.path} ${args.join(' ')}\n`)
  return {
    process: child,
    port: options.port,
    profileDir: options.profileDir,
    logPath,
    name: options.browser.name,
  }
}

/**
 * Close a launched browser and its whole process tree.
 * @param launched - the browser handle to close.
 */
export function closeBrowser(launched: LaunchedBrowser | undefined): void {
  if (!launched) return
  const pid = launched.process.pid
  if (!pid) return
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true }).unref()
    } else {
      try {
        process.kill(-pid, 'SIGTERM')
      } catch {
        launched.process.kill('SIGTERM')
      }
    }
  } catch {
    // The browser may already be gone; nothing to clean up then.
  }
}

/** One DevTools target (a page inside the browser). */
interface CdpTarget {
  type?: string
  url?: string
  webSocketDebuggerUrl?: string
}

/**
 * List the open DevTools targets of one browser.
 * @param port - the DevTools port.
 * @returns the target list.
 */
async function listTargets(port: number): Promise<CdpTarget[]> {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(3000),
  })
  if (!response.ok) throw new Error(`CDP /json/list 返回 ${response.status}`)
  const data = (await response.json()) as unknown
  return Array.isArray(data) ? (data as CdpTarget[]) : []
}

/**
 * Read the browser version endpoint, used as the readiness probe.
 * @param port - the DevTools port.
 * @returns the endpoint payload.
 */
async function browserVersion(port: number): Promise<{ webSocketDebuggerUrl?: string }> {
  const response = await fetch(`http://127.0.0.1:${port}/json/version`, {
    signal: AbortSignal.timeout(3000),
  })
  if (!response.ok) throw new Error(`CDP /json/version 返回 ${response.status}`)
  return (await response.json()) as { webSocketDebuggerUrl?: string }
}

/**
 * Wait until the DevTools endpoint answers.
 * @param port - the DevTools port.
 * @param timeoutMs - how long to wait.
 * @returns whether the endpoint became ready.
 */
export async function waitForDevTools(port: number, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      await browserVersion(port)
      return true
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 300))
    }
  }
  return false
}

/**
 * Send one DevTools command and wait for its answer.
 * @param wsUrl - the DevTools WebSocket endpoint.
 * @param method - the DevTools method name.
 * @param timeoutMs - how long to wait for the answer.
 * @returns the command result payload.
 */
async function cdpCommand(
  wsUrl: string,
  method: string,
  timeoutMs = 10000,
  params?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const socket = new WebSocket(wsUrl)
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP 连接超时')), 8000)
      socket.addEventListener('open', () => {
        clearTimeout(timer)
        resolve()
      }, { once: true })
      socket.addEventListener('error', () => {
        clearTimeout(timer)
        reject(new Error('CDP 连接失败'))
      }, { once: true })
    })
    return await new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP 读取超时')), timeoutMs)
      socket.addEventListener('message', (event: MessageEvent) => {
        const raw = typeof event.data === 'string' ? event.data : String(event.data)
        let frame: { id?: number; result?: Record<string, unknown>; error?: { message?: string } }
        try {
          frame = JSON.parse(raw)
        } catch {
          return
        }
        if (frame.id !== 1) return
        clearTimeout(timer)
        if (frame.error) reject(new Error(frame.error.message ?? 'CDP 调用失败'))
        else resolve(frame.result ?? {})
      })
      socket.send(JSON.stringify({ id: 1, method, ...params === undefined ? {} : { params } }))
    })
  } finally {
    try {
      socket.close()
    } catch {
      // Already closed.
    }
  }
}

/**
 * Read every cookie of the browser, using a page target when possible.
 *
 * The page target is preferred because it is the tab the user is signing in
 * with; the browser-level target is the fallback when the page navigated away.
 * @param port - the DevTools port.
 * @param urlHints - fragments that identify the login page.
 * @returns the captured cookies.
 */
export async function readCookies(port: number, urlHints: readonly string[]): Promise<CapturedCookie[]> {
  let targets: CdpTarget[] = []
  try {
    targets = await listTargets(port)
  } catch {
    targets = []
  }
  const pages = targets.filter((target) => target.type === 'page' && target.webSocketDebuggerUrl)
  const preferred =
    pages.find((target) => urlHints.some((hint) => (target.url ?? '').includes(hint))) ?? pages[0]
  if (preferred?.webSocketDebuggerUrl) {
    try {
      const result = await cdpCommand(preferred.webSocketDebuggerUrl, 'Network.getAllCookies')
      const cookies = result.cookies
      if (Array.isArray(cookies)) return cookies as CapturedCookie[]
    } catch {
      // Fall through to the browser-level target.
    }
  }
  const version = await browserVersion(port)
  if (!version.webSocketDebuggerUrl) throw new Error('浏览器没有暴露 DevTools 调试端点')
  const result = await cdpCommand(version.webSocketDebuggerUrl, 'Storage.getCookies')
  const cookies = result.cookies
  if (!Array.isArray(cookies)) throw new Error('读取 Cookie 失败')
  return cookies as CapturedCookie[]
}

/**
 * Read one localStorage key of the login page.
 *
 * The international MuseWork build keeps its session in the `musa_auth`
 * localStorage entry instead of a cookie, so the cookie jar alone cannot
 * authorise the account.
 * @param port - the DevTools port.
 * @param urlHints - fragments that identify the login page.
 * @param key - the localStorage key to read.
 * @returns the raw value, when the page exposes one.
 */
export async function readLocalStorage(
  port: number,
  urlHints: readonly string[],
  key: string,
): Promise<string | undefined> {
  let targets: CdpTarget[] = []
  try {
    targets = await listTargets(port)
  } catch {
    return undefined
  }
  const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl)
  const candidates = page ? [page] : targets.filter((target) => target.webSocketDebuggerUrl)
  for (const target of candidates) {
    try {
      const result = await cdpCommand(target.webSocketDebuggerUrl as string, 'Runtime.evaluate', 10000, {
        expression: 'localStorage.getItem(' + JSON.stringify(key) + ')',
        returnByValue: true,
      })
      const value = (result as { result?: { value?: unknown } }).result?.value
      if (typeof value === 'string' && value.length > 0) return value
    } catch {
      // Try the next target.
    }
  }
  return undefined
}
