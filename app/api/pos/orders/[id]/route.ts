import { NextResponse } from 'next/server'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { cancelOrder, getOrderById, payOrder, queueReceiptJob, refundOrder } from '@/lib/pos/orders'
import { ApiAuthError, requireApiStaff } from '@/lib/pos/session'
import { FLOOR_ROLES, MANAGEMENT_ROLES, type PaymentMethod } from '@/lib/pos/types'

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'transfer', 'pos_card']

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { context } = await requireApiStaff()
    if (!FLOOR_ROLES.includes(context.actualRole)) {
      throw new ApiAuthError('Your role cannot access customer order records.', 403)
    }
    const id = Number((await params).id)
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('Order not found.')
    const order = await getOrderById(id)
    if (!order) throw new BadRequestError('Order not found.')
    return NextResponse.json({ order })
  } catch (error) {
    return jsonError(error)
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { context } = await requireApiStaff()
    const id = Number((await params).id)
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestError('Order not found.')
    const actor = { userId: context.user.id, name: context.user.name, role: context.actualRole }
    const body = (await readJson(request)) as { action?: unknown; method?: unknown; amountPaidNaira?: unknown; reason?: unknown; reference?: unknown; fundsReturned?: unknown }

    if (body.action === 'pay') {
      if (!FLOOR_ROLES.includes(actor.role)) throw new ApiAuthError('You cannot take payments for this order.', 403)
      const method = typeof body.method === 'string' ? (body.method as PaymentMethod) : null
      if (!method || !PAYMENT_METHODS.includes(method)) throw new BadRequestError('Choose a payment method.')
      const order = await payOrder(id, { method, amountPaidNaira: Number(body.amountPaidNaira) || 0 }, actor)
      return NextResponse.json({ order })
    }

    if (body.action === 'cancel') {
      const order = await cancelOrder(id, typeof body.reason === 'string' ? body.reason : '', actor)
      return NextResponse.json({ order })
    }

    if (body.action === 'refund') {
      if (!MANAGEMENT_ROLES.includes(actor.role)) throw new ApiAuthError('Only a manager can record a refund.', 403)
      if (body.fundsReturned !== true) throw new BadRequestError('Confirm that the customer has already received the refund before recording it.')
      const order = await refundOrder(
        id,
        typeof body.reference === 'string' ? body.reference : '',
        typeof body.reason === 'string' ? body.reason : '',
        true,
        actor,
      )
      return NextResponse.json({ order })
    }
    if (body.action === 'receipt') {
      if (!FLOOR_ROLES.includes(actor.role)) throw new ApiAuthError('Your role cannot print customer receipts.', 403)
      await queueReceiptJob(id)
      return NextResponse.json({ ok: true })
    }

    throw new BadRequestError('Unknown order action.')
  } catch (error) {
    return jsonError(error)
  }
}
