import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const readIfExists = (file) => existsSync(resolve(root, file))
  ? readFileSync(resolve(root, file), 'utf8')
  : null

let pkg
try {
  pkg = JSON.parse(readIfExists('package.json'))
} catch (error) {
  console.error('[gates] invalid package.json:', error.message)
  process.exit(1)
}

const errors = []
  if (pkg.name !== "dsh-lingxi-tabbit-models") errors.push('package.json name does not match scaffold name')
  if (!existsSync(resolve(root, "lib/index.js"))) errors.push('missing required file: lib/index.js')
  if (!existsSync(resolve(root, "README.md"))) errors.push('missing required file: README.md')
  if (!existsSync(resolve(root, "cordis.patch.yml"))) errors.push('missing required file: cordis.patch.yml')
  if (!existsSync(resolve(root, "lib/client.js"))) errors.push('missing required file: lib/client.js')
  const patch = readIfExists('cordis.patch.yml')
  if (!patch || !patch.includes('- insert:') || !patch.includes(pkg.name)) errors.push('cordis.patch.yml must insert the package name')
  const client = readIfExists('lib/client.js')
  if (!client || !client.includes(`window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}`)) errors.push('lib/client.js does not register the expected client id')

// one-click login: the three login modules must exist and be bundled
  for (const file of ['src/login/browser.ts', 'src/login/tabbit.ts', 'src/login/session.ts']) {
    if (!existsSync(resolve(root, file))) errors.push(`missing login module: ${file}`)
  }
  const host = readIfExists('lib/index.js') ?? ''
  if (!host.includes('/login-info')) errors.push('lib/index.js does not expose the login-info endpoint')
  if (!host.includes('Network.getAllCookies')) errors.push('lib/index.js does not read browser cookies')
  if (!host.includes('nodejs')) errors.push('lib/index.js does not drive the Tabbit client')
  if (!client.includes('一键登录')) errors.push('lib/client.js does not offer the one-click login button')
  if (!client.includes('独立窗口登录')) errors.push('lib/client.js does not offer the standalone browser login')

// no hard coded session material
  for (const file of ['src/login/browser.ts', 'src/login/tabbit.ts', 'src/login/session.ts', 'src/routes.ts', 'src/client/Dashboard.tsx']) {
    const text = readIfExists(file) ?? ''
    if (/wps_sid=[A-Za-z0-9_-]{12,}/.test(text)) errors.push(`${file} seems to contain a hard coded session id`)
    if (/eyJ[A-Za-z0-9_-]{20,}/.test(text)) errors.push(`${file} seems to contain a hard coded JWT`)
  }

// the login flow must never ask for a password
  for (const file of ['src/login/browser.ts', 'src/login/tabbit.ts', 'src/login/session.ts']) {
    const text = readIfExists(file) ?? ''
    if (/type=["']password["']|prompt\(|askPassword|passwd/i.test(text)) errors.push(`${file} must not handle passwords`)
  }

if (errors.length > 0) {
  console.error('[gates] failed')
  for (const error of errors) console.error('  -', error)
  process.exit(1)
}

console.log('[gates] ok')
