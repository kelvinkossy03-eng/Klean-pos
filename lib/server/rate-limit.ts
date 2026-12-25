import { createHash } from 'node:crypto'
import { pool } from '@/lib/db'

/**
 * Shared, atomic fixed-window rate limiting. PostgreSQL serializes concurrent
 * upserts on key_hash, so requests on different Vercel instances share one limit.
 * Fail closed when the limiter database is unavailable.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean }> {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) {
    return { allowed: false }
  }

  const keyHash = createHash('sha256').update(key).digest('hex')
  try {
    const result = await pool.query<{ allowed: boolean }>(
      `INSERT INTO pos_auth_rate_limits (key_hash, attempts, window_started_at, blocked_until, updated_at)
       VALUES ($1, 1, now(), NULL, now())
       ON CONFLICT (key_hash) DO UPDATE SET
         attempts = CASE
           WHEN pos_auth_rate_limits.window_started_at <= now() - ($2::double precision * interval '1 millisecond') THEN 1
           ELSE pos_auth_rate_limits.attempts + 1
         END,
         window_started_at = CASE
           WHEN pos_auth_rate_limits.window_started_at <= now() - ($2::double precision * interval '1 millisecond') THEN now()
           ELSE pos_auth_rate_limits.window_started_at
         END,
         blocked_until = CASE
           WHEN pos_auth_rate_limits.window_started_at <= now() - ($2::double precision * interval '1 millisecond') THEN NULL
           WHEN pos_auth_rate_limits.blocked_until > now() THEN pos_auth_rate_limits.blocked_until
           WHEN pos_auth_rate_limits.attempts >= $3 THEN pos_auth_rate_limits.window_started_at + ($2::double precision * interval '1 millisecond')
           ELSE NULL
         END,
         updated_at = now()
       RETURNING (blocked_until IS NULL OR blocked_until <= now()) AS allowed`,
      [keyHash, windowMs, limit],
    )
    return { allowed: result.rows[0]?.allowed === true }
  } catch (error) {
    console.error('[security] Shared rate limiter unavailable; rejecting authentication attempt.', error)
    return { allowed: false }
  }
}

export function clientKey(request: Request) {
  // Vercel supplies x-real-ip at the edge. If unavailable, use the last proxy
  // address rather than the first caller-supplied x-forwarded-for value.
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp && realIp.length <= 64) return realIp
  const forwarded = request.headers.get('x-forwarded-for')
  const ip = forwarded?.split(',').map((part) => part.trim()).filter(Boolean).at(-1)
  return ip && ip.length <= 64 ? ip : 'unknown'
}


/** Read the current failure window without consuming an attempt. */
export async function isRateLimited(key: string, limit: number, windowMs: number): Promise<boolean> {
  const keyHash = createHash('sha256').update(key).digest('hex')
  try {
    const result = await pool.query<{ attempts: number; window_started_at: Date; blocked_until: Date | null }>(
      'SELECT attempts, window_started_at, blocked_until FROM pos_auth_rate_limits WHERE key_hash = $1 LIMIT 1',
      [keyHash],
    )
    const row = result.rows[0]
    if (!row) return false
    if (row.blocked_until && row.blocked_until.getTime() > Date.now()) return true
    return row.window_started_at.getTime() > Date.now() - windowMs && row.attempts >= limit
  } catch (error) {
    console.error('[security] Could not inspect authentication rate limit; rejecting authentication attempt.', error)
    return true
  }
}

/** Consume one failed-authentication attempt. Successful logins must not be counted. */
export async function recordRateLimitFailure(key: string, limit: number, windowMs: number): Promise<void> {
  await checkRateLimit(key, limit, windowMs)
}

/** Clear a failure window after a successful authentication. */
export async function clearRateLimit(key: string): Promise<void> {
  const keyHash = createHash('sha256').update(key).digest('hex')
  try {
    await pool.query('DELETE FROM pos_auth_rate_limits WHERE key_hash = $1', [keyHash])
  } catch (error) {
    console.error('[security] Could not clear authentication failure counter.', error)
  }
}
