'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, RefreshCw } from 'lucide-react'

export function RefreshStatusButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  function handleRefresh() {
    setBusy(true)
    router.refresh()
    window.setTimeout(() => setBusy(false), 900)
  }

  return (
    <button
      type="button"
      onClick={handleRefresh}
      disabled={busy}
      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none disabled:opacity-60"
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
      Check again
    </button>
  )
}
