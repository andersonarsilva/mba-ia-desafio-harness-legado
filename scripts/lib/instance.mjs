import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const API_DIR = path.join(ROOT, 'api')
export const WEB_DIR = path.join(ROOT, 'web')
export const STATE_DIR = path.join(ROOT, '.balcao')
export const LOG_DIR = path.join(STATE_DIR, 'logs')
export const UPLOAD_DIR = path.join(STATE_DIR, 'uploads')
const STATE_FILE = path.join(STATE_DIR, 'state.json')
const COMPOSE_FILE = path.join(ROOT, 'docker-compose.yml')

export const SERVICES = ['api', 'worker', 'web']

export function instanceId() {
  const base =
    path
      .basename(ROOT)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 24)
      .replace(/^-+|-+$/g, '') || 'balcao'
  const hash = createHash('sha1').update(ROOT).digest('hex').slice(0, 6)
  return `${base}-${hash}`
}

export function composeProject(id) {
  return `balcao-${id}`
}

export function databaseName(id) {
  return `balcao_${id.replace(/-/g, '_')}`
}

export function databaseUrl(id, port) {
  return `postgresql://balcao:balcao@localhost:${port}/${databaseName(id)}`
}

export function readState() {
  if (!existsSync(STATE_FILE)) return null
  return JSON.parse(readFileSync(STATE_FILE, 'utf8'))
}

export function writeState(state) {
  mkdirSync(STATE_DIR, { recursive: true })
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`)
}

export function isGroupAlive(pid) {
  if (!pid) return false
  try {
    process.kill(-pid, 0)
    return true
  } catch (err) {
    return err.code === 'EPERM'
  }
}

export async function stopGroup(pid) {
  if (!isGroupAlive(pid)) return false
  process.kill(-pid, 'SIGTERM')
  for (let i = 0; i < 50 && isGroupAlive(pid); i++) await sleep(100)
  if (isGroupAlive(pid)) process.kill(-pid, 'SIGKILL')
  return true
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function canConnect(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host })
    socket.setTimeout(500)
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('timeout', () => {
      socket.destroy()
      resolve(false)
    })
    socket.once('error', () => resolve(false))
  })
}

function canListen(port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen({ port, host: '0.0.0.0', exclusive: true }, () => server.close(() => resolve(true)))
  })
}

// macOS lets a wildcard bind succeed while another process holds 127.0.0.1 or ::1, so a successful
// connect is the only reliable sign that a port is taken on both platforms.
export async function isPortFree(port) {
  if (await canConnect(port, '127.0.0.1')) return false
  if (await canConnect(port, '::1')) return false
  return canListen(port)
}

export function compose(id, dbPort, args, options = {}) {
  return spawnSync('docker', ['compose', '-p', composeProject(id), '-f', COMPOSE_FILE, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: options.stdio ?? 'pipe',
    env: { ...process.env, BALCAO_DB_PORT: String(dbPort), BALCAO_DB_NAME: databaseName(id) },
  })
}

export function isDatabaseRunning(id, dbPort) {
  const result = compose(id, dbPort, ['ps', '--status', 'running', '-q', 'db'])
  return result.status === 0 && result.stdout.trim().length > 0
}
