import { NextResponse } from 'next/server'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { applyTicketAction, listStationOrders, type TicketAction } from '@/lib/pos/orders'
import { requireApiStaff } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'

const ACTIONS: TicketAction[] = ['prepare', 'ready', 'serve', 'reprint']

export async function GET(request: Request) {
  try {
    await requireApiStaff()
    const station = new URL(request.url).searchParams.get('station')
    if (station !== 'kitchen' && station !== 'bar') throw new BadRequestError('Choose a station.')
    const settings = await getPosSettings()
    const config = settings.stations[station]
    if (!config.enabled || config.mode === 'printer') return NextResponse.json({ orders: [] })
    const orders = await listStationOrders(station)
    return NextResponse.json({ orders })
  } catch (error) {
    return jsonError(error)
  }
}

export async function PATCH(request: Request) {
  try {
    const { context } = await requireApiStaff()
    const body = (await readJson(request)) as { ticketId?: unknown; action?: unknown }
    const ticketId = Number(body.ticketId)
    const action = typeof body.action === 'string' ? (body.action as TicketAction) : null
    if (!Number.isInteger(ticketId) || ticketId <= 0) throw new BadRequestError('Ticket not found.')
    if (!action || !ACTIONS.includes(action)) throw new BadRequestError('Unknown ticket action.')
    const settings = await getPosSettings()
    if (action !== 'reprint' && settings.stations[(await import('@/lib/pos/orders')).applyTicketAction ? 'kitchen' : 'kitchen'].mode === 'printer') {
      // Printer-only workflows are operated from printed tickets, not a display board.
    }
    const order = await applyTicketAction(ticketId, action, {
      userId: context.user.id,
      name: context.user.name,
      role: context.actualRole,
    })
    return NextResponse.json({ order })
  } catch (error) {
    return jsonError(error)
  }
}
