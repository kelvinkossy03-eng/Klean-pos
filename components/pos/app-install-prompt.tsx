'use client'

import { useEffect, useState } from 'react'
import { Download, Smartphone, WifiOff, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function AppInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)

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
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (installed || dismissed) return null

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
    <aside className="fixed bottom-3 left-3 right-3 z-[80] mx-auto max-w-xl rounded-2xl border border-primary/30 bg-card/95 p-3 shadow-2xl backdrop-blur-xl sm:bottom-5">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Smartphone className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Install POS on this device</p>
          <p className="text-xs text-muted-foreground">Keep the app available and open its cached workspace when the internet is down.</p>
        </div>
        <button type="button" onClick={() => void install()} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">
          <Download className="size-3.5" /> Install
        </button>
        <button type="button" aria-label="Dismiss install prompt" onClick={() => setDismissed(true)} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"><X className="size-4" /></button>
      </div>
      {helpOpen && (
        <div className="mt-3 rounded-xl border border-border bg-background p-3 text-xs leading-relaxed">
          <p className="font-semibold">Install from your browser</p>
          <p className="mt-1 text-muted-foreground">On Android, open the browser menu (⋮) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. On iPhone, use Safari’s Share menu and choose <strong>Add to Home Screen</strong>.</p>
          <p className="mt-2 flex items-start gap-2 text-muted-foreground"><WifiOff className="mt-0.5 size-4 shrink-0" /> Open the app once while online and sign in so its app shell and branch data can be cached before going offline.</p>
        </div>
      )}
    </aside>
  )
}
