import { NextResponse } from 'next/server'
import { createSessionForUser } from '@/lib/pos/auth-cookie'
import { pool } from '@/lib/db'
import { devicePolicyMessage, isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { verifyPin } from '@/lib/pos/pin'
import { getPairedDevice } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import type { StaffRole } from '@/lib/pos/types'
import { checkRateLimit, clearRateLimit, clientKey } from '@/lib/server/rate-limit'

const RATE_WINDOW_MS = 5 * 60 * 1000
const IP_ATTEMPT_LIMIT = 120
const STAFF_ATTEMPT_LIMIT = 8

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as { staffCode?: unknown; staffId?: unknown; pin?: unknown }
    const staffCode = typeof body.staffCode === 'string' ? body.staffCode.trim().toUpperCase().slice(0, 32) : ''
    const staffId = typeof body.staffId === 'number' && Number.isSafeInteger(body.staffId) && body.staffId > 0 ? body.staffId : null
    const pin = typeof body.pin === 'string' ? body.pin.trim() : ''
    if ((!staffCode && staffId === null) || !/^\d{4,6}$/.test(pin)) {
      throw new BadRequestError('Enter your staff code and 4 to 6 digit PIN.')
    }

    const settings = await getPosSettings()
    const pairedDevice = await getPairedDevice()
    if (!pairedDevice?.branchId || !pairedDevice.restaurantId) {
      throw new BadRequestError('Pair this terminal with the restaurant before staff PIN sign-in.')
    }
    if (settings.operation.staffIdentification === 'nfc' || settings.operation.staffIdentification === 'account' || settings.devices.terminalAuth === 'nfc') {
      throw new BadRequestError('PIN sign-in is switched off here. Tap your NFC card instead.')
    }
    if (staffId !== null && !settings.staff.showOnTerminal) {
      throw new BadRequestError('The staff grid is switched off. Enter your staff code instead.')
    }

    // Resolve the account before checking the per-staff limiter. Both the staff-grid
    // ID and manually entered staff code must consume the same canonical account key.
    const result = await pool.query<{ user_id: string; status: string; pin_hash: string | null; role: StaffRole }>(
      staffId !== null
        ? `SELECT sp.user_id, sp.status, sp.pin_hash, sp.role
             FROM staff_profiles sp
             JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active'
            WHERE sp.id=$1 AND sp.restaurant_id=$3
              AND (rm.role IN ('admin','director') OR EXISTS (SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$2 AND bm.user_id=sp.user_id))
            LIMIT 1`
        : `SELECT sp.user_id, sp.status, sp.pin_hash, sp.role
             FROM staff_profiles sp
             JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active'
            WHERE upper(sp.staff_code)=$1 AND sp.restaurant_id=$3
              AND (rm.role IN ('admin','director') OR EXISTS (SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$2 AND bm.user_id=sp.user_id))
            LIMIT 1`,
      staffId !== null
        ? [staffId, pairedDevice.branchId, pairedDevice.restaurantId]
        : [staffCode, pairedDevice.branchId, pairedDevice.restaurantId],
    )
    const row = result.rows[0]
    const ipLimitKey = `staff-auth-ip:${clientKey(request)}`
    const accountIdentity = row?.user_id ?? (staffId !== null ? `id:${staffId}` : staffCode)
    const staffLimitKey = `staff-auth:${pairedDevice.restaurantId}:${accountIdentity}`

    // Consume attempts atomically before doing expensive PIN verification.
    // The IP bucket is shared with NFC, and the account bucket is shared by
    // staff ID, staff code, and NFC UID once the account is resolved.
    const ipLimit = await checkRateLimit(ipLimitKey, IP_ATTEMPT_LIMIT, RATE_WINDOW_MS)
    if (!ipLimit.allowed) {
      return NextResponse.json({ error: 'Too many sign-in attempts from this device/network. Wait a few minutes and try again.' }, { status: 429 })
    }
    const staffLimit = await checkRateLimit(staffLimitKey, STAFF_ATTEMPT_LIMIT, RATE_WINDOW_MS)
    if (!staffLimit.allowed) {
      return NextResponse.json({ error: 'Too many attempts for this staff account. Wait a few minutes and try again.' }, { status: 429 })
    }

    if (!row || !verifyPin(pin, row.pin_hash)) {
      throw new BadRequestError('Staff code or PIN is incorrect.')
    }

    // A successful login clears only this account's counter. Do not let one
    // successful user reset the shared terminal/IP abuse counter for everyone.
    await clearRateLimit(staffLimitKey)

    if (row.status === 'pending') throw new BadRequestError('Your account is still waiting for manager approval.')
    if (row.status !== 'active') throw new BadRequestError('Your account is suspended. Speak to your manager.')
    if (row.role === 'cashier' && !settings.operation.cashierEnabled) {
      throw new BadRequestError('The cashier role is disabled for this restaurant.')
    }
    if (!isDeviceAllowedForRole(settings, pairedDevice, row.role)) {
      throw new BadRequestError(devicePolicyMessage(settings, pairedDevice))
    }

    await createSessionForUser(row.user_id)
    return NextResponse.json({ ok: true, role: row.role })
  } catch (error) {
    return jsonError(error)
  }
}
