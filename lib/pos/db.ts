import { drizzle } from 'drizzle-orm/node-postgres'
import { pool } from '@/lib/db'
import * as posSchema from '@/lib/db/pos-schema'

export const posDb = drizzle(pool, { schema: posSchema })
export { pool as posPool }
export * from '@/lib/db/pos-schema'
