import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { generateText } from 'ai'
import { buildSystemPrompt } from '../src/lib/ai/codex-prompt'
import { DEFAULT_ORACLE_MODEL_ID, getOracleGenerationOptions } from '../src/lib/ai/oracle-models'
import { buildOracleScriptureContext } from '../src/lib/ai/scripture-lookup'
import { validateInputGuardrails } from '../src/lib/ai/guardrails'

async function main() {
  const [command, folder, input] = process.argv.slice(2)
  if (!folder || !['ask', 'render'].includes(command)) {
    throw Error('Usage: npm run oracle:short -- ask tmp/episode "Question?" or render tmp/episode')
  }
  const dir = path.resolve(folder)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'reply.json')
  if (command === 'render') {
    const { render } = await import('./lib/oracle-short/render')
    return render(dir, JSON.parse(fs.readFileSync(file, 'utf8')))
  }
  if (fs.existsSync(file)) throw Error('Reply already saved. Reuse it or choose a new directory.')
  const { allowed, sanitizedText: question, reason } = validateInputGuardrails(input)
  if (!allowed || !question) throw Error(reason || 'Missing question')
  if (question.split(/\s+/).length > 13) throw Error('Keep the opening question under 14 words.')

  // The site's tool-free Oracle, without a member profile, saved turns or a chat write.
  const model = DEFAULT_ORACLE_MODEL_ID
  const result = await generateText({
    model,
    ...getOracleGenerationOptions(model),
    system: buildSystemPrompt() + buildOracleScriptureContext(question) +
      '\nFor the spoken mailbag, answer in 38 to 48 words of plain English. Open with one surprising deadpan visual joke about a very specific object in this situation. Be warm. Then demonstrate a small practical move with exact words the listener can borrow. Use four short sentences. Avoid abstract advice, colons and slogans. No greeting, headings, markdown, promotional copy or stage directions.',
    prompt: question,
    maxOutputTokens: 250,
    maxRetries: 0,
  })
  const answer = result.text.trim()
  if (!answer || result.finishReason !== 'stop') throw Error('Oracle did not finish the answer.')
  fs.writeFileSync(file, JSON.stringify({ question, answer, model }, null, 2), { flag: 'wx' })
  console.log(question, '\n', answer)
}

// The shared chat guardrails keep a rate-limit cleanup interval alive.
main().then(() => process.exit(0), error => {
  console.error(error.message)
  process.exit(1)
})
