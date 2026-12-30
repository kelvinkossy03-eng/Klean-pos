import { NextResponse } from 'next/server'
import { z } from 'zod'
import {
  createDevice,
  createStaff,
  deleteCategory,
  deleteDevice,
  deleteMenuItem,
  deleteTable,
  getTodayReport,
  getSalesHistory,
  getInventoryMovements,
  adjustInventoryStock,
  getRestaurantTodayReport,
  listDevices,
  listStaff,
  refreshPairCode,
  removeStaff,
  revokeDevice,
  saveCategory,
  saveMenuItem,
  saveTable,
  updateStaff,
} from '@/lib/pos/admin'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { requireApiRoles } from '@/lib/pos/session'
import { getPosSettings, sanitizeSettingsPatch, updatePosSettings } from '@/lib/pos/settings'
import { MANAGEMENT_ROLES, type PosSettings } from '@/lib/pos/types'

export async function GET(request: Request) {
  try {
    const { context } = await requireApiRoles(MANAGEMENT_ROLES)
    const resource = new URL(request.url).searchParams.get('resource')
    if (resource === 'staff') return NextResponse.json({ staff: await listStaff() })
    if (resource === 'devices') return NextResponse.json({ devices: await listDevices() })
    if (resource === 'inventory') return NextResponse.json({ movements: await getInventoryMovements() })
    if (resource === 'report') return NextResponse.json({ report: await getTodayReport() })
    if (resource === 'sales-history') {
      const params = new URL(request.url).searchParams
      const start = params.get('start') ?? ''
      const end = params.get('end') ?? ''
      const pattern = /^\d{4}-\d{2}-\d{2}$/
      if (!pattern.test(start) || !pattern.test(end) || start > end) throw new BadRequestError('Choose a valid start and end date.')
      const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000
      if (!Number.isFinite(days) || days > 366) throw new BadRequestError('Choose a date range of 366 days or less.')
      return NextResponse.json({ report: await getSalesHistory(start, end) })
    }
    if (resource === 'consolidated-report') {
      if (context.actualRole !== 'admin' && context.actualRole !== 'director') {
        throw new BadRequestError('Only the restaurant owner or director can view consolidated branch reports.')
      }
      return NextResponse.json({ report: await getRestaurantTodayReport(context.restaurantId) })
    }
    if (resource === 'settings') return NextResponse.json({ settings: await getPosSettings() })
    throw new BadRequestError('Unknown resource.')
  } catch (error) {
    return jsonError(error)
  }
}

const idSchema = z.object({ id: z.number().int().positive() })

const optionSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  priceDeltaNaira: z.number().int().min(0).max(5_000_000),
})

const optionGroupSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  required: z.boolean(),
  maxSelect: z.number().int().min(1).max(10),
  options: z.array(optionSchema).min(1).max(20),
})

const menuItemSchema = z.object({
  id: z.number().int().positive().optional(),
  categoryId: z.number().int().positive(),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400),
  priceNaira: z.number().int().min(0).max(20_000_000),
  station: z.enum(['kitchen', 'bar']),
  fulfillment: z.enum(['ready', 'made_to_order']),
  prepMinutes: z.number().int().min(0).max(240),
  available: z.boolean(),
  featured: z.boolean(),
  trackStock: z.boolean(),
  stock: z.number().int().min(0).max(100_000).nullable(),
  tags: z.array(z.string().trim().min(1).max(24)).max(8),
  options: z.array(optionGroupSchema).max(8),
})

const inventoryAdjustmentSchema = z.object({
  itemId: z.number().int().positive(),
  movementType: z.enum(['receive', 'remove', 'count']),
  quantity: z.number().int().min(0).max(100_000),
  reason: z.string().trim().min(3).max(240),
})

const categorySchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(300),
  stationDefault: z.enum(['kitchen', 'bar']),
  active: z.boolean(),
})

const tableSchema = z.object({
  id: z.number().int().positive().optional(),
  label: z.string().trim().min(1).max(30),
  zone: z.string().trim().max(40),
  seats: z.number().int().min(1).max(40),
  active: z.boolean(),
})

const roleSchema = z.enum(['admin', 'director', 'manager', 'waiter', 'cashier', 'kitchen', 'bar'])

const staffCreateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(32),
  role: roleSchema,
  pin: z.string(),
  password: z.string().min(8).max(72),
})

const staffUpdateSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(32).optional(),
  role: roleSchema.optional(),
  status: z.enum(['active', 'pending', 'suspended']).optional(),
  pin: z.string().optional(),
  nfcUid: z.string().max(40).nullable().optional(),
})

const deviceCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  type: z.enum(['phone', 'tablet', 'terminal']),
  mode: z.enum(['staff_phone', 'shared_tablet', 'dedicated_pin', 'dedicated_nfc']),
  station: z.enum(['floor', 'cashier', 'kitchen', 'bar', 'manager']),
})

export async function POST(request: Request) {
  try {
    const { context } = await requireApiRoles(MANAGEMENT_ROLES)
    const body = (await readJson(request)) as { action?: unknown } & Record<string, unknown>
    const action = typeof body.action === 'string' ? body.action : ''

    switch (action) {
      case 'inventory.stock.adjust': {
        const input = inventoryAdjustmentSchema.parse(body.payload)
        const result = await adjustInventoryStock(input, { userId: context.user.id, name: context.user.name })
        return NextResponse.json({ result })
      }
      case 'menu.item.save': {
        const input = menuItemSchema.parse(body.payload)
        const item = await saveMenuItem(input)
        return NextResponse.json({ item })
      }
      case 'menu.item.delete': {
        const { id } = idSchema.parse(body.payload)
        await deleteMenuItem(id)
        return NextResponse.json({ ok: true })
      }
      case 'menu.category.save': {
        const input = categorySchema.parse(body.payload)
        await saveCategory(input)
        return NextResponse.json({ ok: true })
      }
      case 'menu.category.delete': {
        const { id } = idSchema.parse(body.payload)
        await deleteCategory(id)
        return NextResponse.json({ ok: true })
      }
      case 'table.save': {
        const input = tableSchema.parse(body.payload)
        await saveTable(input)
        return NextResponse.json({ ok: true })
      }
      case 'table.delete': {
        const { id } = idSchema.parse(body.payload)
        await deleteTable(id)
        return NextResponse.json({ ok: true })
      }
      case 'staff.create': {
        const input = staffCreateSchema.parse(body.payload)
        const staff = await createStaff(input, context.actualRole, context.user.id)
        return NextResponse.json({ staff })
      }
      case 'staff.update': {
        const input = staffUpdateSchema.parse(body.payload)
        await updateStaff(input, context.actualRole, context.user.id)
        return NextResponse.json({ staff: await listStaff() })
      }
      case 'staff.remove': {
        const { id } = idSchema.parse(body.payload)
        await removeStaff(id, context.user.id, context.actualRole)
        return NextResponse.json({ staff: await listStaff() })
      }
      case 'device.create': {
        const input = deviceCreateSchema.parse(body.payload)
        const device = await createDevice(input)
        return NextResponse.json({ device })
      }
      case 'device.revoke': {
        const { id } = idSchema.parse(body.payload)
        await revokeDevice(id)
        return NextResponse.json({ ok: true })
      }
      case 'device.delete': {
        const { id } = idSchema.parse(body.payload)
        await deleteDevice(id)
        return NextResponse.json({ ok: true })
      }
      case 'device.refreshCode': {
        const { id } = idSchema.parse(body.payload)
        const device = await refreshPairCode(id)
        return NextResponse.json({ device })
      }
      case 'settings.update': {
        const current = await getPosSettings()
        const patch = sanitizeSettingsPatch(current, body.payload) as Partial<PosSettings>
        const settings = await updatePosSettings(patch)
        return NextResponse.json({ settings })
      }
      default:
        throw new BadRequestError('Unknown admin action.')
    }
  } catch (error) {
    return jsonError(error)
  }
}
