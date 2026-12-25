'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, LogOut } from 'lucide-react'
import { clearOfflineShell } from '@/lib/pos/offline'

export function SignOutButton({ className, label = 'Sign out' }: { className?: string; label?: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function handleSignOut() {
    setBusy(true)
    try {
      const response = await fetch('/api/pos/sign-out', { method: 'POST', credentials: 'include' })
      if (!response.ok) throw new Error('Could not sign out safely.')
      await clearOfflineShell()
      router.push('/sign-in')
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={busy}
      className={
        className ??
        'inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border px-4 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60'
      }
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <LogOut className="size-4" aria-hidden="true" />}
      {label}
    </button>
  )
}
