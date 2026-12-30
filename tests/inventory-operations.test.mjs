import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')

test('manual inventory adjustments lock the item and save stock plus audit entry in one transaction', () => {
  const admin = read('lib/pos/admin.ts')
  const route = read('app/api/pos/admin/route.ts')
  assert.match(admin, /SELECT id, name, track_stock, stock FROM pos_menu_items[\s\S]*FOR UPDATE/)
  assert.match(admin, /UPDATE pos_menu_items SET stock=\$1/)
  assert.match(admin, /inventory\.stock_adjusted/)
  assert.match(admin, /stockBefore/)
  assert.match(admin, /stockAfter/)
  assert.match(admin, /ROLLBACK/)
  assert.match(route, /inventory\.stock\.adjust/)
  assert.match(route, /movementType: z\.enum\(\['receive', 'remove', 'count'\]\)/)
})

test('sales record on-hand quantities before and after the stock decrement', () => {
  const orders = read('lib/pos/orders.ts')
  assert.match(orders, /stockMovementItems/)
  assert.match(orders, /RETURNING id, stock, stock \+ \$1 AS stock_before/)
  assert.match(orders, /Number\(reserved\.rows\[0\]\.stock_before\)/)
  assert.match(orders, /quantityDelta: stockAfter - stockBefore/)
  assert.match(orders, /movementType: 'order_reservation'/)
  assert.match(orders, /JSON\.stringify\(\{ items: stockMovementItems \}\)/)
})

test('voiding a sale restores only tracked products and records a reversal movement', () => {
  const orders = read('lib/pos/orders.ts')
  assert.match(orders, /inventory\.stock_reserved/)
  assert.match(orders, /inventory\.sale_reversed/)
  assert.match(orders, /FOR UPDATE/)
  assert.match(orders, /WHERE id = \$2 AND branch_id = \$3 AND restaurant_id = \$4 AND track_stock = true/)
})

test('editing product details preserves existing stock quantities', () => {
  const admin = read('lib/pos/admin.ts')
  const menu = read('components/pos/views/menu-view.tsx')
  assert.match(admin, /stock=CASE WHEN \$10=false THEN NULL WHEN track_stock=true AND stock IS NOT NULL THEN stock ELSE COALESCE\(\$11,0\) END/)
  assert.match(menu, /Quantities are managed in Inventory/)
  assert.doesNotMatch(menu, /label="Count in stock"/)
})

test('inventory management is visible to management but not regular cashier navigation', () => {
  const dashboard = read('components/pos/dashboard-shell.tsx')
  const context = read('components/pos/app-context.tsx')
  assert.match(context, /\| 'inventory'/)
  assert.match(dashboard, /admin: \[[^\]]*'inventory'/)
  assert.match(dashboard, /director: \[[^\]]*'inventory'/)
  assert.match(dashboard, /manager: \[[^\]]*'inventory'/)
  assert.match(dashboard, /inventory: \{ label: 'Inventory'/)
})

test('inventory view exports a spreadsheet-safe stock and replenishment snapshot', () => {
  const view = read('components/pos/views/inventory-view.tsx')
  assert.match(view, /function exportStockCsv\(\)/)
  assert.match(view, /Suggested top-up to threshold \+ 1/)
  assert.match(view, /const safe = \//)
  assert.match(view, /Export stock CSV/)
  assert.match(view, /URL\.revokeObjectURL/)
})
