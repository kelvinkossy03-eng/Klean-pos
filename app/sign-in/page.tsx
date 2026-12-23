import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { SignInForm } from '@/components/auth/sign-in-form'
import { getPairedDevice, getPosSession } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Staff sign in',
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ locked?: string }> }) {
  const session = await getPosSession(null)
  if (session.state === 'active') redirect('/dashboard')
  if (session.state === 'inactive') redirect('/pending')

  const { locked } = await searchParams

  const [settings, pairedDevice] = await Promise.all([getPosSettings(), getPairedDevice()])

  return (
    <div className="grid min-h-screen bg-background text-foreground lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden border-r border-border lg:block">
        <div aria-hidden="true" className="adire-cloth absolute inset-0 opacity-80" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/30" />
        <div className="relative flex h-full flex-col justify-between p-10">
          <Link
            href="/"
            className="inline-flex items-center gap-2 self-start rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to the overview
          </Link>

          <div className="max-w-md">
            <p className="text-[0.68rem] font-semibold tracking-[0.24em] text-primary uppercase">The pass, the floor, the till</p>
            <p className="mt-3 font-display text-4xl leading-[1.05] font-semibold tracking-tight text-balance xl:text-5xl">
              One sign-in, the dashboard for your role.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              Waiters fire orders from the floor. Kitchen and bar work their own tickets. Cashiers take Naira
              payments. Managers approve staff, edit the menu and read the day&apos;s numbers.
            </p>
          </div>

          <p className="font-mono text-xs text-muted-foreground">
            {settings.restaurant.name} · {settings.restaurant.branch} · staff only
          </p>
        </div>
      </aside>

      <main className="flex flex-col px-4 py-8 sm:px-8">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg font-bold text-primary-foreground">
              I
            </span>
            <span className="font-display text-base font-semibold tracking-tight">Idera POS</span>
          </Link>
          <Link
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Home
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <SignInForm
            restaurantName={settings.restaurant.name}
            showDemo={process.env.NODE_ENV === 'development'}
            canUsePin={settings.operation.staffIdentification === 'pin' || settings.operation.staffIdentification === 'pin_or_nfc'}
            canUseNfc={settings.operation.staffIdentification === 'nfc' || settings.operation.staffIdentification === 'pin_or_nfc'}
            terminalLogin={settings.devices.terminalLogin}
            showStaffGrid={settings.staff.showOnTerminal}
            deviceMode={pairedDevice?.mode ?? null}
            deviceName={pairedDevice?.name ?? null}
            locked={locked === '1'}
          />
        </div>
      </main>
    </div>
  )
}
