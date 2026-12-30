'use client'

import { useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import { BUSINESS_TYPE_OPTIONS } from '@/lib/pos/business'
import type { BusinessType } from '@/lib/pos/types'

export function OwnerSignUpForm() {
  const router = useRouter()
  const [ownerName, setOwnerName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [restaurantName, setRestaurantName] = useState('')
  const [businessType, setBusinessType] = useState<BusinessType>('restaurant')
  const [branch, setBranch] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (ownerName.trim().length < 2) return setError('Enter your full name.')
    if (restaurantName.trim().length < 2) return setError('Enter your business name.')
    if (password.length < 8) return setError('Use at least 8 characters for your password.')

    setLoading(true)
    try {
      const { error: signUpError } = await authClient.signUp.email({
        name: ownerName.trim(),
        email: email.trim().toLowerCase(),
        password,
      })
      if (signUpError) {
        const message = signUpError.message ?? ''
        setError(/exist/i.test(message) ? 'An account already uses that email. Sign in instead.' : message || 'We could not create your account.')
        return
      }

      const response = await fetch('/api/pos/owner-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurantName: restaurantName.trim(),
          businessType,
          branch: branch.trim(),
          phone: phone.trim(),
          address: address.trim(),
          city: city.trim(),
          state: state.trim(),
        }),
      })
      const data = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) {
        setError(data.error ?? 'Your login was created, but business setup did not finish. Sign in and contact support.')
        return
      }
      router.replace('/dashboard')
      router.refresh()
    } catch (caught) {
      console.error('[pos] Owner sign up failed:', caught)
      setError('We could not reach the server. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  const inputClass = 'focus-frame mt-1.5 h-12 w-full rounded-xl border border-border bg-card px-3.5 text-base outline-none placeholder:text-muted-foreground/70'

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <section className="rounded-2xl border border-border bg-card/80 p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold">Your owner details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium sm:col-span-2">Full name
            <input value={ownerName} onChange={(event) => setOwnerName(event.target.value)} autoComplete="name" maxLength={80} required placeholder="Your full name" className={inputClass} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">Email address
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={160} required placeholder="you@example.com" className={inputClass} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">Password
            <div className="relative mt-1.5">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={72} required placeholder="At least 8 characters" className="focus-frame h-12 w-full rounded-xl border border-border bg-card pr-12 pl-3.5 text-base outline-none placeholder:text-muted-foreground/70" />
              <button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
              </button>
            </div>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card/80 p-4 sm:p-5">
        <h2 className="font-display text-lg font-semibold">Business details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium sm:col-span-2">Business type
            <select value={businessType} onChange={(event) => setBusinessType(event.target.value as BusinessType)} className={inputClass}>
              {BUSINESS_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <span className="mt-1.5 block text-xs leading-relaxed text-muted-foreground">{BUSINESS_TYPE_OPTIONS.find((option) => option.value === businessType)?.description}</span>
          </label>
          <label className="text-sm font-medium sm:col-span-2">Business name
            <input value={restaurantName} onChange={(event) => setRestaurantName(event.target.value)} maxLength={120} required placeholder="e.g. Kosi Mart" className={inputClass} />
          </label>
          <label className="text-sm font-medium">Branch / location name
            <input value={branch} onChange={(event) => setBranch(event.target.value)} maxLength={100} placeholder="e.g. Main branch" className={inputClass} />
          </label>
          <label className="text-sm font-medium">Business phone
            <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" maxLength={32} placeholder="+234..." className={inputClass} />
          </label>
          <label className="text-sm font-medium sm:col-span-2">Street address
            <input value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="street-address" maxLength={180} placeholder="Business address" className={inputClass} />
          </label>
          <label className="text-sm font-medium">City
            <input value={city} onChange={(event) => setCity(event.target.value)} autoComplete="address-level2" maxLength={80} placeholder="City" className={inputClass} />
          </label>
          <label className="text-sm font-medium">State
            <input value={state} onChange={(event) => setState(event.target.value)} autoComplete="address-level1" maxLength={80} placeholder="State" className={inputClass} />
          </label>
        </div>
      </section>

      {error && <p role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-sm leading-relaxed text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span>{error}</span></p>}

      <button type="submit" disabled={loading} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none active:translate-y-px disabled:opacity-60">
        {loading ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> Setting up your business…</> : <>Create business account <ArrowRight className="size-4" aria-hidden="true" /></>}
      </button>
      <p className="text-center text-sm text-muted-foreground">Already have a staff or owner account? <Link href="/sign-in" className="font-medium text-primary underline-offset-4 hover:underline">Sign in</Link></p>
    </form>
  )
}
