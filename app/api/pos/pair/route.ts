import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { setDeviceCookie } from '@/lib/pos/auth-cookie'
import { posPool } from '@/lib/pos/db'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { checkRateLimit, clientKey } from '@/lib/server/rate-limit'

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as { code?: unknown }
    const code = typeof body.code === 'string' ? body.code.trim().replace(/\D/g, '') : ''
    if (code.length !== 6) throw new BadRequestError('Enter the 6-digit pairing code.')

    if (!(await checkRateLimit(`pair:${clientKey(request)}`, 10, 5 * 60 * 1000)).allowed) {
      return NextResponse.json({ error: 'Too many attempts. Wait a few minutes and try again.' }, { status: 429 })
    }

    const token = randomBytes(24).toString('hex')
    const result = await posPool.query<{ id: number; name: string; type: string; mode: string; station: string }>(
      `UPDATE pos_devices
          SET token = $1, paired_at = now(), last_seen_at = now(),
              pair_code_expires_at = now()
        WHERE pair_code = $2 AND status = 'active' AND pair_code_expires_at > now()
       RETURNING id, name, type, mode, station`,
      [token, code],
    )
    const device = result.rows[0]
    if (!device) throw new BadRequestError('That pairing code is wrong or has expired. Ask a manager for a new one.')

    await setDeviceCookie(token)
    return NextResponse.json({ ok: true, device })
  } catch (error) {
    return jsonError(error)
  }
}
