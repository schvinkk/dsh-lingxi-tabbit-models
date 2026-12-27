/**
 * Daily check-in and credit reporting for the three provider routes.
 *
 * Every upstream exposes its own reward surface; the routes are probed live
 * and the endpoints below are the ones that answered:
 *
 * - WPS Lingxi (domestic): `GET /api/public/v1/tasks` lists the daily
 *   check-in task, and `POST /api/public/v1/tasks/daily_check_in/claim` claims
 *   it. The balance lives in `GET /api/public/v1/credits/balance`.
 * - MuseWork (international): the rewards centre answers
 *   `GET /api/v1/rewards-center/overview`, `.../tasks` and
 *   `.../reward-history`; the balance lives in
 *   `GET /api/v1/credits/balance`.
 * - Tabbit: no credit surface at all, so the route reports that it does not
 *   apply instead of pretending to have one.
 */

import { UpstreamError, classifyStatus } from './errors.ts'
import { basesFor, cookieFor, LINGXI_CN_BASES, LINGXI_GLOBAL_BASES } from './upstream/lingxi.ts'
import type { LingxiAccount, ProviderRoute, TabbitAccount } from './types.ts'

/** One reward task of one upstream. */
export interface CheckInTask {
  /** The upstream's task key. */
  key: string
  /** The Chinese title of the task. */
  title: string
  /** Whether the task can be claimed right now. */
  claimable: boolean
  /** Whether the task is already done. */
  claimed: boolean
  /** The reward of the task, in the upstream's own unit. */
  reward?: number
}

/** The reward state of one route. */
export interface CheckInState {
  /** The route this state belongs to. */
  route: ProviderRoute
  /** Whether the route has a credit surface at all. */
  supported: boolean
  /** A short Chinese status line. */
  message: string
  /** The remaining balance, when the upstream reports one. */
  balance?: number
  /** The unit of the balance. */
  unit?: string
  /** The tasks the upstream offers. */
  tasks: CheckInTask[]
  /** When the state was read. */
  at: number
}

/** The outcome of one check-in attempt. */
export interface CheckInResult {
  /** The route the attempt belongs to. */
  route: ProviderRoute
  /** Whether a reward was claimed by this attempt. */
  claimed: boolean
  /** A short Chinese status line. */
  message: string
  /** The state after the attempt. */
  state: CheckInState
}

/** Read one JSON endpoint of an upstream. */
async function upstreamJson<T>(
  base: string,
  path: string,
  headers: Record<string, string>,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    method: init?.method ?? 'GET',
    headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  if (!response.ok) {
    throw new UpstreamError(`上游 ${path} 返回 ${response.status}：${text.slice(0, 160)}`, {
      status: response.status,
      code: classifyStatus(response.status),
    })
  }
  try {
    return JSON.parse(text) as T
  } catch {
    throw new UpstreamError(`上游 ${path} 返回了非 JSON 内容`, { code: 'UPSTREAM_ERROR' })
  }
}

/** Read the domestic Lingxi reward state. */
async function domesticState(account: LingxiAccount): Promise<CheckInState> {
  const base = basesFor(account, LINGXI_CN_BASES)[0]
  const headers = { Cookie: cookieFor(account) }
  const tasks = await upstreamJson<{ data?: { tasks?: Record<string, unknown>[] } }>(
    base, '/api/public/v1/tasks', headers,
  )
  const list = tasks?.data?.tasks ?? []
  const out: CheckInTask[] = []
  for (const raw of list) {
    const key = typeof raw.task_key === 'string' ? raw.task_key : ''
    if (!key) continue
    const status = typeof raw.status === 'string' ? raw.status : ''
    out.push({
      key,
      title: typeof raw.title === 'string' ? raw.title : key,
      claimable: status === 'claimable',
      claimed: status === 'claimed',
      reward: typeof raw.reward_amount === 'number' ? raw.reward_amount : undefined,
    })
  }
  let balance: number | undefined
  let unit = '智点'
  try {
    const credits = await upstreamJson<{ data?: { total_balance?: number } }>(
      base, '/api/public/v1/credits/balance', headers,
    )
    const live = credits?.data?.total_balance
    if (typeof live === 'number') balance = live
  } catch {
    // The balance is optional; the task list is the important part.
  }
  const daily = out.find((task) => task.key === 'daily_check_in')
  return {
    route: 'lingxi-cn',
    supported: true,
    message: daily?.claimed === true ? '今日已签到' : '今日可签到',
    balance,
    unit,
    tasks: out,
    at: Date.now(),
  }
}

/** Claim the domestic Lingxi daily check-in. */
async function domesticClaim(account: LingxiAccount): Promise<{ claimed: boolean; message: string }> {
  const base = basesFor(account, LINGXI_CN_BASES)[0]
  const headers = { Cookie: cookieFor(account) }
  const result = await upstreamJson<{ data?: { reward_amount?: number } }>(
    base, '/api/public/v1/tasks/daily_check_in/claim', headers, { method: 'POST' },
  )
  const reward = result?.data?.reward_amount
  return { claimed: true, message: `签到成功，获得 ${reward ?? ''} 智点`.trim() }
}

/** Read the international MuseWork reward state. */
async function globalState(account: LingxiAccount): Promise<CheckInState> {
  const base = basesFor(account, LINGXI_GLOBAL_BASES)[0]
  const headers: Record<string, string> = {}
  const bearer = account.accessToken?.trim()
  if (bearer) headers.Authorization = `Bearer ${bearer}`
  const overview = await upstreamJson<{
    data?: {
      credits?: { total_earned?: number; current_month_earned?: number }
      checkin?: { available?: boolean }
    }
  }>(base, '/api/v1/rewards-center/overview', headers)
  const tasks = await upstreamJson<{ data?: { items?: Record<string, unknown>[] } }>(
    base, '/api/v1/rewards-center/tasks', headers,
  )
  const out: CheckInTask[] = []
  for (const raw of tasks?.data?.items ?? []) {
    const key = typeof raw.task_type === 'string' ? raw.task_type : ''
    if (!key) continue
    const status = typeof raw.status === 'string' ? raw.status : ''
    const rewards = Array.isArray(raw.rewards) ? raw.rewards : []
    const first = rewards[0] as Record<string, unknown> | undefined
    out.push({
      key,
      title: typeof raw.title_key === 'string' ? raw.title_key : key,
      claimable: status === 'claimable',
      claimed: status === 'claimed',
      reward: typeof first?.credits === 'number' ? first.credits : undefined,
    })
  }
  let balance: number | undefined
  try {
    const credits = await upstreamJson<{ data?: { remaining_credits?: number }[] }>(
      base, '/api/v1/credits/balance', headers,
    )
    balance = credits?.data?.[0]?.remaining_credits
  } catch {
    // The balance is optional.
  }
  const checkinAvailable = overview?.data?.checkin?.available === true
  return {
    route: 'lingxi-global',
    supported: true,
    message: checkinAvailable ? '今日可签到' : '今日暂无可签到任务',
    balance,
    unit: 'Credits',
    tasks: out,
    at: Date.now(),
  }
}

/**
 * Describe one upstream failure in plain Chinese.
 *
 * The upstream reports a banned account and an exhausted balance with their
 * own error codes, and both deserve a sentence the user can act on.
 * @param error - the thrown error.
 * @returns the Chinese description.
 */
export function describeCheckInError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('ACCOUNT_BANNED') || message.includes('Account has been banned')) {
    return '上游把这个账号封禁了，请到官网申诉或换一个账号'
  }
  if (message.includes('credit_shortage') || message.includes('Not Enough Credits')) {
    return '上游余额不足，需要在官网充值或升级套餐'
  }
  return message
}

/**
 * Read the reward state of one route.
 *
 * @param route - the provider route.
 * @param account - the stored account of that route.
 * @returns the reward state of the route.
 */
export async function readCheckInState(
  route: ProviderRoute,
  account: LingxiAccount | TabbitAccount,
): Promise<CheckInState> {
  if (route === 'tabbit') {
    return {
      route,
      supported: false,
      message: 'Tabbit 浏览器不消耗积分，没有签到',
      tasks: [],
      at: Date.now(),
    }
  }
  if (route === 'lingxi-global') return globalState(account as LingxiAccount)
  return domesticState(account as LingxiAccount)
}

/**
 * Claim the daily reward of one route.
 *
 * @param route - the provider route.
 * @param account - the stored account of that route.
 * @returns whether a reward was claimed, with the state after the attempt.
 */
export async function claimCheckIn(
  route: ProviderRoute,
  account: LingxiAccount | TabbitAccount,
): Promise<CheckInResult> {
  if (route === 'tabbit') {
    const state = await readCheckInState(route, account)
    return { route, claimed: false, message: state.message, state }
  }
  if (route === 'lingxi-global') {
    const state = await globalState(account as LingxiAccount)
    // The international rewards centre only offers task rewards, and each one
    // has its own claim route; the daily check-in is not offered to this
    // account, so nothing is claimed here.
    const claimable = state.tasks.filter((task) => task.claimable)
    return {
      route,
      claimed: false,
      message: claimable.length > 0
        ? `有 ${claimable.length} 个可领取任务，需要在 museai.im 的奖励中心领取`
        : '今日暂无可领取的奖励',
      state,
    }
  }
  const claim = await domesticClaim(account as LingxiAccount)
  const state = await domesticState(account as LingxiAccount)
  return { route, claimed: claim.claimed, message: claim.message, state }
}
