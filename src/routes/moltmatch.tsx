import { createFileRoute, redirect } from '@tanstack/react-router'

// Shortcut route for Moltmatch discovery inside /profile.
export const Route = createFileRoute('/moltmatch')({
  beforeLoad: () => {
    throw redirect({
      to: '/profile',
      search: { tab: 'moltmatch' },
      replace: true,
    })
  },
})
