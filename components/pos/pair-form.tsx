'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowRight, Check, Loader2, MonitorSmartphone } from 'lucide-react'
import { postJson } from '@/components/pos/app-context'
import { Button, Card, Field, TextInput } from '@/components/pos/ui'
import { DEVICE_MODE_LABELS, DEVICE_STATION_LABELS, type DeviceMode, type DeviceStation } from '@/lib/pos/types'

interface PairedDevice {
  id: number
  name: string
  type: string
  mode: DeviceMode
  station: DeviceStation
}

export function PairForm() {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [device, setDevice] = useState<PairedDevice | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const result = await postJson<{ device: PairedDevice }>('/api/pos/pair', 'POST', { code })
      setDevice(result.device)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not pair this device.')
    } finally {
      setBusy(false)
    }
  }

  if (device) {
    return (
      <Card className="w-full max-w-md">
        <span className="grid size-11 place-items-center rounded-full bg-accent/15 text-accent">
          <Check className="size-5" aria-hidden="true" />
        </span>
        <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-balance">Device paired</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          This browser now works as <span className="font-semibold text-foreground">{device.name}</span> —{' '}
          {DEVICE_MODE_LABELS[device.mode]} at the {DEVICE_STATION_LABELS[device.station]} station.
        </p>
        <Link
          href="/sign-in"
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        >
          Sign in on this device <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-md">
      <span className="grid size-11 place-items-center rounded-full bg-primary/15 text-primary">
        <MonitorSmartphone className="size-5" aria-hidden="true" />
      </span>
      <p className="mt-5 text-[0.68rem] font-semibold tracking-[0.24em] text-primary uppercase">Terminal setup</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance">Pair this device</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        Enter the 6-digit code a manager created for this device on the Devices screen. Codes expire after 30 minutes.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
        <Field label="Pairing code">
          <TextInput
            id="pair-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            maxLength={6}
            placeholder="000000"
            className="h-14 text-center font-mono text-2xl tracking-[0.4em]"
          />
        </Field>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-sm leading-relaxed text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== 6}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          {busy ? 'Pairing…' : 'Pair device'}
        </Button>
      </form>

      <p className="mt-5 text-sm text-muted-foreground">
        Just signing in?{' '}
        <Link href="/sign-in" className="font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          Go to staff sign in
        </Link>
      </p>
    </Card>
  )
}
