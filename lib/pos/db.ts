import { cookies, headers } from 'next/headers'
import { drizzle } from 'drizzle-orm/node-postgres'
import type { PoolClient, QueryResult, QueryResultRow } from 'pg'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import * as posSchema from '@/lib/db/pos-schema'

export interface PosTenantScope {
  userId: string
  restaurantId: number
  branchId: number
}

/**
 * Resolve the active restaurant branch from the authenticated account.
 * The branch cookie is only a preference: membership is always checked against
 * the database before it is allowed to scope a POS query.
 */
export async function getPosTenantScope(): Promise<PosTenantScope | null> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return null

    const profile = await pool.query<{ restaurant_id: number | null; branch_id: number | null; status: string }>(
      'SELECT restaurant_id, branch_id, status FROM staff_profiles WHERE user_id = $1 LIMIT 1',
      [userId],
    )
    const staff = profile.rows[0]
    if (!staff || staff.status !== 'active' || !staff.restaurant_id) return null

    const store = await cookies()
    const requested = Number(store.get('pos_branch_id')?.value)
    const deviceToken = store.get('pos_device_token')?.value
    let pairedBranchId: number | null = null
    if (deviceToken) {
      const paired = await pool.query<{ branch_id: number }>(
        `SELECT branch_id FROM pos_devices
          WHERE token=$1 AND status='active' AND restaurant_id=$2
          LIMIT 1`,
        [deviceToken, staff.restaurant_id],
      )
      pairedBranchId = paired.rows[0]?.branch_id ?? null
    }
    const candidateIds = [
      Number.isSafeInteger(requested) && requested > 0 ? requested : null,
      pairedBranchId,
      staff.branch_id,
    ].filter((value, index, values): value is number => value != null && values.indexOf(value) === index)

    for (const branchId of candidateIds) {
      const access = await pool.query<{ id: number; restaurant_id: number }>(
        `SELECT b.id, b.restaurant_id
           FROM pos_branches b
           JOIN pos_restaurant_memberships rm ON rm.restaurant_id = b.restaurant_id
          WHERE b.id = $1 AND b.restaurant_id = $2
            AND b.status = 'active' AND rm.user_id = $3 AND rm.status = 'active'
            AND (
              rm.role IN ('admin','director')
              OR EXISTS (
                SELECT 1 FROM pos_branch_memberships bm
                 WHERE bm.branch_id = b.id AND bm.user_id = rm.user_id
              )
            )
          LIMIT 1`,
        [branchId, staff.restaurant_id, userId],
      )
      if (access.rows[0]) {
        return { userId, restaurantId: Number(access.rows[0].restaurant_id), branchId: Number(access.rows[0].id) }
      }
    }
    return null
  } catch (error) {
    // Server components may evaluate outside a request during build tooling.
    if (process.env.NODE_ENV !== 'production') console.error('[pos] Could not resolve tenant scope:', error)
    return null
  }
}

async function applyScope(client: PoolClient, scope: PosTenantScope | null) {
  await client.query('RESET ROLE')
  await client.query(
    `SELECT set_config('app.user_id', $1, false),
            set_config('app.branch_id', $2, false)`,
    [scope?.userId ?? '', scope?.branchId ? String(scope.branchId) : ''],
  )
  // The runtime role is not a table owner and has NOBYPASSRLS. All POS
  // reads and writes therefore pass through the tenant policies in Postgres.
  await client.query('SET ROLE pos_runtime')
}

async function clearScope(client: PoolClient) {
  await client.query('RESET ROLE')
  await client.query(
    `SELECT set_config('app.user_id', '', false),
            set_config('app.branch_id', '', false)`,
  )
}

async function scopedConnect(): Promise<PoolClient> {
  // Resolve membership before reserving a pooled connection. Resolving the
  // tenant scope performs its own queries through the same pool; doing this
  // after pool.connect() can deadlock when concurrent POS requests occupy
  // every available connection and then wait for another one.
  const scope = await getPosTenantScope()
  const client = await pool.connect()
  try {
    await applyScope(client, scope)
  } catch (error) {
    try {
      await clearScope(client)
      client.release()
    } catch (resetError) {
      // A connection with uncertain tenant/session state must never return to
      // the pool. Passing an Error to pg releases and destroys that connection.
      client.release(resetError instanceof Error ? resetError : new Error('Failed to reset tenant scope after setup error.'))
    }
    throw error
  }

  const originalRelease = client.release.bind(client)
  let released = false
  Object.defineProperty(client, 'release', {
    configurable: true,
    value: (error?: Error | boolean) => {
      if (released) return
      released = true
      void clearScope(client)
        .then(() => originalRelease(error))
        .catch((resetError) => {
          console.error('[pos] Could not clear pooled tenant scope; discarding connection:', resetError)
          originalRelease(resetError instanceof Error ? resetError : new Error('Failed to reset pooled tenant scope.'))
        })
    },
  })
  return client
}

async function scopedQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: unknown[],
): Promise<QueryResult<T>> {
  // Do not hold a pool slot while tenant resolution performs its own
  // authentication and membership queries against this same pool.
  const scope = await getPosTenantScope()
  const client = await pool.connect()
  try {
    await applyScope(client, scope)
    return await client.query<T>(text, values as never[])
  } finally {
    try {
      await clearScope(client)
      client.release()
    } catch (resetError) {
      // Never return a connection with uncertain tenant state to the pool.
      console.error('[pos] Could not clear query tenant scope; discarding connection:', resetError)
      client.release(resetError instanceof Error ? resetError : new Error('Failed to reset query tenant scope.'))
    }
  }
}

export const posPool = {
  query: scopedQuery,
  connect: scopedConnect,
} as const

// Drizzle is retained for schema tooling. Request-time POS data access should
// use posPool so PostgreSQL tenant isolation is consistently applied.
export const posDb = drizzle(pool, { schema: posSchema })
export * from '@/lib/db/pos-schema'
