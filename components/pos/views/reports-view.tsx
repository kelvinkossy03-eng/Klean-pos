'use client'

import useSWR from 'swr'
import { useState } from 'react'
import { ChartColumn, Printer } from 'lucide-react'
import { usePos } from '@/components/pos/app-context'
import { CashReconciliationPanel } from '@/components/pos/views/cash-reconciliation-panel'
import { Card, EmptyState, SectionHeading, Spinner } from '@/components/pos/ui'
import type { ReportSummary, SalesHistoryReport } from '@/lib/pos/admin'
import { formatNaira } from '@/lib/pos/format'
import { PAYMENT_METHOD_LABELS, STATION_LABELS, type PaymentMethod } from '@/lib/pos/types'

async function reportFetcher(url: string): Promise<{ report: ReportSummary }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { report?: ReportSummary; error?: string }
  if (!response.ok || !data.report) throw new Error(data.error ?? 'Could not load the report.')
  return { report: data.report }
}

interface ConsolidatedBranch {
  branchId: number
  branchName: string
  orderCount: number
  paidCount: number
  revenueNaira: number
  unpaidNaira: number
  openOrders: number
}

interface ConsolidatedReport {
  branchCount: number
  orderCount: number
  paidCount: number
  revenueNaira: number
  unpaidNaira: number
  openOrders: number
  branches: ConsolidatedBranch[]
}

async function consolidatedFetcher(url: string): Promise<{ report: ConsolidatedReport }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { report?: ConsolidatedReport; error?: string }
  if (!response.ok || !data.report) throw new Error(data.error ?? 'Could not load the consolidated report.')
  return { report: data.report }
}

function salesCsvCell(value: unknown): string {
  const raw = String(value ?? '')
  const safe = /^\s*[=+\-@]/.test(raw) ? "'" + raw : raw
  return '"' + safe.replaceAll('"', '""') + '"'
}
export function ReportsView() {
  const { catalog, actualRole, session } = usePos()
  const canSeeAllBranches = actualRole === 'admin' || actualRole === 'director'
  const { data: consolidatedData, error: consolidatedError } = useSWR<{ report: ConsolidatedReport }>(
    canSeeAllBranches ? '/api/pos/admin?resource=consolidated-report' : null,
    consolidatedFetcher,
    { refreshInterval: 30000 },
  )
  const { data, error } = useSWR<{ report: ReportSummary }>('/api/pos/admin?resource=report', reportFetcher, {
    refreshInterval: 20000,
  })
  const report = data?.report
  const peakHourly = report ? Math.max(1, ...report.hourly.map((row) => row.totalNaira)) : 1

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <SectionHeading eyebrow="Today" title="Reports" description="Sales, payment mix and staff numbers for the current trading day. Refreshes while you watch." />
        <button type="button" onClick={() => window.print()} className="no-print inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
          <Printer className="size-4" aria-hidden="true" /> Print management report
        </button>
      </div>

      {error && !report ? (
        <Card>
          <p className="text-sm text-destructive">{error instanceof Error ? error.message : 'Could not load the report.'}</p>
        </Card>
      ) : !report ? (
        <Card className="flex items-center gap-3">
          <Spinner />
          <p className="text-sm text-muted-foreground">Crunching today’s numbers…</p>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Revenue</p>
              <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums">{formatNaira(report.revenueNaira)}</p>
              <p className="mt-2 text-xs text-muted-foreground">{report.paidCount} paid tickets</p>
            </Card>
            <Card>
              <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Average ticket</p>
              <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums">
                {formatNaira(report.averageTicketNaira)}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">{report.orderCount} orders today</p>
            </Card>
            <Card>
              <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Unpaid</p>
              <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums">{formatNaira(report.unpaidNaira)}</p>
              <p className="mt-2 text-xs text-muted-foreground">Open bills on the floor</p>
            </Card>
            <Card>
              <p className="text-[0.68rem] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Open orders</p>
              <p className="mt-2 font-display text-3xl leading-none font-semibold tabular-nums">{report.openOrders}</p>
              <p className="mt-2 text-xs text-muted-foreground">Still being prepared or served</p>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="font-display text-xl font-semibold tracking-tight">Payment mix</h2>
              {report.paymentMix.length === 0 ? (
                <div className="mt-4">
                  <EmptyState title="No payments yet today" description="Take a payment from the terminal or an unpaid order to see the split." />
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {report.paymentMix.map((row) => {
                    const share = report.revenueNaira > 0 ? Math.round((row.totalNaira / report.revenueNaira) * 100) : 0
                    const label =
                      row.method === 'unpaid'
                        ? 'Unpaid'
                        : PAYMENT_METHOD_LABELS[row.method as PaymentMethod] ?? row.method
                    return (
                      <li key={row.method}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="font-medium">{label}</span>
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {row.count}× · {formatNaira(row.totalNaira)} · {share}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-secondary">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(3, share)}%` }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>

            <Card>
              <h2 className="font-display text-xl font-semibold tracking-tight">Station mix</h2>
              {report.stationMix.length === 0 ? (
                <div className="mt-4">
                  <EmptyState title="Nothing sold yet" description="Kitchen and bar sales will appear here." />
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {report.stationMix.map((row) => (
                    <li key={row.station} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-4 py-3">
                      <span>
                        <span className="block text-sm font-semibold">
                          {STATION_LABELS[row.station as keyof typeof STATION_LABELS] ?? row.station}
                        </span>
                        <span className="block text-xs text-muted-foreground">{row.quantity} items sold</span>
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums">{formatNaira(row.totalNaira)}</span>
                    </li>
                  ))}
                </ul>
              )}

              <h3 className="mt-6 font-display text-lg font-semibold tracking-tight">Top items</h3>
              {report.topItems.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Paid items will rank here.</p>
              ) : (
                <ul className="mt-3 divide-y divide-border text-sm">
                  {report.topItems.map((item, index) => (
                    <li key={item.name} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{index + 1}</span>
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                        {item.quantity}× · {formatNaira(item.totalNaira)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="font-display text-xl font-semibold tracking-tight">Sales by hour</h2>
              {report.hourly.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">No orders yet today.</p>
              ) : (
                <div className="mt-4 flex h-40 items-end gap-1.5" role="img" aria-label="Bar chart of sales by hour today">
                  {report.hourly.map((row) => (
                    <div key={row.hour} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      <span className="w-full rounded-t bg-primary/80" style={{ height: `${Math.max(4, (row.totalNaira / peakHourly) * 100)}%` }} />
                      <span className="font-mono text-[0.62rem] text-muted-foreground">{String(row.hour).padStart(2, '0')}</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                {catalog ? `Time shown in server local time · ${catalog.settings.restaurant.branch}` : 'Hourly order value'}
              </p>
            </Card>

            <Card>
              <h2 className="font-display text-xl font-semibold tracking-tight">Staff sales</h2>
              {report.staffSales.length === 0 ? (
                <div className="mt-4">
                  <EmptyState icon={<ChartColumn className="size-6" aria-hidden="true" />} title="No sales logged yet" />
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-border text-sm">
                  {report.staffSales.map((row) => (
                    <li key={row.staffName} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 truncate font-medium">{row.staffName}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                        {row.orders} order{row.orders === 1 ? '' : 's'} · {formatNaira(row.totalNaira)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
      {canSeeAllBranches && (
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold tracking-tight">All branches · today</h2>
              <p className="mt-1 text-sm text-muted-foreground">Combined trading figures across every active branch in this restaurant.</p>
            </div>
            <span className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold">
              {consolidatedData?.report.branchCount ?? session.branches.length} branches
            </span>
          </div>
          {consolidatedError && !consolidatedData ? (
            <p className="mt-3 text-sm text-destructive">{consolidatedError instanceof Error ? consolidatedError.message : 'Could not load branch totals.'}</p>
          ) : !consolidatedData ? (
            <div className="mt-4 flex items-center gap-3"><Spinner /><span className="text-sm text-muted-foreground">Loading all branch totals…</span></div>
          ) : (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
                <div className="rounded-xl bg-background/50 p-3">
                  <p className="text-xs text-muted-foreground">Combined revenue</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{formatNaira(consolidatedData.report.revenueNaira)}</p>
                </div>
                <div className="rounded-xl bg-background/50 p-3">
                  <p className="text-xs text-muted-foreground">Orders today</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{consolidatedData.report.orderCount}</p>
                </div>
                <div className="rounded-xl bg-background/50 p-3">
                  <p className="text-xs text-muted-foreground">Unpaid bills</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{formatNaira(consolidatedData.report.unpaidNaira)}</p>
                </div>
                <div className="rounded-xl bg-background/50 p-3">
                  <p className="text-xs text-muted-foreground">Open orders</p>
                  <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{consolidatedData.report.openOrders}</p>
                </div>
              </div>
              <div className="mt-4 divide-y divide-border">
                {consolidatedData.report.branches.map((branch) => (
                  <div key={branch.branchId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,auto)]">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{branch.branchName}</p>
                      <p className="text-xs text-muted-foreground">{branch.orderCount} orders · {branch.paidCount} paid · {branch.openOrders} open</p>
                    </div>
                    <div className="text-right sm:min-w-28">
                      <p className="font-mono text-sm font-semibold tabular-nums">{formatNaira(branch.revenueNaira)}</p>
                      <p className="text-[11px] text-muted-foreground">Revenue</p>
                    </div>
                    <div className="hidden text-right sm:block sm:min-w-28">
                      <p className="font-mono text-sm tabular-nums">{formatNaira(branch.unpaidNaira)}</p>
                      <p className="text-[11px] text-muted-foreground">Unpaid</p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      <SalesHistoryPanel />
      <CashReconciliationPanel />
    </div>
  )
}

function SalesHistoryPanel() {
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'}); const [start,setStart]=useState(today); const [end,setEnd]=useState(today)
 const key=`/api/pos/admin?resource=sales-history&start=${start}&end=${end}`
 const {data,error,isLoading}=useSWR<{report:SalesHistoryReport}>(key,async(url:string)=>{const r=await fetch(url,{cache:'no-store'});const b=await r.json();if(!r.ok||!b.report)throw new Error(b.error??'Could not load sales.');return b},{refreshInterval:30000,keepPreviousData:true})
 const report=data?.report
 const preset=(n:number)=>{const d=new Date(`${today}T12:00:00+01:00`);d.setDate(d.getDate()-n+1);setStart(d.toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'}));setEnd(today)}
 const csv=()=>{if(!report)return;const rows=[['Order','Date','Staff','Guest','Items','Payment','Status','Total'],...report.orders.map(o=>[o.orderNumber,new Date(o.createdAt).toLocaleString('en-GB',{timeZone:'Africa/Lagos'}),o.staffName,o.guestName??'',o.items,o.paymentMethod??'',String(o.paymentStatus)+'/'+String(o.status),String(o.totalNaira)])];const content=rows.map(r=>r.map(salesCsvCell).join(',')).join('\\r\\n');const url=URL.createObjectURL(new Blob(['\\uFEFF',content],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='klean-sales-'+start+'-'+end+'.csv';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
 return <section className="space-y-4 report-print-history"><div className="no-print"><SectionHeading eyebrow="Full sales ledger" title="Sales history" description="Compare dates, staff performance and individual transactions."/></div><Card className="space-y-4"><div className="hidden print:block"><h1 className="text-xl font-bold">Klean POS · Sales report</h1><p className="text-sm">Period: {start} to {end}</p></div>
 <div className="no-print flex flex-wrap gap-2">{[['Today',1],['Yesterday',0],['7 days',7],['30 days',30]].map(([label,n])=><button key={String(label)} onClick={()=>{if(n===0){const d=new Date(`${today}T12:00:00+01:00`);d.setDate(d.getDate()-1);const v=d.toLocaleDateString('en-CA',{timeZone:'Africa/Lagos'});setStart(v);setEnd(v)}else preset(Number(n))}} className="rounded-lg border border-border px-3 py-2 text-xs">{label}</button>)}</div>
 <div className="no-print flex flex-wrap items-end gap-3"><label className="grid gap-1 text-xs">From<input type="date" value={start} max={end} onChange={e=>setStart(e.target.value)} className="rounded-lg border border-border bg-background p-2"/></label><label className="grid gap-1 text-xs">To<input type="date" value={end} min={start} max={today} onChange={e=>setEnd(e.target.value)} className="rounded-lg border border-border bg-background p-2"/></label><button onClick={csv} disabled={!report?.orders.length} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-40">Export CSV</button></div>
 {error&&!report?<p className="text-sm text-destructive">{error.message}</p>:isLoading&&!report?<div className="flex gap-2 text-sm"><Spinner/>Loading sales…</div>:report?<>
 <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[['Revenue',formatNaira(report.revenueNaira)],['Orders',String(report.orderCount)],['Paid',String(report.paidCount)],['Unpaid',formatNaira(report.unpaidNaira)]].map(([k,v])=><div key={k} className="rounded-xl bg-background/60 p-3"><p className="text-xs text-muted-foreground">{k}</p><p className="mt-1 font-mono text-lg font-semibold">{v}</p></div>)}</div>
 <div><h3 className="mb-2 text-sm font-semibold">Sales by staff</h3><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-left text-sm"><thead className="text-xs text-muted-foreground"><tr><th className="py-2">Staff</th><th>Orders</th><th>Paid</th><th className="text-right">Sales</th></tr></thead><tbody className="divide-y divide-border">{report.staffSales.map((r,i)=><tr key={r.staffName}><td className="py-2">{i+1}. {r.staffName}</td><td>{r.orders}</td><td>{r.paidOrders}</td><td className="text-right font-mono">{formatNaira(r.totalNaira)}</td></tr>)}</tbody></table></div></div>
 <div><div className="mb-2 flex justify-between"><h3 className="text-sm font-semibold">Transaction history</h3><span className="text-xs text-muted-foreground">Latest 500</span></div><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-xs"><thead className="text-muted-foreground"><tr>{['Order / time','Staff','Items','Payment','Status','Amount'].map(x=><th key={x} className="px-2 py-2">{x}</th>)}</tr></thead><tbody className="divide-y divide-border">{report.orders.map(o=><tr key={o.id}><td className="px-2 py-3">{o.orderNumber}<p className="text-muted-foreground">{new Date(o.createdAt).toLocaleString('en-GB',{timeZone:'Africa/Lagos'})}</p></td><td className="px-2">{o.staffName}</td><td className="max-w-64 px-2">{o.items||'—'}</td><td className="px-2">{o.paymentMethod??'—'}</td><td className="px-2">{o.paymentStatus} · {o.status}</td><td className="px-2 text-right font-mono">{formatNaira(o.totalNaira)}</td></tr>)}</tbody></table></div>{!report.orders.length?<p className="text-sm text-muted-foreground">No orders for these dates.</p>:null}</div>
 </>:null}</Card></section>
}
