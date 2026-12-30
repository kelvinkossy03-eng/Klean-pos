import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { DEFAULT_POS_SETTINGS } from '@/lib/pos/types'
import { applyBusinessDefaults, DEFAULT_BUSINESS_CATEGORIES, isBusinessType } from '@/lib/pos/business'

function makeSlug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70) || 'restaurant'
}

export async function POST(request: Request) {
  const client = await pool.connect()
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    if (!userId) return NextResponse.json({ error: 'Sign in to finish setup.' }, { status: 401 })

    const body = await readJson(request) as Record<string, unknown>
    const restaurantName = typeof body.restaurantName === 'string' ? body.restaurantName.trim().slice(0, 120) : ''
    if (restaurantName.length < 2) throw new BadRequestError('Enter a valid business name.')
    const businessType = body.businessType === undefined ? 'restaurant' : body.businessType
    if (!isBusinessType(businessType)) throw new BadRequestError('Choose a supported business type.')

    const branchName = typeof body.branch === 'string' && body.branch.trim()
      ? body.branch.trim().slice(0, 100)
      : 'Main Branch'
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : ''
    const address = typeof body.address === 'string' ? body.address.trim().slice(0, 180) : ''
    const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : ''
    const state = typeof body.state === 'string' ? body.state.trim().slice(0, 80) : ''

    await client.query('BEGIN')
    const profile = await client.query<{ id: number; restaurant_id: number | null }>(
      'SELECT id, restaurant_id FROM staff_profiles WHERE user_id = $1 FOR UPDATE',
      [userId],
    )
    if (!profile.rows[0]) {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'Your staff account has not finished initializing. Sign in again and retry.' }, { status: 409 })
    }
    if (profile.rows[0].restaurant_id) {
      await client.query('ROLLBACK')
      return NextResponse.json({ error: 'This account is already connected to a restaurant. Open your existing dashboard instead.' }, { status: 409 })
    }

    const branchSettings = applyBusinessDefaults({
      ...DEFAULT_POS_SETTINGS,
      restaurant: {
        ...DEFAULT_POS_SETTINGS.restaurant,
        name: restaurantName,
        branch: branchName,
        phone,
        address,
        city,
        state,
      },
    }, businessType)

    let slug = makeSlug(restaurantName)
    const collision = await client.query('SELECT 1 FROM pos_restaurants WHERE slug = $1 LIMIT 1', [slug])
    if (collision.rowCount) slug = `${slug}-${randomBytes(3).toString('hex')}`

    const restaurant = await client.query<{ id: number }>(
      `INSERT INTO pos_restaurants (name, slug, owner_user_id, plan, status)
       VALUES ($1, $2, $3, 'starter', 'active') RETURNING id`,
      [restaurantName, slug, userId],
    )
    const restaurantId = Number(restaurant.rows[0].id)
    const branch = await client.query<{ id: number }>(
      `INSERT INTO pos_branches (restaurant_id, name, slug, branch_code, address, city, state, phone)
       VALUES ($1, $2, 'main', 'MAIN', $3, $4, $5, $6) RETURNING id`,
      [restaurantId, branchName, address, city, state, phone],
    )
    const branchId = Number(branch.rows[0].id)
    for (const [index, categoryName] of DEFAULT_BUSINESS_CATEGORIES[businessType].entries()) {
      await client.query(
        `INSERT INTO pos_categories (restaurant_id, branch_id, name, description, station_default, sort_order, active)
         VALUES ($1, $2, $3, '', 'kitchen', $4, true)`,
        [restaurantId, branchId, categoryName, index],
      )
    }

    await client.query(
      `UPDATE staff_profiles
          SET restaurant_id = $1, branch_id = $2, role = 'admin',
              requested_role = NULL, status = 'active', updated_at = now()
        WHERE user_id = $3`,
      [restaurantId, branchId, userId],
    )
    await client.query(
      `INSERT INTO pos_restaurant_memberships (restaurant_id, user_id, role, status)
       VALUES ($1, $2, 'admin', 'active')
       ON CONFLICT (restaurant_id, user_id) DO UPDATE SET role='admin', status='active', updated_at=now()`,
      [restaurantId, userId],
    )
    await client.query(
      `INSERT INTO pos_branch_settings (branch_id, data)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (branch_id) DO UPDATE SET data=EXCLUDED.data, updated_at=now()`,
      [branchId, JSON.stringify(branchSettings)],
    )
    await client.query(
      `INSERT INTO pos_branch_memberships (branch_id, user_id, can_manage_staff, can_manage_menu, can_manage_reports)
       VALUES ($1, $2, true, true, true)
       ON CONFLICT (branch_id, user_id) DO NOTHING`,
      [branchId, userId],
    )
    await client.query(
      `INSERT INTO pos_audit_log (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, $4, 'restaurant.created', 'restaurant', $1::text, $5::jsonb)`,
      [restaurantId, branchId, userId, session.user.name ?? '', JSON.stringify({ plan: 'starter', initialBranch: branchName, businessType })],
    )
    await client.query('COMMIT')

    const response = NextResponse.json({
      ok: true,
      restaurant: { id: restaurantId, name: restaurantName, plan: 'starter', businessType },
      branch: { id: branchId, name: branchName },
    })
    response.cookies.set('pos_branch_id', String(branchId), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    })
    return response
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    return jsonError(error)
  } finally {
    client.release()
  }
}
