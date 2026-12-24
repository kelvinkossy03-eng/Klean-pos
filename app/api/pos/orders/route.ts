import { NextResponse } from 'next/server'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { createOrder, getOrderByClientId, listOrders, type CreateOrderInput } from '@/lib/pos/orders'
import { ApiAuthError, requireApiStaff } from '@/lib/pos/session'
import { FLOOR_ROLES } from '@/lib/pos/types'
import { getPosSettings } from '@/lib/pos/settings'

function toOrderInput(value: unknown): CreateOrderInput {
  if (!value || typeof value !== 'object') throw new BadRequestError('Invalid order payload.')
  const input = value as Partial<CreateOrderInput>
  if (typeof input.clientId !== 'string' || !input.clientId.trim()) throw new BadRequestError('An order is missing its reference.')
  if (!Array.isArray(input.items)) throw new BadRequestError('An order is missing its items.')
  return {
    clientId: input.clientId.slice(0, 80),
    orderType: input.orderType === 'takeaway' || input.orderType === 'delivery' ? input.orderType : 'dine_in',
    tableId: typeof input.tableId === 'number' ? input.tableId : null,
    guestName: typeof input.guestName === 'string' ? input.guestName.slice(0, 80) : null,
    guestPhone: typeof input.guestPhone === 'string' ? input.guestPhone.slice(0, 32) : null,
    guestCount: typeof input.guestCount === 'number' && Number.isFinite(input.guestCount) ? Math.max(1, Math.min(40, Math.floor(input.guestCount))) : null,
    notes: typeof input.notes === 'string' ? input.notes.slice(0, 500) : '',
    items: input.items.slice(0, 60).map((item) => ({
      menuItemId: Number((item as { menuItemId?: unknown })?.menuItemId),
      quantity: Number((item as { quantity?: unknown })?.quantity),
      optionIds: Array.isArray((item as { optionIds?: unknown })?.optionIds)
        ? ((item as { optionIds: unknown[] }).optionIds.filter((id): id is string => typeof id === 'string').slice(0, 20))
        : [],
      notes: typeof (item as { notes?: unknown })?.notes === 'string' ? ((item as { notes: string }).notes.slice(0, 240)) : '',
      plateNumber: Number.isFinite(Number((item as { plateNumber?: unknown })?.plateNumber)) ? Math.max(1, Math.min(40, Math.floor(Number((item as { plateNumber?: unknown }).plateNumber)))) : 1,
    })),
    discountPercent: typeof input.discountPercent === 'number' ? input.discountPercent : 0,
    tipNaira: typeof input.tipNaira === 'number' ? input.tipNaira : 0,
    payment:
      input.payment && typeof input.payment === 'object' && typeof input.payment.method === 'string'
        ? { method: input.payment.method, amountPaidNaira: Number(input.payment.amountPaidNaira) || 0 }
        : null,
    source: input.source === 'offline' || input.source === 'online' ? input.source : 'pos',
    deviceId: typeof input.deviceId === 'number' ? input.deviceId : null,
    offlineCreatedAt: typeof input.offlineCreatedAt === 'string' ? input.offlineCreatedAt : null,
    orderNumber: typeof input.orderNumber === 'string' ? input.orderNumber : null,
  }
}

export async function GET(request: Request) {
  try {
    const { context } = await requireApiStaff()
    if (!FLOOR_ROLES.includes(context.actualRole)) {
      throw new ApiAuthError('Your role cannot access customer order records.', 403)
    }
    const scopeParam = new URL(request.url).searchParams.get('scope')
    const scope = scopeParam === 'today' || scopeParam === 'all' ? scopeParam : 'active'
    const orders = await listOrders({ scope, limit: scope === 'today' ? 200 : 150 })
    return NextResponse.json({ orders, now: new Date().toISOString() })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: Request) {
  try {
    const { context } = await requireApiStaff()
    if (!FLOOR_ROLES.includes(context.actualRole)) {
      throw new ApiAuthError('Your role cannot create customer orders.', 403)
    }
    const actor = { userId: context.user.id, name: context.user.name, role: context.actualRole }
    const body = (await readJson(request)) as { orders?: unknown; order?: unknown } & Record<string, unknown>

    // Offline sync sends a batch of queued orders in one go.
    if (Array.isArray(body.orders)) {
      const created: unknown[] = []
      const skipped: string[] = []
      const failed: { clientId: string; error: string }[] = []
      const settings = await getPosSettings()
      const maxQueued = Math.max(1, settings.offline.maxQueuedOrders)
      const batch = body.orders.slice(0, maxQueued)
      for (const raw of body.orders.slice(maxQueued)) {
        const clientId = String((raw as { clientId?: unknown })?.clientId ?? 'unknown')
        failed.push({ clientId, error: `Offline queue limit is ${maxQueued} orders. Sync this one separately.` })
      }
      for (const raw of batch) {
        try {
          const input = toOrderInput(raw)
          if (input.deviceId == null && context.pairedDevice) input.deviceId = context.pairedDevice.id
          const existing = await getOrderByClientId(input.clientId)
          if (existing) {
            skipped.push(input.clientId)
            continue
          }
          created.push(await createOrder({ ...input, source: 'offline' }, actor))
        } catch (error) {
          const clientId = String((raw as { clientId?: unknown })?.clientId ?? 'unknown')
          failed.push({ clientId, error: error instanceof Error ? error.message : 'Could not save order.' })
        }
      }
      return NextResponse.json({ orders: created, skipped, failed })
    }

    const input = toOrderInput(body.order ?? body)
    if (input.deviceId == null && context.pairedDevice) input.deviceId = context.pairedDevice.id
    const order = await createOrder(input, actor)
    return NextResponse.json({ order })
  } catch (error) {
    return jsonError(error)
  }
}
