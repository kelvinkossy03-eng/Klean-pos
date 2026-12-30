'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { ArrowDownToLine, ArrowUpFromLine, Boxes, ClipboardCheck, Download, PackagePlus, Search, TriangleAlert } from 'lucide-react'
import { usePos } from '@/components/pos/app-context'
import { Button, Card, EmptyState, Field, Modal, Pill, SectionHeading, SelectInput, Spinner, TextInput } from '@/components/pos/ui'
import { formatNaira } from '@/lib/pos/format'
import { getBusinessMode, getItemBarcode } from '@/lib/pos/business'
import type { InventoryAdjustmentType, InventoryMovement, PosMenuItem } from '@/lib/pos/types'

type MovementFilter = 'all' | 'low' | 'out'

async function movementsFetcher(url: string): Promise<{ movements: InventoryMovement[] }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { movements?: InventoryMovement[]; error?: string }
  if (!response.ok || !data.movements) throw new Error(data.error ?? 'Could not load stock history.')
  return { movements: data.movements }
}

const MOVEMENT_LABELS: Record<string, string> = {
  receive: 'Stock received',
  remove: 'Stock removed',
  count: 'Physical count',
  sale: 'Sale',
  order_reservation: 'Stock reserved for order',
  sale_reversal: 'Sale reversed',
  adjustment: 'Stock adjustment',
}

function movementLabel(value: string): string {
  return MOVEMENT_LABELS[value] ?? value.replaceAll('_', ' ')
}

function dateLabel(value: string): string {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat('en-NG', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date)
}

function csvCell(value: string | number): string {
  const raw = String(value)
  const safe = /^[\\s]*[=+\\-@]/.test(raw) ? `'${raw}` : raw
  return `"${safe.replaceAll('"', '""')}"`
}

export function InventoryView() {
  const { catalog, adminPost, notify, refreshCatalog, openView } = usePos()
  const { data, error, mutate, isLoading } = useSWR<{ movements: InventoryMovement[] }>(
    '/api/pos/admin?resource=inventory',
    movementsFetcher,
    { refreshInterval: 20000 },
  )
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<MovementFilter>('all')
  const [target, setTarget] = useState<PosMenuItem | null>(null)
  const [movementType, setMovementType] = useState<InventoryAdjustmentType>('receive')
  const [quantity, setQuantity] = useState('1')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const items = catalog?.items ?? []
  const threshold = catalog?.settings.operations.lowStockThreshold ?? 5
  const mode = getBusinessMode(catalog?.settings.restaurant.businessType ?? 'restaurant')
  const trackedItems = useMemo(() => items.filter((item) => item.trackStock && item.stock !== null), [items])
  const lowItems = trackedItems.filter((item) => (item.stock ?? 0) > 0 && (item.stock ?? 0) <= threshold)
  const outItems = trackedItems.filter((item) => (item.stock ?? 0) <= 0)

  function exportStockCsv() {
    const rows = [
      ['Product', 'Barcode', 'Current stock', 'Low-stock threshold', 'Suggested top-up to threshold + 1'],
      ...trackedItems.map((item) => {
        const stock = item.stock ?? 0
        return [
          item.name,
          getItemBarcode(item.tags),
          stock,
          threshold,
          Math.max(0, threshold + 1 - stock),
        ]
      }),
    ]
    const csv = `\\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\\r\\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `klean-inventory-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return trackedItems.filter((item) => {
      const stock = item.stock ?? 0
      if (filter === 'low' && !(stock > 0 && stock <= threshold)) return false
      if (filter === 'out' && stock > 0) return false
      if (!query) return true
      return item.name.toLowerCase().includes(query)
        || getItemBarcode(item.tags).toLowerCase().includes(query)
        || item.tags.some((tag) => tag.toLowerCase().includes(query))
    })
  }, [trackedItems, filter, search, threshold])

  function openAdjustment(item: PosMenuItem, type: InventoryAdjustmentType = 'receive') {
    setTarget(item)
    setMovementType(type)
    setQuantity(type === 'count' ? String(item.stock ?? 0) : '1')
    setReason('')
  }

  async function submitAdjustment() {
    if (!target) return
    const amount = Number(quantity)
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 100_000 || (movementType !== 'count' && amount < 1)) {
      notify(movementType === 'count' ? 'Enter a valid physical stock count.' : 'Enter a whole-number quantity of at least one.', 'error')
      return
    }
    if (reason.trim().length < 3) {
      notify('Enter why this stock movement is being recorded.', 'error')
      return
    }

    setBusy(true)
    try {
      const result = await adminPost<{ result: { itemName: string; stockBefore: number; stockAfter: number; quantityDelta: number } }>(
        'inventory.stock.adjust',
        { itemId: target.id, movementType, quantity: amount, reason: reason.trim() },
      )
      const delta = result.result.quantityDelta
      notify(
        delta > 0
          ? `${result.result.itemName}: +${delta} units recorded. New stock: ${result.result.stockAfter}.`
          : `${result.result.itemName}: ${delta} units recorded. New stock: ${result.result.stockAfter}.`,
        'success',
      )
      setTarget(null)
      await Promise.all([refreshCatalog(), mutate()])
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : 'Could not update inventory.', 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!catalog) return null

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Stock control"
        title="Inventory"
        description={mode.hospitality
          ? 'Track ingredients, prepared items and other products that have a reliable stock count.'
          : 'Receive stock, record losses, count shelves and trace every stock change back to the staff member and reason.'}
        action={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={trackedItems.length === 0} onClick={exportStockCsv}>
              <Download className="size-4" aria-hidden="true" /> Export stock CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => openView('menu')}>
              <PackagePlus className="size-4" aria-hidden="true" /> Products
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Tracked products</p>
          <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{trackedItems.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">Products with stock control enabled</p>
        </Card>
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Restock threshold</p>
          <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{threshold}</p>
          <p className="mt-1 text-xs text-muted-foreground">Branch-wide low-stock alert level</p>
        </Card>
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Low stock</p>
          <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{lowItems.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">Above zero, at or below {threshold}</p>
        </Card>
        <Card>
          <p className="text-[0.68rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Out of stock</p>
          <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{outItems.length}</p>
          <p className="mt-1 text-xs text-muted-foreground">Tracked products with zero units</p>
        </Card>
      </div>

      {(lowItems.length > 0 || outItems.length > 0) && (
        <div className="flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">Stock needs attention</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {outItems.length} out of stock and {lowItems.length} low-stock products. Check supplier deliveries and physical counts before the next rush.
            </p>
          </div>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-tight">Stock by product</h2>
            <p className="mt-1 text-xs text-muted-foreground">Use Receive for deliveries, Remove for damage or loss, and Count after checking the shelf.</p>
          </div>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product or barcode…"
              aria-label="Search inventory by product or barcode"
              className="focus-frame h-11 w-full rounded-full border border-border bg-card pr-4 pl-10 text-sm outline-none placeholder:text-muted-foreground/70"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Inventory filters">
          {([
            ['all', `All tracked (${trackedItems.length})`],
            ['low', `Low stock (${lowItems.length})`],
            ['out', `Out of stock (${outItems.length})`],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={filter === value
                ? 'h-9 rounded-full border border-primary bg-primary px-4 text-xs font-semibold text-primary-foreground'
                : 'h-9 rounded-full border border-border bg-card px-4 text-xs font-semibold text-muted-foreground hover:text-foreground'}
            >
              {label}
            </button>
          ))}
        </div>

        {visibleItems.length === 0 ? (
          <EmptyState
            icon={<Boxes className="size-6" aria-hidden="true" />}
            title={trackedItems.length === 0 ? 'No products have stock tracking yet' : 'No products match this filter'}
            description={trackedItems.length === 0
              ? 'Open Products, edit an item and turn on Track stock. You can then receive stock and record physical counts here.'
              : 'Try another search or stock filter.'}
            action={trackedItems.length === 0 ? <Button onClick={() => openView('menu')}>Open products</Button> : undefined}
          />
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {visibleItems.map((item) => {
              const stock = item.stock ?? 0
              const low = stock > 0 && stock <= threshold
              const out = stock <= 0
              return (
                <li key={item.id}>
                  <Card className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{item.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {getItemBarcode(item.tags) ? `Barcode: ${getItemBarcode(item.tags)}` : 'No barcode assigned'}
                        </p>
                      </div>
                      <Pill tone={out ? 'danger' : low ? 'primary' : 'accent'}>{out ? 'Out of stock' : low ? 'Low stock' : 'In stock'}</Pill>
                    </div>
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground">On hand</p>
                        <p className="font-display text-3xl font-semibold tabular-nums">{stock.toLocaleString('en-NG')}</p>
                        <p className="text-xs text-muted-foreground">Selling price · {formatNaira(item.priceNaira)}</p>
                      </div>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button size="sm" variant="outline" onClick={() => openAdjustment(item, 'receive')}>
                          <ArrowDownToLine className="size-3.5" aria-hidden="true" /> Receive
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => openAdjustment(item, 'remove')}>
                          <ArrowUpFromLine className="size-3.5" aria-hidden="true" /> Remove
                        </Button>
                        <Button size="sm" onClick={() => openAdjustment(item, 'count')}>
                          <ClipboardCheck className="size-3.5" aria-hidden="true" /> Count
                        </Button>
                      </div>
                    </div>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight">Recent stock history</h2>
          <p className="mt-1 text-xs text-muted-foreground">Sales, reversals and manual stock adjustments recorded in this branch.</p>
        </div>
        {error && !data ? (
          <Card><p className="text-sm text-destructive">{error.message}</p></Card>
        ) : isLoading && !data ? (
          <Card className="flex items-center gap-3"><Spinner /><span className="text-sm text-muted-foreground">Loading stock history…</span></Card>
        ) : (data?.movements.length ?? 0) === 0 ? (
          <Card><p className="text-sm text-muted-foreground">No stock movements have been recorded yet.</p></Card>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <ul className="divide-y divide-border">
              {data!.movements.slice(0, 30).map((movement) => (
                <li key={movement.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{movement.itemName} · {movementLabel(movement.movementType)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {movement.actorName} · {dateLabel(movement.createdAt)}
                      {movement.reference ? ` · Order #${movement.reference}` : ''}
                    </p>
                    {movement.reason && <p className="mt-1 text-xs text-muted-foreground">{movement.reason}</p>}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={movement.quantityDelta > 0 ? 'font-mono text-sm font-semibold text-accent' : movement.quantityDelta < 0 ? 'font-mono text-sm font-semibold text-destructive' : 'font-mono text-sm font-semibold'}>
                      {movement.quantityDelta > 0 ? '+' : ''}{movement.quantityDelta}
                    </p>
                    <p className="mt-1 text-[0.68rem] text-muted-foreground">
                      {movement.stockBefore !== null && movement.stockAfter !== null
                        ? `${movement.stockBefore} → ${movement.stockAfter}`
                        : 'Stock changed'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Modal
        open={target !== null}
        onClose={() => !busy && setTarget(null)}
        title={target ? `Adjust ${target.name}` : 'Adjust stock'}
        description="Every adjustment is recorded with the staff member, reason and before/after quantity."
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={() => setTarget(null)}>Cancel</Button>
            <Button disabled={busy} onClick={() => void submitAdjustment()}>{busy ? 'Recording…' : 'Record movement'}</Button>
          </>
        }
      >
        {target && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border bg-background/50 px-3 py-2.5">
              <p className="text-xs text-muted-foreground">Current stock</p>
              <p className="font-display text-2xl font-semibold tabular-nums">{target.stock ?? 0}</p>
            </div>
            <Field label="Movement type">
              <SelectInput value={movementType} onChange={(event) => {
                const next = event.target.value as InventoryAdjustmentType
                setMovementType(next)
                setQuantity(next === 'count' ? String(target.stock ?? 0) : '1')
              }}>
                <option value="receive">Receive stock · add delivered units</option>
                <option value="remove">Remove stock · damage, loss or waste</option>
                <option value="count">Physical count · set actual quantity</option>
              </SelectInput>
            </Field>
            <Field label={movementType === 'count' ? 'Actual quantity on shelf' : 'Quantity'}>
              <TextInput type="number" min={movementType === 'count' ? 0 : 1} max={100000} value={quantity} onChange={(event) => setQuantity(event.target.value)} />
            </Field>
            <Field label="Reason / reference">
              <TextInput value={reason} onChange={(event) => setReason(event.target.value)} maxLength={240} placeholder={movementType === 'receive' ? 'e.g. Supplier delivery note 1042' : movementType === 'remove' ? 'e.g. Damaged during handling' : 'e.g. Weekly shelf count'} />
            </Field>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {movementType === 'receive'
                ? 'Receiving adds units to the recorded stock quantity.'
                : movementType === 'remove'
                  ? 'Removing stock reduces the on-hand quantity and cannot make stock negative.'
                  : 'A physical count replaces the recorded quantity with the number you actually counted.'}
            </p>
          </div>
        )}
      </Modal>
    </div>
  )
}
