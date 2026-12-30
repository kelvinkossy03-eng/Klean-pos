'use client'

import { createContext, useContext } from 'react'
import type { QueuedOrder } from '@/lib/pos/offline'
import type { ReportSummary } from '@/lib/pos/admin'
import type {
  OrderType,
  PaymentMethod,
  PosCatalog,
  PosOrder,
  PrintPayload,
  StaffRole,
  StaffSessionContext,
  Station,
} from '@/lib/pos/types'

export type ViewId =
  | 'overview'
  | 'terminal'
  | 'sales-display'
  | 'floor'
  | 'orders'
  | 'station'
  | 'menu'
  | 'inventory'
  | 'staff'
  | 'reports'
  | 'devices'
  | 'settings'

export interface OrderDraft {
  orderType: OrderType
  tableId: number | null
  guestName: string | null
  guestPhone: string | null
  guestCount: number | null
  notes: string
  items: { menuItemId: number; quantity: number; optionIds: string[]; notes: string; plateNumber: number }[]
  discountPercent: number
  tipNaira: number
  payment: { method: PaymentMethod; amountPaidNaira: number } | null
}

export interface StaffVerificationInput {
  method: 'nfc' | 'pin'
  uid?: string
  staffCode?: string
  pin: string
  clientId?: string
}

export interface SubmitOrderResult {
  ok: boolean
  queued?: boolean
  error?: string
  order?: PosOrder
  orderNumber?: string
}

export interface PosAppValue {
  session: StaffSessionContext
  role: StaffRole
  actualRole: StaffRole
  catalog?: PosCatalog
  catalogLoading: boolean
  catalogError?: string
  refreshCatalog: () => Promise<unknown>
  adminPost: <T = unknown>(action: string, payload: unknown) => Promise<T>
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void
  view: ViewId
  openView: (view: ViewId, options?: { station?: Station; tableId?: number | null; orderId?: number | null }) => void
  station: Station
  setStation: (station: Station) => void
  terminalTableId: number | null
  focusOrderId: number | null
  online: boolean
  queue: QueuedOrder[]
  syncing: boolean
  submitOrder: (draft: OrderDraft, staffVerification?: StaffVerificationInput) => Promise<SubmitOrderResult>
  printJob: (payload: PrintPayload, after?: () => Promise<unknown> | unknown) => void
  orders: PosOrder[]
}

export const PosAppContext = createContext<PosAppValue | null>(null)

export function usePos(): PosAppValue {
  const value = useContext(PosAppContext)
  if (!value) throw new Error('usePos must be used inside the POS dashboard shell')
  return value
}

export async function postJson<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await response.json().catch(() => ({}))) as { error?: string } & T
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.')
  return data
}

export type { ReportSummary }
