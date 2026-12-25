import { NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { createSessionForUser } from '@/lib/pos/auth-cookie'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { devicePolicyMessage, isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { getPairedDevice } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import { verifyPin } from '@/lib/pos/pin'
import type { StaffRole } from '@/lib/pos/types'
import { checkRateLimit, clearRateLimit, clientKey } from '@/lib/server/rate-limit'

const RATE_WINDOW_MS = 5 * 60 * 1000
const IP_ATTEMPT_LIMIT = 120
const STAFF_ATTEMPT_LIMIT = 8

export async function POST(request: Request) {
  try {
    const body = await readJson(request) as { uid?: unknown; pin?: unknown }
    const uid = typeof body.uid === 'string'
      ? body.uid.trim().toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 32)
      : ''
    const pin = typeof body.pin === 'string' ? body.pin.trim() : ''
    if (uid.length < 4) throw new BadRequestError('Tap or enter a valid NFC card UID.')
    if (!/^\d{4,6}$/.test(pin)) throw new BadRequestError('Enter your 4 to 6 digit staff PIN to verify this card.')

    const device = await getPairedDevice()
    if (!device?.branchId || !device.restaurantId) {
      throw new BadRequestError('Pair this terminal with the restaurant before NFC sign-in.')
    }
    const settings = await getPosSettings()
    if (settings.operation.staffIdentification === 'pin' || settings.operation.staffIdentification === 'account' || settings.devices.terminalAuth === 'pin') {
      throw new BadRequestError('NFC sign-in is switched off here. Use your staff PIN instead.')
    }

    const result = await pool.query<{ user_id: string; status: string; role: StaffRole; pin_hash: string | null }>(
      `SELECT sp.user_id, sp.status, sp.role, sp.pin_hash
         FROM staff_profiles sp
         JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active'
        WHERE upper(sp.nfc_uid)=$1 AND sp.restaurant_id=$3
          AND (rm.role IN ('admin','director') OR EXISTS (SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$2 AND bm.user_id=sp.user_id))
        LIMIT 1`,
      [uid, device.branchId, device.restaurantId],
    )
    const staff = result.rows[0]
    const ipLimitKey = `staff-auth-ip:${clientKey(request)}`
    const accountIdentity = staff?.user_id ?? `card:${uid}`
    // Use the same account-level key regardless of whether the user signs in
    // with a PIN grid, staff code or NFC card.
    const staffLimitKey = `staff-auth:${device.restaurantId}:${accountIdentity}`

    // Consume attempts atomically before doing expensive PIN verification.
    // This same IP bucket is used by PIN sign-in to prevent method switching.
    const ipLimit = await checkRateLimit(ipLimitKey, IP_ATTEMPT_LIMIT, RATE_WINDOW_MS)
    if (!ipLimit.allowed) {
      return NextResponse.json({ error: 'Too many sign-in attempts from this device/network. Wait a few minutes and try again.' }, { status: 429 })
    }
    const staffLimit = await checkRateLimit(staffLimitKey, STAFF_ATTEMPT_LIMIT, RATE_WINDOW_MS)
    if (!staffLimit.allowed) {
      return NextResponse.json({ error: 'Too many attempts for this staff account. Wait a few minutes and try again.' }, { status: 429 })
    }

    if (!staff || !verifyPin(pin, staff.pin_hash)) {
      throw new BadRequestError('Card or staff PIN is incorrect.')
    }
    await clearRateLimit(staffLimitKey)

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
