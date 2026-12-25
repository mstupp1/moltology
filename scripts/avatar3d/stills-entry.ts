import { lookFromConfig, preloadTextures, renderStill } from '../../src/lib/avatar3d'
import { gearStill } from '../../src/lib/avatar3d-gear-icon'
import type { LobsterAvatarConfig } from '../../src/lib/lobster-avatar'

declare global {
  interface Window {
    __stills: {
      gear: (key: string, px: number) => Promise<string | null>
      portrait: (config: LobsterAvatarConfig, px: number) => Promise<string | null>
    }
  }
}

window.__stills = {
  async gear(key: string, px: number): Promise<string | null> {
    const still = gearStill(key)
    if (!still) return null
    const look = lookFromConfig(still.config)
    await preloadTextures(look)
    return renderStill(look, px, still.shot, 'png')
  },
  async portrait(config: LobsterAvatarConfig, px: number): Promise<string | null> {
    const look = lookFromConfig(config)
    await preloadTextures(look)
    return renderStill(look, px, 'portrait', 'png')
  },
}
