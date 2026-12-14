import { PerspectiveCamera, WebGLRenderer } from 'three'
import { CAMERA_DISTANCE, computeCoreFraming, createOracleScene } from '../../src/components/ai/SynapticEntityCanvas'
import { createOracleEntityBridge } from '../../src/lib/ai/oracle-entity-bridge'

/** Both layers share a center and a body diameter of exactly half the image. */
export function bakeOracle() {
  const size = 768
  const renderer = new WebGLRenderer({ alpha: true, antialias: true })
  renderer.setSize(size, size)
  const { fov } = computeCoreFraming(size, size, false, null, size / 2)
  const camera = new PerspectiveCamera(fov, 1, 0.1, 20)
  camera.position.z = CAMERA_DISTANCE
  const { scene, core, halo, motes, orbits, uniforms, update, dispose } = createOracleScene(false, null)
  function capture() {
    renderer.render(scene, camera)
    // Feather the outer haze as in the live canvas mask, even on light pages.
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(renderer.domElement, 0, 0)
    const r = size / 2
    const mask = ctx.createRadialGradient(r, r, r * 0.72, r, r, r * 0.96)
    mask.addColorStop(0, 'black')
    mask.addColorStop(1, 'transparent')
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = mask
    ctx.fillRect(0, 0, size, size)
    return canvas.toDataURL()
  }
  try {
    // An idle frame without gaze offsets. Tighten the halo and thicken the
    // orbital ribbons so they survive downsampling into the navigation bar.
    update(createOracleEntityBridge().getSnapshot(), 4.2, false)
    uniforms.uRadius.value = 1.59
    uniforms.uHaloRadius.value = 1.31
    motes.visible = false
    orbits.visible = false
    const body = capture()

    // Keep the glass in the depth buffer to hide the far halves of the orbits.
    core.material.colorWrite = false
    halo.visible = false
    orbits.visible = true
    orbits.rotation.z = Math.PI / 2
    orbits.geometry.scale(1, 2.6, 1)
    uniforms.uEnergy.value = 1
    return { body, orbits: capture() }
  } finally {
    dispose()
    renderer.dispose()
  }
}
