import { NextResponse } from 'next/server'
import { posPool } from '@/lib/pos/db'
import { jsonError } from '@/lib/pos/http'
import { getPairedDevice } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import { checkRateLimit, clientKey } from '@/lib/server/rate-limit'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    if (!checkRateLimit(`terminal:${clientKey(request)}`, 120, 60 * 1000).allowed) {
      return NextResponse.json({ staff: [] })
    }
    const [settings, device] = await Promise.all([getPosSettings(), getPairedDevice()])
    if (!device || settings.devices.terminalLogin !== 'grid' || !settings.staff.showOnTerminal) {
      return NextResponse.json({ staff: [] })
    }
    const result = await posPool.query<{
      id: number
      name: string
      role: string
      pin_hash: string | null
      nfc_uid: string | null
    }>(
      `SELECT sp.id, u.name, sp.role, sp.pin_hash, sp.nfc_uid
         FROM staff_profiles sp
         JOIN "user" u ON u.id = sp.user_id
        WHERE sp.status = 'active'
        ORDER BY sp.role, u.name
        LIMIT 60`,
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
