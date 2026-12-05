import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import {
  API_DIR,
  LOG_DIR,
  ROOT,
  SERVICES,
  UPLOAD_DIR,
  WEB_DIR,
  compose,
  databaseName,
  databaseUrl,
  instanceId,
  isDatabaseRunning,
  isGroupAlive,
  isPortFree,
  readState,
  sleep,
  writeState,
} from './lib/instance.mjs'

const BASE_PORTS = { api: 4000, web: 5173, db: 5432 }
const PORT_STEP = 10
const RESERVED_PORTS = new Set([3000])
const READY_TIMEOUT_MS = 120_000

function step(message) {
  console.log(`• ${message}`)
}

function run(command, args, options) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
    throw new Error(`Falhou: ${command} ${args.join(' ')} (em ${path.relative(ROOT, options.cwd) || '.'})\n${output}`)
  }
  return result
}

function ensureDependencies(dir) {
  const lockFile = path.join(dir, 'package-lock.json')
  if (!existsSync(lockFile)) return
  const lockHash = createHash('sha1').update(readFileSync(lockFile)).digest('hex')
  const stamp = path.join(dir, 'node_modules', '.balcao-lock-hash')
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === lockHash) return
  step(`Instalando dependências em ${path.relative(ROOT, dir) || 'raiz'} (npm ci)...`)
  run('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir })
  mkdirSync(path.dirname(stamp), { recursive: true })
  writeFileSync(stamp, lockHash)
}

async function resolvePorts(id, state) {
  const anyServiceAlive = SERVICES.some((name) => isGroupAlive(state?.pids?.[name]))
  if (state?.ports && anyServiceAlive) return state.ports

  const candidates = state?.ports ? [state.ports] : []
  for (let k = 0; k < 50; k++) {
    candidates.push({ api: BASE_PORTS.api + k * PORT_STEP, web: BASE_PORTS.web + k * PORT_STEP, db: BASE_PORTS.db + k * PORT_STEP })
  }
  for (const ports of candidates) {
    if (Object.values(ports).some((port) => RESERVED_PORTS.has(port))) continue
    const databaseIsOurs = state?.ports?.db === ports.db && isDatabaseRunning(id, ports.db)
    if (!(await isPortFree(ports.api)) || !(await isPortFree(ports.web))) continue
    if (databaseIsOurs || (await isPortFree(ports.db))) return ports
  }
  throw new Error('Nenhum bloco de portas livre (api, web, db) foi encontrado.')
}

function readEnvFile(file) {
  if (!existsSync(file)) return {}
  const entries = readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((match) => [match[1], match[2]])
  return Object.fromEntries(entries)
}

function apiEnvironment(id, ports) {
  const envFile = path.join(API_DIR, '.env')
  const previous = readEnvFile(envFile)
  const env = {
    DATABASE_URL: databaseUrl(id, ports.db),
    DATABASE_URL_TEST: `postgresql://balcao:balcao@localhost:${ports.db}/balcao_test`,
    JWT_SECRET: previous.JWT_SECRET || 'dev-secret',
    AI_MODE: previous.AI_MODE || 'fake',
    OPENAI_API_KEY: previous.OPENAI_API_KEY || '',
    UPLOAD_DIR,
    PORT: String(ports.api),
    CORS_ORIGIN: `http://localhost:${ports.web}`,
    TRIAGE_INTERVAL_MS: previous.TRIAGE_INTERVAL_MS || '2000',
  }
  const content = Object.entries(env)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  writeFileSync(envFile, `# Gerado por npm start para esta cópia. Edições em AI_MODE, OPENAI_API_KEY, JWT_SECRET e TRIAGE_INTERVAL_MS são preservadas.\n${content}\n`)
  return env
}

function launch(name, cwd, args, env) {
  const log = openSync(path.join(LOG_DIR, `${name}.log`), 'w')
  const child = spawn('npm', args, { cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', log, log] })
  child.unref()
  return child.pid
}

async function waitFor(description, check) {
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (await check()) return
    await sleep(500)
  }
  throw new Error(`${description} não ficou pronto em ${READY_TIMEOUT_MS / 1000}s.`)
}

async function respondsOk(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

function logContains(name, text) {
  const file = path.join(LOG_DIR, `${name}.log`)
  return existsSync(file) && readFileSync(file, 'utf8').includes(text)
}

function activateGitHook() {
  if (!existsSync(path.join(ROOT, '.githooks', 'pre-commit'))) return
  spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: ROOT })
}

async function main() {
  const id = instanceId()
  const state = readState() ?? {}
  mkdirSync(LOG_DIR, { recursive: true })
  mkdirSync(UPLOAD_DIR, { recursive: true })

  for (const dir of [ROOT, API_DIR, WEB_DIR]) ensureDependencies(dir)
  step('Gerando o Prisma Client...')
  run(path.join(API_DIR, 'node_modules', '.bin', 'prisma'), ['generate'], { cwd: API_DIR })

  const ports = await resolvePorts(id, state)
  const env = apiEnvironment(id, ports)
  const pids = { ...(state.pids ?? {}) }
  writeState({ id, ports, pids })

  step(`Subindo o Postgres desta cópia (porta ${ports.db})...`)
  const up = compose(id, ports.db, ['up', '-d', '--wait', 'db'])
  if (up.status !== 0) throw new Error(`docker compose falhou:\n${up.stdout}${up.stderr}`)

  step('Aplicando migrations e seed...')
  const dbEnv = { ...process.env, ...env }
  run(path.join(API_DIR, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], { cwd: API_DIR, env: dbEnv })
  run(path.join(API_DIR, 'node_modules', '.bin', 'tsx'), ['prisma/seed.ts'], { cwd: API_DIR, env: dbEnv })

  const launchers = {
    api: () => launch('api', API_DIR, ['run', 'dev'], env),
    worker: () => launch('worker', API_DIR, ['run', 'worker'], env),
    web: () =>
      launch('web', WEB_DIR, ['run', 'dev', '--', '--port', String(ports.web), '--strictPort'], {
        VITE_API_URL: `http://localhost:${ports.api}`,
      }),
  }
  const started = []
  for (const name of SERVICES) {
    if (isGroupAlive(pids[name])) continue
    pids[name] = launchers[name]()
    started.push(name)
    writeState({ id, ports, pids })
  }
  step(started.length ? `Iniciando: ${started.join(', ')}...` : 'API, worker e front já estavam no ar.')

  await waitFor('A API', () => respondsOk(`http://localhost:${ports.api}/api/health`))
  await waitFor('O worker', () => isGroupAlive(pids.worker) && logContains('worker', 'worker de triagem rodando'))
  await waitFor('O front', () => respondsOk(`http://localhost:${ports.web}/`))
  activateGitHook()

  console.log(`
Balcão no ar (cópia ${id})
  API:     http://localhost:${ports.api}
  Front:   http://localhost:${ports.web}
  Banco:   ${databaseName(id)} em localhost:${ports.db} (${databaseUrl(id, ports.db)})
  Anexos:  ${UPLOAD_DIR}
  Logs:    ${LOG_DIR}
Para derrubar esta cópia: npm stop`)
}

main().catch((err) => {
  console.error(`\nErro ao subir o Balcão: ${err.message}`)
  console.error(`Logs em ${LOG_DIR}. Para limpar o que subiu: npm stop`)
  process.exit(1)
})
