import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Bricolage_Grotesque, DM_Sans } from 'next/font/google'
import { ServiceWorkerRegister } from '@/components/pos/service-worker-register'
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
    default: 'Klean POS — business operating system',
    template: '%s · Klean POS',
  },
  description:
    'A flexible point-of-sale and business management system for retail shops, supermarkets, pharmacies, hospitality and more, with barcode checkout, inventory, staff controls and business reporting.',
  icons: { icon: '/icon.svg' },
  openGraph: {
    title: 'Klean POS — one system for every business',
    description:
      'Choose a business mode for the workflows, checkout tools, barcode scanning, inventory and reports your business needs.',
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
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
