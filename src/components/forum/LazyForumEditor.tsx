import React, { Suspense, forwardRef, lazy } from 'react'
import type { ForumEditorHandle, ForumEditorProps } from '@/components/forum/ForumEditor'

export type { ForumEditorHandle, ForumEditorProps }

const LazyForumEditorImpl = lazy(() =>
  import('@/components/forum/ForumEditor').then((m) => ({ default: m.ForumEditor }))
)

const FALLBACK_SIZE_CLASS: Record<NonNullable<ForumEditorProps['size']>, string> = {
  compact: 'min-h-[112px]',
  default: 'min-h-[150px]',
  tall: 'min-h-[200px]',
}

/** Lazy boundary keeping TipTap/ProseMirror out of read-only forum views until a composer mounts. */
export const LazyForumEditor = forwardRef<ForumEditorHandle, ForumEditorProps>(function LazyForumEditor(props, ref) {
  const sizeClass = FALLBACK_SIZE_CLASS[props.size ?? 'default']
  return (
    <Suspense
      fallback={
        <div
          aria-hidden="true"
          className={`w-full rounded-control border border-line bg-surface-2 animate-pulse ${sizeClass} ${props.className ?? ''}`}
        />
      }
    >
      <LazyForumEditorImpl ref={ref} {...props} />
    </Suspense>
  )
})
