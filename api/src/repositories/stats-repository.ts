import { prisma } from './prisma'

export type GroupCount = { key: string | null; count: number }

type TicketCounts = {
  byStatus: GroupCount[]
  byCategory: GroupCount[]
  byPriority: GroupCount[]
}

export interface StatsRepository {
  ticketCounts(): Promise<TicketCounts>
}

class PrismaStatsRepository implements StatsRepository {
  async ticketCounts() {
    const [statusRows, categoryRows, priorityRows] = await Promise.all([
      prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.ticket.groupBy({ by: ['category'], _count: { _all: true } }),
      prisma.ticket.groupBy({ by: ['priority'], _count: { _all: true } }),
    ])
    return {
      byStatus: statusRows.map((row) => ({ key: row.status, count: row._count._all })),
      byCategory: categoryRows.map((row) => ({ key: row.category, count: row._count._all })),
      byPriority: priorityRows.map((row) => ({ key: row.priority, count: row._count._all })),
    }
  }
}

export const statsRepository = new PrismaStatsRepository()
