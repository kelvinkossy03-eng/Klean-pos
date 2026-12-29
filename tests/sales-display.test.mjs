import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(resolve(root, path), 'utf8')

test('Sales Display resolves staff identity on the server and checks the PIN and device policy', () => {
  const route = read('app/api/pos/orders/route.ts')
  assert.match(route, /async function resolveSalesDisplayActor/)
  assert.match(route, /verifyPin\(pin, staff\.pin_hash\)/)
  assert.match(route, /checkRateLimit\(ipLimitKey, IP_ATTEMPT_LIMIT, RATE_WINDOW_MS\)/)
  assert.match(route, /checkRateLimit\(staffLimitKey, STAFF_ATTEMPT_LIMIT, RATE_WINDOW_MS\)/)
  assert.match(route, /staff\.status !== 'active'/)
  assert.match(route, /isDeviceAllowedForRole\(settings, context\.pairedDevice, staff\.role\)/)
  assert.match(route, /staffVerification === undefined/)
  assert.match(route, /await resolveSalesDisplayActor\(body\.staffVerification, request, context\)/)
})

test('Sales Display never queues an unverified sale when the terminal is offline or the request loses its connection', () => {
  const shell = read('components/pos/dashboard-shell.tsx')
  const terminal = read('components/pos/views/terminal-view.tsx')
  assert.match(shell, /if \(staffVerification && !online\)/)
  assert.match(shell, /if \(staffVerification\) \{\s*return \{ ok: false, error:/)
  assert.match(terminal, /if \(salesDisplay && !online\)/)
  assert.match(terminal, /if \(salesDisplay && !staffVerification\)/)
})

test('Sales Display keeps its draft cart separate and resets verification after a successful order', () => {
  const terminal = read('components/pos/views/terminal-view.tsx')
  assert.match(terminal, /sales-display:branch:/)
  assert.match(terminal, /setVerifyOpen\(false\)/)
  assert.match(terminal, /setSalesDisplayClientId\(''\)/)
  assert.match(terminal, /setStaffPin\(''\)/)
})

test('repeated order submissions return the existing order scoped to the active restaurant and branch', () => {
  const route = read('app/api/pos/orders/route.ts')
  const orders = read('lib/pos/orders.ts')
  assert.match(orders, /WHERE client_id = \$1 AND restaurant_id = \$2 AND branch_id = \$3/)
  assert.match(route, /getOrderByClientId\(input\.clientId, \{ restaurantId: context\.restaurantId, branchId: context\.branchId \} \)/)
  assert.match(route, /if \(existing\) return NextResponse\.json\(\{ order: existing, duplicate: true \}\)/)
  assert.match(route, /code\?: string \}\)\?\.code === '23505'/)
  assert.match(route, /if \(duplicate\) return NextResponse\.json\(\{ order: duplicate, duplicate: true \}\)/)
})
