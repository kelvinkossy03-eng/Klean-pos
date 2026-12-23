import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { posPool } from '@/lib/pos/db'
import { updatePosSettings } from '@/lib/pos/settings'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { loadStaffByUserId } from '@/lib/pos/session'

export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return NextResponse.json({ error: 'Sign in to finish setup.' }, { status: 401 })

    const staff = await loadStaffByUserId(userId)
    if (!staff || staff.role !== 'admin' || staff.status !== 'active') {
      return NextResponse.json({ error: 'Only the first restaurant owner can complete initial setup.' }, { status: 403 })
    }

    const body = await readJson(request) as Record<string, unknown>
    const restaurantName = typeof body.restaurantName === 'string' ? body.restaurantName.trim().slice(0, 120) : ''
    if (restaurantName.length < 2) throw new BadRequestError('Enter a valid restaurant name.')

    const count = await posPool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM staff_profiles WHERE role = 'admin' AND status = 'active'",
    )
    if ((count.rows[0]?.count ?? 0) !== 1) {
      return NextResponse.json({ error: 'Restaurant owner setup is already complete.' }, { status: 409 })
    }

    await updatePosSettings({
      restaurant: {
        name: restaurantName,
        branch: typeof body.branch === 'string' ? body.branch.trim().slice(0, 100) : '',
        phone: typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '',
        address: typeof body.address === 'string' ? body.address.trim().slice(0, 180) : '',
        city: typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '',
        state: typeof body.state === 'string' ? body.state.trim().slice(0, 80) : '',
      },
    })
    return NextResponse.json({ ok: true })
  } catch (error) {
    return jsonError(error)
  }
}
