import { NextResponse } from 'next/server'
import { createSessionForUser } from '@/lib/pos/auth-cookie'
import { posPool } from '@/lib/pos/db'
import { devicePolicyMessage, isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { getPairedDevice } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import type { StaffRole } from '@/lib/pos/types'
import { checkRateLimit, clientKey } from '@/lib/server/rate-limit'

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as { uid?: unknown }
    const uid = typeof body.uid === 'string' ? body.uid.trim().toUpperCase().replace(/[^0-9A-F]/g, '') : ''
    if (uid.length < 4 || uid.length > 32) throw new BadRequestError('That card ID does not look right.')

    const settings = await getPosSettings()
    if (settings.devices.terminalAuth === 'pin') {
      throw new BadRequestError('NFC sign-in is switched off here. Enter your staff code and PIN instead.')
    }

    if (!checkRateLimit(`nfc:${clientKey(request)}`, 20, 5 * 60 * 1000).allowed) {
      return NextResponse.json({ error: 'Too many attempts. Wait a few minutes and try again.' }, { status: 429 })
    }

    const result = await posPool.query<{ user_id: string; status: string; role: StaffRole }>(
      'SELECT user_id, status, role FROM staff_profiles WHERE upper(nfc_uid) = $1 LIMIT 1',
      [uid],
    )
    const row = result.rows[0]
    if (!row) throw new BadRequestError('This card is not registered to any staff member.')
    if (row.status === 'pending') throw new BadRequestError('Your account is still waiting for manager approval.')
    if (row.status !== 'active') throw new BadRequestError('Your account is suspended. Speak to your manager.')

    const pairedDevice = await getPairedDevice()
    if (!isDeviceAllowedForRole(settings, pairedDevice, row.role)) {
      throw new BadRequestError(devicePolicyMessage(settings, pairedDevice))
    }

    await createSessionForUser(row.user_id)
    return NextResponse.json({ ok: true, role: row.role })
  } catch (error) {
    return jsonError(error)
  }
}
