import fs from 'node:fs';
const tok = JSON.parse(fs.readFileSync('C:/Users/skevin/AppData/Local/Temp/museai_tok.json', 'utf8'));
const base = 'https://museai.im';
const H = { 'Authorization': 'Bearer ' + tok.access, 'Content-Type': 'application/json', 'Accept': 'application/json' };
for (const p of ['/api/v1/users/self', '/api/v1/sessions/models', '/api/v1/credits/balance', '/api/v1/rewards-center/overview', '/api/v1/agents']) {
  try {
    const r = await fetch(base + p, { headers: H });
    const t = await r.text();
    console.log(`${p} -> ${r.status} ${t.slice(0, 180).replace(/\s+/g, ' ')}`);
  } catch (e) { console.log(`${p} ERR`); }
}
