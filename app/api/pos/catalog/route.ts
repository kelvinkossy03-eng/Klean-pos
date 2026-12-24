import { NextResponse } from 'next/server'
import { getCatalog } from '@/lib/pos/admin'
import { jsonError } from '@/lib/pos/http'
import { requireApiStaff } from '@/lib/pos/session'
import { FLOOR_ROLES } from '@/lib/pos/types'

export async function GET() {
  try {
    const { context } = await requireApiStaff()
    const catalog = await getCatalog()
    // Kitchen/bar teams use the station-ticket API, not the full customer/order feed.
    if (!FLOOR_ROLES.includes(context.actualRole)) catalog.activeOrders = []
    return NextResponse.json({ catalog, now: new Date().toISOString() })
  } catch (error) {
    return jsonError(error)
  }
}
