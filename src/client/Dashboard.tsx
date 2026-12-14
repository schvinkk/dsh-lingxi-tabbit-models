/** The dashboard page: paste your own account credentials and watch the offered models. */

import { useCallback, useEffect, useState, type CSSProperties } from 'react'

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

/** The editable fields of one account. */
const ACCOUNTS: { id: string; label: string; intro: string; fields: FieldSpec[] }[] = [
  {
    id: 'lingxi-cn',
    label: 'WPS 灵犀（国内版）',
    intro: '登录 https://lingxi.kdocs.cn 后，从开发者工具的 Cookie 里取 wps_sid 的值。',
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
    label: 'WPS 灵犀（海外版）',
    intro: '海外版账号同样需要 wps_sid；如站点不同，可在 baseUrl 里覆盖。',
    fields: [
      { key: 'sid', label: 'wps_sid', hint: '海外站点的 wps_sid 值' },
      { key: 'cookie', label: '完整 Cookie（可选）', hint: '整条 Cookie 字符串' },
      { key: 'uid', label: 'uid（可选）', hint: '登录后的用户标识' },
      { key: 'deviceId', label: 'deviceId（可选）', hint: '留空则由插件按账号派生' },
      { key: 'baseUrl', label: 'baseUrl（可选）', hint: '默认 https://lingxi.wps.cn' },
    ],
  },
  {
    id: 'tabbit',
    label: 'Tabbit 浏览器',
    intro: '登录 https://web.tabbit.com 后，从 Cookie 里取 token（JWT）与 next-auth.session-token。',
    fields: [
      { key: 'token', label: 'token', hint: '名为 token 的 Cookie 值（三段 JWT）' },
      { key: 'sessionToken', label: 'next-auth.session-token（可选）', hint: 'NextAuth 会话令牌' },
      { key: 'deviceId', label: 'deviceId（可选）', hint: '留空则由插件派生' },
      { key: 'clientId', label: 'clientId（可选）', hint: '浏览器客户端标识' },
      { key: 'baseUrl', label: 'baseUrl（可选）', hint: '默认 https://web.tabbit.com' },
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

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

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

  const pageStyle: CSSProperties = {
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

  return (
    <div style={pageStyle}>
      <h2 style={{ margin: '0 0 4px', fontSize: '18px' }}>灵犀 / Tabbit 模型</h2>
      <p style={{ margin: '0 0 20px', opacity: 0.7 }}>
        粘贴你自己的账号凭据，即可在 DeepSeek Harness 里使用 WPS 灵犀（国内版 / 海外版）与 Tabbit 内置模型。
        凭据只保存在本机，不会发送给第三方。
      </p>
      {message.global ? <p style={{ color: '#d9534f' }}>{message.global}</p> : null}
      {ACCOUNTS.map((account) => {
        const status = statuses[account.id]
        const loaded = models[account.id] ?? []
        return (
          <section key={account.id} style={cardStyle}>
            <h3 style={{ margin: '0 0 4px', fontSize: '15px' }}>{account.label}</h3>
            <p style={{ margin: '0 0 8px', opacity: 0.7, fontSize: '12px' }}>{account.intro}</p>
            <p style={{ margin: '0 0 4px', fontSize: '12px', opacity: 0.8 }}>
              状态：{status ? (status.configured ? '已配置凭据' : '尚未配置凭据') : '读取中…'}
              {status?.details?.uid ? `（uid ${status.details.uid}）` : ''}
              {status?.details?.userId ? `（user ${status.details.userId}）` : ''}
            </p>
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
        凭据过期后重新粘贴即可；模型列表在账号可用时来自上游实时接口，否则回落到内置目录。
      </p>
    </div>
  )
}
