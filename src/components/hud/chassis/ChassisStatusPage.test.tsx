import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ChassisStatusPage } from './ChassisStatusPage'
import { ToastProvider } from '@/components/ui/ToastProvider'
import { getChassisLoadoutFn, saveCharacterFn } from '@/lib/server/api'
import {
  clearChassisLoadoutCache,
  setCachedChassisLoadout,
  type ChassisLoadoutPayload,
} from '@/lib/chassis-loadout'
import {
  ALL_EQUIPMENT_CATALOG,
  STARTER_EQUIPMENT_CATALOG_IDS,
  STARTER_EQUIPPED_SLOTS,
} from '@/lib/equipment-seed-data'
const authState = vi.hoisted(() => ({ value: { userId: 'user-1' } as Record<string, unknown> }))
vi.mock('@/hooks/useAuthSession', () => ({ useAuthSession: () => authState.value }))
vi.mock('@/components/AuthModal', () => ({
  AuthModal: ({ isOpen, subtitle }: { isOpen: boolean; subtitle?: string }) =>
    isOpen ? <div role="dialog">{subtitle}</div> : null,
}))
vi.mock('@/lib/jwt', () => ({ getAuthJWTToken: vi.fn().mockResolvedValue('token') }))
vi.mock('@/lib/server/api', () => ({ getChassisLoadoutFn: vi.fn(), saveCharacterFn: vi.fn() }))
vi.mock('@/hooks/useHudPersist', () => ({
  useHudPersist: () => ({ begin: vi.fn(), end: vi.fn() }),
}))
vi.mock('../avatar/AvatarCreatorPreview', () => ({
  AvatarCreatorPreview: ({ config }: any) => (
    <div data-testid="preview" data-config={JSON.stringify(config)} />
  ),
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}))
vi.mock('../avatar/AvatarCreatorPanel', () => ({
  AvatarCreatorPanel: ({ value, onChange }: any) => (
    <button onClick={() => onChange({ ...value, race: 'crab' })}>Become crab</button>
  ),
}))
const payload: ChassisLoadoutPayload = {
  catalog: ALL_EQUIPMENT_CATALOG,
  items: STARTER_EQUIPMENT_CATALOG_IDS.map((id, i) => ({
    id: `b1000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    catalogItemId: id,
    equippedSlot: i < 7 ? STARTER_EQUIPPED_SLOTS[i] : null,
    vaultIndex: i < 7 ? null : i - 7,
  })),
  vaultSize: 20,
  totals: { shellHardness: 0, pincerTorque: 0, neuralLatency: 0, ecdysisDiscipline: 0, depthTolerance: 0 },
  config: { style: 'critters', seed: 'saved', race: 'lobster' },
  appearanceRevision: 4,
}
const preview = () => JSON.parse(screen.getByTestId('preview').getAttribute('data-config')!)
async function mount() {
  render(
    <ToastProvider>
      <ChassisStatusPage />
    </ToastProvider>,
  )
  await screen.findByTestId('preview')
}
function choose(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `${name}, Head` }))
}
describe('unified character workspace', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearChassisLoadoutCache()
    localStorage.clear()
    authState.value = { userId: 'user-1' }
    vi.mocked(getChassisLoadoutFn).mockResolvedValue(structuredClone(payload))
    vi.mocked(saveCharacterFn).mockImplementation(async ({ data }: any) => ({
      ...structuredClone(payload),
      config: data.config,
      appearanceRevision: 5,
      items: data.placements.map((p: any) => ({
        ...payload.items.find((i) => i.id === p.id),
        ...p,
      })),
    }))
  })
  it('shows a live loadout with only owned pieces and no usable powers', async () => {
    await mount()
    expect(preview().equipment.face.visualKey).toBe('soft-shell-visor')
    expect(preview().equipment.head).toBeUndefined()
    // Nothing to save yet, so the stage shows no Save or Discard.
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    expect(screen.queryByText('Preview only')).not.toBeInTheDocument()
    expect(screen.queryByText('Ready')).not.toBeInTheDocument()
    expect(screen.getByTestId('stat-hud')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('stat-hud-shellHardness'))
    expect(screen.getByText('Holding your boundaries and taking a hit without cracking.')).toBeInTheDocument()
    expect(screen.queryByText(/do not affect/i)).not.toBeInTheDocument()
  })
  it('shows what a picked piece would change before it is equipped', async () => {
    await mount()
    choose('Bow')
    expect(screen.getByTestId('bonus-change')).toBeInTheDocument()
  })
  it('keeps owned equipment local until save, and discards it completely', async () => {
    await mount()
    choose('Bow')
    fireEvent.click(screen.getByRole('button', { name: 'Equip on head' }))
    expect(preview().equipment.head.visualKey).toBe('creator-bow')
    expect(preview().equipment.face.visualKey).toBe('soft-shell-visor')
    expect(saveCharacterFn).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }))
    expect(preview().equipment.head).toBeUndefined()
    expect(preview().equipment.face.visualKey).toBe('soft-shell-visor')
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
  })
  it('lists only owned pieces and sends try-ons to the shop', async () => {
    await mount()
    expect(screen.queryByRole('button', { name: /Oracle dome lattice/i })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try on' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Try on more in the shop' })).toHaveAttribute(
      'href',
      expect.stringContaining('/character/shop'),
    )
  })
  it('wears an unlocked collection piece and creates its instance on save', async () => {
    vi.mocked(getChassisLoadoutFn).mockResolvedValue({
      ...structuredClone(payload),
      allUnlocked: true,
    })
    await mount()
    choose('Oracle dome lattice')
    fireEvent.click(screen.getByRole('button', { name: 'Equip on head' }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(preview().equipment.head.visualKey).toBe('oracle-dome-lattice')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(saveCharacterFn).toHaveBeenCalledTimes(1))
    const data = vi.mocked(saveCharacterFn).mock.calls[0][0].data
    const oracle = ALL_EQUIPMENT_CATALOG.find((c) => c.slug === 'oracle-dome-lattice')!
    expect(data.grants).toEqual([{ id: expect.any(String), catalogItemId: oracle.id }])
    expect(data.release).toEqual([])
    expect(data.placements).toHaveLength(20)
    expect(data.placements.find((p) => p.equippedSlot === 'head')?.id).toBe(data.grants?.[0].id)
    const oldFace = payload.items.find((i) => i.equippedSlot === 'face')!
    expect(data.placements.find((p) => p.id === oldFace.id)?.equippedSlot).toBe('face')
  })
  it('retains draft edits after a rejected save and allows retry', async () => {
    vi.mocked(saveCharacterFn).mockRejectedValueOnce(
      new Error('Your character changed in another session. Reload before saving.'),
    )
    await mount()
    choose('Bow')
    fireEvent.click(screen.getByRole('button', { name: 'Equip on head' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByText(/Your character changed in another session/)
    expect(preview().equipment.head.visualKey).toBe('creator-bow')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  })
  it('lets both pincer slots use independently owned instances', async () => {
    await mount()
    fireEvent.click(screen.getAllByRole('button', { name: /^Right pincer/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Mitten gauntlet, Claws' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equip on right pincer' }))
    fireEvent.click(screen.getAllByRole('button', { name: /^Left pincer/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Slender gauntlet, Claws' }))
    fireEvent.click(screen.getByRole('button', { name: 'Equip on left pincer' }))
    expect(preview().equipment['claws-1'].visualKey).toBe('creator-mitten')
    expect(preview().equipment['claws-2'].visualKey).toBe('creator-slim')
  })
  it('does not overwrite local edits with a delayed background refresh', async () => {
    setCachedChassisLoadout('user-1', structuredClone(payload))
    let finish!: (value: ChassisLoadoutPayload) => void
    vi.mocked(getChassisLoadoutFn).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    await mount()
    await waitFor(() => expect(getChassisLoadoutFn).toHaveBeenCalledTimes(1))
    choose('Bow')
    fireEvent.click(screen.getByRole('button', { name: 'Equip on head' }))
    await act(async () => finish(structuredClone(payload)))
    expect(preview().equipment.head.visualKey).toBe('creator-bow')
  })
  it('lets guests edit and keep a draft in the browser, and asks them to sign up to save', async () => {
    authState.value = { userId: null, isGuest: true, isPending: false }
    vi.mocked(getChassisLoadoutFn).mockResolvedValue({ ...structuredClone(payload), config: null, appearanceRevision: 0 })
    await mount()
    expect(getChassisLoadoutFn).toHaveBeenCalledWith({ data: {} })
    expect(screen.queryByTestId('guest-character-strip')).toBeNull()
    choose('Bow')
    fireEvent.click(screen.getByRole('button', { name: 'Equip on head' }))
    expect(preview().equipment.head.visualKey).toBe('creator-bow')
    expect(screen.getByTestId('guest-character-strip')).toBeInTheDocument()
    const stored = JSON.parse(localStorage.getItem('moltology:guest-character-gear:v1')!)
    expect(stored.some((i: any) => i.equippedSlot === 'head')).toBe(true)
    expect(localStorage.getItem('moltology:avatar_config:guest')).toContain('critters')
    fireEvent.click(screen.getByRole('button', { name: /Save my character/ }))
    expect(screen.getByRole('dialog')).toHaveTextContent('keep your character')
    expect(saveCharacterFn).not.toHaveBeenCalled()
  })
  it('brings back a guest draft on return', async () => {
    authState.value = { userId: null, isGuest: true, isPending: false }
    vi.mocked(getChassisLoadoutFn).mockResolvedValue({ ...structuredClone(payload), config: null, appearanceRevision: 0 })
    localStorage.setItem('moltology:avatar_config:guest', JSON.stringify({ style: 'critters', seed: 'kept', race: 'crab' }))
    await mount()
    expect(preview().seed).toBe('kept')
    expect(screen.getByTestId('guest-character-strip')).toBeInTheDocument()
  })
})
