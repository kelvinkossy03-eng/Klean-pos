import { NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { createOrder, getOrderByClientId, listOrders, type CreateOrderInput } from '@/lib/pos/orders'
import { ApiAuthError, requireApiStaff } from '@/lib/pos/session'
import { FLOOR_ROLES, type StaffRole } from '@/lib/pos/types'
import { getPosSettings } from '@/lib/pos/settings'
import { verifyPin } from '@/lib/pos/pin'
import { devicePolicyMessage, isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { checkRateLimit, clearRateLimit, clientKey } from '@/lib/server/rate-limit'


const RATE_WINDOW_MS = 5 * 60 * 1000
const IP_ATTEMPT_LIMIT = 120
const STAFF_ATTEMPT_LIMIT = 8

interface SalesDisplayStaffVerification {
  method?: unknown
  uid?: unknown
  staffCode?: unknown
  pin?: unknown
}

async function resolveSalesDisplayActor(
  value: unknown,
  request: Request,
  context: Awaited<ReturnType<typeof requireApiStaff>>['context'],
): Promise<{ userId: string; name: string; role: StaffRole }> {
  if (!value || typeof value !== 'object') throw new BadRequestError('Confirm the staff member before submitting this order.')
  const input = value as SalesDisplayStaffVerification
  const method = input.method === 'nfc' ? 'nfc' : input.method === 'pin' ? 'pin' : null
  const pin = typeof input.pin === 'string' ? input.pin.trim() : ''
  const identifier = method === 'nfc'
    ? (typeof input.uid === 'string' ? input.uid.trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 32) : '')
    : (typeof input.staffCode === 'string' ? input.staffCode.trim().toUpperCase().slice(0, 32) : '')

  if (!method || !identifier || (method === 'nfc' && identifier.length < 4) || (method === 'pin' && identifier.length > 32) || !/^[0-9]{4,6}$/.test(pin)) {
    throw new BadRequestError(method === 'nfc'
      ? 'Tap the staff NFC card and enter its 4 to 6 digit PIN.'
      : 'Enter the staff code and 4 to 6 digit PIN.')
  }

  const column = method === 'nfc' ? 'upper(sp.nfc_uid)' : 'upper(sp.staff_code)'
  const result = await pool.query<{
    user_id: string
    name: string
    status: string
    role: StaffRole
    pin_hash: string | null
  }>(
    `SELECT sp.user_id, u.name, sp.status, sp.role, sp.pin_hash
       FROM staff_profiles sp
       JOIN "user" u ON u.id = sp.user_id
       JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active'
      WHERE ${column}=$1 AND sp.restaurant_id=$2
        AND (rm.role IN ('admin','director') OR EXISTS (
          SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$3 AND bm.user_id=sp.user_id
        ))
      LIMIT 1`,
    [identifier, context.restaurantId, context.branchId],
  )
  const staff = result.rows[0]
  const ipLimitKey = `staff-auth-ip:${clientKey(request)}`
  const staffLimitKey = `staff-auth:${context.restaurantId}:${staff?.user_id ?? `${method}:${identifier}`}`
  const ipLimit = await checkRateLimit(ipLimitKey, IP_ATTEMPT_LIMIT, RATE_WINDOW_MS)
  if (!ipLimit.allowed) {
    throw new ApiAuthError('Too many staff confirmation attempts from this device/network. Wait a few minutes and try again.', 429)
  }
  const staffLimit = await checkRateLimit(staffLimitKey, STAFF_ATTEMPT_LIMIT, RATE_WINDOW_MS)
  if (!staffLimit.allowed) {
    throw new ApiAuthError('Too many attempts for this staff member. Wait a few minutes and try again.', 429)
  }
  if (!staff || !verifyPin(pin, staff.pin_hash)) {
    throw new BadRequestError(method === 'nfc' ? 'NFC card or staff PIN is incorrect.' : 'Staff code or PIN is incorrect.')
  }
  await clearRateLimit(staffLimitKey)

  if (staff.status === 'pending') throw new BadRequestError('This staff account is waiting for manager approval.')
  if (staff.status !== 'active') throw new BadRequestError('This staff account is suspended.')
  if (!FLOOR_ROLES.includes(staff.role)) throw new BadRequestError('This staff role cannot submit customer orders.')
  const settings = await getPosSettings()
  if (staff.role === 'cashier' && !settings.operation.cashierEnabled) {
    throw new BadRequestError('The cashier role is disabled for this restaurant.')
  }
  if (!isDeviceAllowedForRole(settings, context.pairedDevice, staff.role)) {
    throw new BadRequestError(devicePolicyMessage(settings, context.pairedDevice))
  }
  return { userId: staff.user_id, name: staff.name, role: staff.role }
}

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
    const body = (await readJson(request)) as { orders?: unknown; order?: unknown; staffVerification?: unknown } & Record<string, unknown>
    if (body.staffVerification !== undefined && Array.isArray(body.orders)) {
      throw new BadRequestError('Staff confirmation applies to one live Sales Display order at a time.')
    }
    const actor = body.staffVerification === undefined
      ? { userId: context.user.id, name: context.user.name, role: context.actualRole }
      : await resolveSalesDisplayActor(body.staffVerification, request, context)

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
          const existing = await getOrderByClientId(input.clientId, { restaurantId: context.restaurantId, branchId: context.branchId })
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
    const scope = { restaurantId: context.restaurantId, branchId: context.branchId }
    // A client may retry after the server committed but the response was lost.
    // Return the committed order instead of creating a duplicate or surfacing a
    // unique-constraint error. The lookup is always tenant and branch scoped.
    const existing = await getOrderByClientId(input.clientId, scope)
    if (existing) return NextResponse.json({ order: existing, duplicate: true })
    try {
      const order = await createOrder(input, actor)
      return NextResponse.json({ order })
    } catch (error) {
      // Two copies of the same request can race past the first lookup. The
      // unique client_id constraint chooses the winner; re-read only that
      // tenant's order before deciding whether to return the original error.
      if ((error as { code?: string })?.code === '23505') {
        const duplicate = await getOrderByClientId(input.clientId, scope)
        if (duplicate) return NextResponse.json({ order: duplicate, duplicate: true })
      }
      throw error
    }
  } catch (error) {
    return jsonError(error)
  }
}
