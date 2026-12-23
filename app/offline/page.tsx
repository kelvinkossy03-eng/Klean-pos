export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10 text-foreground">
      <section className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 text-center shadow-xl">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary text-2xl">⌁</div>
        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Offline mode</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">You’re not connected</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">The internet connection is unavailable. Reopen the installed POS app to use the branch data and offline order queue already saved on this device. New data and account changes will sync when the connection returns.</p>
        <a href="/dashboard" className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground">Open POS workspace</a>
      </section>
    </main>
  )
}
