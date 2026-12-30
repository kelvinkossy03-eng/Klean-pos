import Link from 'next/link'
import { redirect } from 'next/navigation'
import {
  ArrowRight,
  Banknote,
  ChefHat,
  CreditCard,
  MonitorSmartphone,
  Nfc,
  Printer,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { getPosSession } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'
import { ROLE_LABELS, type StaffRole } from '@/lib/pos/types'

export const dynamic = 'force-dynamic'

const ROLE_BLURB: Record<StaffRole, string> = {
  admin: 'Owns the house: every view, settings, staff and devices.',
  director: 'Oversees every branch view, approves management roles.',
  manager: 'Approves staff, edits the menu, voids orders, runs the pass.',
  waiter: 'Takes orders at the table and serves tickets when ready.',
  cashier: 'Takes payments, fires orders and closes tickets.',
  kitchen: 'Sees only kitchen tickets, or prints them to the KOT printer.',
  bar: 'Sees only bar tickets, or prints them to the bar printer.',
}

const FEATURES = [
  {
    icon: Users,
    title: 'One workspace for different businesses',
    body: 'Retail shops, supermarkets, pharmacies, hospitality businesses, boutiques, electronics stores and wholesalers choose the workflow that fits how they sell.',
  },
  {
    icon: ChefHat,
    title: 'Barcode-ready checkout',
    body: 'Scan a product barcode with a USB or Bluetooth scanner, or search by product name and SKU. The same checkout can work with touch-only devices.',
  },
  {
    icon: Printer,
    title: 'Stock that follows each sale',
    body: 'Track quantities, low-stock levels, stock movements and refunds. Keep product availability aligned with what is physically on your shelves.',
  },
  {
    icon: WifiOff,
    title: 'Continue when connectivity drops',
    body: 'Keep the supported sales workflow available offline and safely sync queued activity when the connection returns.',
  },
  {
    icon: Nfc,
    title: 'Staff and device controls',
    body: 'Assign staff roles, approve access, pair shared terminals and use PIN or NFC confirmation where the workflow needs it.',
  },
  {
    icon: Banknote,
    title: 'Sales, cash-up and reporting',
    body: 'Record cash, transfer and card payments, print receipts, reconcile tills and review sales across branches.',
  },
]

const TICKETS = [
  {
    code: 'S-014',
    station: 'Barcode scan',
    where: 'Retail counter 01',
    lines: ['2× Bottled water', '1× Household soap'],
    status: 'Paid',
    tone: 'accent' as const,
  },
  {
    code: 'P-002',
    station: 'Quick checkout',
    where: 'Pharmacy counter',
    lines: ['1× Product scanned', 'Stock count updated'],
    status: 'Completed',
    tone: 'primary' as const,
  },
]

export default async function LandingPage() {
  const session = await getPosSession(null)
  if (session.state === 'active') redirect('/dashboard')
  if (session.state === 'inactive') redirect('/pending')

  const settings = await getPosSettings()
  const roles: StaffRole[] = ['admin', 'director', 'manager', 'waiter', 'cashier', 'kitchen', 'bar']

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border glass">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-primary font-display text-lg font-bold text-primary-foreground">
              I
            </span>
            <span className="leading-tight">
              <span className="block font-display text-base font-semibold tracking-tight">Klean POS</span>
              <span className="block text-[0.65rem] tracking-[0.18em] text-muted-foreground uppercase">Every business, one system</span>
            </span>
          </Link>
          <nav aria-label="Primary" className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
            <a href="#features" className="transition-colors hover:text-foreground">Features</a>
            <a href="#roles" className="transition-colors hover:text-foreground">Roles</a>
            <a href="#how" className="transition-colors hover:text-foreground">How it works</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link
              href="/sign-in"
              className="inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Sign in
            </Link>
            <Link
              href="/owner-sign-up"
              className="hidden h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none sm:inline-flex"
            >
              Business sign up
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-border">
          <div aria-hidden="true" className="adire-cloth pointer-events-none absolute inset-0 opacity-70" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_0%,var(--background)_88%)]"
          />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-14 lg:py-24">
            <div className="animate-rise">
              <p className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-primary/10 px-3 py-1 text-xs font-semibold tracking-wide text-primary">
                <Wifi className="size-3.5" aria-hidden="true" />
                Built for retail, supermarkets, pharmacy, hospitality &amp; more
              </p>
              <h1 className="mt-5 font-display text-4xl leading-[1.04] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">
                Run every sale from one screen.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                {settings.restaurant.name} runs on Klean POS: scan products at checkout, manage stock, record payments, print receipts, control staff access and track performance across branches. Restaurants and bars keep their tables, kitchen and service workflows too.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/sign-in"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
                >
                  Sign in to the terminal
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/owner-sign-up"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border border-border bg-card/60 px-6 text-sm font-semibold transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Create your business account
                </Link>
                <Link href="/sign-up" className="text-center text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline sm:ml-1">
                  Staff sign up
                </Link>
              </div>
              <dl className="mt-9 grid max-w-lg grid-cols-3 gap-3 text-sm">
                <div className="rounded-xl border border-border bg-card/70 px-3.5 py-3">
                  <dt className="text-[0.68rem] tracking-[0.14em] text-muted-foreground uppercase">Team roles</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">7</dd>
                </div>
                <div className="rounded-xl border border-border bg-card/70 px-3.5 py-3">
                  <dt className="text-[0.68rem] tracking-[0.14em] text-muted-foreground uppercase">Business modes</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">10</dd>
                </div>
                <div className="rounded-xl border border-border bg-card/70 px-3.5 py-3">
                  <dt className="text-[0.68rem] tracking-[0.14em] text-muted-foreground uppercase">Offline</dt>
                  <dd className="mt-1 font-display text-2xl font-semibold">Yes</dd>
                </div>
              </dl>
            </div>

            <div className="animate-rise relative">
              <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-2xl shadow-black/30 sm:p-5">
                <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                  <div className="flex items-center gap-2">
                    <span className="relative flex size-2.5" aria-hidden="true">
                      <span className="absolute inline-flex size-full rounded-full bg-accent opacity-60 motion-safe:animate-ping" />
                      <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
                    </span>
                    <span className="text-sm font-semibold">Live pass</span>
                  </div>
                  <span className="font-mono text-xs text-muted-foreground">Sales live</span>
                </div>

                <ul className="mt-3 space-y-3">
                  {TICKETS.map((ticket) => (
                    <li key={ticket.code} className="rounded-xl border border-border bg-secondary/50 p-3.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono text-sm font-semibold tracking-tight">{ticket.code}</span>
                        <span
                          className={
                            ticket.tone === 'accent'
                              ? 'rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-semibold text-accent'
                              : 'rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary'
                          }
                        >
                          {ticket.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {ticket.station} · {ticket.where}
                      </p>
                      <ul className="mt-2 space-y-1 text-sm">
                        {ticket.lines.map((line) => (
                          <li key={line} className="flex items-center gap-2">
                            <span aria-hidden="true" className="size-1.5 rounded-full bg-primary/70" />
                            {line}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent/10 px-3.5 py-3">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <CreditCard className="size-4 text-accent" aria-hidden="true" />
                    Paid · Bank transfer
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums">₦24,500</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1">
                  <MonitorSmartphone className="size-3.5" aria-hidden="true" /> Shared tablet
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1">
                  <Printer className="size-3.5" aria-hidden="true" /> 80 mm KOT
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1">
                  <Nfc className="size-3.5" aria-hidden="true" /> NFC card
                </span>
              </div>
            </div>
          </div>
        </section>

        <section id="features" aria-labelledby="features-title" className="border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
            <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-primary uppercase">Built for business</p>
            <h2 id="features-title" className="mt-2 max-w-2xl font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Built around how different businesses actually sell.
            </h2>
            <div className="stagger mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <article key={feature.title} className="rounded-2xl border border-border bg-card p-5 text-card-foreground">
                  <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
                    <feature.icon className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 font-display text-lg font-semibold tracking-tight">{feature.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="roles" aria-labelledby="roles-title" className="border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-primary uppercase">One platform, the right tools for each team</p>
                <h2 id="roles-title" className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
                  Give each staff member the access their job needs.
                </h2>
              </div>
              <Link
                href="/sign-up"
                className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                New staff request an account
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {roles.map((role) => (
                <li key={role} className="rounded-xl border border-border bg-card/70 px-4 py-3.5">
                  <p className="font-display text-base font-semibold tracking-tight">{ROLE_LABELS[role]}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{ROLE_BLURB[role]}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how" aria-labelledby="how-title" className="border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
            <p className="text-[0.68rem] font-semibold tracking-[0.22em] text-primary uppercase">From sign-up to first ticket</p>
            <h2 id="how-title" className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              A manager stays in control of who can access each part of the business.
            </h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              <li className="rounded-2xl border border-border bg-card p-5 text-card-foreground">
                <span className="font-mono text-xs text-primary">01</span>
                <h3 className="mt-2 font-display text-lg font-semibold tracking-tight">Staff sign up and pick a role</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  A new hire creates an account and says whether they are applying for waiter, cashier, kitchen or bar.
                </p>
              </li>
              <li className="rounded-2xl border border-border bg-card p-5 text-card-foreground">
                <span className="font-mono text-xs text-primary">02</span>
                <h3 className="mt-2 font-display text-lg font-semibold tracking-tight">A manager approves and assigns</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  The Staff screen lists every pending request with the role they asked for. Approve it as-is, pick a
                  different role, or suspend the account.
                </p>
              </li>
              <li className="rounded-2xl border border-border bg-card p-5 text-card-foreground">
                <span className="font-mono text-xs text-primary">03</span>
                <h3 className="mt-2 font-display text-lg font-semibold tracking-tight">Pin, tap and take orders</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Staff set a PIN or register an NFC card, then work the floor, the pass and the till on any approved device.
                </p>
              </li>
            </ol>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          {settings.restaurant.name} · {settings.restaurant.branch} · {settings.restaurant.city}, {settings.restaurant.state}
        </p>
        <p className="font-mono">Klean POS · offline-ready · NGN</p>
      </footer>
    </div>
  )
}
