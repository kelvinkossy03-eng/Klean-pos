// Seeds the Idera POS demo restaurant (menu, tables, settings, demo staff).
// Safe to run repeatedly: it skips rows that already exist.
import { randomBytes, randomInt, scryptSync } from 'node:crypto'
import pg from 'pg'
import { hashPassword } from 'better-auth/crypto'

// Demo data must never be seeded into a production database. Require two explicit
// local-only acknowledgements so a copied command cannot silently create demo admins.
if (process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production') {
  throw new Error('Refusing to seed demo users in a production environment.')
}
if (process.env.ALLOW_DEMO_SEED !== 'true' ||
    process.env.DEMO_SEED_CONFIRMATION !== 'I_UNDERSTAND_DEMO_ACCOUNTS_WILL_BE_CREATED') {
  throw new Error('Set ALLOW_DEMO_SEED=true and DEMO_SEED_CONFIRMATION=I_UNDERSTAND_DEMO_ACCOUNTS_WILL_BE_CREATED to run this demo-only seed.')
}
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.')

const { Pool } = pg
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 })

const settings = {
  restaurant: {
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
    requireTable: true,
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
    autoLockMinutes: 15,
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
  },
  operations: {
    allowItemNotes: true,
    lowStockThreshold: 5,
    showStockCounts: true,
    requireManagerForVoid: true,
  },
}

const proteinOptions = {
  id: 'protein',
  name: 'Add a protein',
  required: false,
  maxSelect: 1,
  options: [
    { id: 'chicken', name: 'Grilled chicken', priceDeltaNaira: 4000 },
    { id: 'beef', name: 'Peppered beef', priceDeltaNaira: 3500 },
    { id: 'turkey', name: 'Turkey lap', priceDeltaNaira: 6500 },
    { id: 'fish', name: 'Croaker fish', priceDeltaNaira: 5500 },
    { id: 'asun', name: 'Asun (goat)', priceDeltaNaira: 5000 },
  ],
}

const shawarmaExtras = {
  id: 'extras',
  name: 'Extras',
  required: false,
  maxSelect: 2,
  options: [
    { id: 'cheese', name: 'Extra cheese', priceDeltaNaira: 1500 },
    { id: 'chicken', name: 'Extra chicken', priceDeltaNaira: 2000 },
    { id: 'sausage', name: 'Sausage', priceDeltaNaira: 1200 },
  ],
}

const sweetness = {
  id: 'sweetness',
  name: 'Sweetness',
  required: true,
  maxSelect: 1,
  options: [
    { id: 'less', name: 'Less sugar', priceDeltaNaira: 0 },
    { id: 'regular', name: 'Regular', priceDeltaNaira: 0 },
    { id: 'extra', name: 'Extra sweet', priceDeltaNaira: 0 },
  ],
}

const categories = [
  {
    name: 'Small Chops & Starters',
    description: 'Peppered bites, suya and soups to open the table',
    stationDefault: 'kitchen',
    items: [
      ['Suya Skewers', 'Beef suya, yaji spice, raw onion and tomato', 7500, 'made_to_order', 12, true, ['spicy', 'bestseller'], []],
      ['Peppered Asun', 'Smoky goat meat tossed in scotch bonnet and onions', 9500, 'made_to_order', 14, true, ['spicy'], []],
      ['Catfish Pepper Soup', 'Fresh catfish in a clear, fiery pepper soup', 8500, 'made_to_order', 18, false, [], []],
      ['Chicken Wings (6 pcs)', 'Sticky peppered wings with a honey glaze', 8000, 'made_to_order', 14, false, [], []],
      ['Prawn Spring Rolls', 'Crisp rolls with sweet chilli dip', 9000, 'made_to_order', 10, false, [], []],
      ['Gizdodo', 'Peppered gizzard and fried plantain, party style', 8500, 'made_to_order', 12, false, ['spicy'], []],
    ],
  },
  {
    name: 'From the Pot',
    description: 'Rice, swallow and soups cooked to order',
    stationDefault: 'kitchen',
    items: [
      ['Party Jollof Rice', 'Smoky party jollof with fried plantain', 6500, 'made_to_order', 12, true, ['bestseller'], [proteinOptions]],
      ['Idera Fried Rice', 'Vegetable fried rice with liver and shrimp', 7000, 'made_to_order', 12, false, [], [proteinOptions]],
      ['Ofada Rice & Ayamase', 'Local ofada rice with green pepper stew', 9500, 'made_to_order', 16, true, ['spicy', 'local'], []],
      ['Egusi Soup & Pounded Yam', 'Melon seed soup with assorted meat and stockfish', 8500, 'made_to_order', 15, false, ['local'], []],
      ['Efo Riro & Amala', 'Rich spinach stew, assorted meat, smooth amala', 8000, 'made_to_order', 15, false, ['local'], []],
      ['Ogbono Soup & Semo', 'Draw soup with beef, shaki and dried fish', 8000, 'made_to_order', 15, false, ['local'], []],
      ['Banga Soup & Starch', 'Delta-style palm nut soup with fresh fish', 9000, 'made_to_order', 18, false, ['local'], []],
      ['Native Jollof (Iwuk Edesi)', 'Palm oil rice with periwinkle, dried fish and vegetables', 7500, 'made_to_order', 16, false, ['local'], []],
    ],
  },
  {
    name: 'Grills & Barbecue',
    description: 'Charcoal grill, whole fish and platters',
    stationDefault: 'kitchen',
    items: [
      ['Whole Grilled Tilapia', 'Charred tilapia, pepper sauce, roasted plantain', 14000, 'made_to_order', 22, true, [], []],
      ['Grilled Croaker Fish', 'Whole croaker with yaji spice and lemon', 16000, 'made_to_order', 24, false, [], []],
      ['Peppered Grilled Chicken', 'Half chicken, charcoal grilled, suya butter', 11000, 'made_to_order', 20, false, ['spicy'], []],
      ['Beef Suya Platter', 'Family-size suya with onions, cabbage and yaji', 12000, 'made_to_order', 16, true, ['spicy'], []],
      ['Peppered Snails', 'Giant snails sautéed in pepper and herbs', 15000, 'made_to_order', 18, false, ['spicy'], []],
    ],
  },
  {
    name: 'Street & Continental',
    description: 'Shawarma, salads and sides',
    stationDefault: 'kitchen',
    items: [
      ['Chicken Shawarma', 'Double chicken, sausage, cabbage and creamy sauce', 5500, 'made_to_order', 8, true, ['bestseller'], [shawarmaExtras]],
      ['Beef Shawarma', 'Spiced beef, cabbage, onions and sauce', 5000, 'made_to_order', 8, false, [], [shawarmaExtras]],
      ['Peri-Peri Chicken', 'Quarter chicken, peri-peri glaze, spicy chips', 9000, 'made_to_order', 16, false, ['spicy'], []],
      ['Chicken Caesar Salad', 'Grilled chicken, romaine, parmesan, garlic croutons', 8500, 'made_to_order', 8, false, [], []],
      ['Fried Plantain (Dodo)', 'Sweet ripe plantain, deep fried', 2500, 'made_to_order', 5, false, ['side'], []],
      ['Moi Moi', 'Steamed bean pudding with egg', 2500, 'made_to_order', 6, false, ['side'], []],
      ['Coleslaw', 'Crunchy cabbage and carrot in creamy dressing', 2500, 'made_to_order', 4, false, ['side'], []],
      ['Spicy Potato Chips', 'Hand-cut chips with pepper dip', 3500, 'made_to_order', 8, false, ['side'], []],
    ],
  },
  {
    name: 'Ready-Made Counter',
    description: 'Pastries and snacks from the counter, served in minutes',
    stationDefault: 'kitchen',
    items: [
      ['Meat Pie', 'Flaky pie with seasoned beef and potato', 1800, 'ready', 1, true, ['grab & go'], []],
      ['Chicken Pie', 'Creamy chicken and vegetable filling', 2200, 'ready', 1, false, ['grab & go'], []],
      ['Sausage Roll', 'Golden pastry wrapped around spiced sausage', 1500, 'ready', 1, false, ['grab & go'], []],
      ['Scotch Egg', 'Boiled egg in seasoned sausage crumb', 1800, 'ready', 1, false, [], []],
      ['Puff Puff (6 pcs)', 'Warm, sugar-dusted puff puff', 3000, 'ready', 1, true, ['grab & go'], []],
      ['Chin Chin (cup)', 'Crunchy fried dough snack', 2000, 'ready', 1, false, ['grab & go'], []],
      ['Iced Doughnut', 'Glazed ring doughnut', 1500, 'ready', 1, false, [], []],
    ],
  },
  {
    name: 'Cocktails & Mocktails',
    description: 'Mixed at the bar on order',
    stationDefault: 'bar',
    items: [
      ['Chapman', 'The Lagos classic: Fanta, Sprite, Grenadine, cucumber, bitters', 4500, 'made_to_order', 5, true, ['bestseller'], [sweetness]],
      ['Chapman Jug (1.5L)', 'Sharing jug of our house Chapman', 12000, 'made_to_order', 6, true, [], [sweetness]],
      ['Lagos Sunset', 'Tequila, passion fruit, orange and grenadine', 5500, 'made_to_order', 6, false, [], [sweetness]],
      ['Zobo Spritz', 'Hibiscus, ginger, pineapple and soda', 4000, 'made_to_order', 4, false, ['mocktail'], [sweetness]],
      ['Passion Fruit Mojito', 'Passion fruit, mint, lime and soda (no alcohol)', 4500, 'made_to_order', 5, false, ['mocktail'], [sweetness]],
      ['Palm Wine Cooler', 'Chilled palm wine, lime and ginger', 5000, 'made_to_order', 3, false, ['local'], []],
    ],
  },
  {
    name: 'Beer & Ciders',
    description: 'Chilled bottles from the bar',
    stationDefault: 'bar',
    items: [
      ['Star Lager', '33cl bottle, chilled', 2500, 'ready', 1, true, ['cold'], []],
      ['Gulder', '33cl bottle, chilled', 2400, 'ready', 1, false, ['cold'], []],
      ['Life Lager', '33cl bottle, chilled', 2300, 'ready', 1, false, ['cold'], []],
      ['Goldberg', '33cl bottle, chilled', 2300, 'ready', 1, false, ['cold'], []],
      ['Trophy Lager', '33cl bottle, chilled', 2400, 'ready', 1, false, ['cold'], []],
      ['Heineken', '33cl bottle, chilled', 3000, 'ready', 1, false, ['cold'], []],
      ['Guinness Stout', '33cl bottle, chilled', 3200, 'ready', 1, false, ['cold'], []],
      ['Strongbow Cider', 'Red berries cider, chilled', 3500, 'ready', 1, false, ['cold'], []],
      ['Ace Passion', 'Rich palm wine drink, chilled', 3200, 'ready', 1, false, ['cold'], []],
    ],
  },
  {
    name: 'Spirits & Wine',
    description: 'Bottles, shot services and wine',
    stationDefault: 'bar',
    items: [
      ['Hennessy VS (750ml)', 'Bottle service with ice and mixers', 95000, 'ready', 2, false, ['bottle'], []],
      ['Glenfiddich 12 (750ml)', 'Single malt, bottle service', 120000, 'ready', 2, false, ['bottle'], []],
      ['Jameson (750ml)', 'Irish whiskey, bottle service', 45000, 'ready', 2, false, ['bottle'], []],
      ['Johnnie Walker Black (750ml)', 'Blended Scotch, bottle service', 55000, 'ready', 2, false, ['bottle'], []],
      ['Belvedere Vodka (750ml)', 'Polish rye vodka, bottle service', 70000, 'ready', 2, false, ['bottle'], []],
      ['Carlo Rossi Red (750ml)', 'Easy-drinking red wine', 18000, 'ready', 2, false, ['wine'], []],
      ['Moët & Chandon (750ml)', 'Champagne, chilled with sparklers', 120000, 'ready', 3, false, ['bottle'], []],
    ],
  },
  {
    name: 'Soft Drinks & Water',
    description: 'Chilled non-alcoholic drinks',
    stationDefault: 'bar',
    items: [
      ['Coca-Cola', '50cl PET, chilled', 1000, 'ready', 1, false, ['cold'], []],
      ['Sprite', '50cl PET, chilled', 1000, 'ready', 1, false, ['cold'], []],
      ['Fanta', '50cl PET, chilled', 1000, 'ready', 1, false, ['cold'], []],
      ['Schweppes', '33cl PET, chilled', 1200, 'ready', 1, false, ['cold'], []],
      ['Maltina', '33cl can, chilled', 1500, 'ready', 1, false, ['cold'], []],
      ['Amstel Malta', '33cl can, chilled', 1500, 'ready', 1, false, ['cold'], []],
      ['Fearless', 'Energy drink, 50cl can', 1400, 'ready', 1, false, ['cold'], []],
      ['Bigi Water', '75cl bottle of table water', 700, 'ready', 1, false, [], []],
      ['Eva Water', '75cl bottle of table water', 800, 'ready', 1, false, [], []],
    ],
  },
]

const tables = [
  ...['T1', 'T2', 'T3', 'T4', 'T5', 'T6'].map((label) => ({ label, zone: 'Main hall', seats: 4 })),
  { label: 'V1', zone: 'VIP lounge', seats: 6 },
  { label: 'V2', zone: 'VIP lounge', seats: 8 },
  { label: 'V3', zone: 'VIP lounge', seats: 6 },
  ...['TR1', 'TR2', 'TR3', 'TR4'].map((label) => ({ label, zone: 'Terrace', seats: 4 })),
  ...['B1', 'B2', 'B3', 'B4'].map((label) => ({ label, zone: 'Bar counter', seats: 2 })),
]

const demoStaff = [
  { code: 'IDR-001', name: 'Adebayo Ogunlesi', email: 'admin@idera.ng', role: 'admin', phone: '0801 234 5678', nfc: true },
  { code: 'IDR-002', name: 'Funmi Adeyemi', email: 'director@idera.ng', role: 'director', phone: '0802 345 6789', nfc: null },
  { code: 'IDR-003', name: 'Chinedu Okafor', email: 'manager@idera.ng', role: 'manager', phone: '0803 456 7890', nfc: true },
  { code: 'IDR-004', name: 'Tola Balogun', email: 'waiter@idera.ng', role: 'waiter', phone: '0804 567 8901', nfc: true },
  { code: 'IDR-005', name: 'Ngozi Eze', email: 'cashier@idera.ng', role: 'cashier', phone: '0805 678 9012', nfc: null },
  { code: 'IDR-006', name: 'Musa Ibrahim', email: 'kitchen@idera.ng', role: 'kitchen', phone: '0806 789 0123', nfc: true },
  { code: 'IDR-007', name: 'Kelechi Nwosu', email: 'bar@idera.ng', role: 'bar', phone: '0807 890 1234', nfc: null },
]

function hashPin(pin) {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(pin, salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

async function seedSettings(client) {
  const { rows } = await client.query('SELECT count(*)::int AS n FROM pos_settings')
  if (rows[0].n > 0) return console.log('settings: already seeded')
  await client.query('INSERT INTO pos_settings (id, data) VALUES (1, $1::jsonb)', [JSON.stringify(settings)])
  console.log('settings: seeded')
}

async function seedMenu(client) {
  const { rows } = await client.query('SELECT count(*)::int AS n FROM pos_categories')
  if (rows[0].n > 0) return console.log('menu: already seeded')

  let catOrder = 0
  for (const category of categories) {
    const { rows: catRows } = await client.query(
      `INSERT INTO pos_categories (name, description, station_default, sort_order, active)
       VALUES ($1, $2, $3, $4, true) RETURNING id`,
      [category.name, category.description, category.stationDefault, ++catOrder],
    )
    const categoryId = catRows[0].id
    let itemOrder = 0
    for (const [name, description, price, fulfillment, prepMinutes, featured, tags, options] of category.items) {
      await client.query(
        `INSERT INTO pos_menu_items
           (category_id, name, description, price_naira, station, fulfillment, prep_minutes, available, featured, track_stock, tags, options, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,false,$9::jsonb,$10::jsonb,$11)`,
        [
          categoryId,
          name,
          description,
          price,
          category.stationDefault,
          fulfillment,
          prepMinutes,
          featured,
          JSON.stringify(tags),
          JSON.stringify(options),
          ++itemOrder,
        ],
      )
    }
  }
  console.log(`menu: seeded ${categories.length} categories`)
}

async function seedTables(client) {
  const { rows } = await client.query('SELECT count(*)::int AS n FROM pos_tables')
  if (rows[0].n > 0) return console.log('tables: already seeded')
  let order = 0
  for (const table of tables) {
    await client.query(
      'INSERT INTO pos_tables (label, zone, seats, active, sort_order) VALUES ($1,$2,$3,true,$4)',
      [table.label, table.zone, table.seats, ++order],
    )
  }
  console.log(`tables: seeded ${tables.length}`)
}

async function seedStaff(client) {
  for (const person of demoStaff) {
    const { rows: existing } = await client.query('SELECT id FROM "user" WHERE email = $1', [person.email])
    if (existing.length > 0) {
      console.log(`staff: ${person.email} already exists`)
      continue
    }
    const userId = randomBytes(16).toString('hex')
    const temporaryPassword = randomBytes(24).toString('base64url')
    const temporaryPin = randomInt(100000, 1000000).toString()
    const nfcUid = person.nfc ? randomBytes(7).toString('hex').toUpperCase() : null
    const now = new Date()
    await client.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,true,$4,$4)`,
      [userId, person.name, person.email, now],
    )
    const hashed = await hashPassword(temporaryPassword)
    await client.query(
      `INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
       VALUES ($1,$2,'credential',$3,$4,$5,$5)`,
      [randomBytes(16).toString('hex'), userId, userId, hashed, now],
    )
    await client.query(
      `INSERT INTO staff_profiles (user_id, staff_code, role, status, phone, pin_hash, pin_updated_at, nfc_uid)
       VALUES ($1,$2,$3,'active',$4,$5,$6,$7)`,
      [userId, person.code, person.role, person.phone, hashPin(temporaryPin), now, nfcUid],
    )
    if (process.env.PRINT_DEMO_CREDENTIALS === 'true') {\n      console.log(`DEMO LOGIN — ${person.email} — password: ${temporaryPassword} — PIN: ${temporaryPin}${nfcUid ? ` — NFC UID: ${nfcUid}` : ''}`)\n    } else {\n      console.log(`staff: created ${person.email} (${person.role}); credentials generated randomly and not printed`)\n    }
  }
}

async function main() {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await seedSettings(client)
    await seedMenu(client)
    await seedTables(client)
    await seedStaff(client)
    await client.query('COMMIT')
    console.log('done')
  } catch (error) {
    await client.query('ROLLBACK')
    console.error(error)
    process.exitCode = 1
  } finally {
    client.release()
    await pool.end()
  }
}

main()
