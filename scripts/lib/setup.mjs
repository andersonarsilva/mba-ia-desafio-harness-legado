import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { API_DIR, ROOT } from './instance.mjs'

function hashOf(file) {
  return createHash('sha1').update(readFileSync(file)).digest('hex')
}

export function run(command, args, options) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options })
  if (result.status !== 0) {
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
    throw new Error(`Falhou: ${command} ${args.join(' ')} (em ${path.relative(ROOT, options.cwd) || '.'})\n${output}`)
  }
  return result
}

// npm ci (never npm install) so the committed lockfiles are respected as they are.
export function ensureDependencies(dir, { onlyIfMissing = false, log = () => {} } = {}) {
  const lockFile = path.join(dir, 'package-lock.json')
  if (!existsSync(lockFile)) return
  const modules = path.join(dir, 'node_modules')
  const stamp = path.join(modules, '.balcao-lock-hash')
  const lockHash = hashOf(lockFile)
  if (onlyIfMissing && existsSync(modules)) return
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === lockHash) return
  log(`Instalando dependências em ${path.relative(ROOT, dir) || 'raiz'} (npm ci)...`)
  run('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir })
  mkdirSync(modules, { recursive: true })
  writeFileSync(stamp, lockHash)
}

// Recent npm versions skip install scripts unless approved, so @prisma/client's postinstall
// cannot be trusted to generate the client.
export function ensurePrismaClient({ log = () => {} } = {}) {
  const schema = path.join(API_DIR, 'prisma', 'schema.prisma')
  const stamp = path.join(API_DIR, 'node_modules', '.prisma', 'client', '.balcao-schema-hash')
  const schemaHash = hashOf(schema)
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === schemaHash) return
  log('Gerando o Prisma Client...')
  run(path.join(API_DIR, 'node_modules', '.bin', 'prisma'), ['generate'], { cwd: API_DIR })
  writeFileSync(stamp, schemaHash)
}
