import { NextResponse } from 'next/server'
import { createSessionForUser } from '@/lib/pos/auth-cookie'
import { pool } from '@/lib/db'
import { devicePolicyMessage, isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { verifyPin } from '@/lib/pos/pin'
import { getPairedDevice } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import type { StaffRole } from '@/lib/pos/types'
import { clearRateLimit, clientKey, isRateLimited, recordRateLimitFailure } from '@/lib/server/rate-limit'

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as { staffCode?: unknown; staffId?: unknown; pin?: unknown }
    const staffCode = typeof body.staffCode === 'string' ? body.staffCode.trim().toUpperCase() : ''
    const staffId = typeof body.staffId === 'number' && Number.isInteger(body.staffId) ? body.staffId : null
    const pin = typeof body.pin === 'string' ? body.pin.trim() : ''
    if ((!staffCode && staffId === null) || !pin) throw new BadRequestError('Enter your staff code and PIN.')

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
    if (staffId !== null && !pairedDevice) {
      throw new BadRequestError('Pick staff from the grid only on a paired terminal. Enter your staff code instead.')
    }

    const identifier = staffId !== null ? `id:${staffId}` : staffCode
    const ipLimitKey = `pin-ip:${clientKey(request)}`
    const staffLimitKey = `pin:${pairedDevice.restaurantId}:${identifier}`
    if (await isRateLimited(ipLimitKey, 120, 5 * 60 * 1000) || await isRateLimited(staffLimitKey, 8, 5 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many incorrect sign-in attempts. Wait a few minutes and try again.' }, { status: 429 })
    }

    const result = await pool.query<{ user_id: string; status: string; pin_hash: string | null; role: StaffRole }>(
      staffId !== null
        ? `SELECT sp.user_id, sp.status, sp.pin_hash, sp.role FROM staff_profiles sp JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active' WHERE sp.id=$1 AND sp.restaurant_id=$3 AND (rm.role IN ('admin','director') OR EXISTS (SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$2 AND bm.user_id=sp.user_id)) LIMIT 1`
        : `SELECT sp.user_id, sp.status, sp.pin_hash, sp.role FROM staff_profiles sp JOIN pos_restaurant_memberships rm ON rm.restaurant_id=sp.restaurant_id AND rm.user_id=sp.user_id AND rm.status='active' WHERE upper(sp.staff_code)=$1 AND sp.restaurant_id=$3 AND (rm.role IN ('admin','director') OR EXISTS (SELECT 1 FROM pos_branch_memberships bm WHERE bm.branch_id=$2 AND bm.user_id=sp.user_id)) LIMIT 1`,
      staffId !== null
        ? [staffId, pairedDevice.branchId, pairedDevice.restaurantId]
        : [staffCode, pairedDevice.branchId, pairedDevice.restaurantId],
    )
    const row = result.rows[0]
    if (!row || !verifyPin(pin, row.pin_hash)) {
      await Promise.all([
        recordRateLimitFailure(ipLimitKey, 120, 5 * 60 * 1000),
        recordRateLimitFailure(staffLimitKey, 8, 5 * 60 * 1000),
      ])
      throw new BadRequestError('Staff code or PIN is incorrect.')
    }
    await Promise.all([clearRateLimit(ipLimitKey), clearRateLimit(staffLimitKey)])
    if (row.status === 'pending') throw new BadRequestError('Your account is still waiting for manager approval.')
    if (row.status !== 'active') throw new BadRequestError('Your account is suspended. Speak to your manager.')

    if (row.role === 'cashier' && !settings.operation.cashierEnabled) throw new BadRequestError('The cashier role is disabled for this restaurant.')
    if (!isDeviceAllowedForRole(settings, pairedDevice, row.role)) {
      throw new BadRequestError(devicePolicyMessage(settings, pairedDevice))
    }

    await createSessionForUser(row.user_id)
    return NextResponse.json({ ok: true, role: row.role })
  } catch (error) {
    return jsonError(error)
  }
}
