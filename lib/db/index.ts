import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

function normalizedDatabaseUrl(value: string | undefined): string | undefined {
  if (!value) return value
  try {
    const url = new URL(value)
    const mode = url.searchParams.get('sslmode')?.toLowerCase()
    // pg-connection-string currently treats these as verify-full aliases,
    // but its next major release will follow libpq semantics. Make today's
    // certificate-and-hostname verification explicit to preserve that security.
    if (mode === 'prefer' || mode === 'require' || mode === 'verify-ca') {
      url.searchParams.set('sslmode', 'verify-full')
    }
    return url.toString()
  } catch {
    // Preserve non-URL connection strings and let pg report malformed values.
    return value
  }
}

const globalForDb = globalThis as unknown as { hearthPool?: Pool }

export const pool =
  globalForDb.hearthPool ??
  new Pool({
    connectionString: normalizedDatabaseUrl(process.env.DATABASE_URL),
    max: 5,
  })

if (process.env.NODE_ENV !== 'production') {
  globalForDb.hearthPool = pool
}

export const db = drizzle(pool, { schema })
