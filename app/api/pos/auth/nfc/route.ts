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
    if (settings.devices.terminalAuth === 'pin') {
      throw new BadRequestError('NFC sign-in is switched off here. Use your staff PIN instead.')
    }
    if (!checkRateLimit(`nfc:${clientKey(request)}:${uid}`, 8, 5 * 60 * 1000).allowed) {
      return NextResponse.json({ error: 'Too many card attempts. Wait a few minutes and try again.' }, { status: 429 })
    }

    const result = await pool.query<{ user_id: string; status: string; role: StaffRole }>(
      `SELECT user_id, status, role
         FROM staff_profiles
        WHERE upper(nfc_uid) = $1 AND branch_id = $2 AND restaurant_id = $3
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
