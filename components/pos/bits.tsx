'use client'

import { useEffect, useState } from 'react'
import { Pill } from '@/components/pos/ui'
import { timeAgo } from '@/lib/pos/format'
import {
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  TICKET_STATUS_LABELS,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  type TicketStatus,
} from '@/lib/pos/types'

export function OrderStatusPill({ status }: { status: OrderStatus }) {
  const tone: Record<OrderStatus, 'primary' | 'accent' | 'neutral' | 'muted' | 'danger'> = {
    preparing: 'primary',
    ready: 'accent',
    served: 'neutral',
    completed: 'muted',
    cancelled: 'danger',
  }
  return <Pill tone={tone[status]}>{ORDER_STATUS_LABELS[status]}</Pill>
}

export function TicketStatusPill({ status }: { status: TicketStatus }) {
  const tone: Record<TicketStatus, 'primary' | 'accent' | 'neutral' | 'muted' | 'danger'> = {
    queued: 'neutral',
    preparing: 'primary',
    ready: 'accent',
    served: 'muted',
    cancelled: 'danger',
  }
  return <Pill tone={tone[status]}>{TICKET_STATUS_LABELS[status]}</Pill>
}

export function PaymentPill({
  status,
  method,
}: {
  status: PaymentStatus
  method?: PaymentMethod | null
}) {
  if (status === 'paid') {
    return <Pill tone="accent">Paid{method ? ` · ${PAYMENT_METHOD_LABELS[method]}` : ''}</Pill>
  }
  if (status === 'refunded') return <Pill tone="danger">Refunded</Pill>
  return <Pill tone="primary">Unpaid</Pill>
}

export function Elapsed({ iso, warnAfter }: { iso: string; warnAfter?: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 20000)
    return () => window.clearInterval(timer)
  }, [])
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000))
  const late = typeof warnAfter === 'number' && minutes >= warnAfter
  return (
    <span className={late ? 'font-mono text-xs font-semibold text-destructive' : 'font-mono text-xs text-muted-foreground'}>
      {timeAgo(iso, now)}
      {late ? ' · late' : ''}
    </span>
  )
}
