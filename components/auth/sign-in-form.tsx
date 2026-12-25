'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Loader2, Mail, Nfc, Users } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import type { DeviceMode } from '@/lib/pos/types'

type Tab = 'password' | 'pin' | 'nfc'

interface TerminalStaff {
  id: number
  name: string
  role: string
  hasPin: boolean
  canTapCard: boolean
}

const DEMO_ACCOUNTS = [
  { name: 'Adebayo Ogunlesi', role: 'Owner / Admin', email: 'admin@idera.ng', staffCode: 'IDR-001', pin: '1234', nfc: '04A1B2C3D4E5F6' },
  { name: 'Chinedu Okafor', role: 'Manager', email: 'manager@idera.ng', staffCode: 'IDR-003', pin: '3456', nfc: '04B2C3D4E5F6A7' },
  { name: 'Tola Balogun', role: 'Waiter', email: 'waiter@idera.ng', staffCode: 'IDR-004', pin: '1111', nfc: '04F1E2D3C4B5A6' },
  { name: 'Ngozi Eze', role: 'Cashier', email: 'cashier@idera.ng', staffCode: 'IDR-005', pin: '2222', nfc: null },
  { name: 'Musa Ibrahim', role: 'Kitchen', email: 'kitchen@idera.ng', staffCode: 'IDR-006', pin: '5555', nfc: '04C3D4E5F6A7B8' },
  { name: 'Kelechi Nwosu', role: 'Bar', email: 'bar@idera.ng', staffCode: 'IDR-007', pin: '6666', nfc: null },
]
const DEMO_PASSWORD = 'Idera2026!'
const ROLE_LABELS: Record<string, string> = {
  admin: 'Owner / Admin',
  director: 'Director',
  manager: 'Manager',
  waiter: 'Waiter',
  cashier: 'Cashier',
  kitchen: 'Kitchen',
  bar: 'Bar',
}

interface SignInFormProps {
  restaurantName: string
  showDemo: boolean
  canUsePin: boolean
  canUseNfc: boolean
  terminalLogin: 'grid' | 'code'
  showStaffGrid: boolean
  deviceMode: DeviceMode | null
  deviceName: string | null
  locked?: boolean
}

export function SignInForm({
  restaurantName,
  showDemo,
  canUsePin,
  canUseNfc,
  terminalLogin,
  showStaffGrid,
  deviceMode,
  deviceName,
  locked = false,
}: SignInFormProps) {
  const tabs: { id: Tab; label: string; icon: typeof Mail }[] = [
    { id: 'password', label: 'Email', icon: Mail },
    ...(canUsePin ? [{ id: 'pin' as Tab, label: 'Staff PIN', icon: KeyRound }] : []),
    ...(canUseNfc ? [{ id: 'nfc' as Tab, label: 'NFC card', icon: Nfc }] : []),
  ]
  const gridMode = terminalLogin === 'grid' && showStaffGrid && deviceMode !== null

  const [tab, setTab] = useState<Tab>(() => {
    if (deviceMode === 'dedicated_nfc' && canUseNfc) return 'nfc'
    if ((deviceMode === 'dedicated_pin' || deviceMode === 'shared_tablet') && canUsePin) return 'pin'
    if (gridMode && canUsePin) return 'pin'
    return 'password'
  })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [staffCode, setStaffCode] = useState('')
  const [pin, setPin] = useState('')
  const [cardUid, setCardUid] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [terminalStaff, setTerminalStaff] = useState<TerminalStaff[] | null>(null)
  const [staffListFailed, setStaffListFailed] = useState(false)
  const [selectedStaff, setSelectedStaff] = useState<TerminalStaff | null>(null)
  const [nfcSupported, setNfcSupported] = useState(false)
  const [nfcScanning, setNfcScanning] = useState(false)

  useEffect(() => {
    setNfcSupported(typeof window !== 'undefined' && 'NDEFReader' in window)
  }, [])

  useEffect(() => {
    if (!gridMode || tab !== 'pin' || terminalStaff !== null) return
    let cancelled = false
    fetch('/api/pos/auth/terminal', { cache: 'no-store' })
      .then(async (response) => (response.ok ? ((await response.json()) as { staff?: TerminalStaff[] }) : { staff: [] }))
      .then((data) => {
        if (cancelled) return
        setTerminalStaff(Array.isArray(data.staff) ? data.staff : [])
      })
      .catch(() => {
        if (!cancelled) setStaffListFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [gridMode, tab, terminalStaff])

  async function afterSignIn(): Promise<boolean> {
    // Confirm the browser can read the newly-issued session before navigating.
    // This prevents a successful credential response from silently bouncing
    // back to sign-in when the session cookie was not persisted or sent.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const response = await fetch('/api/auth/get-session', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        })
        if (response.ok) {
          const session = (await response.json().catch(() => null)) as { user?: { id?: string }; session?: { id?: string } } | null
          if (session?.user?.id && session.session?.id) {
            window.location.replace('/dashboard')
            return true
          }
        }
      } catch {
        // Retry briefly in case the browser is still committing the cookie.
      }
      await new Promise((resolve) => window.setTimeout(resolve, 300))
    }
    setError('Your credentials were accepted, but the sign-in session was not available to this browser. Please refresh once and try again. If this continues, contact your administrator.')
    return false
  }

  async function signInWithCard(uid: string, pinValue: string) {
    setError(null)
    setLoading(true)
    try {
      const response = await fetch('/api/pos/auth/nfc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid, pin: pinValue }),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) {
        setError(data.error ?? 'We could not sign you in.')
        return
      }
      await afterSignIn()
    } catch (caught) {
      console.error('[pos] NFC sign in failed:', caught)
      setError('We could not reach the server. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (tab === 'nfc') {
      await signInWithCard(cardUid, pin)
      return
    }
    setLoading(true)
    try {
      if (tab === 'password') {
        const { error: signInError } = await authClient.signIn.email({ email: email.trim(), password })
        if (signInError) {
          setError('Email or password is incorrect.')
          return
        }
        await afterSignIn()
        return
      }
      const body = selectedStaff ? { staffId: selectedStaff.id, pin } : { staffCode, pin }
      const response = await fetch('/api/pos/auth/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = (await response.json().catch(() => ({}))) as { error?: string }
      if (!response.ok) {
        setError(data.error ?? 'We could not sign you in.')
        return
      }
      await afterSignIn()
    } catch (caught) {
      console.error('[pos] Sign in failed:', caught)
      setError('We could not reach the server. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  async function scanNfcCard() {
    setError(null)
    setNfcScanning(true)
    try {
      const Reader = (
        window as unknown as {
          NDEFReader?: new () => {
            scan(): Promise<void>
            onreading: ((event: { serialNumber?: string }) => void) | null
            onreadingerror: (() => void) | null
          }
        }
      ).NDEFReader
      if (!Reader) {
        setNfcScanning(false)
        return
      }
      const reader = new Reader()
      reader.onreading = (event) => {
        setNfcScanning(false)
        const serial = (event.serialNumber ?? '').toUpperCase().replace(/[^0-9A-F]/g, '')
        if (!serial) {
          setError('That card did not share an ID. Type the UID printed on the card instead.')
          return
        }
        setCardUid(serial)
        setPin('')
        setError('Card read successfully. Enter your staff PIN to finish signing in.')
      }
      reader.onreadingerror = () => {
        setNfcScanning(false)
        setError('Could not read that card. Hold it flat against the device and try again.')
      }
      await reader.scan()
    } catch {
      setNfcScanning(false)
      setError('NFC scanning was blocked. Allow NFC access, or use a USB / Bluetooth card reader instead.')
    }
  }

  function fillDemo(account: (typeof DEMO_ACCOUNTS)[number]) {
    setError(null)
    setTab('pin')
    setSelectedStaff(terminalStaff?.find((member) => member.name === account.name) ?? null)
    setStaffCode(account.staffCode)
    setPin(account.pin)
  }

  function chooseStaff(staff: TerminalStaff) {
    setError(null)
    setPin('')
    setSelectedStaff(staff)
  }

  const showStaffPicker = tab === 'pin' && gridMode && !staffListFailed && (terminalStaff?.length ?? 0) > 0 && !selectedStaff

  return (
    <div className="w-full max-w-md">
      <p className="text-[0.68rem] font-semibold tracking-[0.24em] text-primary uppercase">Staff access</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        Sign in to {restaurantName}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        Use your email and password, your staff code and PIN, or tap your NFC card and enter your PIN on a paired terminal.
      </p>
      {deviceName && (
        <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
          <Users className="size-3.5" aria-hidden="true" />
          Paired device · {deviceName}
        </p>
      )}
      {locked && (
        <p role="status" className="mt-4 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-muted-foreground">
          The screen locked after a period of inactivity. Sign in again to carry on.
        </p>
      )}

      <div
        role="tablist"
        aria-label="Sign in method"
        className="mt-6 grid gap-1 rounded-xl border border-border bg-card p-1"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        {tabs.map((item) => {
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(item.id)
                setError(null)
              }}
              className={
                active
                  ? 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-semibold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                  : 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
              }
            >
              <item.icon className="size-4" aria-hidden="true" />
              {item.label}
            </button>
          )
        })}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
        {tab === 'password' && (
          <>
            <div>
              <label htmlFor="signin-email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="signin-email"
                name="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                maxLength={160}
                required
                placeholder="you@idera.ng"
                className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 text-base outline-none placeholder:text-muted-foreground/70"
              />
            </div>
            <div>
              <label htmlFor="signin-password" className="text-sm font-medium">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="signin-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  maxLength={72}
                  required
                  placeholder="Your password"
                  className="focus-frame h-12 w-full rounded-xl border border-border bg-card pr-12 pl-3.5 text-base outline-none placeholder:text-muted-foreground/70"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute top-1/2 right-2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'pin' && showStaffPicker && (
          <div>
            <p className="text-sm font-medium">Who is signing in?</p>
            <ul className="mt-2 grid max-h-80 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {terminalStaff?.map((member) => (
                <li key={member.id}>
                  <button
                    type="button"
                    onClick={() => chooseStaff(member)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/50 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{member.name}</span>
                      <span className="block text-[0.7rem] text-muted-foreground">{ROLE_LABELS[member.role] ?? member.role}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[0.62rem] font-semibold text-muted-foreground">
                      {member.hasPin ? 'PIN' : 'NFC'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tab === 'pin' && !showStaffPicker && (
          <>
            {selectedStaff && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{selectedStaff.name}</span>
                  <span className="block text-[0.7rem] text-muted-foreground">{ROLE_LABELS[selectedStaff.role] ?? selectedStaff.role}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStaff(null)
                    setPin('')
                    setError(null)
                  }}
                  className="shrink-0 rounded-full border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  Not you?
                </button>
              </div>
            )}
            {!selectedStaff && (
              <div>
                <label htmlFor="signin-code" className="text-sm font-medium">
                  Staff code
                </label>
                <input
                  id="signin-code"
                  name="staffCode"
                  value={staffCode}
                  onChange={(event) => setStaffCode(event.target.value.toUpperCase())}
                  autoComplete="off"
                  autoCapitalize="characters"
                  maxLength={20}
                  required
                  placeholder="IDR-004"
                  className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 font-mono text-base tracking-wide outline-none placeholder:text-muted-foreground/70"
                />
              </div>
            )}
            <div>
              <label htmlFor="signin-pin" className="text-sm font-medium">
                PIN
              </label>
              <input
                id="signin-pin"
                name="pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                autoComplete="off"
                autoFocus={selectedStaff !== null}
                maxLength={6}
                required
                placeholder="4 to 6 digits"
                className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 font-mono text-lg tracking-[0.4em] outline-none placeholder:text-base placeholder:tracking-normal placeholder:text-muted-foreground/70"
              />
            </div>
          </>
        )}

        {tab === 'nfc' && (
          <div>
            {nfcSupported && (
              <div className="mb-4">
                <button
                  type="button"
                  onClick={() => void scanNfcCard()}
                  disabled={nfcScanning || loading}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary/50 bg-primary/10 text-sm font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
                >
                  {nfcScanning ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Nfc className="size-4" aria-hidden="true" />}
                  {nfcScanning ? 'Hold your card to the device…' : 'Scan NFC card'}
                </button>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Works on NFC phones and tablets (Chrome on Android) with no extra reader.
                </p>
              </div>
            )}
            <label htmlFor="signin-nfc" className="text-sm font-medium">
              Card UID
            </label>
            <input
              id="signin-nfc"
              name="uid"
              value={cardUid}
              onChange={(event) => setCardUid(event.target.value.toUpperCase())}
              autoComplete="off"
              autoFocus={!nfcSupported}
              maxLength={32}
              required
              placeholder="04F1E2D3C4B5A6"
              className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 font-mono text-base tracking-wide outline-none placeholder:text-muted-foreground/70"
            />
            <div className="mt-4">
              <label htmlFor="signin-nfc-pin" className="text-sm font-medium">
                Staff PIN
              </label>
              <input
                id="signin-nfc-pin"
                name="nfcPin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                autoComplete="off"
                maxLength={6}
                required
                placeholder="4 to 6 digits"
                className="focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 font-mono text-lg tracking-[0.4em] outline-none placeholder:text-base placeholder:tracking-normal placeholder:text-muted-foreground/70"
              />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              NFC card UIDs can be copied, so a card tap alone is not enough to sign in. Scan or enter the UID,
              then verify it with your staff PIN.
            </p>
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-sm leading-relaxed text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        {!showStaffPicker && (
          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none active:translate-y-px disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Signing in…
              </>
            ) : (
              <>
                Sign in
                <ArrowRight className="size-4" aria-hidden="true" />
              </>
            )}
          </button>
        )}
      </form>

      <p className="mt-5 text-sm text-muted-foreground">
        New on the team?{' '}
        <Link
          href="/sign-up"
          className="font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          Request a staff account
        </Link>
      </p>

      {showDemo && (
        <section aria-labelledby="demo-title" className="mt-7 rounded-2xl border border-dashed border-border bg-card/60 p-4">
          <h2 id="demo-title" className="text-xs font-semibold tracking-[0.18em] text-muted-foreground uppercase">
            Demo accounts · password {DEMO_PASSWORD}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
            Tap a person to fill their staff code and PIN. Their email is the same name at idera.ng.
          </p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map((account) => (
              <li key={account.staffCode}>
                <button
                  type="button"
                  onClick={() => fillDemo(account)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-3 py-2 text-left transition-colors hover:border-primary/50 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{account.name}</span>
                    <span className="block font-mono text-[0.7rem] text-muted-foreground">
                      {account.staffCode} · PIN {account.pin}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-primary/12 px-2 py-0.5 text-[0.68rem] font-semibold text-primary">
                    {account.role}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
