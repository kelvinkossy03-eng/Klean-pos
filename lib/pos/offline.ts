import type { CreateOrderInput } from '@/lib/pos/orders'
import type { PosCatalog } from '@/lib/pos/types'

const CATALOG_KEY = 'idera-pos-catalog-snapshot-v1'
const STORAGE_KEY = 'idera-pos-offline-queue'

function branchStorageKey(base: string, branchId?: number): string {
  return branchId ? `${base}:branch:${branchId}` : base
}

function migrateLegacyBranchValue(base: string, scoped: string, branchId?: number): void {
  if (branchId !== 1 || typeof window === 'undefined') return
  if (window.localStorage.getItem(scoped) !== null) return
  const legacy = window.localStorage.getItem(base)
  if (legacy !== null) {
    window.localStorage.setItem(scoped, legacy)
    window.localStorage.removeItem(base)
  }
}

/** Keeps the last menu, settings and tables so the till can open without a connection. */
export function saveCatalogSnapshot(catalog: PosCatalog, branchId?: number): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(branchStorageKey(CATALOG_KEY, branchId), JSON.stringify({ savedAt: new Date().toISOString(), catalog }))
  } catch {
    // Storage can be full or blocked; the live catalog still works.
  }
}

export function loadCatalogSnapshot(branchId?: number): PosCatalog | null {
  if (typeof window === 'undefined') return null
  try {
    const scopedKey = branchStorageKey(CATALOG_KEY, branchId)
    migrateLegacyBranchValue(CATALOG_KEY, scopedKey, branchId)
    const raw = window.localStorage.getItem(scopedKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { catalog?: PosCatalog }
    return parsed?.catalog && typeof parsed.catalog === 'object' ? parsed.catalog : null
  } catch {
    return null
  }
}

/** Clears cached application/catalog data without ever deleting unsynchronized orders. */
export async function clearOfflineShell(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys()
      await Promise.all(
        keys
          .filter((key) => key.startsWith('idera-pos-') || key.startsWith('klean-pos-'))
          .map((key) => window.caches.delete(key)),
      )
    }
    // Offline orders are durable business records. Keep STORAGE_KEY entries across
    // sign-out and auto-lock; remove them only after server acknowledgement.
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(CATALOG_KEY)) window.localStorage.removeItem(key)
    }
  } catch {
    // Cache storage can be unavailable in private mode; pending orders remain untouched.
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
  /** Prevent a different staff login on a shared device from syncing this order as its creator. */
  createdByUserId?: string
}

export function loadQueue(branchId?: number): QueuedOrder[] {
  if (typeof window === 'undefined') return []
  try {
    const scopedKey = branchStorageKey(STORAGE_KEY, branchId)
    migrateLegacyBranchValue(STORAGE_KEY, scopedKey, branchId)
    const raw = window.localStorage.getItem(scopedKey)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as QueuedOrder[]) : []
  } catch {
    return []
  }
}

export function saveQueue(queue: QueuedOrder[], branchId?: number): boolean {
  if (typeof window === 'undefined') return false
  try {
    const scopedKey = branchStorageKey(STORAGE_KEY, branchId)
    if (queue.length === 0) window.localStorage.removeItem(scopedKey)
    else window.localStorage.setItem(scopedKey, JSON.stringify(queue))
    return true
  } catch {
    // Do not report an offline order as safely queued when durable local storage failed.
    return false
  }
}

export function makeOfflineOrderNumber(prefix: string): string {
  const now = new Date()
  const stamp = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase()
  return `${prefix}-${stamp}-${suffix}`
}
