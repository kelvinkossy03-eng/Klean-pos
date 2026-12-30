import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')

test('business catalogue offers hospitality, retail and specialist shop modes', () => {
  const business = read('lib/pos/business.ts')
  for (const type of ['restaurant', 'retail', 'supermarket', 'pharmacy', 'fashion', 'electronics', 'wholesale', 'hardware', 'beauty', 'other']) {
    assert.match(business, new RegExp(`value: '${type}'`))
    assert.match(business, new RegExp(`^\\s*${type}:`, 'm'))
  }
})

test('non-hospitality mode disables floor and kitchen workflows and enables cashier stock operations', () => {
  const business = read('lib/pos/business.ts')
  assert.match(business, /tableMode: 'disabled'/)
  assert.match(business, /platesEnabled: false/)
  assert.match(business, /serviceChargePercent: 0/)
  assert.match(business, /allowTips: false/)
  assert.match(business, /defaultRole: 'cashier'/)
  assert.match(business, /allowedSignUpRoles: \['cashier'\]/)
  assert.match(business, /showStockCounts: true/)
})

test('owner onboarding validates the selected business type and seeds its starter categories', () => {
  const form = read('components/auth/owner-sign-up-form.tsx')
  const route = read('app/api/pos/owner-setup/route.ts')
  assert.match(form, /businessType/)
  assert.match(form, /BUSINESS_TYPE_OPTIONS/)
  assert.match(route, /isBusinessType\(businessType\)/)
  assert.match(route, /DEFAULT_BUSINESS_CATEGORIES\[businessType\]/)
  assert.match(route, /businessType\s*\}/)
})

test('barcode metadata is normalized, searchable, and scoped for duplicate checks', () => {
  const business = read('lib/pos/business.ts')
  const admin = read('lib/pos/admin.ts')
  const checkout = read('components/pos/views/terminal-view.tsx')
  const menu = read('components/pos/views/menu-view.tsx')
  assert.match(business, /BARCODE_TAG_PREFIX = 'barcode:'/)
  assert.match(business, /replace\(\/\\s\+\/g, ''\)\.toUpperCase\(\)/)
  assert.match(admin, /tags @> \$3::jsonb/)
  assert.match(admin, /Barcode already belongs to/)
  assert.match(checkout, /getItemBarcode\(item\.tags\)/)
  assert.match(checkout, /event\.key !== 'Enter'/)
  assert.match(menu, /Barcode \/ SKU/)
})

test('non-hospitality dashboard hides restaurant-only floor and station views', () => {
  const dashboard = read('components/pos/dashboard-shell.tsx')
  assert.match(dashboard, /id !== 'floor' && id !== 'station'/)
  assert.match(dashboard, /return \['orders'\]/)
  assert.match(dashboard, /Products & stock/)
})
