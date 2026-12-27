import fs from 'node:fs';
const tok = JSON.parse(fs.readFileSync('C:/Users/skevin/AppData/Local/Temp/museai_tok.json', 'utf8'));
const tt = JSON.parse(fs.readFileSync('C:/Users/skevin/AppData/Local/Temp/tabbit_tok.json', 'utf8'));
const cred = fs.readFileSync('D:/KK Go/KK Go Data/.credentials.yaml', 'utf8');
const m = cred.match(/dsh-lingxi-tabbit-models\/lingxi-cn:[\s\S]*?(?=\n  dsh-lingxi-tabbit-models\/lingxi-global:)/);
const blk = m[0];
const sid = blk.match(/sid:\s*(\S+)/)[1];
const uid = blk.match(/uid:\s*"?(\d+)"?/)[1];
const cookie = blk.replace(/^[\s\S]*?cookie:\s*/, '').split('\n').map((s) => s.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
const accounts = {
  'lingxi-cn': { sid, uid, cookie },
  'lingxi-global': { sid: tok.access, accessToken: tok.access, uid: tok.uid, baseUrl: 'https://museai.im' },
  tabbit: { token: tt.token },
};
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

for (const [route, model, effort] of [['lingxi-cn', 'deepseek-v4.1-flash-1214', 'high'], ['lingxi-global', 'gpt-6-luna', 'medium'], ['tabbit', 'DeepSeek-V4.1-Flash-1214', 'high']]) {
  const adapter = ctx._adapters[route];
  const info = await adapter.resolveModel(route, model);
  const efforts = info.reasoning ? info.reasoning.efforts.map((x) => x.id).join('/') : 'none';
  let text = '', reasoning = 0, err = '';
  try {
    for await (const c of adapter.stream({ provider: route, model, messages: [{ role: 'user', content: 'Say exactly: hello world' }], reasoningEffort: effort })) {
      if (c.type === 'text-delta') text += c.text;
      if (c.type === 'reasoning-delta') reasoning += c.text.length;
    }
  } catch (e) { err = e.message.slice(0, 120); }
  console.log(`${route}: ctx=${info.context?.contextWindow} maxTok=${info.defaultMaxTokens} efforts=${efforts} reasoning=${reasoning} text=${JSON.stringify(text.trim().slice(0, 30))} err=${err || 'none'}`);
}

// Global with an effort the upstream does not accept (the old 400 bug).
{
  const adapter = ctx._adapters['lingxi-global'];
  let text = '', err = '';
  try {
    for await (const c of adapter.stream({ provider: 'lingxi-global', model: 'gpt-6-luna', messages: [{ role: 'user', content: 'Say exactly: hello world' }], reasoningEffort: 'off' })) {
      if (c.type === 'text-delta') text += c.text;
    }
  } catch (e) { err = e.message.slice(0, 100); }
  console.log(`global effort=off (invalid upstream): text=${JSON.stringify(text.trim().slice(0, 30))} err=${err || 'none'}`);
}
