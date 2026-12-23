'use client'

import { useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import { BellRing, Printer, RefreshCw } from 'lucide-react'
import { TicketStatusPill, Elapsed } from '@/components/pos/bits'
import { postJson, usePos } from '@/components/pos/app-context'
import { Button, Card, EmptyState, Pill, SectionHeading, Spinner } from '@/components/pos/ui'
import { formatNaira } from '@/lib/pos/format'
import { buildKotPayload } from '@/lib/pos/payloads'
import {
  CONNECTION_LABELS,
  PAPER_WIDTH_LABELS,
  STATION_LABELS,
  TICKET_ACTIONS,
  type PosOrder,
  type PosOrderTicket,
  type PrintPayload,
  type Station,
} from '@/lib/pos/types'
import { cn } from '@/lib/utils'

interface PrintJob {
  id: number
  orderId: number
  ticketId: number | null
  station: Station | 'cashier'
  jobType: 'kot' | 'receipt'
  status: 'pending' | 'printed' | 'failed'
  copies: number
  paperWidth: number
  payload: PrintPayload
  createdAt: string
  printedAt: string | null
}

async function ticketsFetcher(url: string): Promise<{ orders: PosOrder[] }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { orders?: PosOrder[]; error?: string }
  if (!response.ok || !data.orders) throw new Error(data.error ?? 'Could not load tickets.')
  return { orders: data.orders }
}

async function jobsFetcher(url: string): Promise<{ jobs: PrintJob[] }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { jobs?: PrintJob[]; error?: string }
  if (!response.ok || !data.jobs) throw new Error(data.error ?? 'Could not load the print queue.')
  return { jobs: data.jobs }
}

function playTicketChime() {
  try {
    const AudioContextCtor =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextCtor) return
    const context = new AudioContextCtor()
    const start = context.currentTime
    ;[880, 1175].forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, start + index * 0.18)
      gain.gain.exponentialRampToValueAtTime(0.18, start + index * 0.18 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + index * 0.18 + 0.24)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(start + index * 0.18)
      oscillator.stop(start + index * 0.18 + 0.26)
    })
    window.setTimeout(() => void context.close().catch(() => undefined), 1200)
  } catch {
    // Audio stays blocked until the first tap on the screen; tickets still appear visually.
  }
}

export function StationView() {
  const { catalog, role, actualRole, station, setStation, printJob, notify, refreshCatalog } = usePos()
  const activeStation: Station = role === 'kitchen' || role === 'bar' ? role : station
  const canChooseStation = role === 'admin' || role === 'director' || role === 'manager'
  const [busyTicket, setBusyTicket] = useState<number | null>(null)
  const autoPrinted = useRef<Set<number>>(new Set())
  const knownQueued = useRef<Set<number> | null>(null)

  const { data: ticketsData, mutate: mutateTickets } = useSWR<{ orders: PosOrder[] }>(
    `/api/pos/tickets?station=${activeStation}`,
    ticketsFetcher,
    { refreshInterval: 4000 },
  )
  const { data: jobsData, mutate: mutateJobs } = useSWR<{ jobs: PrintJob[] }>(
    `/api/pos/print-jobs?station=${activeStation}`,
    jobsFetcher,
    { refreshInterval: 5000 },
  )

  const settings = catalog?.settings
  const stationConfig = settings?.stations[activeStation]
  const pendingJobs = (jobsData?.jobs ?? []).filter((job) => job.status === 'pending')
  const allowedActions = TICKET_ACTIONS[actualRole] ?? []

  const rows: { order: PosOrder; ticket: PosOrderTicket }[] = []
  for (const order of ticketsData?.orders ?? []) {
    for (const ticket of order.tickets) {
      if (ticket.station !== activeStation) continue
      if (ticket.status === 'cancelled') continue
      if (ticket.status === 'served' && ticket.servedAt) {
        const servedAt = new Date(ticket.servedAt).getTime()
        if (Date.now() - servedAt > 30 * 60 * 1000) continue
      }
      rows.push({ order, ticket })
    }
  }
  rows.sort((a, b) => new Date(a.ticket.createdAt).getTime() - new Date(b.ticket.createdAt).getTime())

  const queuedIds = rows.filter((row) => row.ticket.status === 'queued').map((row) => row.ticket.id)
  const queuedKey = queuedIds.join(',')

  useEffect(() => {
    knownQueued.current = null
  }, [activeStation])

  useEffect(() => {
    const current = new Set(queuedIds)
    const previous = knownQueued.current
    knownQueued.current = current
    if (previous === null) return
    const hasNewTicket = queuedIds.some((id) => !previous.has(id))
    if (hasNewTicket && stationConfig?.kdsSound) playTicketChime()
    // queuedKey captures the exact ticket set; the array itself is rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queuedKey, stationConfig?.kdsSound])

  const shouldAutoPrint = Boolean(stationConfig && (stationConfig.mode === 'printer' || stationConfig.mode === 'both' || stationConfig.autoPrint))

  useEffect(() => {
    if (!shouldAutoPrint) return
    const next = pendingJobs.find((job) => !autoPrinted.current.has(job.id))
    if (!next) return
    autoPrinted.current.add(next.id)
    printJob(next.payload, () => markPrinted(next.id))
    // markPrinted is intentionally read from the latest render; only react to new job ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingJobs.map((job) => job.id).join(','), shouldAutoPrint, printJob])

  async function markPrinted(jobId: number) {
    try {
      await postJson('/api/pos/print-jobs', 'PATCH', { jobId })
      await mutateJobs()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update the print queue.', 'error')
    }
  }

  async function ticketAction(ticket: PosOrderTicket, action: 'prepare' | 'ready' | 'serve') {
    setBusyTicket(ticket.id)
    try {
      await postJson('/api/pos/tickets', 'PATCH', { ticketId: ticket.id, action })
      await Promise.all([mutateTickets(), refreshCatalog()])
      const wording = action === 'prepare' ? 'started' : action === 'ready' ? 'marked ready' : 'marked served'
      notify(`${STATION_LABELS[activeStation]} ticket ${ticket.ticketNumber} ${wording}`, 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update the ticket.', 'error')
    } finally {
      setBusyTicket(null)
    }
  }

  if (!catalog || !settings || !stationConfig) return null

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow={`${STATION_LABELS[activeStation]} station`}
        title={activeStation === 'kitchen' ? 'Kitchen pass' : 'Bar pass'}
        description={
          stationConfig.mode === 'kds'
            ? `Live display board · tickets turn late after ${stationConfig.warnAfterMinutes} minutes.`
            : `Thermal printer mode · ${stationConfig.printerName} · ${PAPER_WIDTH_LABELS[stationConfig.paperWidth]} · ${CONNECTION_LABELS[stationConfig.connection]}${stationConfig.autoPrint ? ' · auto-print on' : ''}.`
        }
        action={
          canChooseStation ? (
            <div role="tablist" aria-label="Station" className="inline-flex self-start rounded-xl border border-border bg-card p-1">
              {(['kitchen', 'bar'] as Station[]).map((entry) => (
                <button
                  key={entry}
                  type="button"
                  role="tab"
                  aria-selected={activeStation === entry}
                  onClick={() => setStation(entry)}
                  className={cn(
                    'h-9 rounded-lg px-4 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    activeStation === entry ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {STATION_LABELS[entry]}
                </button>
              ))}
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Pill tone={stationConfig.mode === 'kds' ? 'primary' : 'accent'}>
          {stationConfig.mode === 'kds' ? 'KDS display' : stationConfig.mode === 'both' ? 'Display + printer' : 'Thermal printer'}
        </Pill>
        <Pill tone={stationConfig.enabled ? 'neutral' : 'danger'}>{stationConfig.enabled ? 'Station enabled' : 'Station disabled'}</Pill>
        <span className="text-muted-foreground">
          {rows.length} ticket{rows.length === 1 ? '' : 's'} in view
        </span>
      </div>

      {pendingJobs.length > 0 && (
        <Card className="border-accent/40">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight">
              <Printer className="size-4 text-accent" aria-hidden="true" />
              Print queue
            </h2>
            <Pill tone="accent">{pendingJobs.length} waiting</Pill>
          </div>
          <ul className="mt-3 divide-y divide-border">
            {pendingJobs.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    <span className="font-mono">{job.payload.orderNumber}</span> · {job.jobType === 'receipt' ? 'Receipt' : `${job.payload.stationLabel} KOT`}
                    {job.payload.ticketNumber ? ` · ${job.payload.ticketNumber}` : ''}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {job.copies} cop{job.copies === 1 ? 'y' : 'ies'} · {PAPER_WIDTH_LABELS[job.paperWidth === 58 ? 58 : 80]} · {job.payload.items.length} item
                    {job.payload.items.length === 1 ? '' : 's'}
                  </p>
                </div>
                <Button size="sm" onClick={() => printJob(job.payload, () => markPrinted(job.id))}>
                  <Printer className="size-4" aria-hidden="true" /> Print
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {!ticketsData && !jobsData ? (
        <Card className="flex items-center gap-3">
          <Spinner />
          <span className="text-sm text-muted-foreground">Loading station tickets…</span>
        </Card>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<BellRing className="size-6" aria-hidden="true" />}
          title={`No ${STATION_LABELS[activeStation].toLowerCase()} tickets right now`}
          description="Fire an order from the terminal and it lands here straight away — or prints automatically if this station is in printer mode."
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ order, ticket }) => {
            const stationItems = order.items.filter((item) => item.station === activeStation)
            return (
              <li key={ticket.id}>
                <Card
                  className={cn(
                    'flex h-full flex-col gap-3',
                    ticket.status === 'ready' && 'border-accent/50',
                    ticket.status === 'served' && 'opacity-70',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xl leading-none font-semibold tracking-tight">{ticket.ticketNumber}</p>
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        <span className="font-mono">{order.orderNumber}</span> ·{' '}
                        {order.tableLabel ? `Table ${order.tableLabel}` : order.guestName ?? 'Walk-in'}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <TicketStatusPill status={ticket.status} />
                      <Elapsed iso={ticket.createdAt} warnAfter={stationConfig.warnAfterMinutes} />
                    </div>
                  </div>

                  <ul className="flex-1 space-y-1.5 border-y border-border py-3 text-sm">
                    {stationItems.map((item) => (
                      <li key={item.id}>
                        <p className="font-semibold">
                          <span className="font-mono">{item.quantity}×</span> {item.name}
                        </p>
                        {item.options.length > 0 && (
                          <p className="text-xs text-muted-foreground">+ {item.options.map((option) => option.optionName).join(', ')}</p>
                        )}
                        {item.notes && <p className="text-xs text-primary italic">Note: {item.notes}</p>}
                      </li>
                    ))}
                    {order.notes && <li className="text-xs text-muted-foreground">Order note: {order.notes}</li>}
                  </ul>

                  <div className="flex flex-wrap items-center gap-2">
                    {ticket.status === 'queued' && allowedActions.includes('prepare') && (
                      <Button size="sm" disabled={busyTicket === ticket.id} onClick={() => void ticketAction(ticket, 'prepare')}>
                        Start cooking
                      </Button>
                    )}
                    {['queued', 'preparing'].includes(ticket.status) && allowedActions.includes('ready') && (
                      <Button size="sm" variant={ticket.status === 'preparing' ? 'accent' : 'primary'} disabled={busyTicket === ticket.id} onClick={() => void ticketAction(ticket, 'ready')}>
                        Mark ready
                      </Button>
                    )}
                    {['queued', 'preparing', 'ready'].includes(ticket.status) && allowedActions.includes('serve') && (
                      <Button size="sm" disabled={busyTicket === ticket.id} onClick={() => void ticketAction(ticket, 'serve')}>
                        Served
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => printJob(buildKotPayload(order, ticket, settings))}
                      aria-label={`Reprint ticket ${ticket.ticketNumber}`}
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" /> Reprint KOT
                    </Button>
                    {ticket.status === 'ready' && ticket.requiresPrep && (
                      <span className="ml-auto font-mono text-xs text-muted-foreground">{formatNaira(stationItems.reduce((sum, item) => sum + item.lineTotalNaira, 0))}</span>
                    )}
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
