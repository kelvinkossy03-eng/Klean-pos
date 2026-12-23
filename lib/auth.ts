import { betterAuth } from 'better-auth'
import { nextCookies } from 'better-auth/next-js'
import { randomInt } from 'node:crypto'
import { db, pool } from '@/lib/db'
import { user as authUser } from '@/lib/db/schema'

async function createStaffProfile(userId: string) {
  try {
    const [settingsResult, countResult] = await Promise.all([
      pool.query<{ data: { staff?: { selfSignUp?: boolean; requireApproval?: boolean; defaultRole?: string } } }>(
        'SELECT data FROM pos_settings WHERE id = 1',
      ),
      pool.query<{ count: number }>('SELECT count(*)::int AS count FROM staff_profiles'),
    ])
    const staffSettings = settingsResult.rows[0]?.data?.staff
    const requireApproval = staffSettings?.requireApproval ?? true
    const selfSignUp = staffSettings?.selfSignUp ?? true
    const defaultRole = staffSettings?.defaultRole ?? 'waiter'

    // The very first account sets up the restaurant, so it becomes the active owner.
    const isFirstOwner = (countResult.rows[0]?.count ?? 0) === 0
    const role = isFirstOwner ? 'admin' : defaultRole
    const status = isFirstOwner ? 'active' : !selfSignUp ? 'suspended' : requireApproval ? 'pending' : 'active'
    const requestedRole = isFirstOwner ? null : defaultRole

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const staffCode = `IDR-${randomInt(100, 999)}${randomInt(10, 99)}`
      try {
        const result = await pool.query(
          `INSERT INTO staff_profiles (user_id, staff_code, role, requested_role, status, phone, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, '', now(), now())
           ON CONFLICT (user_id) DO NOTHING
           RETURNING id`,
          [userId, staffCode, role, requestedRole, status],
        )
        if (result.rowCount) return
        return
      } catch (error) {
        if ((error as { code?: string }).code === '23505') continue
        throw error
      }
    }
  } catch (error) {
    console.error('[pos] Failed to create staff profile for new user:', error)
  }
}

export const auth = betterAuth({
  database: pool,
  baseURL:
    process.env.BETTER_AUTH_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : process.env.V0_RUNTIME_URL),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
  },
  trustedOrigins: [
    ...(process.env.NODE_ENV === 'development'
      ? [
          'http://localhost:3000',
          ...(process.env.V0_RUNTIME_URL ? [process.env.V0_RUNTIME_URL] : []),
          ...(process.env.V0_DEV_APP_URL ? [process.env.V0_DEV_APP_URL] : []),
          ...(process.env.V0_BUILD_URL ? [process.env.V0_BUILD_URL] : []),
          ...(process.env.V0_SANDBOX_URL ? [process.env.V0_SANDBOX_URL] : []),
        ]
      : []),
    ...(process.env.NODE_ENV === 'production'
      ? [
          ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
          ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
            ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
            : []),
        ]
      : []),
  ],
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  databaseHooks: {
    user: {
      create: {
        after: async (newUser) => {
          await createStaffProfile(newUser.id)
        },
      },
    },
  },
  plugins: [nextCookies()],
  ...(process.env.NODE_ENV === 'development'
    ? {
        advanced: {
          // Required for the cross-site v0 preview iframe to keep the session cookie.
          defaultCookieAttributes: {
            sameSite: 'none' as const,
            secure: true,
          },
        },
      }
    : {}),
})

export { authUser, db }
