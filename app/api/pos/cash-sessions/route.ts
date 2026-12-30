import { NextResponse } from 'next/server'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { posPool } from '@/lib/pos/db'
import { requireApiRoles, requireApiStaff } from '@/lib/pos/session'
import { MANAGEMENT_ROLES } from '@/lib/pos/types'
import type { PoolClient } from 'pg'

type CashSessionRow = {
  id: number
  staff_user_id: string
  opened_by_user_id: string
  closed_by_user_id: string | null
  opening_float_naira: number
  expected_cash_naira: number
  counted_cash_naira: number | null
  variance_naira: number | null
  status: 'open' | 'submitted' | 'approved' | 'rejected'
  opened_at: Date
  closed_at: Date | null
  notes: string
  staff_name?: string
  staff_email?: string
}

async function audit(
  client: PoolClient,
  branchId: number,
  restaurantId: number,
  userId: string,
  userName: string,
  action: string,
  entityId: number,
  metadata: Record<string, unknown>,
) {
  await client.query(
    `INSERT INTO pos_audit_log
     (restaurant_id, branch_id, actor_user_id, actor_name, action, entity_type, entity_id, metadata)
     VALUES ($1,$2,$3,$4,$5,'cash_session',$6,$7::jsonb)`,
    [restaurantId, branchId, userId, userName, action, String(entityId), JSON.stringify(metadata)],
  )
}

export async function GET() {
  try {
    const { context } = await requireApiStaff()
    const isManagement = MANAGEMENT_ROLES.includes(context.actualRole)
    const [sessions, collections] = await Promise.all([
      posPool.query<CashSessionRow>(
        `SELECT cs.*, u.name AS staff_name, u.email AS staff_email
           FROM pos_cash_sessions cs
           JOIN "user" u ON u.id = cs.staff_user_id
          WHERE cs.restaurant_id=$3 AND cs.branch_id=$4
            AND ($1::boolean OR cs.staff_user_id = $2)
          ORDER BY cs.opened_at DESC
          LIMIT 50`,
        [isManagement, context.user.id, context.restaurantId, context.branchId],
      ),
      posPool.query<{
        staff_user_id: string
        staff_name: string
        method: string
        transactions: number
        total_naira: number
        tendered_naira: number
        change_given_naira: number
      }>(
        `SELECT recorded_by_user_id AS staff_user_id,
                COALESCE(recorded_by_name, 'Unknown staff') AS staff_name,
                method,
                count(*)::int AS transactions,
                COALESCE(sum(amount_naira),0)::int AS total_naira,
                COALESCE(sum(tendered_naira),0)::int AS tendered_naira,
                COALESCE(sum(change_given_naira),0)::int AS change_given_naira
           FROM pos_order_payments
          WHERE status = 'captured' AND restaurant_id=$1 AND branch_id=$2
            AND created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos')
          GROUP BY recorded_by_user_id, recorded_by_name, method
          ORDER BY total_naira DESC`,
        [context.restaurantId, context.branchId],
      ),
    ])
    return NextResponse.json({
      sessions: sessions.rows,
      collections: collections.rows,
      canReview: isManagement,
      currentUserId: context.user.id,
    })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: Request) {
  try {
    const { context } = await requireApiStaff()
    const body = await readJson(request) as Record<string, unknown>
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'open') {
      const openingFloat = Number(body.openingFloatNaira ?? 0)
      if (!Number.isSafeInteger(openingFloat) || openingFloat < 0 || openingFloat > 20_000_000) {
        throw new BadRequestError('Enter a valid opening cash float.')
      }
      const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 240) : ''
      const client = await posPool.connect()
      let session: CashSessionRow | undefined
      try {
        await client.query('BEGIN')
        // Serialize starts per staff member and branch so two fast taps or
        // concurrent requests cannot create overlapping till sessions.
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [`cash-session:${context.branchId}:${context.user.id}`],
        )
        const existing = await client.query<{ id: number }>(
          `SELECT id FROM pos_cash_sessions
            WHERE branch_id=$1 AND restaurant_id=$2 AND staff_user_id=$3 AND status='open'
            LIMIT 1 FOR UPDATE`,
          [context.branchId, context.restaurantId, context.user.id],
        )
        if (existing.rowCount) throw new BadRequestError('You already have an open cash session. Submit its cash count before starting another.')
        const inserted = await client.query<CashSessionRow>(
          `INSERT INTO pos_cash_sessions
            (restaurant_id, branch_id, staff_user_id, opened_by_user_id, opening_float_naira, notes)
           VALUES ($1,$2,$3,$3,$4,$5) RETURNING *`,
          [context.restaurantId, context.branchId, context.user.id, openingFloat, notes],
        )
        session = inserted.rows[0]
        await audit(client, context.branchId, context.restaurantId, context.user.id, context.user.name, 'cash_session.opened', Number(session.id), {
          openingFloatNaira: openingFloat,
        })
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
      if (!session) throw new BadRequestError('Could not open the cash session.')
      return NextResponse.json({ session })
    }

    if (action === 'submit') {
      const sessionId = Number(body.sessionId)
      const countedCash = Number(body.countedCashNaira)
      if (!Number.isSafeInteger(sessionId) || sessionId <= 0) throw new BadRequestError('Select a valid cash session.')
      if (!Number.isSafeInteger(countedCash) || countedCash < 0 || countedCash > 100_000_000) {
        throw new BadRequestError('Enter a valid counted cash amount.')
      }

      const client = await posPool.connect()
      let submitted: CashSessionRow | undefined
      try {
        await client.query('BEGIN')
        const selected = await client.query<CashSessionRow>(
          'SELECT * FROM pos_cash_sessions WHERE id=$1 AND restaurant_id=$2 AND branch_id=$3 FOR UPDATE',
          [sessionId, context.restaurantId, context.branchId],
        )
        const session = selected.rows[0]
        if (!session || session.status !== 'open') throw new BadRequestError('This cash session is no longer open.')
        if (session.staff_user_id !== context.user.id && !MANAGEMENT_ROLES.includes(context.actualRole)) {
          throw new BadRequestError('You can only submit your own cash session.')
        }
        const payments = await client.query<{ total: number }>(
          `SELECT COALESCE(sum(amount_naira),0)::int AS total
             FROM pos_order_payments
            WHERE recorded_by_user_id=$1 AND method='cash' AND status='captured'
              AND created_at >= $2 AND created_at < now()
              AND restaurant_id=$3 AND branch_id=$4`,
          [session.staff_user_id, session.opened_at, context.restaurantId, context.branchId],
        )
        const expected = Number(session.opening_float_naira) + Number(payments.rows[0]?.total ?? 0)
        const result = await client.query<CashSessionRow>(
          `UPDATE pos_cash_sessions
              SET expected_cash_naira=$1, counted_cash_naira=$2,
                  variance_naira=($2::integer - $1::integer),
                  status='submitted', closed_at=now(), closed_by_user_id=$3
            WHERE id=$4 AND restaurant_id=$5 AND branch_id=$6 AND status='open' RETURNING *`,
          [expected, countedCash, context.user.id, sessionId, context.restaurantId, context.branchId],
        )
        submitted = result.rows[0]
        if (!submitted) throw new BadRequestError('Could not submit this cash session.')
        await audit(client, context.branchId, context.restaurantId, context.user.id, context.user.name, 'cash_session.submitted', sessionId, {
          expectedCashNaira: submitted.expected_cash_naira,
          countedCashNaira: submitted.counted_cash_naira,
          varianceNaira: submitted.variance_naira,
        })
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
      if (!submitted) throw new BadRequestError('Could not submit this cash session.')
      return NextResponse.json({ session: submitted })
    }

    if (action === 'review') {
      const { context: manager } = await requireApiRoles(MANAGEMENT_ROLES)
      const sessionId = Number(body.sessionId)
      const decision = body.decision === 'approve' ? 'approved' : body.decision === 'reject' ? 'rejected' : null
      if (!Number.isSafeInteger(sessionId) || sessionId <= 0) throw new BadRequestError('Select a valid cash session.')
      if (!decision) throw new BadRequestError('Choose approve or reject.')
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : ''
      const client = await posPool.connect()
      let reviewed: CashSessionRow | undefined
      try {
        await client.query('BEGIN')
        const result = await client.query<CashSessionRow>(
          `UPDATE pos_cash_sessions
              SET status=$1, reviewed_by_user_id=$2, reviewed_at=now(),
                  notes=CASE WHEN $3='' THEN notes ELSE $3 END
            WHERE id=$4 AND restaurant_id=$5 AND branch_id=$6 AND status='submitted' RETURNING *`,
          [decision, manager.user.id, note, sessionId, manager.restaurantId, manager.branchId],
        )
        reviewed = result.rows[0]
        if (!reviewed) throw new BadRequestError('This cash session has already been reviewed or is not submitted.')
        await audit(client, manager.branchId, manager.restaurantId, manager.user.id, manager.user.name, `cash_session.${decision}`, sessionId, {
          varianceNaira: reviewed.variance_naira,
          note,
        })
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
      if (!reviewed) throw new BadRequestError('Could not review this cash session.')
      return NextResponse.json({ session: reviewed })
    }

    throw new BadRequestError('Unknown cash session action.')
  } catch (error) {
    return jsonError(error)
  }
}
