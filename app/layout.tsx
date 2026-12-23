import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Bricolage_Grotesque, DM_Sans } from 'next/font/google'
import { ServiceWorkerRegister } from '@/components/pos/service-worker-register'
import { AppInstallPrompt } from '@/components/pos/app-install-prompt'
import './globals.css'

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap',
})

const sans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: 'Idera POS — restaurant & bar operating system',
    template: '%s · Idera POS',
  },
  description:
    'Point of sale for Nigerian restaurants and bars: waiter, cashier, kitchen, bar and management views, offline-first tickets, PIN and NFC terminals, and thermal printer routing.',
  icons: { icon: '/icon.svg' },
  openGraph: {
    title: 'Idera POS — restaurant & bar operating system',
    description:
      'One dashboard for waiters, kitchen, bar, cashiers and managers. Works online and offline.',
    type: 'website',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0f1a2c',
  colorScheme: 'dark',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="bg-background">
      <body className={`${display.variable} ${sans.variable} bg-background font-sans text-foreground antialiased`}>
        {children}
        <ServiceWorkerRegister />
        <AppInstallPrompt />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
