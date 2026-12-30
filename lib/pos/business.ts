import type { BusinessType, PosSettings } from '@/lib/pos/types'

export const BUSINESS_TYPE_OPTIONS: { value: BusinessType; label: string; description: string }[] = [
  { value: 'restaurant', label: 'Restaurant, café & bar', description: 'Tables, guest plates, kitchen/bar tickets and takeaway.' },
  { value: 'retail', label: 'Retail shop', description: 'Fast checkout, product catalogue, barcode lookup and stock counts.' },
  { value: 'supermarket', label: 'Supermarket & grocery', description: 'High-volume scanning, categories, stock counts and quick checkout.' },
  { value: 'pharmacy', label: 'Pharmacy', description: 'Product catalogue, barcode lookup and stock counts.' },
  { value: 'fashion', label: 'Fashion & boutique', description: 'Clothing, footwear, sizes, colours and product variants.' },
  { value: 'electronics', label: 'Electronics & appliances', description: 'Serial-aware product catalogue, barcode lookup and stock counts.' },
  { value: 'wholesale', label: 'Wholesale & distribution', description: 'Bulk product sales, stock counts and branch reporting.' },
  { value: 'hardware', label: 'Hardware & building materials', description: 'Tools, materials, units and barcode-assisted checkout.' },
  { value: 'beauty', label: 'Beauty & cosmetics', description: 'Beauty products, barcode lookup and inventory.' },
  { value: 'other', label: 'Other business', description: 'A flexible product and checkout workspace.' },
]

export const BUSINESS_TYPES = BUSINESS_TYPE_OPTIONS.map((option) => option.value) as BusinessType[]

export function isBusinessType(value: unknown): value is BusinessType {
  return typeof value === 'string' && BUSINESS_TYPES.includes(value as BusinessType)
}

export function isHospitalityBusiness(type: BusinessType): boolean {
  return type === 'restaurant'
}

export function getBusinessMode(type: BusinessType) {
  const hospitality = isHospitalityBusiness(type)
  const label = BUSINESS_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? 'Other business'
  return {
    label,
    hospitality,
    itemLabel: hospitality ? 'Menu' : 'Products',
    itemSingular: hospitality ? 'dish' : 'product',
    checkoutLabel: hospitality ? 'Take order' : 'Checkout',
    quickSaleLabel: hospitality ? 'Sales Display' : 'Quick sale',
    scanHint: hospitality
      ? 'Search the menu by name or category.'
      : 'Use a USB or Bluetooth barcode scanner like a keyboard, or search by product name or barcode.',
  }
}

export const DEFAULT_BUSINESS_CATEGORIES: Record<BusinessType, string[]> = {
  restaurant: ['Food', 'Drinks', 'Sides & extras'],
  retail: ['General goods', 'Household', 'Personal care', 'Other'],
  supermarket: ['Groceries', 'Drinks', 'Household', 'Personal care', 'Frozen & chilled', 'Other'],
  pharmacy: ['Prescription products', 'Over-the-counter', 'First aid', 'Personal care', 'Other'],
  fashion: ['Clothing', 'Footwear', 'Bags & accessories', 'Other'],
  electronics: ['Phones & accessories', 'Electronics', 'Home appliances', 'Other'],
  wholesale: ['Bulk goods', 'Cases & cartons', 'Supplies', 'Other'],
  hardware: ['Tools', 'Building materials', 'Electrical', 'Plumbing', 'Other'],
  beauty: ['Skincare', 'Haircare', 'Cosmetics', 'Fragrance', 'Other'],
  other: ['Products', 'Services', 'Other'],
}

export function applyBusinessDefaults(settings: PosSettings, businessType: BusinessType): PosSettings {
  if (isHospitalityBusiness(businessType)) {
    return {
      ...settings,
      restaurant: { ...settings.restaurant, businessType },
    }
  }

  return {
    ...settings,
    restaurant: { ...settings.restaurant, businessType },
    operation: {
      ...settings.operation,
      orderEntry: 'shared_terminal',
      staffIdentification: 'pin_or_nfc',
      paymentCollection: 'cashier',
      kitchenMode: 'printer',
      tableMode: 'disabled',
      platesEnabled: false,
      cashierEnabled: true,
    },
    money: {
      ...settings.money,
      serviceChargePercent: 0,
      serviceChargeOn: 'all',
      allowTips: false,
      tipPresets: [],
    },
    service: {
      ...settings.service,
      orderTypes: { dineIn: false, takeaway: true, delivery: false },
      requireTable: false,
      requireGuestNameForTakeaway: false,
      requirePaymentBeforeFire: false,
      defaultPrepMinutes: 0,
    },
    stations: {
      kitchen: { ...settings.stations.kitchen, enabled: false, mode: 'printer' },
      bar: { ...settings.stations.bar, enabled: false, mode: 'printer' },
    },
    staff: {
      ...settings.staff,
      defaultRole: 'cashier',
      allowedSignUpRoles: ['cashier'],
    },
    operations: {
      ...settings.operations,
      allowItemNotes: false,
      showStockCounts: true,
    },
  }
}

export const BARCODE_TAG_PREFIX = 'barcode:'

export function getItemBarcode(tags: string[] | null | undefined): string {
  const tag = (tags ?? []).find((value) => value.toLowerCase().startsWith(BARCODE_TAG_PREFIX))
  return tag ? tag.slice(BARCODE_TAG_PREFIX.length) : ''
}

export function getVisibleItemTags(tags: string[] | null | undefined): string[] {
  return (tags ?? []).filter((value) => !value.toLowerCase().startsWith(BARCODE_TAG_PREFIX))
}

export function withItemBarcode(tags: string[], barcode: string): string[] {
  const visible = getVisibleItemTags(tags).slice(0, 8)
  const normalized = barcode.trim().replace(/\s+/g, '').toUpperCase().slice(0, 64)
  return normalized ? [...visible, `${BARCODE_TAG_PREFIX}${normalized}`] : visible
}
