// test/_live.mjs — live 联调脚本的公共环境入口。
// 所有本机路径一律从环境变量读取，仓库里不写任何个人电脑路径或用户名。
//
// 需要的环境变量（按脚本使用）：
//   LINGXI_CREDENTIALS_FILE  DSH 凭据文件（.credentials.yaml，含 lingxi-cn / lingxi-global / tabbit 账号）
//   TABBIT_TOKEN_FILE        Tabbit 令牌 JSON（默认 <系统临时目录>/tabbit_tok.json）
//   MUSEAI_TOKEN_FILE        灵犀国际站令牌 JSON（默认 <系统临时目录>/museai_tok.json）
//   LINGXI_PLUGIN_ENTRY      已部署插件的 index.js（默认本仓库 lib/index.js）
//   DSH_COMPACTION_SRC       @deepseek-ai/dsh-compaction-basic/src 目录（仅 final-verify.mjs 需要）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function mustExist(file, envName, what) {
  if (!fs.existsSync(file)) {
    console.error(`[live-test] 找不到${what}: ${file}`);
    console.error(`            请把环境变量 ${envName} 指向正确路径后重试。`);
    process.exit(1);
  }
  return file;
}

/** DSH 凭据文件（.credentials.yaml）。 */
export function credentialsFile() {
  const v = process.env.LINGXI_CREDENTIALS_FILE;
  if (!v) {
    console.error('[live-test] 请先设置环境变量 LINGXI_CREDENTIALS_FILE（指向 DSH 的 .credentials.yaml）。');
    process.exit(1);
  }
  return mustExist(v, 'LINGXI_CREDENTIALS_FILE', ' DSH 凭据文件');
}

/** Tabbit 令牌 JSON，默认放在系统临时目录。 */
export function tabbitTokenFile() {
  const v = process.env.TABBIT_TOKEN_FILE || path.join(os.tmpdir(), 'tabbit_tok.json');
  return mustExist(v, 'TABBIT_TOKEN_FILE', ' Tabbit 令牌 JSON');
}

/** 灵犀国际站令牌 JSON，默认放在系统临时目录。 */
export function museaiTokenFile() {
  const v = process.env.MUSEAI_TOKEN_FILE || path.join(os.tmpdir(), 'museai_tok.json');
  return mustExist(v, 'MUSEAI_TOKEN_FILE', ' 灵犀国际站令牌 JSON');
}

/** 加载插件入口：默认用本仓库编译产物 lib/index.js，也可用 LINGXI_PLUGIN_ENTRY 指向已部署的副本。 */
export async function loadPlugin() {
  const entry = process.env.LINGXI_PLUGIN_ENTRY || path.join(HERE, '..', 'lib', 'index.js');
  mustExist(entry, 'LINGXI_PLUGIN_ENTRY', '插件入口 index.js');
  return import(pathToFileURL(entry).href);
}

/** DSH 宿主里 compaction 模块的源码目录。 */
export function compactionSrcDir() {
  const v = process.env.DSH_COMPACTION_SRC;
  if (!v) {
    console.error('[live-test] 请先设置环境变量 DSH_COMPACTION_SRC（指向 @deepseek-ai/dsh-compaction-basic/src）。');
    process.exit(1);
  }
  return mustExist(v, 'DSH_COMPACTION_SRC', ' compaction 源码目录');
}
