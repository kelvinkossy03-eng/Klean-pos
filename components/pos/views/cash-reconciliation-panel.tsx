'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Check, CircleDollarSign, Clock3, RotateCcw, Wallet, X } from 'lucide-react'
import { postJson, usePos } from '@/components/pos/app-context'
import { Button, Card, EmptyState, Field, Spinner, TextInput } from '@/components/pos/ui'
import { formatNaira } from '@/lib/pos/format'

interface CashSession {
  id: number
  staff_user_id: string
  staff_name?: string
  opening_float_naira: number
  expected_cash_naira: number
  counted_cash_naira: number | null
  variance_naira: number | null
  status: 'open' | 'submitted' | 'approved' | 'rejected'
  opened_at: string
  closed_at: string | null
  notes: string
}

interface Collection {
  staff_user_id: string
  staff_name: string
  method: string
  transactions: number
  total_naira: number
  tendered_naira: number
  change_given_naira: number
}

interface CashResponse {
  sessions: CashSession[]
  collections: Collection[]
  canReview: boolean
  currentUserId: string
}

async function cashFetcher(url: string): Promise<CashResponse> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = await response.json().catch(() => ({})) as CashResponse & { error?: string }
  if (!response.ok) throw new Error(data.error ?? 'Could not load staff cash records.')
  return data
}

export function CashReconciliationPanel() {
  const { actualRole, notify } = usePos()
  const { data, error, isLoading, mutate } = useSWR<CashResponse>(
    '/api/pos/cash-sessions',
    cashFetcher,
    { refreshInterval: 15000 },
  )
  const [openingFloat, setOpeningFloat] = useState('0')
  const [countedCash, setCountedCash] = useState('')
  const [busy, setBusy] = useState(false)
  const [reviewingId, setReviewingId] = useState<number | null>(null)

  const openSession = data?.sessions.find((session) => session.staff_user_id === data.currentUserId && session.status === 'open')
  const mySubmitted = data?.sessions.find((session) => session.staff_user_id === data.currentUserId && session.status === 'submitted')
  const isManager = ['admin', 'director', 'manager'].includes(actualRole)

  async function startSession() {
    const float = Math.floor(Number(openingFloat) || 0)
    if (float < 0 || float > 20_000_000) {
      notify('Enter a valid opening float.', 'error')
      return
    }
    setBusy(true)
    try {
      await postJson('/api/pos/cash-sessions', 'POST', { action: 'open', openingFloatNaira: float })
      notify('Cash session opened.', 'success')
      setOpeningFloat('0')
      await mutate()
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : 'Could not open the cash session.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function submitCount() {
    if (!openSession) return
    const counted = Math.floor(Number(countedCash) || 0)
    if (counted < 0 || counted > 100_000_000) {
      notify('Enter a valid cash count.', 'error')
      return
    }
    setBusy(true)
    try {
      const result = await postJson<{ session: CashSession }>('/api/pos/cash-sessions', 'POST', {
        action: 'submit',
        sessionId: openSession.id,
        countedCashNaira: counted,
      })
      const variance = Number(result.session.variance_naira ?? 0)
      notify(variance === 0 ? 'Cash count balanced and submitted.' : `Cash count submitted with a ${formatNaira(Math.abs(variance))} ${variance < 0 ? 'shortage' : 'surplus'}.`, variance === 0 ? 'success' : 'info')
      setCountedCash('')
      await mutate()
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : 'Could not submit the cash count.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function reviewSession(sessionId: number, decision: 'approve' | 'reject') {
    setReviewingId(sessionId)
    try {
      await postJson('/api/pos/cash-sessions', 'POST', { action: 'review', sessionId, decision })
      notify(decision === 'approve' ? 'Cash session approved.' : 'Cash session flagged for follow-up.', decision === 'approve' ? 'success' : 'info')
      await mutate()
    } catch (caught) {
      notify(caught instanceof Error ? caught.message : 'Could not review this cash session.', 'error')
    } finally {
      setReviewingId(null)
    }
  }

  const sessions = data?.sessions ?? []
  const collections = data?.collections ?? []
  const pendingReview = sessions.filter((session) => session.status === 'submitted')

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Wallet className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight">Staff collections &amp; cash reconciliation</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Every payment is attributed to the staff member who recorded it. Staff can open a cash session, count the till and submit the result for management review.
          </p>
        </div>
      </div>

      {error && !data ? (
        <Card><p className="text-sm text-destructive">{error instanceof Error ? error.message : 'Could not load cash records.'}</p></Card>
      ) : isLoading && !data ? (
        <Card className="flex items-center gap-3"><Spinner /><span className="text-sm text-muted-foreground">Loading staff collections…</span></Card>
      ) : (
        <>
          <Card>
            {openSession ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold tracking-[0.15em] text-primary uppercase">Cash session open</p>
                    <p className="mt-1 text-sm text-muted-foreground">Opened {new Date(openSession.opened_at).toLocaleString('en-NG')}</p>
                  </div>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">Active</span>
                </div>
                <Field label="Cash counted at closing (₦)" hint="Count the physical cash after removing the opening float from the expected sales total.">
                  <TextInput type="number" min={0} max={100000000} inputMode="numeric" value={countedCash} onChange={(event) => setCountedCash(event.target.value)} placeholder="Enter counted cash" />
                </Field>
                <Button block disabled={busy || countedCash.trim() === ''} onClick={() => void submitCount()}>
                  <Check className="size-4" aria-hidden="true" /> {busy ? 'Submitting…' : 'Submit cash count'}
                </Button>
              </div>
            ) : mySubmitted ? (
              <div className="flex items-start gap-3">
                <Clock3 className="mt-0.5 size-5 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">Cash count submitted for review</p>
                  <p className="mt-1 text-xs text-muted-foreground">Expected {formatNaira(mySubmitted.expected_cash_naira)} · Counted {formatNaira(mySubmitted.counted_cash_naira ?? 0)}</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <p className="text-xs font-semibold tracking-[0.15em] text-primary uppercase">Start your shift</p>
                  <p className="mt-1 text-sm text-muted-foreground">Open a cash session to track cash collected during your shift.</p>
                </div>
                <Field label="Opening cash float (₦)">
                  <TextInput type="number" min={0} max={20000000} inputMode="numeric" value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} />
                </Field>
                <Button block disabled={busy} onClick={() => void startSession()}>
                  <CircleDollarSign className="size-4" aria-hidden="true" /> {busy ? 'Opening…' : 'Open cash session'}
                </Button>
              </div>
            )}
          </Card>

          {data?.canReview && (
            <Card>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-lg font-semibold">Awaiting management review</h3>
                <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">{pendingReview.length}</span>
              </div>
              {pendingReview.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No submitted cash sessions are awaiting review.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {pendingReview.map((session) => (
                    <div key={session.id} className="rounded-xl border border-border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">{session.staff_name ?? session.staff_user_id}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">Session #{session.id} · {new Date(session.opened_at).toLocaleString('en-NG')}</p>
                        </div>
                        <span className={session.variance_naira === 0 ? 'text-sm font-semibold text-primary' : 'text-sm font-semibold text-destructive'}>
                          {session.variance_naira === 0 ? 'Balanced' : `${formatNaira(Math.abs(session.variance_naira ?? 0))} ${(session.variance_naira ?? 0) < 0 ? 'short' : 'over'}`}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                        <div><p className="text-muted-foreground">Expected</p><p className="mt-1 font-mono font-semibold">{formatNaira(session.expected_cash_naira)}</p></div>
                        <div><p className="text-muted-foreground">Counted</p><p className="mt-1 font-mono font-semibold">{formatNaira(session.counted_cash_naira ?? 0)}</p></div>
                        <div><p className="text-muted-foreground">Variance</p><p className="mt-1 font-mono font-semibold">{formatNaira(session.variance_naira ?? 0)}</p></div>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button size="sm" disabled={reviewingId === session.id} onClick={() => void reviewSession(session.id, 'approve')}>
                          <Check className="size-3.5" aria-hidden="true" /> Approve
                        </Button>
                        <Button size="sm" variant="outline" disabled={reviewingId === session.id} onClick={() => void reviewSession(session.id, 'reject')}>
                          <X className="size-3.5" aria-hidden="true" /> Flag
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}

          <Card>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold">Today’s collections by staff</h3>
              <Button size="sm" variant="outline" onClick={() => void mutate()}><RotateCcw className="size-3.5" aria-hidden="true" /> Refresh</Button>
            </div>
            {collections.length === 0 ? (
              <div className="mt-3"><EmptyState title="No payments recorded yet" description="Payments collected by waiters or cashiers will appear here." /></div>
            ) : (
              <div className="mt-3 space-y-2">
                {collections.map((row) => (
                  <div key={`${row.staff_user_id}-${row.method}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{row.staff_name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{row.transactions} payment{row.transactions === 1 ? '' : 's'} · {row.method.replace('_', ' ')}</p>
                      {row.method === 'cash' && row.change_given_naira > 0 && <p className="mt-0.5 text-[11px] text-muted-foreground">Cash change given: {formatNaira(row.change_given_naira)}</p>}
                    </div>
                    <p className="shrink-0 font-mono text-sm font-semibold tabular-nums">{formatNaira(row.total_naira)}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {data?.canReview && (
            <Card>
              <h3 className="font-display text-lg font-semibold">Recent cash sessions</h3>
              <div className="mt-3 space-y-2">
                {sessions.filter((session) => session.status !== 'open' && session.status !== 'submitted').length === 0 ? (
                  <p className="text-sm text-muted-foreground">Reviewed sessions will appear here.</p>
                ) : sessions.filter((session) => session.status !== 'open' && session.status !== 'submitted').map((session) => (
                  <div key={session.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium">{session.staff_name ?? session.staff_user_id}</p>
                      <p className="text-xs text-muted-foreground">Session #{session.id}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold">{formatNaira(session.variance_naira ?? 0)}</p>
                      <p className="text-[11px] text-muted-foreground capitalize">{session.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
