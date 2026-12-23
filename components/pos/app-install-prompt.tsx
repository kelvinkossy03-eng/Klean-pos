'use client'

import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function AppInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    setInstalled(standalone)
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setInstallEvent(null)
      setHelpOpen(false)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed) return null

  async function install() {
    if (!installEvent) {
      setHelpOpen((value) => !value)
      return
    }
    await installEvent.prompt()
    const choice = await installEvent.userChoice
    if (choice.outcome === 'accepted') setInstalled(true)
    setInstallEvent(null)
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Download or install Klean POS"
        title="Download / Install app"
        className="inline-flex size-9 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Download className="size-4" aria-hidden="true" />
      </button>
      {helpOpen && (
        <div role="dialog" aria-label="Install Klean POS" className="absolute right-0 top-11 z-[90] w-72 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Install Klean POS</p>
            <button type="button" aria-label="Close install help" onClick={() => setHelpOpen(false)} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">If the install prompt did not open, use your browser menu (⋮) and choose “Install app” or “Add to Home screen”. On iPhone, use Safari’s Share menu, then “Add to Home Screen”.</p>
        </div>
      )}
    </div>
  )
}
