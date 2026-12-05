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
  // `down` without `-v`: the data volume survives, while the network is recreated on the next start,
  // so a subnet that started clashing with a host route (e.g. a VPN) does not stick to this copy.
  const result = compose(id, state.ports.db, ['down'])
  if (result.status !== 0) throw new Error(`docker compose down falhou:\n${result.stdout}${result.stderr}`)
  console.log('• Postgres e rede desta cópia removidos (os dados continuam no volume)')
  writeState({ ...state, pids: {} })
  console.log(`Cópia ${id} derrubada. As outras cópias não foram afetadas.`)
}

main().catch((err) => {
  console.error(`Erro ao derrubar o Balcão: ${err.message}`)
  process.exit(1)
})
