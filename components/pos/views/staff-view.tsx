'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Check, Clock3, Copy, KeyRound, Link2, Nfc, Pencil, Plus, ShieldAlert, UserPlus, Users } from 'lucide-react'
import { postJson, usePos } from '@/components/pos/app-context'
import { Button, Card, EmptyState, Field, Modal, Pill, SectionHeading, SelectInput, Spinner, TextInput } from '@/components/pos/ui'
import { ROLE_LABELS, ROLE_SHORT_LABELS, type PosStaff, type StaffRole, type StaffStatus } from '@/lib/pos/types'

const ALL_ROLES: StaffRole[] = ['admin', 'director', 'manager', 'waiter', 'cashier', 'kitchen', 'bar']
const ASSIGNABLE_BY_MANAGER: StaffRole[] = ['waiter', 'cashier', 'kitchen', 'bar']

async function staffFetcher(url: string): Promise<{ staff: PosStaff[] }> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) })
  const data = (await response.json().catch(() => ({}))) as { staff?: PosStaff[]; error?: string }
  if (!response.ok || !data.staff) throw new Error(data.error ?? 'Could not load staff.')
  return { staff: data.staff }
}

interface StaffInvite {
  id: number
  token: string
  role: StaffRole
  invited_email: string | null
  expires_at: string
  max_uses: number
  use_count: number
  revoked_at: string | null
  created_at: string
}

async function inviteFetcher(url: string): Promise<{ invites: StaffInvite[] }> {
  const response = await fetch(url, { cache: 'no-store' })
  const data = (await response.json().catch(() => ({}))) as { invites?: StaffInvite[]; error?: string }
  if (!response.ok || !data.invites) throw new Error(data.error ?? 'Could not load staff invitations.')
  return { invites: data.invites }
}
export function StaffView() {
  const { actualRole, session, adminPost, notify } = usePos()
  const { data, error, mutate, isLoading } = useSWR<{ staff: PosStaff[] }>('/api/pos/admin?resource=staff', staffFetcher, {
    refreshInterval: 15000,
    errorRetryCount: 2,
    errorRetryInterval: 5000,
  })
  const [approvalRole, setApprovalRole] = useState<Record<number, StaffRole>>({})
  const [busy, setBusy] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [addName, setAddName] = useState('')
  const [addEmail, setAddEmail] = useState('')
  const [addPhone, setAddPhone] = useState('')
  const [addRole, setAddRole] = useState<StaffRole>('waiter')
  const [addPin, setAddPin] = useState('')
  const [addPassword, setAddPassword] = useState('')

  const [editTarget, setEditTarget] = useState<PosStaff | null>(null)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editRole, setEditRole] = useState<StaffRole>('waiter')
  const [editStatus, setEditStatus] = useState<StaffStatus>('active')
  const [editPin, setEditPin] = useState('')
  const [editNfc, setEditNfc] = useState('')

  const [myPin, setMyPin] = useState('')
  const [myNfc, setMyNfc] = useState('')
  const [assignBranchId, setAssignBranchId] = useState('')
  const [assignUserId, setAssignUserId] = useState('')
  const [assigning, setAssigning] = useState(false)
  const { data: inviteData, mutate: mutateInvites } = useSWR<{ invites: StaffInvite[] }>(
    '/api/pos/staff-invites', inviteFetcher, { refreshInterval: 20000 },
  )
  const [inviteRole, setInviteRole] = useState<StaffRole>('waiter')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteUses, setInviteUses] = useState('1')
  const [creatingInvite, setCreatingInvite] = useState(false)
  const [newInvite, setNewInvite] = useState<{ code: string; url: string } | null>(null)

  const isManager = actualRole === 'manager'
  const assignableRoles = isManager ? ASSIGNABLE_BY_MANAGER : ALL_ROLES
  const me = data?.staff.find((person) => person.userId === session.user.id)

  if (!data) {
    if (isLoading && !error) {
      return (
        <Card className="flex items-center gap-3">
          <Spinner />
          <span className="text-sm text-muted-foreground">Loading the team…</span>
        </Card>
      )
    }

    return (
      <Card className="space-y-3" role="alert">
        <div>
          <h2 className="font-display text-base font-semibold">We couldn’t load your team</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {error instanceof Error ? error.message : 'The staff service did not respond. Check your connection and try again.'}
          </p>
        </div>
        <Button variant="outline" onClick={() => void mutate()}>
          Try again
        </Button>
      </Card>
    )
  }

  const pending = data.staff.filter((person) => person.status === 'pending')
  const everyoneElse = data.staff.filter((person) => person.status !== 'pending')

  function canManage(person: PosStaff): boolean {
    if (!isManager) return true
    return ASSIGNABLE_BY_MANAGER.includes(person.role)
  }

  async function refresh() {
    await mutate()
  }

  async function approve(person: PosStaff) {
    const requested = person.requestedRole ?? person.role
    const role = approvalRole[person.id] ?? (assignableRoles.includes(requested) ? requested : assignableRoles[0])
    setBusy(true)
    try {
      await adminPost('staff.update', { id: person.id, role, status: 'active' })
      notify(`${person.name} approved as ${ROLE_LABELS[role]}`, 'success')
      await refresh()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not approve this request.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function setStatus(person: PosStaff, status: StaffStatus, message: string) {
    setBusy(true)
    try {
      await adminPost('staff.update', { id: person.id, status })
      notify(message, 'success')
      await refresh()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update this account.', 'error')
    } finally {
      setBusy(false)
    }
  }

  function openEdit(person: PosStaff) {
    setEditTarget(person)
    setEditName(person.name)
    setEditPhone(person.phone)
    setEditRole(person.role)
    setEditStatus(person.status)
    setEditPin('')
    setEditNfc(person.nfcUid ?? '')
  }

  async function saveEdit() {
    if (!editTarget) return
    const payload: Record<string, unknown> = { id: editTarget.id }
    if (editName.trim() && editName.trim() !== editTarget.name) payload.name = editName.trim()
    if (editPhone.trim() !== editTarget.phone) payload.phone = editPhone.trim()
    if (editRole !== editTarget.role) payload.role = editRole
    if (editStatus !== editTarget.status) payload.status = editStatus
    if (editPin.trim()) payload.pin = editPin.trim()
    const nextNfc = editNfc.trim().toUpperCase().replace(/[^0-9A-F]/g, '')
    if (nextNfc !== (editTarget.nfcUid ?? '')) payload.nfcUid = nextNfc || null
    setBusy(true)
    try {
      await adminPost('staff.update', payload)
      notify(`${editName.trim() || editTarget.name} updated`, 'success')
      setEditTarget(null)
      await refresh()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save the changes.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function addStaff() {
    if (addName.trim().length < 2) {
      notify('Enter the staff member’s full name.', 'error')
      return
    }
    if (addPassword.length < 8) {
      notify('Password must be at least 8 characters.', 'error')
      return
    }
    if (!/^\d{4,6}$/.test(addPin.trim())) {
      notify('PIN must be 4 to 6 digits.', 'error')
      return
    }
    setBusy(true)
    try {
      const result = await adminPost<{ staff: PosStaff }>('staff.create', {
        name: addName,
        email: addEmail,
        phone: addPhone,
        role: addRole,
        pin: addPin.trim(),
        password: addPassword,
      })
      notify(`${result.staff.name} added — staff code ${result.staff.staffCode}`, 'success')
      setAddOpen(false)
      setAddName('')
      setAddEmail('')
      setAddPhone('')
      setAddRole('waiter')
      setAddPin('')
      setAddPassword('')
      await refresh()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not add this staff member.', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function createStaffInvite() {
    setCreatingInvite(true)
    try {
      const result = await postJson<{ invite: StaffInvite }>('/api/pos/staff-invites', 'POST', {
        action: 'create', role: inviteRole, email: inviteEmail.trim(),
        maxUses: Number(inviteUses) || 1, expiryDays: 7,
      })
      const url = window.location.origin + '/sign-up?invite=' + result.invite.token
      setNewInvite({ code: result.invite.token, url })
      notify('Staff invitation created.', 'success')
      await mutateInvites()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create the staff invitation.', 'error')
    } finally {
      setCreatingInvite(false)
    }
  }

  async function revokeStaffInvite(id: number) {
    try {
      await postJson('/api/pos/staff-invites', 'POST', { action: 'revoke', id })
      notify('Staff invitation revoked.', 'success')
      await mutateInvites()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not revoke this invitation.', 'error')
    }
  }

  async function copyInvite(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify(label + ' copied.', 'success')
    } catch {
      notify('Copy was blocked by this browser. Select the invitation text to copy it.', 'info')
    }
  }
  async function assignStaffToBranch() {
    const branchId = Number(assignBranchId)
    if (!Number.isSafeInteger(branchId) || !assignUserId) {
      notify('Choose a staff member and branch.', 'error')
      return
    }
    setAssigning(true)
    try {
      await postJson('/api/pos/branches', 'POST', { action: 'assign_staff', branchId, staffUserId: assignUserId })
      const branch = session.branches.find((item) => item.id === branchId)
      const person = data?.staff.find((item) => item.userId === assignUserId)
      notify(`${person?.name ?? 'Staff member'} assigned to ${branch?.name ?? 'branch'}`, 'success')
      setAssignUserId('')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not assign the staff member.', 'error')
    } finally {
      setAssigning(false)
    }
  }

  async function selfService(action: 'set_pin' | 'register_nfc' | 'clear_nfc', body: Record<string, unknown>, message: string) {
    setBusy(true)
    try {
      await postJson('/api/pos/me', 'POST', { action, ...body })
      notify(message, 'success')
      setMyPin('')
      setMyNfc('')
      await refresh()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not update your sign-in.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      {error && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-amber-500/30" role="status">
          <p className="text-sm text-muted-foreground">
            We couldn’t refresh the team list. Showing the last loaded data.
          </p>
          <Button size="sm" variant="outline" onClick={() => void mutate()}>Retry</Button>
        </Card>
      )}

      <SectionHeading
        eyebrow="Team & access"
        title="Staff"
        description="Approve sign-up requests, assign roles, set PINs and register NFC cards. Managers can manage floor and station staff; only an admin or director can create management accounts."
        action={
          <Button onClick={() => setAddOpen(true)} className="self-start">
            <Plus className="size-4" aria-hidden="true" /> Add staff
          </Button>
        }
      />

      {(actualRole === 'admin' || actualRole === 'director') && session.branches.length > 1 && (
        <Card>
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Users className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold tracking-tight">Branch staff access</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Assign an existing staff account to another branch in this restaurant. The staff member keeps one login and can switch between assigned branches.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Staff member">
              <SelectInput value={assignUserId} onChange={(event) => setAssignUserId(event.target.value)}>
                <option value="">Choose staff</option>
                {data.staff.filter((person) => person.status === 'active').map((person) => (
                  <option key={person.userId} value={person.userId}>{person.name} · {ROLE_SHORT_LABELS[person.role]}</option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Grant access to">
              <SelectInput value={assignBranchId} onChange={(event) => setAssignBranchId(event.target.value)}>
                <option value="">Choose branch</option>
                {session.branches.filter((branch) => branch.id !== session.branchId).map((branch) => (
                  <option key={branch.id} value={String(branch.id)}>{branch.name}</option>
                ))}
              </SelectInput>
            </Field>
            <Button disabled={assigning || !assignUserId || !assignBranchId} onClick={() => void assignStaffToBranch()}>
              {assigning ? 'Assigning…' : 'Assign branch'}
            </Button>
          </div>
        </Card>
      )}

      <Card>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Link2 className="size-5" aria-hidden="true" /></span>
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight">Invite staff to this branch</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Create a branch-specific code for staff. You can limit it to an email and set how many times it can be used.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Staff role">
            <SelectInput value={inviteRole} onChange={(event) => setInviteRole(event.target.value as StaffRole)}>
              {(['waiter','cashier','kitchen','bar'] as StaffRole[]).map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
            </SelectInput>
          </Field>
          <Field label="Maximum uses">
            <SelectInput value={inviteUses} onChange={(event) => setInviteUses(event.target.value)}>
              <option value="1">One staff account</option><option value="5">Up to 5 accounts</option><option value="10">Up to 10 accounts</option><option value="25">Up to 25 accounts</option><option value="50">Up to 50 accounts</option>
            </SelectInput>
          </Field>
          <Button disabled={creatingInvite} onClick={() => void createStaffInvite()}><Plus className="size-4" aria-hidden="true" />{creatingInvite ? 'Creating…' : 'Create invite'}</Button>
        </div>
        <div className="mt-3"><Field label="Restrict to email (optional)"><TextInput type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} maxLength={160} placeholder="staff@example.com" /></Field></div>
        {newInvite && (
          <div className="mt-4 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">New invitation · expires in 7 days</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <code className="rounded-lg bg-background px-3 py-2 font-mono text-lg font-bold tracking-[0.18em]">{newInvite.code}</code>
              <Button size="sm" variant="outline" onClick={() => void copyInvite(newInvite.code, 'Invitation code')}><Copy className="size-3.5" aria-hidden="true" />Copy code</Button>
            </div>
            <p className="mt-2 break-all text-xs text-muted-foreground">{newInvite.url}</p>
            <Button size="sm" className="mt-2" onClick={() => void copyInvite(newInvite.url, 'Invitation link')}><Copy className="size-3.5" aria-hidden="true" />Copy sign-up link</Button>
          </div>
        )}
        <div className="mt-4 space-y-2">
          {(inviteData?.invites ?? []).map((invite) => (
            <div key={invite.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><code className="font-mono text-sm font-semibold tracking-wider">{invite.token}</code><Pill tone={invite.revoked_at ? 'muted' : invite.use_count >= invite.max_uses ? 'muted' : 'primary'}>{invite.revoked_at ? 'Revoked' : invite.use_count >= invite.max_uses ? 'Used' : 'Active'}</Pill></div>
                <p className="mt-0.5 text-xs text-muted-foreground">{ROLE_LABELS[invite.role]} · {invite.use_count}/{invite.max_uses} uses · expires {new Date(invite.expires_at).toLocaleDateString('en-NG')}</p>
                {invite.invited_email && <p className="text-xs text-muted-foreground">{invite.invited_email}</p>}
              </div>
              {!invite.revoked_at && invite.use_count < invite.max_uses && <div className="flex gap-1"><Button size="sm" variant="outline" onClick={() => void copyInvite(window.location.origin + '/sign-up?invite=' + invite.token, 'Invitation link')}><Copy className="size-3.5" aria-hidden="true" /></Button><Button size="sm" variant="outline" onClick={() => void revokeStaffInvite(invite.id)}>Revoke</Button></div>}
            </div>
          ))}
        </div>
      </Card>

      <section aria-labelledby="requests-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="requests-title" className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">
            <Clock3 className="size-5 text-primary" aria-hidden="true" /> Requests
          </h2>
          <Pill tone={pending.length > 0 ? 'primary' : 'muted'}>{pending.length} pending</Pill>
        </div>

        {pending.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-border px-4 py-5 text-sm leading-relaxed text-muted-foreground">
            No one is waiting. When a new staff member signs up they pick the role they are applying for, and their
            request shows up here for approval.
          </p>
        ) : (
          <ul className="mt-3 grid gap-3 md:grid-cols-2">
            {pending.map((person) => {
              const requested = person.requestedRole ?? person.role
              const selected = approvalRole[person.id] ?? (assignableRoles.includes(requested) ? requested : assignableRoles[0])
              return (
                <li key={person.id}>
                  <Card className="border-primary/40 bg-primary/[0.06]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{person.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{person.email}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          <span className="font-mono">{person.staffCode}</span>
                          {person.phone ? ` · ${person.phone}` : ''}
                        </p>
                      </div>
                      <Pill tone="primary">Applied: {ROLE_LABELS[requested]}</Pill>
                    </div>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                      <Field label="Approve as" className="flex-1">
                        <SelectInput value={selected} onChange={(event) => setApprovalRole((current) => ({ ...current, [person.id]: event.target.value as StaffRole }))}>
                          {assignableRoles.map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </SelectInput>
                      </Field>
                      <div className="flex gap-2">
                        <Button disabled={busy} onClick={() => void approve(person)}>
                          <Check className="size-4" aria-hidden="true" /> Approve
                        </Button>
                        <Button variant="outline" disabled={busy} onClick={() => void setStatus(person, 'suspended', `${person.name} suspended`)}>
                          Decline
                        </Button>
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="team-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="team-title" className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">
            <Users className="size-5 text-primary" aria-hidden="true" /> Team
          </h2>
          <span className="font-mono text-xs text-muted-foreground">{everyoneElse.length} accounts</span>
        </div>

        {everyoneElse.length === 0 ? (
          <div className="mt-3">
            <EmptyState title="No active staff yet" description="Add the first team member with the button above." />
          </div>
        ) : (
          <ul className="mt-3 grid gap-2.5 md:grid-cols-2">
            {everyoneElse.map((person) => {
              const self = person.userId === session.user.id
              const manageable = canManage(person) && !self
              return (
                <li key={person.id}>
                  <Card className="flex h-full flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">
                          {person.name}
                          {self && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{person.email}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="font-mono">{person.staffCode}</span>
                          {person.phone && <span>{person.phone}</span>}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <Pill tone="neutral">{ROLE_SHORT_LABELS[person.role]}</Pill>
                        <Pill tone={person.status === 'active' ? 'accent' : 'danger'}>
                          {person.status === 'active' ? 'Active' : 'Suspended'}
                        </Pill>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1">
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        {person.hasPin ? 'PIN set' : 'No PIN'}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1">
                        <Nfc className="size-3.5" aria-hidden="true" />
                        {person.nfcUid ? <span className="font-mono">{person.nfcUid}</span> : 'No card'}
                      </span>
                    </div>

                    {manageable ? (
                      <div className="mt-auto flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => openEdit(person)}>
                          <Pencil className="size-3.5" aria-hidden="true" /> Edit
                        </Button>
                        {person.status === 'active' ? (
                          <Button size="sm" variant="danger" disabled={busy} onClick={() => void setStatus(person, 'suspended', `${person.name} suspended`)}>
                            <ShieldAlert className="size-3.5" aria-hidden="true" /> Suspend
                          </Button>
                        ) : (
                          <Button size="sm" disabled={busy} onClick={() => void setStatus(person, 'active', `${person.name} reactivated`)}>
                            <Check className="size-3.5" aria-hidden="true" /> Reactivate
                          </Button>
                        )}
                      </div>
                    ) : (
                      <p className="mt-auto text-xs text-muted-foreground">
                        {self
                          ? 'Use “Your sign-in” below to set your own PIN or card. Ask an admin to change your role.'
                          : 'Only an admin or director can change a management account.'}
                      </p>
                    )}
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="my-signin-title">
        <Card>
          <h2 id="my-signin-title" className="font-display text-xl font-semibold tracking-tight">
            Your sign-in
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Set a PIN for quick terminal sign-in, or register an NFC staff card. Staff code{' '}
            <span className="font-mono text-foreground">{me?.staffCode ?? '—'}</span> · {me?.hasPin ? 'PIN set' : 'No PIN yet'} ·{' '}
            {me?.nfcUid ? `card ${me.nfcUid}` : 'no card'}
          </p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <Field label="New PIN (4–6 digits)" className="flex-1">
                <TextInput
                  type="password"
                  inputMode="numeric"
                  value={myPin}
                  onChange={(event) => setMyPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  placeholder="••••"
                  className="font-mono tracking-[0.3em]"
                />
              </Field>
              <Button
                disabled={busy || !/^\d{4,6}$/.test(myPin)}
                onClick={() => void selfService('set_pin', { pin: myPin }, 'PIN updated')}
              >
                Save PIN
              </Button>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <Field label="NFC card UID" className="flex-1" hint="Tap the card on a compatible USB/PCSC reader or use your reader utility to copy its actual UID. Enter the UID exactly; this field does not scan cards by itself.">
                <TextInput
                  value={myNfc}
                  onChange={(event) => setMyNfc(event.target.value.toUpperCase())}
                  maxLength={32}
                  placeholder="04F1E2D3C4B5A6"
                  className="font-mono"
                />
              </Field>
              <Button disabled={busy || myNfc.trim().length < 4} onClick={() => void selfService('register_nfc', { uid: myNfc }, 'NFC card registered')}>
                Register card
              </Button>
              {me?.nfcUid && (
                <Button variant="outline" disabled={busy} onClick={() => void selfService('clear_nfc', {}, 'NFC card removed')}>
                  Remove
                </Button>
              )}
            </div>
          </div>
        </Card>
      </section>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a staff member"
        description="They can sign in straight away with this email, password, staff code and PIN."
        footer={
          <>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void addStaff()}>
              {busy ? 'Adding…' : 'Add staff'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Full name">
            <TextInput value={addName} onChange={(event) => setAddName(event.target.value)} maxLength={80} placeholder="Tola Balogun" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email">
              <TextInput type="email" value={addEmail} onChange={(event) => setAddEmail(event.target.value)} maxLength={160} placeholder="tola@idera.ng" />
            </Field>
            <Field label="Phone">
              <TextInput value={addPhone} onChange={(event) => setAddPhone(event.target.value)} maxLength={32} placeholder="0804 567 8901" />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Role">
              <SelectInput value={addRole} onChange={(event) => setAddRole(event.target.value as StaffRole)}>
                {assignableRoles.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="PIN">
              <TextInput
                type="password"
                inputMode="numeric"
                value={addPin}
                onChange={(event) => setAddPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
                placeholder="4–6 digits"
                className="font-mono"
              />
            </Field>
            <Field label="Password">
              <TextInput
                type="password"
                value={addPassword}
                onChange={(event) => setAddPassword(event.target.value)}
                maxLength={72}
                placeholder="8+ characters"
              />
            </Field>
          </div>
        </div>
      </Modal>

      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit ${editTarget.name}` : 'Edit staff'}
        description={editTarget ? `Staff code ${editTarget.staffCode} · ${editTarget.email}` : undefined}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button disabled={busy} onClick={() => void saveEdit()}>
              {busy ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        }
      >
        {editTarget && (
          <div className="space-y-3">
            <Field label="Full name">
              <TextInput value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={80} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Phone">
                <TextInput value={editPhone} onChange={(event) => setEditPhone(event.target.value)} maxLength={32} />
              </Field>
              <Field label="Role">
                <SelectInput value={editRole} onChange={(event) => setEditRole(event.target.value as StaffRole)}>
                  {assignableRoles.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Status">
                <SelectInput value={editStatus} onChange={(event) => setEditStatus(event.target.value as StaffStatus)}>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </SelectInput>
              </Field>
              <Field label="Reset PIN" hint="Leave blank to keep current">
                <TextInput
                  type="password"
                  inputMode="numeric"
                  value={editPin}
                  onChange={(event) => setEditPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  placeholder="4–6 digits"
                  className="font-mono"
                />
              </Field>
              <Field label="NFC card UID" hint="Blank removes the card">
                <TextInput value={editNfc} onChange={(event) => setEditNfc(event.target.value.toUpperCase())} maxLength={32} className="font-mono" />
              </Field>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
