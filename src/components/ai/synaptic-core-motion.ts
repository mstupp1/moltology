import { MathUtils, Vector2, Vector3 } from 'three'
import type { EntityBridgeFrameSnapshot } from './SynapticEntityCanvas'

const { damp, smoothstep } = MathUtils

/** One clock per chat surface. Gesture positions are in units of the glass radius,
 * with +Y up. All animation time stops while the canvas is hidden. */
export function createCoreMotion() {
  const aim = new Vector2()
  const touch = new Vector2()
  const destination = new Vector2()
  const focus = new Vector2()
  const wave = new Vector3(0, 0, 3)
  let elapsed = 0
  let quiet = 0
  let alignAt = 6
  let pointerAge = 10
  let pressing = false
  let charge = 0
  let age = 0
  let sinceTap = 10
  let strength = 1
  let streaming = false
  let alignment = 0
  let burst = 0
  let greeting = 1

  function respond(amount: number, x = 0, y = 0) {
    wave.set(x, y, 0)
    age = 0
    strength = amount
  }

  function press(x: number, y: number) {
    touch.set(x, y).clampLength(0, 1)
    pressing = true
    quiet = 0
  }

  function release() {
    if (!pressing) return
    pressing = false
    // Limit repeated pulses without delaying the first touch after opening.
    if (sinceTap < 0.65) return
    sinceTap = 0
    respond(0.46 + 0.54 * charge, touch.x, touch.y)
  }

  function cancel() {
    pressing = false
    pointerAge = 10
  }

  function point(x: number, y: number) {
    aim.set(x, y).clampLength(0, 1)
    if (pressing) touch.copy(aim)
    pointerAge = 0
  }

  function step(frame: Readonly<EntityBridgeFrameSnapshot>, dt: number, reduced: boolean) {
    if (reduced) {
      cancel()
      focus.set(0, 0)
      wave.z = 3
      elapsed = age = 3
      alignment = charge = burst = greeting = quiet = 0
      streaming = false
      return
    }

    elapsed += dt
    pointerAge += dt
    age += dt
    sinceTap += dt
    greeting = 1 - smoothstep(elapsed, 0, 1.15)
    if (streaming && frame.lifecycle === 'idle') respond(0.68)
    streaming = frame.lifecycle === 'streaming'

    // Fold the two orbits together, pause briefly, then open into a crown.
    // A held gesture or a conversation takes priority over an idle flourish.
    const resting =
      frame.lifecycle === 'idle' || (frame.lifecycle === 'typing' && frame.typingIntensity < 0.01)
    const idle = resting && !pressing && pointerAge > 1.8
    quiet = idle ? quiet + dt : 0
    const anticipation = smoothstep(quiet, alignAt - 1.85, alignAt)
    if (quiet >= alignAt) {
      respond(0.6)
      quiet = 0
      alignAt = 11 + 4 * Math.sin(elapsed * 0.36)
    }
    charge = damp(charge, pressing ? 1 : 0, pressing ? 3.2 : 6, dt)
    const intent = Math.max(anticipation, charge, 0.78 * frame.thinkingTension)
    alignment = damp(alignment, intent, 5, dt)
    burst = strength * smoothstep(age, 0, 0.22) * (1 - smoothstep(age, 0.24, 1.55))
    wave.z = Math.min(3, age * 1.95)

    // Follow a visitor, glance toward the composer as they write, then
    // wander between a few points in the dark before returning to center.
    if (pressing) {
      destination.copy(touch).multiplyScalar(0.42)
    } else if (sinceTap < 0.52) {
      destination.set(wave.x, wave.y).multiplyScalar(0.25)
    } else if (frame.typingIntensity > 0.05) {
      destination.set(0, -0.08 - 0.12 * frame.typingIntensity)
    } else if (pointerAge < 1.8) {
      destination.copy(aim).multiplyScalar(0.18)
    } else {
      const glance = smoothstep(quiet, 0.6, 1.5) * (1 - smoothstep(quiet, 2.6, 3.6))
      destination
        .set(Math.cos(elapsed * 0.63) * 0.14, Math.sin(elapsed * 0.92) * 0.095)
        .multiplyScalar(glance)
    }
    focus.lerp(destination, 1 - Math.exp(-dt * (pressing ? 9 : 4.6)))
  }

  return {
    press,
    release,
    cancel,
    point,
    step,
    focus,
    wave,
    get alignment() {
      return alignment
    },
    get burst() {
      return burst
    },
    get greeting() {
      return greeting
    },
  }
}
