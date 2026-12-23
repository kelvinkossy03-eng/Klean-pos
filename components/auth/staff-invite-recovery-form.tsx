'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Loader2 } from 'lucide-react'

export function StaffInviteRecoveryForm() {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const inviteCode = code.trim().toUpperCase()
    if (!/^[A-F0-9]{12}$/.test(inviteCode)) {
      setError('Enter the 12-character code supplied by your restaurant manager.')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/pos/staff-invites', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim', inviteCode }),
      })
      const data = await response.json().catch(() => ({})) as { error?: string; state?: string }
      if (!response.ok) {
        setError(data.error ?? 'We could not connect your account to the restaurant.')
        return
      }
      router.push(data.state === 'active' ? '/dashboard' : '/pending')
      router.refresh()
    } catch {
      setError('We could not reach the server. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-3 rounded-xl border border-border bg-background/60 p-4">
      <div>
        <h2 className="text-sm font-semibold">Connect to your restaurant</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Your login was created, but it has not been attached to a restaurant branch yet. Enter the invitation code your manager gave you.
        </p>
      </div>
      <label htmlFor="recovery-invite-code" className="block text-sm font-medium">Staff invitation code</label>
      <input
        id="recovery-invite-code"
        value={code}
        onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12))}
        maxLength={12}
        minLength={12}
        autoComplete="off"
        placeholder="12-character code"
        className="focus-frame h-12 w-full rounded-xl border border-border bg-card px-3.5 font-mono text-base uppercase tracking-[0.18em] outline-none placeholder:text-muted-foreground/70"
      />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <button
        type="submit"
        disabled={loading || code.length !== 12}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ArrowRight className="size-4" aria-hidden="true" />}
        {loading ? 'Connecting…' : 'Connect account'}
      </button>
    </form>
  )
}
