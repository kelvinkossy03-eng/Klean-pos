import { createHmac } from 'node:crypto'
import { cookies } from 'next/headers'
import { auth } from '@/lib/auth'

export const DEVICE_COOKIE = 'pos_device_token'

/**
 * Signs a staff member in for PIN / NFC card logins, matching the cookie Better Auth
 * sets for email sign-in so `auth.api.getSession()` accepts it.
 */
export async function createSessionForUser(userId: string): Promise<void> {
  const ctx = await auth.$context
  const session = await ctx.internalAdapter.createSession(userId, false)
  // better-call verifies signed cookies using standard padded Base64 (44 chars), not Base64URL.
  const signature = createHmac('sha256', ctx.secret).update(session.token).digest('base64')
  // Next.js encodes cookie values itself, so pass the raw signed value here.
  const value = `${session.token}.${signature}`
  const { name, attributes } = ctx.authCookies.sessionToken
  const maxAge = ctx.sessionConfig?.expiresIn ?? 60 * 60 * 24 * 7
  const store = await cookies()
  store.set(name, value, { ...(attributes as Record<string, unknown>), maxAge })
}

export async function setDeviceCookie(token: string): Promise<void> {
  const store = await cookies()
  const isDev = process.env.NODE_ENV === 'development'
  store.set(DEVICE_COOKIE, token, {
    httpOnly: true,
    sameSite: isDev ? 'none' : 'lax',
    secure: true,
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
}
