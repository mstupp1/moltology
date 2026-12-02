import type { Page } from 'playwright-core'

/**
 * Signs a scripted test account in with its password. The sign-in screen has no
 * password box (members use an email code or Google), so this posts to the
 * Better Auth endpoint from inside the page: same origin, and the session
 * cookie lands in the browser context like a normal sign-in.
 */
export async function signInWithDevPassword(
  page: Page,
  baseUrl: string,
  credentials: { email: string; password: string },
): Promise<{ ok: boolean; status: number; user: { id?: string } | null }> {
  await page.goto(new URL('/auth', baseUrl).href, { waitUntil: 'domcontentloaded' })
  return page.evaluate(async ({ email, password }) => {
    const response = await fetch('/api/auth/sign-in/email', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    })
    const body = (await response.json().catch(() => null)) as { user?: { id?: string } } | null
    return { ok: response.ok, status: response.status, user: body?.user ?? null }
  }, credentials)
}
