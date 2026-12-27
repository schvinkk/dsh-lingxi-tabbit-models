import fs from 'node:fs';
// End-to-end: a long Tabbit conversation must still answer, and a compaction
// summarizer call must return a summary smaller than the content it replaces.
const t = JSON.parse(fs.readFileSync('C:/Users/skevin/AppData/Local/Temp/tabbit_tok.json', 'utf8'));
const accounts = { tabbit: { token: t.token } };
const ctx = {
  effect: (fn) => { ctx._cleanup = fn(); },
  credentials: {
    async readRecord(key) { const id = String(key).split('/').pop(); const p = accounts[id]; return p ? { key, kind: 'grant', payload: p } : undefined; },
    async modifyRecord() {}, async deleteRecord() {},
  },
  llm: { registerAdapter(routes, adapter) { ctx._adapters = ctx._adapters || {}; ctx._adapters[routes[0]] = adapter; return () => {}; } },
  webServer: { register: () => () => {} },
};
const mod = await import('file:///D:/KK%20Go/KK%20Go%20Data/profiles/web/node_modules/dsh-lingxi-tabbit-models/lib/index.js');
mod.apply(ctx);
const adapter = ctx._adapters['tabbit'];

// 1) A conversation far larger than Tabbit's real input limit must still answer.
const huge = [];
for (let i = 0; i < 40; i++) huge.push({ role: 'user', content: `message ${i}: ` + 'lorem ipsum dolor sit amet '.repeat(200) });
huge.push({ role: 'user', content: 'Reply with exactly: OK' });
let text = '', err = '';
try {
  for await (const c of adapter.stream({ provider: 'tabbit', model: 'DeepSeek-V4.1-Flash-1214', messages: huge })) {
    if (c.type === 'text-delta') text += c.text;
    if (c.type === 'finish' && c.reason?.kind === 'error') err = 'finish-error';
  }
} catch (e) { err = 'throw:' + e.message.slice(0, 120); }
const inputChars = huge.reduce((n, m) => n + m.content.length, 0);
console.log(`[1] long conversation: inputChars=${inputChars} answer=${JSON.stringify(text.trim().slice(0, 30))} err=${err || 'none'}`);

// 2) The compaction summarizer call must return a smaller summary.
const INSTR = 'You are now acting as a compaction engine for this AI coding assistant. Condense the conversation ABOVE into a structured checkpoint that lets another model resume the work with no loss of essential context.';
const shadowed = 'The user asked to fix the plugin. I ran the tests and found three bugs: an auth bug, a protocol bug and a limits bug. The auth bug made every international request fail with 401.';
let summary = '';
for await (const c of adapter.stream({ provider: 'tabbit', model: 'DeepSeek-V4.1-Flash-1214', messages: [{ role: 'user', content: shadowed }, { role: 'user', content: INSTR }] })) {
  if (c.type === 'text-delta') summary += c.text;
}
const shadowTok = Math.ceil(shadowed.length / 4), sumTok = Math.ceil(summary.length / 4);
console.log(`[2] compaction: shadowed=${shadowTok} summary=${sumTok} -> ${sumTok < shadowTok ? 'OK (host accepts)' : 'FAIL'}`);

// 3) A normal short request must be untouched.
let plain = '';
for await (const c of adapter.stream({ provider: 'tabbit', model: 'DeepSeek-V4.1-Flash-1214', messages: [{ role: 'user', content: 'Say exactly: hello world' }] })) {
  if (c.type === 'text-delta') plain += c.text;
}
console.log(`[3] plain request: ${JSON.stringify(plain.trim().slice(0, 40))}`);
