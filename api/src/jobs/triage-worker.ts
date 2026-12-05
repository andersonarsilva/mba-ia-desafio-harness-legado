import { env } from '../config/env'
import { classifyTicket } from '../integrations/ai-client'
import { ticketRepository } from '../repositories/ticket-repository'

const BATCH_SIZE = 10

async function runOnce() {
  const tickets = await ticketRepository.listPendingTriage(BATCH_SIZE)

  for (const ticket of tickets) {
    try {
      const result = await classifyTicket(ticket)
      await ticketRepository.update(ticket.id, { category: result.category, priority: result.priority, triageStatus: 'done' })
      console.log(`chamado ${ticket.id} triado: ${result.category}/${result.priority}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.log(`falha na triagem do chamado ${ticket.id}: ${message}`)
      await ticketRepository.update(ticket.id, { triageStatus: 'failed' })
    }
  }
}

async function loop() {
  try {
    await runOnce()
  } catch (err) {
    console.log('erro no worker', err)
  }
  setTimeout(loop, env.TRIAGE_INTERVAL_MS)
}

console.log(`worker de triagem rodando a cada ${env.TRIAGE_INTERVAL_MS}ms`)
loop()
