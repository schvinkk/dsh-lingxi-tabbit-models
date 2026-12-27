/** HTTP surface of the plugin: status, account management, and an OpenAI-compatible endpoint. */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { AccountStore } from './accounts.ts'
import { ROUTE_LABELS, createAdapter, listRouteModels } from './adapter.ts'
import { UpstreamError } from './errors.ts'
import { LOGIN_SPECS, LoginManager } from './login/session.ts'
import { claimCheckIn, readCheckInState } from './checkin.ts'
import { runSelfTest } from './selftest.ts'
import { PROVIDER_ROUTES, type ProviderRoute } from './types.ts'
import { PLUGIN_VERSION } from './attribution.ts'

/** Base path of every management endpoint. */
export const API_BASE = '/api/dsh-lingxi-tabbit-models'

/** The account id of one provider route. */
type AccountId = ProviderRoute

/**
 * Check whether one value is a known provider route.
 * @param value - the candidate id.
 * @returns the route, when it is known.
 */
function asRoute(value: string): AccountId | undefined {
  return (PROVIDER_ROUTES as readonly string[]).includes(value) ? (value as AccountId) : undefined
}

/**
 * Write one JSON response.
 * @param res - the response to write.
 * @param status - the HTTP status code.
 * @param body - the JSON body.
 */
function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

/**
 * Read the whole request body as JSON.
 * @param req - the request to read.
 * @returns the parsed body, or an empty object when the body is empty or invalid.
 */
async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const text = Buffer.concat(chunks).toString('utf8').trim()
  if (!text) return {}
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/**
 * Read one optional string field.
 * @param body - the parsed body.
 * @param key - the field name.
 * @returns the trimmed value, when the field holds a non-empty string.
 */
function readString(body: Record<string, unknown>, key: string): string | undefined {
  const value = body[key]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Describe one account without leaking any secret.
 * @param id - the account id.
 * @param store - the credential store.
 * @returns the status entry of that account.
 */
async function describeAccount(id: AccountId, store: AccountStore): Promise<Record<string, unknown>> {
  const account = await store.read(id)
  if (!account) {
    return { id, label: ROUTE_LABELS[id], configured: false }
  }
  const record = account as Record<string, unknown>
  const details: Record<string, unknown> = {}
  if (id === 'tabbit') {
    if (typeof record.userId === 'string') details.userId = record.userId
    if (typeof record.deviceId === 'string') details.deviceId = record.deviceId
    if (typeof record.baseUrl === 'string') details.baseUrl = record.baseUrl
  } else {
    if (typeof record.uid === 'string') details.uid = record.uid
    if (typeof record.deviceId === 'string') details.deviceId = record.deviceId
    if (typeof record.baseUrl === 'string') details.baseUrl = record.baseUrl
  }
  return { id, label: ROUTE_LABELS[id], configured: true, details }
}

/**
 * Build the OpenAI-style model id of one route and model.
 * @param route - the provider route.
 * @param model - the upstream model id.
 * @returns the qualified model id.
 */
function qualifiedModel(route: ProviderId, model: string): string {
  return `${route}/${model}`
}

/** The provider id accepted by the OpenAI-compatible endpoint. */
type ProviderId = ProviderRoute

/**
 * Split one qualified model id into its provider and model parts.
 * @param model - the model id of the request.
 * @returns the provider and the model, or the reason the id was rejected.
 */
function splitModel(model: string): { provider: ProviderId; model: string } | { error: string } {
  const slash = model.indexOf('/')
  if (slash > 0) {
    const candidate = model.slice(0, slash)
    const route = asRoute(candidate)
    if (route) return { provider: route, model: model.slice(slash + 1) }
    return { error: `unknown provider: ${candidate}（可用：${PROVIDER_ROUTES.join('、')}）` }
  }
  return { provider: 'lingxi-cn', model }
}

/**
 * Handle the login endpoints of one route.
 *
 * `POST /accounts/<route>/login` starts a login session, `GET` reads the
 * current session (or one session by id), and `DELETE` cancels it.
 * @param req - the incoming request.
 * @param res - the response to write.
 * @param login - the login session manager.
 * @param route - the provider route.
 * @param rest - the path segments after the account id.
 */
async function handleLogin(
  req: IncomingMessage,
  res: ServerResponse,
  login: LoginManager,
  route: ProviderRoute,
  rest: string,
): Promise<void> {
  const spec = LOGIN_SPECS[route]
  const sessionId = rest.startsWith('login/') ? decodeURIComponent(rest.slice('login/'.length)) : undefined
  if (req.method === 'POST' && !sessionId) {
    const body = await readJsonBody(req)
    const requested = typeof body.mode === 'string' ? body.mode : 'auto'
    const mode = requested === 'tabbit' || requested === 'browser' ? requested : 'auto'
    const session = await login.start(route, mode)
    sendJson(res, 200, { session, url: spec.url, hint: spec.hint })
    return
  }
  if (req.method === 'GET') {
    const session = sessionId ? login.view(sessionId) : login.viewForRoute(route)
    sendJson(res, 200, { session: session ?? null, url: spec.url, hint: spec.hint })
    return
  }
  if (req.method === 'DELETE') {
    if (sessionId) login.cancel(sessionId)
    else {
      const current = login.viewForRoute(route)
      if (current) login.cancel(current.id)
    }
    sendJson(res, 200, { cancelled: true })
    return
  }
  sendJson(res, 405, { error: 'method not allowed' })
}

/**
 * Register every route of the plugin.
 * @param ctx - the plugin context.
 * @param store - the credential store.
 * @param login - the login session manager.
 * @returns the disposer of every registered route.
 */
export function registerRoutes(ctx: any, store: AccountStore, login: LoginManager): () => void {
  const disposers: (() => void)[] = []

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/status`,
    handler: async (_req: IncomingMessage, res: ServerResponse) => {
      const accounts = []
      for (const route of PROVIDER_ROUTES) accounts.push(await describeAccount(route, store))
      sendJson(res, 200, { version: PLUGIN_VERSION, accounts, routes: PROVIDER_ROUTES })
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/providers`,
    handler: async (_req: IncomingMessage, res: ServerResponse) => {
      const registered = await ctx.llm.listProviders()
      const providers = registered
        .filter((provider: { id: string }) => (PROVIDER_ROUTES as readonly string[]).includes(provider.id))
        .map((provider: { id: string; name: string }) => ({ id: provider.id, name: provider.name }))
      sendJson(res, 200, { providers, expected: PROVIDER_ROUTES })
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/login-info`,
    handler: async (_req: IncomingMessage, res: ServerResponse) => {
      sendJson(res, 200, { routes: login.describeAll() })
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'prefix',
    path: `${API_BASE}/accounts`,
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
      const tail = pathname.slice(`${API_BASE}/accounts`.length).replace(/^\//, '')
      const segments = tail.split('/')
      const id = decodeURIComponent(segments[0] ?? '')
      const rest = segments.slice(1).join('/')
      const route = asRoute(id)
      if (!route) {
        sendJson(res, 404, { error: `unknown account: ${id}` })
        return
      }
      if (rest === 'login' || rest.startsWith('login/')) {
        await handleLogin(req, res, login, route, rest)
        return
      }
      if (req.method === 'DELETE') {
        await store.remove(route)
        sendJson(res, 200, await describeAccount(route, store))
        return
      }
      if (req.method !== 'POST' && req.method !== 'PUT') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      const body = await readJsonBody(req)
      const existing = (await store.read(route)) as Record<string, unknown> | undefined
      const merged: Record<string, unknown> = { ...(existing ?? {}) }
      for (const key of ['sid', 'cookie', 'uid', 'deviceId', 'baseUrl', 'accessToken', 'token', 'sessionToken', 'clientId', 'userId']) {
        const value = readString(body, key)
        if (value !== undefined) merged[key] = value
      }
      if (route === 'tabbit') {
        const token = readString(merged, 'token')
        if (!token) {
          sendJson(res, 400, { error: 'Tabbit 需要 token（浏览器 token cookie 的 JWT）' })
          return
        }
      } else {
        const sid = readString(merged, 'sid')
        if (!sid && !readString(merged, 'cookie')) {
          sendJson(res, 400, { error: 'WPS 灵犀需要 wps_sid（Cookie 中 wps_sid=... 的值）' })
          return
        }
      }
      await store.write(route, merged)
      sendJson(res, 200, await describeAccount(route, store))
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'prefix',
    path: `${API_BASE}/models`,
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const pathname = new URL(req.url ?? '/', 'http://localhost').pathname
      const id = decodeURIComponent(pathname.slice(`${API_BASE}/models`.length).replace(/^\//, '').split('/')[0] ?? '')
      const route = asRoute(id)
      if (!route) {
        sendJson(res, 404, { error: `unknown route: ${id}` })
        return
      }
      try {
        const models = await listRouteModels(route, store)
        sendJson(res, 200, { route, models })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        sendJson(res, 502, { error: message, route, models: [] })
      }
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/resolve-debug`,
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = asRoute(url.searchParams.get('route') ?? '')
      const model = url.searchParams.get('model') ?? ''
      if (!route || !model) {
        sendJson(res, 400, { error: 'route and model are required' })
        return
      }
      const adapter = createRouteAdapter(route, store)
      const info = await adapter.resolveModel(route, model)
      sendJson(res, 200, { route, model, info })
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/v1/models`,
    handler: async (_req: IncomingMessage, res: ServerResponse) => {
      const data: { id: string; object: string; owned_by: string }[] = []
      for (const route of PROVIDER_ROUTES) {
        let models
        try {
          models = await listRouteModels(route, store)
        } catch {
          continue
        }
        for (const model of models) {
          data.push({ id: qualifiedModel(route, model.id), object: 'model', owned_by: ROUTE_LABELS[route] })
        }
      }
      sendJson(res, 200, { object: 'list', data })
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/v1/chat/completions`,
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      const body = await readJsonBody(req)
      const rawModel = readString(body, 'model') ?? ''
      if (!rawModel) {
        sendJson(res, 400, { error: 'model is required' })
        return
      }
      const split = splitModel(rawModel)
      if ('error' in split) {
        sendJson(res, 400, { error: split.error })
        return
      }
      const { provider, model } = split
      const messages = Array.isArray(body.messages) ? (body.messages as unknown[]) : []
      const stream = body.stream === true
      const adapter = createRouteAdapter(provider, store)
      const options = {
        provider,
        model,
        messages,
        system: readString(body, 'system'),
        signal: undefined as AbortSignal | undefined,
      }
      const id = `chatcmpl-${randomUUID()}`
      const created = Math.floor(Date.now() / 1000)

      try {
        if (!stream) {
          let content = ''
          for await (const chunk of adapter.stream(options)) {
            if (chunk.type === 'text-delta') content += chunk.text
          }
          sendJson(res, 200, {
            id,
            object: 'chat.completion',
            created,
            model: rawModel,
            choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          })
          return
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        })
        const write = (payload: unknown): void => {
          res.write(`data: ${JSON.stringify(payload)}\n\n`)
        }
        for await (const chunk of adapter.stream(options)) {
          if (chunk.type === 'text-delta') {
            write({
              id,
              object: 'chat.completion.chunk',
              created,
              model: rawModel,
              choices: [{ index: 0, delta: { content: chunk.text }, finish_reason: null }],
            })
          } else if (chunk.type === 'finish' && chunk.reason.kind === 'error') {
            write({ error: { message: chunk.reason.failure.message, type: 'upstream_error' } })
          }
        }
        write({
          id,
          object: 'chat.completion.chunk',
          created,
          model: rawModel,
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        })
        res.write('data: [DONE]\n\n')
        res.end()
      } catch (error) {
        if (!res.headersSent) {
          const message = error instanceof UpstreamError ? error.message : String(error)
          sendJson(res, 502, { error: { message, type: 'upstream_error' } })
          return
        }
        res.write(`data: ${JSON.stringify({ error: { message: String(error), type: 'upstream_error' } })}\n\n`)
        res.write('data: [DONE]\n\n')
        res.end()
      }
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/checkin`,
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = asRoute(url.searchParams.get('route') ?? '')
      if (!route) {
        sendJson(res, 400, { error: 'route is required' })
        return
      }
      const account = await store.read(route)
      if (!account) {
        sendJson(res, 400, { error: '该路由尚未配置账号' })
        return
      }
      try {
        if (req.method === 'POST') {
          const result = await claimCheckIn(route, account)
          sendJson(res, 200, result)
          return
        }
        const state = await readCheckInState(route, account)
        sendJson(res, 200, state)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        sendJson(res, 502, { error: message })
      }
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/selftest`,
    handler: async (req: IncomingMessage, res: ServerResponse) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = asRoute(url.searchParams.get('route') ?? '')
      if (!route) {
        sendJson(res, 400, { error: 'route is required' })
        return
      }
      try {
        const report = await runSelfTest(route, store)
        sendJson(res, 200, report)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        sendJson(res, 502, { error: message })
      }
    },
  }))

  disposers.push(ctx.webServer.register({
    kind: 'exact',
    path: `${API_BASE}/dashboard`,
    handler: (_req: IncomingMessage, res: ServerResponse) => {
      const body = dashboardHtml()
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
      })
      res.end(body)
    },
  }))

  return () => {
    for (const dispose of disposers.reverse()) dispose()
  }
}

/**
 * Build the adapter of one route for the OpenAI-compatible endpoint.
 * @param route - the provider route.
 * @param store - the credential store.
 * @returns the adapter of that route.
 */
function createRouteAdapter(route: ProviderRoute, store: AccountStore): { stream(options: any): AsyncIterable<any> } {
  return createAdapter(route, store)
}

/**
 * Render the standalone dashboard page.
 * @returns the HTML document of the dashboard.
 */
function dashboardHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>灵犀 / Tabbit 模型</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; padding: 24px; font: 14px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p.sub { margin: 0 0 20px; opacity: .7; }
  section { border: 1px solid rgba(128,128,128,.35); border-radius: 10px; padding: 16px; margin-bottom: 16px; }
  section h2 { font-size: 15px; margin: 0 0 12px; }
  label { display: block; font-size: 12px; opacity: .75; margin: 8px 0 2px; }
  input, textarea { width: 100%; box-sizing: border-box; padding: 7px 9px; border-radius: 6px;
    border: 1px solid rgba(128,128,128,.45); background: transparent; color: inherit; font: inherit; }
  textarea { min-height: 64px; resize: vertical; }
  button { margin-top: 10px; margin-right: 8px; padding: 7px 14px; border-radius: 6px; cursor: pointer;
    border: 1px solid rgba(128,128,128,.45); background: rgba(128,128,128,.12); color: inherit; font: inherit; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .status { font-size: 12px; opacity: .8; }
  .ok { color: #2e9e5b; } .bad { color: #d9534f; }
  .models { margin-top: 10px; font-size: 12px; opacity: .85; }
  code { font-family: ui-monospace, Menlo, Consolas, monospace; }
</style>
</head>
<body>
<h1>灵犀 / Tabbit 模型</h1>
<p class="sub">点「一键登录」即可接入 WPS 灵犀（国内版）、MuseWork（WPS 灵犀国际版）与 Tabbit 内置模型。凭据只保存在本机。</p>
<div id="root"></div>
<script>
const BASE = ${JSON.stringify(API_BASE)};
const ROUTES = [
  { id: 'lingxi-cn', label: 'WPS 灵犀（国内版）', fields: ['sid', 'cookie', 'uid', 'deviceId', 'baseUrl'],
    hint: 'wps_sid：浏览器登录 lingxi.kdocs.cn 后，Cookie 中 wps_sid 的值；cookie：整条 Cookie 字符串（可选）。' },
  { id: 'lingxi-global', label: 'MuseWork（WPS 灵犀国际版）', fields: ['accessToken', 'uid', 'baseUrl'],
    hint: 'MuseWork（museai.im）登录后的 access_token（浏览器 localStorage 的 musa_auth 里的 access_token）；baseUrl 默认 https://museai.im。' },
  { id: 'tabbit', label: 'Tabbit 浏览器', fields: ['token', 'sessionToken', 'deviceId', 'clientId', 'baseUrl'],
    hint: 'token：web.tabbit.com（国际站 web.tabbit.ai）的 token Cookie（JWT）；sessionToken：next-auth.session-token。' },
];
const root = document.getElementById('root');
function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const key in attrs || {}) {
    if (key === 'text') node.textContent = attrs[key];
    else node.setAttribute(key, attrs[key]);
  }
  for (const child of children || []) node.appendChild(child);
  return node;
}
async function call(path, options) {
  const res = await fetch(BASE + path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}
function render() {
  root.textContent = '';
  for (const route of ROUTES) {
    const section = el('section', {});
    section.appendChild(el('h2', { text: route.label }));
    section.appendChild(el('div', { class: 'status', text: route.hint }));
    const inputs = {};
    for (const field of route.fields) {
      section.appendChild(el('label', { text: field }));
      const input = el('input', { type: 'text', autocomplete: 'off', spellcheck: 'false' });
      inputs[field] = input;
      section.appendChild(input);
    }
    const status = el('div', { class: 'status', text: '读取中…' });
    const models = el('div', { class: 'models' });
    const row = el('div', { class: 'row' });
    const save = el('button', { text: '保存凭据' });
    const remove = el('button', { text: '删除凭据' });
    const refresh = el('button', { text: '刷新模型' });
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        const payload = {};
        for (const field of route.fields) if (inputs[field].value.trim()) payload[field] = inputs[field].value.trim();
        await call('/accounts/' + route.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        status.textContent = '已保存。';
        status.className = 'status ok';
      } catch (error) {
        status.textContent = '保存失败：' + error.message;
        status.className = 'status bad';
      } finally { save.disabled = false; }
    });
    remove.addEventListener('click', async () => {
      try {
        await call('/accounts/' + route.id, { method: 'DELETE' });
        status.textContent = '已删除。';
        status.className = 'status';
      } catch (error) {
        status.textContent = '删除失败：' + error.message;
        status.className = 'status bad';
      }
    });
    refresh.addEventListener('click', async () => {
      models.textContent = '读取模型中…';
      try {
        const data = await call('/models/' + route.id);
        models.textContent = '模型：' + data.models.map((m) => m.id).join('、');
      } catch (error) { models.textContent = '读取失败：' + error.message; }
    });
    row.appendChild(save); row.appendChild(remove); row.appendChild(refresh);
    section.appendChild(row); section.appendChild(status); section.appendChild(models);
    root.appendChild(section);
    call('/status').then((data) => {
      const entry = data.accounts.find((item) => item.id === route.id);
      status.textContent = entry && entry.configured ? '已配置凭据。' : '尚未配置凭据。';
      status.className = entry && entry.configured ? 'status ok' : 'status';
    }).catch((error) => { status.textContent = '状态读取失败：' + error.message; status.className = 'status bad'; });
  }
}
render();
</script>
</body>
</html>`
}
