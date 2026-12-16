// @vitest-environment node
import { createCanvas } from '@napi-rs/canvas'
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { frameShot, homeFraming, STAGE_FOV } from '../../../src/lib/avatar3d/camera'
import { danceFloor } from './dance-floor'

describe('Claw Club scenery', () => {
  it('covers the low wide shot and projects the set through the moving camera', () => {
    vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) })
    try {
      const stage = danceFloor({
        bpm: 120, hue: 200, headline: 'Test',
        scenes: [{ beat: 0, location: 'club' }, { beat: 28, location: 'rooftop' }],
      })
      const camera = new PerspectiveCamera(STAGE_FOV, 9 / 16, 0.01, 100)
      const home = homeFraming(1.8, camera.aspect)
      const aim = new Vector3()
      const ray = new Raycaster()
      stage.root.updateMatrixWorld(true)
      function project(zoom: number) {
        frameShot(home, 1.44, zoom, 0.05, 0, 0, camera.position, aim)
        camera.lookAt(aim)
        camera.updateMatrixWorld()
        const visible = stage.root.children.filter(child => child.visible)
        expect(visible).toHaveLength(1)
        for (const x of [-1, 1]) for (const y of [-1, 1]) {
          ray.setFromCamera(new Vector2(x, y), camera)
          expect(ray.intersectObjects(visible, true).length).toBeGreaterThan(0)
        }
        return new Vector3(1, 1, -4).project(camera).x
      }
      stage.update(0)
      const wide = project(.46)
      expect(project(1.55)).toBeGreaterThan(wide * 2)
      stage.update(14)
      expect(project(.46)).toBeCloseTo(wide)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
