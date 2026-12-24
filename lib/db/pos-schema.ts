import {
  bigint,
  bigserial,
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import type {
  DeviceMode,
  DeviceStation,
  DeviceType,
  Fulfillment,
  MenuOptionGroup,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  PosSettings,
  PrintJobType,
  PrintPayload,
  SelectedOption,
  StaffRole,
  StaffStatus,
  Station,
  TicketStatus,
} from '@/lib/pos/types'


export const posRestaurants = pgTable('pos_restaurants', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  ownerUserId: text('owner_user_id'),
  plan: text('plan').notNull().default('starter'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posBranches = pgTable('pos_branches', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  branchCode: text('branch_code').notNull(),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default(''),
  state: text('state').notNull().default(''),
  phone: text('phone').notNull().default(''),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posRestaurantMemberships = pgTable('pos_restaurant_memberships', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  userId: text('user_id').notNull(),
  role: text('role').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posBranchMemberships = pgTable('pos_branch_memberships', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  userId: text('user_id').notNull(),
  canManageStaff: boolean('can_manage_staff').notNull().default(false),
  canManageMenu: boolean('can_manage_menu').notNull().default(false),
  canManageReports: boolean('can_manage_reports').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posBranchSettings = pgTable('pos_branch_settings', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  data: jsonb('data').$type<PosSettings>().notNull().default({} as PosSettings),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posOrderPayments = pgTable('pos_order_payments', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  orderId: integer('order_id').notNull(),
  method: text('method').notNull(),
  amountNaira: integer('amount_naira').notNull(),
  tenderedNaira: integer('tendered_naira').notNull().default(0),
  changeGivenNaira: integer('change_given_naira').notNull().default(0),
  status: text('status').notNull().default('captured'),
  reference: text('reference'),
  idempotencyKey: text('idempotency_key').notNull(),
  recordedByUserId: text('recorded_by_user_id'),
  recordedByName: text('recorded_by_name').notNull().default(''),
  source: text('source').notNull().default('pos'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posCashSessions = pgTable('pos_cash_sessions', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  staffUserId: text('staff_user_id').notNull(),
  openedByUserId: text('opened_by_user_id').notNull(),
  closedByUserId: text('closed_by_user_id'),
  openingFloatNaira: integer('opening_float_naira').notNull().default(0),
  expectedCashNaira: integer('expected_cash_naira').notNull().default(0),
  countedCashNaira: integer('counted_cash_naira'),
  varianceNaira: integer('variance_naira'),
  status: text('status').notNull().default('open'),
  openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  reviewedByUserId: text('reviewed_by_user_id'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  notes: text('notes').notNull().default(''),
})

export const posStaffInvites = pgTable('pos_staff_invites', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  token: text('token').notNull(),
  role: text('role').notNull(),
  invitedEmail: text('invited_email'),
  createdByUserId: text('created_by_user_id'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  maxUses: integer('max_uses').notNull().default(1),
  useCount: integer('use_count').notNull().default(0),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posAuditLog = pgTable('pos_audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  actorUserId: text('actor_user_id'),
  actorName: text('actor_name').notNull().default(''),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posSettings = pgTable('pos_settings', {
  id: integer('id').primaryKey(),
  data: jsonb('data').$type<PosSettings>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const staffProfiles = pgTable(
  'staff_profiles',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull(),
    restaurantId: bigint('restaurant_id', { mode: 'number' }),
    branchId: bigint('branch_id', { mode: 'number' }),
    staffCode: text('staff_code').notNull(),
    role: text('role').$type<StaffRole>().notNull().default('waiter'),
    requestedRole: text('requested_role').$type<StaffRole | null>(),
    status: text('status').$type<StaffStatus>().notNull().default('pending'),
    phone: text('phone').notNull().default(''),
    pinHash: text('pin_hash'),
    pinUpdatedAt: timestamp('pin_updated_at', { withTimezone: true }),
    nfcUid: text('nfc_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('staff_profiles_user_id_key').on(table.userId),
    uniqueIndex('staff_profiles_staff_code_key').on(table.staffCode),
    uniqueIndex('staff_profiles_nfc_uid_key').on(table.nfcUid),
  ],
)

export const posCategories = pgTable('pos_categories', {
  id: serial('id').primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  stationDefault: text('station_default').$type<Station>().notNull().default('kitchen'),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posMenuItems = pgTable('pos_menu_items', {
  id: serial('id').primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  categoryId: integer('category_id').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  priceNaira: integer('price_naira').notNull(),
  station: text('station').$type<Station>().notNull().default('kitchen'),
  fulfillment: text('fulfillment').$type<Fulfillment>().notNull().default('made_to_order'),
  prepMinutes: integer('prep_minutes').notNull().default(15),
  available: boolean('available').notNull().default(true),
  featured: boolean('featured').notNull().default(false),
  trackStock: boolean('track_stock').notNull().default(false),
  stock: integer('stock'),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  options: jsonb('options').$type<MenuOptionGroup[]>().notNull().default([]),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posTables = pgTable('pos_tables', {
  id: serial('id').primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  label: text('label').notNull(),
  zone: text('zone').notNull().default('Main hall'),
  seats: integer('seats').notNull().default(4),
  active: boolean('active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posOrders = pgTable('pos_orders', {
  id: serial('id').primaryKey(),
  restaurantId: bigint('restaurant_id', { mode: 'number' }).notNull(),
  branchId: bigint('branch_id', { mode: 'number' }).notNull(),
  orderNumber: text('order_number').notNull().unique(),
  clientId: text('client_id').notNull().unique(),
  channel: text('channel').notNull().default('pos'),
  orderType: text('order_type').$type<OrderType>().notNull(),
  tableId: integer('table_id'),
  tableLabel: text('table_label'),
  guestName: text('guest_name'),
  guestPhone: text('guest_phone'),
  guestCount: integer('guest_count'),
  staffUserId: text('staff_user_id'),
  staffName: text('staff_name'),
  status: text('status').$type<OrderStatus>().notNull().default('preparing'),
  paymentStatus: text('payment_status').$type<PaymentStatus>().notNull().default('unpaid'),
  paymentMethod: text('payment_method').$type<PaymentMethod>(),
  subtotalNaira: integer('subtotal_naira').notNull().default(0),
  discountNaira: integer('discount_naira').notNull().default(0),
  discountPercent: integer('discount_percent').notNull().default(0),
  vatNaira: integer('vat_naira').notNull().default(0),
  serviceChargeNaira: integer('service_charge_naira').notNull().default(0),
  tipNaira: integer('tip_naira').notNull().default(0),
  totalNaira: integer('total_naira').notNull().default(0),
  amountPaidNaira: integer('amount_paid_naira').notNull().default(0),
  changeNaira: integer('change_naira').notNull().default(0),
  notes: text('notes').notNull().default(''),
  source: text('source').notNull().default('online'),
  offlineCreatedAt: timestamp('offline_created_at', { withTimezone: true }),
  deviceId: integer('device_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  firedAt: timestamp('fired_at', { withTimezone: true }),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  servedAt: timestamp('served_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
})

export const posOrderItems = pgTable('pos_order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull(),
  menuItemId: integer('menu_item_id'),
  name: text('name').notNull(),
  station: text('station').$type<Station>().notNull(),
  fulfillment: text('fulfillment').$type<Fulfillment>().notNull(),
  unitPriceNaira: integer('unit_price_naira').notNull(),
  quantity: integer('quantity').notNull(),
  options: jsonb('options').$type<SelectedOption[]>().notNull().default([]),
  notes: text('notes').notNull().default(''),
  lineTotalNaira: integer('line_total_naira').notNull(),
  prepMinutes: integer('prep_minutes').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
})

export const posOrderTickets = pgTable('pos_order_tickets', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull(),
  station: text('station').$type<Station>().notNull(),
  ticketNumber: text('ticket_number').notNull(),
  status: text('status').$type<TicketStatus>().notNull().default('queued'),
  requiresPrep: boolean('requires_prep').notNull().default(true),
  printedAt: timestamp('printed_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  readyAt: timestamp('ready_at', { withTimezone: true }),
  servedAt: timestamp('served_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posOrderEvents = pgTable('pos_order_events', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull(),
  status: text('status').notNull(),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const posPrintJobs = pgTable('pos_print_jobs', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').notNull(),
  ticketId: integer('ticket_id'),
  station: text('station').$type<Station | 'cashier'>().notNull(),
  jobType: text('job_type').$type<PrintJobType>().notNull(),
  status: text('status').notNull().default('pending'),
  copies: integer('copies').notNull().default(1),
  paperWidth: integer('paper_width').notNull().default(80),
  payload: jsonb('payload').$type<PrintPayload>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  printedAt: timestamp('printed_at', { withTimezone: true }),
})

export const posDevices = pgTable(
  'pos_devices',
  {
    id: serial('id').primaryKey(),
    restaurantId: bigint('restaurant_id', { mode: 'number' }),
    branchId: bigint('branch_id', { mode: 'number' }),
    name: text('name').notNull(),
    type: text('type').$type<DeviceType>().notNull(),
    mode: text('mode').$type<DeviceMode>().notNull(),
    station: text('station').$type<DeviceStation>().notNull().default('floor'),
    status: text('status').notNull().default('active'),
    pairCode: text('pair_code').notNull(),
    pairCodeExpiresAt: timestamp('pair_code_expires_at', { withTimezone: true }).notNull(),
    token: text('token'),
    pairedAt: timestamp('paired_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('pos_devices_pair_code_key').on(table.pairCode),
    uniqueIndex('pos_devices_token_key').on(table.token),
  ],
)
