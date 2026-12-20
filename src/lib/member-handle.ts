/**
 * Member designations (internal: usernames).
 *
 * `profiles.handle` is the chosen public name. `profiles.larvaId` stays the
 * unique unit label from PR 35. Forum / hub / profile chrome prefer handle,
 * then the member's larva unit. Never invent Ellis-style names from auth.
 */

import { formatDay, toDate, type DateInput } from './dates'
import { resolveMemberLarvaId } from './larva-id'

export const HANDLE_MIN_LENGTH = 3
export const HANDLE_MAX_LENGTH = 20
export const HANDLE_CHARSET = /^[A-Za-z0-9_]+$/

/** Exact reserved designations (case-insensitive). */
export const RESERVED_HANDLES = new Set([
  'moltology',
  'oracle',
  'admin',
  'root',
  'system',
  'administrator',
  'moderator',
  'official',
  'support',
  'staff',
  'security',
  'help',
  'superadmin',
  'super_admin',
  'synaptic',
  'carcinus',
  'guest',
  'anonymous',
  'everyone',
  'nobody',
  'null',
  'undefined',
  'owner',
  'founder',
  'synaptic_oracle',
  'high_ascendant',
  'the_order',
])

/** Stems that look like Order impersonation when followed by _ or digits. */
export const RESERVED_IMPERSONATION_STEMS = [
  'moltology',
  'oracle',
  'admin',
  'root',
  'system',
  'official',
  'moderator',
] as const

export type HandleValidationCode =
  | 'empty'
  | 'length'
  | 'charset'
  | 'space'
  | 'slash'
  | 'reserved'

export type ParsedMemberHandle =
  | { ok: true; handle: string }
  | { ok: false; code: HandleValidationCode; message: string }

export const HANDLE_MESSAGES: Record<HandleValidationCode, string> = {
  empty: 'Username is required.',
  length: 'Usernames must be 3 to 20 characters.',
  charset: 'Letters, numbers, and underscore only. No special characters.',
  space: 'Usernames cannot contain spaces.',
  slash: 'Usernames cannot contain slashes or special characters.',
  reserved: 'That username is reserved.',
}

export const HANDLE_TAKEN_MESSAGE = 'That username is already taken.'

export const HANDLE_CHANGE_COOLDOWN_DAYS = 30
export const HANDLE_CHANGE_COOLDOWN_MS = HANDLE_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000

export type HandleChangeCooldown =
  | { locked: false; nextChangeAt: null; daysRemaining: 0 }
  | { locked: true; nextChangeAt: Date; daysRemaining: number }

export function getHandleChangeCooldown(
  handleChangedAt: DateInput | null | undefined,
  now: Date = new Date(),
): HandleChangeCooldown {
  if (handleChangedAt == null) {
    return { locked: false, nextChangeAt: null, daysRemaining: 0 }
  }
  const changedAt = toDate(handleChangedAt)
  if (!changedAt) {
    return { locked: false, nextChangeAt: null, daysRemaining: 0 }
  }
  const nextChangeAt = new Date(changedAt.getTime() + HANDLE_CHANGE_COOLDOWN_MS)
  const remainingMs = nextChangeAt.getTime() - now.getTime()
  if (remainingMs <= 0) {
    return { locked: false, nextChangeAt: null, daysRemaining: 0 }
  }
  return {
    locked: true,
    nextChangeAt,
    daysRemaining: Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000))),
  }
}

export function formatHandleCooldownError(nextChangeAt: Date, timeZone: string = 'UTC'): string {
  const day = formatDay(nextChangeAt, timeZone)
  if (!day) {
    return `You can change your username once every ${HANDLE_CHANGE_COOLDOWN_DAYS} days.`
  }
  return `You can change your username once every ${HANDLE_CHANGE_COOLDOWN_DAYS} days. Try again on ${day}.`
}

export function normalizeHandleForCompare(value: string): string {
  return value.trim().toLowerCase()
}

export function isReservedHandle(value: string): boolean {
  const normalized = normalizeHandleForCompare(value)
  if (!normalized) return false
  if (RESERVED_HANDLES.has(normalized)) return true
  return RESERVED_IMPERSONATION_STEMS.some((stem) => {
    if (normalized === stem) return true
    if (normalized.startsWith(`${stem}_`)) return true
    return new RegExp(`^${stem}\\d+$`).test(normalized)
  })
}

/**
 * Validate a raw designation. Rejects rather than silently coercing.
 * Leading and trailing whitespace is ignored as form hygiene; internal
 * spaces, slashes, and other marks fail out loud.
 */
export function parseMemberHandle(raw: unknown): ParsedMemberHandle {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'empty', message: HANDLE_MESSAGES.empty }
  }

  if (/\/\//.test(raw) || raw.includes('/')) {
    return { ok: false, code: 'slash', message: HANDLE_MESSAGES.slash }
  }

  if (/\s/.test(raw)) {
    return { ok: false, code: 'space', message: HANDLE_MESSAGES.space }
  }

  const handle = raw.trim()
  if (!handle) {
    return { ok: false, code: 'empty', message: HANDLE_MESSAGES.empty }
  }

  if (handle.length < HANDLE_MIN_LENGTH || handle.length > HANDLE_MAX_LENGTH) {
    return { ok: false, code: 'length', message: HANDLE_MESSAGES.length }
  }

  if (!HANDLE_CHARSET.test(handle)) {
    return { ok: false, code: 'charset', message: HANDLE_MESSAGES.charset }
  }

  if (isReservedHandle(handle)) {
    return { ok: false, code: 'reserved', message: HANDLE_MESSAGES.reserved }
  }

  return { ok: true, handle }
}

export function isUniqueViolation(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code
  const message = String((error as { message?: string } | null)?.message || error || '')
  return (
    code === '23505' ||
    message.includes('profiles_handle_lower_uidx') ||
    /duplicate key/i.test(message)
  )
}

export function resolveMemberPublicName(input: {
  userId?: string | null
  handle?: string | null
  larvaId?: string | null
}): string {
  const handle = input.handle?.trim()
  if (handle) return handle
  return resolveMemberLarvaId(input.userId, input.larvaId)
}

/** Neon Auth / profile ids are UUID strings. Handles are 3–20 `[A-Za-z0-9_]`. */
export const MEMBER_PROFILE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isMemberProfileUuid(value: string): boolean {
  return MEMBER_PROFILE_UUID_RE.test(value.trim())
}

/**
 * Canonical `/member/$profileId` param: stored designation when claimed,
 * otherwise the member id. Never invents a handle.
 */
export function resolveMemberPublicParam(input: {
  id: string
  handle?: string | null
}): string {
  const handle = input.handle?.trim()
  return handle || input.id
}

export function memberDossierLocation(input: {
  id: string
  handle?: string | null
}): { to: '/member/$profileId'; params: { profileId: string } } {
  return {
    to: '/member/$profileId',
    params: { profileId: resolveMemberPublicParam(input) },
  }
}

/**
 * Prefer an exact id match, then a case-insensitive designation match.
 * Callers should query `id = key OR lower(handle) = lower(key)`.
 */
export function pickProfileForRouteKey<T extends { id: string; handle?: string | null }>(
  routeKey: string,
  rows: T[],
): T | null {
  const trimmed = routeKey.trim()
  if (!trimmed) return null
  const byId = rows.find((row) => row.id === trimmed)
  if (byId) return byId
  const normalized = normalizeHandleForCompare(trimmed)
  if (!normalized) return null
  return (
    rows.find((row) => row.handle && normalizeHandleForCompare(row.handle) === normalized) ?? null
  )
}

/**
 * When a designation is claimed, any other URL key (uuid, other id, or
 * different casing) redirects to the stored spelling.
 */
export function resolveMemberDossierRedirect(
  routeKey: string,
  member: { id: string; handle?: string | null },
): string | null {
  const canonical = resolveMemberPublicParam(member)
  return routeKey.trim() === canonical ? null : canonical
}
