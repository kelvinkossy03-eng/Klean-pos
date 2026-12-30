export type BusinessType =
  | 'restaurant'
  | 'retail'
  | 'supermarket'
  | 'pharmacy'
  | 'fashion'
  | 'electronics'
  | 'wholesale'
  | 'hardware'
  | 'beauty'
  | 'other'

export const STAFF_ROLES = [
  'admin',
  'director',
  'manager',
  'waiter',
  'cashier',
  'kitchen',
  'bar',
] as const

export type StaffRole = (typeof STAFF_ROLES)[number]
export type StaffStatus = 'active' | 'pending' | 'suspended'
export type Station = 'kitchen' | 'bar'
export type Fulfillment = 'ready' | 'made_to_order'
export type OrderType = 'dine_in' | 'takeaway' | 'delivery'
export type PaymentMethod = 'cash' | 'transfer' | 'pos_card'
export type PaymentStatus = 'unpaid' | 'paid' | 'refunded'
export type OrderStatus = 'preparing' | 'ready' | 'served' | 'completed' | 'cancelled'
export type TicketStatus = 'queued' | 'preparing' | 'ready' | 'served' | 'cancelled'
export type DeviceType = 'phone' | 'tablet' | 'terminal'
export type DeviceMode = 'staff_phone' | 'shared_tablet' | 'dedicated_pin' | 'dedicated_nfc'
export type DevicePolicy = 'any' | 'tablet_or_terminal' | 'terminal_only'
export type TerminalAuth = 'pin' | 'nfc' | 'pin_or_nfc'
export type TerminalLogin = 'grid' | 'code'
export type PrintJobType = 'kot' | 'receipt'
export type PrintJobStatus = 'pending' | 'printed' | 'failed'
export type StationMode = 'kds' | 'printer' | 'both'

export const POS_ROLES: StaffRole[] = ['admin', 'director', 'manager', 'waiter', 'cashier', 'kitchen', 'bar']
export const FLOOR_ROLES: StaffRole[] = ['admin', 'director', 'manager', 'waiter', 'cashier']
export const MANAGEMENT_ROLES: StaffRole[] = ['admin', 'director', 'manager']
export const STATION_ROLES: StaffRole[] = ['admin', 'director', 'manager', 'kitchen', 'bar']
export const BACK_OFFICE_ROLES: StaffRole[] = ['admin', 'director', 'manager']

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: 'Owner / Admin',
  director: 'Director',
  manager: 'Manager',
  waiter: 'Waiter',
  cashier: 'Cashier',
  kitchen: 'Kitchen',
  bar: 'Bar',
}

export const ROLE_SHORT_LABELS: Record<StaffRole, string> = {
  admin: 'Admin',
  director: 'Director',
  manager: 'Manager',
  waiter: 'Waiter',
  cashier: 'Cashier',
  kitchen: 'Kitchen',
  bar: 'Bar',
}

export const STATION_LABELS: Record<Station, string> = {
  kitchen: 'Kitchen',
  bar: 'Bar',
}

export const FULFILLMENT_LABELS: Record<Fulfillment, string> = {
  ready: 'Ready-made',
  made_to_order: 'Made to order',
}

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  dine_in: 'Dine in',
  takeaway: 'Takeaway',
  delivery: 'Delivery',
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  preparing: 'In progress',
  ready: 'Ready to serve',
  served: 'Served',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  queued: 'New ticket',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Served',
  cancelled: 'Cancelled',
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  transfer: 'Bank transfer',
  pos_card: 'POS / Card',
}

export const DEVICE_TYPE_LABELS: Record<DeviceType, string> = {
  phone: 'Staff phone',
  tablet: 'Tablet',
  terminal: 'Dedicated terminal',
}

export const DEVICE_MODE_LABELS: Record<DeviceMode, string> = {
  staff_phone: 'Personal phone',
  shared_tablet: 'Shared floor tablet',
  dedicated_pin: 'Dedicated screen · PIN',
  dedicated_nfc: 'Dedicated screen · NFC card',
}

export const DEVICE_STATIONS = ['floor', 'cashier', 'kitchen', 'bar', 'manager'] as const
export type DeviceStation = (typeof DEVICE_STATIONS)[number]

export const DEVICE_STATION_LABELS: Record<DeviceStation, string> = {
  floor: 'Floor / waiters',
  cashier: 'Cashier',
  kitchen: 'Kitchen',
  bar: 'Bar',
  manager: 'Manager',
}

export const ROLE_PERMISSIONS: Record<StaffRole, StaffRole[]> = {
  admin: ['admin', 'director', 'manager', 'waiter', 'cashier', 'kitchen', 'bar'],
  director: ['admin', 'director', 'manager', 'waiter', 'cashier', 'kitchen', 'bar'],
  manager: ['waiter', 'cashier', 'kitchen', 'bar'],
  waiter: [],
  cashier: [],
  kitchen: [],
  bar: [],
}

export const TICKET_ACTIONS: Record<StaffRole, ('prepare' | 'ready' | 'serve')[]> = {
  admin: ['prepare', 'ready', 'serve'],
  director: ['prepare', 'ready', 'serve'],
  manager: ['prepare', 'ready', 'serve'],
  waiter: ['serve'],
  cashier: ['serve'],
  kitchen: ['prepare', 'ready'],
  bar: ['prepare', 'ready'],
}

export interface MenuOption {
  id: string
  name: string
  priceDeltaNaira: number
}

export interface MenuOptionGroup {
  id: string
  name: string
  required: boolean
  maxSelect: number
  options: MenuOption[]
}

export interface SelectedOption {
  groupId: string
  groupName: string
  optionId: string
  optionName: string
  priceDeltaNaira: number
}

export interface StationConfig {
  enabled: boolean
  mode: StationMode
  printerName: string
  connection: 'usb' | 'bluetooth' | 'network'
  networkAddress: string
  paperWidth: 58 | 80
  copies: number
  autoPrint: boolean
  kdsSound: boolean
  warnAfterMinutes: number
}

export interface PosOperationSettings {
  orderEntry: 'shared_terminal' | 'individual_devices' | 'hybrid'
  staffIdentification: 'pin' | 'nfc' | 'pin_or_nfc' | 'account'
  paymentCollection: 'waiter' | 'cashier' | 'mixed'
  kitchenMode: 'printer' | 'display' | 'both'
  tableMode: 'required' | 'optional' | 'disabled'
  platesEnabled: boolean
  cashierEnabled: boolean
}

export interface PosSettings {
  operation: PosOperationSettings
  restaurant: {
    businessType: BusinessType
    name: string
    legalName: string
    branch: string
    address: string
    city: string
    state: string
    phone: string
    email: string
    orderPrefix: string
    receiptFooter: string
    kotFooter: string
  }
  money: {
    currency: 'NGN'
    vatPercent: number
    pricesIncludeVat: boolean
    serviceChargePercent: number
    serviceChargeOn: 'dine_in' | 'all'
    roundToNearest: number
    allowTips: boolean
    tipPresets: number[]
    allowDiscounts: boolean
    maxWaiterDiscountPercent: number
    maxManagerDiscountPercent: number
  }
  service: {
    acceptOrders: boolean
    pauseMessage: string
    orderTypes: {
      dineIn: boolean
      takeaway: boolean
      delivery: boolean
    }
    requireTable: boolean
    requireGuestNameForTakeaway: boolean
    requirePaymentBeforeFire: boolean
    defaultPrepMinutes: number
  }
  stations: Record<Station, StationConfig>
  devices: {
    policy: DevicePolicy
    allowedTypes: Record<DeviceType, boolean>
    terminalAuth: TerminalAuth
    terminalLogin: TerminalLogin
    autoLockMinutes: number
  }
  staff: {
    selfSignUp: boolean
    requireApproval: boolean
    defaultRole: 'waiter' | 'cashier' | 'kitchen' | 'bar'
    allowedSignUpRoles: ('waiter' | 'cashier' | 'kitchen' | 'bar')[]
    showOnTerminal: boolean
  }
  offline: {
    enabled: boolean
    syncIntervalSeconds: number
    allowOfflinePayments: boolean
    offlinePaymentMethods: PaymentMethod[]
    allowOfflineDiscounts: boolean
    maxQueuedOrders: number
    offlineOrderPrefix: string
  }
  payments: {
    methods: {
      cash: boolean
      transfer: boolean
      posCard: boolean
    }
    allowPayLater: boolean
  }
  receipts: {
    printReceiptAfterPayment: boolean
    showStaffName: boolean
    showVatLine: boolean
    paperWidth: 58 | 80
  }
  operations: {
    allowItemNotes: boolean
    lowStockThreshold: number
    showStockCounts: boolean
    requireManagerForVoid: boolean
  }
}

export const DEFAULT_POS_SETTINGS: PosSettings = {
  operation: {
    orderEntry: 'shared_terminal',
    staffIdentification: 'pin_or_nfc',
    paymentCollection: 'mixed',
    kitchenMode: 'both',
    tableMode: 'optional',
    platesEnabled: true,
    cashierEnabled: true,
  },
  restaurant: {
    businessType: 'restaurant',
    name: 'Idera Kitchen & Bar',
    legalName: 'Idera Hospitality Limited',
    branch: 'Lekki Phase 1',
    address: '12B Admiralty Way',
    city: 'Lekki',
    state: 'Lagos',
    phone: '+234 801 234 5678',
    email: 'hello@idera.ng',
    orderPrefix: 'IDR',
    receiptFooter: 'Thank you for dining with us. Wi-Fi: IderaGuest / naijaeats',
    kotFooter: 'Fire it right. Send it hot.',
  },
  money: {
    currency: 'NGN',
    vatPercent: 7.5,
    pricesIncludeVat: true,
    serviceChargePercent: 5,
    serviceChargeOn: 'dine_in',
    roundToNearest: 0,
    allowTips: true,
    tipPresets: [5, 10, 15],
    allowDiscounts: true,
    maxWaiterDiscountPercent: 10,
    maxManagerDiscountPercent: 25,
  },
  service: {
    acceptOrders: true,
    pauseMessage: 'Orders are paused for a moment. Please check back shortly.',
    orderTypes: { dineIn: true, takeaway: true, delivery: true },
    requireTable: false,
    requireGuestNameForTakeaway: true,
    requirePaymentBeforeFire: false,
    defaultPrepMinutes: 15,
  },
  stations: {
    kitchen: {
      enabled: true,
      mode: 'kds',
      printerName: 'Kitchen KOT',
      connection: 'usb',
      networkAddress: '',
      paperWidth: 80,
      copies: 1,
      autoPrint: false,
      kdsSound: true,
      warnAfterMinutes: 12,
    },
    bar: {
      enabled: true,
      mode: 'printer',
      printerName: 'Bar KOT',
      connection: 'bluetooth',
      networkAddress: '',
      paperWidth: 80,
      copies: 1,
      autoPrint: false,
      kdsSound: true,
      warnAfterMinutes: 8,
    },
  },
  devices: {
    policy: 'any',
    allowedTypes: { phone: true, tablet: true, terminal: true },
    terminalAuth: 'pin_or_nfc',
    terminalLogin: 'grid',
    autoLockMinutes: 0,
  },
  staff: {
    selfSignUp: true,
    requireApproval: true,
    defaultRole: 'waiter',
    allowedSignUpRoles: ['waiter', 'cashier', 'kitchen', 'bar'],
    showOnTerminal: true,
  },
  offline: {
    enabled: true,
    syncIntervalSeconds: 15,
    allowOfflinePayments: true,
    offlinePaymentMethods: ['cash', 'transfer'],
    allowOfflineDiscounts: true,
    maxQueuedOrders: 50,
    offlineOrderPrefix: 'OFF',
  },
  payments: {
    methods: { cash: true, transfer: true, posCard: true },
    allowPayLater: true,
  },
  receipts: {
    printReceiptAfterPayment: false,
    showStaffName: true,
    showVatLine: true,
    paperWidth: 80,
  },
  operations: {
    allowItemNotes: true,
    lowStockThreshold: 5,
    showStockCounts: true,
    requireManagerForVoid: true,
  },
}

export interface PosCategory {
  id: number
  name: string
  description: string
  stationDefault: Station
  sortOrder: number
  active: boolean
}

export interface PosMenuItem {
  id: number
  categoryId: number
  name: string
  description: string
  priceNaira: number
  station: Station
  fulfillment: Fulfillment
  prepMinutes: number
  available: boolean
  featured: boolean
  trackStock: boolean
  stock: number | null
  tags: string[]
  options: MenuOptionGroup[]
  sortOrder: number
}

export type InventoryAdjustmentType = 'receive' | 'remove' | 'count'

export type InventoryMovementType = 'receive' | 'remove' | 'count' | 'sale' | 'sale_reversal' | 'adjustment'

export interface InventoryMovement {
  id: string
  movementType: InventoryMovementType | string
  itemId: number
  itemName: string
  quantityDelta: number
  stockBefore: number | null
  stockAfter: number | null
  reason: string
  actorName: string
  reference: string | null
  createdAt: string
}

export interface PosTable {
  id: number
  label: string
  zone: string
  seats: number
  active: boolean
  sortOrder: number
}

export interface PosOrderItem {
  id: number
  orderId: number
  menuItemId: number | null
  name: string
  station: Station
  fulfillment: Fulfillment
  unitPriceNaira: number
  quantity: number
  options: SelectedOption[]
  notes: string
  lineTotalNaira: number
  prepMinutes: number
  sortOrder: number
  plateNumber: number
}

export interface PosOrderTicket {
  id: number
  orderId: number
  station: Station
  ticketNumber: string
  status: TicketStatus
  requiresPrep: boolean
  printedAt: string | null
  startedAt: string | null
  readyAt: string | null
  servedAt: string | null
  createdAt: string
}

export interface PosOrderEvent {
  id: number
  status: string
  note: string
  createdAt: string
}

export interface PosOrder {
  id: number
  orderNumber: string
  clientId: string
  channel: string
  orderType: OrderType
  tableId: number | null
  tableLabel: string | null
  guestName: string | null
  guestPhone: string | null
  guestCount: number | null
  staffUserId: string | null
  staffName: string | null
  status: OrderStatus
  paymentStatus: PaymentStatus
  paymentMethod: PaymentMethod | null
  subtotalNaira: number
  discountNaira: number
  vatNaira: number
  serviceChargeNaira: number
  tipNaira: number
  totalNaira: number
  amountPaidNaira: number
  changeNaira: number
  discountPercent: number
  notes: string
  source: string
  offlineCreatedAt: string | null
  deviceId: number | null
  createdAt: string
  updatedAt: string
  firedAt: string | null
  paidAt: string | null
  servedAt: string | null
  completedAt: string | null
  cancelledAt: string | null
  items: PosOrderItem[]
  tickets: PosOrderTicket[]
  events: PosOrderEvent[]
}

export interface PosStaff {
  id: number
  restaurantId?: number | null
  branchId?: number | null
  userId: string
  name: string
  email: string
  staffCode: string
  role: StaffRole
  requestedRole: StaffRole | null
  status: StaffStatus
  phone: string
  hasPin: boolean
  nfcUid: string | null
  createdAt: string
  updatedAt: string
}

export interface PosDevice {
  id: number
  restaurantId?: number
  branchId?: number
  name: string
  type: DeviceType
  mode: DeviceMode
  station: DeviceStation
  status: 'active' | 'revoked'
  pairCode: string
  pairCodeExpiresAt: string
  pairedAt: string | null
  lastSeenAt: string | null
  createdAt: string
}

export interface PrintJobView {
  id: number
  orderId: number
  ticketId: number | null
  station: Station | 'cashier'
  jobType: PrintJobType
  status: PrintJobStatus
  copies: number
  paperWidth: 58 | 80
  payload: PrintPayload
  createdAt: string
  printedAt: string | null
}

export interface PrintPayload {
  paperWidth?: 58 | 80
  restaurantName: string
  branch: string
  address: string
  phone: string
  orderNumber: string
  stationLabel: string
  orderTypeLabel: string
  tableLabel: string | null
  guestName: string | null
  staffName: string | null
  createdAt: string
  items: {
    quantity: number
    name: string
    plateNumber?: number
    options: string[]
    notes: string
  }[]
  subtotalNaira?: number
  discountNaira?: number
  vatNaira?: number
  serviceChargeNaira?: number
  tipNaira?: number
  totalNaira?: number
  paymentMethod?: string | null
  paymentStatus?: string
  amountPaidNaira?: number
  changeNaira?: number
  footer: string
  ticketNumber?: string
}

export interface PosCatalog {
  settings: PosSettings
  categories: PosCategory[]
  items: PosMenuItem[]
  tables: PosTable[]
  activeOrders: PosOrder[]
}

export interface PosBranchSummary {
  id: number
  name: string
  code: string
  city: string
  state: string
}

export interface StaffSessionContext {
  restaurantId: number
  branchId: number
  branchName: string
  restaurantName: string
  restaurantPlan: 'starter' | 'standard' | 'professional'
  branches: PosBranchSummary[]
  user: {
    id: string
    name: string
    email: string
  }
  staff: PosStaff
  actualRole: StaffRole
  effectiveRole: StaffRole
  canSwitchView: boolean
  pairedDevice: PosDevice | null
}

export const PAPER_WIDTH_LABELS: Record<58 | 80, string> = {
  58: '58 mm',
  80: '80 mm',
}

export const CONNECTION_LABELS: Record<StationConfig['connection'], string> = {
  usb: 'USB',
  bluetooth: 'Bluetooth',
  network: 'Network (LAN)',
}
