// Reproduce the host's model-switch compaction against the plugin adapter,
// using the host's own compaction code and the real Tabbit account.
//
// The host fails with:
//   Cannot switch to tabbit/<model>: context compaction failed:
//   summary is not smaller than the shadowed content (956 estimated framed tokens >= 154)
//
// This script reproduces the two halves of that comparison:
//   1. the compaction threshold the host derives from the adapter's model info
//   2. the size of the summary the adapter returns for the summarizer call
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
const instrBlock = sum.match(/const COMPACTION_INSTRUCTION = \[([\s\S]*?)\n\]/)[1];
const INSTR = instrBlock.split('\n')
  .map((l) => (l.match(/^\s*'((?:[^'\\]|\\.)*)',?\s*$/) || [])[1])
  .filter((x) => x !== undefined)
  .map((x) => x.replace(/\\'/g, "'").replace(/\\\\/g, '\\'))
  .join('\n');

const CHARS_PER_TOKEN = 4, BLOCK_OVERHEAD = 4, ROLE_OVERHEAD = 4;
const estBlock = (b) => Math.ceil(b.length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD;
const frameTokens = estBlock(PREAMBLE + '\n\n<compacted-summary>') + estBlock('</compacted-summary>') + ROLE_OVERHEAD;

async function check(model, shadowed) {
  const info = await adapter.resolveModel('tabbit', model);
  const ctxW = info.context?.contextWindow ?? 0;
  const reserved = info.defaultMaxTokens ?? 0;
  const messageBudget = ctxW - reserved;
  const pressure = messageBudget - headroom;
  const threshold = Math.floor(Math.min(ctxW * thresholdRatio, pressure));
  const retain = Math.floor(messageBudget * retainRatio);

  let answer = '';
  for await (const c of adapter.stream({
    provider: 'tabbit', model,
    messages: [{ role: 'user', content: shadowed }, { role: 'user', content: INSTR }],
  })) {
    if (c.type === 'text-delta') answer += c.text;
  }
  const framedAnswer = frameTokens + Math.ceil(answer.length / CHARS_PER_TOKEN);
  const framedShadowed = Math.ceil(shadowed.length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD + ROLE_OVERHEAD;
  return { ctxW, reserved, threshold, retain, framedAnswer, framedShadowed, ok: framedAnswer < framedShadowed, answer };
}

// The reported failure had a 154-token shadowed region.
const shadowed = 'The user asked to fix the plugin. I ran the tests and found three bugs: an auth bug that made every international request fail with 401, a protocol bug in the chat call, and a limits bug where the declared context window was 26 times the real one.';
for (const model of ['默认', 'DeepSeek-V4.1-Flash-1214']) {
  const r = await check(model, shadowed);
  console.log(`${model}:`);
  console.log(`  host threshold=${r.threshold} retain=${r.retain} (ctxW=${r.ctxW}, reserved=${r.reserved})`);
  console.log(`  framed summary=${r.framedAnswer} vs shadowed=${r.framedShadowed} -> ${r.ok ? 'OK: host accepts, the switch succeeds' : 'FAIL: MODEL_SWITCH_COMPACTION_FAILED'}`);
  if (!r.ok) console.log(`  answer(${r.answer.length} chars): ${JSON.stringify(r.answer.slice(0, 160))}`);
}
