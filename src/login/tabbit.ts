/**
 * Tabbit Browser automation for the one-click login flow.
 *
 * When the user already uses Tabbit Browser, the sign-in happens in the
 * browser they know: the plugin opens the upstream login page inside a Tabbit
 * task and reads the session cookies from the very same browser context. The
 * Tabbit command line client (`tabbit-cli.exe`) is the official transport; the
 * plugin drives it directly so it does not depend on the `dsh-tabbit` plugin
 * being installed.
 */

import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { CapturedCookie } from './browser.ts'

/** The Tabbit client executable found on this machine. */
export interface TabbitCli {
  /** Absolute path of the client executable. */
  path: string
  /** Where the executable was found. */
  source: string
}

/**
 * Read one JSON file, ignoring failures.
 * @param filePath - the file to read.
 * @returns the parsed value, when the file exists and holds JSON.
 */
function readJsonFile(filePath: string): Record<string, unknown> | undefined {
  try {
    if (!existsSync(filePath)) return undefined
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

/**
 * Locate the Tabbit command line client.
 *
 * Three places are checked: the well known LocalAgent folder, the instance
 * registry (which records the real client path of the installed browser), and
 * the macOS application bundle.
 * @returns the client path, when one is available.
 */
export function findTabbitCli(): TabbitCli | undefined {
  const localAppData = process.env.LOCALAPPDATA ?? ''
  const home = homedir()
  const candidates: string[] = []
  if (localAppData) {
    candidates.push(join(localAppData, 'Tabbit', 'LocalAgent', 'bin', 'tabbit-cli.exe'))
    const instancesDir = join(localAppData, 'Tabbit', 'LocalAgent', 'instances')
    try {
      for (const entry of readdirSync(instancesDir)) {
        const record = readJsonFile(join(instancesDir, entry))
        const cliPath = record?.cliPath
        // The registry keeps the path of the client of the release that wrote
        // it; a later browser upgrade moves the client to a new version
        // folder, so a stale path is skipped instead of used.
        if (typeof cliPath === 'string' && cliPath) candidates.push(cliPath)
      }
      // The launcher of the current release also records the client path it
      // hands out; it is refreshed whenever the browser starts.
      const launcherTarget = readJsonFile(join(localAppData, 'Tabbit', 'LocalAgent', 'bin', 'launcher-target.json'))
      const targetPath = launcherTarget?.cliPath
      if (typeof targetPath === 'string' && targetPath) candidates.push(targetPath)
    } catch {
      // No instance registry; the well known path is still tried.
    }
  }
  candidates.push(
    join(home, 'Library', 'Application Support', 'Tabbit', 'LocalAgent', 'bin', 'tabbit-cli'),
    '/Applications/Tabbit Browser.app/Contents/MacOS/tabbit-cli',
  )
  for (const candidate of candidates) {
    try {
      if (!existsSync(candidate)) continue
      // A client of an older release cannot talk to the running browser.
      if (!cliMatchesBrowser(candidate)) continue
      return { path: candidate, source: candidate }
    } catch {
      // Keep looking.
    }
  }
  return undefined
}

/**
 * Check whether one client executable belongs to the running browser.
 *
 * The client of an older release answers that the browser components are
 * unavailable, so a client whose release folder differs from the installed
 * browser is skipped.
 * @param cliPath - the client executable.
 * @returns whether the client looks usable.
 */
function cliMatchesBrowser(cliPath: string): boolean {
  const match = /[\\/](?:Tabbit ?Browser|Application)[\\/](\d+\.\d+\.\d+\.\d+)/i.exec(cliPath)
  if (!match) return true
  const release = match[1]
  const appDirs = [
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Tabbit Browser', 'Application') : '',
    'D:\\Tabbit Browser\\Application',
  ]
  for (const dir of appDirs) {
    if (!dir) continue
    try {
      if (!existsSync(dir)) continue
      if (readdirSync(dir).some((entry) => entry === release)) return true
    } catch {
      // Keep looking.
    }
  }
  return false
}

/**
 * Run one Tabbit client command and collect its output.
 * @param cli - the client executable.
 * @param args - the command arguments.
 * @param stdin - the text written to the client standard input.
 * @param timeoutMs - how long the command may run.
 * @returns the captured standard output.
 */
async function runCli(
  cli: TabbitCli,
  args: string[],
  stdin: string,
  timeoutMs: number,
): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const child = spawn(cli.path, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('Tabbit 命令执行超时'))
    }, timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8')
    })
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0 && !stdout.trim()) {
        reject(new Error(stderr.trim() || `Tabbit 命令退出码 ${code}`))
        return
      }
      resolve(stdout)
    })
    child.stdin.end(stdin)
  })
}

/**
 * Extract the JSON payload from the client output.
 * @param stdout - the raw client output.
 * @returns the parsed payload.
 */
function parsePayload(stdout: string): Record<string, unknown> {
  const lines = stdout.split(/\r?\n/).filter((line) => line.trim().startsWith('{'))
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index]) as Record<string, unknown>
    } catch {
      // Try the previous line.
    }
  }
  throw new Error('Tabbit 返回内容无法解析')
}

/** The outcome of one browser round trip. */
export interface TabbitRoundTrip {
  /** Whether the login page is open in the Tabbit task. */
  opened: boolean
  /** The cookies of the browser context. */
  cookies: CapturedCookie[]
  /** The localStorage entries of the login page. */
  storage?: Record<string, string>
  /** The page URL, when the task reports one. */
  url?: string
  /** An error message, when the round trip failed. */
  error?: string
}

/** What one round trip should do inside the browser. */
export interface TabbitRoundTripOptions {
  /** The login page to open, when the task should show one. */
  url?: string
  /** Only cookies of these domain fragments are returned. */
  domains?: readonly string[]
  /** localStorage keys read from the login page. */
  storageKeys?: readonly string[]
  /** An idempotency token for the call. */
  requestId: string
  /** How long the browser call may run. */
  timeoutMs?: number
}

/**
 * Open the login page inside a Tabbit task and read the browser cookies.
 *
 * The page is reused across calls: when a tab of the target site is already
 * open in the task, it is reused instead of opening a second one.
 * @param cli - the Tabbit client executable.
 * @param task - the task name used for the browser session.
 * @param options - what the round trip should do.
 * @returns the round trip outcome.
 */
export async function tabbitRoundTrip(
  cli: TabbitCli,
  task: string,
  options: TabbitRoundTripOptions,
): Promise<TabbitRoundTrip> {
  const timeoutMs = options.timeoutMs ?? 90_000
  const host = options.url ? new URL(options.url).host : ''
  const code = `
const key = '__dshLingxiLogin'
globalThis[key] = globalThis[key] || { error: null }
const state = globalThis[key]
const target = ${JSON.stringify(options.url ?? '')}
const host = ${JSON.stringify(host)}
const domains = ${JSON.stringify((options.domains ?? []).map((value) => value.toLowerCase()))}
let opened = false
if (target) {
  try {
    const pages = await context.pages()
    let found = pages.find((item) => host && (item.url() || '').includes(host))
    if (!found) {
      found = await context.newPage()
      await found.goto(target, { waitUntil: 'domcontentloaded', timeout: 45000 })
    }
    opened = true
  } catch (error) {
    state.error = String(error && error.message ? error.message : error)
  }
}
let cookies = []
let currentUrl = ''
try {
  const all = await context.cookies()
  cookies = domains.length
    ? all.filter((cookie) => domains.some((fragment) => (cookie.domain || '').toLowerCase().includes(fragment)))
    : all
  const pages = await context.pages()
  const targetPage = pages.find((item) => host && (item.url() || '').includes(host))
  currentUrl = targetPage ? targetPage.url() : ''
  const storage = {}
  if (targetPage) {
    for (const key of ${JSON.stringify(options.storageKeys ?? [])}) {
      try {
        const value = await targetPage.evaluate((name) => localStorage.getItem(name), key)
        if (typeof value === 'string' && value.length > 0) storage[key] = value
      } catch (error) {
        state.error = String(error && error.message ? error.message : error)
      }
    }
  }
} catch (error) {
  state.error = String(error && error.message ? error.message : error)
}
return {
  opened,
  error: state.error || null,
  url: currentUrl,
  cookies: cookies.map((cookie) => ({ name: cookie.name, value: cookie.value, domain: cookie.domain })),
}
`
  const stdout = await runCli(
    cli,
    ['nodejs', '--task', task, '--request-id', options.requestId, '--timeout-ms', String(timeoutMs)],
    code,
    timeoutMs + 15_000,
  )
  const payload = parsePayload(stdout)
  const result = payload.result as Record<string, unknown> | undefined
  if (!result || typeof result !== 'object') {
    throw new Error(`Tabbit 执行失败：${JSON.stringify(payload).slice(0, 200)}`)
  }
  const status = typeof result.status === 'string' ? result.status : undefined
  if (status && status !== 'succeeded') {
    throw new Error(`Tabbit 执行失败（${status}）：${JSON.stringify(result).slice(0, 200)}`)
  }
  const value = (result.value ?? {}) as Partial<TabbitRoundTrip>
  return {
    opened: Boolean(value.opened),
    cookies: Array.isArray(value.cookies) ? (value.cookies as CapturedCookie[]) : [],
    storage: (value.storage ?? {}) as Record<string, string>,
    url: typeof value.url === 'string' ? value.url : undefined,
    error: typeof value.error === 'string' ? value.error : undefined,
  }
}

/**
 * Close a Tabbit task and release the pages it owns.
 * @param cli - the Tabbit client executable.
 * @param task - the task name to finish.
 */
export async function finishTabbitTask(cli: TabbitCli, task: string): Promise<void> {
  try {
    await runCli(cli, ['finish', '--task', task, '--discard'], '', 30_000)
  } catch {
    // The browser may already be gone; nothing to clean up then.
  }
}
