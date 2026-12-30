import { randomInt } from 'node:crypto'
import { posPool } from '@/lib/pos/db'
import { BadRequestError } from '@/lib/pos/http'
import { getPosSettings } from '@/lib/pos/settings'
import {
  FLOOR_ROLES,
  MANAGEMENT_ROLES,
  PAYMENT_METHOD_LABELS,
  TICKET_ACTIONS,
  type Fulfillment,
  type OrderStatus,
  type OrderType,
  type PaymentMethod,
  type PaymentStatus,
  type PosOrder,
  type PosOrderEvent,
  type PosOrderItem,
  type PosOrderTicket,
  type PosSettings,
  type PrintJobStatus,
  type PrintJobType,
  type PrintPayload,
  type SelectedOption,
  type StaffRole,
  type Station,
  type TicketStatus,
} from '@/lib/pos/types'

export interface OrderItemInput {
  menuItemId: number
  quantity: number
  optionIds?: string[]
  notes?: string
  plateNumber?: number
}

export interface PaymentInput {
  method: PaymentMethod
  amountPaidNaira: number
}

export interface CreateOrderInput {
  clientId: string
  orderType: OrderType
  tableId?: number | null
  guestName?: string | null
  guestPhone?: string | null
  guestCount?: number | null
  notes?: string
  items: OrderItemInput[]
  discountPercent?: number
  tipNaira?: number
  payment?: PaymentInput | null
  source: 'pos' | 'offline' | 'online'
  deviceId?: number | null
  offlineCreatedAt?: string | null
  orderNumber?: string | null
}

export interface Actor {
  userId: string
  name: string
  role: StaffRole
}

type Db = Pick<typeof posPool, 'query'>

interface OrderRow {
  id: number
  restaurant_id: number
  branch_id: number
  order_number: string
  client_id: string
  channel: string
  order_type: OrderType
  table_id: number | null
  table_label: string | null
  guest_name: string | null
  guest_phone: string | null
  guest_count: number | null
  staff_user_id: string | null
  staff_name: string | null
  status: OrderStatus
  payment_status: PaymentStatus
  payment_method: PaymentMethod | null
  subtotal_naira: number
  discount_naira: number
  discount_percent: number
  vat_naira: number
  service_charge_naira: number
  tip_naira: number
  total_naira: number
  amount_paid_naira: number
  change_naira: number
  notes: string
  source: string
  offline_created_at: Date | null
  device_id: number | null
  created_at: Date
  updated_at: Date
  fired_at: Date | null
  paid_at: Date | null
  served_at: Date | null
  completed_at: Date | null
  cancelled_at: Date | null
}

interface ItemRow {
  id: number
  order_id: number
  menu_item_id: number | null
  name: string
  station: Station
  fulfillment: Fulfillment
  unit_price_naira: number
  quantity: number
  options: SelectedOption[]
  notes: string
  line_total_naira: number
  prep_minutes: number
  sort_order: number
  plate_number: number
}

interface TicketRow {
  id: number
  order_id: number
  station: Station
  ticket_number: string
  status: TicketStatus
  requires_prep: boolean
  printed_at: Date | null
  started_at: Date | null
  ready_at: Date | null
  served_at: Date | null
  created_at: Date
}

interface EventRow {
  id: number
  status: string
  note: string
  created_at: Date
}

interface PrintJobRow {
  id: number
  order_id: number
  ticket_id: number | null
  station: Station | 'cashier'
  job_type: PrintJobType
  status: PrintJobStatus
  copies: number
  paper_width: number
  payload: PrintPayload
  created_at: Date
  printed_at: Date | null
}

const iso = (value: Date | null): string | null => (value ? value.toISOString() : null)

function mapOrder(row: OrderRow, items: PosOrderItem[], tickets: PosOrderTicket[], events: PosOrderEvent[]): PosOrder {
  return {
    id: row.id,
    orderNumber: row.order_number,
    clientId: row.client_id,
    channel: row.channel,
    orderType: row.order_type,
    tableId: row.table_id,
    tableLabel: row.table_label,
    guestName: row.guest_name,
    guestPhone: row.guest_phone,
    guestCount: row.guest_count,
    staffUserId: row.staff_user_id,
    staffName: row.staff_name,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method,
    subtotalNaira: row.subtotal_naira,
    discountNaira: row.discount_naira,
    discountPercent: row.discount_percent,
    vatNaira: row.vat_naira,
    serviceChargeNaira: row.service_charge_naira,
    tipNaira: row.tip_naira,
    totalNaira: row.total_naira,
    amountPaidNaira: row.amount_paid_naira,
    changeNaira: row.change_naira,
    notes: row.notes,
    source: row.source,
    offlineCreatedAt: iso(row.offline_created_at),
    deviceId: row.device_id,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    firedAt: iso(row.fired_at),
    paidAt: iso(row.paid_at),
    servedAt: iso(row.served_at),
    completedAt: iso(row.completed_at),
    cancelledAt: iso(row.cancelled_at),
    items,
    tickets,
    events,
  }
}

function mapItem(row: ItemRow): PosOrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    menuItemId: row.menu_item_id,
    name: row.name,
    station: row.station,
    fulfillment: row.fulfillment,
    unitPriceNaira: row.unit_price_naira,
    quantity: row.quantity,
    options: row.options ?? [],
    notes: row.notes,
    lineTotalNaira: row.line_total_naira,
    prepMinutes: row.prep_minutes,
    sortOrder: row.sort_order,
    plateNumber: row.plate_number ?? 1,
  }
}

function mapTicket(row: TicketRow): PosOrderTicket {
  return {
    id: row.id,
    orderId: row.order_id,
    station: row.station,
    ticketNumber: row.ticket_number,
    status: row.status,
    requiresPrep: row.requires_prep,
    printedAt: iso(row.printed_at),
    startedAt: iso(row.started_at),
    readyAt: iso(row.ready_at),
    servedAt: iso(row.served_at),
    createdAt: row.created_at.toISOString(),
  }
}

function mapEvent(row: EventRow): PosOrderEvent {
  return { id: row.id, status: row.status, note: row.note, createdAt: row.created_at.toISOString() }
}

async function hydrateOrders(db: Db, rows: OrderRow[], includeEvents = false): Promise<PosOrder[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)
  const [itemsResult, ticketsResult, eventsResult] = await Promise.all([
    db.query<ItemRow>('SELECT * FROM pos_order_items WHERE order_id = ANY($1::int[]) ORDER BY sort_order, id', [ids]),
    db.query<TicketRow>('SELECT * FROM pos_order_tickets WHERE order_id = ANY($1::int[]) ORDER BY id', [ids]),
    includeEvents
      ? db.query<EventRow>(
          'SELECT id, status, note, created_at FROM pos_order_events WHERE order_id = ANY($1::int[]) ORDER BY id',
          [ids],
        )
      : Promise.resolve({ rows: [] as EventRow[] }),
  ])

  const itemsByOrder = new Map<number, PosOrderItem[]>()
  for (const row of itemsResult.rows) {
    const list = itemsByOrder.get(row.order_id) ?? []
    list.push(mapItem(row))
    itemsByOrder.set(row.order_id, list)
  }
  const ticketsByOrder = new Map<number, PosOrderTicket[]>()
  for (const row of ticketsResult.rows) {
    const list = ticketsByOrder.get(row.order_id) ?? []
    list.push(mapTicket(row))
    ticketsByOrder.set(row.order_id, list)
  }
  const eventsByOrder = new Map<number, PosOrderEvent[]>()
  for (const row of eventsResult.rows) {
    // events table has no order_id selected above; handled separately
    void row
  }
  void eventsByOrder

  return rows.map((row) => mapOrder(row, itemsByOrder.get(row.id) ?? [], ticketsByOrder.get(row.id) ?? [], []))
}

export async function getOrderById(orderId: number): Promise<PosOrder | null> {
  const orderResult = await posPool.query<OrderRow>('SELECT * FROM pos_orders WHERE id = $1 LIMIT 1', [orderId])
  const row = orderResult.rows[0]
  if (!row) return null
  const [order] = await hydrateOrders(posPool, [row])
  const events = await posPool.query<EventRow & { order_id: number }>(
    'SELECT id, order_id, status, note, created_at FROM pos_order_events WHERE order_id = $1 ORDER BY id',
    [orderId],
  )
  return { ...order, events: events.rows.map(mapEvent) }
}

export async function getOrderByClientId(
  clientId: string,
  scope?: { restaurantId: number; branchId: number },
): Promise<PosOrder | null> {
  const result = scope
    ? await posPool.query<OrderRow>(
        'SELECT * FROM pos_orders WHERE client_id = $1 AND restaurant_id = $2 AND branch_id = $3 LIMIT 1',
        [clientId, scope.restaurantId, scope.branchId],
      )
    : await posPool.query<OrderRow>('SELECT * FROM pos_orders WHERE client_id = $1 LIMIT 1', [clientId])
  const row = result.rows[0]
  if (!row) return null
  const [order] = await hydrateOrders(posPool, [row])
  return order
}

export async function listOrders(options: { scope?: 'active' | 'today' | 'all'; limit?: number } = {}): Promise<PosOrder[]> {
  const limit = Math.min(options.limit ?? 100, 200)
  const scope = options.scope ?? 'active'
  let where = "status NOT IN ('completed', 'cancelled')"
  if (scope === 'today') {
    where = "created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')"
  } else if (scope === 'all') {
    where = 'true'
  }
  const result = await posPool.query<OrderRow>(
    `SELECT * FROM pos_orders WHERE ${where} ORDER BY created_at DESC LIMIT $1`,
    [limit],
  )
  return hydrateOrders(posPool, result.rows)
}

export async function listStationOrders(station: Station, includeDone = true): Promise<PosOrder[]> {
  const doneWindow = includeDone ? "OR (t.status IN ('ready','served') AND t.created_at > now() - interval '90 minutes')" : ''
  const result = await posPool.query<OrderRow>(
    `SELECT o.* FROM pos_orders o
      WHERE o.status NOT IN ('completed', 'cancelled')
        AND EXISTS (
          SELECT 1 FROM pos_order_tickets t
           WHERE t.order_id = o.id AND t.station = $1 AND (t.status IN ('queued','preparing') ${doneWindow})
        )
      ORDER BY o.created_at ASC
      LIMIT 80`,
    [station],
  )
  const orders = await hydrateOrders(posPool, result.rows)
  return orders.map((order) => ({
    ...order,
    items: order.items.filter((item) => item.station === station),
    tickets: order.tickets.filter((ticket) => ticket.station === station),
  }))
}

async function nextSequence(db: Db, name: 'pos_order_number_seq' | 'pos_ticket_number_seq'): Promise<number> {
  try {
    const result = await db.query<{ nextval: string }>(`SELECT nextval('${name}') AS nextval`)
    const value = Number(result.rows[0]?.nextval)
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Sequence ${name} returned an invalid value.`)
    return value
  } catch (error) {
    // Older installations may not have the optional display-number sequences.
    // Keep checkout available with a high-entropy fallback instead of failing every sale.
    if ((error as { code?: string }).code !== '42P01') throw error
    return randomInt(100_000_000, 1_000_000_000)
  }
}

function buildOrderNumber(prefix: string, seq: number): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((value) => value.type === type)?.value ?? '00'
  const stamp = `${part('year')}${part('month')}${part('day')}`
  return `${prefix}-${stamp}-${String(seq).padStart(3, '0')}`
}

function buildTicketNumber(station: Station, seq: number): string {
  return `${station === 'kitchen' ? 'K' : 'B'}-${String(seq).padStart(3, '0')}`
}

function buildKotPayload(args: {
  settings: PosSettings
  orderNumber: string
  orderType: OrderType
  tableLabel: string | null
  guestName: string | null
  staffName: string | null
  createdAt: string
  ticketNumber: string
  stationLabel: string
  paperWidth: 58 | 80
  items: { quantity: number; name: string; plateNumber?: number; options: string[]; notes: string }[]
  footer: string
}): PrintPayload {
  return {
    paperWidth: args.paperWidth,
    restaurantName: args.settings.restaurant.name,
    branch: args.settings.restaurant.branch,
    address: args.settings.restaurant.address,
    phone: args.settings.restaurant.phone,
    orderNumber: args.orderNumber,
    stationLabel: args.stationLabel,
    orderTypeLabel: args.orderType === 'dine_in' ? 'DINE IN' : args.orderType === 'takeaway' ? 'TAKEAWAY' : 'DELIVERY',
    tableLabel: args.tableLabel,
    guestName: args.guestName,
    staffName: args.staffName,
    createdAt: args.createdAt,
    items: args.items,
    footer: args.footer,
    ticketNumber: args.ticketNumber,
  }
}

function buildReceiptPayload(order: PosOrder, settings: PosSettings): PrintPayload {
  return {
    paperWidth: settings.receipts.paperWidth,
    restaurantName: settings.restaurant.name,
    branch: settings.restaurant.branch,
    address: settings.restaurant.address,
    phone: settings.restaurant.phone,
    orderNumber: order.orderNumber,
    stationLabel: 'Receipt',
    orderTypeLabel: order.orderType === 'dine_in' ? 'DINE IN' : order.orderType === 'takeaway' ? 'TAKEAWAY' : 'DELIVERY',
    tableLabel: order.tableLabel,
    guestName: order.guestName,
    staffName: settings.receipts.showStaffName ? order.staffName : null,
    createdAt: new Date().toISOString(),
    items: order.items.map((item) => ({
      quantity: item.quantity,
      name: item.name,
      plateNumber: item.plateNumber,
      options: item.options.map((option) => `${option.groupName}: ${option.optionName}`),
      notes: item.notes,
    })),
    subtotalNaira: order.subtotalNaira,
    discountNaira: order.discountNaira,
    vatNaira: settings.receipts.showVatLine ? order.vatNaira : 0,
    serviceChargeNaira: order.serviceChargeNaira,
    tipNaira: order.tipNaira,
    totalNaira: order.totalNaira,
    paymentMethod: order.paymentMethod ? PAYMENT_METHOD_LABELS[order.paymentMethod] : null,
    paymentStatus: order.paymentStatus,
    amountPaidNaira: order.amountPaidNaira,
    changeNaira: order.changeNaira,
    footer: settings.restaurant.receiptFooter,
  }
}

interface MenuItemRow {
  id: number
  name: string
  price_naira: number
  station: Station
  fulfillment: Fulfillment
  prep_minutes: number
  available: boolean
  track_stock: boolean
  stock: number | null
  options: { id: string; name: string; required: boolean; maxSelect: number; options: { id: string; name: string; priceDeltaNaira: number }[] }[]
}

export async function createOrder(input: CreateOrderInput, actor: Actor): Promise<PosOrder> {
  if (!input.items?.length) throw new BadRequestError('Add at least one item to the order.')

  const existing = await getOrderByClientId(input.clientId)
  if (existing) return existing

  const settings = await getPosSettings()

  if (!settings.service.acceptOrders && input.source === 'online') {
    throw new BadRequestError(settings.service.pauseMessage)
  }

  if (input.payment && settings.operation.paymentCollection === 'cashier' && actor.role === 'waiter') {
    throw new BadRequestError('This restaurant requires the cashier to collect customer payments.')
  }
  if (input.payment && settings.operation.paymentCollection === 'waiter' && actor.role === 'cashier') {
    throw new BadRequestError('This restaurant allows waiters to collect customer payments.')
  }

  const role: StaffRole = actor.role
  const isManagement = MANAGEMENT_ROLES.includes(role)
  const discountPercent = Math.max(0, Math.min(input.discountPercent ?? 0, 100))
  if (discountPercent > 0) {
    if (!settings.money.allowDiscounts) throw new BadRequestError('Discounts are disabled for this restaurant.')
    if (input.source === 'offline' && !settings.offline.allowOfflineDiscounts) {
      throw new BadRequestError('Discounts are disabled while offline.')
    }
    const maxPercent = isManagement ? settings.money.maxManagerDiscountPercent : settings.money.maxWaiterDiscountPercent
    if (discountPercent > maxPercent) {
      throw new BadRequestError(`Discounts are capped at ${maxPercent}% for your role.`)
    }
  }
  if (!['dine_in', 'takeaway', 'delivery'].includes(input.orderType)) {
    throw new BadRequestError('Choose a valid order type.')
  }
  if (input.items.length > 60) throw new BadRequestError('This order has too many lines.')

  const client = await posPool.connect()
  try {
    await client.query('BEGIN')
    const tenantResult = await client.query<{ id: number; restaurant_id: number }>(
      `SELECT id, restaurant_id FROM pos_branches
        WHERE id = NULLIF(current_setting('app.branch_id', true), '')::bigint
          AND status = 'active'
        LIMIT 1`,
    )
    const tenant = tenantResult.rows[0]
    if (!tenant) throw new BadRequestError('An active restaurant branch is required to create orders.')

    const menuIds = Array.from(new Set(input.items.map((item) => item.menuItemId)))
    const menuResult = await client.query<MenuItemRow>(
      'SELECT id, name, price_naira, station, fulfillment, prep_minutes, available, track_stock, stock, options FROM pos_menu_items WHERE id = ANY($1::int[])',
      [menuIds],
    )
    const menuById = new Map(menuResult.rows.map((row) => [row.id, row]))

    let tableLabel: string | null = null
    const tableMode = settings.operation.tableMode
    const selectedTableId = tableMode === 'disabled' ? null : input.tableId
    const tableRequired = tableMode === 'required' || (tableMode !== 'disabled' && settings.service.requireTable)
    if (selectedTableId) {
      const tableResult = await client.query<{ label: string }>('SELECT label FROM pos_tables WHERE id = $1', [selectedTableId])
      if (!tableResult.rows[0]) throw new BadRequestError('That table no longer exists.')
      tableLabel = tableResult.rows[0].label
    } else if (input.orderType === 'dine_in' && tableRequired) {
      throw new BadRequestError('Select a table for dine-in orders.')
    }

    let sortOrder = 0
    const lines = input.items.map((item) => {
      const menuItem = menuById.get(item.menuItemId)
      if (!menuItem) throw new BadRequestError('One of the items is no longer on the menu.')
      if (!menuItem.available) throw new BadRequestError(`${menuItem.name} is currently unavailable.`)
      const quantity = Math.floor(item.quantity)
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        throw new BadRequestError(`Invalid quantity for ${menuItem.name}.`)
      }
      const selected: SelectedOption[] = []
      const optionIds = item.optionIds ?? []
      const configuredOptionIds = new Set((menuItem.options ?? []).flatMap((group) => group.options.map((option) => option.id)))
      if (
        new Set(optionIds).size !== optionIds.length ||
        optionIds.some((optionId) => !configuredOptionIds.has(optionId))
      ) {
        throw new BadRequestError(`One or more selected options are invalid for ${menuItem.name}.`)
      }
      for (const group of menuItem.options ?? []) {
        const chosen = group.options.filter((option) => optionIds.includes(option.id))
        if (chosen.length > group.maxSelect) {
          throw new BadRequestError(`Choose up to ${group.maxSelect} option(s) for ${menuItem.name}.`)
        }
        if (group.required && chosen.length === 0) {
          throw new BadRequestError(`Choose ${group.name} for ${menuItem.name}.`)
        }
        for (const option of chosen) {
          selected.push({
            groupId: group.id,
            groupName: group.name,
            optionId: option.id,
            optionName: option.name,
            priceDeltaNaira: option.priceDeltaNaira,
          })
        }
      }
      const unitPrice = menuItem.price_naira + selected.reduce((sum, option) => sum + option.priceDeltaNaira, 0)
      return {
        menuItemId: menuItem.id,
        name: menuItem.name,
        station: menuItem.station,
        fulfillment: menuItem.fulfillment,
        prepMinutes:
          menuItem.fulfillment === 'made_to_order'
            ? menuItem.prep_minutes || settings.service.defaultPrepMinutes
            : 0,
        unitPriceNaira: unitPrice,
        quantity,
        options: selected,
        notes: (item.notes ?? '').slice(0, 240),
        plateNumber: settings.operation.platesEnabled ? Math.max(1, Math.min(40, Math.floor(item.plateNumber ?? 1))) : 1,
        lineTotalNaira: unitPrice * quantity,
        sortOrder: ++sortOrder,
      }
    })

    // Reserve tracked inventory with a conditional update inside the order transaction.
    // The database condition prevents concurrent tills from overselling the same stock.
    const stockDemand = new Map<number, number>()
    const stockMovementItems: { menuItemId: number; itemName: string; quantity: number; quantityDelta: number; stockBefore: number; stockAfter: number; movementType: 'order_reservation' }[] = []
    for (const line of lines) {
      const menuItem = menuById.get(line.menuItemId)
      if (menuItem?.track_stock) {
        stockDemand.set(line.menuItemId, (stockDemand.get(line.menuItemId) ?? 0) + line.quantity)
      }
    }
    for (const [menuItemId, quantity] of stockDemand) {
      const reserved = await client.query<{ id: number; stock: number; stock_before: number }>(
        `UPDATE pos_menu_items
            SET stock = stock - $1, updated_at = now()
          WHERE id = $2 AND track_stock = true AND stock IS NOT NULL AND stock >= $1
          RETURNING id, stock, stock + $1 AS stock_before`,
        [quantity, menuItemId],
      )
      if (!reserved.rowCount) {
        const item = menuById.get(menuItemId)
        throw new BadRequestError(`Not enough stock for ${item?.name ?? 'one of the selected items'}.`)
      }
      const item = menuById.get(menuItemId)
      const stockBefore = Number(reserved.rows[0].stock_before)
      const stockAfter = Number(reserved.rows[0].stock)
      stockMovementItems.push({
        menuItemId,
        itemName: item?.name ?? 'Product',
        quantity,
        quantityDelta: stockAfter - stockBefore,
        stockBefore,
        stockAfter,
        movementType: 'order_reservation',
      })
    }

    const subtotal = lines.reduce((sum, line) => sum + line.lineTotalNaira, 0)
    const discount = Math.round((subtotal * discountPercent) / 100)
    const discounted = subtotal - discount
    const vatPercent = settings.money.vatPercent
    const vat = settings.money.pricesIncludeVat
      ? Math.round(discounted - discounted / (1 + vatPercent / 100))
      : Math.round((discounted * vatPercent) / 100)
    const serviceApplies =
      settings.money.serviceChargePercent > 0 &&
      (settings.money.serviceChargeOn === 'all' || input.orderType === 'dine_in')
    const service = serviceApplies ? Math.round((discounted * settings.money.serviceChargePercent) / 100) : 0
    const tip = settings.money.allowTips ? Math.max(0, Math.min(Math.round(input.tipNaira ?? 0), 1_000_000)) : 0
    let total = settings.money.pricesIncludeVat ? discounted + service + tip : discounted + vat + service + tip
    if (settings.money.roundToNearest > 0) {
      total = Math.round(total / settings.money.roundToNearest) * settings.money.roundToNearest
    }

    let paymentStatus: PaymentStatus = 'unpaid'
    let paymentMethod: PaymentMethod | null = null
    let amountPaid = 0
    let change = 0
    if (input.payment) {
      const method = input.payment.method
      const allowed =
        method === 'cash'
          ? settings.payments.methods.cash
          : method === 'transfer'
            ? settings.payments.methods.transfer
            : method === 'pos_card'
              ? settings.payments.methods.posCard
              : false
      if (!allowed) throw new BadRequestError('That payment method is disabled.')
      if (input.source === 'offline') {
        if (!settings.offline.allowOfflinePayments || !settings.offline.offlinePaymentMethods.includes(method)) {
          throw new BadRequestError('That payment method is not allowed while offline.')
        }
      }
      if (method === 'cash') {
        const paid = Math.floor(input.payment.amountPaidNaira)
        if (!Number.isFinite(paid) || paid < total) throw new BadRequestError('Cash received is less than the total.')
        amountPaid = paid
        change = paid - total
      } else {
        amountPaid = total
        change = 0
      }
      paymentStatus = 'paid'
      paymentMethod = method
    } else {
      const payLaterAllowed = settings.payments.allowPayLater && !settings.service.requirePaymentBeforeFire
      if (!payLaterAllowed && !isManagement) {
        throw new BadRequestError('Payment is required before firing this order.')
      }
    }

    const orderNumber = await (async () => {
      if (input.orderNumber && /^[A-Z0-9-]{4,24}$/i.test(input.orderNumber)) {
        const candidate = input.orderNumber.toUpperCase()
        const clash = await client.query('SELECT 1 FROM pos_orders WHERE upper(order_number) = $1', [candidate])
        if (!clash.rowCount) return candidate
      }
      const prefix = settings.restaurant.orderPrefix || 'POS'
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = buildOrderNumber(prefix, await nextSequence(client, 'pos_order_number_seq'))
        const clash = await client.query('SELECT 1 FROM pos_orders WHERE upper(order_number) = $1', [candidate])
        if (!clash.rowCount) return candidate
      }
      throw new BadRequestError('Could not allocate a unique order number. Please try again.')
    })()

    // Group lines by station to decide ticket readiness and print routing.
    const stationLines = new Map<Station, typeof lines>()
    for (const line of lines) {
      const list = stationLines.get(line.station) ?? []
      list.push(line)
      stationLines.set(line.station, list)
    }

    const hasPrep = lines.some((line) => line.fulfillment === 'made_to_order')
    const initialStatus: OrderStatus = hasPrep ? 'preparing' : 'ready'
    const now = new Date()

    const orderResult = await client.query<OrderRow>(
      `INSERT INTO pos_orders
        (restaurant_id, branch_id, order_number, client_id, channel, order_type, table_id, table_label, guest_name, guest_phone, guest_count,
         staff_user_id, staff_name, status, payment_status, payment_method, subtotal_naira, discount_naira,
         discount_percent, vat_naira, service_charge_naira, tip_naira, total_naira, amount_paid_naira, change_naira,
         notes, source, offline_created_at, device_id, created_at, updated_at, fired_at, paid_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$30,$30,$31)
       RETURNING *`,
      [
        tenant.restaurant_id,
        tenant.id,
        orderNumber,
        input.clientId,
        input.orderType === 'dine_in' ? 'pos' : input.orderType,
        input.orderType,
        selectedTableId ?? null,
        tableLabel,
        input.guestName?.trim() || null,
        input.guestPhone?.trim() || null,
        input.guestCount ?? null,
        actor.userId,
        actor.name,
        initialStatus,
        paymentStatus,
        paymentMethod,
        subtotal,
        discount,
        discountPercent,
        vat,
        service,
        tip,
        total,
        amountPaid,
        change,
        (input.notes ?? '').slice(0, 500),
        input.source,
        input.offlineCreatedAt ? new Date(input.offlineCreatedAt) : null,
        input.deviceId ?? null,
        now,
        paymentStatus === 'paid' ? now : null,
      ],
    )
    const orderRow = orderResult.rows[0]

    if (stockDemand.size > 0) {
      const reservation = await client.query(
        `INSERT INTO pos_audit_log
         (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata)
         SELECT b.restaurant_id, b.id, $1, $2, 'inventory.stock_reserved', 'order', $3, $4::jsonb
           FROM pos_branches b
          WHERE b.id = NULLIF(current_setting('app.branch_id', true), '')::bigint
         RETURNING id`,
        [
          actor.userId,
          actor.name,
          String(orderRow.id),
          JSON.stringify({ items: stockMovementItems }),
        ],
      )
      if (!reservation.rowCount) throw new BadRequestError('Could not record the inventory reservation.')
    }

    for (const line of lines) {
      await client.query(
        `INSERT INTO pos_order_items
          (order_id, menu_item_id, name, station, fulfillment, unit_price_naira, quantity, options, notes, line_total_naira, prep_minutes, sort_order, plate_number)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13)`,
        [
          orderRow.id,
          line.menuItemId,
          line.name,
          line.station,
          line.fulfillment,
          line.unitPriceNaira,
          line.quantity,
          JSON.stringify(line.options),
          line.notes,
          line.lineTotalNaira,
          line.prepMinutes,
          line.sortOrder,
          line.plateNumber,
        ],
      )
    }

    const createdTickets: { ticket: TicketRow; station: Station; printPayload: PrintPayload }[] = []
    for (const [station, stationItems] of stationLines) {
      const requiresPrep = stationItems.some((line) => line.fulfillment === 'made_to_order')
      const ticketStatus: TicketStatus = requiresPrep ? 'queued' : 'ready'
      const ticketNumber = await (async () => {
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const candidate = buildTicketNumber(station, await nextSequence(client, 'pos_ticket_number_seq'))
          const clash = await client.query(
            `SELECT 1 FROM pos_order_tickets t
              JOIN pos_orders o ON o.id = t.order_id
             WHERE t.ticket_number = $1 AND o.restaurant_id = $2 AND o.branch_id = $3
             LIMIT 1`,
            [candidate, tenant.restaurant_id, tenant.id],
          )
          if (!clash.rowCount) return candidate
        }
        throw new BadRequestError('Could not allocate a unique kitchen/bar ticket number. Please try again.')
      })()
      const ticketResult = await client.query<TicketRow>(
        `INSERT INTO pos_order_tickets (order_id, station, ticket_number, status, requires_prep, created_at, ready_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [orderRow.id, station, ticketNumber, ticketStatus, requiresPrep, now, requiresPrep ? null : now],
      )
      const ticket = ticketResult.rows[0]
      const stationConfig = settings.stations[station]
      const payload = buildKotPayload({
        settings,
        paperWidth: stationConfig.paperWidth,
        orderNumber: orderRow.order_number,
        orderType: input.orderType,
        tableLabel,
        guestName: orderRow.guest_name,
        staffName: actor.name,
        createdAt: now.toISOString(),
        ticketNumber,
        stationLabel: station === 'kitchen' ? 'KITCHEN' : 'BAR',
        items: stationItems.map((line) => ({
          quantity: line.quantity,
          name: line.name,
          plateNumber: line.plateNumber,
          options: line.options.map((option) => option.optionName),
          notes: line.notes,
        })),
        footer: settings.restaurant.kotFooter,
      })
      createdTickets.push({ ticket, station, printPayload: payload })
      if (stationConfig.enabled && (stationConfig.mode === 'printer' || stationConfig.mode === 'both' || stationConfig.autoPrint)) {
        await client.query(
          `INSERT INTO pos_print_jobs (order_id, ticket_id, station, job_type, status, copies, paper_width, payload, created_at)
           VALUES ($1,$2,$3,'kot','pending',$4,$5,$6::jsonb,$7)`,
          [orderRow.id, ticket.id, station, Math.max(1, stationConfig.copies || 1), stationConfig.paperWidth || 80, JSON.stringify(payload), now],
        )
      }
    }

    await client.query('INSERT INTO pos_order_events (order_id, status, note, created_at) VALUES ($1,$2,$3,$4)', [
      orderRow.id,
      'created',
      input.source === 'offline' ? 'Order created offline and synced' : `Order created (${input.orderType.replace('_', ' ')})`,
      now,
    ])
    if (paymentStatus === 'paid' && paymentMethod) {
      await client.query(
        `INSERT INTO pos_order_payments
         (restaurant_id, branch_id, order_id, method, amount_naira, tendered_naira, change_given_naira, status, idempotency_key, recorded_by_user_id, recorded_by_name, source, notes, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'captured',$8,$9,$10,$11,$12,$13)
         ON CONFLICT (branch_id, idempotency_key) DO NOTHING`,
        [
          tenant.restaurant_id,
          tenant.id,
          orderRow.id,
          paymentMethod,
          total,
          amountPaid,
          change,
          `order-${input.clientId}`,
          actor.userId,
          actor.name,
          input.source,
          amountPaid > total ? `Cash tendered: ${amountPaid}; change: ${change}` : '',
          now,
        ],
      )
    }
    if (paymentStatus === 'paid') {
      await client.query('INSERT INTO pos_order_events (order_id, status, note, created_at) VALUES ($1,$2,$3,$4)', [
        orderRow.id,
        'paid',
        `Paid with ${PAYMENT_METHOD_LABELS[paymentMethod as PaymentMethod]}`,
        now,
      ])
    }

    await client.query('COMMIT')
    const order = await getOrderById(orderRow.id)
    if (!order) throw new BadRequestError('Order was created but could not be loaded.')
    return order
  } catch (error) {
    await client.query('ROLLBACK')
    if (error instanceof BadRequestError) throw error
    // A concurrent duplicate sync can hit the unique clientId index — return the existing order.
    if ((error as { code?: string }).code === '23505') {
      const existingOrder = await getOrderByClientId(input.clientId)
      if (existingOrder) return existingOrder
    }
    throw error
  } finally {
    client.release()
  }
}

async function recomputeOrderStatus(db: Db, orderId: number): Promise<void> {
  const orderResult = await db.query<OrderRow>('SELECT * FROM pos_orders WHERE id = $1 FOR UPDATE', [orderId])
  const order = orderResult.rows[0]
  if (!order || order.status === 'cancelled') return

  const ticketResult = await db.query<TicketRow>('SELECT * FROM pos_order_tickets WHERE order_id = $1', [orderId])
  const active = ticketResult.rows.filter((ticket) => ticket.status !== 'cancelled')
  const now = new Date()
  let nextStatus: OrderStatus = order.status
  let servedAt = order.served_at
  let completedAt = order.completed_at

  if (active.length > 0 && active.every((ticket) => ticket.status === 'served')) {
    servedAt = servedAt ?? now
    if (order.payment_status === 'paid') {
      nextStatus = 'completed'
      completedAt = completedAt ?? now
    } else {
      nextStatus = 'served'
    }
  } else if (active.length > 0 && active.every((ticket) => ticket.status === 'ready' || ticket.status === 'served')) {
    nextStatus = 'ready'
  } else {
    nextStatus = 'preparing'
  }

  await db.query(
    'UPDATE pos_orders SET status = $1, served_at = $2, completed_at = $3, updated_at = $4 WHERE id = $5',
    [nextStatus, servedAt, completedAt, now, orderId],
  )
  if (nextStatus !== order.status) {
    await db.query('INSERT INTO pos_order_events (order_id, status, note, created_at) VALUES ($1,$2,$3,$4)', [
      orderId,
      nextStatus,
      `Order marked ${nextStatus.replace('_', ' ')}`,
      now,
    ])
  }
}

export type TicketAction = 'prepare' | 'ready' | 'serve' | 'reprint'

export async function applyTicketAction(ticketId: number, action: TicketAction, actor: Actor): Promise<PosOrder> {
  const settings = await getPosSettings()
  const client = await posPool.connect()
  let orderId = 0
  try {
    await client.query('BEGIN')
    const ticketResult = await client.query<TicketRow>(
      'SELECT * FROM pos_order_tickets WHERE id = $1 FOR UPDATE',
      [ticketId],
    )
    const ticket = ticketResult.rows[0]
    if (!ticket) throw new BadRequestError('Ticket not found.')
    orderId = ticket.order_id

    if (action !== 'reprint') {
      const allowed = TICKET_ACTIONS[actor.role] ?? []
      if (!allowed.includes(action)) throw new BadRequestError('You cannot perform that action on this ticket.')
    } else if (!MANAGEMENT_ROLES.includes(actor.role) && actor.role !== ticket.station) {
      throw new BadRequestError('Only management or the matching station team can reprint this ticket.')
    }

    const printerOnly = settings.stations[ticket.station].mode === 'printer'
    if (printerOnly && action !== 'reprint') {
      const allowedManualAction =
        (action === 'serve' && actor.role === 'waiter') ||
        (action === 'ready' && MANAGEMENT_ROLES.includes(actor.role)) ||
        (action === 'serve' && MANAGEMENT_ROLES.includes(actor.role))
      if (!allowedManualAction) {
        throw new BadRequestError('This station is printer-only. Kitchen status changes are managed by a supervisor or waiter after the printed ticket is completed.')
      }
    }

    const now = new Date()
    if (action === 'reprint') {
      const orderResult = await client.query<OrderRow>(
        'SELECT * FROM pos_orders WHERE id = $1 LIMIT 1',
        [ticket.order_id],
      )
      const orderRow = orderResult.rows[0]
      if (!orderRow) throw new BadRequestError('Order not found.')
      const [order] = await hydrateOrders(client as unknown as Db, [orderRow])
      const stationItems = order.items.filter((item) => item.station === ticket.station)
      const stationLabel = ticket.station === 'kitchen' ? 'KITCHEN' : 'BAR'
      const payload = buildKotPayload({
        settings,
        paperWidth: settings.stations[ticket.station].paperWidth,
        orderNumber: order.orderNumber,
        orderType: order.orderType,
        tableLabel: order.tableLabel,
        guestName: order.guestName,
        staffName: order.staffName,
        createdAt: order.createdAt,
        ticketNumber: ticket.ticket_number,
        stationLabel,
        items: stationItems.map((item) => ({
          quantity: item.quantity,
          name: item.name,
          plateNumber: item.plateNumber,
          options: item.options.map((option) => option.optionName),
          notes: item.notes,
        })),
        footer: settings.restaurant.kotFooter,
      })
      const stationConfig = settings.stations[ticket.station]
      await client.query(
        `INSERT INTO pos_print_jobs (order_id, ticket_id, station, job_type, status, copies, paper_width, payload, created_at)
         VALUES ($1,$2,$3,'kot','pending',$4,$5,$6::jsonb,$7)`,
        [order.id, ticket.id, ticket.station, Math.max(1, stationConfig.copies || 1), stationConfig.paperWidth || 80, JSON.stringify(payload), now],
      )
      await client.query(
        'INSERT INTO pos_order_events (order_id, status, note, created_at) VALUES ($1,$2,$3,$4)',
        [order.id, 'reprint', `${stationLabel} ticket ${ticket.ticket_number} re-sent to printer by ${actor.name}`, now],
      )
    } else {
      if (action === 'prepare') {
        if (ticket.status !== 'queued') throw new BadRequestError('This ticket has already been started.')
        await client.query(
          "UPDATE pos_order_tickets SET status = 'preparing', started_at = $1 WHERE id = $2",
          [now, ticketId],
        )
      } else if (action === 'ready') {
        if (!['queued', 'preparing'].includes(ticket.status)) throw new BadRequestError('This ticket is already ready.')
        await client.query(
          "UPDATE pos_order_tickets SET status = 'ready', started_at = COALESCE(started_at, $1), ready_at = $1 WHERE id = $2",
          [now, ticketId],
        )
      } else if (action === 'serve') {
        if (!['ready', 'queued', 'preparing'].includes(ticket.status)) throw new BadRequestError('This ticket has already been served.')
        await client.query(
          "UPDATE pos_order_tickets SET status = 'served', started_at = COALESCE(started_at, $1), ready_at = COALESCE(ready_at, $1), served_at = $1 WHERE id = $2",
          [now, ticketId],
        )
      }

      await client.query(
        'INSERT INTO pos_order_events (order_id, status, note, created_at) VALUES ($1,$2,$3,$4)',
        [
          ticket.order_id,
          `ticket_${action}`,
          `${ticket.station === 'kitchen' ? 'Kitchen' : 'Bar'} ticket ${ticket.ticket_number} — ${action} by ${actor.name}`,
          now,
        ],
      )
      await recomputeOrderStatus(client as unknown as Db, ticket.order_id)
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }

  return (await getOrderById(orderId))!
}

export async function payOrder(
  orderId: number,
  payment: PaymentInput,
  actor: Actor,
): Promise<PosOrder> {
  const settings = await getPosSettings()
  const client = await posPool.connect()
  let paid = false
  try {
    await client.query('BEGIN')
    const orderResult = await client.query<OrderRow>(
      'SELECT * FROM pos_orders WHERE id = $1 FOR UPDATE',
      [orderId],
    )
    const order = orderResult.rows[0]
    if (!order) throw new BadRequestError('Order not found.')
    if (order.status === 'cancelled') throw new BadRequestError('This order was cancelled.')
    if (order.payment_status === 'paid') {
      await client.query('COMMIT')
      paid = true
    } else {
      const method = payment.method
      const enabled =
        method === 'cash'
          ? settings.payments.methods.cash
          : method === 'transfer'
            ? settings.payments.methods.transfer
            : method === 'pos_card'
              ? settings.payments.methods.posCard
              : false
      if (!enabled) throw new BadRequestError('That payment method is disabled.')

      const isManagement = MANAGEMENT_ROLES.includes(actor.role)
      if (!isManagement && settings.operation.paymentCollection === 'cashier' && actor.role !== 'cashier') {
        throw new BadRequestError('This restaurant requires the cashier to collect customer payments.')
      }
      if (!isManagement && settings.operation.paymentCollection === 'waiter' && actor.role !== 'waiter') {
        throw new BadRequestError('This restaurant assigns payment collection to waiters.')
      }
      if (!settings.operation.cashierEnabled && actor.role === 'cashier') {
        throw new BadRequestError('The cashier role is disabled for this restaurant.')
      }

      let amountPaid = order.total_naira
      let change = 0
      if (method === 'cash') {
        const received = Math.floor(payment.amountPaidNaira)
        if (!Number.isFinite(received) || received < order.total_naira) {
          throw new BadRequestError('Cash received is less than the total.')
        }
        amountPaid = received
        change = received - order.total_naira
      }

      const now = new Date()
      const completedAt = order.served_at ? now : null
      const nextStatus: OrderStatus = order.served_at ? 'completed' : order.status
      await client.query(
        `UPDATE pos_orders
            SET payment_status = 'paid', payment_method = $1, amount_paid_naira = $2, change_naira = $3,
                paid_at = $4, updated_at = $4, status = $5, completed_at = COALESCE(completed_at, $6)
          WHERE id = $7`,
        [method, amountPaid, change, now, nextStatus, completedAt, orderId],
      )
      await client.query(
        `INSERT INTO pos_order_payments
         (restaurant_id, branch_id, order_id, method, amount_naira, tendered_naira, change_given_naira, status,
          idempotency_key, recorded_by_user_id, recorded_by_name, source, notes, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'captured',$8,$9,$10,'pos',$11,$12)
         ON CONFLICT (branch_id, idempotency_key) DO NOTHING`,
        [
          order.restaurant_id,
          order.branch_id,
          orderId,
          method,
          order.total_naira,
          amountPaid,
          change,
          `order-payment-${orderId}`,
          actor.userId,
          actor.name,
          amountPaid > order.total_naira ? `Cash tendered: ${amountPaid}; change: ${change}` : '',
          now,
        ],
      )
      await client.query(
        'INSERT INTO pos_order_events (order_id, status, note, created_at) VALUES ($1,$2,$3,$4)',
        [
          orderId,
          'paid',
          `Paid ${order.total_naira.toLocaleString('en-NG')} with ${PAYMENT_METHOD_LABELS[method]}`,
          now,
        ],
      )
      await client.query('COMMIT')
      paid = true
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }

  if (!paid) throw new BadRequestError('Payment was not recorded.')
  const full = await getOrderById(orderId)
  if (full && settings.receipts.printReceiptAfterPayment) {
    await posPool.query(
      `INSERT INTO pos_print_jobs (order_id, ticket_id, station, job_type, status, copies, paper_width, payload, created_at)
       VALUES ($1,NULL,'cashier','receipt','pending',1,$3,$2::jsonb,$4)`,
      [orderId, JSON.stringify(buildReceiptPayload(full, settings)), settings.receipts.paperWidth, new Date()],
    )
  }
  return (await getOrderById(orderId))!
}

export async function cancelOrder(orderId: number, reason: string, actor: Actor): Promise<PosOrder> {
  const settings = await getPosSettings()
  if (settings.operations.requireManagerForVoid) {
    if (!MANAGEMENT_ROLES.includes(actor.role)) {
      throw new BadRequestError('Only a manager can void an order.')
    }
  } else if (!FLOOR_ROLES.includes(actor.role)) {
    throw new BadRequestError('You cannot void this order.')
  }

  const normalizedReason = reason.trim().slice(0, 200)
  if (normalizedReason.length < 3) throw new BadRequestError('Enter a reason for voiding this order.')

  const client = await posPool.connect()
  try {
    await client.query('BEGIN')
    const orderResult = await client.query<OrderRow>(
      'SELECT * FROM pos_orders WHERE id = $1 FOR UPDATE',
      [orderId],
    )
    const order = orderResult.rows[0]
    if (!order) throw new BadRequestError('Order not found.')
    if (order.status === 'cancelled') {
      await client.query('COMMIT')
      return (await getOrderById(orderId))!
    }
    if (order.status === 'completed') throw new BadRequestError('Completed orders cannot be voided.')

    const now = new Date()
    // A void is not proof that money was returned. Keep captured payments intact;
    // any real refund must be recorded as its own approved, auditable operation.
    await client.query(
      "UPDATE pos_orders SET status = 'cancelled', cancelled_at = $1, updated_at = $1 WHERE id = $2",
      [now, orderId],
    )
    await client.query(
      "UPDATE pos_order_tickets SET status = 'cancelled' WHERE order_id = $1 AND status <> 'cancelled'",
      [orderId],
    )

    const reservation = await client.query<{
      metadata: { items?: { menuItemId: number; quantity: number }[] }
    }>(
      `SELECT metadata FROM pos_audit_log
        WHERE action = 'inventory.stock_reserved' AND entity_type = 'order' AND entity_id = $1
        ORDER BY id DESC LIMIT 1`,
      [String(orderId)],
    )
    const reversedItems: { menuItemId: number; itemName: string; quantity: number; quantityDelta: number; stockBefore: number; stockAfter: number; movementType: 'sale_reversal' }[] = []
    for (const item of reservation.rows[0]?.metadata?.items ?? []) {
      if (!Number.isSafeInteger(item.menuItemId) || !Number.isSafeInteger(item.quantity) || item.quantity < 1) continue
      const productResult = await client.query<{ name: string; stock: number | null; track_stock: boolean }>(
        `SELECT name, stock, track_stock FROM pos_menu_items
          WHERE id=$1 AND branch_id=$2 AND restaurant_id=$3
          FOR UPDATE`,
        [item.menuItemId, order.branch_id, order.restaurant_id],
      )
      const product = productResult.rows[0]
      if (!product?.track_stock || product.stock == null) continue
      const stockBefore = Number(product.stock)
      const stockAfter = stockBefore + item.quantity
      await client.query(
        `UPDATE pos_menu_items SET stock = $1, updated_at = now()
          WHERE id = $2 AND branch_id = $3 AND restaurant_id = $4 AND track_stock = true`,
        [stockAfter, item.menuItemId, order.branch_id, order.restaurant_id],
      )
      reversedItems.push({
        menuItemId: item.menuItemId,
        itemName: product.name,
        quantity: item.quantity,
        quantityDelta: item.quantity,
        stockBefore,
        stockAfter,
        movementType: 'sale_reversal',
      })
    }
    if (reversedItems.length > 0) {
      await client.query(
        `INSERT INTO pos_audit_log
          (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata)
         VALUES ($1,$2,$3,$4,'inventory.sale_reversed','order',$5,$6::jsonb)`,
        [order.restaurant_id, order.branch_id, actor.userId, actor.name, String(orderId), JSON.stringify({ items: reversedItems, reason: normalizedReason })],
      )
    }

    const paymentNote = order.payment_status === 'paid'
      ? ' Payment remains recorded as captured; process and record any customer refund separately.'
      : ''
    await client.query(
      'INSERT INTO pos_order_events (order_id, status, note, created_at) VALUES ($1,$2,$3,$4)',
      [orderId, 'cancelled', `Voided by ${actor.name}: ${normalizedReason}.${paymentNote}`, now],
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
  return (await getOrderById(orderId))!
}

/** Records a completed, manager-authorized full refund. This does not move money. */
export async function refundOrder(
  orderId: number,
  reference: string,
  reason: string,
  fundsReturned: boolean,
  actor: Actor,
): Promise<PosOrder> {
  if (!MANAGEMENT_ROLES.includes(actor.role)) throw new BadRequestError('Only a manager can record a refund.')
  if (fundsReturned !== true) throw new BadRequestError('Confirm that the customer has already received the refund before recording it.')
  const normalizedReference = reference.trim().slice(0, 120)
  const normalizedReason = reason.trim().slice(0, 200)
  if (normalizedReference.length < 3) throw new BadRequestError('Enter the bank, POS reversal, or cash refund reference.')
  if (normalizedReason.length < 3) throw new BadRequestError('Enter a reason for the refund.')

  const client = await posPool.connect()
  try {
    await client.query('BEGIN')
    const orderResult = await client.query<OrderRow>('SELECT * FROM pos_orders WHERE id = $1 FOR UPDATE', [orderId])
    const order = orderResult.rows[0]
    if (!order) throw new BadRequestError('Order not found.')
    if (order.payment_status !== 'paid') throw new BadRequestError('Only a paid order can be refunded.')
    if (order.status !== 'cancelled' && order.status !== 'completed') throw new BadRequestError('Void the open order before recording its refund.')

    const paymentResult = await client.query<{ amount_naira: number; method: PaymentMethod }>(
      "SELECT amount_naira, method FROM pos_order_payments WHERE order_id = $1 AND status = 'captured' FOR UPDATE",
      [orderId],
    )
    const capturedTotal = paymentResult.rows.reduce((sum, payment) => sum + Number(payment.amount_naira), 0)
    if (paymentResult.rows.length === 0 || capturedTotal !== order.total_naira) {
      throw new BadRequestError('The captured payment ledger does not match this order. Reconcile it before refunding.')
    }

    const now = new Date()
    await client.query(
      "UPDATE pos_order_payments SET status = 'refunded', notes = concat(notes, CASE WHEN notes = '' THEN '' ELSE chr(10) END, $2) WHERE order_id = $1 AND status = 'captured'",
      [orderId, `Refund reference: ${normalizedReference}. Recorded by ${actor.name}.`],
    )
    await client.query("UPDATE pos_orders SET payment_status = 'refunded', updated_at = $1 WHERE id = $2", [now, orderId])
    await client.query(
      "INSERT INTO pos_order_events (order_id, status, note, created_at, restaurant_id, branch_id) VALUES ($1,'refunded',$2,$3,$4,$5)",
      [orderId, `Full refund recorded by ${actor.name}: ${normalizedReason}. Reference: ${normalizedReference}. Verify the funds were actually returned.`, now, order.restaurant_id, order.branch_id],
    )
    await client.query(
      "INSERT INTO pos_audit_log (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata, created_at) VALUES ($1,$2,$3,$4,'payment.refunded','order',$5,$6::jsonb,$7)",
      [order.restaurant_id, order.branch_id, actor.userId, actor.name, String(orderId), JSON.stringify({ amountNaira: capturedTotal, reference: normalizedReference, reason: normalizedReason }), now],
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
  return (await getOrderById(orderId))!
}
export interface PrintJobView {
  id: number
  orderId: number
  ticketId: number | null
  station: Station | 'cashier'
  jobType: PrintJobType
  status: PrintJobStatus
  copies: number
  paperWidth: number
  payload: PrintPayload
  createdAt: string
  printedAt: string | null
}

function mapPrintJob(row: PrintJobRow): PrintJobView {
  return {
    id: row.id,
    orderId: row.order_id,
    ticketId: row.ticket_id,
    station: row.station,
    jobType: row.job_type,
    status: row.status,
    copies: row.copies,
    paperWidth: row.paper_width === 58 ? 58 : 80,
    payload: row.payload,
    createdAt: row.created_at.toISOString(),
    printedAt: iso(row.printed_at),
  }
}

export async function listPrintJobs(station: Station | 'cashier' | 'all' = 'all'): Promise<PrintJobView[]> {
  const result =
    station === 'all'
      ? await posPool.query<PrintJobRow>(
          "SELECT * FROM pos_print_jobs WHERE status = 'pending' OR created_at > now() - interval '2 hours' ORDER BY created_at ASC LIMIT 60",
        )
      : await posPool.query<PrintJobRow>(
          "SELECT * FROM pos_print_jobs WHERE station = $1 AND (status = 'pending' OR created_at > now() - interval '2 hours') ORDER BY created_at ASC LIMIT 60",
          [station],
        )
  return result.rows.map(mapPrintJob)
}

export async function markPrintJobPrinted(jobId: number, actorRole: StaffRole): Promise<PrintJobView | null> {
  const current = await posPool.query<PrintJobRow>(
    'SELECT * FROM pos_print_jobs WHERE id = $1 LIMIT 1',
    [jobId],
  )
  const existing = current.rows[0]
  if (!existing) return null
  if (!MANAGEMENT_ROLES.includes(actorRole) && actorRole !== existing.station) {
    throw new BadRequestError('You cannot acknowledge a print job for another station.')
  }
  if (existing.status === 'printed') return mapPrintJob(existing)

  const client = await posPool.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query<PrintJobRow>(
      "UPDATE pos_print_jobs SET status = 'printed', printed_at = now() WHERE id = $1 AND status = 'pending' RETURNING *",
      [jobId],
    )
    const row = result.rows[0]
    if (!row) {
      const latest = await client.query<PrintJobRow>('SELECT * FROM pos_print_jobs WHERE id = $1 LIMIT 1', [jobId])
      await client.query('COMMIT')
      return latest.rows[0] ? mapPrintJob(latest.rows[0]) : null
    }
    if (row.ticket_id) {
      await client.query('UPDATE pos_order_tickets SET printed_at = COALESCE(printed_at, now()) WHERE id = $1', [row.ticket_id])
    }
    await client.query('COMMIT')
    return mapPrintJob(row)
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export async function queueReceiptJob(orderId: number): Promise<void> {
  const settings = await getPosSettings()
  const order = await getOrderById(orderId)
  if (!order) return
  await posPool.query(
    `INSERT INTO pos_print_jobs (order_id, ticket_id, station, job_type, status, copies, paper_width, payload, created_at)
     VALUES ($1,NULL,'cashier','receipt','pending',1,$3,$2::jsonb,now())`,
    [orderId, JSON.stringify(buildReceiptPayload(order, settings)), settings.receipts.paperWidth],
  )
}
