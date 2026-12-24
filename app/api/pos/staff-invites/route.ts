import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { pool } from '@/lib/db'
import { BadRequestError, jsonError, readJson } from '@/lib/pos/http'
import { requireApiRoles } from '@/lib/pos/session'
import { MANAGEMENT_ROLES, type StaffRole } from '@/lib/pos/types'
import { checkRateLimit, clientKey } from '@/lib/server/rate-limit'

const INVITABLE_ROLES: StaffRole[] = ['waiter', 'cashier', 'kitchen', 'bar']

export async function GET() {
  try {
    await requireApiRoles(MANAGEMENT_ROLES)
    const { posPool } = await import('@/lib/pos/db')
    const result = await posPool.query(
      `SELECT id, token, role, invited_email, expires_at, max_uses, use_count, revoked_at, created_at
         FROM pos_staff_invites
        ORDER BY created_at DESC
        LIMIT 50`,
    )
    return NextResponse.json({ invites: result.rows })
  } catch (error) {
    return jsonError(error)
  }
}

export async function POST(request: Request) {
  try {
    const { context } = await requireApiRoles(MANAGEMENT_ROLES)
    const body = await readJson(request) as Record<string, unknown>
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'create') {
      const role = typeof body.role === 'string' ? body.role as StaffRole : 'waiter'
      if (!INVITABLE_ROLES.includes(role)) throw new BadRequestError('Choose a staff role that can be invited.')
      const maxUses = Number(body.maxUses ?? 1)
      if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100) throw new BadRequestError('An invite can be used 1 to 100 times.')
      const expiryDays = Number(body.expiryDays ?? 7)
      if (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 30) throw new BadRequestError('Invite expiry must be between 1 and 30 days.')
      const invitedEmail = typeof body.email === 'string' && body.email.trim()
        ? body.email.trim().toLowerCase().slice(0, 160)
        : null
      const token = randomBytes(6).toString('hex').toUpperCase()
      const result = await (await import('@/lib/pos/db')).posPool.query(
        `INSERT INTO pos_staff_invites
         (restaurant_id, branch_id, token, role, invited_email, created_by_user_id, expires_at, max_uses)
         VALUES ($1,$2,$3,$4,$5,$6,now()+($7::int * interval '1 day'),$8)
         RETURNING id, token, role, invited_email, expires_at, max_uses, use_count, created_at`,
        [context.restaurantId, context.branchId, token, role, invitedEmail, context.user.id, expiryDays, maxUses],
      )
      const invite = result.rows[0]
      const origin = process.env.BETTER_AUTH_URL ??
        (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
      return NextResponse.json({
        invite: {
          ...invite,
          url: `${origin}/sign-up?invite=${encodeURIComponent(token)}`,
        },
      })
    }

    if (action === 'revoke') {
      const id = Number(body.id)
      if (!Number.isSafeInteger(id) || id <= 0) throw new BadRequestError('Select a valid invite.')
      const { posPool } = await import('@/lib/pos/db')
      const result = await posPool.query(
        `UPDATE pos_staff_invites SET revoked_at=now()
          WHERE id=$1 AND revoked_at IS NULL
          RETURNING id`,
        [id],
      )
      if (!result.rowCount) throw new BadRequestError('This invite has already been revoked or does not exist.')
      return NextResponse.json({ ok: true })
    }

    throw new BadRequestError('Unknown staff invitation action.')
  } catch (error) {
    return jsonError(error)
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await readJson(request) as Record<string, unknown>
    if (body.action !== 'claim') throw new BadRequestError('Unknown invitation action.')
    const { auth } = await import('@/lib/auth')
    const { headers } = await import('next/headers')
    const session = await auth.api.getSession({ headers: await headers() })
    const userId = session?.user?.id
    const email = session?.user?.email?.trim().toLowerCase()
    if (!userId || !email) throw new BadRequestError('Sign in first.')
    const token = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : ''
    if (!(await checkRateLimit(`invite-claim:${clientKey(request)}`, 20, 10 * 60 * 1000)).allowed) {
      return NextResponse.json({ error: 'Too many invitation attempts. Wait a few minutes and try again.' }, { status: 429 })
    }
    if (!/^[A-F0-9]{12}$/.test(token)) throw new BadRequestError('Enter the 12-character invitation code from your manager.')

    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const profileResult = await client.query<{ id: number; status: string; restaurant_id: number | null }>(
        'SELECT id,status,restaurant_id FROM staff_profiles WHERE user_id=$1 FOR UPDATE',
        [userId],
      )
      const profile = profileResult.rows[0]
      if (!profile) throw new BadRequestError('Your staff profile has not initialized. Sign in again and retry.')
      if (profile.restaurant_id) throw new BadRequestError('This account is already connected to a restaurant.')

      const inviteResult = await client.query<{
        id: number; restaurant_id: number; branch_id: number; role: StaffRole;
        invited_email: string | null; expires_at: Date; max_uses: number; use_count: number;
        revoked_at: Date | null; branch_name: string; restaurant_name: string;
      }>(
        `SELECT i.*, b.name AS branch_name, r.name AS restaurant_name
           FROM pos_staff_invites i
           JOIN pos_branches b ON b.id=i.branch_id
           JOIN pos_restaurants r ON r.id=i.restaurant_id
          WHERE i.token=$1
          FOR UPDATE OF i`,
        [token],
      )
      const invite = inviteResult.rows[0]
      if (!invite) throw new BadRequestError('Invitation code not found.')
      if (invite.revoked_at) throw new BadRequestError('This invitation has been revoked.')
      if (new Date(invite.expires_at).getTime() <= Date.now()) throw new BadRequestError('This invitation has expired. Ask your manager for a new one.')
      if (Number(invite.use_count) >= Number(invite.max_uses)) throw new BadRequestError('This invitation has already been used the maximum number of times.')
      if (invite.invited_email && invite.invited_email.toLowerCase() !== email) {
        throw new BadRequestError('This invitation was created for a different email address.')
      }
      const requestedRole = typeof body.requestedRole === 'string' ? body.requestedRole as StaffRole : invite.role
      if (requestedRole !== invite.role) throw new BadRequestError(`This invitation is for the ${invite.role} role.`)

      const branchSettingsResult = await client.query<{ data: { staff?: { requireApproval?: boolean } } }>(
        'SELECT data FROM pos_branch_settings WHERE branch_id=$1 LIMIT 1',
        [invite.branch_id],
      )
      const requireApproval = branchSettingsResult.rows[0]?.data?.staff?.requireApproval ?? true
      const status = requireApproval ? 'pending' : 'active'
      const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : ''

      await client.query(
        `UPDATE staff_profiles
            SET restaurant_id=$1, branch_id=$2, role=$3, requested_role=$3,
                status=$4, phone=$5, updated_at=now()
          WHERE user_id=$6`,
        [invite.restaurant_id, invite.branch_id, invite.role, status, phone, userId],
      )
      await client.query(
        `INSERT INTO pos_restaurant_memberships (restaurant_id,user_id,role,status)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (restaurant_id,user_id) DO UPDATE SET role=EXCLUDED.role,status=EXCLUDED.status,updated_at=now()`,
        [invite.restaurant_id, userId, invite.role, status],
      )
      await client.query(
        `INSERT INTO pos_branch_memberships (branch_id,user_id)
         VALUES ($1,$2) ON CONFLICT (branch_id,user_id) DO NOTHING`,
        [invite.branch_id, userId],
      )
      await client.query('UPDATE pos_staff_invites SET use_count=use_count+1 WHERE id=$1', [invite.id])
      await client.query(
        `INSERT INTO pos_audit_log (restaurant_id,branch_id,actor_user_id,actor_name,action,entity_type,entity_id,metadata)
         VALUES ($1,$2,$3,$4,'staff.invited_signup','staff',$3,$5::jsonb)`,
        [invite.restaurant_id, invite.branch_id, userId, session.user.name ?? '', JSON.stringify({ role: invite.role, email })],
      )
      await client.query('COMMIT')

      const response = NextResponse.json({
        ok: true,
        state: status,
        restaurantName: invite.restaurant_name,
        branchName: invite.branch_name,
      })
      if (status === 'active') {
        response.cookies.set('pos_branch_id', String(invite.branch_id), {
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: 60 * 60 * 24 * 30,
        })
      }
      return response
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  } catch (error) {
    return jsonError(error)
  }
}
