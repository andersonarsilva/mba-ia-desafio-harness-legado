import { describe, expect, it } from 'vitest'
import { HealthService } from './health-service'

describe('HealthService', () => {
  it('propaga a falha do banco', async () => {
    const service = new HealthService({ pingDatabase: async () => Promise.reject(new Error('fora')) })
    await expect(service.checkDatabase()).rejects.toThrow('fora')
  })
})
