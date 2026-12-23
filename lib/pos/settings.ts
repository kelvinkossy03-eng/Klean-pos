import { eq } from 'drizzle-orm'
import { posDb, posSettings } from '@/lib/pos/db'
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

export async function getPosSettings(): Promise<PosSettings> {
  try {
    const [row] = await posDb.select().from(posSettings).where(eq(posSettings.id, 1)).limit(1)
    if (!row) return DEFAULT_POS_SETTINGS
    return mergeDeep(DEFAULT_POS_SETTINGS, row.data)
  } catch (error) {
    console.error('[pos] Failed to load settings:', error)
    return DEFAULT_POS_SETTINGS
  }
}

export async function updatePosSettings(patch: DeepPartial<PosSettings>): Promise<PosSettings> {
  const current = await getPosSettings()
  const next = mergeDeep(current, patch)
  await posDb
    .insert(posSettings)
    .values({ id: 1, data: next, updatedAt: new Date() })
    .onConflictDoUpdate({ target: posSettings.id, set: { data: next, updatedAt: new Date() } })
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
