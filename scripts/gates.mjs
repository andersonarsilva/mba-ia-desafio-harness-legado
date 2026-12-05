import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { API_DIR, ROOT, WEB_DIR } from './lib/instance.mjs'
import { ensureDependencies, ensurePrismaClient } from './lib/setup.mjs'

const bin = (dir, name) => path.join(dir, 'node_modules', '.bin', name)
const relative = (file) => path.relative(ROOT, path.resolve(ROOT, file)).split(path.sep).join('/')

function exec(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (err) => resolve({ code: 1, stdout, stderr: `${stderr}${err.message}` }))
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }))
  })
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function typecheck(pkg) {
  const dir = path.join(ROOT, pkg)
  const { code, stdout, stderr } = await exec(bin(dir, 'tsc'), ['-p', pkg, '--noEmit', '--pretty', 'false'], ROOT)
  const violations = []
  for (const line of `${stdout}\n${stderr}`.split('\n')) {
    const located = line.match(/^(.+?)\(\d+,\d+\): error (TS\d+)/)
    const global = line.match(/^error (TS\d+)/)
    if (located) violations.push({ rule: 'G1', file: relative(located[1]), detail: located[2] })
    else if (global) violations.push({ rule: 'G1', file: `${pkg}/tsconfig.json`, detail: global[1] })
  }
  return { code, violations, output: `${stdout}${stderr}` }
}

async function lint() {
  const { code, stdout, stderr } = await exec(bin(ROOT, 'eslint'), ['api', 'web', '--format', 'json', '--max-warnings', '0'], ROOT)
  const results = parseJson(stdout)
  if (!Array.isArray(results)) return { code, violations: [], output: `${stdout}${stderr}` }
  const violations = results.flatMap((result) =>
    result.messages.map((message) => ({
      rule: message.message.match(/^\[(G5|R1)\]/)?.[1] ?? 'G2',
      file: relative(result.filePath),
      detail: `${message.ruleId ?? 'parse'}:${message.line}`,
    })),
  )
  return { code, violations, output: stderr }
}

async function unitTests() {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'balcao-gates-'))
  const report = path.join(tmp, 'vitest.json')
  try {
    const { code, stdout, stderr } = await exec(bin(API_DIR, 'vitest'), ['run', '--reporter=json', `--outputFile=${report}`], API_DIR)
    let data = null
    try {
      data = parseJson(readFileSync(report, 'utf8'))
    } catch {
      data = null
    }
    const violations = (data?.testResults ?? [])
      .filter((suite) => suite.status !== 'passed')
      .map((suite) => ({ rule: 'G3', file: relative(suite.name), detail: 'teste falhando' }))
    return { code, violations, output: `${stdout}${stderr}` }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

async function dependencies() {
  const targets = ['api/src', 'api/prisma', 'api/test', 'web/src', 'web/vite.config.ts']
  const { code, stdout, stderr } = await exec(
    bin(ROOT, 'depcruise'),
    [...targets, '--config', '.dependency-cruiser.cjs', '--output-type', 'json'],
    ROOT,
  )
  const data = parseJson(stdout)
  if (!data?.summary) return { code, violations: [], output: `${stdout}${stderr}` }
  const violations = data.summary.violations.map((violation) => ({
    rule: violation.rule.name,
    file: relative(violation.from),
    detail: violation.cycle ? `ciclo: ${violation.cycle.map((step) => step.name ?? step).join(' → ')}` : `→ ${violation.to}`,
  }))
  return { code, violations, output: stderr }
}

async function deadCode() {
  const { code, stdout, stderr } = await exec(bin(ROOT, 'knip'), ['--reporter', 'json', '--no-progress', '--no-config-hints'], ROOT)
  const data = parseJson(stdout)
  if (!data?.issues) return { code, violations: [], output: `${stdout}${stderr}` }
  const violations = []
  for (const issue of data.issues) {
    for (const [kind, items] of Object.entries(issue)) {
      if (!Array.isArray(items)) continue
      for (const item of items) {
        const name = item.name ?? ''
        const file = relative(issue.file)
        violations.push(
          kind === 'files' ? { rule: 'G10', file, detail: 'arquivo sem uso' } : { rule: 'G10', file, name, detail: kind },
        )
      }
    }
  }
  return { code, violations, output: stderr }
}

const CHECKS = [
  { name: 'tipos (api)', tool: 'tsc', rules: ['G1'], run: () => typecheck('api') },
  { name: 'tipos (web)', tool: 'tsc', rules: ['G1'], run: () => typecheck('web') },
  { name: 'lint e config', tool: 'eslint', rules: ['G2', 'G5', 'R1'], run: lint },
  { name: 'testes unitários', tool: 'vitest', rules: ['G3'], run: unitTests },
  { name: 'camadas e ciclos', tool: 'dependency-cruiser', rules: ['G4', 'G6', 'G7', 'G8', 'G9', 'R2'], run: dependencies },
  { name: 'código morto', tool: 'knip', rules: ['G10'], run: deadCode },
]

function selectedChecks(argv) {
  const only = argv.find((arg) => arg.startsWith('--only='))
  if (!only) return CHECKS
  const wanted = only.slice('--only='.length).split(',')
  return CHECKS.filter((check) => check.rules.some((rule) => wanted.includes(rule)))
}

function formatLine(violation) {
  return [violation.rule, violation.file, violation.name, `(${violation.detail})`].filter(Boolean).join(' ')
}

async function main() {
  ensureDependencies(ROOT, { log: (message) => console.log(`• ${message}`) })
  ensureDependencies(API_DIR, { onlyIfMissing: true, log: (message) => console.log(`• ${message}`) })
  ensureDependencies(WEB_DIR, { onlyIfMissing: true, log: (message) => console.log(`• ${message}`) })
  ensurePrismaClient({ log: (message) => console.log(`• ${message}`) })

  const checks = selectedChecks(process.argv.slice(2))
  const results = await Promise.all(checks.map(async (check) => ({ check, result: await check.run() })))

  const all = []
  for (const { check, result } of results) {
    let violations = result.violations
    // A tool that fails without reporting anything it recognises must never look like a pass.
    if (result.code !== 0 && violations.length === 0) {
      violations = check.rules.slice(0, 1).map((rule) => ({
        rule,
        file: `(${check.tool})`,
        detail: `falhou ao executar: ${result.output.trim().split('\n').slice(-3).join(' | ')}`,
      }))
    }
    const mark = violations.length ? '✖' : '✔'
    console.log(`${mark} ${check.name} [${check.rules.join(', ')}] via ${check.tool}${violations.length ? `: ${violations.length}` : ''}`)
    all.push(...violations)
  }

  const lines = [...new Set(all.map(formatLine))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  if (lines.length === 0) {
    console.log('\nGates OK: nenhuma violação.')
    return
  }
  console.log(`\nViolações (${lines.length}):`)
  for (const line of lines) console.log(line)
  process.exitCode = 1
}

main().catch((err) => {
  console.error(`Erro ao rodar os gates: ${err.message}`)
  process.exitCode = 2
})
