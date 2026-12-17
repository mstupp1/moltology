import React from 'react'
import { cn } from '@/lib/utils'

export interface ConversationProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode
}

export const Conversation = React.forwardRef<HTMLDivElement, ConversationProps>(
  ({ children, className = '', ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'flex flex-col flex-1 overflow-y-auto px-4 py-3 sm:px-6 sm:py-4 font-sans text-sm bg-transparent select-text',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    )
  }
)
Conversation.displayName = 'Conversation'

export const ConversationContent: React.FC<ConversationProps> = ({ children, className = '', ...props }) => {
  return (
    <div className={cn('space-y-4 sm:space-y-5 w-full max-w-2xl mx-auto shrink-0', className)} {...props}>
      {children}
    </div>
  )
}
