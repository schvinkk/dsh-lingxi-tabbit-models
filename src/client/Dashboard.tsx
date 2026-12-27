/** The dashboard page: sign in to the upstream site and watch the offered models. */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'

/** Base path of the management API. */
const API_BASE = '/api/dsh-lingxi-tabbit-models'

/** One account row of the status endpoint. */
interface AccountStatus {
  /** The account id, which is also the provider route. */
  id: string
  /** The display name of that route. */
  label: string
  /** Whether a credential record is stored. */
  configured: boolean
  /** Non-secret details of the stored account. */
  details?: Record<string, string>
}

/** One model entry of the model endpoint. */
interface ModelEntry {
  /** The upstream model id. */
  id: string
  /** The display name of that model. */
  name?: string
  /** The premium models need a Tabbit membership. */
  premium?: boolean
}

/** One editable credential field. */
interface FieldSpec {
  /** The payload key of that field. */
  key: string
  /** The visible label of that field. */
  label: string
  /** The help text below that field. */
  hint: string
}

/** The state of one login session. */
interface LoginSession {
  /** The session id. */
  id: string
  /** The provider route being authorised. */
  route: string
  /** The session state. */
  state: string
  /** The Chinese status line. */
  message: string
  /** The capture strategy in use. */
  strategy: string
  /** The official page the user signs in on. */
  url: string
}

/** One reward task of one route. */
interface CheckInTask {
  /** The upstream task key. */
  key: string
  /** The upstream title of the task. */
  title: string
  /** Whether the task can be claimed right now. */
  claimable: boolean
  /** Whether the task is already done. */
  claimed: boolean
  /** The reward of the task. */
  reward?: number
}

/** The reward state of one route. */
interface CheckInState {
  /** The route this state belongs to. */
  route: string
  /** Whether the route has a credit surface at all. */
  supported: boolean
  /** The Chinese status line. */
  message: string
  /** The remaining balance. */
  balance?: number
  /** The unit of the balance. */
  unit?: string
  /** The tasks the upstream offers. */
  tasks: CheckInTask[]
}

/** One step of a self-test report. */
interface SelfTestStep {
  /** The Chinese name of the step. */
  name: string
  /** Whether the step passed. */
  ok: boolean
  /** The Chinese result line. */
  detail: string
  /** How long the step took. */
  ms: number
}

/** The self-test report of one route. */
interface SelfTestReport {
  /** The route the report belongs to. */
  route: string
  /** Whether every step passed. */
  ok: boolean
  /** The steps of the report. */
  steps: SelfTestStep[]
}

/** The static login description of one route. */
interface LoginInfo {
  /** The provider route. */
  route: string
  /** The official page that hosts the sign-in. */
  url: string
  /** A short Chinese hint. */
  hint: string
}

/** The session states that end a login session. */
const TERMINAL_STATES = ['done', 'timeout', 'closed', 'error', 'canceled']

/** The editable fields of one account. */
const ACCOUNTS: { id: string; label: string; intro: string; url: string; fields: FieldSpec[] }[] = [
  {
    id: 'lingxi-cn',
    label: 'WPS 灵犀（国内版）',
    intro: '官方站点 https://lingxi.kdocs.cn 。点「一键登录」会自动打开登录窗口，登录成功后自动接入；也可手动粘贴 wps_sid。',
    url: 'https://lingxi.kdocs.cn/',
    fields: [
      { key: 'sid', label: 'wps_sid', hint: '形如 wps_sid=xxxx 里的 xxxx 部分' },
      { key: 'cookie', label: '完整 Cookie（可选）', hint: '整条 Cookie 字符串，会与 wps_sid 合并' },
      { key: 'uid', label: 'uid（可选）', hint: '登录后的用户标识，用于生成设备指纹' },
      { key: 'deviceId', label: 'deviceId（可选）', hint: '留空则由插件按账号派生' },
      { key: 'baseUrl', label: 'baseUrl（可选）', hint: '默认 https://lingxi.kdocs.cn' },
    ],
  },
  {
    id: 'lingxi-global',
    label: 'MuseWork（WPS 灵犀国际版）',
    intro: '官方站点 https://museai.im 。点「一键登录」会打开 MuseWork 登录页，登录成功后自动接入。',
    url: 'https://museai.im/en-US/login',
    fields: [
      { key: 'sid', label: 'wps_sid', hint: 'MuseWork 登录后的 wps_sid 值' },
      { key: 'cookie', label: '完整 Cookie（可选）', hint: '整条 Cookie 字符串' },
      { key: 'uid', label: 'uid（可选）', hint: '登录后的用户标识' },
      { key: 'deviceId', label: 'deviceId（可选）', hint: '留空则由插件按账号派生' },
      { key: 'baseUrl', label: 'baseUrl（可选）', hint: '默认 https://lingxi.wps.cn' },
    ],
  },
  {
    id: 'tabbit',
    label: 'Tabbit 浏览器',
    intro: '官方站点 https://web.tabbit.com （国际站 https://web.tabbit.ai ，一键登录会自动识别并记住站点）。点「一键登录」会打开登录窗口；插件会读取 token（JWT）与 next-auth.session-token。',
    url: 'https://web.tabbit.com/login',
    fields: [
      { key: 'token', label: 'token', hint: '名为 token 的 Cookie 值（三段 JWT）' },
      { key: 'sessionToken', label: 'next-auth.session-token（可选）', hint: 'NextAuth 会话令牌' },
      { key: 'deviceId', label: 'deviceId（可选）', hint: '留空则由插件派生' },
      { key: 'clientId', label: 'clientId（可选）', hint: '浏览器客户端标识' },
      { key: 'baseUrl', label: 'baseUrl（可选）', hint: '默认 https://web.tabbit.com；国际站请填 https://web.tabbit.ai' },
    ],
  },
]

/**
 * Call the management API.
 * @param path - the path below the API base.
 * @param init - the fetch options.
 * @returns the parsed JSON body.
 */
async function callApi(path: string, init?: RequestInit): Promise<any> {
  const response = await fetch(API_BASE + path, init)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}

/**
 * Render the dashboard page.
 * @returns the dashboard element.
 */
export function Dashboard(): JSX.Element {
  const [statuses, setStatuses] = useState<Record<string, AccountStatus>>({})
  const [values, setValues] = useState<Record<string, Record<string, string>>>({})
  const [models, setModels] = useState<Record<string, ModelEntry[]>>({})
  const [message, setMessage] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [logins, setLogins] = useState<Record<string, LoginSession>>({})
  const [loginInfo, setLoginInfo] = useState<Record<string, LoginInfo>>({})
  const [checkins, setCheckins] = useState<Record<string, CheckInState>>({})
  const [reports, setReports] = useState<Record<string, SelfTestReport>>({})
  const loginsRef = useRef<Record<string, LoginSession>>({})

  useEffect(() => {
    loginsRef.current = logins
  }, [logins])

  const refreshStatus = useCallback(async () => {
    try {
      const data = await callApi('/status')
      const next: Record<string, AccountStatus> = {}
      for (const account of data.accounts ?? []) next[account.id] = account
      setStatuses(next)
    } catch (error) {
      setMessage({ global: `读取状态失败：${(error as Error).message}` })
    }
  }, [])

  const pollLogins = useCallback(async () => {
    const entries = Object.entries(loginsRef.current)
      .filter(([, session]) => session && !TERMINAL_STATES.includes(session.state))
    if (entries.length === 0) return
    await Promise.all(entries.map(async ([id]) => {
      try {
        const data = await callApi(`/accounts/${id}/login`)
        if (!data.session) return
        setLogins((state) => ({ ...state, [id]: data.session as LoginSession }))
        if (data.session.state === 'done') {
          setMessage((state) => ({ ...state, [id]: '授权成功，已保存凭据。' }))
          await refreshStatus()
        }
      } catch (error) {
        setMessage((state) => ({ ...state, [id]: `登录状态读取失败：${(error as Error).message}` }))
      }
    }))
  }, [refreshStatus])

  useEffect(() => {
    void refreshStatus()
    void callApi('/login-info')
      .then((data) => {
        const next: Record<string, LoginInfo> = {}
        for (const info of data.routes ?? []) next[info.route] = info as LoginInfo
        setLoginInfo(next)
      })
      .catch(() => undefined)
  }, [refreshStatus])

  useEffect(() => {
    const timer = setInterval(() => { void pollLogins() }, 2000)
    return () => clearInterval(timer)
  }, [pollLogins])

  /**
   * Save one account.
   * @param id - the account id.
   */
  const save = async (id: string): Promise<void> => {
    setBusy((state) => ({ ...state, [id]: true }))
    try {
      const payload: Record<string, string> = {}
      for (const [key, value] of Object.entries(values[id] ?? {})) {
        if (value.trim()) payload[key] = value.trim()
      }
      await callApi(`/accounts/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      setMessage((state) => ({ ...state, [id]: '凭据已保存。' }))
      await refreshStatus()
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `保存失败：${(error as Error).message}` }))
    } finally {
      setBusy((state) => ({ ...state, [id]: false }))
    }
  }

  /**
   * Remove one account.
   * @param id - the account id.
   */
  const remove = async (id: string): Promise<void> => {
    setBusy((state) => ({ ...state, [id]: true }))
    try {
      await callApi(`/accounts/${id}`, { method: 'DELETE' })
      setValues((state) => ({ ...state, [id]: {} }))
      setMessage((state) => ({ ...state, [id]: '凭据已删除。' }))
      await refreshStatus()
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `删除失败：${(error as Error).message}` }))
    } finally {
      setBusy((state) => ({ ...state, [id]: false }))
    }
  }

  /**
   * Load the models of one account.
   * @param id - the account id.
   */
  const loadModels = async (id: string): Promise<void> => {
    setBusy((state) => ({ ...state, [id]: true }))
    try {
      const data = await callApi(`/models/${id}`)
      setModels((state) => ({ ...state, [id]: data.models ?? [] }))
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `读取模型失败：${(error as Error).message}` }))
    } finally {
      setBusy((state) => ({ ...state, [id]: false }))
    }
  }

  /**
   * Read the reward state of one route.
   * @param id - the account id.
   */
  const loadCheckIn = async (id: string): Promise<void> => {
    setBusy((state) => ({ ...state, [id]: true }))
    try {
      const data = await callApi(`/checkin?route=${id}`)
      setCheckins((state) => ({ ...state, [id]: data as CheckInState }))
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `读取签到状态失败：${(error as Error).message}` }))
    } finally {
      setBusy((state) => ({ ...state, [id]: false }))
    }
  }

  /**
   * Claim the daily reward of one route.
   * @param id - the account id.
   */
  const claimCheckIn = async (id: string): Promise<void> => {
    setBusy((state) => ({ ...state, [id]: true }))
    try {
      const data = await callApi(`/checkin?route=${id}`, { method: 'POST' })
      setCheckins((state) => ({ ...state, [id]: data.state as CheckInState }))
      setMessage((state) => ({ ...state, [id]: data.message ?? '' }))
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `签到失败：${(error as Error).message}` }))
    } finally {
      setBusy((state) => ({ ...state, [id]: false }))
    }
  }

  /**
   * Run the self test of one route.
   * @param id - the account id.
   */
  const runTest = async (id: string): Promise<void> => {
    setBusy((state) => ({ ...state, [id]: true }))
    setMessage((state) => ({ ...state, [id]: '正在自测，会真实调用上游，请稍候…' }))
    try {
      const data = await callApi(`/selftest?route=${id}`)
      setReports((state) => ({ ...state, [id]: data as SelfTestReport }))
      setMessage((state) => ({ ...state, [id]: data.ok ? '自测全部通过' : '自测有失败项，见下方结果' }))
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `自测失败：${(error as Error).message}` }))
    } finally {
      setBusy((state) => ({ ...state, [id]: false }))
    }
  }

  /**
   * Start the one-click login of one account.
   * @param id - the account id.
   * @param mode - the capture strategy to use.
   */
  const startLogin = async (id: string, mode: 'auto' | 'tabbit' | 'browser' = 'auto'): Promise<void> => {
    setBusy((state) => ({ ...state, [id]: true }))
    try {
      const data = await callApi(`/accounts/${id}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      })
      if (data.session) setLogins((state) => ({ ...state, [id]: data.session as LoginSession }))
      setMessage((state) => ({ ...state, [id]: '' }))
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `登录启动失败：${(error as Error).message}` }))
    } finally {
      setBusy((state) => ({ ...state, [id]: false }))
    }
  }

  /**
   * Cancel the login session of one account.
   * @param id - the account id.
   */
  const cancelLogin = async (id: string): Promise<void> => {
    try {
      await callApi(`/accounts/${id}/login`, { method: 'DELETE' })
      setLogins((state) => {
        const next = { ...state }
        delete next[id]
        return next
      })
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `取消失败：${(error as Error).message}` }))
    }
  }

  const pageStyle: CSSProperties = {
    // 宿主 main 槽是定高弹性布局且裁掉溢出；这里让面板根节点自己成为滚动容器，
    // 内容超出时可在工作区内上下滚动，而不是被宿主裁掉看不见。
    boxSizing: 'border-box',
    height: '100%',
    minHeight: 0,
    overflowY: 'auto',
    padding: '24px 28px',
    maxWidth: '880px',
    fontSize: '13px',
  }
  const cardStyle: CSSProperties = {
    border: '1px solid rgba(128,128,128,.3)',
    borderRadius: '10px',
    padding: '16px',
    marginBottom: '16px',
  }
  const labelStyle: CSSProperties = {
    display: 'block',
    fontSize: '12px',
    opacity: 0.75,
    margin: '10px 0 3px',
  }
  const inputStyle: CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '7px 9px',
    borderRadius: '6px',
    border: '1px solid rgba(128,128,128,.4)',
    background: 'transparent',
    color: 'inherit',
    font: 'inherit',
  }
  const buttonStyle: CSSProperties = {
    marginTop: '12px',
    marginRight: '8px',
    padding: '6px 14px',
    borderRadius: '6px',
    cursor: 'pointer',
    border: '1px solid rgba(128,128,128,.4)',
    background: 'rgba(128,128,128,.12)',
    color: 'inherit',
    font: 'inherit',
  }
  const primaryStyle: CSSProperties = {
    ...buttonStyle,
    marginTop: 0,
    marginRight: '10px',
    background: 'rgba(64,132,255,.18)',
    borderColor: 'rgba(64,132,255,.55)',
  }
  const linkStyle: CSSProperties = {
    color: 'inherit',
    opacity: 0.85,
    fontSize: '12px',
  }
  const loginBoxStyle: CSSProperties = {
    border: '1px dashed rgba(128,128,128,.35)',
    borderRadius: '8px',
    padding: '12px',
    margin: '10px 0 14px',
  }

  return (
    <div style={pageStyle}>
      <h2 style={{ margin: '0 0 4px', fontSize: '18px' }}>灵犀 / Tabbit 模型</h2>
      <p style={{ margin: '0 0 20px', opacity: 0.7 }}>
        点「一键登录」即可跳转到官方站点，用你自己的账号登录授权；授权成功后凭据只保存在本机，
        不会发送给第三方。也可以在下方手动粘贴 Cookie。
      </p>
      {message.global ? <p style={{ color: '#d9534f' }}>{message.global}</p> : null}
      {ACCOUNTS.map((account) => {
        const status = statuses[account.id]
        const loaded = models[account.id] ?? []
        const session = logins[account.id]
        const info = loginInfo[account.id]
        const running = Boolean(session && !TERMINAL_STATES.includes(session.state))
        return (
          <section key={account.id} style={cardStyle}>
            <h3 style={{ margin: '0 0 4px', fontSize: '15px' }}>{account.label}</h3>
            <p style={{ margin: '0 0 8px', opacity: 0.7, fontSize: '12px' }}>{account.intro}</p>
            <p style={{ margin: '0 0 4px', fontSize: '12px', opacity: 0.8 }}>
              状态：{status ? (status.configured ? '已配置凭据' : '尚未配置凭据') : '读取中…'}
              {status?.details?.uid ? `（uid ${status.details.uid}）` : ''}
              {status?.details?.userId ? `（user ${status.details.userId}）` : ''}
            </p>
            <div style={loginBoxStyle}>
              <button style={primaryStyle} disabled={busy[account.id]} onClick={() => void startLogin(account.id)}>
                一键登录
              </button>
              <button style={buttonStyle} disabled={busy[account.id]} onClick={() => void startLogin(account.id, 'browser')}>
                独立窗口登录
              </button>
              <a style={linkStyle} href={session?.url ?? info?.url ?? account.url} target="_blank" rel="noreferrer">
                打开官网
              </a>
              {running ? (
                <button style={{ ...buttonStyle, marginTop: 0, marginLeft: '10px' }} onClick={() => void cancelLogin(account.id)}>
                  取消
                </button>
              ) : null}
              {session ? (
                <p style={{ margin: '10px 0 0', fontSize: '12px', opacity: 0.85 }}>
                  {session.message}
                  {session.strategy === 'tabbit' ? '（来源：Tabbit 浏览器）' : ''}
                  {session.strategy === 'browser' ? '（来源：独立浏览器窗口）' : ''}
                </p>
              ) : (
                <p style={{ margin: '10px 0 0', fontSize: '12px', opacity: 0.7 }}>
                  {info?.hint ?? '点击「一键登录」，插件会打开官方登录页，登录成功后自动抓取会话。'}
                </p>
              )}
            </div>
            {account.fields.map((field) => (
              <div key={field.key}>
                <label style={labelStyle}>{field.label}</label>
                <input
                  style={inputStyle}
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={field.hint}
                  value={values[account.id]?.[field.key] ?? ''}
                  onChange={(event) => setValues((state) => ({
                    ...state,
                    [account.id]: { ...(state[account.id] ?? {}), [field.key]: event.target.value },
                  }))}
                />
              </div>
            ))}
            <div>
              <button style={buttonStyle} disabled={busy[account.id]} onClick={() => void save(account.id)}>保存凭据</button>
              <button style={buttonStyle} disabled={busy[account.id]} onClick={() => void remove(account.id)}>删除凭据</button>
              <button style={buttonStyle} disabled={busy[account.id]} onClick={() => void loadModels(account.id)}>刷新模型</button>
            </div>
            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px dashed rgba(128,128,128,.3)' }}>
              <button style={buttonStyle} disabled={busy[account.id]} onClick={() => void loadCheckIn(account.id)}>查签到</button>
              <button style={buttonStyle} disabled={busy[account.id]} onClick={() => void claimCheckIn(account.id)}>立即签到</button>
              <button style={{ ...buttonStyle, background: 'rgba(64,132,255,.18)', borderColor: 'rgba(64,132,255,.55)' }} disabled={busy[account.id]} onClick={() => void runTest(account.id)}>
                一键自测
              </button>
              {checkins[account.id] ? (
                <p style={{ margin: '10px 0 0', fontSize: '12px', opacity: 0.85 }}>
                  {checkins[account.id].message}
                  {checkins[account.id].balance === undefined ? '' : `，余额 ${checkins[account.id].balance} ${checkins[account.id].unit ?? ''}`}
                </p>
              ) : null}
              {checkins[account.id] && checkins[account.id].tasks.length > 0 ? (
                <ul style={{ margin: '6px 0 0', paddingLeft: '18px', fontSize: '12px', opacity: 0.8 }}>
                  {checkins[account.id].tasks.map((task) => (
                    <li key={task.key}>
                      {task.title}
                      {task.reward === undefined ? '' : ` · ${task.reward}`}
                      {task.claimed ? ' · 已领取' : task.claimable ? ' · 可领取' : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
              {reports[account.id] ? (
                <div style={{ marginTop: '8px', fontSize: '12px' }}>
                  {reports[account.id].steps.map((step) => (
                    <p key={step.name} style={{ margin: '2px 0', color: step.ok ? 'inherit' : '#d9534f' }}>
                      {step.ok ? '✓' : '✗'} {step.name}：{step.detail}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
            {message[account.id] ? <p style={{ margin: '10px 0 0', fontSize: '12px', opacity: 0.8 }}>{message[account.id]}</p> : null}
            {loaded.length > 0 ? (
              <p style={{ margin: '10px 0 0', fontSize: '12px', opacity: 0.85 }}>
                可用模型：{loaded.map((model) => model.name || model.id).join('、')}
              </p>
            ) : null}
          </section>
        )
      })}
      <p style={{ fontSize: '12px', opacity: 0.65 }}>
        凭据过期后重新点「一键登录」即可；模型列表在账号可用时来自上游实时接口，否则回落到内置目录。
      </p>
    </div>
  )
}
