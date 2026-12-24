const CACHE = 'klean-pos-shell-v2'
const PRECACHE = ['/', '/sign-in', '/pair', '/offline', '/manifest.webmanifest', '/icon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          PRECACHE.map(async (url) => {
            try {
              const response = await fetch(url, { cache: 'reload' })
              if (response.ok) await cache.put(url, response.clone())
            } catch {
              // Precache is best-effort; the runtime cache fills in as pages are visited.
            }
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => (key.startsWith('idera-pos-') || key.startsWith('klean-pos-')) && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => undefined)
    }
    return response
  } catch (error) {
    const cached = await cache.match(request)
    if (cached) return cached
    throw error
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/auth')) return

  // Page loads: always try the network first and keep the last HTML for offline boots.
  if (request.mode === 'navigate') {
    event.respondWith(
      networkFirst(request).catch(async () => {
        const cache = await caches.open(CACHE)
        return (await cache.match(request)) || (await cache.match('/dashboard')) || (await cache.match('/offline')) || Response.error()
      }),
    )
    return
  }

  // Never cache authenticated POS API responses. They can contain restaurant,
  // staff, customer and financial data shared-device users must not inherit.
  if (url.pathname.startsWith('/api/pos/')) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(JSON.stringify({ error: 'You are offline.' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    )
    return
  }

  // Hashed build assets and local images: cache first so the app shell can boot with no network.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/images/') || url.pathname === '/icon.svg') {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        if (cached) return cached
        const response = await fetch(request)
        if (response && response.ok) cache.put(request, response.clone()).catch(() => undefined)
        return response
      }),
    )
    return
  }

  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(networkFirst(request))
  }
})
