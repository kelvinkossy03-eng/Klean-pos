import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Clock3, ShieldAlert } from 'lucide-react'
import { SignOutButton } from '@/components/auth/sign-out-button'
import { StaffInviteRecoveryForm } from '@/components/auth/staff-invite-recovery-form'
import { RefreshStatusButton } from '@/components/auth/refresh-status-button'
import { getPosSession } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import { ROLE_LABELS } from '@/lib/pos/types'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Waiting for approval',
}

export default async function PendingPage() {
  const session = await getPosSession(null)
  if (session.state === 'anonymous') redirect('/sign-in')
  if (session.state === 'active') redirect('/dashboard')

  const [settings] = await Promise.all([getPosSettings()])
  const { staff, user } = session
  const pending = staff.status === 'pending'
  const requested = staff.requestedRole ? ROLE_LABELS[staff.requestedRole] : null

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div aria-hidden="true" className="adire-cloth pointer-events-none absolute inset-0 opacity-50" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,var(--background)_0%,transparent_40%,var(--background)_95%)]" />

      <main className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 text-card-foreground sm:p-7">
        <span
          className={
            pending
              ? 'grid size-11 place-items-center rounded-full bg-primary/15 text-primary'
              : 'grid size-11 place-items-center rounded-full bg-destructive/15 text-destructive'
          }
        >
          {pending ? <Clock3 className="size-5" aria-hidden="true" /> : <ShieldAlert className="size-5" aria-hidden="true" />}
        </span>

        <p className="mt-5 text-[0.68rem] font-semibold tracking-[0.24em] text-primary uppercase">
          {pending ? 'Waiting for approval' : 'Account suspended'}
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance">
          {pending ? `Almost there, ${user.name.split(' ')[0]}.` : 'Talk to your manager.'}
        </h1>

        {pending ? (
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {settings.staff.requireApproval
              ? 'A manager needs to approve your account on the Staff screen. Once they do, this page opens your dashboard automatically.'
              : 'Your account is on hold. A manager can activate it from the Staff screen.'}
          </p>
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Your access to {settings.restaurant.name} is switched off. A manager or director can restore it from
            the Staff screen.
          </p>
        )}

        <dl className="mt-6 divide-y divide-border rounded-xl border border-border bg-background/50 text-sm">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{user.name}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <dt className="text-muted-foreground">Staff code</dt>
            <dd className="font-mono font-medium">{staff.staffCode}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <dt className="text-muted-foreground">Requested role</dt>
            <dd className="font-medium">{requested ?? 'Not chosen yet'}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              <span
                className={
                  pending
                    ? 'rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary'
                    : 'rounded-full bg-destructive/15 px-2.5 py-0.5 text-xs font-semibold text-destructive'
                }
              >
                {pending ? 'Pending approval' : 'Suspended'}
              </span>
            </dd>
          </div>
        </dl>

        {pending && !staff.restaurantId && <StaffInviteRecoveryForm />}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <RefreshStatusButton />
          <SignOutButton className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border px-5 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" />
        </div>
      </main>
    </div>
  )
}
