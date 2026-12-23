import { NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { createSessionForUser } from '@/lib/pos/auth-cookie'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { devicePolicyMessage, isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { getPairedDevice } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import type { StaffRole } from '@/lib/pos/types'
import { checkRateLimit, clientKey } from '@/lib/server/rate-limit'

export async function POST(request: Request) {
  try {
    const body = await readJson(request) as { uid?: unknown }
    const uid = typeof body.uid === 'string'
      ? body.uid.trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 32)
      : ''
    if (uid.length < 4) throw new BadRequestError('Enter or scan a valid NFC card UID.')

    const device = await getPairedDevice()
    if (!device?.branchId || !device.restaurantId) {
      throw new BadRequestError('Pair this terminal with the restaurant before NFC sign-in.')
    }
    const settings = await getPosSettings()
    if (settings.operation.staffIdentification === 'pin' || settings.operation.staffIdentification === 'account' || settings.devices.terminalAuth === 'pin') {
      throw new BadRequestError('NFC sign-in is switched off here. Use your staff PIN instead.')
    }
    if (!checkRateLimit(`nfc-ip:${clientKey(request)}`, 30, 5 * 60 * 1000).allowed || !checkRateLimit(`nfc:${clientKey(request)}:${uid}`, 8, 5 * 60 * 1000).allowed) {
      return NextResponse.json({ error: 'Too many card attempts. Wait a few minutes and try again.' }, { status: 429 })
    }

    const result = await pool.query<{ user_id: string; status: string; role: StaffRole }>(
      `SELECT sp.user_id, sp.status, sp.role
         FROM staff_profiles sp
         JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active'
        WHERE upper(sp.nfc_uid)=$1 AND sp.restaurant_id=$3
          AND (rm.role IN ('admin','director') OR EXISTS (SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$2 AND bm.user_id=sp.user_id))
        LIMIT 1`,
      [uid, device.branchId, device.restaurantId],
    )
    const staff = result.rows[0]
    if (!staff) throw new BadRequestError('This NFC card is not registered for this restaurant branch.')
    if (staff.status === 'pending') throw new BadRequestError('Your staff account is still waiting for manager approval.')
    if (staff.status !== 'active') throw new BadRequestError('Your staff account is suspended. Speak to your manager.')
    if (staff.role === 'cashier' && !settings.operation.cashierEnabled) {
      throw new BadRequestError('The cashier role is disabled for this restaurant.')
    }
    if (!isDeviceAllowedForRole(settings, device, staff.role)) {
      throw new BadRequestError(devicePolicyMessage(settings, device))
    }

    await createSessionForUser(staff.user_id)
    return NextResponse.json({ ok: true, role: staff.role })
  } catch (error) {
    return jsonError(error)
  }
}
