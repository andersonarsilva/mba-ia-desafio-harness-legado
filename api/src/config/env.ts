import { z } from 'zod'

const emptyAsUnset = (value: unknown) => (value === '' ? undefined : value)

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.preprocess(emptyAsUnset, z.coerce.number().int().positive().default(4000)),
  CORS_ORIGIN: z.preprocess(emptyAsUnset, z.string().default('http://localhost:5173')),
  JWT_SECRET: z.preprocess(emptyAsUnset, z.string().default('dev-secret')),
  UPLOAD_DIR: z.preprocess(emptyAsUnset, z.string().default('/tmp/balcao/uploads')),
  TRIAGE_INTERVAL_MS: z.preprocess(emptyAsUnset, z.coerce.number().int().nonnegative().default(2000)),
})

export const env = schema.parse(process.env)
