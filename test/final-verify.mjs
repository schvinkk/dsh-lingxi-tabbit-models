// Full host-equivalent model-switch check for the Tabbit route.
//
// It replays, in order:
//   1. the host's threshold/retain derivation from the adapter's model info
//   2. the host's range selection (keep the last `retain` tokens)
//   3. the host's summarizer call through the adapter
//   4. the host's framed comparison (summary + 98 token frame vs shadowed)
//
// It runs the same check for a range of history sizes, so the failure is not
// only absent at one lucky size.
import fs from 'node:fs';

const t = JSON.parse(fs.readFileSync('C:/Users/skevin/AppData/Local/Temp/tabbit_tok.json', 'utf8'));
const accounts = { tabbit: { token: t.token } };
const ctx = {
  effect(fn) { ctx._cleanup = fn(); },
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

const hostDir = 'D:/KK Go/dsh/node_modules/@deepseek-ai/dsh-compaction-basic/src';
const cfg = fs.readFileSync(hostDir + '/config.ts', 'utf8');
const thresholdRatio = Number(cfg.match(/const DEFAULT_THRESHOLD_RATIO = ([\d.]+)/)[1]);
const retainRatio = Number(cfg.match(/const DEFAULT_RETAIN_RATIO = ([\d.]+)/)[1]);
const headroom = Number(cfg.match(/const headroomTokens = config\.headroomTokens \?\? ([\d_]+)/)[1].replace(/_/g, ''));
const sum = fs.readFileSync(hostDir + '/summarizer.ts', 'utf8');
const PREAMBLE = sum.match(/const CHECKPOINT_PREAMBLE =\s*'([^']*)'/)[1];
const INSTR = sum.match(/const COMPACTION_INSTRUCTION = \[([\s\S]*?)\n\]/)[1]
  .split('\n').map((l) => (l.match(/^\s*'((?:[^'\\]|\\.)*)',?\s*$/) || [])[1])
  .filter((x) => x !== undefined)
  .map((x) => x.replace(/\\'/g, "'").replace(/\\\\/g, '\\'))
  .join('\n');

const C = 4, BO = 4, RO = 4;
const frameTokens = Math.ceil((PREAMBLE.length + '\n\n<compacted-summary>'.length) / C) + BO + Math.ceil('</compacted-summary>'.length / C) + BO + RO;

async function summarize(model, shadowedText) {
  let answer = '';
  for await (const c of adapter.stream({
    provider: 'tabbit', model,
    messages: [{ role: 'user', content: shadowedText }, { role: 'user', content: INSTR }],
  })) {
    if (c.type === 'text-delta') answer += c.text;
  }
  return answer;
}

const MODEL = 'DeepSeek-V4.1-Flash-1214';
const info = await adapter.resolveModel('tabbit', MODEL);
const ctxW = info.context?.contextWindow ?? 0;
const reserved = info.defaultMaxTokens ?? 0;
const mb = ctxW - reserved;
const threshold = Math.floor(Math.min(ctxW * thresholdRatio, mb - headroom));
const retain = Math.floor(mb * retainRatio);

console.log(`model=${MODEL} ctxW=${ctxW} reserved=${reserved}`);
console.log(`host: threshold=${threshold} retain=${retain} frame=${frameTokens} tokens`);
console.log('');

// Walk history sizes across the interesting range.
const results = [];
for (const historyTokens of [threshold, threshold + 1000, threshold + 5000, threshold + 20000, threshold + 60000]) {
  if (historyTokens <= 0) continue;
  const shadowedTokens = historyTokens - retain;
  if (shadowedTokens <= 0) { results.push([historyTokens, 'n/a', 'no range']); continue; }
  // Build a shadowed region of that size.
  const shadowedText = 'The user asked to fix the plugin and I ran the tests. '.repeat(Math.ceil(shadowedTokens / 12));
  const answer = await summarize(MODEL, shadowedText);
  const framedAnswer = frameTokens + Math.ceil(answer.length / C) + BO;
  const framedShadowed = Math.ceil(shadowedText.length / C) + BO + RO;
  const ok = framedAnswer < framedShadowed;
  results.push([historyTokens, shadowedTokens, `${framedAnswer} vs ${framedShadowed} ${ok ? 'OK' : 'FAIL'}`]);
}
for (const [h, s, r] of results) console.log(`history=${h} shadowed=${s} -> ${r}`);
const allOk = results.every(([, , r]) => String(r).includes('OK') || String(r) === 'no range');
console.log('');
console.log(allOk ? 'ALL model-switch compactions succeed' : 'SOME STILL FAIL');
