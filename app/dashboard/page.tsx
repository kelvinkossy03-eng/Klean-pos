import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { DashboardShell } from '@/components/pos/dashboard-shell'
import { DeviceBlocked } from '@/components/pos/device-blocked'
import { devicePolicyMessage, isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { getPosSession } from '@/lib/pos/session'
import { getPosSettings } from '@/lib/pos/settings'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Dashboard',
}

export default async function DashboardPage() {
  const session = await getPosSession(null)
  if (session.state === 'anonymous') redirect('/sign-in')
  if (session.state === 'inactive') redirect('/pending')

  const settings = await getPosSettings()
  const { pairedDevice, actualRole, user } = session.context
  if (!isDeviceAllowedForRole(settings, pairedDevice, actualRole)) {
    return (
      <DeviceBlocked
        restaurantName={settings.restaurant.name}
        message={devicePolicyMessage(settings, pairedDevice)}
        staffName={user.name}
      />
    )
  }

  return <DashboardShell session={session.context} />
}
