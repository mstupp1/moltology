/**
 * Search param parsers for auth, settings, and OAuth error routes.
 * Implemented without Zod so Zod v4 is not pulled into the root router bundle.
 */

export interface AuthSearch {
  mode?: 'login' | 'signup'
  redirect?: string
  error?: string
  invitedBy?: string
  /** Set by the sign-in code email button; the code itself rides in the #fragment. */
  email?: string
}

export interface SettingsSearch {
  error?: string
}

export interface OAuthErrorSearch {
  error?: string
  error_description?: string
}

const SIMPLE_EMAIL_RE = /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/

function asRecord(input: unknown): Record<string, unknown> {
  return input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export const authSearchSchema = {
  parse(input: unknown): AuthSearch {
    const raw = asRecord(input)
    const mode =
      raw.mode === undefined
        ? undefined
        : raw.mode === 'login' || raw.mode === 'signup'
          ? raw.mode
          : 'login'
    const redirect = optionalString(raw.redirect)
    const error = optionalString(raw.error)
    const invitedBy = typeof raw.invitedBy === 'string' && raw.invitedBy.length <= 100 ? raw.invitedBy : undefined
    const email =
      typeof raw.email === 'string' && raw.email.length <= 254 && SIMPLE_EMAIL_RE.test(raw.email)
        ? raw.email
        : undefined
    return {
      ...(mode !== undefined ? { mode } : {}),
      ...(redirect !== undefined ? { redirect } : {}),
      ...(error !== undefined ? { error } : {}),
      ...(invitedBy !== undefined ? { invitedBy } : {}),
      ...(email !== undefined ? { email } : {}),
    }
  },
}

export const settingsSearchSchema = {
  parse(input: unknown): SettingsSearch {
    const raw = asRecord(input)
    const error = optionalString(raw.error)
    return error !== undefined ? { error } : {}
  },
}

export const oauthErrorSearchSchema = {
  parse(input: unknown): OAuthErrorSearch {
    const raw = asRecord(input)
    const error = optionalString(raw.error)
    const error_description = optionalString(raw.error_description)
    return {
      ...(error !== undefined ? { error } : {}),
      ...(error_description !== undefined ? { error_description } : {}),
    }
  },
}
