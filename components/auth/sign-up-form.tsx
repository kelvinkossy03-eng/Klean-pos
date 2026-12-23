'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { ROLE_LABELS, type StaffRole } from '@/lib/pos/types'

const SIGN_UP_ROLES: StaffRole[] = ['waiter', 'cashier', 'kitchen', 'bar']

export function SignUpForm({ roles, requireApproval }: { roles: StaffRole[]; requireApproval: boolean }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [inviteCode, setInviteCode] = useState(() => searchParams.get('invite')?.trim().toUpperCase() ?? '')
  const [role, setRole] = useState<StaffRole>(roles[0] ?? 'waiter')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const choices = SIGN_UP_ROLES.filter((entry) => roles.includes(entry))

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (name.trim().length < 2) {
      setError('Enter your full name — at least two characters.')
      return
    }
    if (password.length < 8) {
      setError('Use at least 8 characters for your password.')
      return
    }
    if (!/^[A-Fa-f0-9]{12}$/.test(inviteCode.trim())) {
      setError('Enter the 12-character staff invitation code supplied by your restaurant manager.')
      return
    }

    setLoading(true)
    try {
      const { error: signUpError } = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
      })
      if (signUpError) {
        const message = signUpError.message ?? ''
        setError(
          /exist/i.test(message)
            ? 'An account already uses that email. Sign in instead.'
            : message || 'We could not create your account. Check the details and try again.',
        )
        return
      }

      const claim = await fetch('/api/pos/staff-invites', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim', inviteCode, phone, requestedRole: role }),
      })
      const claimData = (await claim.json().catch(() => ({}))) as { error?: string; state?: string }
      if (!claim.ok) {
        setError(claimData.error ?? 'Your account was created, but the role request failed. Sign in and ask a manager to set your role.')
        return
      }
      router.push(claimData.state === 'active' ? '/dashboard' : '/pending')
      router.refresh()
    } catch (caught) {
      console.error('[pos] Sign up failed:', caught)
      setError('We could not reach the server. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="w-full max-w-md">
      <p className="text-[0.68rem] font-semibold tracking-[0.24em] text-primary uppercase">Join the team</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        Request a staff account
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        Create your login with the branch invitation code supplied by your restaurant manager.
        {requireApproval
          ? ' A manager approves the request and confirms your role before you can open the dashboard.'
          : ' Your dashboard opens straight away.'}
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <label htmlFor="signup-name" className="text-sm font-medium">
            Full name
          </label>
          <input
            id="signup-name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            maxLength={80}
            required
            placeholder="Tola Balogun"
            className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 text-base outline-none placeholder:text-muted-foreground/70"
          />
        </div>

        <div>
          <label htmlFor="signup-invite" className="text-sm font-medium">
            Restaurant invitation code
          </label>
          <input
            id="signup-invite"
            name="inviteCode"
            value={inviteCode}
            onChange={(event) => setInviteCode(event.target.value.toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 12))}
            autoComplete="off"
            maxLength={12}
            minLength={12}
            required
            placeholder="12-character code"
            className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 font-mono text-base uppercase tracking-[0.18em] outline-none placeholder:text-muted-foreground/70"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">The code connects your staff account to the correct restaurant and branch.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="signup-email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="signup-email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              maxLength={160}
              required
              placeholder="you@idera.ng"
              className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 text-base outline-none placeholder:text-muted-foreground/70"
            />
          </div>
          <div>
            <label htmlFor="signup-phone" className="text-sm font-medium">
              Phone
            </label>
            <input
              id="signup-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              autoComplete="tel"
              maxLength={32}
              placeholder="0804 567 8901"
              className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 text-base outline-none placeholder:text-muted-foreground/70"
            />
          </div>
        </div>

        <fieldset>
          <legend className="text-sm font-medium">Role you are applying for</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {choices.map((choice) => {
              const active = role === choice
              return (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRole(choice)}
                  className={
                    active
                      ? 'h-11 rounded-xl border border-primary bg-primary/15 px-2 text-sm font-semibold text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                      : 'h-11 rounded-xl border border-border bg-card px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                  }
                >
                  {ROLE_LABELS[choice]}
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Management roles are assigned by a manager or director — not chosen at sign-up.
          </p>
        </fieldset>

        <div>
          <label htmlFor="signup-password" className="text-sm font-medium">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="signup-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              maxLength={72}
              minLength={8}
              required
              placeholder="At least 8 characters"
              className="focus-frame h-12 w-full rounded-xl border border-border bg-card pr-12 pl-3.5 text-base outline-none placeholder:text-muted-foreground/70"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="absolute top-1/2 right-2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-sm leading-relaxed text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <button
          type="submit"
          disabled={loading || choices.length === 0}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none active:translate-y-px disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Creating account…
            </>
          ) : (
            <>
              Create account
              <ArrowRight className="size-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p className="mt-5 text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link
          href="/sign-in"
          className="font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Sign in
        </Link>
      </p>
    </div>
  )
}
