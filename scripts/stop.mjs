import { SERVICES, compose, instanceId, readState, stopGroup, writeState } from './lib/instance.mjs'

async function main() {
  const state = readState()
  if (!state) {
    console.log('Nada para derrubar: esta cópia ainda não foi subida com npm start.')
    return
  }
  const id = state.id ?? instanceId()
  for (const name of [...SERVICES].reverse()) {
    if (await stopGroup(state.pids?.[name])) console.log(`• ${name} encerrado`)
  }
  const result = compose(id, state.ports.db, ['stop', 'db'])
  if (result.status !== 0) throw new Error(`docker compose stop falhou:\n${result.stdout}${result.stderr}`)
  console.log('• Postgres desta cópia parado (os dados continuam no volume)')
  writeState({ ...state, pids: {} })
  console.log(`Cópia ${id} derrubada. As outras cópias não foram afetadas.`)
}

main().catch((err) => {
  console.error(`Erro ao derrubar o Balcão: ${err.message}`)
  process.exit(1)
})
