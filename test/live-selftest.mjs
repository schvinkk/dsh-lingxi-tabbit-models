import fs from 'node:fs';
// Run the self-test endpoint of the deployed bundle for one route.
const route = process.argv[2] ?? 'tabbit';
const raw = fs.readFileSync('D:/KK Go/KK Go Data/.credentials.yaml', 'utf8');
const blk = raw.match(/dsh-lingxi-tabbit-models\/lingxi-cn:[\s\S]*?(?=\n  dsh-lingxi-tabbit-models\/lingxi-global:)/)[0];
const cnCookie = blk.replace(/^[\s\S]*?cookie:\s*/, '').split('\n').map((s) => s.trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ');
const cnSid = blk.match(/sid:\s*(\S+)/)[1];
const cnUid = blk.match(/uid:\s*"?(\d+)"?/)[1];
const gm = raw.match(/dsh-lingxi-tabbit-models\/lingxi-global:[\s\S]*?(?=\n  dsh-lingxi-tabbit-models\/tabbit:)/)[0];
const gAccess = gm.match(/accessToken:\s*(\S+)/)[1];
const gUid = gm.match(/uid:\s*"?(\d+)"?/)[1];
const tm = raw.match(/dsh-lingxi-tabbit-models\/tabbit:[\s\S]*?(?=\nrefs:)/)[0];
const tToken = tm.match(/token:\s*(\S+)/)[1];
const accounts = {
  'lingxi-cn': { sid: cnSid, uid: cnUid, cookie: cnCookie },
  'lingxi-global': { sid: gAccess, accessToken: gAccess, uid: gUid, baseUrl: 'https://museai.im' },
  tabbit: { token: tToken },
};
const handlers = new Map();
const ctx = {
  effect(fn) { ctx._cleanup = fn(); },
  credentials: {
    async readRecord(key) { const id = String(key).split('/').pop(); const p = accounts[id]; return p ? { key, kind: 'grant', payload: p } : undefined; },
    async modifyRecord() {}, async deleteRecord() {},
  },
  llm: { registerAdapter(routes, adapter) { ctx._adapters = ctx._adapters || {}; ctx._adapters[routes[0]] = adapter; return () => {}; } },
  webServer: { register(spec) { handlers.set(spec.path, spec.handler); return () => {}; } },
};
const mod = await import('file:///D:/KK%20Go/KK%20Go%20Data/profiles/web/node_modules/dsh-lingxi-tabbit-models/lib/index.js');
mod.apply(ctx);
const BASE = '/api/dsh-lingxi-tabbit-models';
const path = `${BASE}/selftest?route=${route}`;
const handler = handlers.get(BASE + '/selftest');
let payload = '';
const res = { writeHead(s) { this.status = s; }, end(c) { payload = c === undefined ? payload : String(c); } };
const started = Date.now();
await handler({ method: 'GET', url: path, headers: {}, on() {}, [Symbol.asyncIterator]: async function* () {} }, res);
const rep = JSON.parse(payload);
console.log(`${route}: ok=${rep.ok} (${Date.now() - started}ms)`);
for (const st of rep.steps ?? []) console.log(`  ${st.ok ? 'PASS' : 'FAIL'} ${st.name}: ${st.detail} (${st.ms}ms)`);
if (rep.error) console.log('  error:', rep.error);
