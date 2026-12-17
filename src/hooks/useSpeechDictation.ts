import { useCallback, useEffect, useRef, useState } from 'react'

/** Minimal shape of the Web Speech API recognizer (Chrome, Edge and Safari ship it). */
interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: any) => void) | null
  onerror: ((event: any) => void) | null
  onend: (() => void) | null
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as any
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as SpeechRecognitionCtor | null
}

/** Joins dictated speech onto whatever was already typed. */
export function appendTranscript(base: string, transcript: string): string {
  const spoken = transcript.trim()
  if (!spoken) return base
  if (!base.trim()) return spoken
  const separator = /\s$/.test(base) ? '' : ' '
  return `${base}${separator}${spoken}`
}

export type DictationError = 'not-allowed' | 'no-speech' | 'other'

export function classifyDictationError(code: string | undefined): DictationError {
  if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
    return 'not-allowed'
  }
  if (code === 'no-speech') return 'no-speech'
  return 'other'
}

export interface UseSpeechDictationOptions {
  /** Text in the box when dictation starts. Speech is appended to it. */
  getBaseText: () => string
  onText: (text: string) => void
  onError?: (error: DictationError) => void
}

// iOS browsers use the native recognizer's own mic capture. Opening a second
// stream for the waveform can interfere with that capture.
const isAppleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

interface DictationSession {
  recognition: SpeechRecognitionLike
  base: string
  transcript: string
  finish: (error?: DictationError) => void
  timer?: ReturnType<typeof setTimeout>
  onComplete?: (text: string) => void
}

/**
 * Browser speech-to-text for the Oracle prompt box. `isSupported` stays false during SSR
 * and in browsers without the Web Speech API (Firefox), so the mic button is hidden there.
 */
export function useSpeechDictation({ getBaseText, onText, onError }: UseSpeechDictationOptions) {
  const [isSupported, setIsSupported] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [isFinishing, setIsFinishing] = useState(false)
  const [canShowWaveform, setCanShowWaveform] = useState(false)
  const sessionRef = useRef<DictationSession | null>(null)
  const callbacksRef = useRef({ getBaseText, onText, onError })
  callbacksRef.current = { getBaseText, onText, onError }

  useEffect(() => {
    setIsSupported(Boolean(getSpeechRecognitionCtor()))
    setCanShowWaveform(!isAppleMobile())
    return () => {
      const session = sessionRef.current
      sessionRef.current = null
      clearTimeout(session?.timer)
      session?.recognition.abort()
    }
  }, [])

  const stop = useCallback((onComplete?: (text: string) => void) => {
    const session = sessionRef.current
    if (!session || session.timer !== undefined) return

    session.onComplete = onComplete
    setIsFinishing(true)
    session.timer = setTimeout(() => {
      session.finish(session.transcript ? 'other' : 'no-speech')
      session.recognition.abort()
    }, 4000)
    try {
      session.recognition.stop()
    } catch {
      session.finish('other')
    }
  }, [])

  const cancel = useCallback(() => {
    const session = sessionRef.current
    if (!session) return
    sessionRef.current = null
    clearTimeout(session.timer)
    setIsListening(false)
    setIsFinishing(false)
    callbacksRef.current.onText(session.base)
    session.recognition.abort()
  }, [])

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor()
    if (!Ctor || sessionRef.current) return

    const recognition = new Ctor()
    recognition.lang = navigator.language || 'en-US'
    recognition.continuous = !isAppleMobile()
    recognition.interimResults = true

    const base = callbacksRef.current.getBaseText()
    const session: DictationSession = {
      recognition,
      base,
      transcript: '',
      finish(error) {
        if (sessionRef.current !== session) return
        sessionRef.current = null
        clearTimeout(session.timer)
        setIsListening(false)
        setIsFinishing(false)
        if (error || !session.transcript) {
          callbacksRef.current.onError?.(error ?? 'no-speech')
        } else {
          session.onComplete?.(appendTranscript(base, session.transcript))
        }
      },
    }

    recognition.onresult = (event: any) => {
      if (sessionRef.current !== session) return
      let transcript = ''
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i][0]?.transcript ?? ''
      }
      if (!transcript.trim()) return
      session.transcript = transcript
      callbacksRef.current.onText(appendTranscript(base, transcript))
    }
    recognition.onerror = (event: any) => session.finish(classifyDictationError(event?.error))
    recognition.onend = () => session.finish()

    sessionRef.current = session
    setIsListening(true)
    try {
      recognition.start()
    } catch {
      session.finish('other')
    }
  }, [])

  return { isSupported, isListening, isFinishing, canShowWaveform, start, stop, cancel }
}
