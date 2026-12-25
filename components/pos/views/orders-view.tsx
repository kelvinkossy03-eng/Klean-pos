'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { Banknote, CreditCard, Printer, ReceiptText, RotateCcw, Search, Trash2 } from 'lucide-react'
import { Elapsed, OrderStatusPill, PaymentPill, TicketStatusPill } from '@/components/pos/bits'
import { postJson, usePos } from '@/components/pos/app-context'
import { CashReconciliationPanel } from '@/components/pos/views/cash-reconciliation-panel'
import { Button, Card, EmptyState, Field, Modal, Pill, SectionHeading, Spinner, TextInput } from '@/components/pos/ui'
import { clockTime, formatNaira } from '@/lib/pos/format'
import { buildReceiptPayload } from '@/lib/pos/payloads'
import {
  FLOOR_ROLES,
  FULFILLMENT_LABELS,
  MANAGEMENT_ROLES,
  ORDER_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  STATION_LABELS,
  type PaymentMethod,
  type PosOrder,
} from '@/lib/pos/types'
import { cn } from '@/lib/utils'

async function ordersFetcher(url: string): Promise<{ orders: PosOrder[] }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { orders?: PosOrder[]; error?: string }
  if (!response.ok || !data.orders) throw new Error(data.error ?? 'Could not load orders.')
  return { orders: data.orders }
}

async function orderFetcher(url: string): Promise<{ order: PosOrder }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { order?: PosOrder; error?: string }
  if (!response.ok || !data.order) throw new Error(data.error ?? 'Could not load the order.')
  return { order: data.order }
}

export function OrdersView() {
  const { catalog, orders: activeOrders, focusOrderId, actualRole, notify, printJob, refreshCatalog } = usePos()
  const [scope, setScope] = useState<'active' | 'today'>('active')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(focusOrderId)
  const [payOpen, setPayOpen] = useState(false)
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash')
  const [cashReceived, setCashReceived] = useState('')
  const [voidOpen, setVoidOpen] = useState(false)
  const [voidReason, setVoidReason] = useState('')
  const [refundOpen, setRefundOpen] = useState(false)
  const [refundReference, setRefundReference] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [refundFundsReturned, setRefundFundsReturned] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (focusOrderId) setSelectedId(focusOrderId)
  }, [focusOrderId])

  const { data, mutate } = useSWR<{ orders: PosOrder[] }>(`/api/pos/orders?scope=${scope}`, ordersFetcher, {
    refreshInterval: 5000,
    fallbackData: scope === 'active' ? { orders: activeOrders } : undefined,
  })
  const list = data?.orders ?? []

  const { data: detailData, mutate: mutateDetail } = useSWR<{ order: PosOrder }>(
    selectedId ? `/api/pos/orders/${selectedId}` : null,
    orderFetcher,
    { refreshInterval: 5000 },
  )
  const selected = detailData?.order ?? list.find((order) => order.id === selectedId) ?? null

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return list
    return list.filter(
      (order) =>
        order.orderNumber.toLowerCase().includes(query) ||
        (order.tableLabel ?? '').toLowerCase().includes(query) ||
        (order.guestName ?? '').toLowerCase().includes(query) ||
        (order.staffName ?? '').toLowerCase().includes(query),
    )
  }, [list, search])

  if (!catalog) return null
  const settings = catalog.settings
  const canVoid =
    FLOOR_ROLES.includes(actualRole) &&
    (!settings.operations.requireManagerForVoid || MANAGEMENT_ROLES.includes(actualRole))
  const canRefund = MANAGEMENT_ROLES.includes(actualRole)
  const canPay =
    MANAGEMENT_ROLES.includes(actualRole) ||
    settings.operation.paymentCollection === 'mixed' ||
    (settings.operation.paymentCollection === 'waiter' && actualRole === 'waiter') ||
    (settings.operation.paymentCollection === 'cashier' && actualRole === 'cashier')

  const enabledPaymentMethods: PaymentMethod[] = (['cash', 'transfer', 'pos_card'] as PaymentMethod[]).filter((method) =>
    method === 'cash' ? settings.payments.methods.cash : method === 'transfer' ? settings.payments.methods.transfer : settings.payments.methods.posCard,
  )

  async function refreshAll() {
    await Promise.all([mutate(), mutateDetail(), refreshCatalog()])
  }

  function openPay() {
    if (!selected) return
    setPayMethod(enabledPaymentMethods[0] ?? 'cash')
    setCashReceived(String(selected.totalNaira))
    setPayOpen(true)
  }

  async function submitPayment() {
    if (!selected) return
    const received = Math.floor(Number(cashReceived) || 0)
    if (payMethod === 'cash' && received < selected.totalNaira) {
      notify('Cash received is less than the total.', 'error')
      return
    }
    setBusy(true)
    try {
      const result = await postJson<{ order: PosOrder }>(`/api/pos/orders/${selected.id}`, 'PATCH', {
        action: 'pay',
        method: payMethod,
        amountPaidNaira: payMethod === 'cash' ? received : selected.totalNaira,
      })
      setPayOpen(false)
      notify(`Payment recorded for ${result.order.orderNumber}`, 'success')
      if (settings.receipts.printReceiptAfterPayment) {
        printJob(buildReceiptPayload(result.order, settings))
      }
      await refreshAll()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not record the payment.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function submitVoid() {
    if (!selected) return
    if (voidReason.trim().length < 3) {
      notify('Enter at least 3 characters explaining why this order is being voided.', 'error')
      return
    }
    setBusy(true)
    try {
      await postJson(`/api/pos/orders/${selected.id}`, 'PATCH', { action: 'cancel', reason: voidReason })
      setVoidOpen(false)
      setVoidReason('')
      notify(`${selected.orderNumber} voided`, 'success')
      await refreshAll()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not void the order.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function submitRefund() {
    if (!selected) return
    if (refundReference.trim().length < 3 || refundReason.trim().length < 3 || !refundFundsReturned) {
      notify('Enter a refund reference and reason, and confirm that the money has already been returned.', 'error')
      return
    }
    setBusy(true)
    try {
      const result = await postJson<{ order: PosOrder }>(`/api/pos/orders/${selected.id}`, 'PATCH', {
        action: 'refund',
        reference: refundReference.trim(),
        reason: refundReason.trim(),
        fundsReturned: refundFundsReturned,
      })
      setRefundOpen(false)
      setRefundReference('')
      setRefundReason('')
      setRefundFundsReturned(false)
      notify(`Refund recorded for ${result.order.orderNumber}`, 'success')
      await refreshAll()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not record the refund.', 'error')
    } finally {
      setBusy(false)
    }
  }
  function printReceipt() {
    if (!selected) return
    printJob(buildReceiptPayload(selected, settings))
    void postJson(`/api/pos/orders/${selected.id}`, 'PATCH', { action: 'receipt' }).catch(() => undefined)
  }

  const cashNumber = Math.floor(Number(cashReceived) || 0)
  const changeDue = selected ? Math.max(0, cashNumber - selected.totalNaira) : 0

  return (
    <div className="space-y-5">
      {(actualRole === 'waiter' || actualRole === 'cashier') && (
        <CashReconciliationPanel />
      )}

      <SectionHeading
        eyebrow="Tickets & bills"
        title="Orders"
        description="Every open ticket, its bill, its station tickets and the actions your role allows."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Order scope" className="inline-flex rounded-xl border border-border bg-card p-1">
          {(['active', 'today'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={scope === option}
              onClick={() => setScope(option)}
              className={cn(
                'h-9 rounded-lg px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                scope === option ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {option === 'active' ? 'Open tickets' : 'Today'}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Order, table or guest…"
            aria-label="Search orders"
            className="focus-frame h-11 w-full rounded-full border border-border bg-card pr-4 pl-10 text-sm outline-none placeholder:text-muted-foreground/70"
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-start">
        <Card className="p-2 sm:p-2">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<ReceiptText className="size-6" aria-hidden="true" />}
              title={scope === 'active' ? 'No open tickets' : 'No orders yet today'}
              description={scope === 'active' ? 'Fire an order from the terminal and it will appear here.' : 'Today’s tickets will list here.'}
            />
          ) : (
            <ul className="max-h-[70vh] divide-y divide-border overflow-y-auto">
              {filtered.map((order) => {
                const active = selectedId === order.id
                return (
                  <li key={order.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(order.id)}
                      aria-current={active ? 'true' : undefined}
                      className={cn(
                        'flex w-full flex-col gap-1.5 rounded-xl px-3 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                        active ? 'bg-primary/12' : 'hover:bg-secondary/60',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-semibold">{order.orderNumber}</span>
                        <span className="font-mono text-sm font-semibold tabular-nums">{formatNaira(order.totalNaira)}</span>
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <OrderStatusPill status={order.status} />
                        <PaymentPill status={order.paymentStatus} method={order.paymentMethod} />
                      </span>
                      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="truncate">
                          {order.tableLabel ? `Table ${order.tableLabel}` : order.guestName ?? ORDER_TYPE_LABELS[order.orderType]}
                          {order.staffName ? ` · ${order.staffName}` : ''}
                        </span>
                        <Elapsed iso={order.createdAt} />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <div>
          {!selectedId ? (
            <Card>
              <EmptyState
                icon={<ReceiptText className="size-6" aria-hidden="true" />}
                title="Pick an order"
                description="Select a ticket on the left to see the items, totals, station tickets and actions."
              />
            </Card>
          ) : !selected ? (
            <Card className="flex items-center gap-3">
              <Spinner />
              <span className="text-sm text-muted-foreground">Loading ticket…</span>
            </Card>
          ) : (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono text-xl font-semibold tracking-tight">{selected.orderNumber}</h2>
                    <OrderStatusPill status={selected.status} />
                    <PaymentPill status={selected.paymentStatus} method={selected.paymentMethod} />
                    {selected.source === 'offline' && <Pill tone="primary">Offline synced</Pill>}
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">
                    {ORDER_TYPE_LABELS[selected.orderType]}
                    {selected.tableLabel ? ` · Table ${selected.tableLabel}` : ''}
                    {selected.guestName ? ` · ${selected.guestName}` : ''}
                    {selected.guestPhone ? ` · ${selected.guestPhone}` : ''}
                    {selected.staffName ? ` · ${selected.staffName}` : ''} · {clockTime(selected.createdAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.paymentStatus === 'unpaid' && selected.status !== 'cancelled' && canPay && (
                    <Button size="sm" onClick={openPay}>
                      <CreditCard className="size-4" aria-hidden="true" /> Take payment
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={printReceipt}>
                    <Printer className="size-4" aria-hidden="true" /> Receipt
                  </Button>
                  {canVoid && selected.status !== 'cancelled' && selected.status !== 'completed' && (
                    <Button size="sm" variant="danger" onClick={() => setVoidOpen(true)}>
                      <Trash2 className="size-4" aria-hidden="true" /> Void
                    </Button>
                  )}
                  {canRefund && selected.paymentStatus === 'paid' && (selected.status === 'cancelled' || selected.status === 'completed') && (
                    <Button size="sm" variant="outline" onClick={() => { setRefundFundsReturned(false); setRefundOpen(true) }}>
                      <RotateCcw className="size-4" aria-hidden="true" /> Record refund
                    </Button>
                  )}
                </div>
              </div>

              {selected.notes && (
                <p className="mt-4 rounded-xl border border-border bg-background/40 px-3.5 py-2.5 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Order note:</span> {selected.notes}
                </p>
              )}

              <ul className="mt-4 divide-y divide-border">
                {selected.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        <span className="font-mono">{item.quantity}×</span> {item.name}
                      </p>
                      {item.options.length > 0 && (
                        <p className="text-xs text-muted-foreground">+ {item.options.map((option) => option.optionName).join(', ')}</p>
                      )}
                      {item.notes && <p className="text-xs text-muted-foreground italic">Note: {item.notes}</p>}
                      <p className="mt-0.5 text-[0.68rem] tracking-wide text-muted-foreground uppercase">
                        {STATION_LABELS[item.station]} · {FULFILLMENT_LABELS[item.fulfillment]}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm tabular-nums">{formatNaira(item.lineTotalNaira)}</span>
                  </li>
                ))}
              </ul>

              <dl className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="font-mono tabular-nums">{formatNaira(selected.subtotalNaira)}</dd>
                </div>
                {selected.discountNaira > 0 && (
                  <div className="flex justify-between text-primary">
                    <dt>Discount {selected.discountPercent ? `(${selected.discountPercent}%)` : ''}</dt>
                    <dd className="font-mono tabular-nums">-{formatNaira(selected.discountNaira)}</dd>
                  </div>
                )}
                {selected.serviceChargeNaira > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <dt>Service charge</dt>
                    <dd className="font-mono tabular-nums">{formatNaira(selected.serviceChargeNaira)}</dd>
                  </div>
                )}
                <div className="flex justify-between text-muted-foreground">
                  <dt>VAT (included)</dt>
                  <dd className="font-mono tabular-nums">{formatNaira(selected.vatNaira)}</dd>
                </div>
                {selected.tipNaira > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <dt>Tip</dt>
                    <dd className="font-mono tabular-nums">{formatNaira(selected.tipNaira)}</dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-border pt-2">
                  <dt className="font-semibold">Total</dt>
                  <dd className="font-mono text-xl font-semibold tabular-nums">{formatNaira(selected.totalNaira)}</dd>
                </div>
                {selected.paymentStatus === 'paid' && (
                  <div className="flex justify-between text-accent">
                    <dt>
                      Paid{selected.paymentMethod ? ` · ${PAYMENT_METHOD_LABELS[selected.paymentMethod]}` : ''}
                    </dt>
                    <dd className="font-mono tabular-nums">
                      {formatNaira(selected.amountPaidNaira)}
                      {selected.changeNaira > 0 ? ` (change ${formatNaira(selected.changeNaira)})` : ''}
                    </dd>
                  </div>
                )}
              </dl>

              {selected.tickets.length > 0 && (
                <div className="mt-5 border-t border-border pt-4">
                  <h3 className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">Station tickets</h3>
                  <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {selected.tickets.map((ticket) => (
                      <li key={ticket.id} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                        <span>
                          <span className="block font-mono text-sm font-semibold">{ticket.ticketNumber}</span>
                          <span className="block text-xs text-muted-foreground">
                            {STATION_LABELS[ticket.station]} · {ticket.requiresPrep ? 'To prep' : 'Ready-made'}
                          </span>
                        </span>
                        <TicketStatusPill status={ticket.status} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.events.length > 0 && (
                <ol className="mt-5 space-y-1.5 border-t border-border pt-4 text-xs text-muted-foreground">
                  {selected.events.slice(-6).map((event) => (
                    <li key={event.id} className="flex items-baseline gap-2">
                      <span className="font-mono">{clockTime(event.createdAt)}</span>
                      <span>{event.note || event.status}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={payOpen && selected !== null}
        onClose={() => setPayOpen(false)}
        title="Take payment"
        description={selected ? `${selected.orderNumber} · total ${formatNaira(selected.totalNaira)}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={busy || (payMethod === 'cash' && cashNumber < (selected?.totalNaira ?? 0))}
              onClick={() => void submitPayment()}
            >
              {busy ? 'Recording…' : 'Confirm payment'}
            </Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {enabledPaymentMethods.map((method) => (
                <button
                  key={method}
                  type="button"
                  aria-pressed={payMethod === method}
                  onClick={() => setPayMethod(method)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    payMethod === method ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-secondary',
                  )}
                >
                  {method === 'cash' ? <Banknote className="size-4" aria-hidden="true" /> : <CreditCard className="size-4" aria-hidden="true" />}
                  {PAYMENT_METHOD_LABELS[method]}
                </button>
              ))}
            </div>
            {payMethod === 'cash' && (
              <div>
                <Field label="Cash received">
                  <TextInput
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={cashReceived}
                    onChange={(event) => setCashReceived(event.target.value)}
                    className="h-12 font-mono text-lg"
                  />
                </Field>
                <div className="mt-3 flex items-center justify-between rounded-xl bg-secondary px-3.5 py-3 text-sm">
                  <span className="text-muted-foreground">Change due</span>
                  <span className={cn('font-mono text-lg font-semibold tabular-nums', changeDue > 0 ? 'text-accent' : 'text-muted-foreground')}>
                    {cashNumber >= selected.totalNaira ? formatNaira(changeDue) : 'Short by ' + formatNaira(selected.totalNaira - cashNumber)}
                  </span>
                </div>
              </div>
            )}
            {payMethod !== 'cash' && (
              <p className="rounded-xl border border-border bg-background/40 px-3.5 py-3 text-sm leading-relaxed text-muted-foreground">
                Confirm once the {PAYMENT_METHOD_LABELS[payMethod].toLowerCase()} has cleared.
              </p>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={voidOpen && selected !== null}
        onClose={() => setVoidOpen(false)}
        title="Void this order?"
        description={selected ? `${selected.orderNumber} will be cancelled and its station tickets closed.` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setVoidOpen(false)}>
              Keep order
            </Button>
            <Button variant="danger" disabled={busy || voidReason.trim().length < 3} onClick={() => void submitVoid()}>
              {busy ? 'Voiding…' : 'Void order'}
            </Button>
          </>
        }
      >
        <Field label="Reason (required)" hint="This reason is saved in the audit history.">
          <TextInput value={voidReason} onChange={(event) => setVoidReason(event.target.value)} maxLength={200} placeholder="e.g. guest changed their mind" />
        </Field>
        {selected?.paymentStatus === 'paid' && (
          <p className="rounded-xl border border-border bg-background/40 px-3 py-2 text-xs text-muted-foreground">
            Voiding does not issue a refund. Any money returned to the customer must be processed and recorded separately.
          </p>
        )}
      </Modal>

      <Modal
        open={refundOpen && selected !== null}
        onClose={() => { setRefundOpen(false); setRefundFundsReturned(false) }}
        title="Record completed refund"
        description={selected ? `Full refund · ${selected.orderNumber} · ${formatNaira(selected.totalNaira)}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => { setRefundOpen(false); setRefundFundsReturned(false) }}>Cancel</Button>
            <Button variant="danger" disabled={busy || refundReference.trim().length < 3 || refundReason.trim().length < 3 || !refundFundsReturned} onClick={() => void submitRefund()}>
              {busy ? 'Recording…' : 'Confirm refund record'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="rounded-xl border border-border bg-background/40 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
            Use this only after the customer has actually received the money back. This records the refund in the POS ledger; it does not send a bank transfer or reverse a card payment.
          </p>
          <Field label="Refund reference (required)" hint="Bank transfer reference, POS reversal reference, or cash payout voucher.">
            <TextInput value={refundReference} onChange={(event) => setRefundReference(event.target.value)} maxLength={120} placeholder="e.g. REF-2026-001" />
          </Field>
          <Field label="Reason (required)">
            <TextInput value={refundReason} onChange={(event) => setRefundReason(event.target.value)} maxLength={200} placeholder="Why was the customer refunded?" />
          </Field>
          <label className="flex items-start gap-2 rounded-xl border border-border p-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={refundFundsReturned} onChange={(event) => setRefundFundsReturned(event.target.checked)} />
            <span>I confirm the money has already been returned to the customer outside Klean POS.</span>
          </label>
        </div>
      </Modal>
    </div>
  )
}
