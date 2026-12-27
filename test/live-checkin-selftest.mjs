import fs from 'node:fs';
// Drive the real deployed bundle through its own HTTP handlers, so the test
// exercises exactly the code the host runs.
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
  webServer: {
    register(spec) {
      handlers.set(spec.path, spec.handler);
      return () => {};
    },
  },
};
const mod = await import('file:///D:/KK%20Go/KK%20Go%20Data/profiles/web/node_modules/dsh-lingxi-tabbit-models/lib/index.js');
mod.apply(ctx);

const BASE = '/api/dsh-lingxi-tabbit-models';
async function call(path, method = 'GET') {
  const handler = handlers.get(path.split('?')[0]);
  if (!handler) throw new Error('no handler for ' + path);
  let payload = '';
  const res = {
    writeHead(status, headers) { this.status = status; },
    end(chunk) { payload = chunk === undefined ? payload : String(chunk); },
  };
  await handler({ method, url: path, headers: {}, on() {}, [Symbol.asyncIterator]: async function* () {} }, res);
  return { status: res.status ?? 200, body: payload ? JSON.parse(payload) : null };
}

console.log('=== check-in state ===');
for (const route of ['lingxi-cn', 'lingxi-global', 'tabbit']) {
  const r = await call(`${BASE}/checkin?route=${route}`);
  const s = r.body;
  if (s.error) { console.log(`${route}: ${r.status} ${s.error}`); continue; }
  console.log(`${route}: supported=${s.supported} balance=${s.balance ?? '-'} ${s.unit ?? ''} "${s.message}"`);
  for (const t of s.tasks ?? []) console.log(`    ${t.key} ${t.claimed ? '已领' : t.claimable ? '可领' : '—'} ${t.reward ?? ''}`);
}

console.log('\n=== claim ===');
for (const route of ['lingxi-cn', 'lingxi-global', 'tabbit']) {
  const r = await call(`${BASE}/checkin?route=${route}`, 'POST');
  console.log(`${route}: ${r.status} claimed=${r.body?.claimed ?? '-'} "${r.body?.message ?? r.body?.error ?? ''}"`);
}

console.log('\n=== self test ===');
for (const route of ['lingxi-cn', 'tabbit']) {
  const r = await call(`${BASE}/selftest?route=${route}`);
  const rep = r.body;
  if (rep.error) { console.log(`${route}: ${r.status} ${rep.error}`); continue; }
  console.log(`${route}: ok=${rep.ok}`);
  for (const st of rep.steps) console.log(`    ${st.ok ? 'PASS' : 'FAIL'} ${st.name}: ${st.detail} (${st.ms}ms)`);
}
