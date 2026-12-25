'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { usePos } from '@/components/pos/app-context'
import { Button, Card, Field, SectionHeading, SelectInput, TextInput, Toggle } from '@/components/pos/ui'
import {
  STATION_LABELS,
  type PaymentMethod,
  type PosSettings,
  type Station,
  type StationConfig,
} from '@/lib/pos/types'
import { cn } from '@/lib/utils'

type SectionKey = keyof PosSettings

const SIGN_UP_ROLE_OPTIONS = [
  { value: 'waiter', label: 'Waiter' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'bar', label: 'Bar' },
] as const

export function SettingsView() {
  const { catalog, adminPost, notify, refreshCatalog } = usePos()
  const [draft, setDraft] = useState<PosSettings | null>(catalog?.settings ?? null)
  const [saving, setSaving] = useState<SectionKey | null>(null)

  useEffect(() => {
    if (!draft && catalog?.settings) setDraft(catalog.settings)
  }, [catalog?.settings, draft])

  if (!catalog || !draft) return null

  function patchSection<K extends SectionKey>(section: K, patch: Partial<PosSettings[K]>) {
    setDraft((current) => (current ? { ...current, [section]: { ...current[section], ...patch } } : current))
  }

  function patchStation(station: Station, patch: Partial<StationConfig>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            stations: {
              ...current.stations,
              [station]: { ...current.stations[station], ...patch },
            },
          }
        : current,
    )
  }

  async function saveSection(section: SectionKey) {
    if (!draft) return
    setSaving(section)
    try {
      const result = await adminPost<{ settings: PosSettings }>('settings.update', { [section]: draft[section] })
      setDraft(result.settings)
      await refreshCatalog()
      notify('Settings saved', 'success')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save settings.', 'error')
    } finally {
      setSaving(null)
    }
  }

  function SaveButton({ section }: { section: SectionKey }) {
    return (
      <Button size="sm" disabled={saving === section} onClick={() => void saveSection(section)}>
        <Save className="size-3.5" aria-hidden="true" />
        {saving === section ? 'Saving…' : 'Save'}
      </Button>
    )
  }

  function numberValue(value: string, fallback = 0): number {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }

  const toggleAllowedRole = (role: (typeof SIGN_UP_ROLE_OPTIONS)[number]['value']) => {
    const current = draft.staff.allowedSignUpRoles
    const next = current.includes(role) ? current.filter((entry) => entry !== role) : [...current, role]
    patchSection('staff', { allowedSignUpRoles: next })
  }

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Rules of the house"
        title="Settings"
        description="Everything the till obeys: money, service, the kitchen and bar stations, devices, staff sign-up, offline behaviour, payments and receipts."
      />

      <Card className="border-primary/30 bg-primary/[0.04]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Guided onboarding</p>
          <h2 className="mt-1 font-display text-xl font-semibold tracking-tight">Restaurant setup centre</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">Complete these steps in order. Save each section before moving on. You can change your setup later.</p>
        </div>
        <ol className="mt-4 grid gap-2 sm:grid-cols-2">
          {[
            ['1','Restaurant profile','Trading name, branch, contacts and receipt details.','#restaurant-setup'],
            ['2','Operating workflow','Devices, staff sign-in, cashier and table rules.','#operation-setup'],
            ['3','Kitchen and bar','Printer-only, display-only or both for each station.','#stations-setup'],
            ['4','Devices and NFC','Set device rules, pair a terminal, then assign staff PIN/NFC.','#devices-setup'],
            ['5','Payments and receipts','Enable accepted payment methods and receipt options.','#payments-setup'],
            ['6','Offline and stock','Choose offline behaviour and stock warning rules.','#offline-setup'],
          ].map(([number,title,description,href]) => (
            <li key={number}><a href={href} className="flex h-full items-start gap-3 rounded-xl border border-border bg-background/70 p-3 transition-colors hover:border-primary/50 hover:bg-secondary/60">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-bold text-primary">{number}</span>
              <span><span className="block text-sm font-semibold">{title}</span><span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{description}</span></span>
            </a></li>
          ))}
        </ol>
        <p className="mt-3 rounded-lg bg-background/70 px-3 py-2 text-xs leading-relaxed text-muted-foreground">NFC: use a compatible reader to capture the real card UID; never invent one. Printing: browser/device support is required here—silent background thermal printing needs a separate print service.</p>
      </Card>

      <div id="operation-setup" />
      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold tracking-tight">How this restaurant operates</h2>
          <SaveButton section="operation" />
        </div>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Choose the workflow that matches the restaurant. These choices are branch-specific and can be changed as the business grows.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Order-taking devices">
            <SelectInput value={draft.operation.orderEntry} onChange={(event) => patchSection('operation', { orderEntry: event.target.value as PosSettings['operation']['orderEntry'] })}>
              <option value="shared_terminal">One shared terminal</option>
              <option value="individual_devices">Each waiter uses a device</option>
              <option value="hybrid">Shared terminal + personal devices</option>
            </SelectInput>
          </Field>
          <Field label="Staff identification">
            <SelectInput
              value={draft.operation.staffIdentification}
              onChange={(event) => {
                const value = event.target.value as PosSettings['operation']['staffIdentification']
                patchSection('operation', { staffIdentification: value })
                if (value !== 'account') patchSection('devices', { terminalAuth: value })
              }}
            >
              <option value="pin">PIN</option>
              <option value="nfc">NFC card</option>
              <option value="pin_or_nfc">PIN or NFC card</option>
              <option value="account">Individual account sign-in</option>
            </SelectInput>
          </Field>
          <Field label="Who collects customer payments">
            <SelectInput value={draft.operation.paymentCollection} onChange={(event) => patchSection('operation', { paymentCollection: event.target.value as PosSettings['operation']['paymentCollection'] })}>
              <option value="waiter">Waiters collect payments</option>
              <option value="cashier">Cashier collects payments</option>
              <option value="mixed">Waiters or cashier</option>
            </SelectInput>
          </Field>
          <Field label="Kitchen receiving method">
            <SelectInput
              value={draft.operation.kitchenMode}
              onChange={(event) => {
                const value = event.target.value as PosSettings['operation']['kitchenMode']
                patchSection('operation', { kitchenMode: value })
                patchStation('kitchen', { mode: value === 'display' ? 'kds' : value })
              }}
            >
              <option value="printer">Thermal printer only</option>
              <option value="display">Kitchen display only</option>
              <option value="both">Display and printer</option>
            </SelectInput>
          </Field>
          <Field label="Table workflow">
            <SelectInput
              value={draft.operation.tableMode}
              onChange={(event) => {
                const value = event.target.value as PosSettings['operation']['tableMode']
                patchSection('operation', { tableMode: value })
                patchSection('service', { requireTable: value === 'required' })
              }}
            >
              <option value="required">Every dine-in order needs a table</option>
              <option value="optional">Table is optional</option>
              <option value="disabled">No table selection</option>
            </SelectInput>
          </Field>
        </div>
        <div className="mt-3 rounded-xl border border-border bg-background/40 px-4 py-1">
          <Toggle label="Enable plate-based orders" description="Split one parent order into separately numbered guest plates." checked={draft.operation.platesEnabled} onChange={(value) => patchSection('operation', { platesEnabled: value })} />
          <Toggle label="Enable cashier role" description="Turn this off for restaurants where waiters collect payments and management reconciles their collections." checked={draft.operation.cashierEnabled} onChange={(value) => patchSection('operation', { cashierEnabled: value })} />
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <span id="restaurant-setup" />
          <h2 className="font-display text-xl font-semibold tracking-tight">Restaurant</h2>
          <SaveButton section="restaurant" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Trading name">
            <TextInput value={draft.restaurant.name} onChange={(event) => patchSection('restaurant', { name: event.target.value })} maxLength={80} />
          </Field>
          <Field label="Legal name">
            <TextInput value={draft.restaurant.legalName} onChange={(event) => patchSection('restaurant', { legalName: event.target.value })} maxLength={120} />
          </Field>
          <Field label="Branch">
            <TextInput value={draft.restaurant.branch} onChange={(event) => patchSection('restaurant', { branch: event.target.value })} maxLength={80} />
          </Field>
          <Field label="Order prefix" hint="Used on order numbers, e.g. IDR-261223-001">
            <TextInput value={draft.restaurant.orderPrefix} onChange={(event) => patchSection('restaurant', { orderPrefix: event.target.value.toUpperCase().slice(0, 6) })} maxLength={6} className="font-mono" />
          </Field>
          <Field label="Address">
            <TextInput value={draft.restaurant.address} onChange={(event) => patchSection('restaurant', { address: event.target.value })} maxLength={160} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City">
              <TextInput value={draft.restaurant.city} onChange={(event) => patchSection('restaurant', { city: event.target.value })} maxLength={60} />
            </Field>
            <Field label="State">
              <TextInput value={draft.restaurant.state} onChange={(event) => patchSection('restaurant', { state: event.target.value })} maxLength={60} />
            </Field>
          </div>
          <Field label="Phone">
            <TextInput value={draft.restaurant.phone} onChange={(event) => patchSection('restaurant', { phone: event.target.value })} maxLength={40} />
          </Field>
          <Field label="Email">
            <TextInput type="email" value={draft.restaurant.email} onChange={(event) => patchSection('restaurant', { email: event.target.value })} maxLength={120} />
          </Field>
          <Field label="Receipt footer">
            <TextInput value={draft.restaurant.receiptFooter} onChange={(event) => patchSection('restaurant', { receiptFooter: event.target.value })} maxLength={200} />
          </Field>
          <Field label="Kitchen ticket footer">
            <TextInput value={draft.restaurant.kotFooter} onChange={(event) => patchSection('restaurant', { kotFooter: event.target.value })} maxLength={200} />
          </Field>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold tracking-tight">Money</h2>
          <SaveButton section="money" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="VAT %">
            <TextInput type="number" min={0} max={30} step="0.5" value={draft.money.vatPercent} onChange={(event) => patchSection('money', { vatPercent: numberValue(event.target.value, 0) })} />
          </Field>
          <Field label="Service charge %">
            <TextInput type="number" min={0} max={30} step="0.5" value={draft.money.serviceChargePercent} onChange={(event) => patchSection('money', { serviceChargePercent: numberValue(event.target.value, 0) })} />
          </Field>
          <Field label="Round totals to nearest ₦">
            <TextInput type="number" min={0} max={1000} value={draft.money.roundToNearest} onChange={(event) => patchSection('money', { roundToNearest: numberValue(event.target.value, 0) })} />
          </Field>
          <Field label="Service charge applies to">
            <SelectInput value={draft.money.serviceChargeOn} onChange={(event) => patchSection('money', { serviceChargeOn: event.target.value as PosSettings['money']['serviceChargeOn'] })}>
              <option value="dine_in">Dine-in only</option>
              <option value="all">All orders</option>
            </SelectInput>
          </Field>
          <Field label="Waiter max discount %">
            <TextInput type="number" min={0} max={100} value={draft.money.maxWaiterDiscountPercent} onChange={(event) => patchSection('money', { maxWaiterDiscountPercent: numberValue(event.target.value, 0) })} />
          </Field>
          <Field label="Manager max discount %">
            <TextInput type="number" min={0} max={100} value={draft.money.maxManagerDiscountPercent} onChange={(event) => patchSection('money', { maxManagerDiscountPercent: numberValue(event.target.value, 0) })} />
          </Field>
          <Field label="Tip presets % (comma separated)" className="sm:col-span-2">
            <TextInput
              value={draft.money.tipPresets.join(', ')}
              onChange={(event) =>
                patchSection('money', {
                  tipPresets: event.target.value
                    .split(',')
                    .map((entry) => Math.max(0, Math.min(50, Math.round(Number(entry)))))
                    .filter((entry) => Number.isFinite(entry)),
                })
              }
              placeholder="5, 10, 15"
            />
          </Field>
        </div>
        <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
          <Toggle label="Menu prices include VAT" checked={draft.money.pricesIncludeVat} onChange={(value) => patchSection('money', { pricesIncludeVat: value })} />
          <Toggle label="Allow tips" checked={draft.money.allowTips} onChange={(value) => patchSection('money', { allowTips: value })} />
          <Toggle label="Allow discounts" description="Caps above apply by role." checked={draft.money.allowDiscounts} onChange={(value) => patchSection('money', { allowDiscounts: value })} />
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold tracking-tight">Service</h2>
          <SaveButton section="service" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Pause message">
            <TextInput value={draft.service.pauseMessage} onChange={(event) => patchSection('service', { pauseMessage: event.target.value })} maxLength={240} />
          </Field>
          <Field label="Default prep minutes">
            <TextInput type="number" min={0} max={240} value={draft.service.defaultPrepMinutes} onChange={(event) => patchSection('service', { defaultPrepMinutes: numberValue(event.target.value, 15) })} />
          </Field>
        </div>
        <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
          <Toggle label="Accept orders" description="Turn off to pause taking orders for the whole house." checked={draft.service.acceptOrders} onChange={(value) => patchSection('service', { acceptOrders: value })} />
          <Toggle label="Dine-in" checked={draft.service.orderTypes.dineIn} onChange={(value) => patchSection('service', { orderTypes: { ...draft.service.orderTypes, dineIn: value } })} />
          <Toggle label="Takeaway" checked={draft.service.orderTypes.takeaway} onChange={(value) => patchSection('service', { orderTypes: { ...draft.service.orderTypes, takeaway: value } })} />
          <Toggle label="Delivery" checked={draft.service.orderTypes.delivery} onChange={(value) => patchSection('service', { orderTypes: { ...draft.service.orderTypes, delivery: value } })} />
          <Toggle label="Require a table for dine-in" checked={draft.service.requireTable} onChange={(value) => patchSection('service', { requireTable: value })} />
          <Toggle label="Require guest name for takeaway" checked={draft.service.requireGuestNameForTakeaway} onChange={(value) => patchSection('service', { requireGuestNameForTakeaway: value })} />
          <Toggle label="Require payment before firing" description="When off, staff can fire an order and take payment later." checked={draft.service.requirePaymentBeforeFire} onChange={(value) => patchSection('service', { requirePaymentBeforeFire: value })} />
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <span id="stations-setup" />
          <h2 className="font-display text-xl font-semibold tracking-tight">Kitchen &amp; bar stations</h2>
          <SaveButton section="stations" />
        </div>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Choose a live screen or a printer-only station independently for the kitchen and bar. For printer-only service, keep one paired station device signed in and connected to the thermal printer; new tickets will print from that device.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {(['kitchen', 'bar'] as Station[]).map((station) => {
            const config = draft.stations[station]
            return (
              <div key={station} className="rounded-xl border border-border bg-background/40 p-4">
                <h3 className="font-display text-lg font-semibold tracking-tight">{STATION_LABELS[station]}</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Mode">
                    <SelectInput value={config.mode} onChange={(event) => patchStation(station, { mode: event.target.value as StationConfig['mode'] })}>
                      <option value="kds">Display board (KDS)</option>
                      <option value="printer">Thermal printer only</option>
                      <option value="both">Display + thermal printer</option>
                    </SelectInput>
                  </Field>
                  <Field label="Printer name">
                    <TextInput value={config.printerName} onChange={(event) => patchStation(station, { printerName: event.target.value })} maxLength={60} />
                  </Field>
                  <Field label="Printer connection">
                    <SelectInput value={config.connection} onChange={(event) => patchStation(station, { connection: event.target.value as StationConfig['connection'] })}>
                      <option value="usb">USB</option>
                      <option value="bluetooth">Bluetooth</option>
                      <option value="network">Network (LAN)</option>
                    </SelectInput>
                  </Field>
                  <Field label="Network address">
                    <TextInput value={config.networkAddress} onChange={(event) => patchStation(station, { networkAddress: event.target.value })} placeholder="192.168.1.50:9100" />
                  </Field>
                  <Field label="Paper width">
                    <SelectInput value={config.paperWidth} onChange={(event) => patchStation(station, { paperWidth: Number(event.target.value) === 58 ? 58 : 80 })}>
                      <option value={58}>58 mm</option>
                      <option value={80}>80 mm</option>
                    </SelectInput>
                  </Field>
                  <Field label="Copies">
                    <TextInput type="number" min={1} max={5} value={config.copies} onChange={(event) => patchStation(station, { copies: Math.max(1, Math.min(5, numberValue(event.target.value, 1))) })} />
                  </Field>
                  <Field label="Warn after (minutes)">
                    <TextInput type="number" min={1} max={120} value={config.warnAfterMinutes} onChange={(event) => patchStation(station, { warnAfterMinutes: numberValue(event.target.value, 10) })} />
                  </Field>
                </div>
                <div className="mt-2 border-t border-border pt-1">
                  <Toggle label="Station enabled" checked={config.enabled} onChange={(value) => patchStation(station, { enabled: value })} />
                  <Toggle label="Auto-print tickets" description="Automatically open the ticket for printing on the signed-in station device when a new order is fired." checked={config.autoPrint} onChange={(value) => patchStation(station, { autoPrint: value })} />
                  <Toggle label="Ticket sound" checked={config.kdsSound} onChange={(value) => patchStation(station, { kdsSound: value })} />
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <span id="devices-setup" />
          <h2 className="font-display text-xl font-semibold tracking-tight">Devices &amp; sign-in</h2>
          <SaveButton section="devices" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Device policy">
            <SelectInput value={draft.devices.policy} onChange={(event) => patchSection('devices', { policy: event.target.value as PosSettings['devices']['policy'] })}>
              <option value="any">Any approved device</option>
              <option value="tablet_or_terminal">Tablets &amp; dedicated terminals only</option>
              <option value="terminal_only">Dedicated terminals only</option>
            </SelectInput>
          </Field>
          <Field label="Terminal sign-in">
            <SelectInput value={draft.devices.terminalAuth} onChange={(event) => patchSection('devices', { terminalAuth: event.target.value as PosSettings['devices']['terminalAuth'] })}>
              <option value="pin">PIN only</option>
              <option value="nfc">NFC card only</option>
              <option value="pin_or_nfc">PIN or NFC card</option>
            </SelectInput>
          </Field>
          <Field label="Terminal login screen">
            <SelectInput value={draft.devices.terminalLogin} onChange={(event) => patchSection('devices', { terminalLogin: event.target.value as PosSettings['devices']['terminalLogin'] })}>
              <option value="grid">Staff grid</option>
              <option value="code">Staff code entry</option>
            </SelectInput>
          </Field>
          <Field label="Auto-lock after inactivity (minutes)" hint="Set to 0 to keep a shared terminal signed in between staff shifts. Staff still sign in with their own PIN.">
            <TextInput type="number" min={0} max={240} value={draft.devices.autoLockMinutes} onChange={(event) => patchSection('devices', { autoLockMinutes: numberValue(event.target.value, 0) })} />
          </Field>
        </div>
        <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
          <Toggle label="Allow personal phones" checked={draft.devices.allowedTypes.phone} onChange={(value) => patchSection('devices', { allowedTypes: { ...draft.devices.allowedTypes, phone: value } })} />
          <Toggle label="Allow tablets" checked={draft.devices.allowedTypes.tablet} onChange={(value) => patchSection('devices', { allowedTypes: { ...draft.devices.allowedTypes, tablet: value } })} />
          <Toggle label="Allow dedicated terminals" checked={draft.devices.allowedTypes.terminal} onChange={(value) => patchSection('devices', { allowedTypes: { ...draft.devices.allowedTypes, terminal: value } })} />
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold tracking-tight">Staff sign-up</h2>
          <SaveButton section="staff" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Default role" hint="Applied when a new account signs up before a manager approves.">
            <SelectInput value={draft.staff.defaultRole} onChange={(event) => patchSection('staff', { defaultRole: event.target.value as PosSettings['staff']['defaultRole'] })}>
              {SIGN_UP_ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectInput>
          </Field>
          <div>
            <p className="text-sm font-medium">Roles open at sign-up</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {SIGN_UP_ROLE_OPTIONS.map((option) => {
                const active = draft.staff.allowedSignUpRoles.includes(option.value)
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleAllowedRole(option.value)}
                    className={cn(
                      'h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                      active ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-secondary',
                    )}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
        <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
          <Toggle label="Allow staff to sign up themselves" description="When off, only managers can create accounts." checked={draft.staff.selfSignUp} onChange={(value) => patchSection('staff', { selfSignUp: value })} />
          <Toggle label="Require manager approval" description="New accounts stay pending until a manager approves them and confirms the role." checked={draft.staff.requireApproval} onChange={(value) => patchSection('staff', { requireApproval: value })} />
          <Toggle label="Show staff on terminal grid" checked={draft.staff.showOnTerminal} onChange={(value) => patchSection('staff', { showOnTerminal: value })} />
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <span id="offline-setup" />
          <h2 className="font-display text-xl font-semibold tracking-tight">Offline</h2>
          <SaveButton section="offline" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Sync interval (seconds)">
            <TextInput type="number" min={5} max={300} value={draft.offline.syncIntervalSeconds} onChange={(event) => patchSection('offline', { syncIntervalSeconds: numberValue(event.target.value, 15) })} />
          </Field>
          <Field label="Max queued orders">
            <TextInput type="number" min={5} max={500} value={draft.offline.maxQueuedOrders} onChange={(event) => patchSection('offline', { maxQueuedOrders: numberValue(event.target.value, 50) })} />
          </Field>
          <Field label="Offline order prefix">
            <TextInput value={draft.offline.offlineOrderPrefix} onChange={(event) => patchSection('offline', { offlineOrderPrefix: event.target.value.toUpperCase().slice(0, 6) })} className="font-mono" />
          </Field>
        </div>
        <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
          <Toggle label="Allow offline mode" description="Orders taken without a connection queue on the device and sync later." checked={draft.offline.enabled} onChange={(value) => patchSection('offline', { enabled: value })} />
          <Toggle label="Allow payments while offline" checked={draft.offline.allowOfflinePayments} onChange={(value) => patchSection('offline', { allowOfflinePayments: value })} />
          <Toggle label="Allow discounts while offline" checked={draft.offline.allowOfflineDiscounts} onChange={(value) => patchSection('offline', { allowOfflineDiscounts: value })} />
        </div>
        <div className="mt-3">
          <p className="text-sm font-medium">Payment methods accepted offline</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {(['cash', 'transfer', 'pos_card'] as PaymentMethod[]).map((method) => {
              const active = draft.offline.offlinePaymentMethods.includes(method)
              return (
                <button
                  key={method}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    patchSection('offline', {
                      offlinePaymentMethods: active
                        ? draft.offline.offlinePaymentMethods.filter((entry) => entry !== method)
                        : [...draft.offline.offlinePaymentMethods, method],
                    })
                  }
                  className={cn(
                    'h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    active ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-secondary',
                  )}
                >
                  {method === 'cash' ? 'Cash' : method === 'transfer' ? 'Bank transfer' : 'POS / Card'}
                </button>
              )
            })}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between gap-3">
            <span id="payments-setup" />
          <h2 className="font-display text-xl font-semibold tracking-tight">Payments</h2>
            <SaveButton section="payments" />
          </div>
          <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
            <Toggle label="Cash" checked={draft.payments.methods.cash} onChange={(value) => patchSection('payments', { methods: { ...draft.payments.methods, cash: value } })} />
            <Toggle label="Bank transfer" checked={draft.payments.methods.transfer} onChange={(value) => patchSection('payments', { methods: { ...draft.payments.methods, transfer: value } })} />
            <Toggle label="POS / Card" checked={draft.payments.methods.posCard} onChange={(value) => patchSection('payments', { methods: { ...draft.payments.methods, posCard: value } })} />
            <Toggle label="Allow pay later" description="Fire orders without taking payment first." checked={draft.payments.allowPayLater} onChange={(value) => patchSection('payments', { allowPayLater: value })} />
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold tracking-tight">Receipts</h2>
            <SaveButton section="receipts" />
          </div>
          <div className="mt-3 max-w-xs">
            <Field label="Customer receipt paper width">
              <SelectInput value={draft.receipts.paperWidth} onChange={(event) => patchSection('receipts', { paperWidth: Number(event.target.value) === 58 ? 58 : 80 })}>
                <option value={58}>58 mm thermal roll</option>
                <option value={80}>80 mm thermal roll</option>
              </SelectInput>
            </Field>
          </div>
          <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
            <Toggle label="Print receipt after payment" checked={draft.receipts.printReceiptAfterPayment} onChange={(value) => patchSection('receipts', { printReceiptAfterPayment: value })} />
            <Toggle label="Show staff name on receipts" checked={draft.receipts.showStaffName} onChange={(value) => patchSection('receipts', { showStaffName: value })} />
            <Toggle label="Show VAT line on receipts" checked={draft.receipts.showVatLine} onChange={(value) => patchSection('receipts', { showVatLine: value })} />
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold tracking-tight">Operations</h2>
          <SaveButton section="operations" />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Low stock threshold">
            <TextInput type="number" min={0} max={1000} value={draft.operations.lowStockThreshold} onChange={(event) => patchSection('operations', { lowStockThreshold: numberValue(event.target.value, 5) })} />
          </Field>
          <div className="rounded-xl border border-border bg-background/40 px-3">
            <Toggle label="Allow item notes" checked={draft.operations.allowItemNotes} onChange={(value) => patchSection('operations', { allowItemNotes: value })} />
          </div>
        </div>
        <div className="mt-2 rounded-xl border border-border bg-background/40 px-4 py-1">
          <Toggle label="Show stock counts to staff" checked={draft.operations.showStockCounts} onChange={(value) => patchSection('operations', { showStockCounts: value })} />
          <Toggle label="Require a manager to void orders" checked={draft.operations.requireManagerForVoid} onChange={(value) => patchSection('operations', { requireManagerForVoid: value })} />
        </div>
      </Card>
    </div>
  )
}
