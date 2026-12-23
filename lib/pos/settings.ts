import { cookies } from 'next/headers'\nimport { pool } from '@/lib/db'\nimport { posPool, getPosTenantScope } from '@/lib/pos/db'
import { DEFAULT_POS_SETTINGS, type PosSettings } from '@/lib/pos/types'

type DeepPartial<T> = { [K in keyof T]?: T[K] extends Record<string, unknown> ? DeepPartial<T[K]> : T[K] }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function mergeDeep<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch === undefined ? base : (patch as T))
  const result: Record<string, unknown> = { ...base }
  for (const key of Object.keys(patch)) {
    const baseValue = (base as Record<string, unknown>)[key]
    const patchValue = patch[key]
    result[key] = isPlainObject(baseValue) && isPlainObject(patchValue) ? mergeDeep(baseValue, patchValue) : patchValue
  }
  return result as T
}

async function getActiveBranchId(): Promise<number | null> {
  const result = await posPool.query<{ branch_id: number | null }>(
    `SELECT NULLIF(current_setting('app.branch_id', true), '')::bigint AS branch_id`,
  )
  const id = result.rows[0]?.branch_id
  return id == null ? null : Number(id)
}

export async function getPosSettings(): Promise<PosSettings> {
  try {
    const tenant = await getPosTenantScope()
    if (tenant) {
      const result = await posPool.query<{ data: unknown }>(
        'SELECT data FROM pos_branch_settings WHERE branch_id = NULLIF(current_setting(\'app.branch_id\', true), \'\')::bigint LIMIT 1',
      )
      if (!result.rows[0]) return DEFAULT_POS_SETTINGS
      return mergeDeep(DEFAULT_POS_SETTINGS, result.rows[0].data)
    }

    // Before staff sign-in, a paired terminal's random HttpOnly token is its
    // credential. It may read only the settings for its assigned branch.
    const store = await cookies()
    const token = store.get('pos_device_token')?.value
    if (!token) return DEFAULT_POS_SETTINGS
    const result = await pool.query<{ data: unknown }>(
      `SELECT s.data
         FROM pos_devices d
         JOIN pos_branch_settings s ON s.branch_id=d.branch_id
        WHERE d.token=$1 AND d.status='active'
          AND d.branch_id IS NOT NULL AND d.restaurant_id IS NOT NULL
        LIMIT 1`,
      [token],
    )
    if (!result.rows[0]) return DEFAULT_POS_SETTINGS
    return mergeDeep(DEFAULT_POS_SETTINGS, result.rows[0].data)
  } catch (error) {
    console.error('[pos] Failed to load branch settings:', error)
    return DEFAULT_POS_SETTINGS
  }
}

export async function updatePosSettings(patch: DeepPartial<PosSettings>): Promise<PosSettings> {
  const branchId = await getActiveBranchId()
  if (!branchId) throw new Error('An active restaurant branch is required to update settings.')
  const current = await getPosSettings()
  const next = mergeDeep(current, patch)
  await posPool.query(
    `INSERT INTO pos_branch_settings (branch_id, data, updated_at)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (branch_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [branchId, JSON.stringify(next)],
  )
  return next
}

export type { DeepPartial }

function samePrimitiveKind(base: unknown, candidate: unknown): boolean {
  if (typeof base === 'number') return typeof candidate === 'number' && Number.isFinite(candidate)
  return typeof base === typeof candidate
}

/** Keeps only keys that exist in the current settings and match their type. */
export function sanitizeSettingsPatch(base: unknown, patch: unknown): unknown {
  if (isPlainObject(base) && isPlainObject(patch)) {
    const result: Record<string, unknown> = {}
    for (const key of Object.keys(patch)) {
      if (!(key in base)) continue
      const baseValue = base[key]
      const patchValue = patch[key]
      if (isPlainObject(baseValue) && isPlainObject(patchValue)) {
        result[key] = sanitizeSettingsPatch(baseValue, patchValue)
      } else if (Array.isArray(baseValue) && Array.isArray(patchValue)) {
        const sample = baseValue[0]
        if (sample === undefined || patchValue.every((entry) => samePrimitiveKind(sample, entry))) {
          result[key] = patchValue
        }
      } else if (!isPlainObject(baseValue) && !Array.isArray(baseValue) && samePrimitiveKind(baseValue, patchValue)) {
        result[key] = patchValue
      }
    }
    return result
  }
  return undefined
}
