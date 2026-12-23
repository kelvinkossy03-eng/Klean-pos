import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, Store } from 'lucide-react'
import { posPool } from '@/lib/pos/db'
import { getPosSession } from '@/lib/pos/session'
import { OwnerSignUpForm } from '@/components/auth/owner-sign-up-form'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Restaurant owner sign up' }

export default async function OwnerSignUpPage() {
  const session = await getPosSession(null)
  if (session.state === 'active') redirect('/dashboard')
  if (session.state === 'inactive') redirect('/pending')

  const result = await posPool.query<{ count: number }>('SELECT count(*)::int AS count FROM staff_profiles')
  if ((result.rows[0]?.count ?? 0) > 0) redirect('/sign-in?ownerSetup=closed')

  return (
    <div className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div aria-hidden="true" className="adire-cloth pointer-events-none absolute inset-0 opacity-50" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,var(--background)_0%,transparent_35%,var(--background)_90%)]" />
      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-4 py-8 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg font-bold text-primary-foreground">I</span>
            <span className="font-display text-base font-semibold tracking-tight">Idera POS</span>
          </Link>
          <Link href="/sign-in" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <ArrowLeft className="size-4" aria-hidden="true" /> Sign in
          </Link>
        </div>
        <main className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-2xl">
            <div className="mb-6 flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-2xl bg-primary/15 text-primary"><Store className="size-6" aria-hidden="true" /></span>
              <div>
                <p className="text-[0.68rem] font-semibold tracking-[0.24em] text-primary uppercase">Get your restaurant started</p>
                <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Create your owner account</h1>
              </div>
            </div>
            <p className="mb-6 max-w-xl text-sm leading-relaxed text-muted-foreground">Register your restaurant and create the first administrator account. You’ll be able to configure your menu, invite staff and manage operations after setup.</p>
            <OwnerSignUpForm />
          </div>
        </main>
      </div>
    </div>
  )
}
