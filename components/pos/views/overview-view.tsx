'use client'

import useSWR from 'swr'
import { ArrowRight, Flame, LayoutGrid, ReceiptText, UserPlus, UtensilsCrossed } from 'lucide-react'
import { Elapsed, OrderStatusPill } from '@/components/pos/bits'
import { usePos } from '@/components/pos/app-context'
import { Card, EmptyState, Pill, SectionHeading } from '@/components/pos/ui'
import type { ReportSummary } from '@/lib/pos/admin'
import { formatNaira } from '@/lib/pos/format'
import { getBusinessMode } from '@/lib/pos/business'
import { ROLE_LABELS, type PosOrder, type PosStaff } from '@/lib/pos/types'

async function jsonFetcher<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new Error(data.error ?? 'Could not load data.')
  return data
}

export function OverviewView() {
  const { catalog, orders, openView, role } = usePos()
  const businessMode = getBusinessMode(catalog?.settings.restaurant.businessType ?? 'restaurant')
  const isManagement = role === 'admin' || role === 'director' || role === 'manager'
  const { data: reportData } = useSWR<{ report: ReportSummary }>(
    isManagement ? '/api/pos/admin?resource=report' : null,
    jsonFetcher,
    { refreshInterval: 15000 },
  )
  const { data: staffData } = useSWR<{ staff: PosStaff[] }>(
    isManagement ? '/api/pos/admin?resource=staff' : null,
    jsonFetcher,
    { refreshInterval: 12000 },
  )
  if (!catalog) return null

  const report = reportData?.report
  const pendingStaff = (staffData?.staff ?? []).filter((person) => person.status === 'pending')
  const activeOrders: PosOrder[] = orders
  const unpaidOrders = activeOrders.filter((order) => order.paymentStatus === 'unpaid')
  const now = new Date()

  return (
    <div className="space-y-6">
      <SectionHeading
        eyebrow={now.toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' })}
        title="Overview"
        description={businessMode.hospitality ? `A live read of ${catalog.settings.restaurant.name} — what is on the line, what is unpaid and who is waiting for approval.` : `A live read of ${catalog.settings.restaurant.name} — sales, stock activity and team approvals.`}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Revenue today</p>
          <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums sm:text-4xl">
            {formatNaira(report?.revenueNaira ?? 0)}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {report ? `${report.paidCount} paid ticket${report.paidCount === 1 ? '' : 's'}` : 'Loading today’s totals…'}
          </p>
        </Card>
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Orders today</p>
          <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums sm:text-4xl">
            {report?.orderCount ?? 0}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {report && report.averageTicketNaira > 0 ? `Avg ticket ${formatNaira(report.averageTicketNaira)}` : 'No paid tickets yet'}
          </p>
        </Card>
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">{businessMode.hospitality ? "On the line" : "Open sales"}</p>
          <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums sm:text-4xl">{activeOrders.length}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {businessMode.hospitality ? (activeOrders.length > 0 ? 'Open tickets across kitchen & bar' : 'The line is clear') : (activeOrders.length > 0 ? 'Sales still in progress' : 'No open sales')}
          </p>
        </Card>
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Awaiting payment</p>
          <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums sm:text-4xl">
            {formatNaira(report?.unpaidNaira ?? unpaidOrders.reduce((sum, order) => sum + order.totalNaira, 0))}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {unpaidOrders.length} open bill{unpaidOrders.length === 1 ? '' : 's'}
          </p>
        </Card>
      </div>

      {businessMode.hospitality ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <button
                  type="button"
                  onClick={() => openView('terminal', { tableId: null })}
                  className="flex items-center gap-3 rounded-2xl border border-primary/35 bg-primary/10 px-4 py-3.5 text-left transition-colors hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <UtensilsCrossed className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-semibold">Take an order</span>
                    <span className="block text-xs text-muted-foreground">Fire to kitchen & bar</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openView('floor')}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <LayoutGrid className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-semibold">Floor plan</span>
                    <span className="block text-xs text-muted-foreground">{catalog.tables.filter((table) => table.active).length} tables open</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openView('station', { station: 'kitchen' })}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Flame className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-semibold">Kitchen pass</span>
                    <span className="block text-xs text-muted-foreground">
                      {catalog.settings.stations.kitchen.mode === 'kds' ? 'Display board' : 'Thermal printer'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openView('station', { station: 'bar' })}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <ReceiptText className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-semibold">Bar pass</span>
                    <span className="block text-xs text-muted-foreground">
                      {catalog.settings.stations.bar.mode === 'kds' ? 'Display board' : 'Thermal printer'}
                    </span>
                  </span>
                </button>
              </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <button type="button" onClick={() => openView('terminal')} className="flex items-center gap-3 rounded-2xl border border-primary/35 bg-primary/10 px-4 py-3.5 text-left transition-colors hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <UtensilsCrossed className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span><span className="block text-sm font-semibold">Checkout</span><span className="block text-xs text-muted-foreground">Scan a barcode or search products</span></span>
          </button>
          <button type="button" onClick={() => openView('menu')} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <LayoutGrid className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span><span className="block text-sm font-semibold">Products & stock</span><span className="block text-xs text-muted-foreground">{catalog.items.length} products in catalogue</span></span>
          </button>
          <button type="button" onClick={() => openView('orders')} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <ReceiptText className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span><span className="block text-sm font-semibold">Sales & receipts</span><span className="block text-xs text-muted-foreground">View completed and pending sales</span></span>
          </button>
          <button type="button" onClick={() => openView('reports')} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <Flame className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span><span className="block text-sm font-semibold">Business reports</span><span className="block text-xs text-muted-foreground">Revenue, items sold and cash-up</span></span>
          </button>
          <button type="button" onClick={() => openView('inventory')} className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <LayoutGrid className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span><span className="block text-sm font-semibold">Inventory</span><span className="block text-xs text-muted-foreground">Stock levels, receiving and counts</span></span>
          </button>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold tracking-tight">{businessMode.hospitality ? "On the line" : "Recent sales"}</h2>
            <button
              type="button"
              onClick={() => openView('orders')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              All orders <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
          {activeOrders.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={<Flame className="size-6" aria-hidden="true" />}
                title={businessMode.hospitality ? "The line is clear" : "No open sales"}
                description={businessMode.hospitality ? "New orders fired from the terminal will show up here and on the pass." : "Completed and pending sales will appear here as customers check out."}
              />
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {activeOrders.slice(0, 6).map((order) => {
                const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0)
                return (
                  <li key={order.id}>
                    <button
                      type="button"
                      onClick={() => openView('orders', { orderId: order.id })}
                      className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 text-left transition-colors hover:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <OrderStatusPill status={order.status} />
                        <span className="min-w-0">
                          <span className="block font-mono text-sm font-semibold">
                            {order.orderNumber}{' '}
                            <span className="font-sans font-normal text-muted-foreground">
                              · {order.tableLabel ? `Table ${order.tableLabel}` : order.guestName ?? 'Walk-in'}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {itemCount} item{itemCount === 1 ? '' : 's'} · <Elapsed iso={order.createdAt} /> ago
                          </span>
                        </span>
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums">{formatNaira(order.totalNaira)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold tracking-tight">Staff requests</h2>
              <Pill tone={pendingStaff.length > 0 ? 'primary' : 'muted'}>{pendingStaff.length} pending</Pill>
            </div>
            {pendingStaff.length === 0 ? (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                No one is waiting for approval. New sign-ups appear here with the role they asked for.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {pendingStaff.slice(0, 4).map((person) => (
                  <li key={person.id} className="flex items-start justify-between gap-2 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{person.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{person.email}</span>
                    </span>
                    <Pill tone="primary">{ROLE_LABELS[person.requestedRole ?? person.role]}</Pill>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => openView('staff')}
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-border text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <UserPlus className="size-4" aria-hidden="true" />
              Review staff
            </button>
          </Card>

          <Card>
            <h2 className="font-display text-lg font-semibold tracking-tight">Top sellers today</h2>
            {!report || report.topItems.length === 0 ? (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Paid items will rank here as the day goes on.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {report.topItems.slice(0, 5).map((item, index) => (
                  <li key={item.name} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{index + 1}</span>
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                      {item.quantity}× · {formatNaira(item.totalNaira)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
