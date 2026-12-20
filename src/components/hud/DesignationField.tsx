import React, { useMemo } from 'react'
import { AtSign } from 'lucide-react'
import { HudInput } from '@/components/ui'
import { parseMemberHandle } from '@/lib/member-handle'

export interface DesignationFieldProps {
  value: string
  onChange: (value: string) => void
  id?: string
  disabled?: boolean
  showLiveHint?: boolean
  hint?: React.ReactNode
}

export function DesignationField({
  value,
  onChange,
  id = 'member-designation',
  disabled = false,
  showLiveHint = true,
  hint: hintOverride,
}: DesignationFieldProps) {
  const parsed = useMemo(() => (value ? parseMemberHandle(value) : null), [value])
  const hasOverride = hintOverride !== undefined
  const hint = hasOverride
    ? hintOverride
    : !showLiveHint || !value
      ? 'Letters, numbers, and underscores (3 to 20 characters).'
      : parsed?.ok
        ? 'Username format is valid.'
        : parsed?.message
  const isInvalid = !hasOverride && Boolean(value && parsed && !parsed.ok)

  return (
    <div className="space-y-1.5">
      <HudInput
        id={id}
        label="Username"
        type="text"
        autoComplete="username"
        required
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="your_username"
        aria-invalid={isInvalid}
        aria-describedby={`${id}-hint`}
        startIcon={<AtSign className="w-4 h-4 text-cyan-glow" />}
      />
      <p
        id={`${id}-hint`}
        className={`text-2xs font-sans leading-snug ${
          isInvalid ? 'text-crimson-text' : 'text-ink-muted'
        }`}
      >
        {hint}
      </p>
    </div>
  )
}
