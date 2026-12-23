'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { MonitorSmartphone, Plus, RefreshCw, Smartphone, Tablet, Monitor, Trash2, Ban } from 'lucide-react'
import { usePos } from '@/components/pos/app-context'
import { Button, Card, EmptyState, Field, Modal, Pill, SectionHeading, SelectInput, Spinner, TextInput } from '@/components/pos/ui'
import {
  DEVICE_MODE_LABELS,
  DEVICE_STATION_LABELS,
  type DeviceMode,
  type DeviceStation,
  type DeviceType,
  type PosDevice,
} from '@/lib/pos/types'
import { clockTime } from '@/lib/pos/format'

async function devicesFetcher(url: string): Promise<{ devices: PosDevice[] }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { devices?: PosDevice[]; error?: string }
  if (!response.ok || !data.devices) throw new Error(data.error ?? 'Could not load devices.')
  return { devices: data.devices }
}

const TYPE_ICON: Record<DeviceType, typeof Smartphone> = {
  phone: Smartphone,
  tablet: Tablet,
  terminal: Monitor,
}

const MODES: { value: DeviceMode; label: string }[] = [
  { value: 'staff_phone', label: 'Personal phone' },
  { value: 'shared_tablet', label: 'Shared floor tablet' },
  { value: 'dedicated_pin', label: 'Dedicated screen · PIN' },
  { value: 'dedicated_nfc', label: 'Dedicated screen · NFC card' },
]

const STATIONS: DeviceStation[] = ['floor', 'cashier', 'kitchen', 'bar', 'manager']

export function DevicesView() {
  const { adminPost, notify } = usePos()
  const { data, mutate } = useSWR<{ devices: PosDevice[] }>('/api/pos/admin?resource=devices', devicesFetcher, {
    refreshInterval: 15000,
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [type, setType] = useState<DeviceType>('tablet')
  const [mode, setMode] = useState<DeviceMode>('shared_tablet')
  const [station, setStation] = useState<DeviceStation>('floor')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<PosDevice | null>(null)

  const devices = data?.devices ?? []

  async function createDevice() {
    if (name.trim().length < 2) {
      notify('Give the device a name — e.g. Floor tablet 1.', 'error')
      return
    }
    setBusy(true)
    try {
      const result = await adminPost<{ device: PosDevice }>('device.create', { name, type, mode, station })
      setCreated(result.device)
      setCreateOpen(false)
      setName('')
      notify(`${result.device.name} created — pairing code ${result.device.pairCode}`, 'success')
      await mutate()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create the device.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function runDeviceAction(action: 'device.refreshCode' | 'device.revoke' | 'device.delete', id: number, message: string) {
    setBusy(true)
    try {
      await adminPost(action, { id })
      notify(message, 'success')
      await mutate()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update the device.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Hardware policy"
        title="Devices"
        description="Pair the phones, tablets and dedicated terminals allowed to run the till. Each device signs in with a 6-digit code, then remembers itself."
        action={
          <Button onClick={() => setCreateOpen(true)} className="self-start">
            <Plus className="size-4" aria-hidden="true" /> Add device
          </Button>
        }
      />

      {created && (
        <Card className="border-primary/50 bg-primary/10">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">{created.name} is ready to pair</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                On the device, open <span className="font-mono">/pair</span> and enter this code before{' '}
                {clockTime(created.pairCodeExpiresAt)}:
              </p>
              <p className="mt-2 font-mono text-3xl font-semibold tracking-[0.3em] text-primary">{created.pairCode}</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
              Dismiss
            </Button>
          </div>
        </Card>
      )}

      {!data ? (
        <Card className="flex items-center gap-3">
          <Spinner />
          <span className="text-sm text-muted-foreground">Loading devices…</span>
        </Card>
      ) : devices.length === 0 ? (
        <EmptyState
          icon={<MonitorSmartphone className="size-6" aria-hidden="true" />}
          title="No devices paired yet"
          description="Add a floor tablet or dedicated terminal and share its pairing code. Staff can also sign in from their own phone when allowed."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" aria-hidden="true" /> Add device
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {devices.map((device) => {
            const Icon = TYPE_ICON[device.type]
            const expired = new Date(device.pairCodeExpiresAt).getTime() < Date.now()
            const paired = Boolean(device.pairedAt)
            return (
              <li key={device.id}>
                <Card className="flex h-full flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{device.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {DEVICE_MODE_LABELS[device.mode]} · {DEVICE_STATION_LABELS[device.station]}
                        </p>
                      </div>
                    </div>
                    <Pill tone={device.status === 'active' ? (paired ? 'accent' : 'primary') : 'danger'}>
                      {device.status === 'active' ? (paired ? 'Paired' : 'Awaiting pair') : 'Revoked'}
                    </Pill>
                  </div>

                  {device.status === 'active' && !paired && (
                    <div className="rounded-xl border border-border bg-background/40 px-3.5 py-3">
                      <p className="text-[0.68rem] tracking-[0.14em] text-muted-foreground uppercase">Pairing code</p>
                      <p className="mt-1 font-mono text-2xl font-semibold tracking-[0.28em]">{device.pairCode}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {expired ? 'Expired — refresh the code on the device card.' : `Expires ${clockTime(device.pairCodeExpiresAt)}`}
                      </p>
                    </div>
                  )}

                  {paired && (
                    <p className="text-xs text-muted-foreground">
                      Paired {device.pairedAt ? new Date(device.pairedAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) : ''}
                      {device.lastSeenAt ? ` · last seen ${clockTime(device.lastSeenAt)}` : ''}
                    </p>
                  )}

                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void runDeviceAction('device.refreshCode', device.id, `${device.name}: new pairing code issued`)}>
                      <RefreshCw className="size-3.5" aria-hidden="true" /> New code
                    </Button>
                    {device.status === 'active' && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void runDeviceAction('device.revoke', device.id, `${device.name} revoked`)}>
                        <Ban className="size-3.5" aria-hidden="true" /> Revoke
                      </Button>
                    )}
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => void runDeviceAction('device.delete', device.id, `${device.name} removed`)}>
                      <Trash2 className="size-3.5" aria-hidden="true" /> Delete
                    </Button>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add a device"
        description="Choose the hardware and how staff will sign in on it. You will get a 6-digit pairing code."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void createDevice()}>
              {busy ? 'Creating…' : 'Create device'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Device name">
            <TextInput value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder="Floor tablet 1" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Hardware">
              <SelectInput value={type} onChange={(event) => setType(event.target.value as DeviceType)}>
                <option value="phone">Staff phone</option>
                <option value="tablet">Tablet</option>
                <option value="terminal">Dedicated terminal</option>
              </SelectInput>
            </Field>
            <Field label="Station">
              <SelectInput value={station} onChange={(event) => setStation(event.target.value as DeviceStation)}>
                {STATIONS.map((entry) => (
                  <option key={entry} value={entry}>
                    {entry[0].toUpperCase() + entry.slice(1)}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>
          <Field label="Sign-in mode">
            <SelectInput value={mode} onChange={(event) => setMode(event.target.value as DeviceMode)}>
              {MODES.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {entry.label}
                </option>
              ))}
            </SelectInput>
          </Field>
        </div>
      </Modal>
    </div>
  )
}
