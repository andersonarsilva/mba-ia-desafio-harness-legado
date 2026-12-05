import { GroupCount, StatsRepository } from '../repositories/stats-repository'

function tally(rows: GroupCount[], initial: Record<string, number>, keyOf: (row: GroupCount) => string) {
  const counts = { ...initial }
  rows.forEach((row) => {
    counts[keyOf(row)] = row.count
  })
  return counts
}

const untriagedWhenNull = (row: GroupCount) => row.key || 'untriaged'

export class StatsService {
  constructor(private stats: StatsRepository) {}

  async ticketStats() {
    const counts = await this.stats.ticketCounts()
    return {
      byStatus: tally(counts.byStatus, { open: 0, in_progress: 0, resolved: 0 }, (row) => String(row.key)),
      byCategory: tally(counts.byCategory, { billing: 0, technical: 0, account: 0, other: 0, untriaged: 0 }, untriagedWhenNull),
      byPriority: tally(counts.byPriority, { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 }, untriagedWhenNull),
    }
  }
}
