window.__ModuleLoader__.load({ id: "dsh-lingxi-tabbit-models", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.ts
var index_exports = {};
__export(index_exports, {
  PANEL_ID: () => PANEL_ID,
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/client/Dashboard.tsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var API_BASE = "/api/dsh-lingxi-tabbit-models";
var TERMINAL_STATES = ["done", "timeout", "closed", "error", "canceled"];
var ACCOUNTS = [
  {
    id: "lingxi-cn",
    label: "WPS 灵犀（国内版）",
    intro: "官方站点 https://lingxi.kdocs.cn 。点「一键登录」会自动打开登录窗口，登录成功后自动接入；也可手动粘贴 wps_sid。",
    url: "https://lingxi.kdocs.cn/",
    fields: [
      { key: "sid", label: "wps_sid", hint: "形如 wps_sid=xxxx 里的 xxxx 部分" },
      { key: "cookie", label: "完整 Cookie（可选）", hint: "整条 Cookie 字符串，会与 wps_sid 合并" },
      { key: "uid", label: "uid（可选）", hint: "登录后的用户标识，用于生成设备指纹" },
      { key: "deviceId", label: "deviceId（可选）", hint: "留空则由插件按账号派生" },
      { key: "baseUrl", label: "baseUrl（可选）", hint: "默认 https://lingxi.kdocs.cn" }
    ]
  },
  {
    id: "lingxi-global",
    label: "MuseWork（WPS 灵犀国际版）",
    intro: "官方站点 https://museai.im 。点「一键登录」会打开 MuseWork 登录页，登录成功后自动接入。",
    url: "https://museai.im/en-US/login",
    fields: [
      { key: "sid", label: "wps_sid", hint: "MuseWork 登录后的 wps_sid 值" },
      { key: "cookie", label: "完整 Cookie（可选）", hint: "整条 Cookie 字符串" },
      { key: "uid", label: "uid（可选）", hint: "登录后的用户标识" },
      { key: "deviceId", label: "deviceId（可选）", hint: "留空则由插件按账号派生" },
      { key: "baseUrl", label: "baseUrl（可选）", hint: "默认 https://lingxi.wps.cn" }
    ]
  },
  {
    id: "tabbit",
    label: "Tabbit 浏览器",
    intro: "官方站点 https://web.tabbit.com （国际站 https://web.tabbit.ai ，一键登录会自动识别并记住站点）。点「一键登录」会打开登录窗口；插件会读取 token（JWT）与 next-auth.session-token。",
    url: "https://web.tabbit.com/login",
    fields: [
      { key: "token", label: "token", hint: "名为 token 的 Cookie 值（三段 JWT）" },
      { key: "sessionToken", label: "next-auth.session-token（可选）", hint: "NextAuth 会话令牌" },
      { key: "deviceId", label: "deviceId（可选）", hint: "留空则由插件派生" },
      { key: "clientId", label: "clientId（可选）", hint: "浏览器客户端标识" },
      { key: "baseUrl", label: "baseUrl（可选）", hint: "默认 https://web.tabbit.com；国际站请填 https://web.tabbit.ai" }
    ]
  }
];
async function callApi(path, init) {
  const response = await fetch(API_BASE + path, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
function Dashboard() {
  const [statuses, setStatuses] = (0, import_react.useState)({});
  const [values, setValues] = (0, import_react.useState)({});
  const [models, setModels] = (0, import_react.useState)({});
  const [message, setMessage] = (0, import_react.useState)({});
  const [busy, setBusy] = (0, import_react.useState)({});
  const [logins, setLogins] = (0, import_react.useState)({});
  const [loginInfo, setLoginInfo] = (0, import_react.useState)({});
  const [checkins, setCheckins] = (0, import_react.useState)({});
  const [reports, setReports] = (0, import_react.useState)({});
  const loginsRef = (0, import_react.useRef)({});
  (0, import_react.useEffect)(() => {
    loginsRef.current = logins;
  }, [logins]);
  const refreshStatus = (0, import_react.useCallback)(async () => {
    try {
      const data = await callApi("/status");
      const next = {};
      for (const account of data.accounts ?? []) next[account.id] = account;
      setStatuses(next);
    } catch (error) {
      setMessage({ global: `读取状态失败：${error.message}` });
    }
  }, []);
  const pollLogins = (0, import_react.useCallback)(async () => {
    const entries = Object.entries(loginsRef.current).filter(([, session]) => session && !TERMINAL_STATES.includes(session.state));
    if (entries.length === 0) return;
    await Promise.all(entries.map(async ([id]) => {
      try {
        const data = await callApi(`/accounts/${id}/login`);
        if (!data.session) return;
        setLogins((state) => ({ ...state, [id]: data.session }));
        if (data.session.state === "done") {
          setMessage((state) => ({ ...state, [id]: "授权成功，已保存凭据。" }));
          await refreshStatus();
        }
      } catch (error) {
        setMessage((state) => ({ ...state, [id]: `登录状态读取失败：${error.message}` }));
      }
    }));
  }, [refreshStatus]);
  (0, import_react.useEffect)(() => {
    void refreshStatus();
    void callApi("/login-info").then((data) => {
      const next = {};
      for (const info of data.routes ?? []) next[info.route] = info;
      setLoginInfo(next);
    }).catch(() => void 0);
  }, [refreshStatus]);
  (0, import_react.useEffect)(() => {
    const timer = setInterval(() => {
      void pollLogins();
    }, 2e3);
    return () => clearInterval(timer);
  }, [pollLogins]);
  const save = async (id) => {
    setBusy((state) => ({ ...state, [id]: true }));
    try {
      const payload = {};
      for (const [key, value] of Object.entries(values[id] ?? {})) {
        if (value.trim()) payload[key] = value.trim();
      }
      await callApi(`/accounts/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      setMessage((state) => ({ ...state, [id]: "凭据已保存。" }));
      await refreshStatus();
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `保存失败：${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const remove = async (id) => {
    setBusy((state) => ({ ...state, [id]: true }));
    try {
      await callApi(`/accounts/${id}`, { method: "DELETE" });
      setValues((state) => ({ ...state, [id]: {} }));
      setMessage((state) => ({ ...state, [id]: "凭据已删除。" }));
      await refreshStatus();
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `删除失败：${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const loadModels = async (id) => {
    setBusy((state) => ({ ...state, [id]: true }));
    try {
      const data = await callApi(`/models/${id}`);
      setModels((state) => ({ ...state, [id]: data.models ?? [] }));
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `读取模型失败：${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const loadCheckIn = async (id) => {
    setBusy((state) => ({ ...state, [id]: true }));
    try {
      const data = await callApi(`/checkin?route=${id}`);
      setCheckins((state) => ({ ...state, [id]: data }));
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `读取签到状态失败：${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const claimCheckIn = async (id) => {
    setBusy((state) => ({ ...state, [id]: true }));
    try {
      const data = await callApi(`/checkin?route=${id}`, { method: "POST" });
      setCheckins((state) => ({ ...state, [id]: data.state }));
      setMessage((state) => ({ ...state, [id]: data.message ?? "" }));
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `签到失败：${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const runTest = async (id) => {
    setBusy((state) => ({ ...state, [id]: true }));
    setMessage((state) => ({ ...state, [id]: "正在自测，会真实调用上游，请稍候…" }));
    try {
      const data = await callApi(`/selftest?route=${id}`);
      setReports((state) => ({ ...state, [id]: data }));
      setMessage((state) => ({ ...state, [id]: data.ok ? "自测全部通过" : "自测有失败项，见下方结果" }));
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `自测失败：${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const startLogin = async (id, mode = "auto") => {
    setBusy((state) => ({ ...state, [id]: true }));
    try {
      const data = await callApi(`/accounts/${id}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode })
      });
      if (data.session) setLogins((state) => ({ ...state, [id]: data.session }));
      setMessage((state) => ({ ...state, [id]: "" }));
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `登录启动失败：${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const cancelLogin = async (id) => {
    try {
      await callApi(`/accounts/${id}/login`, { method: "DELETE" });
      setLogins((state) => {
        const next = { ...state };
        delete next[id];
        return next;
      });
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `取消失败：${error.message}` }));
    }
  };
  const pageStyle = {
    // 宿主 main 槽是定高弹性布局且裁掉溢出；这里让面板根节点自己成为滚动容器，
    // 内容超出时可在工作区内上下滚动，而不是被宿主裁掉看不见。
    boxSizing: "border-box",
    height: "100%",
    minHeight: 0,
    overflowY: "auto",
    padding: "24px 28px",
    maxWidth: "880px",
    fontSize: "13px"
  };
  const cardStyle = {
    border: "1px solid rgba(128,128,128,.3)",
    borderRadius: "10px",
    padding: "16px",
    marginBottom: "16px"
  };
  const labelStyle = {
    display: "block",
    fontSize: "12px",
    opacity: 0.75,
    margin: "10px 0 3px"
  };
  const inputStyle = {
    width: "100%",
    boxSizing: "border-box",
    padding: "7px 9px",
    borderRadius: "6px",
    border: "1px solid rgba(128,128,128,.4)",
    background: "transparent",
    color: "inherit",
    font: "inherit"
  };
  const buttonStyle = {
    marginTop: "12px",
    marginRight: "8px",
    padding: "6px 14px",
    borderRadius: "6px",
    cursor: "pointer",
    border: "1px solid rgba(128,128,128,.4)",
    background: "rgba(128,128,128,.12)",
    color: "inherit",
    font: "inherit"
  };
  const primaryStyle = {
    ...buttonStyle,
    marginTop: 0,
    marginRight: "10px",
    background: "rgba(64,132,255,.18)",
    borderColor: "rgba(64,132,255,.55)"
  };
  const linkStyle = {
    color: "inherit",
    opacity: 0.85,
    fontSize: "12px"
  };
  const loginBoxStyle = {
    border: "1px dashed rgba(128,128,128,.35)",
    borderRadius: "8px",
    padding: "12px",
    margin: "10px 0 14px"
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: pageStyle, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { style: { margin: "0 0 4px", fontSize: "18px" }, children: "灵犀 / Tabbit 模型" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { margin: "0 0 20px", opacity: 0.7 }, children: "点「一键登录」即可跳转到官方站点，用你自己的账号登录授权；授权成功后凭据只保存在本机， 不会发送给第三方。也可以在下方手动粘贴 Cookie。" }),
    message.global ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { color: "#d9534f" }, children: message.global }) : null,
    ACCOUNTS.map((account) => {
      const status = statuses[account.id];
      const loaded = models[account.id] ?? [];
      const session = logins[account.id];
      const info = loginInfo[account.id];
      const running = Boolean(session && !TERMINAL_STATES.includes(session.state));
      return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { style: cardStyle, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { style: { margin: "0 0 4px", fontSize: "15px" }, children: account.label }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { margin: "0 0 8px", opacity: 0.7, fontSize: "12px" }, children: account.intro }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: "0 0 4px", fontSize: "12px", opacity: 0.8 }, children: [
          "状态：",
          status ? status.configured ? "已配置凭据" : "尚未配置凭据" : "读取中…",
          status?.details?.uid ? `（uid ${status.details.uid}）` : "",
          status?.details?.userId ? `（user ${status.details.userId}）` : ""
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: loginBoxStyle, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: primaryStyle, disabled: busy[account.id], onClick: () => void startLogin(account.id), children: "一键登录" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void startLogin(account.id, "browser"), children: "独立窗口登录" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { style: linkStyle, href: session?.url ?? info?.url ?? account.url, target: "_blank", rel: "noreferrer", children: "打开官网" }),
          running ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: { ...buttonStyle, marginTop: 0, marginLeft: "10px" }, onClick: () => void cancelLogin(account.id), children: "取消" }) : null,
          session ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: "10px 0 0", fontSize: "12px", opacity: 0.85 }, children: [
            session.message,
            session.strategy === "tabbit" ? "（来源：Tabbit 浏览器）" : "",
            session.strategy === "browser" ? "（来源：独立浏览器窗口）" : ""
          ] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { margin: "10px 0 0", fontSize: "12px", opacity: 0.7 }, children: info?.hint ?? "点击「一键登录」，插件会打开官方登录页，登录成功后自动抓取会话。" })
        ] }),
        account.fields.map((field) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", { style: labelStyle, children: field.label }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "input",
            {
              style: inputStyle,
              type: "text",
              autoComplete: "off",
              spellCheck: false,
              placeholder: field.hint,
              value: values[account.id]?.[field.key] ?? "",
              onChange: (event) => setValues((state) => ({
                ...state,
                [account.id]: { ...state[account.id] ?? {}, [field.key]: event.target.value }
              }))
            }
          )
        ] }, field.key)),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void save(account.id), children: "保存凭据" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void remove(account.id), children: "删除凭据" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void loadModels(account.id), children: "刷新模型" })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: { marginTop: "14px", paddingTop: "12px", borderTop: "1px dashed rgba(128,128,128,.3)" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void loadCheckIn(account.id), children: "查签到" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void claimCheckIn(account.id), children: "立即签到" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: { ...buttonStyle, background: "rgba(64,132,255,.18)", borderColor: "rgba(64,132,255,.55)" }, disabled: busy[account.id], onClick: () => void runTest(account.id), children: "一键自测" }),
          checkins[account.id] ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: "10px 0 0", fontSize: "12px", opacity: 0.85 }, children: [
            checkins[account.id].message,
            checkins[account.id].balance === void 0 ? "" : `，余额 ${checkins[account.id].balance} ${checkins[account.id].unit ?? ""}`
          ] }) : null,
          checkins[account.id] && checkins[account.id].tasks.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { style: { margin: "6px 0 0", paddingLeft: "18px", fontSize: "12px", opacity: 0.8 }, children: checkins[account.id].tasks.map((task) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
            task.title,
            task.reward === void 0 ? "" : ` · ${task.reward}`,
            task.claimed ? " · 已领取" : task.claimable ? " · 可领取" : ""
          ] }, task.key)) }) : null,
          reports[account.id] ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: { marginTop: "8px", fontSize: "12px" }, children: reports[account.id].steps.map((step) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: "2px 0", color: step.ok ? "inherit" : "#d9534f" }, children: [
            step.ok ? "✓" : "✗",
            " ",
            step.name,
            "：",
            step.detail
          ] }, step.name)) }) : null
        ] }),
        message[account.id] ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { margin: "10px 0 0", fontSize: "12px", opacity: 0.8 }, children: message[account.id] }) : null,
        loaded.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: "10px 0 0", fontSize: "12px", opacity: 0.85 }, children: [
          "可用模型：",
          loaded.map((model) => model.name || model.id).join("、")
        ] }) : null
      ] }, account.id);
    }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { fontSize: "12px", opacity: 0.65 }, children: "凭据过期后重新点「一键登录」即可；模型列表在账号可用时来自上游实时接口，否则回落到内置目录。" })
  ] });
}

// src/client/PanelIcon.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function PanelIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "svg",
    {
      width: "18",
      height: "18",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M12 12l8-4.5M12 12v9M12 12L4 7.5" })
      ]
    }
  );
}

// src/client/index.ts
var inject = ["slots"];
var PANEL_ID = "lingxi-tabbit-models";
function apply(ctx) {
  ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
    name: "sidebar.panellist",
    id: PANEL_ID,
    order: 100,
    label: "灵犀 / Tabbit 模型"
  }, PanelIcon));
  ctx.slots.inject("main", () => ctx.slots.register({
    name: "main",
    key: PANEL_ID
  }, Dashboard));
}
return module.exports; } });
