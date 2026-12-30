'use client'

import { useEffect, useMemo, useState } from 'react'
import { Banknote, CreditCard, Minus, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react'
import { usePos, type StaffVerificationInput } from '@/components/pos/app-context'
import { Button, Card, Field, Modal, Pill, SelectInput, TextInput } from '@/components/pos/ui'
import { formatNaira } from '@/lib/pos/format'
import { buildReceiptPayload } from '@/lib/pos/payloads'
import { getBusinessMode, getItemBarcode } from '@/lib/pos/business'
import {
  FULFILLMENT_LABELS,
  PAYMENT_METHOD_LABELS,
  STATION_LABELS,
  type Fulfillment,
  type OrderType,
  type PaymentMethod,
  type PosMenuItem,
  type Station,
} from '@/lib/pos/types'
import { cn } from '@/lib/utils'

interface CartLine {
  key: string
  menuItemId: number
  name: string
  unitPriceNaira: number
  station: Station
  fulfillment: Fulfillment
  quantity: number
  optionIds: string[]
  optionNames: string[]
  notes: string
  plateNumber: number
}

const CART_KEY = 'idera-pos-draft-cart'

function loadDraft(branchId: number, salesDisplay = false): CartLine[] {
  if (typeof window === 'undefined') return []
  try {
    const storageKey = salesDisplay ? `${CART_KEY}:sales-display:branch:${branchId}` : `${CART_KEY}:branch:${branchId}`
    const raw = window.sessionStorage.getItem(storageKey)
    return raw ? (JSON.parse(raw) as CartLine[]) : []
  } catch {
    return []
  }
}

export function TerminalView({ salesDisplay = false }: { salesDisplay?: boolean }) {
  const { catalog, role, actualRole, session, submitOrder, notify, terminalTableId, online, printJob, refreshCatalog, openView } = usePos()
  const isManagement = actualRole === 'admin' || actualRole === 'director' || actualRole === 'manager'

  const [cart, setCart] = useState<CartLine[]>(() => loadDraft(session.branchId, salesDisplay))
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState<number | 'all'>('all')
  const [orderType, setOrderType] = useState<OrderType>('dine_in')
  const [tableId, setTableId] = useState<number | null>(null)
  const [guestName, setGuestName] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [guestCount, setGuestCount] = useState('')
  const [activePlate, setActivePlate] = useState(1)
  const [orderNotes, setOrderNotes] = useState('')
  const [discountPercent, setDiscountPercent] = useState('0')
  const [tipNaira, setTipNaira] = useState(0)
  const [activeItem, setActiveItem] = useState<PosMenuItem | null>(null)
  const [configQty, setConfigQty] = useState(1)
  const [configOptions, setConfigOptions] = useState<Record<string, string[]>>({})
  const [configNotes, setConfigNotes] = useState('')
  const [cartOpen, setCartOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash')
  const [cashReceived, setCashReceived] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [verifyOpen, setVerifyOpen] = useState(false)
  const [verificationMethod, setVerificationMethod] = useState<'nfc' | 'pin'>('nfc')
  const [nfcUid, setNfcUid] = useState('')
  const [staffCode, setStaffCode] = useState('')
  const [staffPin, setStaffPin] = useState('')
  const [pendingPayment, setPendingPayment] = useState<{ method: PaymentMethod; amountPaidNaira: number } | null>(null)
  const [salesDisplayClientId, setSalesDisplayClientId] = useState('')
  const [verifyingStaff, setVerifyingStaff] = useState(false)

  useEffect(() => {
    try {
      const storageKey = salesDisplay ? `${CART_KEY}:sales-display:branch:${session.branchId}` : `${CART_KEY}:branch:${session.branchId}`
      window.sessionStorage.setItem(storageKey, JSON.stringify(cart))
    } catch {
      // Ignore storage limits; the cart still lives in state.
    }
  }, [cart, session.branchId, salesDisplay])

  useEffect(() => {
    if (terminalTableId) {
      setTableId(terminalTableId)
      setOrderType('dine_in')
    }
  }, [terminalTableId])

  const settings = catalog?.settings
  const businessMode = settings ? getBusinessMode(settings.restaurant.businessType ?? 'restaurant') : getBusinessMode('restaurant')
  const tableMode = settings?.operation.tableMode ?? 'optional'
  const tableRequired = tableMode === 'required' || (tableMode !== 'disabled' && Boolean(settings?.service.requireTable))
  const enabledOrderTypes = useMemo(() => {
    if (!settings) return ['dine_in'] as OrderType[]
    const types: OrderType[] = []
    if (settings.service.orderTypes.dineIn) types.push('dine_in')
    if (settings.service.orderTypes.takeaway) types.push('takeaway')
    if (settings.service.orderTypes.delivery) types.push('delivery')
    return types.length > 0 ? types : (['dine_in'] as OrderType[])
  }, [settings])

  useEffect(() => {
    if (enabledOrderTypes.length > 0 && !enabledOrderTypes.includes(orderType)) {
      setOrderType(enabledOrderTypes[0])
    }
  }, [enabledOrderTypes, orderType])

  if (!catalog || !settings) return null

  const tables = catalog.tables.filter((table) => table.active)
  const categories = catalog.categories.filter((category) => category.active)
  const normalizedSearch = search.trim().toLowerCase()
  const visibleItems = catalog.items.filter((item) => {
    if (categoryId !== 'all' && item.categoryId !== categoryId) return false
    if (!normalizedSearch) return true
    return (
      item.name.toLowerCase().includes(normalizedSearch) ||
      getItemBarcode(item.tags).toLowerCase().includes(normalizedSearch) ||
      item.description.toLowerCase().includes(normalizedSearch) ||
      item.tags.some((tag) => tag.toLowerCase().includes(normalizedSearch))
    )
  })

  const offlineDiscountBlocked = !online && !settings.offline.allowOfflineDiscounts
  const maxDiscount = offlineDiscountBlocked
    ? 0
    : settings.money.allowDiscounts
      ? isManagement
        ? settings.money.maxManagerDiscountPercent
        : settings.money.maxWaiterDiscountPercent
      : 0
  const discountValue = Math.max(0, Math.min(Number(discountPercent) || 0, maxDiscount))

  const subtotal = cart.reduce((sum, line) => sum + line.unitPriceNaira * line.quantity, 0)
  const discountNaira = Math.round((subtotal * discountValue) / 100)
  const discounted = subtotal - discountNaira
  const vatNaira = settings.money.pricesIncludeVat
    ? Math.round(discounted - discounted / (1 + settings.money.vatPercent / 100))
    : Math.round((discounted * settings.money.vatPercent) / 100)
  const serviceApplies =
    settings.money.serviceChargePercent > 0 &&
    (settings.money.serviceChargeOn === 'all' || orderType === 'dine_in')
  const serviceNaira = serviceApplies ? Math.round((discounted * settings.money.serviceChargePercent) / 100) : 0
  const tip = settings.money.allowTips ? tipNaira : 0
  let totalNaira = settings.money.pricesIncludeVat ? discounted + serviceNaira + tip : discounted + vatNaira + serviceNaira + tip
  if (settings.money.roundToNearest > 0) {
    totalNaira = Math.round(totalNaira / settings.money.roundToNearest) * settings.money.roundToNearest
  }
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0)

  function openItem(item: PosMenuItem) {
    const needsDialog =
      item.options.length > 0 || settings?.operations.allowItemNotes || (businessMode.hospitality && item.fulfillment === 'made_to_order')
    if (!needsDialog) {
      addLine({
        menuItemId: item.id,
        name: item.name,
        unitPriceNaira: item.priceNaira,
        station: item.station,
        fulfillment: item.fulfillment,
        quantity: 1,
        optionIds: [],
        optionNames: [],
        notes: '',
        plateNumber: settings?.operation.platesEnabled ? activePlate : 1,
      })
      return
    }
    setActiveItem(item)
    setConfigQty(1)
    setConfigOptions({})
    setConfigNotes('')
  }

  function addLine(line: Omit<CartLine, 'key'>) {
    const key = `${line.plateNumber}|${line.menuItemId}|${[...line.optionIds].sort().join(',')}|${line.notes.trim().toLowerCase()}`
    setCart((current) => {
      const existing = current.find((entry) => entry.key === key)
      if (existing) {
        return current.map((entry) => (entry.key === key ? { ...entry, quantity: Math.min(99, entry.quantity + line.quantity) } : entry))
      }
      return [...current, { ...line, key }]
    })
  }

  function confirmItem() {
    if (!activeItem) return
    const chosenIds: string[] = []
    const chosenNames: string[] = []
    let delta = 0
    for (const group of activeItem.options) {
      const picks = configOptions[group.id] ?? []
      for (const option of group.options) {
        if (picks.includes(option.id)) {
          chosenIds.push(option.id)
          chosenNames.push(option.name)
          delta += option.priceDeltaNaira
        }
      }
    }
    addLine({
      menuItemId: activeItem.id,
      name: activeItem.name,
      unitPriceNaira: activeItem.priceNaira + delta,
      station: activeItem.station,
      fulfillment: activeItem.fulfillment,
      quantity: configQty,
      optionIds: chosenIds,
      optionNames: chosenNames,
      notes: configNotes.trim(),
      plateNumber: settings?.operation.platesEnabled ? activePlate : 1
    })
    setActiveItem(null)
  }

  function updateQuantity(key: string, delta: number) {
    setCart((current) =>
      current
        .map((line) => (line.key === key ? { ...line, quantity: Math.min(99, line.quantity + delta) } : line))
        .filter((line) => line.quantity > 0),
    )
  }

  function validateDraft(): string | null {
    if (cart.length === 0) return 'Add at least one item first.'
    if (!settings) return 'Menu is still loading.'
    if (orderType === 'dine_in' && tableRequired && !tableId) return 'Pick a table for this dine-in order.'
    if (orderType !== 'dine_in' && settings.service.requireGuestNameForTakeaway && !guestName.trim()) {
      return orderType === 'delivery' ? 'Enter the guest name for delivery.' : 'Enter the guest name for takeaway.'
    }
    const paidMethods = enabledPaymentMethods.length > 0
    if (payOpen && !paidMethods) return 'No payment methods are available right now.'
    return null
  }

  const enabledPaymentMethods: PaymentMethod[] = (['cash', 'transfer', 'pos_card'] as PaymentMethod[]).filter((method) => {
    const enabled =
      method === 'cash' ? settings.payments.methods.cash : method === 'transfer' ? settings.payments.methods.transfer : settings.payments.methods.posCard
    if (!enabled) return false
    if (!online) {
      if (!settings.offline.allowOfflinePayments) return false
      if (!settings.offline.offlinePaymentMethods.includes(method)) return false
    }
    return true
  })

  async function fireOrder(
    payment: { method: PaymentMethod; amountPaidNaira: number } | null,
    staffVerification?: StaffVerificationInput,
  ) {
    const problem = validateDraft()
    if (problem) {
      notify(problem, 'error')
      return
    }
    if (salesDisplay && !online) {
      notify('Sales Display needs an internet connection to verify the staff member before submitting this order.', 'error')
      return
    }
    if (salesDisplay && !staffVerification) {
      setPendingPayment(payment)
      setSalesDisplayClientId((current) => current || (typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`))
      setVerifyOpen(true)
      return
    }
    setSubmitting(true)
    const catalogRefSettings = catalog?.settings
    if (!catalogRefSettings) {
      setSubmitting(false)
      return
    }
    try {
      const result = await submitOrder({
        orderType,
        tableId: orderType === 'dine_in' ? tableId : null,
        guestName: orderType === 'dine_in' ? guestName.trim() || null : guestName.trim() || null,
        guestPhone: guestPhone.trim() || null,
        guestCount: guestCount ? Math.max(1, Number(guestCount) || 1) : null,
        notes: orderNotes.trim(),
        items: cart.map((line) => ({
          menuItemId: line.menuItemId,
          quantity: line.quantity,
          optionIds: line.optionIds,
          notes: line.notes,
          plateNumber: line.plateNumber,
        })),
        discountPercent: discountValue,
        tipNaira: tip,
        payment,
      }, staffVerification)
      if (!result.ok) {
        notify(result.error ?? 'The order could not be sent.', 'error')
        return
      }
      if (result.queued) {
        notify(`Offline — saved as ${result.orderNumber}. It syncs automatically when the network returns.`, 'info')
      } else {
        notify(`Order ${result.orderNumber ?? ''} fired to kitchen & bar.`, 'success')
      }
      if (payment && result.order && catalogRefSettings.receipts.printReceiptAfterPayment) {
        printJob(buildReceiptPayload(result.order, catalogRefSettings))
      } else if (payment && result.order) {
        notify('Payment recorded.', 'success')
      }
      setCart([])
      setOrderNotes('')
      setDiscountPercent('0')
      setTipNaira(0)
      setGuestName('')
      setGuestPhone('')
      setGuestCount('')
      setActivePlate(1)
      setPayOpen(false)
      setCartOpen(false)
      setVerifyOpen(false)
      setPendingPayment(null)
      setSalesDisplayClientId('')
      setNfcUid('')
      setStaffCode('')
      setStaffPin('')
      void refreshCatalog()
    } finally {
      setSubmitting(false)
    }
  }

  const canCollectPayment =
    isManagement ||
    settings.operation.paymentCollection === 'mixed' ||
    (settings.operation.paymentCollection === 'waiter' && actualRole === 'waiter') ||
    (settings.operation.paymentCollection === 'cashier' && actualRole === 'cashier')

  function openPayment() {
    if (!canCollectPayment) {
      notify(settings!.operation.paymentCollection === 'cashier'
        ? 'This restaurant requires the cashier to collect payment.'
        : 'This restaurant assigns payment collection to waiters.', 'error')
      return
    }
    const problem = validateDraft()
    if (problem) {
      notify(problem, 'error')
      return
    }
    const method = enabledPaymentMethods[0]
    if (!method) {
      notify('No payment methods are enabled in settings.', 'error')
      return
    }
    setPayMethod(method)
    setCashReceived(String(totalNaira))
    setPayOpen(true)
  }

  const cashNumber = Math.floor(Number(cashReceived) || 0)
  const changeDue = Math.max(0, cashNumber - totalNaira)
  const canTakePayment = payMethod !== 'cash' || cashNumber >= totalNaira

  const cartPanel = (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">{businessMode.hospitality ? 'Order type' : 'Sale type'}</p>
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {enabledOrderTypes.map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={orderType === type}
              onClick={() => setOrderType(type)}
              className={cn(
                'h-10 rounded-xl border text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                orderType === type ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-secondary',
              )}
            >
              {type === 'dine_in' ? 'Dine in' : type === 'takeaway' ? 'Takeaway' : 'Delivery'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {orderType === 'dine_in' && tableMode !== 'disabled' ? (
          <Field label={tableRequired ? 'Table' : 'Table (optional)'}>
            <SelectInput value={tableId ?? ''} onChange={(event) => setTableId(event.target.value ? Number(event.target.value) : null)}>
              <option value="">{tableRequired ? 'Select table' : 'No table / walk-in'}</option>
              {tables.map((table) => (
                <option key={table.id} value={table.id}>
                  {table.label} · {table.zone}
                </option>
              ))}
            </SelectInput>
          </Field>
        ) : orderType === 'dine_in' ? (
          <Field label="Guest name (optional)">
            <TextInput value={guestName} onChange={(event) => setGuestName(event.target.value)} maxLength={80} placeholder="Walk-in guest" />
          </Field>
        ) : (
          <Field label="Guest name">
            <TextInput value={guestName} onChange={(event) => setGuestName(event.target.value)} maxLength={80} placeholder="Walk-in guest" />
          </Field>
        )}
        <Field label="Guests / phone">
          {orderType === 'dine_in' ? (
            <TextInput
              type="number"
              min={1}
              max={40}
              inputMode="numeric"
              value={guestCount}
              onChange={(event) => setGuestCount(event.target.value)}
              placeholder="2"
            />
          ) : (
            <TextInput
              type="tel"
              inputMode="tel"
              value={guestPhone}
              onChange={(event) => setGuestPhone(event.target.value)}
              maxLength={32}
              placeholder="0801 234 5678"
            />
          )}
        </Field>
      </div>

      {cart.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center">
          <ShoppingBag className="mx-auto size-5 text-primary" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium">Nothing on this ticket yet</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Tap items on the menu to build the order.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {cart.filter((line) => orderType !== 'dine_in' || !settings.operation.platesEnabled || line.plateNumber === activePlate).map((line) => (
            <li key={line.key} className="py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{line.name}</p>
                  {orderType === 'dine_in' && settings.operation.platesEnabled && <p className="text-[11px] font-semibold text-primary">Plate {line.plateNumber}</p>}
                  {line.optionNames.length > 0 && (
                    <p className="text-xs text-muted-foreground">+ {line.optionNames.join(', ')}</p>
                  )}
                  {line.notes && <p className="text-xs text-muted-foreground italic">Note: {line.notes}</p>}
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span>{formatNaira(line.unitPriceNaira)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{STATION_LABELS[line.station]}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => updateQuantity(line.key, -1)}
                    aria-label={`Reduce ${line.name}`}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Minus className="size-3.5" aria-hidden="true" />
                  </button>
                  <span className="w-6 text-center font-mono text-sm font-semibold tabular-nums">{line.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(line.key, 1)}
                    aria-label={`Add one more ${line.name}`}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setCart((current) => current.filter((entry) => entry.key !== line.key))}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" /> Remove
                </button>
                <span className="font-mono text-sm font-semibold tabular-nums">{formatNaira(line.unitPriceNaira * line.quantity)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 border-t border-border pt-3">
        <Field label={businessMode.hospitality ? 'Kitchen / bar note' : 'Sale note'}>
          <TextInput value={orderNotes} onChange={(event) => setOrderNotes(event.target.value)} maxLength={500} placeholder="e.g. serve drinks first" />
        </Field>

        {maxDiscount > 0 && (
          <Field label={`Discount (max ${maxDiscount}%)`}>
            <TextInput
              type="number"
              min={0}
              max={maxDiscount}
              inputMode="numeric"
              value={discountPercent}
              onChange={(event) => setDiscountPercent(event.target.value)}
            />
          </Field>
        )}

        {settings.money.allowTips && (
          <div>
            <p className="text-sm font-medium">Tip</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {settings.money.tipPresets.map((preset) => {
                const amount = Math.round((discounted * preset) / 100)
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={tipNaira === amount && amount > 0}
                    onClick={() => setTipNaira((current) => (current === amount ? 0 : amount))}
                    className={cn(
                      'h-9 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      tipNaira === amount && amount > 0 ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-secondary',
                    )}
                  >
                    {preset}% · {formatNaira(amount)}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="font-mono tabular-nums">{formatNaira(subtotal)}</dd>
          </div>
          {discountNaira > 0 && (
            <div className="flex justify-between text-primary">
              <dt>Discount ({discountValue}%)</dt>
              <dd className="font-mono tabular-nums">-{formatNaira(discountNaira)}</dd>
            </div>
          )}
          {serviceNaira > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <dt>Service {settings.money.serviceChargePercent}%</dt>
              <dd className="font-mono tabular-nums">{formatNaira(serviceNaira)}</dd>
            </div>
          )}
          <div className="flex justify-between text-muted-foreground">
            <dt>VAT {settings.money.vatPercent}%{settings.money.pricesIncludeVat ? ' (included)' : ''}</dt>
            <dd className="font-mono tabular-nums">{formatNaira(vatNaira)}</dd>
          </div>
          <div className="flex items-baseline justify-between border-t border-border pt-2">
            <dt className="font-semibold">Total</dt>
            <dd className="font-mono text-xl font-semibold tabular-nums">{formatNaira(totalNaira)}</dd>
          </div>
        </dl>

        <div className="grid gap-2">
          {canCollectPayment && (
            <Button size="lg" onClick={openPayment} disabled={cart.length === 0 || submitting}>
              <CreditCard className="size-4" aria-hidden="true" />
              Charge {cart.length > 0 ? formatNaira(totalNaira) : ''}
            </Button>
          )}
          {((settings.payments.allowPayLater && !settings.service.requirePaymentBeforeFire) || isManagement) && (
            <Button size="lg" variant="outline" onClick={() => void fireOrder(null)} disabled={cart.length === 0 || submitting}>
              {submitting ? (businessMode.hospitality ? 'Sending…' : 'Saving…') : businessMode.hospitality ? 'Fire order · pay later' : 'Save sale · pay later'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{salesDisplay ? businessMode.quickSaleLabel : businessMode.checkoutLabel}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {salesDisplay
              ? 'Build the order here. The staff member confirms with an NFC card and PIN, or staff code and PIN.'
              : <>{businessMode.hospitality ? 'Taking orders' : 'Processing sales'} as {role === actualRole ? '' : `${role} view · `}{session.user.name}. {online ? 'Connected' : 'Offline — saved sales queue on this device.'}</>}
          </p>
        </div>
        {salesDisplay && (
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={online ? 'accent' : 'danger'}>{online ? 'Ready for orders' : 'Offline · confirmation paused'}</Pill>
            <Button variant="outline" onClick={() => openView('terminal')}>Exit Sales Display</Button>
          </div>
        )}
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={businessMode.hospitality ? 'Search the menu…' : 'Scan barcode or search products…'}
            aria-label={businessMode.hospitality ? 'Search the menu' : 'Scan barcode or search products'}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || businessMode.hospitality) return
              const scanned = catalog.items.find((item) => getItemBarcode(item.tags).toLowerCase() === normalizedSearch)
              if (scanned && scanned.available && !(scanned.trackStock && (scanned.stock ?? 0) <= 0)) {
                event.preventDefault()
                openItem(scanned)
                setSearch('')
              }
            }}
            className="focus-frame h-11 w-full rounded-full border border-border bg-card pr-4 pl-10 text-sm outline-none placeholder:text-muted-foreground/70"
          />
        </div>
      </div>

      {businessMode.hospitality && orderType === 'dine_in' && settings.operation.platesEnabled && (
        <section aria-label="Guest plates" className="rounded-2xl border border-primary/30 bg-primary/5 p-3 sm:p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Guest plates</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Tap a plate to switch guests. New food goes to the selected plate.</p>
            </div>
            <button
              type="button"
              onClick={() => setActivePlate(Math.min(40, Math.max(1, ...cart.map((line) => line.plateNumber), activePlate) + 1))}
              disabled={Math.max(1, ...cart.map((line) => line.plateNumber), activePlate) >= 40}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              <Plus className="size-4" aria-hidden="true" />
              Add plate
            </button>
          </div>
          <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar" role="group" aria-label="Switch guest plate">
            {Array.from({ length: Math.max(1, ...cart.map((line) => line.plateNumber), activePlate) }, (_, index) => index + 1).map((plate) => {
              const count = cart.filter((line) => line.plateNumber === plate).reduce((sum, line) => sum + line.quantity, 0)
              return (
                <button
                  key={plate}
                  type="button"
                  onClick={() => setActivePlate(plate)}
                  aria-pressed={activePlate === plate}
                  className={cn(
                    'flex h-12 min-w-[88px] shrink-0 flex-col items-center justify-center rounded-xl border px-3 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    activePlate === plate
                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                      : 'border-border bg-card text-foreground hover:border-primary/50',
                  )}
                >
                  <span>Plate {plate}</span>
                  <span className={cn('text-[10px] font-medium', activePlate === plate ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                    {count} item{count === 1 ? '' : 's'}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:px-0">
        <button
          type="button"
          onClick={() => setCategoryId('all')}
          aria-pressed={categoryId === 'all'}
          className={cn(
            'h-9 shrink-0 rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            categoryId === 'all' ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
          )}
        >
          All items
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() => setCategoryId(category.id)}
            aria-pressed={categoryId === category.id}
            className={cn(
              'h-9 shrink-0 rounded-full border px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              categoryId === category.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
            )}
          >
            {category.name}
          </button>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-label="Menu items">
          {visibleItems.length === 0 ? (
            <Card>
              <p className="py-6 text-center text-sm text-muted-foreground">Nothing matches that search.</p>
            </Card>
          ) : (
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {visibleItems.map((item) => {
                const category = categories.find((entry) => entry.id === item.categoryId)
                const soldOut = item.trackStock && (item.stock ?? 0) <= 0
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!item.available || soldOut}
                      onClick={() => openItem(item)}
                      className="flex h-full w-full flex-col justify-between gap-2 rounded-2xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-45"
                    >
                      <span className="min-w-0">
                        <span className="block text-[0.65rem] tracking-[0.12em] text-muted-foreground uppercase">
                          {category?.name ?? 'Menu'}
                        </span>
                        <span className="mt-0.5 block text-sm leading-snug font-semibold">{item.name}</span>
                      </span>
                      <span className="flex items-end justify-between gap-1">
                        <span className="font-mono text-sm font-semibold tabular-nums">{formatNaira(item.priceNaira)}</span>
                        <span className="flex flex-col items-end gap-1">
                          {businessMode.hospitality && <span className="rounded-full bg-secondary px-2 py-0.5 text-[0.62rem] font-semibold text-muted-foreground">
                            {STATION_LABELS[item.station]}
                          </span>}
                          {!item.available ? (
                            <span className="text-[0.62rem] font-semibold text-destructive">Unavailable</span>
                          ) : soldOut ? (
                            <span className="text-[0.62rem] font-semibold text-destructive">Sold out</span>
                          ) : businessMode.hospitality && item.fulfillment === 'ready' ? (
                            <span className="text-[0.62rem] font-semibold text-accent">Ready-made</span>
                          ) : item.trackStock && settings.operations.showStockCounts ? (
                            <span className="text-[0.62rem] font-semibold text-primary">{item.stock} left</span>
                          ) : null}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <aside aria-label="Current order" className="hidden lg:block">
          <div className="sticky top-24">
            <Card>
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold tracking-tight">Current order</h2>
                <Pill tone={itemCount > 0 ? 'primary' : 'muted'}>{itemCount} item{itemCount === 1 ? '' : 's'}</Pill>
              </div>
              {cartPanel}
            </Card>
          </div>
        </aside>
      </div>

      {cart.length > 0 && (
        <div className="sticky bottom-20 z-10 lg:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-card px-4 py-3.5 text-left shadow-xl shadow-black/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="flex items-center gap-2.5">
              <span className="relative inline-flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <ShoppingBag className="size-4" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-sm font-semibold">
                  {itemCount} item{itemCount === 1 ? '' : 's'} on this order
                </span>
                <span className="block text-xs text-muted-foreground">Tap to review & charge</span>
              </span>
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums">{formatNaira(totalNaira)}</span>
          </button>
        </div>
      )}

      <Modal open={cartOpen} onClose={() => setCartOpen(false)} title="Current order" description={`${itemCount} item${itemCount === 1 ? '' : 's'} · ${formatNaira(totalNaira)}`}>
        {cartPanel}
      </Modal>

      <Modal
        open={activeItem !== null}
        onClose={() => setActiveItem(null)}
        title={activeItem?.name ?? 'Add item'}
        description={activeItem ? `${formatNaira(activeItem.priceNaira)} · ${STATION_LABELS[activeItem.station]} · ${FULFILLMENT_LABELS[activeItem.fulfillment]}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setActiveItem(null)}>
              Cancel
            </Button>
            <Button onClick={confirmItem}>Add to order</Button>
          </>
        }
      >
        {activeItem && (
          <div className="space-y-4">
            {activeItem.description && <p className="text-sm leading-relaxed text-muted-foreground">{activeItem.description}</p>}
            {activeItem.options.map((group) => {
              const picked = configOptions[group.id] ?? []
              return (
                <fieldset key={group.id}>
                  <legend className="text-sm font-medium">
                    {group.name}
                    <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                      {group.required ? 'Required' : 'Optional'} · choose up to {group.maxSelect}
                    </span>
                  </legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {group.options.map((option) => {
                      const active = picked.includes(option.id)
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setConfigOptions((current) => {
                              const existing = current[group.id] ?? []
                              if (existing.includes(option.id)) {
                                return { ...current, [group.id]: existing.filter((id) => id !== option.id) }
                              }
                              const next = group.maxSelect === 1 ? [option.id] : [...existing, option.id].slice(-group.maxSelect)
                              return { ...current, [group.id]: next }
                            })
                          }
                          className={cn(
                            'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                            active ? 'border-primary bg-primary/15 text-primary' : 'border-border hover:bg-secondary',
                          )}
                        >
                          <span>{option.name}</span>
                          {option.priceDeltaNaira > 0 && (
                            <span className="font-mono text-xs tabular-nums">+{formatNaira(option.priceDeltaNaira)}</span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )
            })}

            {settings.operations.allowItemNotes && (
              <Field label="Item note">
                <TextInput
                  value={configNotes}
                  onChange={(event) => setConfigNotes(event.target.value)}
                  maxLength={240}
                  placeholder="e.g. no pepper, extra dodo"
                />
              </Field>
            )}

            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3.5 py-3">
              <span className="text-sm font-medium">Quantity</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfigQty((value) => Math.max(1, value - 1))}
                  aria-label="Reduce quantity"
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-border hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <span className="w-8 text-center font-mono text-base font-semibold tabular-nums">{configQty}</span>
                <button
                  type="button"
                  onClick={() => setConfigQty((value) => Math.min(99, value + 1))}
                  aria-label="Increase quantity"
                  className="inline-flex size-9 items-center justify-center rounded-lg border border-border hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={salesDisplay && verifyOpen}
        onClose={() => {
          setVerifyOpen(false)
          setPendingPayment(null)
          setSalesDisplayClientId('')
        }}
        title="Confirm the staff member"
        description="This order will be recorded under the staff member who verifies it."
        footer={
          <>
            <Button
              variant="outline"
              disabled={verifyingStaff || submitting}
              onClick={() => {
                setVerifyOpen(false)
                setPendingPayment(null)
                setSalesDisplayClientId('')
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={verifyingStaff || submitting || !/^\d{4,6}$/.test(staffPin.trim()) ||
                (verificationMethod === 'nfc' ? nfcUid.trim().replace(/[^0-9a-f]/gi, '').length < 4 : !staffCode.trim())}
              onClick={() => {
                const identity: StaffVerificationInput = verificationMethod === 'nfc'
                  ? { method: 'nfc', uid: nfcUid, pin: staffPin, clientId: salesDisplayClientId }
                  : { method: 'pin', staffCode, pin: staffPin, clientId: salesDisplayClientId }
                setVerifyingStaff(true)
                void fireOrder(pendingPayment, identity).finally(() => setVerifyingStaff(false))
              }}
            >
              {verifyingStaff || submitting ? 'Verifying…' : 'Verify & submit order'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-secondary/60 p-1">
            <button
              type="button"
              aria-pressed={verificationMethod === 'nfc'}
              onClick={() => setVerificationMethod('nfc')}
              className={cn('h-10 rounded-lg text-sm font-semibold transition-colors', verificationMethod === 'nfc' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
            >
              NFC card
            </button>
            <button
              type="button"
              aria-pressed={verificationMethod === 'pin'}
              onClick={() => setVerificationMethod('pin')}
              className={cn('h-10 rounded-lg text-sm font-semibold transition-colors', verificationMethod === 'pin' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground')}
            >
              Staff PIN
            </button>
          </div>
          {verificationMethod === 'nfc' ? (
            <Field label="NFC card UID">
              <TextInput
                value={nfcUid}
                onChange={(event) => setNfcUid(event.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 32))}
                maxLength={32}
                placeholder="Tap card on the connected reader"
              />
              <p className="mt-1 text-xs text-muted-foreground">The card UID is checked together with the staff PIN.</p>
            </Field>
          ) : (
            <Field label="Staff code">
              <TextInput
                value={staffCode}
                onChange={(event) => setStaffCode(event.target.value.toUpperCase().slice(0, 32))}
                maxLength={32}
                placeholder="Enter staff code"
              />
            </Field>
          )}
          <Field label="Staff PIN">
            <TextInput
              type="password"
              inputMode="numeric"
              value={staffPin}
              onChange={(event) => setStaffPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
              maxLength={6}
              placeholder="4–6 digit PIN"
            />
          </Field>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Staff login is not changed. This only confirms who is responsible for this order; the Sales Display stays open after the order is sent.
          </p>
        </div>
      </Modal>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Take payment"
        description={`${itemCount} item${itemCount === 1 ? '' : 's'} · total ${formatNaira(totalNaira)}`}
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)}>
              Back
            </Button>
            <Button
              disabled={!canTakePayment || submitting}
              onClick={() =>
                void fireOrder({
                  method: payMethod,
                  amountPaidNaira: payMethod === 'cash' ? cashNumber : totalNaira,
                })
              }
            >
              {submitting ? 'Recording…' : payMethod === 'cash' ? `Confirm · change ${formatNaira(changeDue)}` : `Confirm ${PAYMENT_METHOD_LABELS[payMethod]}`}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium">Payment method</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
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
            {!online && (
              <p className="mt-2 text-xs text-muted-foreground">
                Offline: only {settings.offline.offlinePaymentMethods.map((method) => PAYMENT_METHOD_LABELS[method]).join(' and ') || 'queued'} payments are accepted.
              </p>
            )}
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
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[totalNaira, Math.ceil(totalNaira / 1000) * 1000, Math.ceil((totalNaira + 1) / 5000) * 5000, Math.ceil((totalNaira + 1) / 10000) * 10000]
                  .filter((amount, index, list) => amount >= totalNaira && list.indexOf(amount) === index)
                  .map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setCashReceived(String(amount))}
                      className="h-9 rounded-full border border-border px-3 font-mono text-xs font-semibold transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {formatNaira(amount)}
                    </button>
                  ))}
              </div>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-secondary px-3.5 py-3 text-sm">
                <span className="text-muted-foreground">Change due</span>
                <span className={cn('font-mono text-lg font-semibold tabular-nums', changeDue > 0 ? 'text-accent' : 'text-muted-foreground')}>
                  {cashNumber >= totalNaira ? formatNaira(changeDue) : 'Short by ' + formatNaira(totalNaira - cashNumber)}
                </span>
              </div>
            </div>
          )}

          {payMethod !== 'cash' && (
            <p className="rounded-xl border border-border bg-background/40 px-3.5 py-3 text-sm leading-relaxed text-muted-foreground">
              Confirm once the {PAYMENT_METHOD_LABELS[payMethod].toLowerCase()} has cleared. The order fires to kitchen &amp; bar straight away.
            </p>
          )}
        </div>
      </Modal>
    </div>
  )
}
