'use client'

import { createAuthClient } from 'better-auth/react'

export const authClient = createAuthClient({
  // Keep auth requests on the exact origin currently open in the browser.
  baseURL: typeof window !== 'undefined' ? window.location.origin : undefined,
  fetchOptions: { credentials: 'include' },
})
export const { signIn, signUp, signOut, useSession } = authClient
