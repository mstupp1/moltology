import {
  EMAIL_VERIFICATION_MAIL,
  renderEmailVerificationEmailHtml,
  renderEmailVerificationEmailText,
} from '../../emails/email-verification'
import { env } from '../../env'
import {
  SIGN_IN_CODE_MAIL,
  renderSignInCodeEmailHtml,
  renderSignInCodeEmailText,
} from '../../emails/sign-in-code'
import { WELCOME_MAIL, renderWelcomeEmailHtml, renderWelcomeEmailText } from '../../emails/welcome'
import {
  SUPPORT_INBOX,
  supportTicketCategoryLabel,
  supportTicketUrgencyLabel,
} from '../support-tickets'
import { contactTopicLabel } from '../contact-form'

export const RESEND_EMAILS_URL = 'https://api.resend.com/emails'

export const DEFAULT_SUPPORT_FROM = 'Moltology <noreply@moltology.org>'

export interface SupportTicketMailInput {
  ticketId: string
  memberId: string
  handle: string | null
  memberEmail?: string | null
  subject: string
  body: string
  category: string
  urgency: string
  /** Ignored. Recipient is always SUPPORT_INBOX. */
  to?: string
  recipient?: string
}

export interface SupportTicketMailResult {
  sent: boolean
  skipped?: boolean
  error?: string
}

export interface TransactionalMailInput {
  to: string
  subject: string
  text: string
  idempotencyKey?: string
  html?: string
  replyTo?: string
}

export type TransactionalMailResult = SupportTicketMailResult

export interface EmailVerificationMailInput {
  to: string
  url: string
}

export function renderSupportTicketEmailText(input: SupportTicketMailInput): string {
  const handle = input.handle?.trim() || '(unclaimed)'
  const memberEmail = input.memberEmail?.trim() || '(not on session)'
  return [
    'Support ticket received',
    '',
    `Ticket: ${input.ticketId}`,
    `Member id: ${input.memberId}`,
    `Handle: ${handle}`,
    `Member email: ${memberEmail}`,
    `Topic: ${supportTicketCategoryLabel(input.category)}`,
    `Priority: ${supportTicketUrgencyLabel(input.urgency)}`,
    '',
    `Subject: ${input.subject}`,
    '',
    input.body,
  ].join('\n')
}

export function renderEmailVerificationText(input: EmailVerificationMailInput): string {
  return renderEmailVerificationEmailText(input.url)
}

export async function renderEmailVerificationHtml(
  input: EmailVerificationMailInput,
): Promise<string> {
  return renderEmailVerificationEmailHtml(input.url)
}

function resolveResendApiKey(): string | undefined {
  if (process.env.RESEND_API_KEY !== undefined) {
    return process.env.RESEND_API_KEY || undefined
  }
  return env.RESEND_API_KEY || undefined
}

function resolveFromAddress(): string {
  if (process.env.RESEND_FROM_EMAIL !== undefined) {
    return process.env.RESEND_FROM_EMAIL || DEFAULT_SUPPORT_FROM
  }
  return env.RESEND_FROM_EMAIL || DEFAULT_SUPPORT_FROM
}

/**
 * Low-level Resend send. Used by support tickets and transactional auth mail.
 * Missing API key skips without throwing.
 */
export async function sendTransactionalEmail(
  input: TransactionalMailInput,
): Promise<TransactionalMailResult> {
  const apiKey = resolveResendApiKey()
  if (!apiKey) {
    console.warn('[mail] RESEND_API_KEY missing; email skipped.')
    return { sent: false, skipped: true, error: 'missing-api-key' }
  }

  const payload: Record<string, unknown> = {
    from: resolveFromAddress(),
    to: [input.to],
    subject: input.subject,
    text: input.text,
  }
  if (input.html) payload.html = input.html
  if (input.replyTo) payload.reply_to = input.replyTo

  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 8000)
    const response = await fetch(RESEND_EMAILS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(input.idempotencyKey ? { 'Idempotency-Key': input.idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
    clearTimeout(timeoutId)

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      console.error('[mail] Resend rejected email:', response.status, detail)
      return { sent: false, error: `http-${response.status}` }
    }

    return { sent: true }
  } catch (error: unknown) {
    const name = error instanceof Error ? error.name : ''
    if (name === 'AbortError') {
      console.error('[mail] Resend timed out sending email.')
      return { sent: false, error: 'timeout' }
    }
    console.error('[mail] Failed to send email:', error)
    return { sent: false, error: 'network' }
  }
}

/** "[Urgent] Billing: Charged twice for MAX". Normal priority leaves the tag off. */
export function supportTicketEmailSubject(input: Pick<SupportTicketMailInput, 'category' | 'urgency' | 'subject'>): string {
  const urgency = supportTicketUrgencyLabel(input.urgency)
  const tag = urgency === 'Normal' ? '' : `[${urgency}] `
  return `${tag}${supportTicketCategoryLabel(input.category)}: ${input.subject}`
}

/**
 * Sends the intake notification to support@moltology.org only.
 * Form-chosen `to` / `recipient` values are discarded.
 */
export async function sendSupportTicketEmail(
  input: SupportTicketMailInput,
): Promise<SupportTicketMailResult> {
  return sendTransactionalEmail({
    to: SUPPORT_INBOX,
    subject: supportTicketEmailSubject(input),
    text: renderSupportTicketEmailText(input),
    replyTo: input.memberEmail?.trim() || undefined,
  })
}

export interface ContactFormMailInput {
  name: string
  email: string
  topic: string
  message: string
}

export function renderContactFormEmailText(input: ContactFormMailInput): string {
  return [
    'Contact form message (moltology.org/org)',
    '',
    `Name: ${input.name}`,
    `Email: ${input.email}`,
    `Topic: ${contactTopicLabel(input.topic)}`,
    '',
    input.message,
  ].join('\n')
}

/**
 * Sends a public /org contact form message to support@moltology.org, with
 * reply-to set to the sender so a reply goes straight back to them.
 */
export async function sendContactFormEmail(
  input: ContactFormMailInput,
): Promise<TransactionalMailResult> {
  return sendTransactionalEmail({
    to: SUPPORT_INBOX,
    subject: `[Contact] ${contactTopicLabel(input.topic)}: ${input.name}`,
    text: renderContactFormEmailText(input),
    replyTo: input.email,
  })
}

/**
 * Transactional email-verification message for Better Auth.
 * HTML render failures fall back to plain text so Resend still receives a send.
 * Delivery failures are returned to the caller; auth-server throws when unsent.
 */
export async function sendEmailVerificationEmail(
  input: EmailVerificationMailInput,
): Promise<TransactionalMailResult> {
  console.info('[mail] verification send', { hasResendKey: Boolean(resolveResendApiKey()) })

  let html: string | undefined
  try {
    html = await renderEmailVerificationHtml(input)
  } catch (error) {
    console.error('[mail] Failed to render verification email HTML; sending text only.', error)
  }

  return sendTransactionalEmail({
    to: input.to,
    subject: EMAIL_VERIFICATION_MAIL.subject,
    text: renderEmailVerificationText(input),
    html,
    replyTo: SUPPORT_INBOX,
  })
}

export interface SignInCodeMailInput {
  to: string
  code: string
  url: string
}

/** Email sign-in code (Better Auth emailOTP). One email holds the code and a button link. */
export async function sendSignInCodeEmail(input: SignInCodeMailInput): Promise<TransactionalMailResult> {
  let html: string | undefined
  try {
    html = await renderSignInCodeEmailHtml({ code: input.code, url: input.url })
  } catch (error) {
    console.error('[mail] Failed to render sign-in code email HTML; sending text only.', error)
  }
  return sendTransactionalEmail({
    to: input.to,
    subject: SIGN_IN_CODE_MAIL.subject(input.code),
    text: renderSignInCodeEmailText({ code: input.code, url: input.url }),
    html,
    replyTo: SUPPORT_INBOX,
  })
}

export interface WelcomeMailInput {
  userId: string
  to: string
}

/** One attempt; Resend deduplicates the same per-user request for 24 hours. */
export async function sendWelcomeEmail(input: WelcomeMailInput): Promise<TransactionalMailResult> {
  let html: string | undefined
  try {
    html = await renderWelcomeEmailHtml()
  } catch {
    console.warn('[mail] Failed to render welcome email HTML; sending text only.')
  }
  return sendTransactionalEmail({
    to: input.to,
    subject: WELCOME_MAIL.subject,
    text: renderWelcomeEmailText(),
    html,
    replyTo: SUPPORT_INBOX,
    idempotencyKey: `welcome-user/${input.userId}`,
  })
}
