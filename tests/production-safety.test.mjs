import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')

test('demo seed is opt-in, production-blocked, and never ships fixed demo credentials', () => {
  const seed = read('scripts/seed-pos.mjs')
  const poolCreation = seed.indexOf('new Pool(')
  const productionGuard = seed.indexOf('Refusing to seed demo users')
  assert.ok(productionGuard >= 0 && productionGuard < poolCreation)
  assert.match(seed, /ALLOW_DEMO_SEED !== 'true'/)
  assert.match(seed, /DEMO_SEED_CONFIRMATION/)
  assert.doesNotMatch(seed, /Idera2026!/)
  assert.doesNotMatch(seed, /pin:\s*['"]\d{4,6}['"]/)
  assert.doesNotMatch(seed, /nfc:\s*['"]04[A-F0-9]+['"]/)
})

test('PIN and NFC share one per-staff lockout identity and do not clear the shared IP counter on login', () => {
  const pin = read('app/api/pos/auth/pin/route.ts')
  const nfc = read('app/api/pos/auth/nfc/route.ts')
  assert.ok(pin.includes('staff-auth:${pairedDevice.restaurantId}:${accountIdentity}'))
  assert.ok(nfc.includes('staff-auth:${device.restaurantId}:${accountIdentity}'))
  assert.doesNotMatch(pin, /clearRateLimit\(ipLimitKey\)/)
  assert.doesNotMatch(nfc, /clearRateLimit\(ipLimitKey\)/)
  assert.ok(pin.includes('staff-auth-ip:${clientKey(request)}'))
  assert.ok(nfc.includes('staff-auth-ip:${clientKey(request)}'))
  assert.match(pin, /checkRateLimit\(ipLimitKey, IP_ATTEMPT_LIMIT, RATE_WINDOW_MS\)/)
  assert.match(nfc, /checkRateLimit\(ipLimitKey, IP_ATTEMPT_LIMIT, RATE_WINDOW_MS\)/)
})

test('tenant-scoped pooled connections are destroyed if tenant cleanup fails', () => {
  const db = read('lib/pos/db.ts')
  assert.match(db, /Could not clear pooled tenant scope; discarding connection/)
  assert.match(db, /originalRelease\(resetError instanceof Error \? resetError/)
})

test('sign-out cache cleanup preserves pending offline orders', () => {
  const offline = read('lib/pos/offline.ts')
  const start = offline.indexOf('export async function clearOfflineShell')
  const end = offline.indexOf('export interface QueuedOrderLine', start)
  const cleanup = offline.slice(start, end)
  assert.match(cleanup, /key\.startsWith\(CATALOG_KEY\)/)
  assert.doesNotMatch(cleanup, /key\.startsWith\(STORAGE_KEY\)/)
})

test('refund ledger writes require an explicit confirmation that funds were returned', () => {
  const route = read('app/api/pos/orders/[id]/route.ts')
  const orders = read('lib/pos/orders.ts')
  const ui = read('components/pos/views/orders-view.tsx')
  assert.match(route, /body\.fundsReturned !== true/)
  assert.match(orders, /fundsReturned: boolean/)
  assert.match(ui, /fundsReturned: refundFundsReturned/)
  assert.match(ui, /money has already been returned to the customer/)
})

test('receipt printing supports configured 58mm and 80mm paper widths', () => {
  const types = read('lib/pos/types.ts')
  const orders = read('lib/pos/orders.ts')
  const settings = read('components/pos/views/settings-view.tsx')
  const sheet = read('components/pos/print-sheet.tsx')
  assert.match(types, /paperWidth: 58 \| 80/)
  assert.match(orders, /paperWidth: settings\.receipts\.paperWidth/)
  assert.match(settings, /58 mm thermal roll/)
  assert.match(settings, /80 mm thermal roll/)
  assert.match(sheet, /payload\.paperWidth \?\? 80/)
})

test('cash sessions use typed variance arithmetic, tenant scoping, and transactional audit writes', () => {
  const cash = read('app/api/pos/cash-sessions/route.ts')
  assert.ok(cash.includes('Africa/Lagos'))
  assert.match(cash, /pg_advisory_xact_lock/)
  assert.match(cash, /already have an open cash session/)
  assert.match(cash, /variance_naira=\(\$2::integer - \$1::integer\)/)
  assert.match(cash, /cs\.restaurant_id=\$3 AND cs\.branch_id=\$4/)
  assert.match(cash, /restaurant_id=\$1 AND branch_id=\$2/)
  assert.match(cash, /async function audit\(\s*client: PoolClient/)
  assert.equal((cash.match(/await audit\(client/g) ?? []).length, 3)
  assert.match(cash, /WHERE id=\$4 AND restaurant_id=\$5 AND branch_id=\$6 AND status='open'/)
  assert.match(cash, /WHERE id=\$4 AND restaurant_id=\$5 AND branch_id=\$6 AND status='submitted'/)
})

test('PostgreSQL connection configuration explicitly preserves hostname verification', () => {
  const db = read('lib/db/index.ts')
  assert.match(db, /url\.searchParams\.set\('sslmode', 'verify-full'\)/)
  assert.match(db, /mode === 'prefer' \|\| mode === 'require' \|\| mode === 'verify-ca'/)
})


test('tenant-scoped query connections are destroyed if tenant cleanup fails', () => {
  const db = read('lib/pos/db.ts')
  assert.match(db, /Could not clear query tenant scope; discarding connection/)
  assert.match(db, /client\.release\(resetError instanceof Error \? resetError/)
})

test('order and ticket numbering safely detects missing sequences without aborting a sale transaction', () => {
  const orders = read('lib/pos/orders.ts')
  assert.ok(orders.includes('SELECT nextval(to_regclass($1)) AS nextval'))
  assert.ok(orders.includes('if (raw == null)'))
  assert.ok(orders.includes('randomInt(100_000_000, 1_000_000_000)'))
  assert.ok(orders.includes("timeZone: 'Africa/Lagos'"))
  assert.ok(orders.includes('Could not allocate a unique order number'))
  assert.ok(orders.includes('Could not allocate a unique kitchen/bar ticket number'))
  assert.ok(!orders.includes("code?: string }).code !== '42P01'"))
})

test('sales-history CSV neutralizes spreadsheet formulas in untrusted order text', () => {
  const reports = read('components/pos/views/reports-view.tsx')
  assert.ok(reports.includes('function salesCsvCell(value: unknown)'))
  assert.ok(reports.includes('map(salesCsvCell)'))
  assert.ok(reports.includes('text/csv;charset=utf-8'))
  assert.ok(reports.includes('URL.revokeObjectURL'))
  assert.ok(reports.includes('const safe = /^'))
})
