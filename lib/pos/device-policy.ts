import type { DeviceType, PosDevice, PosSettings, StaffRole } from '@/lib/pos/types'

const OWNER_ROLES: StaffRole[] = ['admin', 'director']

/**
 * Decides whether the current browser/device may run the POS for a given role.
 * Owners are exempt so a restaurant can never lock itself out of its own settings.
 */
export function isDeviceAllowedForRole(settings: PosSettings, device: PosDevice | null, role: StaffRole): boolean {
  if (OWNER_ROLES.includes(role)) return true
  const { policy, allowedTypes } = settings.devices
  if (policy === 'any') {
    const type: DeviceType = device?.type ?? 'phone'
    return allowedTypes[type]
  }
  if (!device || !allowedTypes[device.type]) return false
  if (policy === 'tablet_or_terminal') return device.type === 'tablet' || device.type === 'terminal'
  return device.type === 'terminal' && (device.mode === 'dedicated_pin' || device.mode === 'dedicated_nfc')
}

export function devicePolicyMessage(settings: PosSettings, device: PosDevice | null): string {
  if (settings.devices.policy === 'terminal_only') {
    return 'This restaurant only allows dedicated PIN or NFC terminals. Ask a manager to pair this device from the Devices page.'
  }
  if (settings.devices.policy === 'tablet_or_terminal') {
    return 'This restaurant only allows paired tablets and dedicated terminals. Ask a manager to pair this device from the Devices page.'
  }
  if (!device) {
    return 'Personal phones are switched off for staff. Ask a manager to pair this device as an approved tablet or terminal.'
  }
  return `Devices of type "${device.type}" are switched off for staff in Settings.`
}
