import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'
import { SignOutButton } from '@/components/auth/sign-out-button'

export function DeviceBlocked({
  restaurantName,
  message,
  staffName,
}: {
  restaurantName: string
  message: string
  staffName: string
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 text-card-foreground sm:p-8">
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-xl bg-destructive/15 text-destructive">
          <ShieldAlert className="size-5" />
        </span>
        <p className="mt-4 text-[0.68rem] font-semibold tracking-[0.22em] text-primary uppercase">{restaurantName} · device check</p>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance">
          This device is not approved for POS use
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{message}</p>
        <ol className="mt-4 list-inside list-decimal space-y-1.5 rounded-xl border border-border bg-background/50 p-4 text-sm leading-relaxed text-muted-foreground">
          <li>Ask a manager to open Devices and create a pairing code for this device.</li>
          <li>Open the pairing page on this device and enter the 6-digit code.</li>
          <li>Sign in again on the paired device.</li>
        </ol>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link
            href="/pair"
            className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
          >
            Pair this device
          </Link>
          <SignOutButton className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border px-4 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60" />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Signed in as {staffName}.</p>
      </div>
    </main>
  )
}
