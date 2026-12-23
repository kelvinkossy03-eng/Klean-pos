import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { posPool } from '@/lib/pos/db'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { hashPin, isValidPin } from '@/lib/pos/pin'
import { getPosSession, loadStaffByUserId, requireApiStaff } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import type { StaffRole } from '@/lib/pos/types'

const SIGN_UP_ROLES: StaffRole[] = ['waiter', 'cashier', 'kitchen', 'bar']

function normalizeUid(value: string): string {
  const uid = value.trim().toUpperCase().replace(/[^0-9A-F]/g, '')
  if (uid.length < 4 || uid.length > 32) throw new BadRequestError('Card UID should be 4-32 hex characters.')
  return uid
}

export async function GET() {
  try {
    const result = await getPosSession(null)
    const settings = await getPosSettings()
    if (result.state === 'anonymous') {
      return NextResponse.json({ state: 'anonymous', signUp: { open: settings.staff.selfSignUp, roles: settings.staff.allowedSignUpRoles } })
    }
    if (result.state === 'inactive') {
      return NextResponse.json({
        state: 'inactive',
        staff: result.staff,
        signUp: { open: settings.staff.selfSignUp, roles: settings.staff.allowedSignUpRoles },
      })
    }
    return NextResponse.json({
      state: 'active',
      context: result.context,
      signUp: { open: settings.staff.selfSignUp, roles: settings.staff.allowedSignUpRoles },
    })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as { action?: unknown; pin?: unknown; uid?: unknown; phone?: unknown; requestedRole?: unknown }
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'claim') {
      throw new BadRequestError('Staff sign-up requires a branch invitation code. Ask your restaurant manager to create one and use the invitation link.')
    }

    const { staffRow } = await requireApiStaff()

    if (action === 'set_pin') {
      const pin = typeof body.pin === 'string' ? body.pin.trim() : ''
      if (!isValidPin(pin)) throw new BadRequestError('PIN must be 4 to 6 digits.')
      await posPool.query('UPDATE staff_profiles SET pin_hash = $1, pin_updated_at = now(), updated_at = now() WHERE id = $2', [
        hashPin(pin),
        staffRow.id,
      ])
      return NextResponse.json({ ok: true, hasPin: true })
    }

    if (action === 'register_nfc') {
      const uid = normalizeUid(typeof body.uid === 'string' ? body.uid : '')
      const clash = await posPool.query('SELECT 1 FROM staff_profiles WHERE upper(nfc_uid) = $1 AND id <> $2', [uid, staffRow.id])
      if (clash.rowCount) throw new BadRequestError('That card is already assigned to another staff member.')
      await posPool.query('UPDATE staff_profiles SET nfc_uid = $1, updated_at = now() WHERE id = $2', [uid, staffRow.id])
      return NextResponse.json({ ok: true, nfcUid: uid })
    }

    if (action === 'clear_nfc') {
      await posPool.query('UPDATE staff_profiles SET nfc_uid = NULL, updated_at = now() WHERE id = $1', [staffRow.id])
      return NextResponse.json({ ok: true, nfcUid: null })
    }

    throw new BadRequestError('Unknown request.')
  } catch (error) {
    return jsonError(error)
  }
}
