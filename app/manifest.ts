import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Idera POS — restaurant & bar',
    short_name: 'Idera POS',
    description:
      'Offline-first point of sale, waiter terminal and kitchen display for Nigerian restaurants and bars.',
    start_url: '/dashboard',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0f1a2c',
    theme_color: '#0f1a2c',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/icon-dark-32x32.png', sizes: '32x32', type: 'image/png' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  }
}
