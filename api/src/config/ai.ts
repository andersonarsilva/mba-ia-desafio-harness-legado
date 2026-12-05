import { z } from 'zod'

// Kept apart from env.ts so the AI client (and its unit tests) load without DATABASE_URL.
const schema = z.object({
  AI_MODE: z.string().default('fake'),
  OPENAI_API_KEY: z.string().optional(),
})

export const aiConfig = schema.parse(process.env)
