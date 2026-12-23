import type { CreateOrderInput } from '@/lib/pos/orders'
import type { PosCatalog } from '@/lib/pos/types'

const CATALOG_KEY = 'idera-pos-catalog-snapshot-v1'

/** Keeps the last menu, settings and tables so the till can open without a connection. */
export function saveCatalogSnapshot(catalog: PosCatalog): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CATALOG_KEY, JSON.stringify({ savedAt: new Date().toISOString(), catalog }))
  } catch {
    // Storage can be full or blocked; the live catalog still works.
  }
}

export function loadCatalogSnapshot(): PosCatalog | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(CATALOG_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { catalog?: PosCatalog }
    return parsed?.catalog && typeof parsed.catalog === 'object' ? parsed.catalog : null
  } catch {
    return null
  }
}

/** Drops cached pages and menu data on sign out so the next person on a shared device starts clean. */
export async function clearOfflineShell(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys()
      await Promise.all(
        keys.filter((key) => key.startsWith('idera-pos-')).map((key) => window.caches.delete(key)),
      )
    }
    window.localStorage.removeItem(CATALOG_KEY)
  } catch {
    // Cache storage can be unavailable in private mode; signing out still succeeds.
  }
}

export interface QueuedOrderLine {
  name: string
  quantity: number
  unitPriceNaira: number
}

export interface QueuedOrder {
  input: CreateOrderInput
  orderNumber: string
  label: string
  totalNaira: number
  lines: QueuedOrderLine[]
}

const STORAGE_KEY = 'idera-pos-offline-queue'

export function loadQueue(): QueuedOrder[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as QueuedOrder[]) : []
  } catch {
    return []
  }
}

export function saveQueue(queue: QueuedOrder[]): void {
  if (typeof window === 'undefined') return
  try {
    if (queue.length === 0) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
  } catch {
    // Storage can be full or blocked; the queue still lives in memory for this session.
  }
}

export function makeOfflineOrderNumber(prefix: string): string {
  const now = new Date()
  const stamp = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase()
  return `${prefix}-${stamp}-${suffix}`
}
