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
var ACCOUNTS = [
  {
    id: "lingxi-cn",
    label: "WPS \u7075\u7280\uFF08\u56FD\u5185\u7248\uFF09",
    intro: "\u767B\u5F55 https://lingxi.kdocs.cn \u540E\uFF0C\u4ECE\u5F00\u53D1\u8005\u5DE5\u5177\u7684 Cookie \u91CC\u53D6 wps_sid \u7684\u503C\u3002",
    fields: [
      { key: "sid", label: "wps_sid", hint: "\u5F62\u5982 wps_sid=xxxx \u91CC\u7684 xxxx \u90E8\u5206" },
      { key: "cookie", label: "\u5B8C\u6574 Cookie\uFF08\u53EF\u9009\uFF09", hint: "\u6574\u6761 Cookie \u5B57\u7B26\u4E32\uFF0C\u4F1A\u4E0E wps_sid \u5408\u5E76" },
      { key: "uid", label: "uid\uFF08\u53EF\u9009\uFF09", hint: "\u767B\u5F55\u540E\u7684\u7528\u6237\u6807\u8BC6\uFF0C\u7528\u4E8E\u751F\u6210\u8BBE\u5907\u6307\u7EB9" },
      { key: "deviceId", label: "deviceId\uFF08\u53EF\u9009\uFF09", hint: "\u7559\u7A7A\u5219\u7531\u63D2\u4EF6\u6309\u8D26\u53F7\u6D3E\u751F" },
      { key: "baseUrl", label: "baseUrl\uFF08\u53EF\u9009\uFF09", hint: "\u9ED8\u8BA4 https://lingxi.kdocs.cn" }
    ]
  },
  {
    id: "lingxi-global",
    label: "WPS \u7075\u7280\uFF08\u6D77\u5916\u7248\uFF09",
    intro: "\u6D77\u5916\u7248\u8D26\u53F7\u540C\u6837\u9700\u8981 wps_sid\uFF1B\u5982\u7AD9\u70B9\u4E0D\u540C\uFF0C\u53EF\u5728 baseUrl \u91CC\u8986\u76D6\u3002",
    fields: [
      { key: "sid", label: "wps_sid", hint: "\u6D77\u5916\u7AD9\u70B9\u7684 wps_sid \u503C" },
      { key: "cookie", label: "\u5B8C\u6574 Cookie\uFF08\u53EF\u9009\uFF09", hint: "\u6574\u6761 Cookie \u5B57\u7B26\u4E32" },
      { key: "uid", label: "uid\uFF08\u53EF\u9009\uFF09", hint: "\u767B\u5F55\u540E\u7684\u7528\u6237\u6807\u8BC6" },
      { key: "deviceId", label: "deviceId\uFF08\u53EF\u9009\uFF09", hint: "\u7559\u7A7A\u5219\u7531\u63D2\u4EF6\u6309\u8D26\u53F7\u6D3E\u751F" },
      { key: "baseUrl", label: "baseUrl\uFF08\u53EF\u9009\uFF09", hint: "\u9ED8\u8BA4 https://lingxi.wps.cn" }
    ]
  },
  {
    id: "tabbit",
    label: "Tabbit \u6D4F\u89C8\u5668",
    intro: "\u767B\u5F55 https://web.tabbit.com \u540E\uFF0C\u4ECE Cookie \u91CC\u53D6 token\uFF08JWT\uFF09\u4E0E next-auth.session-token\u3002",
    fields: [
      { key: "token", label: "token", hint: "\u540D\u4E3A token \u7684 Cookie \u503C\uFF08\u4E09\u6BB5 JWT\uFF09" },
      { key: "sessionToken", label: "next-auth.session-token\uFF08\u53EF\u9009\uFF09", hint: "NextAuth \u4F1A\u8BDD\u4EE4\u724C" },
      { key: "deviceId", label: "deviceId\uFF08\u53EF\u9009\uFF09", hint: "\u7559\u7A7A\u5219\u7531\u63D2\u4EF6\u6D3E\u751F" },
      { key: "clientId", label: "clientId\uFF08\u53EF\u9009\uFF09", hint: "\u6D4F\u89C8\u5668\u5BA2\u6237\u7AEF\u6807\u8BC6" },
      { key: "baseUrl", label: "baseUrl\uFF08\u53EF\u9009\uFF09", hint: "\u9ED8\u8BA4 https://web.tabbit.com" }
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
  const refreshStatus = (0, import_react.useCallback)(async () => {
    try {
      const data = await callApi("/status");
      const next = {};
      for (const account of data.accounts ?? []) next[account.id] = account;
      setStatuses(next);
    } catch (error) {
      setMessage({ global: `\u8BFB\u53D6\u72B6\u6001\u5931\u8D25\uFF1A${error.message}` });
    }
  }, []);
  (0, import_react.useEffect)(() => {
    void refreshStatus();
  }, [refreshStatus]);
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
      setMessage((state) => ({ ...state, [id]: "\u51ED\u636E\u5DF2\u4FDD\u5B58\u3002" }));
      await refreshStatus();
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `\u4FDD\u5B58\u5931\u8D25\uFF1A${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const remove = async (id) => {
    setBusy((state) => ({ ...state, [id]: true }));
    try {
      await callApi(`/accounts/${id}`, { method: "DELETE" });
      setValues((state) => ({ ...state, [id]: {} }));
      setMessage((state) => ({ ...state, [id]: "\u51ED\u636E\u5DF2\u5220\u9664\u3002" }));
      await refreshStatus();
    } catch (error) {
      setMessage((state) => ({ ...state, [id]: `\u5220\u9664\u5931\u8D25\uFF1A${error.message}` }));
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
      setMessage((state) => ({ ...state, [id]: `\u8BFB\u53D6\u6A21\u578B\u5931\u8D25\uFF1A${error.message}` }));
    } finally {
      setBusy((state) => ({ ...state, [id]: false }));
    }
  };
  const pageStyle = {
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
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { style: pageStyle, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { style: { margin: "0 0 4px", fontSize: "18px" }, children: "\u7075\u7280 / Tabbit \u6A21\u578B" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { margin: "0 0 20px", opacity: 0.7 }, children: "\u7C98\u8D34\u4F60\u81EA\u5DF1\u7684\u8D26\u53F7\u51ED\u636E\uFF0C\u5373\u53EF\u5728 DeepSeek Harness \u91CC\u4F7F\u7528 WPS \u7075\u7280\uFF08\u56FD\u5185\u7248 / \u6D77\u5916\u7248\uFF09\u4E0E Tabbit \u5185\u7F6E\u6A21\u578B\u3002 \u51ED\u636E\u53EA\u4FDD\u5B58\u5728\u672C\u673A\uFF0C\u4E0D\u4F1A\u53D1\u9001\u7ED9\u7B2C\u4E09\u65B9\u3002" }),
    message.global ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { color: "#d9534f" }, children: message.global }) : null,
    ACCOUNTS.map((account) => {
      const status = statuses[account.id];
      const loaded = models[account.id] ?? [];
      return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { style: cardStyle, children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { style: { margin: "0 0 4px", fontSize: "15px" }, children: account.label }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { margin: "0 0 8px", opacity: 0.7, fontSize: "12px" }, children: account.intro }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: "0 0 4px", fontSize: "12px", opacity: 0.8 }, children: [
          "\u72B6\u6001\uFF1A",
          status ? status.configured ? "\u5DF2\u914D\u7F6E\u51ED\u636E" : "\u5C1A\u672A\u914D\u7F6E\u51ED\u636E" : "\u8BFB\u53D6\u4E2D\u2026",
          status?.details?.uid ? `\uFF08uid ${status.details.uid}\uFF09` : "",
          status?.details?.userId ? `\uFF08user ${status.details.userId}\uFF09` : ""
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
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void save(account.id), children: "\u4FDD\u5B58\u51ED\u636E" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void remove(account.id), children: "\u5220\u9664\u51ED\u636E" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { style: buttonStyle, disabled: busy[account.id], onClick: () => void loadModels(account.id), children: "\u5237\u65B0\u6A21\u578B" })
        ] }),
        message[account.id] ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { margin: "10px 0 0", fontSize: "12px", opacity: 0.8 }, children: message[account.id] }) : null,
        loaded.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { style: { margin: "10px 0 0", fontSize: "12px", opacity: 0.85 }, children: [
          "\u53EF\u7528\u6A21\u578B\uFF1A",
          loaded.map((model) => model.name || model.id).join("\u3001")
        ] }) : null
      ] }, account.id);
    }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { style: { fontSize: "12px", opacity: 0.65 }, children: "\u51ED\u636E\u8FC7\u671F\u540E\u91CD\u65B0\u7C98\u8D34\u5373\u53EF\uFF1B\u6A21\u578B\u5217\u8868\u5728\u8D26\u53F7\u53EF\u7528\u65F6\u6765\u81EA\u4E0A\u6E38\u5B9E\u65F6\u63A5\u53E3\uFF0C\u5426\u5219\u56DE\u843D\u5230\u5185\u7F6E\u76EE\u5F55\u3002" })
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
    label: "\u7075\u7280 / Tabbit \u6A21\u578B"
  }, PanelIcon));
  ctx.slots.inject("main", () => ctx.slots.register({
    name: "main",
    key: PANEL_ID
  }, Dashboard));
}
return module.exports; } });
