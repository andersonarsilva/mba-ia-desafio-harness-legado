import { describe, expect, it } from 'vitest'
import { SuggestionService } from './suggestion-service'
import { AppError } from './errors'
import { TicketService } from './ticket-service'
import { CurrentUser, Ticket, User } from '../domain/ticket'
import { UserRepository } from '../repositories/user-repository'

const ticket = { id: 't1', customerId: 'c1', title: 'Erro no login', description: 'Não consigo entrar' } as Ticket
const tickets = { getById: async () => ticket } as unknown as TicketService
const agent: CurrentUser = { id: 'a1', role: 'agent' }

function usersWith(user: Partial<User> | null): UserRepository {
  return {
    findById: async () => user as User | null,
    findByEmail: async () => null,
    create: async () => user as User,
  }
}

describe('SuggestionService', () => {
  const echo = async (input: { customerName: string; title: string }) => `${input.customerName}:${input.title}`

  it('recusa cliente', async () => {
    const service = new SuggestionService(tickets, usersWith(null), echo)
    await expect(service.suggest({ id: 'c1', role: 'customer' }, 't1')).rejects.toBeInstanceOf(AppError)
  })

  it('usa o nome do cliente do chamado', async () => {
    const service = new SuggestionService(tickets, usersWith({ name: 'Maria' }), echo)
    expect(await service.suggest(agent, 't1')).toBe('Maria:Erro no login')
  })

  it('usa "cliente" quando o cliente não existe mais', async () => {
    const service = new SuggestionService(tickets, usersWith(null), echo)
    expect(await service.suggest(agent, 't1')).toBe('cliente:Erro no login')
  })
})
