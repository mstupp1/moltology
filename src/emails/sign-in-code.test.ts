import { describe, expect, it } from 'vitest'
import { SIGN_IN_CODE_MAIL, renderSignInCodeEmailHtml, renderSignInCodeEmailText } from './sign-in-code'

const input = { code: '482913', url: 'https://moltology.org/auth?email=a%40example.com#code=482913' }

describe('sign-in code email', () => {
  it('shows the code and a sign-in button in one email', async () => {
    const html = await renderSignInCodeEmailHtml(input)
    const document = new DOMParser().parseFromString(html, 'text/html')
    expect(document.querySelector('h1')?.textContent).toBe(SIGN_IN_CODE_MAIL.heading)
    expect(document.body.textContent).toContain('482913')
    const button = Array.from(document.querySelectorAll('a')).find((a) => a.textContent === SIGN_IN_CODE_MAIL.button)
    expect(button?.getAttribute('href')).toBe(input.url)
    expect(SIGN_IN_CODE_MAIL.subject(input.code)).toBe('482913 is your Moltology code')
  })

  it('has a plain-text version with the code and link', () => {
    const text = renderSignInCodeEmailText(input)
    expect(text).toContain('482913')
    expect(text).toContain(input.url)
  })
})
