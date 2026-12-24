import { NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { jsonError } from '@/lib/pos/http'
import { getPairedDevice } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import { checkRateLimit, clientKey } from '@/lib/server/rate-limit'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    if (!(await checkRateLimit(`terminal:${clientKey(request)}`, 120, 60 * 1000)).allowed) {
      return NextResponse.json({ staff: [] })
    }
    const [settings, device] = await Promise.all([getPosSettings(), getPairedDevice()])
    if (!device?.branchId || !device.restaurantId || settings.operation.staffIdentification === 'nfc' || settings.operation.staffIdentification === 'account' || settings.devices.terminalLogin !== 'grid' || !settings.staff.showOnTerminal) {
      return NextResponse.json({ staff: [] })
    }
    const result = await pool.query<{
      id: number
      name: string
      role: string
      pin_hash: string | null
      nfc_uid: string | null
    }>(
      `SELECT sp.id, u.name, sp.role, sp.pin_hash, sp.nfc_uid
         FROM staff_profiles sp
         JOIN "user" u ON u.id = sp.user_id
        JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active'
        WHERE sp.status = 'active' AND sp.restaurant_id = $2
          AND (rm.role IN ('admin','director') OR EXISTS (SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$1 AND bm.user_id=sp.user_id))
        ORDER BY sp.role, u.name
        LIMIT 60`,
      [device.branchId, device.restaurantId],
    )
    return NextResponse.json({
      staff: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        role: row.role,
        hasPin: Boolean(row.pin_hash) && settings.devices.terminalAuth !== 'nfc',
        canTapCard: Boolean(row.nfc_uid) && settings.devices.terminalAuth !== 'pin',
      })),
    })
  } catch (error) {
    return jsonError(error)
  }
}
