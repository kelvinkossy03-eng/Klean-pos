'use client'

import { ArrowRight, LayoutGrid, UtensilsCrossed } from 'lucide-react'
import { Elapsed, OrderStatusPill, PaymentPill } from '@/components/pos/bits'
import { usePos } from '@/components/pos/app-context'
import { Card, EmptyState, SectionHeading } from '@/components/pos/ui'
import { formatNaira } from '@/lib/pos/format'
import type { PosOrder } from '@/lib/pos/types'

export function FloorView() {
  const { catalog, orders, openView, queue } = usePos()
  if (!catalog) return null

  const tables = catalog.tables.filter((table) => table.active && table.label)
  const zones = Array.from(new Set(tables.map((table) => table.zone || 'Main hall')))
  const activeByTable = new Map<number, PosOrder>()
  for (const order of orders) {
    if (order.tableId && !activeByTable.has(order.tableId)) activeByTable.set(order.tableId, order)
  }
  const walkIns = orders.filter((order) => !order.tableId)
  const openCount = orders.length

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow={`${openCount} open order${openCount === 1 ? '' : 's'}`}
        title="Floor"
        description="Tap a free table to start an order, or tap an occupied table to open its bill."
      />

      {queue.length > 0 && (
        <Card className="border-primary/40 bg-primary/10">
          <p className="text-sm font-medium">
            {queue.length} offline order{queue.length === 1 ? '' : 's'} waiting on this device
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            They sync to the floor automatically as soon as the connection returns — keep the tab open.
          </p>
        </Card>
      )}

      {tables.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid className="size-6" aria-hidden="true" />}
          title="No tables configured"
          description="A manager can add dining tables from Settings once the floor plan is set."
        />
      ) : (
        zones.map((zone) => (
          <section key={zone} aria-label={`${zone} tables`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold tracking-tight">{zone}</h2>
              <span className="font-mono text-xs text-muted-foreground">
                {tables.filter((table) => (table.zone || 'Main hall') === zone).length} tables
              </span>
            </div>
            <ul className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {tables
                .filter((table) => (table.zone || 'Main hall') === zone)
                .map((table) => {
                  const order = activeByTable.get(table.id)
                  return (
                    <li key={table.id}>
                      <button
                        type="button"
                        onClick={() =>
                          order ? openView('orders', { orderId: order.id }) : openView('terminal', { tableId: table.id })
                        }
                        className={
                          order
                            ? 'flex h-full w-full flex-col gap-2 rounded-2xl border border-primary/50 bg-primary/10 p-3.5 text-left transition-colors hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                            : 'flex h-full w-full flex-col gap-2 rounded-2xl border border-border bg-card p-3.5 text-left transition-colors hover:border-primary/50 hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                        }
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="font-display text-2xl leading-none font-semibold tracking-tight">{table.label}</span>
                          <span className="text-[0.68rem] text-muted-foreground">{table.seats} seats</span>
                        </span>
                        {order ? (
                          <>
                            <span className="flex flex-wrap items-center gap-1.5">
                              <OrderStatusPill status={order.status} />
                              <PaymentPill status={order.paymentStatus} />
                            </span>
                            <span className="font-mono text-xs font-semibold">{order.orderNumber}</span>
                            <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                              <Elapsed iso={order.createdAt} />
                              <span className="font-mono font-semibold text-foreground tabular-nums">{formatNaira(order.totalNaira)}</span>
                            </span>
                          </>
                        ) : (
                          <span className="flex flex-1 items-center gap-1.5 text-xs text-primary">
                            <UtensilsCrossed className="size-3.5" aria-hidden="true" />
                            Free · tap to take order
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
            </ul>
          </section>
        ))
      )}

      <section aria-labelledby="walk-in-title">
        <h2 id="walk-in-title" className="font-display text-lg font-semibold tracking-tight">
          Takeaway &amp; delivery
        </h2>
        {walkIns.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
            No takeaway or delivery tickets open right now.
          </p>
        ) : (
          <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            {walkIns.map((order) => (
              <li key={order.id}>
                <button
                  type="button"
                  onClick={() => openView('orders', { orderId: order.id })}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:border-primary/50 hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold">{order.orderNumber}</span>
                      <OrderStatusPill status={order.status} />
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {order.orderType === 'delivery' ? 'Delivery' : 'Takeaway'}
                      {order.guestName ? ` · ${order.guestName}` : ''} · <Elapsed iso={order.createdAt} /> ago
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums">{formatNaira(order.totalNaira)}</span>
                    <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
