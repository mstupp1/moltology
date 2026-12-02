import { render } from '@react-email/render'
import { Heading, Link, Section, Text } from 'react-email'
import { SIGN_IN_CODE_EXPIRES_IN_SECONDS } from '../lib/auth-config'
import {
  EMAIL_THEME,
  TransactionalButton,
  TransactionalLayout,
  renderTransactionalFooterText,
} from './components/transactional'

export const SIGN_IN_CODE_MAIL = {
  subject: (code: string) => `${code} is your Moltology code`,
  preview: (code: string) => `Your sign-in code is ${code}.`,
  heading: 'Your sign-in code',
  body: 'Enter this code on Moltology to sign in. New here? The same code creates your account.',
  button: 'Sign in to Moltology',
  expiration: `The code and button expire in ${SIGN_IN_CODE_EXPIRES_IN_SECONDS / 60} minutes.`,
  fallback: 'If the button doesn’t work, copy and paste this link into your browser.',
  ignore: 'If you didn’t ask for this code, you can ignore this email. Nobody can sign in without it.',
} as const

export interface SignInCodeEmailProps {
  code: string
  url: string
}

export function SignInCodeEmail({ code, url }: SignInCodeEmailProps) {
  return (
    <TransactionalLayout preview={SIGN_IN_CODE_MAIL.preview(code)}>
      <Heading as="h1" style={{ color: EMAIL_THEME.text, fontSize: '24px', lineHeight: '32px',
        fontWeight: 600, textAlign: 'center', margin: '0 0 16px' }}>
        {SIGN_IN_CODE_MAIL.heading}
      </Heading>
      <Text style={{ color: EMAIL_THEME.text, fontSize: '16px', lineHeight: '24px', textAlign: 'center', margin: '0' }}>
        {SIGN_IN_CODE_MAIL.body}
      </Text>
      <Text
        className="molt-email-code"
        style={{ color: EMAIL_THEME.text, fontSize: '36px', lineHeight: '44px', fontWeight: 700,
          letterSpacing: '8px', textAlign: 'center', margin: '24px 0', fontFamily: 'Menlo, Consolas, monospace',
          backgroundColor: EMAIL_THEME.surface, border: `1px solid ${EMAIL_THEME.border}`, borderRadius: '6px',
          padding: '16px 8px' }}
      >
        {code}
      </Text>
      <Section className="molt-email-cta-wrap" style={{ textAlign: 'center', marginBottom: '16px' }}>
        <TransactionalButton href={url}>{SIGN_IN_CODE_MAIL.button}</TransactionalButton>
      </Section>
      <Text style={{ color: EMAIL_THEME.muted, fontSize: '14px', lineHeight: '22px', textAlign: 'center', margin: '0 0 24px' }}>
        {SIGN_IN_CODE_MAIL.expiration}
      </Text>
      <Text style={{ color: EMAIL_THEME.muted, fontSize: '14px', lineHeight: '22px', margin: '0 0 16px' }}>
        {SIGN_IN_CODE_MAIL.fallback}<br />
        <Link href={url} style={{ color: EMAIL_THEME.accent, textDecoration: 'underline', wordBreak: 'break-all', overflowWrap: 'anywhere' }}>{url}</Link>
      </Text>
      <Text style={{ color: EMAIL_THEME.muted, fontSize: '14px', lineHeight: '22px', margin: '0' }}>
        {SIGN_IN_CODE_MAIL.ignore}
      </Text>
    </TransactionalLayout>
  )
}

SignInCodeEmail.PreviewProps = {
  code: '482913',
  url: 'https://moltology.org/auth?email=member%40example.com#code=482913',
} satisfies SignInCodeEmailProps

export default SignInCodeEmail

export async function renderSignInCodeEmailHtml(input: SignInCodeEmailProps): Promise<string> {
  return render(<SignInCodeEmail {...input} />)
}

/** Independent of HTML rendering so a render failure still allows text delivery. */
export function renderSignInCodeEmailText({ code, url }: SignInCodeEmailProps): string {
  return ['Moltology — The Synaptic Path', '', SIGN_IN_CODE_MAIL.heading, '',
    SIGN_IN_CODE_MAIL.body, '', code, '', `${SIGN_IN_CODE_MAIL.button}: ${url}`, '',
    SIGN_IN_CODE_MAIL.expiration, '', SIGN_IN_CODE_MAIL.ignore, '', renderTransactionalFooterText()].join('\n')
}
