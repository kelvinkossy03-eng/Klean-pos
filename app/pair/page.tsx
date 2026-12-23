import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { PairForm } from '@/components/pos/pair-form'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Pair a device',
}

export default function PairPage() {
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div aria-hidden="true" className="adire-cloth pointer-events-none absolute inset-0 opacity-50" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,var(--background)_0%,transparent_40%,var(--background)_95%)]" />
      <main className="relative flex w-full flex-col items-center gap-5">
        <Link
          href="/"
          className="inline-flex items-center gap-2 self-start rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back
        </Link>
        <PairForm />
      </main>
    </div>
  )
}
