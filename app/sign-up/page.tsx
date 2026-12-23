import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, UserPlus } from 'lucide-react'
import { SignUpForm } from '@/components/auth/sign-up-form'
import { getPosSession } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Staff sign up',
}

export default async function SignUpPage() {
  const session = await getPosSession(null)
  if (session.state === 'active') redirect('/dashboard')
  if (session.state === 'inactive') redirect('/pending')

  const settings = await getPosSettings()

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div aria-hidden="true" className="adire-cloth pointer-events-none absolute inset-0 opacity-50" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,var(--background)_0%,transparent_35%,var(--background)_90%)]" />

      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg font-bold text-primary-foreground">
              I
            </span>
            <span className="font-display text-base font-semibold tracking-tight">Idera POS</span>
          </Link>
          <Link
            href="/sign-in"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Sign in
          </Link>
        </div>

        <main className="flex flex-1 items-center justify-center py-10">
          {settings.staff.selfSignUp ? (
            <SignUpForm roles={settings.staff.allowedSignUpRoles} requireApproval={settings.staff.requireApproval} />
          ) : (
            <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-card-foreground">
              <span className="grid size-11 place-items-center rounded-full bg-primary/15 text-primary">
                <UserPlus className="size-5" aria-hidden="true" />
              </span>
              <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-balance">
                Sign-up is closed for this restaurant
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {settings.restaurant.name} adds staff from the dashboard. Ask a manager or director to create your
                account on the Staff screen — they will give you your email, password and staff code.
              </p>
              <Link
                href="/sign-in"
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
              >
                Go to staff sign in
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
