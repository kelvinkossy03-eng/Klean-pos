import { cookies, headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { pool } from '@/lib/db'
import { posPool } from '@/lib/pos/db'
import { isDeviceAllowedForRole } from '@/lib/pos/device-policy'
import { getPosSettings } from '@/lib/pos/settings'
import {
  ROLE_PERMISSIONS,
  type DeviceMode,
  type DeviceStation,
  type DeviceType,
  type PosBranchSummary,
  type PosDevice,
  type PosStaff,
  type StaffRole,
  type StaffSessionContext,
  type StaffStatus,
} from '@/lib/pos/types'

interface StaffRow {
  id: number
  user_id: string
  staff_code: string
  role: StaffRole
  requested_role: StaffRole | null
  status: StaffStatus
  phone: string
  pin_hash: string | null
  nfc_uid: string | null
  created_at: Date
  updated_at: Date
  restaurant_id: number | null
  branch_id: number | null
  name: string
  email: string
}

export type PosSessionResult =
  | { state: 'anonymous' }
  | { state: 'inactive'; staff: PosStaff; user: { id: string; name: string; email: string } }
  | { state: 'active'; context: StaffSessionContext }

function mapStaff(row: StaffRow): PosStaff {
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    branchId: row.branch_id,
    userId: row.user_id,
    name: row.name,
    email: row.email,
    staffCode: row.staff_code,
    role: row.role,
    requestedRole: row.requested_role,
    status: row.status,
    phone: row.phone,
    hasPin: Boolean(row.pin_hash),
    nfcUid: row.nfc_uid,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }
}

export async function loadStaffByUserId(userId: string): Promise<StaffRow | null> {
  const result = await pool.query<StaffRow>(
    `SELECT sp.id, sp.user_id, sp.staff_code, sp.role, sp.requested_role, sp.status, sp.phone, sp.pin_hash, sp.nfc_uid,
            sp.restaurant_id, sp.branch_id, sp.created_at, sp.updated_at, u.name, u.email
       FROM staff_profiles sp
       JOIN "user" u ON u.id = sp.user_id
      WHERE sp.user_id = $1
      LIMIT 1`,
    [userId],
  )
  return result.rows[0] ?? null
}

export async function getPairedDevice(): Promise<PosDevice | null> {
  try {
    const store = await cookies()
    const token = store.get('pos_device_token')?.value
    if (!token) return null
    const result = await pool.query<{
      id: number
      name: string
      type: DeviceType
      mode: DeviceMode
      station: DeviceStation
      status: 'active' | 'revoked'
      pair_code: string
      pair_code_expires_at: Date
      paired_at: Date | null
      last_seen_at: Date | null
      created_at: Date
      branch_id: number
      restaurant_id: number
    }>('SELECT * FROM pos_devices WHERE token = $1 AND status = $2 LIMIT 1', [token, 'active'])
    const row = result.rows[0]
    if (!row) return null
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      mode: row.mode,
      station: row.station,
      status: row.status,
      pairCode: row.pair_code,
      pairCodeExpiresAt: row.pair_code_expires_at.toISOString(),
      pairedAt: row.paired_at ? row.paired_at.toISOString() : null,
      lastSeenAt: row.last_seen_at ? row.last_seen_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      branchId: Number(row.branch_id),
      restaurantId: Number(row.restaurant_id),
    }
  } catch {
    return null
  }
}

function pairedDeviceForBranch(branches: PosBranchSummary[], device: PosDevice | null): PosBranchSummary | undefined {
  return device?.branchId ? branches.find((branch) => branch.id === device.branchId) : undefined
}

export async function getPosSession(requestedRole?: string | null): Promise<PosSessionResult> {
  let userId: string | null = null
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    userId = session?.user?.id ?? null
  } catch (error) {
    console.error('[pos] Session lookup failed:', error)
  }
  if (!userId) return { state: 'anonymous' }

  let row = await loadStaffByUserId(userId)
  if (!row) return { state: 'anonymous' }
  if (row.status !== 'active') {
    const staff = mapStaff(row)
    return { state: 'inactive', staff, user: { id: row.user_id, name: row.name, email: row.email } }
  }

  const staff = mapStaff(row)
  if (!row.restaurant_id || !row.branch_id) {
    return { state: 'inactive', staff, user: { id: row.user_id, name: row.name, email: row.email } }
  }

  const branchResult = await pool.query<{
    id: number
    name: string
    branch_code: string
    city: string
    state: string
    restaurant_id: number
    restaurant_name: string
    plan: 'starter' | 'standard' | 'professional'
  }>(
    `SELECT b.id, b.name, b.branch_code, b.city, b.state,
            r.id AS restaurant_id, r.name AS restaurant_name, r.plan
       FROM pos_branches b
       JOIN pos_restaurants r ON r.id = b.restaurant_id
       JOIN pos_restaurant_memberships rm ON rm.restaurant_id = r.id
      WHERE r.id = $1 AND rm.user_id = $2 AND rm.status = 'active'
        AND b.status = 'active'
        AND (
          rm.role IN ('admin','director')
          OR EXISTS (
            SELECT 1 FROM pos_branch_memberships bm
             WHERE bm.branch_id = b.id AND bm.user_id = rm.user_id
          )
        )
      ORDER BY CASE WHEN b.id = $3 THEN 0 ELSE 1 END, b.id`
    , [row.restaurant_id, userId, row.branch_id],
  )
  const availableBranches: PosBranchSummary[] = branchResult.rows.map((branch) => ({
    id: Number(branch.id),
    name: branch.name,
    code: branch.branch_code,
    city: branch.city,
    state: branch.state,
  }))
  if (availableBranches.length === 0) {
    return { state: 'inactive', staff, user: { id: row.user_id, name: row.name, email: row.email } }
  }

  let selectedBranch = availableBranches.find((branch) => branch.id === row.branch_id) ?? availableBranches[0]
  try {
    const store = await cookies()
    const requestedBranchId = Number(store.get('pos_branch_id')?.value)
    const deviceBranch = pairedDeviceForBranch(availableBranches, await getPairedDevice())
    selectedBranch =
      availableBranches.find((branch) => branch.id === requestedBranchId) ??
      deviceBranch ??
      selectedBranch
  } catch {
    // Keep the user's assigned branch when request cookies are unavailable.
  }

  const actualRole = staff.role
  const canSwitchView = ROLE_PERMISSIONS[actualRole].length > 0
  const effectiveRole: StaffRole =
    requestedRole && canSwitchView && (ROLE_PERMISSIONS[actualRole] as StaffRole[]).includes(requestedRole as StaffRole)
      ? (requestedRole as StaffRole)
      : actualRole
  const restaurant = branchResult.rows[0]

  return {
    state: 'active',
    context: {
      user: { id: row.user_id, name: row.name, email: row.email },
      staff,
      actualRole,
      effectiveRole,
      canSwitchView,
      restaurantId: Number(row.restaurant_id),
      branchId: selectedBranch.id,
      branchName: selectedBranch.name,
      restaurantName: restaurant.restaurant_name,
      restaurantPlan: restaurant.plan,
      branches: availableBranches,
      pairedDevice: await getPairedDevice(),
    },
  }
}

export class ApiAuthError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function requireApiStaff(): Promise<{ context: StaffSessionContext; staffRow: StaffRow }> {
  const result = await getPosSession(null)
  if (result.state === 'anonymous') throw new ApiAuthError('Sign in to continue.', 401)
  if (result.state === 'inactive') throw new ApiAuthError('Your staff account is pending approval or suspended.', 403)
  const settings = await getPosSettings()
  if (result.context.actualRole === 'cashier' && !settings.operation.cashierEnabled) {
    throw new ApiAuthError('The cashier role is disabled for this restaurant. Ask a manager to enable it or assign you another role.', 403)
  }
  if (!isDeviceAllowedForRole(settings, result.context.pairedDevice, result.context.actualRole)) {
    throw new ApiAuthError('This device is not approved for POS use. Ask a manager to pair it.', 403)
  }
  const staffRow = await loadStaffByUserId(result.context.user.id)
  if (!staffRow) throw new ApiAuthError('Staff profile not found.', 403)
  return { context: result.context, staffRow }
}

export async function requireApiRoles(roles: StaffRole[]): Promise<{ context: StaffSessionContext; staffRow: StaffRow }> {
  const result = await requireApiStaff()
  if (!roles.includes(result.context.actualRole)) {
    throw new ApiAuthError('You do not have permission to perform this action.', 403)
  }
  return result
}
