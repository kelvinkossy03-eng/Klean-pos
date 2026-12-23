import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { jsonError, readJson, BadRequestError } from '@/lib/pos/http'
import { requireApiRoles, requireApiStaff } from '@/lib/pos/session'
import { MANAGEMENT_ROLES } from '@/lib/pos/types'

function slugify(value: string): string {
  return value.toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'branch'
}

function setActiveBranch(response: NextResponse, branchId: number) {
  response.cookies.set('pos_branch_id', String(branchId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
  return response
}

export async function GET() {
  try {
    const { context } = await requireApiStaff()
    return NextResponse.json({
      activeBranchId: context.branchId,
      branches: context.branches,
      restaurant: {
        id: context.restaurantId,
        name: context.restaurantName,
        plan: context.restaurantPlan,
      },
    })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson(request) as Record<string, unknown>
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'switch') {
      const { context } = await requireApiStaff()
      const branchId = Number(body.branchId)
      if (!Number.isSafeInteger(branchId) || !context.branches.some((branch) => branch.id === branchId)) {
        throw new BadRequestError('You do not have access to that branch.')
      }
      return setActiveBranch(NextResponse.json({ ok: true, branchId }), branchId)
    }

    if (action === 'create') {
      const { context } = await requireApiRoles(['admin', 'director'])
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : ''
      if (name.length < 2) throw new BadRequestError('Enter a branch name with at least 2 characters.')
      const address = typeof body.address === 'string' ? body.address.trim().slice(0, 180) : ''
      const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : ''
      const state = typeof body.state === 'string' ? body.state.trim().slice(0, 80) : ''
      const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : ''

      const client = await pool.connect()
      let branchId = 0
      let branchCode = ''
      try {
        await client.query('BEGIN')
        const countResult = await client.query<{ count: number }>(
          'SELECT count(*)::int AS count FROM pos_branches WHERE restaurant_id = $1',
          [context.restaurantId],
        )
        const nextNumber = Number(countResult.rows[0]?.count ?? 0) + 1
        branchCode = `BR${String(nextNumber).padStart(2, '0')}`
        const slug = `${slugify(name)}-${randomBytes(3).toString('hex')}`
        const result = await client.query<{ id: number }>(
          `INSERT INTO pos_branches (restaurant_id, name, slug, branch_code, address, city, state, phone)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
          [context.restaurantId, name, slug, branchCode, address, city, state, phone],
        )
        branchId = Number(result.rows[0].id)

        const copiedSettings = await client.query(
          `INSERT INTO pos_branch_settings (branch_id, data)
           SELECT $1, jsonb_set(data, '{restaurant,branch}', to_jsonb($2::text), true)
             FROM pos_branch_settings WHERE branch_id = $3
           ON CONFLICT (branch_id) DO NOTHING`,
          [branchId, name, context.branchId],
        )
        if (!copiedSettings.rowCount) {
          await client.query(
            `INSERT INTO pos_branch_settings (branch_id, data)
             VALUES ($1, jsonb_set('{}'::jsonb, '{restaurant,branch}', to_jsonb($2::text), true))
             ON CONFLICT (branch_id) DO NOTHING`,
            [branchId, name],
          )
        }

        // The copy runs through the owner connection inside this validated
        // transaction. New records are explicitly assigned to the new branch.
        const categories = await client.query<{
          id: number; name: string; description: string; station_default: string; sort_order: number; active: boolean
        }>(
          'SELECT id,name,description,station_default,sort_order,active FROM pos_categories WHERE branch_id=$1 ORDER BY sort_order,id',
          [context.branchId],
        )
        const categoryMap = new Map<number, number>()
        for (const category of categories.rows) {
          const inserted = await client.query<{ id: number }>(
            `INSERT INTO pos_categories (restaurant_id,branch_id,name,description,station_default,sort_order,active)
             VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
            [context.restaurantId, branchId, category.name, category.description, category.station_default, category.sort_order, category.active],
          )
          categoryMap.set(category.id, Number(inserted.rows[0].id))
        }

        const menu = await client.query<{
          category_id: number; name: string; description: string; price_naira: number; station: string;
          fulfillment: string; prep_minutes: number; available: boolean; featured: boolean; track_stock: boolean;
          stock: number | null; tags: unknown; options: unknown; sort_order: number
        }>('SELECT * FROM pos_menu_items WHERE branch_id=$1 ORDER BY sort_order,id', [context.branchId])
        for (const item of menu.rows) {
          const newCategoryId = categoryMap.get(item.category_id)
          if (!newCategoryId) continue
          await client.query(
            `INSERT INTO pos_menu_items
             (restaurant_id,branch_id,category_id,name,description,price_naira,station,fulfillment,prep_minutes,
              available,featured,track_stock,stock,tags,options,sort_order)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16)`,
            [
              context.restaurantId, branchId, newCategoryId, item.name, item.description, item.price_naira,
              item.station, item.fulfillment, item.prep_minutes, item.available, item.featured,
              item.track_stock, item.stock, JSON.stringify(item.tags ?? []), JSON.stringify(item.options ?? []), item.sort_order,
            ],
          )
        }

        const tables = await client.query<{ label: string; zone: string; seats: number; active: boolean; sort_order: number }>(
          'SELECT label,zone,seats,active,sort_order FROM pos_tables WHERE branch_id=$1 ORDER BY sort_order,id',
          [context.branchId],
        )
        for (const table of tables.rows) {
          await client.query(
            `INSERT INTO pos_tables (restaurant_id,branch_id,label,zone,seats,active,sort_order)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [context.restaurantId, branchId, table.label, table.zone, table.seats, table.active, table.sort_order],
          )
        }

        await client.query(
          `INSERT INTO pos_audit_log
           (restaurant_id,branch_id,actor_user_id,actor_name,action,entity_type,entity_id,metadata)
           VALUES ($1,$2,$3,$4,'branch.created','branch',$5,$6::jsonb)`,
          [context.restaurantId, context.branchId, context.user.id, context.user.name, String(branchId), JSON.stringify({ name, branchCode })],
        )
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }

      return setActiveBranch(
        NextResponse.json({ ok: true, branch: { id: branchId, name, code: branchCode } }),
        branchId,
      )
    }

    if (action === 'assign_staff') {
      const { context } = await requireApiRoles(MANAGEMENT_ROLES)
      const branchId = Number(body.branchId)
      const staffUserId = typeof body.staffUserId === 'string' ? body.staffUserId : ''
      if (!Number.isSafeInteger(branchId) || !context.branches.some((branch) => branch.id === branchId)) {
        throw new BadRequestError('You cannot assign staff to that branch.')
      }
      if (!staffUserId) throw new BadRequestError('Select a staff member.')
      const target = await pool.query<{ role: string; restaurant_id: number; status: string }>(
        'SELECT role,restaurant_id,status FROM staff_profiles WHERE user_id=$1 LIMIT 1',
        [staffUserId],
      )
      const staff = target.rows[0]
      if (!staff || Number(staff.restaurant_id) !== context.restaurantId || staff.status !== 'active') {
        throw new BadRequestError('That active staff account does not belong to this restaurant.')
      }
      await pool.query(
        `INSERT INTO pos_branch_memberships (branch_id,user_id,can_manage_staff,can_manage_menu,can_manage_reports)
         VALUES ($1,$2,$3,$3,$3)
         ON CONFLICT (branch_id,user_id) DO NOTHING`,
        [branchId, staffUserId, staff.role === 'manager'],
      )
      await pool.query(
        `INSERT INTO pos_audit_log
         (restaurant_id,branch_id,actor_user_id,actor_name,action,entity_type,entity_id,metadata)
         VALUES ($1,$2,$3,$4,'staff.branch_assigned','staff',$5,$6::jsonb)`,
        [context.restaurantId, context.branchId, context.user.id, context.user.name, staffUserId, JSON.stringify({ assignedBranchId: branchId })],
      )
      return NextResponse.json({ ok: true })
    }

    throw new BadRequestError('Unknown branch action.')
  } catch (error) {
    return jsonError(error)
  }
}
