'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import useSWR from 'swr'
import {
  BookOpen,
  Building2,
  ChartColumn,
  Ellipsis,
  Flame,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  MonitorSmartphone,
  MonitorPlay,
  Package,
  Plus,
  Settings2,
  Users,
  UtensilsCrossed,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { SignOutButton } from '@/components/auth/sign-out-button'
import { PosAppContext, postJson, type OrderDraft, type PosAppValue, type StaffVerificationInput, type SubmitOrderResult, type ViewId } from '@/components/pos/app-context'
import { PrintSheet } from '@/components/pos/print-sheet'
import { AppInstallPrompt } from '@/components/pos/app-install-prompt'
import { Button, Field, Modal, TextInput } from '@/components/pos/ui'
import { DevicesView } from '@/components/pos/views/devices-view'
import { FloorView } from '@/components/pos/views/floor-view'
import { MenuView } from '@/components/pos/views/menu-view'
import { InventoryView } from '@/components/pos/views/inventory-view'
import { OrdersView } from '@/components/pos/views/orders-view'
import { OverviewView } from '@/components/pos/views/overview-view'
import { ReportsView } from '@/components/pos/views/reports-view'
import { SettingsView } from '@/components/pos/views/settings-view'
import { StaffView } from '@/components/pos/views/staff-view'
import { StationView } from '@/components/pos/views/station-view'
import { TerminalView } from '@/components/pos/views/terminal-view'
import {
  loadCatalogSnapshot,
  loadQueue,
  makeOfflineOrderNumber,
  saveCatalogSnapshot,
  saveQueue,
  type QueuedOrder,
} from '@/lib/pos/offline'
import {
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  ROLE_SHORT_LABELS,
  type PosCatalog,
  type PosOrder,
  type PrintPayload,
  type StaffRole,
  type StaffSessionContext,
  type Station,
} from '@/lib/pos/types'
import { cn } from '@/lib/utils'

const MANAGEMENT: StaffRole[] = ['admin', 'director', 'manager']

const NAV_META: Record<ViewId, { label: string; icon: typeof Flame }> = {
  overview: { label: 'Overview', icon: LayoutDashboard },
  terminal: { label: 'Take order', icon: UtensilsCrossed },
  'sales-display': { label: 'Sales Display', icon: MonitorPlay },
  floor: { label: 'Floor', icon: LayoutGrid },
  orders: { label: 'Orders', icon: ListOrdered },
  station: { label: 'Pass', icon: Flame },
  menu: { label: 'Menu', icon: BookOpen },
  inventory: { label: 'Inventory', icon: Package },
  staff: { label: 'Staff', icon: Users },
  reports: { label: 'Reports', icon: ChartColumn },
  devices: { label: 'Devices', icon: MonitorSmartphone },
  settings: { label: 'Settings', icon: Settings2 },
}

const ROLE_NAV: Record<StaffRole, ViewId[]> = {
  admin: ['overview', 'sales-display', 'terminal', 'floor', 'orders', 'station', 'menu', 'inventory', 'staff', 'reports', 'devices', 'settings'],
  director: ['overview', 'sales-display', 'terminal', 'floor', 'orders', 'station', 'menu', 'inventory', 'staff', 'reports', 'devices', 'settings'],
  manager: ['overview', 'sales-display', 'terminal', 'floor', 'orders', 'station', 'menu', 'inventory', 'staff', 'reports', 'devices', 'settings'],
  waiter: ['sales-display', 'terminal', 'floor', 'orders'],
  cashier: ['sales-display', 'orders', 'terminal'],
  kitchen: ['station'],
  bar: ['station'],
}

function defaultView(role: StaffRole): ViewId {
  if (MANAGEMENT.includes(role)) return 'overview'
  if (role === 'kitchen' || role === 'bar') return 'station'
  if (role === 'cashier') return 'orders'
  return 'terminal'
}

async function catalogFetcher(url: string): Promise<{ catalog: PosCatalog }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { catalog?: PosCatalog; error?: string }
  if (!response.ok || !data.catalog) throw new Error(data.error ?? 'Could not load the menu.')
  return { catalog: data.catalog }
}

interface Toast {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
}

export function DashboardShell({ session }: { session: StaffSessionContext }) {
  const [role, setRole] = useState<StaffRole>(session.effectiveRole)
  const [station, setStationState] = useState<Station>(session.effectiveRole === 'bar' ? 'bar' : 'kitchen')
  const [view, setView] = useState<ViewId>(() => {
    if (typeof window !== 'undefined') {
      const requestedView = new URLSearchParams(window.location.search).get('view') as ViewId | null
      if (requestedView && ROLE_NAV[session.effectiveRole].includes(requestedView)) return requestedView
    }
    return defaultView(session.effectiveRole)
  })
  const [terminalTableId, setTerminalTableId] = useState<number | null>(null)
  const [focusOrderId, setFocusOrderId] = useState<number | null>(null)
  const [online, setOnline] = useState(true)
  const [queue, setQueue] = useState<QueuedOrder[]>([])
  const [syncing, setSyncing] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [printPayload, setPrintPayload] = useState<PrintPayload | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [branchBusy, setBranchBusy] = useState(false)
  const [branchCreateOpen, setBranchCreateOpen] = useState(false)
  const [newBranchName, setNewBranchName] = useState('')
  const [newBranchAddress, setNewBranchAddress] = useState('')
  const [newBranchCity, setNewBranchCity] = useState('')
  const [newBranchState, setNewBranchState] = useState('')
  const [newBranchPhone, setNewBranchPhone] = useState('')
  const printAfterRef = useRef<(() => Promise<unknown> | unknown) | undefined>(undefined)
  const syncingRef = useRef(false)
  const legacyQueueWarningRef = useRef(false)
  const catalogRef = useRef<PosCatalog | undefined>(undefined)

  const [cachedCatalog, setCachedCatalog] = useState<PosCatalog | null>(null)
  const { data, error, mutate, isLoading } = useSWR<{ catalog: PosCatalog }>('/api/pos/catalog', catalogFetcher, {
    refreshInterval: 6000,
    revalidateOnFocus: true,
    keepPreviousData: true,
  })
  const catalog = data?.catalog ?? cachedCatalog ?? undefined
  catalogRef.current = catalog

  useEffect(() => {
    setCachedCatalog(loadCatalogSnapshot(session.branchId))
  }, [session.branchId])

  useEffect(() => {
    if (!data?.catalog) return
    setCachedCatalog(data.catalog)
    saveCatalogSnapshot(data.catalog, session.branchId)
  }, [data?.catalog, session.branchId])

  const autoLockMinutes = catalog?.settings.devices.autoLockMinutes ?? 0
  useEffect(() => {
    if (!autoLockMinutes || autoLockMinutes <= 0) return
    let lastActivity = Date.now()
    const markActivity = () => {
      lastActivity = Date.now()
    }
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'scroll']
    for (const name of events) window.addEventListener(name, markActivity, { passive: true })
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity < autoLockMinutes * 60 * 1000) return
      window.clearInterval(timer)
      void fetch('/api/pos/sign-out', { method: 'POST', credentials: 'include' })
        .catch(() => undefined)
        .finally(() => window.location.assign('/sign-in?locked=1'))
    }, 10_000)
    return () => {
      for (const name of events) window.removeEventListener(name, markActivity)
      window.clearInterval(timer)
    }
  }, [autoLockMinutes])

  const notify = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current.slice(-3), { id, message, tone }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 4200)
  }, [])

  const switchBranch = useCallback(async (branchId: number) => {
    if (!Number.isSafeInteger(branchId) || branchId === session.branchId || branchBusy) return
    setBranchBusy(true)
    try {
      await postJson('/api/pos/branches', 'POST', { action: 'switch', branchId })
      window.location.reload()
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : 'Could not switch branch.', 'error')
      setBranchBusy(false)
    }
  }, [branchBusy, notify, session.branchId])

  const createBranch = useCallback(async () => {
    if (newBranchName.trim().length < 2) {
      notify('Enter a branch name with at least 2 characters.', 'error')
      return
    }
    setBranchBusy(true)
    try {
      await postJson('/api/pos/branches', 'POST', {
        action: 'create',
        name: newBranchName.trim(),
        address: newBranchAddress.trim(),
        city: newBranchCity.trim(),
        state: newBranchState.trim(),
        phone: newBranchPhone.trim(),
      })
      setBranchCreateOpen(false)
      window.location.reload()
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : 'Could not create the branch.', 'error')
      setBranchBusy(false)
    }
  }, [newBranchAddress, newBranchCity, newBranchName, newBranchPhone, newBranchState, notify])

  const refreshCatalog = useCallback(() => mutate(), [mutate])

  const adminPost = useCallback(async <T,>(action: string, payload: unknown): Promise<T> => {
    const result = await postJson<Record<string, unknown>>('/api/pos/admin', 'POST', { action, payload })
    return result as T
  }, [])

  const openView = useCallback((next: ViewId, options?: { station?: Station; tableId?: number | null; orderId?: number | null }) => {
    if (options?.station) setStationState(options.station)
    if (options?.tableId !== undefined) setTerminalTableId(options.tableId)
    if (options?.orderId !== undefined) setFocusOrderId(options.orderId)
    setView(next)
    // Keep the selected workspace in the URL so a browser refresh restores it.
    const url = new URL(window.location.href)
    url.searchParams.set('view', next)
    window.history.replaceState(window.history.state, '', url)
    setMoreOpen(false)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const printJob = useCallback((payload: PrintPayload, after?: () => Promise<unknown> | unknown) => {
    printAfterRef.current = after
    setPrintPayload(payload)
    window.setTimeout(() => {
      window.print()
      const callback = printAfterRef.current
      printAfterRef.current = undefined
      if (callback) void callback()
    }, 220)
  }, [])

  const syncQueue = useCallback(async () => {
    if (syncingRef.current) return
    const pending = loadQueue(session.branchId)
    if (pending.length === 0) return
    // Only the account that created an order may sync it. Legacy entries have
    // no trustworthy creator metadata, so never silently attribute them to whoever
    // happens to sign in next on this shared terminal.
    const eligible = pending.filter((entry) => entry.createdByUserId === session.user.id)
    const unclaimedCount = pending.filter((entry) => !entry.createdByUserId).length
    if (unclaimedCount > 0 && !legacyQueueWarningRef.current) {
      legacyQueueWarningRef.current = true
      notify(`${unclaimedCount} older offline order${unclaimedCount === 1 ? '' : 's'} need manager review before they can sync.`, 'error')
    }
    if (eligible.length === 0) return
    syncingRef.current = true
    setSyncing(true)
    try {
      const result = await postJson<{
        orders: PosOrder[]
        skipped: string[]
        failed: { clientId: string; error: string }[]
      }>('/api/pos/orders', 'POST', { orders: eligible.map((entry) => entry.input) })
      const acknowledgedIds = new Set([
        ...result.orders.map((order) => order.clientId),
        ...result.skipped,
      ])
      const failedIds = new Set(result.failed.map((failure) => failure.clientId))
      // Only remove queue entries explicitly acknowledged as created/already present.
      // An omitted response, partial batch, or transport failure remains recoverable.
      const remaining = pending.filter(
        (entry) => !acknowledgedIds.has(entry.input.clientId) || failedIds.has(entry.input.clientId),
      )
      saveQueue(remaining, session.branchId)
      setQueue(remaining)
      const synced = eligible.filter((entry) => acknowledgedIds.has(entry.input.clientId) && !failedIds.has(entry.input.clientId)).length
      if (synced > 0) {
        notify(`${synced} offline order${synced === 1 ? '' : 's'} synced`, 'success')
        void mutate()
      }
      if (result.failed.length > 0) {
        notify(`${result.failed.length} offline order${result.failed.length === 1 ? '' : 's'} failed: ${result.failed[0].error}`, 'error')
      }
    } catch {
      // Still offline — the queue stays on this device until the next sync attempt.
    } finally {
      syncingRef.current = false
      setSyncing(false)
    }
  }, [mutate, notify, session.branchId, session.user.id])

  useEffect(() => {
    setOnline(typeof navigator === 'undefined' ? true : navigator.onLine)
    setQueue(loadQueue(session.branchId))
    const handleOnline = () => {
      setOnline(true)
      void syncQueue()
    }
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [session.branchId, syncQueue])

  useEffect(() => {
    if (online && queue.length > 0) void syncQueue()
  }, [online, queue.length, syncQueue])

  useEffect(() => {
    const intervalSeconds = catalog?.settings.offline.syncIntervalSeconds ?? 15
    const timer = window.setInterval(() => {
      if (online && loadQueue(session.branchId).length > 0) void syncQueue()
    }, Math.max(5, intervalSeconds) * 1000)
    return () => window.clearInterval(timer)
  }, [catalog?.settings.offline.syncIntervalSeconds, online, session.branchId, syncQueue])

  const submitOrder = useCallback(
    async (draft: OrderDraft, staffVerification?: StaffVerificationInput): Promise<SubmitOrderResult> => {
      const currentCatalog = catalogRef.current
      if (!currentCatalog) return { ok: false, error: 'The menu is still loading. Try again in a moment.' }
      const clientId = staffVerification?.clientId?.trim() || (
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`
      )

      const lines = draft.items.map((line) => {
        const menuItem = currentCatalog.items.find((item) => item.id === line.menuItemId)
        const optionDelta = (menuItem?.options ?? [])
          .flatMap((group) => group.options)
          .filter((option) => line.optionIds.includes(option.id))
          .reduce((sum, option) => sum + option.priceDeltaNaira, 0)
        const unitPriceNaira = (menuItem?.priceNaira ?? 0) + optionDelta
        return {
          name: menuItem?.name ?? 'Item',
          quantity: line.quantity,
          unitPriceNaira,
        }
      })
      const subtotal = lines.reduce((sum, line) => sum + line.unitPriceNaira * line.quantity, 0)
      const discounted = subtotal - Math.round((subtotal * draft.discountPercent) / 100)
      const service =
        draft.orderType === 'dine_in' || currentCatalog.settings.money.serviceChargeOn === 'all'
          ? Math.round((discounted * currentCatalog.settings.money.serviceChargePercent) / 100)
          : 0
      const totalNaira = discounted + service + draft.tipNaira

      const baseInput = {
        clientId,
        orderType: draft.orderType,
        tableId: draft.tableId,
        guestName: draft.guestName,
        guestPhone: draft.guestPhone,
        guestCount: draft.guestCount,
        notes: draft.notes,
        items: draft.items,
        discountPercent: draft.discountPercent,
        tipNaira: draft.tipNaira,
        payment: draft.payment,
        deviceId: session.pairedDevice?.id ?? null,
      }

      if (staffVerification && !online) {
        return { ok: false, error: 'Sales Display staff confirmation needs an active internet connection. Your order has not been submitted.' }
      }

      if (online) {
        try {
          const response = await fetch('/api/pos/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              order: { ...baseInput, source: 'pos' },
              ...(staffVerification ? { staffVerification } : {}),
            }),
          })
          const result = (await response.json().catch(() => ({}))) as { order?: PosOrder; error?: string }
          if (response.ok && result.order) {
            void mutate()
            return { ok: true, order: result.order, orderNumber: result.order.orderNumber }
          }
          return { ok: false, error: result.error ?? 'The order could not be sent.' }
        } catch {
          // A Sales Display sale must never be queued under the signed-in
          // account when staff verification could not reach the server.
          if (staffVerification) {
            return { ok: false, error: 'Connection lost before staff verification. The order was not submitted; please reconnect and confirm again.' }
          }
          // Normal terminal orders keep their existing offline queue behaviour.
        }
      }

      if (staffVerification) {
        return { ok: false, error: 'Sales Display staff confirmation requires an active internet connection.' }
      }

      if (!currentCatalog.settings.offline.enabled) {
        return { ok: false, error: 'You are offline and offline mode is switched off in Settings.' }
      }
      if (draft.discountPercent > 0 && !currentCatalog.settings.offline.allowOfflineDiscounts) {
        return { ok: false, error: 'Discounts are switched off while offline. Remove the discount or reconnect.' }
      }
      const pendingCount = loadQueue(session.branchId).length
      const maxQueued = Math.max(1, currentCatalog.settings.offline.maxQueuedOrders)
      if (pendingCount >= maxQueued) {
        return {
          ok: false,
          error: `Offline queue is full (${pendingCount}/${maxQueued}). Reconnect so queued orders sync before taking more.`,
        }
      }

      const orderNumber = makeOfflineOrderNumber(currentCatalog.settings.offline.offlineOrderPrefix || 'OFF')
      const queued: QueuedOrder = {
        input: { ...baseInput, source: 'offline', orderNumber, offlineCreatedAt: new Date().toISOString() },
        orderNumber,
        label:
          draft.orderType === 'dine_in'
            ? `Table ${currentCatalog.tables.find((table) => table.id === draft.tableId)?.label ?? draft.tableId ?? '—'}`
            : draft.guestName || (draft.orderType === 'delivery' ? 'Delivery' : 'Takeaway'),
        totalNaira,
        lines,
        createdByUserId: session.user.id,
      }
      const nextQueue = [...loadQueue(session.branchId), queued]
      if (!saveQueue(nextQueue, session.branchId)) {
        return {
          ok: false,
          error: 'This device could not save the offline order safely. Free device storage or reconnect before taking this order again.',
        }
      }
      setQueue(nextQueue)
      return { ok: true, queued: true, orderNumber }
    },
    [mutate, online, session.branchId, session.pairedDevice?.id],
  )

  const businessType = catalog?.settings.restaurant.businessType ?? 'restaurant'
  const hospitalityMode = businessType === 'restaurant'
  const allowedViews = useMemo<ViewId[]>(() => {
    if (hospitalityMode) return ROLE_NAV[role]
    if (role === 'kitchen' || role === 'bar') return ['orders']
    return ROLE_NAV[role].filter((id) => id !== 'floor' && id !== 'station')
  }, [hospitalityMode, role])
  const safeDefaultView = allowedViews.includes(defaultView(role)) ? defaultView(role) : (allowedViews[0] ?? 'orders')
  useEffect(() => {
    if (!allowedViews.includes(view)) setView(safeDefaultView)
  }, [allowedViews, safeDefaultView, view])
  const salesDisplayActive = view === 'sales-display'
  const isManagement = MANAGEMENT.includes(role)
  const canSwitchView = ROLE_PERMISSIONS[session.actualRole].length > 0

  function switchRole(nextRole: StaffRole) {
    setRole(nextRole)
    setStationState(nextRole === 'bar' ? 'bar' : 'kitchen')
    setView(defaultView(nextRole))
    setMoreOpen(false)
  }

  const orders: PosOrder[] = catalog?.activeOrders ?? []
  const catalogError = error instanceof Error ? error.message : undefined

  const value = useMemo<PosAppValue>(
    () => ({
      session,
      role,
      actualRole: session.actualRole,
      catalog,
      catalogLoading: isLoading && !catalog,
      catalogError,
      refreshCatalog,
      adminPost,
      notify,
      view,
      openView,
      station,
      setStation: setStationState,
      terminalTableId,
      focusOrderId,
      online,
      queue,
      syncing,
      submitOrder,
      printJob,
      orders,
    }),
    [
      session,
      role,
      catalog,
      catalogError,
      isLoading,
      refreshCatalog,
      adminPost,
      notify,
      view,
      openView,
      station,
      terminalTableId,
      focusOrderId,
      online,
      queue,
      syncing,
      submitOrder,
      printJob,
      orders,
    ],
  )

  const primaryViews = allowedViews.slice(0, 4)
  const extraViews = allowedViews.slice(4)
  const stationLabel = role === 'kitchen' ? 'Kitchen pass' : role === 'bar' ? 'Bar pass' : 'Pass'
  const waiterWorkspace = role === 'waiter'
  const cashierWorkspace = role === 'cashier'

  function navLabel(id: ViewId): string {
    if (id === 'station') return stationLabel
    if (!hospitalityMode) {
      if (id === 'terminal') return 'Checkout'
      if (id === 'sales-display') return 'Quick sale'
      if (id === 'menu') return 'Products & stock'
      if (id === 'orders') return 'Sales'
    }
    return NAV_META[id].label
  }

  let content: ReactNode
  if (view === 'overview') content = <OverviewView />
  else if (view === 'sales-display') content = <TerminalView salesDisplay />
  else if (view === 'terminal') content = <TerminalView />
  else if (view === 'floor') content = <FloorView />
  else if (view === 'orders') content = <OrdersView />
  else if (view === 'station') content = <StationView />
  else if (view === 'menu') content = <MenuView />
  else if (view === 'inventory') content = <InventoryView />
  else if (view === 'staff') content = <StaffView />
  else if (view === 'reports') content = <ReportsView />
  else if (view === 'devices') content = <DevicesView />
  else content = <SettingsView />

  return (
    <PosAppContext.Provider value={value}>
      <div className={cn('app-shell min-h-screen bg-background text-foreground', salesDisplayActive && 'sales-display-shell')}>
        <aside className={cn('fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-card/50 lg:flex', salesDisplayActive && '!hidden')}>
          <div className="flex items-center gap-2.5 border-b border-border px-5 py-5">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg font-bold text-primary-foreground">
              K
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-display text-sm font-semibold tracking-tight">
                {catalog?.settings.restaurant.name ?? 'Klean POS'}
              </span>
              <span className="block truncate text-[0.65rem] tracking-[0.14em] text-muted-foreground uppercase">
                {catalog?.settings.restaurant.branch ?? 'Point of sale'}
              </span>
            </span>
          </div>

          <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 py-4">
            <ul className="space-y-1">
              {allowedViews.map((id) => {
                const Icon = NAV_META[id].icon
                const active = view === id
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => openView(id, { station: id === 'station' ? station : undefined })}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                        active ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      {navLabel(id)}
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>

          <div className="border-t border-border px-4 py-4">
            <p className="truncate text-sm font-semibold">{session.user.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {ROLE_LABELS[session.actualRole]}
              {role !== session.actualRole ? ` · viewing as ${ROLE_SHORT_LABELS[role]}` : ''}
            </p>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                  online ? 'bg-accent/15 text-accent' : 'bg-destructive/15 text-destructive',
                )}
              >
                {online ? <Wifi className="size-3.5" aria-hidden="true" /> : <WifiOff className="size-3.5" aria-hidden="true" />}
                {online ? 'Online' : 'Offline'}
              </span>
              <SignOutButton
                label="Sign out"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
              />
            </div>
          </div>
        </aside>

        <div className={salesDisplayActive ? '' : 'lg:pl-60'}>
          <header className={cn('sticky top-0 z-20 border-b border-border glass', salesDisplayActive && 'hidden')}>
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
                <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-primary font-display text-base font-bold text-primary-foreground">
                  I
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-semibold">{navLabel(view)}</span>
                  <span className="block truncate text-[0.68rem] text-muted-foreground">
                    {session.user.name.split(' ')[0]} · {ROLE_SHORT_LABELS[session.actualRole]}
                  </span>
                </span>
              </div>

              <div className="hidden items-center gap-2 lg:flex">
                <h2 className="font-display text-lg font-semibold tracking-tight">{navLabel(view)}</h2>
                {syncing && <span className="text-xs text-muted-foreground">Syncing offline orders…</span>}
              </div>

              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold lg:hidden',
                    online ? 'bg-accent/15 text-accent' : 'bg-destructive/15 text-destructive',
                  )}
                >
                  {online ? <Wifi className="size-3.5" aria-hidden="true" /> : <WifiOff className="size-3.5" aria-hidden="true" />}
                  {online ? 'Online' : 'Offline'}
                </span>
                {queue.length > 0 && (
                  <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary">
                    {queue.length} queued
                  </span>
                )}
                {session.branches.length > 1 && (
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Building2 className="hidden size-3.5 sm:block" aria-hidden="true" />
                    <span className="sr-only">Active restaurant branch</span>
                    <select
                      aria-label="Active restaurant branch"
                      value={String(session.branchId)}
                      disabled={branchBusy}
                      onChange={(event) => void switchBranch(Number(event.target.value))}
                      className="focus-frame h-9 max-w-36 rounded-full border border-border bg-card px-2.5 text-xs font-semibold text-foreground outline-none sm:max-w-48"
                    >
                      {session.branches.map((branch) => (
                        <option key={branch.id} value={String(branch.id)}>{branch.name}</option>
                      ))}
                    </select>
                  </label>
                )}
                {(session.actualRole === 'admin' || session.actualRole === 'director') && (
                  <button
                    type="button"
                    onClick={() => setBranchCreateOpen(true)}
                    disabled={branchBusy}
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-border px-2.5 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-50 sm:px-3"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Branch</span>
                  </button>
                )}
                {canSwitchView && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="sr-only">Switch dashboard view</span>
                    <select
                      value={role}
                      onChange={(event) => switchRole(event.target.value as StaffRole)}
                      className="focus-frame h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground outline-none"
                    >
                      {(ROLE_PERMISSIONS[session.actualRole].includes(session.actualRole)
                        ? ROLE_PERMISSIONS[session.actualRole]
                        : [session.actualRole, ...ROLE_PERMISSIONS[session.actualRole]]
                      ).map((option) => (
                        <option key={option} value={option}>
                          {ROLE_LABELS[option]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
          </header>

          <main className={cn(
            salesDisplayActive
              ? 'mx-auto min-h-screen max-w-none px-3 pt-3 pb-4 sm:px-5'
              : 'mx-auto max-w-7xl px-4 pt-5 pb-28 sm:px-6 lg:pb-10',
          )}>
            {cashierWorkspace && (
              <div className="mb-5 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
                <p className="text-[0.65rem] font-bold tracking-[0.16em] text-primary uppercase">Cashier desk</p>
                <p className="mt-1 text-sm font-semibold">Payments · Bills · Order settlement</p>
                <p className="mt-1 text-xs text-muted-foreground">Review incoming orders, collect or confirm payments, issue receipts and track unpaid bills. Floor and table service controls are reserved for waiters.</p>
              </div>
            )}
            {waiterWorkspace && (
              <div className="mb-5 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
                <p className="text-[0.65rem] font-bold tracking-[0.16em] text-primary uppercase">Floor service workspace</p>
                <p className="mt-1 text-sm font-semibold">Take orders · Manage tables · Track service</p>
                <p className="mt-1 text-xs text-muted-foreground">Your waiter workspace is focused on guest service. Business controls and reports stay in the owner / manager dashboard.</p>
              </div>
            )}
            {catalogError && !catalog ? (
              <div className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-5 text-sm text-destructive">
                {catalogError}
                <button
                  type="button"
                  onClick={() => void mutate()}
                  className="ml-2 font-semibold underline underline-offset-4"
                >
                  Try again
                </button>
              </div>
            ) : (
              content
            )}
          </main>
        </div>

        <nav aria-label="Dashboard" className={cn('fixed inset-x-0 bottom-0 z-30 border-t border-border glass lg:hidden', salesDisplayActive && 'hidden')}>
          <ul className="flex items-stretch justify-around">
            {primaryViews.map((id) => {
              const Icon = NAV_META[id].icon
              const active = view === id
              return (
                <li key={id} className="flex-1">
                  <button
                    type="button"
                    onClick={() => openView(id, { station: id === 'station' ? station : undefined })}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex w-full flex-col items-center gap-1 px-1 pt-2.5 pb-2 text-[0.65rem] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      active ? 'text-primary' : 'text-muted-foreground',
                    )}
                  >
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{navLabel(id)}</span>
                  </button>
                </li>
              )
            })}
            {(extraViews.length > 0 || canSwitchView) && (
              <li className="flex-1">
                <button
                  type="button"
                  onClick={() => setMoreOpen(true)}
                  className={cn(
                    'flex w-full flex-col items-center gap-1 px-1 pt-2.5 pb-2 text-[0.65rem] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    extraViews.includes(view) ? 'text-primary' : 'text-muted-foreground',
                  )}
                >
                  <Ellipsis className="size-5 shrink-0" aria-hidden="true" />
                  <span>More</span>
                </button>
              </li>
            )}
          </ul>
        </nav>

        {moreOpen && (
          <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/65 p-3 backdrop-blur-sm lg:hidden" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setMoreOpen(false)}>
            <div role="dialog" aria-modal="true" aria-label="More dashboard views" className="animate-rise w-full max-w-md rounded-2xl border border-border bg-card p-4 text-card-foreground">
              <div className="flex items-center justify-between gap-3 pb-2">
                <p className="font-display text-lg font-semibold tracking-tight">More</p>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close menu"
                  className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <ul className="grid grid-cols-2 gap-2">
                {allowedViews.map((id) => {
                  const Icon = NAV_META[id].icon
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        onClick={() => openView(id, { station: id === 'station' ? station : undefined })}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-xl border px-3 py-3 text-left text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                          view === id ? 'border-primary/50 bg-primary/12 text-primary' : 'border-border hover:bg-secondary',
                        )}
                      >
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                        {navLabel(id)}
                      </button>
                    </li>
                  )
                })}
              </ul>
              {canSwitchView && (
                <div className="mt-4 border-t border-border pt-3">
                  <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">View as</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ROLE_PERMISSIONS[session.actualRole].map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => switchRole(option)}
                        className={cn(
                          'h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                          role === option ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-secondary',
                        )}
                      >
                        {ROLE_SHORT_LABELS[option]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 border-t border-border pt-3">
                <SignOutButton className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" />
              </div>
            </div>
          </div>
        )}

        <Modal
          open={branchCreateOpen}
          onClose={() => setBranchCreateOpen(false)}
          title="Add a business branch"
          description="A separate branch workspace will be created with a copy of this branch’s catalogue and operating settings. Sales and staff records remain separate."
          footer={
            <>
              <Button variant="outline" disabled={branchBusy} onClick={() => setBranchCreateOpen(false)}>Cancel</Button>
              <Button disabled={branchBusy || newBranchName.trim().length < 2} onClick={() => void createBranch()}>
                {branchBusy ? 'Creating…' : 'Create branch'}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Branch name">
              <TextInput value={newBranchName} onChange={(event) => setNewBranchName(event.target.value)} maxLength={100} placeholder="e.g. Marian Road" />
            </Field>
            <Field label="Address">
              <TextInput value={newBranchAddress} onChange={(event) => setNewBranchAddress(event.target.value)} maxLength={180} placeholder="Street and building" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="City">
                <TextInput value={newBranchCity} onChange={(event) => setNewBranchCity(event.target.value)} maxLength={80} placeholder="Calabar" />
              </Field>
              <Field label="State">
                <TextInput value={newBranchState} onChange={(event) => setNewBranchState(event.target.value)} maxLength={80} placeholder="Cross River" />
              </Field>
            </div>
            <Field label="Branch phone">
              <TextInput value={newBranchPhone} onChange={(event) => setNewBranchPhone(event.target.value)} maxLength={32} placeholder="+234…" />
            </Field>
          </div>
        </Modal>

        {printPayload && <PrintSheet payload={printPayload} />}

        <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end">
          {toasts.map((toast) => (
            <p
              key={toast.id}
              className={cn(
                'animate-rise pointer-events-auto max-w-sm rounded-xl border px-4 py-2.5 text-sm font-medium shadow-lg shadow-black/30',
                toast.tone === 'error'
                  ? 'border-destructive/50 bg-destructive text-foreground'
                  : toast.tone === 'success'
                    ? 'border-accent/50 bg-card text-accent'
                    : 'border-border bg-card text-foreground',
              )}
            >
              {toast.message}
            </p>
          ))}
        </div>
      </div>
    </PosAppContext.Provider>
  )
}
