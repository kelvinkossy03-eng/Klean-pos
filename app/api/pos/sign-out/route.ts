import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { DEVICE_COOKIE } from '@/lib/pos/auth-cookie'

/**
 * Sign out the current staff member without unpairing this shared terminal.
 * Device identity is independent of staff identity and must survive staff
 * changes, manual sign-out, and inactivity auto-lock.
 */
export async function POST(request: Request) {
  try {
    const store = await cookies()
    const deviceToken = store.get(DEVICE_COOKIE)?.value
    const authResponse = await auth.api.signOut({
      headers: request.headers,
      asResponse: true,
    })
    const response = new NextResponse(authResponse.body, {
      status: authResponse.status,
      statusText: authResponse.statusText,
      headers: authResponse.headers,
    })

    if (deviceToken) {
      response.cookies.set(DEVICE_COOKIE, deviceToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      })
    }

    return response
  } catch (error) {
    console.error('[pos] Staff sign-out failed:', error)
    return NextResponse.json({ error: 'Could not sign out safely. Please try again.' }, { status: 500 })
  }
}
