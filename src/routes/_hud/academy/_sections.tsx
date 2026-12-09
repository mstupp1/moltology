import { Outlet, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_hud/academy/_sections')({
  component: Outlet,
})
