import { getOraclePromptLengthError } from './prompt-limits'
import {
  createTextStreamResponse,
  isStepCount,
  streamText,
  toTextStream,
  type ToolSet,
} from 'ai'
import { extractAuthToken } from '../server/middleware'
import { verifyAuthJWT } from '../jwt'
import { validateInputGuardrails, checkRateLimit } from './guardrails'
import { buildSystemPrompt, DEFAULT_ORACLE_PERSONA } from './codex-prompt'
import { buildOracleScriptureContext } from './scripture-lookup'
import { buildOracleSkillContext, createOracleSkillTools, joinStepText, type OracleSkillPlan } from './oracle-skills-prompt'
import type { OracleSkill } from './oracle-skills-catalog'
import { resolveOracleSkillPlan } from '../server/oracle-skill-access'
import { loadOracleChatSettingsForChat } from '../server/oracle-chat-settings'
import { buildOracleChatSettingsContext } from './oracle-chat-settings-prompt'
import {
  cleanCustomInstructions,
  DEFAULT_ORACLE_PERSONALITY,
  personalityOf,
  type OracleChatSettings,
} from '../oracle-chat-settings'
import { ORACLE_SKILL_HEADER, type OracleSkillPart } from '../oracle-skills'
import { createCachedStarterResponse, lookupCachedStarterReply } from './oracle-starter-cache'
import { ORACLE_READS_HEADER, encodeReadsHeader, type OracleReadItem, type OracleReadsPart } from '../oracle-reads'
import {
  buildOraclePageContext,
  createOracleReadTools,
  ORACLE_MAX_READS_PER_REPLY,
  ORACLE_READ_TOOLS_PROMPT,
  parseOraclePage,
  type OracleContentSource,
  type OraclePageRef,
} from './oracle-read-tools'
import { oracleContentSource } from '../server/oracle-content-source'
import {
  saveAIMessage,
  createAIThread,
  summarizeThreadTitle,
  updateAIThreadTitle,
  getOwnedAIThread,
  getRecentAIThreadTurns,
  getOracleUsageSnapshot,
  reserveOracleChatUsage,
  releaseOracleChatUsage,
  finalizeOracleUsage,
} from './service'
import { getChatLimitMessage, isChatLimitError } from './chat-retention'
import { DEFAULT_ORACLE_MODEL_ID, getOracleGenerationOptions, getOracleThreadFallbackTitle } from './oracle-models'
import {
  decideOracleUsage,
  ORACLE_GUEST_MAX_HISTORY_CHARS,
  ORACLE_GUEST_MAX_HISTORY_MESSAGES,
  ORACLE_GUEST_MAX_OUTPUT_TOKENS,
  ORACLE_MAX_HISTORY_MESSAGES,
  ORACLE_MAX_OUTPUT_TOKENS,
} from './usage-limits'
import { releaseGuestOracleMessage, reserveGuestOracleMessage } from './guest-usage'
import {
  commitOracleTextStream,
  formatOracleUnavailableMessage,
  getLastUserText,
  ORACLE_THREAD_ID_HEADER,
  GUEST_ORACLE_LIMIT_MESSAGES,
  orderOracleModels,
  toModelMessages,
  type OracleChatMessageInput,
} from './oracle-chat'

function queueOracleUserMessagePersistence(params: {
  userId: string
  threadId: string
  userText: string
}) {
  void (async () => {
    try {
      await saveAIMessage({
        threadId: params.threadId,
        userId: params.userId,
        role: 'user',
        content: params.userText,
      })
    } catch (dbErr) {
      console.warn('[handleOracleChatRequest] DB thread/message logging warning:', dbErr)
    }
  })()
}

export const ORACLE_USAGE_UNAVAILABLE_MESSAGE = 'The Oracle is unavailable right now. Try again in a minute.'

export interface OracleChatRequestBody {
  messages?: OracleChatMessageInput[]
  userId?: string
  threadId?: string
  model?: string
  /** A skill the member turned on in the chat box. Ignored unless they can use it. */
  skillId?: string
  /** Path of the page open behind the chat, so "summarize this" can find it. */
  page?: string
}

/**
 * The Oracle's lookup tools for one reply: the site readers, plus the skill lookup when
 * the member owns skills to discover. Lookups come first; the last step only answers.
 */
export function buildOracleReplyTools(params: {
  source: OracleContentSource
  onRead: (item: OracleReadItem) => void
  skillTools?: { tools: ToolSet }
}) {
  const tools: ToolSet = {
    ...createOracleReadTools(params.source, { onRead: params.onRead }),
    ...(params.skillTools?.tools ?? {}),
  }
  // Up to ORACLE_MAX_READS_PER_REPLY lookup steps, then one step that only writes the answer.
  const answerStep = ORACLE_MAX_READS_PER_REPLY
  return {
    tools,
    stopWhen: isStepCount(answerStep + 1),
    prepareStep: ({ stepNumber }: { stepNumber: number }) =>
      stepNumber >= answerStep ? { activeTools: [] as string[] } : undefined,
  }
}

function readsParts(reads: OracleReadItem[]): OracleReadsPart[] {
  return reads.length ? [{ type: 'reads', items: reads }] : []
}

/**
 * Handles an Oracle chat POST: guest JSON, or authenticated token text stream.
 * Shared by the /api/chat route so logic stays testable without the router.
 */
export async function handleOracleChatRequest(request: Request): Promise<Response> {
  let body: OracleChatRequestBody
  try {
    body = (await request.json()) as OracleChatRequestBody
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  const messages = body.messages
  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ error: 'Messages array is required.' }, { status: 400 })
  }

  const token = extractAuthToken(request)
  let authUserId: string | undefined
  if (token) {
    const verification = await verifyAuthJWT(token)
    if (verification.valid && verification.payload) {
      authUserId = verification.payload.sub || (verification.payload as { id?: string }).id
    }
  }

  const userId = authUserId
  const lastMessage = messages[messages.length - 1]
  if (lastMessage?.role !== 'user') {
    return Response.json({ error: 'The last message must come from you.' }, { status: 400 })
  }
  const userText = getLastUserText(messages)

  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    '127.0.0.1'
  // Per-instance flood guard. The durable per-member limits are checked below.
  const rateLimit = checkRateLimit(userId || clientIp, 30, 60 * 1000)
  if (!rateLimit.success) {
    return Response.json(
      { error: 'Rate limit exceeded. Please wait a moment before sending more messages.' },
      { status: 429 }
    )
  }

  const guardrail = validateInputGuardrails(userText)
  if (!guardrail.allowed) {
    return Response.json(
      { error: guardrail.reason || 'Message blocked by safety filters.' },
      { status: 400 }
    )
  }

  const cachedStarter =
    !body.threadId && messages.length === 1 && !body.skillId
      ? lookupCachedStarterReply(userText)
      : null

  if (!userId) {
    const lengthError = getOraclePromptLengthError(userText, false)
    if (lengthError) return Response.json({ error: lengthError }, { status: 400 })
    if (cachedStarter) {
      return createCachedStarterResponse(cachedStarter.answer, { signal: request.signal })
    }
    return handleGuestOracleChat(messages, userText, clientIp, request.signal, parseOraclePage(body.page))
  }

  let prefetchedChatSettings: OracleChatSettings | null = null
  let hasPrefetchedChatSettings = false
  let prefetchedSkillPlan: OracleSkillPlan | null = null

  if (cachedStarter) {
    const [loadedSettings, loadedSkillPlan] = await Promise.all([
      loadOracleChatSettingsForChat(userId),
      cachedStarter.skillId ? resolveOracleSkillPlan(userId, null) : Promise.resolve(null),
    ])
    prefetchedChatSettings = loadedSettings
    hasPrefetchedChatSettings = true
    prefetchedSkillPlan = loadedSkillPlan

    const hasCustomSettings =
      personalityOf(loadedSettings) !== DEFAULT_ORACLE_PERSONALITY ||
      cleanCustomInstructions(loadedSettings?.customInstructions).length > 0

    if (!hasCustomSettings) {
      const activeThreadId = crypto.randomUUID()
      try {
        await createAIThread({
          id: activeThreadId,
          userId,
          title: cachedStarter.title,
          persona: 'oracle',
        })
      } catch (error) {
        if (isChatLimitError(error)) {
          return Response.json({ error: getChatLimitMessage() }, { status: 409 })
        }
        console.warn('[handleOracleChatRequest] Could not reserve new conversation:', error)
        return Response.json(
          { error: 'Could not start a new conversation right now. Please try again.' },
          { status: 503 },
        )
      }

      const matchedSkill = cachedStarter.skillId
        ? loadedSkillPlan?.discoverable.find((s) => s.id === cachedStarter.skillId) ?? null
        : null
      const assistantParts: OracleSkillPart[] = matchedSkill
        ? [{ type: 'skill', id: matchedSkill.id, name: matchedSkill.name, how: 'auto' }]
        : []
      const headers: Record<string, string> = {
        [ORACLE_THREAD_ID_HEADER]: activeThreadId,
      }
      if (matchedSkill) {
        headers[ORACLE_SKILL_HEADER] = matchedSkill.id
      }

      const userSaveTask = saveAIMessage({
        threadId: activeThreadId,
        userId,
        role: 'user',
        content: userText,
      }).catch((dbErr) => {
        console.warn('[handleOracleChatRequest] DB thread/message logging warning:', dbErr)
      })

      return createCachedStarterResponse(cachedStarter.answer, {
        headers,
        signal: request.signal,
        onComplete: async (emittedText) => {
          await userSaveTask
          if (!emittedText.trim()) return
          try {
            await saveAIMessage({
              threadId: activeThreadId,
              userId,
              role: 'assistant',
              content: emittedText,
              parts: assistantParts as unknown as Record<string, unknown>[],
            })
          } catch (dbErr) {
            console.warn('[handleOracleChatRequest] DB assistant response logging warning:', dbErr)
          }
        },
      })
    }
  }

  try {
    const snapshot = await getOracleUsageSnapshot(userId)
    const usage = decideOracleUsage(snapshot, snapshot.isPremium)
    if (!usage.allowed) {
      return Response.json(
        { error: usage.message, limit: usage.scope },
        { status: 429, headers: { 'Retry-After': String(usage.retryAfterSeconds) } }
      )
    }
  } catch (err) {
    // Without the usage table the rolling and per-minute limits cannot be enforced,
    // so the paid model call does not run.
    console.warn('[handleOracleChatRequest] Usage check unavailable:', err)
    return Response.json(
      { error: ORACLE_USAGE_UNAVAILABLE_MESSAGE },
      { status: 503, headers: { 'Retry-After': '30' } }
    )
  }

  let activeThreadId = body.threadId
  let isNewThread = !activeThreadId
  let storedTurns: OracleChatMessageInput[] = []
  if (activeThreadId) {
    // Read ownership and recent turns in parallel before queuing the new user message.
    const [owned, turns] = await Promise.all([
      getOwnedAIThread(userId, activeThreadId),
      getRecentAIThreadTurns(activeThreadId, ORACLE_MAX_HISTORY_MESSAGES).catch((err) => {
        console.warn('[handleOracleChatRequest] History read warning:', err)
        return [] as OracleChatMessageInput[]
      }),
    ])
    if (!owned) {
      return Response.json({ error: 'Thread not found.' }, { status: 403 })
    }
    storedTurns = turns
  } else {
    activeThreadId = crypto.randomUUID()
    isNewThread = true
  }
  const initialThreadTitle = getOracleThreadFallbackTitle(userText)

  let usageReservation: Awaited<ReturnType<typeof reserveOracleChatUsage>>
  try {
    usageReservation = await reserveOracleChatUsage(userId)
  } catch (err) {
    console.warn('[handleOracleChatRequest] Usage reservation unavailable:', err)
    return Response.json(
      { error: ORACLE_USAGE_UNAVAILABLE_MESSAGE },
      { status: 503, headers: { 'Retry-After': '30' } }
    )
  }
  if (!usageReservation.allowed) {
    return Response.json(
      { error: usageReservation.decision.message, limit: usageReservation.decision.scope },
      { status: 429, headers: { 'Retry-After': String(usageReservation.decision.retryAfterSeconds) } }
    )
  }
  const usageEventId = usageReservation.id
  const lengthError = getOraclePromptLengthError(userText, usageReservation.isPremium)
  if (lengthError) {
    await releaseOracleChatUsage(usageEventId)
    return Response.json({ error: lengthError }, { status: 400 })
  }

  let skillPlan: OracleSkillPlan
  let chatSettings: OracleChatSettings | null
  if (isNewThread) {
    try {
      const [, loadedSkillPlan, loadedChatSettings] = await Promise.all([
        createAIThread({
          id: activeThreadId,
          userId,
          title: initialThreadTitle,
          persona: 'oracle',
        }),
        prefetchedSkillPlan ?? resolveOracleSkillPlan(userId, typeof body.skillId === 'string' ? body.skillId : null),
        hasPrefetchedChatSettings ? prefetchedChatSettings : loadOracleChatSettingsForChat(userId),
      ])
      skillPlan = loadedSkillPlan
      chatSettings = loadedChatSettings
    } catch (error) {
      await releaseOracleChatUsage(usageEventId)
      if (isChatLimitError(error)) {
        return Response.json({ error: getChatLimitMessage() }, { status: 409 })
      }
      console.warn('[handleOracleChatRequest] Could not reserve new conversation:', error)
      return Response.json(
        { error: 'Could not start a new conversation right now. Please try again.' },
        { status: 503 },
      )
    }
  } else {
    ;[skillPlan, chatSettings] = await Promise.all([
      prefetchedSkillPlan ?? resolveOracleSkillPlan(userId, typeof body.skillId === 'string' ? body.skillId : null),
      hasPrefetchedChatSettings ? prefetchedChatSettings : loadOracleChatSettingsForChat(userId),
    ])
  }
  // Order: fixed prompt (plus the fixed site-reading guidance when tools are on), then the
  // member's preferences (same on every message, so the cached prefix holds), then the
  // per-message scripture lookup, then any skill playbook, then the page they have open.
  const fixedPrompt = buildSystemPrompt(DEFAULT_ORACLE_PERSONA)
  const memberContext = buildOracleChatSettingsContext(chatSettings)
    + buildOracleScriptureContext(
      userText,
      [...storedTurns].reverse().find((turn) => turn.role === 'user')?.content,
      [...storedTurns].reverse().find((turn) => turn.role === 'assistant')?.content,
    )
  const skillContext = buildOracleSkillContext(skillPlan)
  const plainPrompt = fixedPrompt + memberContext + (skillPlan.picked ? skillContext : '')
  const toolPrompt = fixedPrompt + ORACLE_READ_TOOLS_PROMPT + memberContext + skillContext
    + buildOraclePageContext(parseOraclePage(body.page))
  // History comes from saved messages, never the client, so a caller cannot forge
  // assistant turns. Only the new user turn is taken from the request. If the
  // previous reply is still being saved, it is missing from this one request.
  // Stored user turns are re-checked in case the input filter has tightened since.
  const payloadMessages = toModelMessages([
    ...storedTurns.filter(
      (m) => m.role !== 'user' || validateInputGuardrails(m.content || '').allowed,
    ),
    { role: 'user', content: userText },
  ])
  const accessTier = usageReservation.isPremium ? 'premium' : 'free'
  const candidateModels = orderOracleModels(body.model, undefined, accessTier)
  // Each model gets a try with the lookup tools, then one without them, so a model that
  // stumbles on tools still answers.
  const attempts = candidateModels.flatMap((model) => [
    { model, withTools: true },
    { model, withTools: false },
  ])
  let lastError: Error | null = null

  queueOracleUserMessagePersistence({ userId, threadId: activeThreadId, userText })

  // Name successful new conversations after the first reply, using the same
  // model and exact prompt prefix so provider prompt caching can reuse it.
  const titleAbortController = new AbortController()
  const abortTitle = () => titleAbortController.abort()
  request.signal.addEventListener('abort', abortTitle, { once: true })
  if (request.signal.aborted) abortTitle()
  let titleTask: Promise<string> | null = null
  const cleanUpTitle = () => {
    abortTitle()
    request.signal.removeEventListener('abort', abortTitle)
  }

  for (const { model: modelCandidate, withTools } of attempts) {
    const abortController = new AbortController()
    try {
      const threadIdForSave = activeThreadId
      let usedSkill: { skill: OracleSkill; how: OracleSkillPart['how'] } | null = skillPlan.picked
        ? { skill: skillPlan.picked, how: 'picked' }
        : null
      const reads: OracleReadItem[] = []
      const replyTools = withTools
        ? buildOracleReplyTools({
            source: oracleContentSource,
            onRead: (item) => { reads.push(item) },
            skillTools: createOracleSkillTools(skillPlan, { onUse: (skill) => { usedSkill = { skill, how: 'auto' } } }),
          })
        : undefined
      const systemPrompt = replyTools ? toolPrompt : plainPrompt
      const result = streamText({
        model: modelCandidate as any,
        ...getOracleGenerationOptions(modelCandidate),
        maxRetries: 0,
        system: systemPrompt,
        messages: payloadMessages,
        maxOutputTokens: ORACLE_MAX_OUTPUT_TOKENS,
        abortSignal: abortController.signal,
        ...(replyTools ?? {}),
        onFinish: async ({ text: finalStepText, steps, totalUsage }) => {
          // A skill lookup splits the reply into two steps; save everything the member saw.
          const text = joinStepText(steps, finalStepText)
          const skillParts: Array<OracleSkillPart | OracleReadsPart> = [
            ...(usedSkill
              ? [{ type: 'skill' as const, id: usedSkill.skill.id, name: usedSkill.skill.name, how: usedSkill.how }]
              : []),
            ...readsParts(reads),
          ]
          if (usageEventId) {
            void finalizeOracleUsage(usageEventId, {
              model: modelCandidate,
              inputTokens: totalUsage?.inputTokens,
              outputTokens: totalUsage?.outputTokens,
            })
          }
          if (!userId || !threadIdForSave) return
          try {
            if (text) {
              await saveAIMessage({
                threadId: threadIdForSave,
                userId,
                role: 'assistant',
                content: text,
                parts: skillParts as unknown as Record<string, unknown>[],
              })
            }
          } catch (dbErr) {
            console.warn('[handleOracleChatRequest] DB assistant response logging warning:', dbErr)
          }
          // Saving the assistant response and naming the thread are independent:
          // a transient message-save failure must not suppress the title.
          try {
            if (isNewThread && text && !titleAbortController.signal.aborted && !titleTask) {
              titleTask = summarizeThreadTitle(userText, modelCandidate, userId, titleAbortController.signal, {
                system: systemPrompt,
                messages: [...payloadMessages, { role: 'assistant', content: text }],
              })
            }
            const aiTitle = await titleTask
            if (!titleAbortController.signal.aborted && aiTitle && aiTitle !== initialThreadTitle) {
              await updateAIThreadTitle(threadIdForSave, aiTitle, userId, initialThreadTitle)
            }
          } catch (error) {
            console.warn('[handleOracleChatRequest] Title persistence warning:', error)
          }
        },
        onError: ({ error }) => {
          console.warn(
            `[Oracle Chat] Model candidate '${modelCandidate}' stream error:`,
            error instanceof Error ? error.message : error
          )
        },
      })

      // Do not commit until the first token arrives. streamText() returns immediately,
      // so an empty or hung model stream can fall through to the next allowed candidate.
      const committedStream = await commitOracleTextStream(
        toTextStream({ stream: result.stream }),
      )

      const headers: Record<string, string> = {}
      if (activeThreadId) {
        headers[ORACLE_THREAD_ID_HEADER] = activeThreadId
      }
      // A lookup runs before the first word, so by now the skill is known.
      const skillUsed = usedSkill as { skill: OracleSkill } | null
      if (skillUsed) headers[ORACLE_SKILL_HEADER] = skillUsed.skill.id
      // Lookups made before the first word; any later ones are saved with the message.
      if (reads.length) headers[ORACLE_READS_HEADER] = encodeReadsHeader(reads)

      const reader = committedStream.getReader()
      const responseStream = new ReadableStream({
        async pull(controller) {
          try {
            const next = await reader.read()
            if (next.done) {
              cleanUpTitle()
              reader.releaseLock()
              controller.close()
            } else {
              controller.enqueue(next.value)
            }
          } catch (error) {
            cleanUpTitle()
            abortController.abort()
            reader.releaseLock()
            await titleTask
            controller.error(error)
          }
        },
        async cancel(reason) {
          cleanUpTitle()
          abortController.abort()
          try {
            await reader.cancel(reason)
          } finally {
            await titleTask
          }
        },
      })
      return createTextStreamResponse({
        headers,
        stream: responseStream,
      })
    } catch (err: any) {
      abortController.abort()
      console.warn(`[Oracle Chat] Model candidate '${modelCandidate}' failed:`, err?.message)
      lastError = err instanceof Error ? err : new Error(err?.message || 'Model request failed.')
    }
  }

  cleanUpTitle()
  await titleTask
  return Response.json(
    {
      error: formatOracleUnavailableMessage(lastError),
      text: formatOracleUnavailableMessage(lastError),
      threadId: activeThreadId ?? null,
    },
    { status: 502 }
  )
}

/** A guest's limit or outage notice, shown in the chat as the Oracle's reply with the sign-up prompt. */
function guestNotice(text: string, limit?: string): Response {
  return Response.json({ text, threadId: null, isGuest: true, ...(limit ? { limit } : {}) })
}

/**
 * Signed-out chat: real answers from the free model, nothing saved, no titles.
 * History is the visitor's own recent turns from the request (they have no saved
 * thread), capped small, with user turns re-checked by the input filter.
 */
async function handleGuestOracleChat(
  messages: OracleChatMessageInput[],
  userText: string,
  clientIp: string,
  signal: AbortSignal,
  page: OraclePageRef | null = null,
): Promise<Response> {
  try {
    const allowance = await reserveGuestOracleMessage(clientIp)
    if (!allowance.allowed) {
      return guestNotice(GUEST_ORACLE_LIMIT_MESSAGES[allowance.scope], allowance.scope === 'visitor' ? 'guestDay' : 'guestAll')
    }
  } catch (err) {
    // Without the counter there is no cap on spend, so guests don't reach the model.
    console.warn('[handleGuestOracleChat] Guest allowance unavailable:', err)
    return guestNotice(GUEST_ORACLE_LIMIT_MESSAGES.unavailable)
  }

  const history = toModelMessages(
    messages
      .slice(0, -1)
      .filter((m) => m.role !== 'user' || validateInputGuardrails(m.content || m.text || '').allowed),
    ORACLE_GUEST_MAX_HISTORY_MESSAGES - 1,
    ORACLE_GUEST_MAX_HISTORY_CHARS,
  )
  const payloadMessages = toModelMessages(
    [...history, { role: 'user', content: userText }],
    ORACLE_GUEST_MAX_HISTORY_MESSAGES,
    ORACLE_GUEST_MAX_HISTORY_CHARS,
  )
  const lastAssistant = [...history].reverse().find((turn) => turn.role === 'assistant')?.content
  const lastUser = [...history].reverse().find((turn) => turn.role === 'user')?.content
  const fixedPrompt = buildSystemPrompt(DEFAULT_ORACLE_PERSONA)
  const scripture = buildOracleScriptureContext(userText, lastUser, lastAssistant)

  let lastError: Error | null = null
  // Public pages only, so guests can read too. A try with the lookup tools, then one
  // without them if the model stumbles on tools.
  for (const withTools of [true, false]) {
    const abortController = new AbortController()
    const abort = () => abortController.abort()
    signal.addEventListener('abort', abort, { once: true })
    const reads: OracleReadItem[] = []
    const replyTools = withTools
      ? buildOracleReplyTools({ source: oracleContentSource, onRead: (item) => { reads.push(item) } })
      : undefined
    try {
      const result = streamText({
        model: DEFAULT_ORACLE_MODEL_ID as any,
        ...getOracleGenerationOptions(DEFAULT_ORACLE_MODEL_ID),
        maxRetries: 0,
        system: replyTools
          ? fixedPrompt + ORACLE_READ_TOOLS_PROMPT + scripture + buildOraclePageContext(page)
          : fixedPrompt + scripture,
        messages: payloadMessages,
        maxOutputTokens: ORACLE_GUEST_MAX_OUTPUT_TOKENS,
        abortSignal: abortController.signal,
        ...(replyTools ?? {}),
        onError: ({ error }) => {
          console.warn('[Oracle Chat] Guest stream error:', error instanceof Error ? error.message : error)
        },
      })
      const stream = await commitOracleTextStream(toTextStream({ stream: result.stream }))
      const headers: Record<string, string> = {}
      if (reads.length) headers[ORACLE_READS_HEADER] = encodeReadsHeader(reads)
      return createTextStreamResponse({ headers, stream })
    } catch (err: any) {
      abortController.abort()
      signal.removeEventListener('abort', abort)
      console.warn(`[Oracle Chat] Guest reply failed${withTools ? ' with tools' : ''}:`, err?.message)
      lastError = err instanceof Error ? err : new Error(err?.message || 'Model request failed.')
      if (signal.aborted) break
    }
  }
  // The model never answered, so the visitor keeps today's message.
  await releaseGuestOracleMessage(clientIp)
  const message = formatOracleUnavailableMessage(lastError)
  return Response.json({ error: message, text: message, threadId: null }, { status: 502 })
}
