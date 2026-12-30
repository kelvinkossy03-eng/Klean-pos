import { randomBytes, randomInt } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import { BadRequestError } from '@/lib/pos/http'
import { posPool } from '@/lib/pos/db'
import { pool } from '@/lib/db'
import { listOrders } from '@/lib/pos/orders'
import { getPosSettings } from '@/lib/pos/settings'
import { hashPin, isValidPin } from '@/lib/pos/pin'
import { getItemBarcode } from '@/lib/pos/business'
import {
  BACK_OFFICE_ROLES,
  MANAGEMENT_ROLES,
  type DeviceMode,
  type DeviceStation,
  type DeviceType,
  type Fulfillment,
  type MenuOptionGroup,
  type PosCatalog,
  type PosCategory,
  type PosDevice,
  type PosMenuItem,
  type PosStaff,
  type PosTable,
  type StaffRole,
  type StaffStatus,
  type Station,
} from '@/lib/pos/types'

interface ActiveBranchContext {
  branchId: number
  restaurantId: number
  ownerUserId: string
}

async function getActiveBranchContext(): Promise<ActiveBranchContext> {
  const result = await posPool.query<{
    id: number
    restaurant_id: number
    owner_user_id: string | null
  }>(
    `SELECT b.id, b.restaurant_id, r.owner_user_id
       FROM pos_branches b
       JOIN pos_restaurants r ON r.id = b.restaurant_id
      WHERE b.id = NULLIF(current_setting('app.branch_id', true), '')::bigint
        AND b.status = 'active'
      LIMIT 1`,
  )
  const row = result.rows[0]
  if (!row || !row.owner_user_id) throw new BadRequestError('Select an active restaurant branch before changing its data.')
  return { branchId: Number(row.id), restaurantId: Number(row.restaurant_id), ownerUserId: row.owner_user_id }
}

export async function getCatalog(): Promise<PosCatalog> {
  const [settings, categoriesResult, itemsResult, tablesResult, activeOrders] = await Promise.all([
    getPosSettings(),
    posPool.query<{
      id: number
      name: string
      description: string
      station_default: Station
      sort_order: number
      active: boolean
    }>('SELECT * FROM pos_categories ORDER BY sort_order, id'),
    posPool.query<{
      id: number
      category_id: number
      name: string
      description: string
      price_naira: number
      station: Station
      fulfillment: Fulfillment
      prep_minutes: number
      available: boolean
      featured: boolean
      track_stock: boolean
      stock: number | null
      tags: string[]
      options: MenuOptionGroup[]
      sort_order: number
    }>('SELECT * FROM pos_menu_items ORDER BY sort_order, id'),
    posPool.query<{ id: number; label: string; zone: string; seats: number; active: boolean; sort_order: number }>(
      'SELECT * FROM pos_tables ORDER BY sort_order, id',
    ),
    listOrders({ scope: 'active', limit: 100 }),
  ])

  const categories: PosCategory[] = categoriesResult.rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    stationDefault: row.station_default,
    sortOrder: row.sort_order,
    active: row.active,
  }))
  const items: PosMenuItem[] = itemsResult.rows.map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    priceNaira: row.price_naira,
    station: row.station,
    fulfillment: row.fulfillment,
    prepMinutes: row.prep_minutes,
    available: row.available,
    featured: row.featured,
    trackStock: row.track_stock,
    stock: row.stock,
    tags: row.tags ?? [],
    options: row.options ?? [],
    sortOrder: row.sort_order,
  }))
  const tables: PosTable[] = tablesResult.rows.map((row) => ({
    id: row.id,
    label: row.label,
    zone: row.zone,
    seats: row.seats,
    active: row.active,
    sortOrder: row.sort_order,
  }))

  return { settings, categories, items, tables, activeOrders }
}

export interface MenuItemInput {
  id?: number
  categoryId: number
  name: string
  description: string
  priceNaira: number
  station: Station
  fulfillment: Fulfillment
  prepMinutes: number
  available: boolean
  featured: boolean
  trackStock: boolean
  stock: number | null
  tags: string[]
  options: MenuOptionGroup[]
}

export async function saveMenuItem(input: MenuItemInput): Promise<PosMenuItem> {
  const branch = await getActiveBranchContext()
  const cat = await posPool.query(
    'SELECT id FROM pos_categories WHERE id = $1 AND branch_id = $2 AND restaurant_id = $3',
    [input.categoryId, branch.branchId, branch.restaurantId],
  )
  if (!cat.rowCount) throw new BadRequestError('Choose a valid category in the active branch.')
  const barcode = getItemBarcode(input.tags)
  if (barcode && !/^[A-Za-z0-9._-]{4,64}$/.test(barcode)) {
    throw new BadRequestError('Use a barcode or SKU with 4–64 letters, numbers, dots, underscores or hyphens.')
  }
  if (barcode) {
    const duplicate = await posPool.query<{ id: number; name: string }>(
      `SELECT id, name FROM pos_menu_items
        WHERE restaurant_id=$1 AND branch_id=$2 AND tags @> $3::jsonb
          AND ($4::integer IS NULL OR id <> $4::integer)
        LIMIT 1`,
      [branch.restaurantId, branch.branchId, JSON.stringify([`barcode:${barcode}`]), input.id ?? null],
    )
    if (duplicate.rows[0]) throw new BadRequestError(`Barcode already belongs to ${duplicate.rows[0].name}.`)
  }

  if (input.id && !input.trackStock) {
    const currentStock = await posPool.query<{ track_stock: boolean; stock: number | null }>(
      'SELECT track_stock, stock FROM pos_menu_items WHERE id=$1 AND branch_id=$2 AND restaurant_id=$3',
      [input.id, branch.branchId, branch.restaurantId],
    )
    const current = currentStock.rows[0]
    if (current?.track_stock && Number(current.stock ?? 0) > 0) {
      throw new BadRequestError('Remove or reconcile the remaining stock in Inventory before turning off stock tracking.')
    }
  }

  const values = [
    input.categoryId,
    input.name.trim(),
    input.description.trim(),
    Math.max(0, Math.round(input.priceNaira)),
    input.station,
    input.fulfillment,
    Math.max(0, Math.min(240, Math.round(input.prepMinutes))),
    input.available,
    input.featured,
    input.trackStock,
    input.trackStock ? (input.stock ?? 0) : null,
    JSON.stringify(input.tags ?? []),
    JSON.stringify(input.options ?? []),
  ]

  if (input.id) {
    const result = await posPool.query<{ id: number }>(
      `UPDATE pos_menu_items SET category_id=$1, name=$2, description=$3, price_naira=$4, station=$5, fulfillment=$6,
         prep_minutes=$7, available=$8, featured=$9, track_stock=$10,
         stock=CASE WHEN $10=false THEN NULL WHEN track_stock=true AND stock IS NOT NULL THEN stock ELSE COALESCE($11,0) END,
         tags=$12::jsonb, options=$13::jsonb, updated_at=now()
       WHERE id=$14 AND branch_id=$15 AND restaurant_id=$16 RETURNING id`,
      [...values, input.id, branch.branchId, branch.restaurantId],
    )
    if (!result.rowCount) throw new BadRequestError('Menu item not found in the active branch.')
    return (await getMenuItem(input.id))!
  }
  const result = await posPool.query<{ id: number }>(
    `INSERT INTO pos_menu_items
      (restaurant_id, branch_id, category_id, name, description, price_naira, station, fulfillment, prep_minutes,
       available, featured, track_stock, stock, tags, options, sort_order)
     VALUES ($14,$15,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,
       (SELECT COALESCE(MAX(sort_order),0)+1 FROM pos_menu_items WHERE category_id=$1 AND branch_id=$15 AND restaurant_id=$14))
     RETURNING id`,
    [...values, branch.restaurantId, branch.branchId],
  )
  return (await getMenuItem(result.rows[0].id))!
}

async function getMenuItem(id: number): Promise<PosMenuItem | null> {
  const result = await posPool.query<{
    id: number
    category_id: number
    name: string
    description: string
    price_naira: number
    station: Station
    fulfillment: Fulfillment
    prep_minutes: number
    available: boolean
    featured: boolean
    track_stock: boolean
    stock: number | null
    tags: string[]
    options: MenuOptionGroup[]
    sort_order: number
  }>('SELECT * FROM pos_menu_items WHERE id = $1', [id])
  const row = result.rows[0]
  if (!row) return null
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    priceNaira: row.price_naira,
    station: row.station,
    fulfillment: row.fulfillment,
    prepMinutes: row.prep_minutes,
    available: row.available,
    featured: row.featured,
    trackStock: row.track_stock,
    stock: row.stock,
    tags: row.tags ?? [],
    options: row.options ?? [],
    sortOrder: row.sort_order,
  }
}

export async function deleteMenuItem(id: number): Promise<void> {
  const branch = await getActiveBranchContext()
  const used = await posPool.query(
    `SELECT 1 FROM pos_order_items i
      JOIN pos_orders o ON o.id = i.order_id
     WHERE i.menu_item_id = $1 AND o.branch_id = $2 AND o.restaurant_id = $3
     LIMIT 1`,
    [id, branch.branchId, branch.restaurantId],
  )
  if (used.rowCount) {
    await posPool.query(
      'UPDATE pos_menu_items SET available = false, updated_at = now() WHERE id = $1 AND branch_id = $2 AND restaurant_id = $3',
      [id, branch.branchId, branch.restaurantId],
    )
    return
  }
  await posPool.query(
    'DELETE FROM pos_menu_items WHERE id = $1 AND branch_id = $2 AND restaurant_id = $3',
    [id, branch.branchId, branch.restaurantId],
  )
}

export async function saveCategory(input: {
  id?: number
  name: string
  description: string
  stationDefault: Station
  active: boolean
}): Promise<void> {
  const branch = await getActiveBranchContext()
  if (input.id) {
    const result = await posPool.query(
      `UPDATE pos_categories
          SET name=$1, description=$2, station_default=$3, active=$4
        WHERE id=$5 AND branch_id=$6 AND restaurant_id=$7`,
      [input.name.trim(), input.description.trim(), input.stationDefault, input.active, input.id, branch.branchId, branch.restaurantId],
    )
    if (!result.rowCount) throw new BadRequestError('Category not found in the active branch.')
    return
  }
  await posPool.query(
    `INSERT INTO pos_categories (restaurant_id, branch_id, name, description, station_default, active, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,
       (SELECT COALESCE(MAX(sort_order),0)+1 FROM pos_categories WHERE branch_id=$2 AND restaurant_id=$1))`,
    [branch.restaurantId, branch.branchId, input.name.trim(), input.description.trim(), input.stationDefault, input.active],
  )
}

export async function deleteCategory(id: number): Promise<void> {
  const branch = await getActiveBranchContext()
  const items = await posPool.query(
    'SELECT 1 FROM pos_menu_items WHERE category_id = $1 AND branch_id = $2 AND restaurant_id = $3 LIMIT 1',
    [id, branch.branchId, branch.restaurantId],
  )
  if (items.rowCount) throw new BadRequestError('Move or delete the items in this category first.')
  const result = await posPool.query(
    'DELETE FROM pos_categories WHERE id = $1 AND branch_id = $2 AND restaurant_id = $3 RETURNING id',
    [id, branch.branchId, branch.restaurantId],
  )
  if (!result.rowCount) throw new BadRequestError('Category not found in the active branch.')
}

export type InventoryAdjustmentType = 'receive' | 'remove' | 'count'

export interface InventoryMovement {
  id: string
  movementType: string
  itemId: number
  itemName: string
  quantityDelta: number
  stockBefore: number | null
  stockAfter: number | null
  reason: string
  actorName: string
  reference: string | null
  createdAt: string
}

export async function adjustInventoryStock(
  input: { itemId: number; movementType: InventoryAdjustmentType; quantity: number; reason: string },
  actor: { userId: string; name: string },
): Promise<{ itemId: number; itemName: string; stockBefore: number; stockAfter: number; quantityDelta: number }> {
  const branch = await getActiveBranchContext()
  if (!Number.isSafeInteger(input.itemId) || input.itemId < 1) throw new BadRequestError('Choose a valid product.')
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 0 || input.quantity > 100_000) {
    throw new BadRequestError('Enter a valid whole-number stock quantity.')
  }
  if (input.movementType !== 'count' && input.quantity < 1) {
    throw new BadRequestError('Quantity must be at least one.')
  }
  const reason = input.reason.trim().slice(0, 240)
  if (reason.length < 3) throw new BadRequestError('Enter a reason for this stock movement.')

  const client = await posPool.connect()
  try {
    await client.query('BEGIN')
    const itemResult = await client.query<{ id: number; name: string; track_stock: boolean; stock: number | null }>(
      `SELECT id, name, track_stock, stock FROM pos_menu_items
        WHERE id=$1 AND branch_id=$2 AND restaurant_id=$3
        FOR UPDATE`,
      [input.itemId, branch.branchId, branch.restaurantId],
    )
    const item = itemResult.rows[0]
    if (!item) throw new BadRequestError('Product not found in the active branch.')
    if (!item.track_stock || item.stock == null) {
      throw new BadRequestError('Enable stock tracking for this product before adjusting its quantity.')
    }

    const stockBefore = Number(item.stock)
    const stockAfter = input.movementType === 'count'
      ? input.quantity
      : input.movementType === 'receive'
        ? stockBefore + input.quantity
        : stockBefore - input.quantity
    if (stockAfter < 0) throw new BadRequestError(`Only ${stockBefore} unit(s) are available to remove.`)
    if (stockAfter > 100_000) throw new BadRequestError('The resulting stock quantity is too large.')
    const quantityDelta = stockAfter - stockBefore
    if (quantityDelta === 0) throw new BadRequestError('The physical count matches the recorded quantity; no adjustment is needed.')

    const updated = await client.query<{ stock: number }>(
      `UPDATE pos_menu_items SET stock=$1, updated_at=now()
        WHERE id=$2 AND branch_id=$3 AND restaurant_id=$4 AND track_stock=true
        RETURNING stock`,
      [stockAfter, input.itemId, branch.branchId, branch.restaurantId],
    )
    if (!updated.rows[0]) throw new BadRequestError('Stock could not be updated. Refresh and try again.')

    const movement = await client.query(
      `INSERT INTO pos_audit_log
        (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata)
       VALUES ($1,$2,$3,$4,'inventory.stock_adjusted','product',$5,$6::jsonb)
       RETURNING id`,
      [
        branch.restaurantId,
        branch.branchId,
        actor.userId,
        actor.name,
        String(input.itemId),
        JSON.stringify({
          movementType: input.movementType,
          itemId: input.itemId,
          itemName: item.name,
          quantityDelta,
          stockBefore,
          stockAfter,
          reason,
        }),
      ],
    )
    if (!movement.rowCount) throw new BadRequestError('The stock movement could not be recorded.')
    await client.query('COMMIT')
    return { itemId: input.itemId, itemName: item.name, stockBefore, stockAfter, quantityDelta }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export async function getInventoryMovements(): Promise<InventoryMovement[]> {
  const result = await posPool.query<{
    id: number
    actor_name: string
    action: string
    entity_type: string
    entity_id: string | null
    metadata: Record<string, unknown> | null
    created_at: Date
    order_number: string | null
  }>(
    `SELECT a.id, a.actor_name, a.action, a.entity_type, a.entity_id, a.metadata, a.created_at,
            o.order_number
       FROM pos_audit_log a
       LEFT JOIN pos_orders o
         ON a.entity_type='order' AND o.id::text=a.entity_id
        AND o.restaurant_id=a.restaurant_id AND o.branch_id=a.branch_id
      WHERE a.action IN ('inventory.stock_adjusted','inventory.stock_reserved','inventory.sale_reversed')
      ORDER BY a.id DESC
      LIMIT 100`,
  )

  const movements: InventoryMovement[] = []
  for (const row of result.rows) {
    const metadata = row.metadata ?? {}
    const reference = row.entity_type === 'order' ? (row.order_number ?? row.entity_id) : null
    const sourceItems = Array.isArray(metadata.items) ? metadata.items : [metadata]
    for (const [index, source] of sourceItems.entries()) {
      if (!source || typeof source !== 'object') continue
      const item = source as Record<string, unknown>
      const itemId = Number(item.itemId ?? item.menuItemId ?? (row.entity_type === 'product' ? row.entity_id : NaN))
      if (!Number.isSafeInteger(itemId) || itemId < 1) continue
      const rawDelta = Number(item.quantityDelta)
      const quantity = Number(item.quantity)
      const movementType = typeof item.movementType === 'string'
        ? item.movementType
        : row.action === 'inventory.stock_reserved'
          ? 'order_reservation'
          : row.action === 'inventory.sale_reversed'
            ? 'sale_reversal'
            : 'adjustment'
      const quantityDelta = Number.isFinite(rawDelta)
        ? rawDelta
        : movementType === 'sale' || movementType === 'order_reservation'
          ? -Math.abs(quantity || 0)
          : movementType === 'sale_reversal'
            ? Math.abs(quantity || 0)
            : 0
      movements.push({
        id: `${row.id}:${index}`,
        movementType,
        itemId,
        itemName: typeof item.itemName === 'string' ? item.itemName : typeof item.name === 'string' ? item.name : 'Product',
        quantityDelta,
        stockBefore: Number.isFinite(Number(item.stockBefore)) ? Number(item.stockBefore) : null,
        stockAfter: Number.isFinite(Number(item.stockAfter)) ? Number(item.stockAfter) : null,
        reason: typeof item.reason === 'string' ? item.reason : row.action === 'inventory.stock_reserved' ? 'Product sold' : row.action === 'inventory.sale_reversed' ? 'Sale voided; stock returned' : '',
        actorName: row.actor_name,
        reference,
        createdAt: row.created_at.toISOString(),
      })
    }
  }
  return movements.slice(0, 100)
}

export async function saveTable(input: { id?: number; label: string; zone: string; seats: number; active: boolean }): Promise<void> {
  const branch = await getActiveBranchContext()
  if (input.id) {
    const result = await posPool.query(
      `UPDATE pos_tables SET label=$1, zone=$2, seats=$3, active=$4
        WHERE id=$5 AND branch_id=$6 AND restaurant_id=$7 RETURNING id`,
      [
        input.label.trim(),
        input.zone.trim() || 'Main hall',
        Math.max(1, Math.min(40, input.seats)),
        input.active,
        input.id,
        branch.branchId,
        branch.restaurantId,
      ],
    )
    if (!result.rowCount) throw new BadRequestError('Table not found in the active branch.')
    return
  }
  await posPool.query(
    `INSERT INTO pos_tables (restaurant_id, branch_id, label, zone, seats, active, sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,
       (SELECT COALESCE(MAX(sort_order),0)+1 FROM pos_tables WHERE branch_id=$2 AND restaurant_id=$1))`,
    [branch.restaurantId, branch.branchId, input.label.trim(), input.zone.trim() || 'Main hall', Math.max(1, Math.min(40, input.seats)), input.active],
  )
}

export async function deleteTable(id: number): Promise<void> {
  const branch = await getActiveBranchContext()
  const open = await posPool.query(
    `SELECT 1 FROM pos_orders
      WHERE table_id = $1 AND branch_id = $2 AND restaurant_id = $3
        AND status NOT IN ('completed','cancelled') LIMIT 1`,
    [id, branch.branchId, branch.restaurantId],
  )
  if (open.rowCount) throw new BadRequestError('This table has an open order.')
  const result = await posPool.query(
    'DELETE FROM pos_tables WHERE id = $1 AND branch_id = $2 AND restaurant_id = $3 RETURNING id',
    [id, branch.branchId, branch.restaurantId],
  )
  if (!result.rowCount) throw new BadRequestError('Table not found in the active branch.')
}

interface StaffQueryRow {
  id: number
  user_id: string
  staff_code: string
  role: StaffRole
  requested_role: StaffRole | null
  status: StaffStatus
  phone: string
  pin_hash: string | null
  nfc_uid: string | null
  created_at: Date
  updated_at: Date
  name: string
  email: string
}

export async function listStaff(): Promise<PosStaff[]> {
  const result = await posPool.query<StaffQueryRow>(
    `SELECT sp.*, u.name, u.email FROM staff_profiles sp JOIN "user" u ON u.id = sp.user_id ORDER BY sp.id`,
  )
  return result.rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    staffCode: row.staff_code,
    role: row.role,
    requestedRole: row.requested_role,
    status: row.status,
    phone: row.phone,
    hasPin: Boolean(row.pin_hash),
    nfcUid: row.nfc_uid,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }))
}

const ASSIGNABLE_BY_MANAGER: StaffRole[] = ['waiter', 'cashier', 'kitchen', 'bar']

export async function createStaff(
  input: { name: string; email: string; phone: string; role: StaffRole; pin: string; password: string },
  actorRole: StaffRole,
  actorUserId: string,
): Promise<PosStaff> {
  if (!BACK_OFFICE_ROLES.includes(actorRole)) throw new BadRequestError('You cannot add staff.')
  const settings = await getPosSettings()
  if (input.role === 'cashier' && !settings.operation.cashierEnabled) {
    throw new BadRequestError('The cashier role is disabled in this restaurant’s operating settings.')
  }
  if (actorRole === 'manager' && !ASSIGNABLE_BY_MANAGER.includes(input.role)) {
    throw new BadRequestError('Only an admin or director can assign management roles.')
  }
  if (!isValidPin(input.pin)) throw new BadRequestError('PIN must be 4 to 6 digits.')
  if (input.password.length < 8) throw new BadRequestError('Password must be at least 8 characters.')
  const email = input.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestError('Enter a valid email address.')

  const existing = await posPool.query('SELECT 1 FROM "user" WHERE lower(email) = $1', [email])
  if (existing.rowCount) throw new BadRequestError('A staff account with that email already exists.')

  const userId = randomBytes(16).toString('hex')
  const now = new Date()
  const hashed = await hashPassword(input.password)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const staffCode = `IDR-${randomInt(100, 999)}${randomInt(10, 99)}`
    try {
      const client = await posPool.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") VALUES ($1,$2,$3,true,$4,$4)`,
          [userId, input.name.trim(), email, now],
        )
        await client.query(
          `INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
           VALUES ($1,$2,'credential',$3,$4,$5,$5)`,
          [randomBytes(16).toString('hex'), userId, userId, hashed, now],
        )
        const activeBranch = await client.query<{ id: number; restaurant_id: number; owner_user_id: string | null }>(
          `SELECT b.id, b.restaurant_id, r.owner_user_id
             FROM pos_branches b
             JOIN pos_restaurants r ON r.id = b.restaurant_id
            WHERE b.id = NULLIF(current_setting('app.branch_id', true), '')::bigint AND b.status = 'active'`,
        )
        const branch = activeBranch.rows[0]
        if (!branch || !branch.owner_user_id) throw new BadRequestError('Select an active branch before adding staff.')
        if (input.role === 'admin' && branch.owner_user_id !== actorUserId) {
          throw new BadRequestError('Only the restaurant owner can create an administrator account.')
        }
        await client.query(
          `INSERT INTO staff_profiles
           (user_id, staff_code, role, status, phone, pin_hash, pin_updated_at, restaurant_id, branch_id, created_at, updated_at)
           VALUES ($1,$2,$3,'active',$4,$5,$6,$7,$8,$6,$6)`,
          [userId, staffCode, input.role, input.phone.trim(), hashPin(input.pin), now, branch.restaurant_id, branch.id],
        )
        await client.query(
          `INSERT INTO pos_restaurant_memberships (restaurant_id, user_id, role, status)
           VALUES ($1, $2, $3, 'active')`,
          [branch.restaurant_id, userId, input.role],
        )
        await client.query(
          `INSERT INTO pos_branch_memberships (branch_id, user_id, can_manage_staff, can_manage_menu, can_manage_reports)
           VALUES ($1, $2, $3, $3, $3)`,
          [branch.id, userId, input.role === 'manager'],
        )
        await client.query(
          `INSERT INTO pos_audit_log (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata)
           VALUES ($1, $2, $3, $4, 'staff.created', 'staff', $5, $6::jsonb)`,
          [branch.restaurant_id, branch.id, actorUserId, '', userId, JSON.stringify({ role: input.role, email })],
        )
        await client.query('COMMIT')
        const staff = await listStaff()
        return staff.find((person) => person.userId === userId)!
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    } catch (error) {
      if ((error as { code?: string }).code === '23505') continue
      throw error
    }
  }
  throw new BadRequestError('Could not generate a unique staff code. Please try again.')
}

export interface StaffUpdateInput {
  id: number
  name?: string
  phone?: string
  role?: StaffRole
  status?: StaffStatus
  pin?: string
  nfcUid?: string | null
}

export async function updateStaff(input: StaffUpdateInput, actorRole: StaffRole, actorUserId: string): Promise<void> {
  if (!BACK_OFFICE_ROLES.includes(actorRole)) throw new BadRequestError('You cannot edit staff.')
  const result = await posPool.query<StaffQueryRow & { owner_user_id: string | null }>(
    `SELECT sp.*, u.name, u.email, r.owner_user_id
       FROM staff_profiles sp
       JOIN "user" u ON u.id = sp.user_id
       JOIN pos_restaurants r ON r.id = sp.restaurant_id
      WHERE sp.id = $1
        AND sp.restaurant_id = (
          SELECT restaurant_id FROM pos_branches
           WHERE id = NULLIF(current_setting('app.branch_id', true), '')::bigint
        )`,
    [input.id],
  )
  const target = result.rows[0]
  if (!target) throw new BadRequestError('Staff member not found.')
  if (target.user_id === target.owner_user_id && target.user_id !== actorUserId) {
    throw new BadRequestError('The restaurant owner account cannot be changed by another staff member.')
  }
  if (target.user_id === actorUserId) {
    if (input.role && input.role !== target.role) throw new BadRequestError('You cannot change your own role.')
    if (input.status && input.status !== target.status) throw new BadRequestError('You cannot change your own account status.')
  }
  if (actorRole === 'manager') {
    if (!ASSIGNABLE_BY_MANAGER.includes(target.role) || (input.role && !ASSIGNABLE_BY_MANAGER.includes(input.role))) {
      throw new BadRequestError('Only an admin or director can manage management accounts.')
    }
  }
  if (input.role && !['admin', 'director', 'manager', 'waiter', 'cashier', 'kitchen', 'bar'].includes(input.role)) {
    throw new BadRequestError('Invalid role.')
  }
  if (input.role === 'admin' && target.user_id !== target.owner_user_id) {
    throw new BadRequestError('Only the restaurant owner account can hold the administrator role.')
  }
  if (input.pin !== undefined && !isValidPin(input.pin)) throw new BadRequestError('PIN must be 4 to 6 digits.')
  if (input.nfcUid) {
    const uid = input.nfcUid.trim().toUpperCase().replace(/[^0-9A-F]/g, '')
    if (uid.length < 4 || uid.length > 32) throw new BadRequestError('NFC card UID should be 4–32 hex characters.')
    const clash = await posPool.query('SELECT 1 FROM staff_profiles WHERE upper(nfc_uid) = $1 AND id <> $2', [uid, input.id])
    if (clash.rowCount) throw new BadRequestError('That NFC card is already assigned to another staff member.')
  }

  const client = await posPool.connect()
  try {
    await client.query('BEGIN')
    if (input.name !== undefined) {
      await client.query('UPDATE "user" SET name = $1, "updatedAt" = now() WHERE id = $2', [input.name.trim(), target.user_id])
    }
    const staffSets: string[] = []
    const staffValues: unknown[] = []
    const add = (column: string, value: unknown) => {
      staffValues.push(value)
      staffSets.push(`${column} = $${staffValues.length}`)
    }
    if (input.phone !== undefined) add('phone', input.phone.trim())
    if (input.role !== undefined) add('role', input.role)
    if (input.status !== undefined) {
      add('status', input.status)
      if (input.status === 'active') staffSets.push('requested_role = NULL')
    }
    if (input.pin !== undefined) {
      staffValues.push(hashPin(input.pin))
      staffSets.push(`pin_hash = $${staffValues.length}`, 'pin_updated_at = now()')
    }
    if (input.nfcUid !== undefined) {
      const uid = input.nfcUid ? input.nfcUid.trim().toUpperCase().replace(/[^0-9A-F]/g, '') : null
      add('nfc_uid', uid)
    }
    if (staffSets.length > 0) {
      staffValues.push(input.id)
      await client.query(
        `UPDATE staff_profiles SET ${staffSets.join(', ')}, updated_at = now() WHERE id = $${staffValues.length}`,
        staffValues,
      )
    }
    if (input.role !== undefined || input.status !== undefined) {
      await client.query(
        `UPDATE pos_restaurant_memberships
            SET role = COALESCE($1, role), status = COALESCE($2, status), updated_at = now()
          WHERE user_id = $3
            AND restaurant_id = (SELECT restaurant_id FROM pos_branches WHERE id = NULLIF(current_setting('app.branch_id', true), '')::bigint)`,
        [input.role ?? null, input.status === 'suspended' ? 'suspended' : input.status === 'active' ? 'active' : null, target.user_id],
      )
    }
    if (input.role !== undefined) {
      const canManage = ['admin', 'director', 'manager'].includes(input.role)
      await client.query(
        `UPDATE pos_branch_memberships
            SET can_manage_staff = $1, can_manage_menu = $1, can_manage_reports = $1
          WHERE user_id = $2
            AND branch_id IN (
              SELECT id FROM pos_branches
               WHERE restaurant_id = (
                 SELECT restaurant_id FROM pos_branches
                  WHERE id = NULLIF(current_setting('app.branch_id', true), '')::bigint
               )
            )`,
        [canManage, target.user_id],
      )
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    if ((error as { code?: string }).code === '23505') throw new BadRequestError('That NFC card is already assigned to another staff member.')
    throw error
  } finally {
    client.release()
  }
}

export async function removeStaff(id: number, actorUserId: string, actorRole: StaffRole): Promise<void> {
  if (!BACK_OFFICE_ROLES.includes(actorRole)) throw new BadRequestError('You cannot remove staff.')
  const client = await posPool.connect()
  try {
    await client.query('BEGIN')
    const result = await client.query<{
      user_id: string
      role: StaffRole
      restaurant_id: number
      owner_user_id: string | null
      actor_name: string
    }>(
      `SELECT sp.user_id, sp.role, sp.restaurant_id, r.owner_user_id, actor.name AS actor_name
         FROM staff_profiles sp
         JOIN pos_restaurants r ON r.id = sp.restaurant_id
         JOIN "user" actor ON actor.id = $2
        WHERE sp.id = $1
          AND sp.restaurant_id = (
            SELECT restaurant_id FROM pos_branches
             WHERE id = NULLIF(current_setting('app.branch_id', true), '')::bigint
          )
        FOR UPDATE OF sp`,
      [id, actorUserId],
    )
    const row = result.rows[0]
    if (!row) throw new BadRequestError('Staff member not found in this restaurant.')
    if (row.user_id === actorUserId) throw new BadRequestError('You cannot remove your own account.')
    if (row.user_id === row.owner_user_id) throw new BadRequestError('The restaurant owner cannot be removed.')
    if (actorRole === 'manager' && !ASSIGNABLE_BY_MANAGER.includes(row.role)) {
      throw new BadRequestError('Only an admin or director can remove management accounts.')
    }

    await client.query(
      `UPDATE staff_profiles SET status = 'suspended', updated_at = now()
        WHERE id = $1 AND restaurant_id = $2`,
      [id, row.restaurant_id],
    )
    await client.query(
      `UPDATE pos_restaurant_memberships SET status = 'suspended', updated_at = now()
        WHERE user_id = $1 AND restaurant_id = $2`,
      [row.user_id, row.restaurant_id],
    )
    await client.query(
      `UPDATE pos_branch_memberships
          SET can_manage_staff = false, can_manage_menu = false, can_manage_reports = false
        WHERE user_id = $1
          AND branch_id IN (SELECT id FROM pos_branches WHERE restaurant_id = $2)`,
      [row.user_id, row.restaurant_id],
    )
    await client.query(
      `INSERT INTO pos_audit_log
       (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata)
       VALUES ($1, NULLIF(current_setting('app.branch_id', true), '')::bigint, $2, $3,
               'staff.suspended', 'staff', $4, $5::jsonb)`,
      [row.restaurant_id, actorUserId, row.actor_name, row.user_id, JSON.stringify({ staffRole: row.role })],
    )
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

interface DeviceRow {
  id: number
  name: string
  type: DeviceType
  mode: DeviceMode
  station: DeviceStation
  status: 'active' | 'revoked'
  pair_code: string
  pair_code_expires_at: Date
  paired_at: Date | null
  last_seen_at: Date | null
  created_at: Date
}

function mapDevice(row: DeviceRow): PosDevice {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    mode: row.mode,
    station: row.station,
    status: row.status,
    pairCode: row.pair_code,
    pairCodeExpiresAt: row.pair_code_expires_at.toISOString(),
    pairedAt: row.paired_at ? row.paired_at.toISOString() : null,
    lastSeenAt: row.last_seen_at ? row.last_seen_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  }
}

export async function listDevices(): Promise<PosDevice[]> {
  const result = await posPool.query<DeviceRow>('SELECT * FROM pos_devices ORDER BY id DESC LIMIT 50')
  return result.rows.map(mapDevice)
}

export async function createDevice(input: {
  name: string
  type: DeviceType
  mode: DeviceMode
  station: DeviceStation
}): Promise<PosDevice> {
  const branchResult = await posPool.query<{ id: number; restaurant_id: number }>(
    `SELECT id, restaurant_id FROM pos_branches
      WHERE id = NULLIF(current_setting('app.branch_id', true), '')::bigint AND status = 'active'
      LIMIT 1`,
  )
  const branch = branchResult.rows[0]
  if (!branch) throw new BadRequestError('Select an active branch before pairing a device.')

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const pairCode = String(randomInt(100000, 999999))
    try {
      const result = await posPool.query<DeviceRow>(
        `INSERT INTO pos_devices (restaurant_id, branch_id, name, type, mode, station, status, pair_code, pair_code_expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,'active',$7, now() + interval '30 minutes') RETURNING *`,
        [branch.restaurant_id, branch.id, input.name.trim(), input.type, input.mode, input.station, pairCode],
      )
      return mapDevice(result.rows[0])
    } catch (error) {
      if ((error as { code?: string }).code === '23505') continue
      throw error
    }
  }
  throw new BadRequestError('Could not generate a pairing code. Please try again.')
}

export async function revokeDevice(id: number): Promise<void> {
  await posPool.query("UPDATE pos_devices SET status = 'revoked', token = NULL WHERE id = $1", [id])
}

export async function deleteDevice(id: number): Promise<void> {
  await posPool.query('DELETE FROM pos_devices WHERE id = $1', [id])
}

export async function refreshPairCode(id: number): Promise<PosDevice> {
  const pairCode = String(randomInt(100000, 999999))
  const result = await posPool.query<DeviceRow>(
    "UPDATE pos_devices SET pair_code = $1, pair_code_expires_at = now() + interval '30 minutes', status = 'active' WHERE id = $2 RETURNING *",
    [pairCode, id],
  )
  if (!result.rows[0]) throw new BadRequestError('Device not found.')
  return mapDevice(result.rows[0])
}

export interface ReportSummary {
  orderCount: number
  paidCount: number
  revenueNaira: number
  averageTicketNaira: number
  unpaidNaira: number
  openOrders: number
  paymentMix: { method: string; count: number; totalNaira: number }[]
  stationMix: { station: string; quantity: number; totalNaira: number }[]
  topItems: { name: string; quantity: number; totalNaira: number }[]
  staffSales: { staffName: string; orders: number; totalNaira: number }[]
  hourly: { hour: number; totalNaira: number; orders: number }[]
}

export async function getTodayReport(): Promise<ReportSummary> {
  const [totals, payments, stations, topItems, staff, hourly] = await Promise.all([
    posPool.query<{ orders: number; paid: number; revenue: number; unpaid: number; open: number }>(
      `SELECT count(*)::int AS orders,
              count(*) FILTER (WHERE payment_status = 'paid')::int AS paid,
              COALESCE(sum(total_naira) FILTER (WHERE payment_status = 'paid'), 0)::int AS revenue,
              COALESCE(sum(total_naira) FILTER (WHERE payment_status = 'unpaid' AND status NOT IN ('cancelled')), 0)::int AS unpaid,
              count(*) FILTER (WHERE status NOT IN ('completed','cancelled'))::int AS open
         FROM pos_orders
        WHERE created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AND status <> 'cancelled'`,
    ),
    posPool.query<{ method: string; count: number; total: number }>(
      `SELECT COALESCE(payment_method, 'unpaid') AS method, count(*)::int AS count, COALESCE(sum(total_naira), 0)::int AS total
         FROM pos_orders
        WHERE created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AND status <> 'cancelled' AND payment_status = 'paid'
        GROUP BY 1 ORDER BY total DESC`,
    ),
    posPool.query<{ station: string; quantity: number; total: number }>(
      `SELECT i.station, COALESCE(sum(i.quantity), 0)::int AS quantity, COALESCE(sum(i.line_total_naira), 0)::int AS total
         FROM pos_order_items i JOIN pos_orders o ON o.id = i.order_id
        WHERE o.created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AND o.status <> 'cancelled' AND o.payment_status = 'paid'
        GROUP BY i.station`,
    ),
    posPool.query<{ name: string; quantity: number; total: number }>(
      `SELECT i.name, sum(i.quantity)::int AS quantity, sum(i.line_total_naira)::int AS total
         FROM pos_order_items i JOIN pos_orders o ON o.id = i.order_id
        WHERE o.created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AND o.status <> 'cancelled' AND o.status <> 'cancelled' AND o.payment_status = 'paid'
        GROUP BY i.name ORDER BY quantity DESC LIMIT 6`,
    ),
    posPool.query<{ staff_name: string; orders: number; total: number }>(
      `SELECT COALESCE(staff_name, 'Unassigned') AS staff_name, count(*)::int AS orders, COALESCE(sum(total_naira), 0)::int AS total
         FROM pos_orders
        WHERE created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AND status <> 'cancelled'
        GROUP BY 1 ORDER BY total DESC LIMIT 8`,
    ),
    posPool.query<{ hour: number; orders: number; total: number }>(
      `SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Africa/Lagos')::int AS hour, count(*)::int AS orders, COALESCE(sum(total_naira), 0)::int AS total
         FROM pos_orders
        WHERE created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos') AND status <> 'cancelled'
        GROUP BY 1 ORDER BY 1`,
    ),
  ])

  const t = totals.rows[0]
  return {
    orderCount: t.orders,
    paidCount: t.paid,
    revenueNaira: t.revenue,
    averageTicketNaira: t.paid > 0 ? Math.round(t.revenue / t.paid) : 0,
    unpaidNaira: t.unpaid,
    openOrders: t.open,
    paymentMix: payments.rows.map((row) => ({ method: row.method, count: row.count, totalNaira: row.total })),
    stationMix: stations.rows.map((row) => ({ station: row.station, quantity: row.quantity, totalNaira: row.total })),
    topItems: topItems.rows.map((row) => ({ name: row.name, quantity: row.quantity, totalNaira: row.total })),
    staffSales: staff.rows.map((row) => ({ staffName: row.staff_name, orders: row.orders, totalNaira: row.total })),
    hourly: hourly.rows.map((row) => ({ hour: row.hour, orders: row.orders, totalNaira: row.total })),
  }
}


export interface SalesHistoryReport { startDate: string; endDate: string; orderCount: number; paidCount: number; revenueNaira: number; unpaidNaira: number; staffSales: { staffName: string; orders: number; paidOrders: number; totalNaira: number }[]; orders: { id: number; orderNumber: string; staffName: string; guestName: string | null; createdAt: string; status: string; paymentStatus: string; paymentMethod: string | null; totalNaira: number; items: string }[] }

export async function getSalesHistory(startDate: string, endDate: string): Promise<SalesHistoryReport> {
 const range = `created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Lagos') AND created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Lagos')`;
 const [summary, staff, orders] = await Promise.all([
  posPool.query<any>(`SELECT count(*)::int orders, count(*) FILTER (WHERE payment_status='paid' AND status<>'cancelled')::int paid, COALESCE(sum(total_naira) FILTER (WHERE payment_status='paid' AND status<>'cancelled'),0)::int revenue, COALESCE(sum(total_naira) FILTER (WHERE payment_status='unpaid' AND status<>'cancelled'),0)::int unpaid FROM pos_orders WHERE ${range}`,[startDate,endDate]),
  posPool.query<any>(`SELECT COALESCE(staff_name,'Unassigned') staff_name,count(*)::int orders,count(*) FILTER (WHERE payment_status='paid')::int paid_orders,COALESCE(sum(total_naira) FILTER (WHERE payment_status='paid'),0)::int total FROM pos_orders WHERE ${range} AND status<>'cancelled' GROUP BY 1 ORDER BY total DESC`,[startDate,endDate]),
  posPool.query<any>(`SELECT o.id,o.order_number,COALESCE(o.staff_name,'Unassigned') staff_name,o.guest_name,o.created_at,o.status,o.payment_status,o.payment_method,o.total_naira,COALESCE((SELECT string_agg(i.name || ' ×' || i.quantity::text, ', ' ORDER BY i.sort_order, i.menu_item_id) FROM pos_order_items i WHERE i.order_id=o.id),'') items FROM pos_orders o WHERE o.created_at >= ($1::date::timestamp AT TIME ZONE 'Africa/Lagos') AND o.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'Africa/Lagos') ORDER BY o.created_at DESC LIMIT 500`,[startDate,endDate])
 ]); const t=summary.rows[0];
 return {startDate,endDate,orderCount:t.orders,paidCount:t.paid,revenueNaira:t.revenue,unpaidNaira:t.unpaid,staffSales:staff.rows.map((r:any)=>({staffName:r.staff_name,orders:r.orders,paidOrders:r.paid_orders,totalNaira:r.total})),orders:orders.rows.map((r:any)=>({id:r.id,orderNumber:r.order_number,staffName:r.staff_name,guestName:r.guest_name,createdAt:new Date(r.created_at).toISOString(),status:r.status,paymentStatus:r.payment_status,paymentMethod:r.payment_method,totalNaira:Number(r.total_naira),items:r.items}))};
}

export interface ConsolidatedBranchReport {
  branchId: number
  branchName: string
  orderCount: number
  paidCount: number
  revenueNaira: number
  unpaidNaira: number
  openOrders: number
}

export interface ConsolidatedRestaurantReport {
  branchCount: number
  orderCount: number
  paidCount: number
  revenueNaira: number
  unpaidNaira: number
  openOrders: number
  branches: ConsolidatedBranchReport[]
}

/**
 * Owner/director-only consolidated figures across all branches in one tenant.
 * The restaurant ID must come from the authenticated staff session, never
 * from request input. Keep every raw owner-pool query constrained to it.
 */
export async function getRestaurantTodayReport(restaurantId: number): Promise<ConsolidatedRestaurantReport> {
  const result = await pool.query<{
    branch_id: string
    branch_name: string
    orders: number
    paid: number
    revenue: number
    unpaid: number
    open: number
  }>(
    `SELECT b.id::text AS branch_id, b.name AS branch_name,
            count(o.id) FILTER (WHERE o.status <> 'cancelled')::int AS orders,
            count(o.id) FILTER (WHERE o.status <> 'cancelled' AND o.payment_status='paid')::int AS paid,
            COALESCE(sum(o.total_naira) FILTER (WHERE o.status <> 'cancelled' AND o.payment_status='paid'),0)::int AS revenue,
            COALESCE(sum(o.total_naira) FILTER (WHERE o.status <> 'cancelled' AND o.payment_status='unpaid'),0)::int AS unpaid,
            count(o.id) FILTER (WHERE o.status NOT IN ('completed','cancelled'))::int AS open
       FROM pos_branches b
       LEFT JOIN pos_orders o
         ON o.branch_id=b.id
        AND o.restaurant_id=b.restaurant_id
        AND o.created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')
      WHERE b.restaurant_id=$1 AND b.status='active'
      GROUP BY b.id,b.name
      ORDER BY b.name`,
    [restaurantId],
  )
  const branches = result.rows.map((row) => ({
    branchId: Number(row.branch_id),
    branchName: row.branch_name,
    orderCount: Number(row.orders),
    paidCount: Number(row.paid),
    revenueNaira: Number(row.revenue),
    unpaidNaira: Number(row.unpaid),
    openOrders: Number(row.open),
  }))
  return branches.reduce<ConsolidatedRestaurantReport>((summary, branch) => ({
    branchCount: summary.branchCount + 1,
    orderCount: summary.orderCount + branch.orderCount,
    paidCount: summary.paidCount + branch.paidCount,
    revenueNaira: summary.revenueNaira + branch.revenueNaira,
    unpaidNaira: summary.unpaidNaira + branch.unpaidNaira,
    openOrders: summary.openOrders + branch.openOrders,
    branches: [...summary.branches, branch],
  }), {
    branchCount: 0,
    orderCount: 0,
    paidCount: 0,
    revenueNaira: 0,
    unpaidNaira: 0,
    openOrders: 0,
    branches: [],
  })
}

export { MANAGEMENT_ROLES }
