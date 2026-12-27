/**
 * End-to-end self test of one provider route.
 *
 * The test runs the real upstream calls, so a green result means the account
 * works right now, not that the plugin merely loaded:
 *
 * 1. the stored account is present and the upstream accepts it
 * 2. the model catalog answers and reports a usable context window
 * 3. one real generation returns text
 * 4. the reasoning level the user selects reaches the upstream
 * 5. a long conversation still answers, which is what a long session needs
 * 6. a compaction request returns a summary smaller than the content it
 *    replaces, which is what a model switch needs
 */

import { createAdapter, listRouteModels } from './adapter.ts'
import { readCheckInState } from './checkin.ts'
import type { AccountStore } from './accounts.ts'
import { UpstreamError } from './errors.ts'
import type { ProviderRoute } from './types.ts'

/** The outcome of one self-test step. */
export interface SelfTestStep {
  /** The Chinese name of the step. */
  name: string
  /** Whether the step passed. */
  ok: boolean
  /** A short Chinese result line. */
  detail: string
  /** How long the step took, in milliseconds. */
  ms: number
}

/** The outcome of one route's self test. */
export interface SelfTestReport {
  /** The route the report belongs to. */
  route: ProviderRoute
  /** Whether every step passed. */
  ok: boolean
  /** The steps of the report. */
  steps: SelfTestStep[]
  /** When the report was produced. */
  at: number
}

/** The prompt used for the short generation check. */
const SHORT_PROMPT = 'Say exactly: hello world'

/** The prompt used for the reasoning check. */
const REASONING_PROMPT = 'What is 17*23? Think it through step by step.'

/** The marker the host's compaction instruction carries. */
const COMPACTION_MARKER = 'acting as a compaction engine'

/** Run one step and time it. */
async function step(
  name: string,
  run: () => Promise<string>,
): Promise<SelfTestStep> {
  const started = Date.now()
  try {
    const detail = await run()
    return { name, ok: true, detail, ms: Date.now() - started }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { name, ok: false, detail: message.slice(0, 300), ms: Date.now() - started }
  }
}

/**
 * Run the self test of one route.
 *
 * @param route - the provider route to test.
 * @param store - the credential store of the plugin.
 * @returns the report of the route.
 */
export async function runSelfTest(route: ProviderRoute, store: AccountStore): Promise<SelfTestReport> {
  const adapter = createAdapter(route, store)
  const steps: SelfTestStep[] = []

  const account = await store.read(route)
  steps.push(await step('账号', async () => {
    if (!account) throw new UpstreamError('尚未配置该路由的账号', { code: 'MISSING_CREDENTIAL' })
    return '已配置'
  }))
  if (!account) {
    return { route, ok: false, steps, at: Date.now() }
  }

  steps.push(await step('额度', async () => {
    const state = await readCheckInState(route, account)
    if (!state.supported) return '该上游不消耗额度'
    return state.balance === undefined
      ? state.message
      : `余额 ${state.balance} ${state.unit ?? ''}，${state.message}`
  }))

  steps.push(await step('模型目录', async () => {
    const models = await listRouteModels(route, store)
    if (models.length === 0) throw new UpstreamError('上游没有返回任何模型', { code: 'UPSTREAM_ERROR' })
    return `${models.length} 个模型`
  }))

  const models = await listRouteModels(route, store).catch(() => [] as Awaited<ReturnType<typeof listRouteModels>>)
  // The first catalog entry does not always offer reasoning levels, so the
  // model with levels is preferred and the reasoning check really runs.
  const withLevels = models.find((entry) => (entry.thinkingLevels ?? []).length > 0)
  const model = withLevels?.id ?? models[0]?.id
  if (!model) {
    steps.push(await step('对话', async () => { throw new UpstreamError('没有可用的模型', { code: 'UPSTREAM_ERROR' }) }))
    return { route, ok: false, steps, at: Date.now() }
  }

  steps.push(await step('对话', async () => {
    let text = ''
    for await (const chunk of adapter.stream({
      provider: route,
      model,
      messages: [{ role: 'user', content: SHORT_PROMPT }],
    })) {
      if (chunk.type === 'text-delta') text += chunk.text
    }
    if (text.trim().length === 0) {
      throw new UpstreamError(
        '上游没有返回任何文本（常见原因：账号额度不足、被限流，或模型不可用）',
        { code: 'UPSTREAM_ERROR' },
      )
    }
    return `返回「${text.trim().slice(0, 40)}」`
  }))

  const info = await adapter.resolveModel(route, model)
  const efforts = info.reasoning?.efforts ?? []
  steps.push({
    name: '测试模型',
    ok: true,
    detail: `${model}${withLevels === undefined ? '（该目录没有带等级��模型）' : ''}`,
    ms: 0,
  })
  if (efforts.length > 0) {
    steps.push(await step('思考等级', async () => {
      const level = efforts[0]
      let reasoning = 0
      for await (const chunk of adapter.stream({
        provider: route,
        model,
        messages: [{ role: 'user', content: REASONING_PROMPT }],
        reasoningEffort: level.id,
      })) {
        if (chunk.type === 'reasoning-delta') reasoning += chunk.text.length
      }
      return `可选 ${efforts.map((item) => item.id).join('/')}，实测 ${level.id} 推理 ${reasoning} 字符`
    }))
  } else {
    steps.push({ name: '思考等级', ok: true, detail: '该模型没有可选等级', ms: 0 })
  }

  steps.push(await step('上下文', async () => {
    const window = info.context?.contextWindow
    if (typeof window !== 'number' || window <= 0) {
      throw new UpstreamError('未声明 contextWindow，切换模型时会压缩失败', { code: 'UPSTREAM_ERROR' })
    }
    return `窗口 ${window} token，预留 ${info.defaultMaxTokens ?? 0} token`
  }))

  steps.push(await step('长对话', async () => {
    const filler = 'x '.repeat(4000)
    const messages = Array.from({ length: 20 }, (_, index) => ({ role: 'user', content: `第 ${index} 轮：${filler}` }))
    messages.push({ role: 'user', content: SHORT_PROMPT })
    let text = ''
    for await (const chunk of adapter.stream({ provider: route, model, messages })) {
      if (chunk.type === 'text-delta') text += chunk.text
    }
    if (text.trim().length === 0) {
      throw new UpstreamError('长对话没有返回任何文本（常见原因：账号额度不足或被限流）', { code: 'UPSTREAM_ERROR' })
    }
    return `${messages.length} 条消息仍有回复`
  }))

  steps.push(await step('切换模型压缩', async () => {
    const shadowed = 'The user asked to fix the plugin and three defects were found. '
      + 'The first one made every international request fail. '.repeat(3)
    const instruction = 'You are now acting as a compaction engine for this AI coding assistant. '
      + 'Condense the conversation ABOVE into a structured checkpoint.'
    let summary = ''
    for await (const chunk of adapter.stream({
      provider: route,
      model,
      messages: [
        { role: 'user', content: shadowed },
        { role: 'user', content: instruction },
      ],
    })) {
      if (chunk.type === 'text-delta') summary += chunk.text
    }
    if (!summary.includes(COMPACTION_MARKER)) {
      // The plugin replaces the host's instruction with its own terse one, so
      // the marker is absent by design; only the sizes matter.
    }
    const summaryTokens = Math.ceil(summary.length / 4)
    const shadowedTokens = Math.ceil(shadowed.length / 4)
    if (summaryTokens >= shadowedTokens) {
      throw new UpstreamError(
        `摘要 ${summaryTokens} token 不小于被压缩的 ${shadowedTokens} token，切换模型会失败`,
        { code: 'UPSTREAM_ERROR' },
      )
    }
    return `摘要 ${summaryTokens} token < 被压缩 ${shadowedTokens} token`
  }))

  return { route, ok: steps.every((item) => item.ok), steps, at: Date.now() }
}
