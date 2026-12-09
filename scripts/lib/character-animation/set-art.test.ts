import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createCanvas } from '@napi-rs/canvas'
import { describe, expect, it } from 'vitest'
import { artKey, artPrompt, bucketKey, fileDataUrl, keyOut, loadArtSpec, makeSeamless, sampleBackdropLight, setArtFiles, slotsOf } from './set-art'
import { SET_NAMES } from '../../../src/lib/avatar3d/sets'

function solid(w: number, h: number, rgb: number[]) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let p = 0; p < w * h; p++) data.set([...rgb, 255], p * 4)
  return data
}

describe('set art', () => {
  it('has a plate prompt for every set and frames each prompt with the house style', () => {
    const spec = loadArtSpec()
    for (const set of SET_NAMES) {
      expect(slotsOf(spec, set)).toContain('plate')
      expect(artPrompt(spec, set, 'plate')).toContain('No characters')
    }
  })

  it('keys out a magenta background and keeps the scenery', () => {
    const data = solid(8, 8, [255, 0, 255])
    data.set([60, 40, 20, 255], (3 * 8 + 3) * 4)
    expect(keyOut(data, 8, 8)).toBe(true)
    expect(data[3]).toBe(0)
    expect(data[(3 * 8 + 3) * 4 + 3]).toBe(255)
  })

  it('leaves images that already have transparency alone', () => {
    const data = solid(4, 4, [255, 0, 255])
    data[3] = 0
    expect(keyOut(data, 4, 4)).toBe(false)
  })

  it('makes opposite edges of a texture match', () => {
    const w = 16
    const data = new Uint8ClampedArray(w * w * 4)
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) data.set([x * 16, y * 16, 0, 255], (y * w + x) * 4)
    const out = makeSeamless(data, w, w)
    for (let y = 0; y < w; y++) {
      const left = out[(y * w) * 4]
      const right = out[(y * w + w - 1) * 4]
      expect(Math.abs(left - right)).toBeLessThanOrEqual(16)
    }
  })

  it('samples distinct upper sky and lower ground colors and clamps exposure from a backdrop', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'set-art-light-'))
    try {
      const file = path.join(dir, 'two-tone.png')
      const canvas = createCanvas(64, 64)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#40b8e8'
      ctx.fillRect(0, 0, 64, 32)
      ctx.fillStyle = '#8c5530'
      ctx.fillRect(0, 32, 64, 32)
      fs.writeFileSync(file, canvas.toBuffer('image/png'))

      const light = await sampleBackdropLight(file)
      expect(light.sky).toMatch(/^#[0-9a-f]{6}$/)
      expect(light.ground).toMatch(/^#[0-9a-f]{6}$/)
      expect(light.key).toMatch(/^#[0-9a-f]{6}$/)
      expect(light.sky).not.toBe(light.ground)
      // Cool blue sky has more blue than red; warm wood floor has more red than blue.
      expect(parseInt(light.sky.slice(5, 7), 16)).toBeGreaterThan(parseInt(light.sky.slice(1, 3), 16))
      expect(parseInt(light.ground.slice(1, 3), 16)).toBeGreaterThan(parseInt(light.ground.slice(5, 7), 16))
      expect(light.exposure).toBeGreaterThanOrEqual(0.82)
      expect(light.exposure).toBeLessThanOrEqual(1.04)

      expect(fileDataUrl(file)).toMatch(/^data:image\/png;base64,/)
      const webp = path.join(dir, 'sample.webp')
      fs.writeFileSync(webp, Buffer.from([1, 2, 3]))
      expect(fileDataUrl(webp)).toMatch(/^data:image\/webp;base64,/)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('builds variant keys, seasonal prompts, variant bucket paths, and falls back to base art when a variant is missing', async () => {
    const spec = loadArtSpec()
    expect(artKey('podcast-studio')).toBe('podcast-studio')
    expect(artKey('podcast-studio', 'christmas')).toBe('podcast-studio@christmas')
    expect(bucketKey('podcast-studio', 'plate', 'christmas')).toBe('animation/sets/podcast-studio/variants/christmas/plate.jpg')

    const christmasPodPrompt = artPrompt(spec, 'podcast-studio', 'plate', 'christmas')
    expect(christmasPodPrompt).toContain('decorated for Christmas')
    expect(christmasPodPrompt).toContain('No characters')

    const genericChristmasCourt = artPrompt(spec, 'abyssal-court', 'plate', 'christmas')
    expect(genericChristmasCourt).toContain('courtroom')
    expect(genericChristmasCourt).toContain('Seasonal Christmas adaptation')
    expect(() => artPrompt(spec, 'podcast-studio', 'plate', 'nonexistent-season')).toThrow(/Unknown variant/)

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'set-art-variant-'))
    try {
      const baseDir = path.join(dir, 'podcast-studio')
      fs.mkdirSync(baseDir, { recursive: true })
      const basePlate = path.join(baseDir, 'plate.jpg')
      const baseFloor = path.join(baseDir, 'floor.jpg')
      fs.writeFileSync(basePlate, 'base-plate')
      fs.writeFileSync(baseFloor, 'base-floor')

      // Missing variant falls back cleanly to base plate + floor.
      const fallback = await setArtFiles('podcast-studio', 'halloween', { artDir: dir, manifest: {} })
      expect(fallback).toEqual({ plate: basePlate, floor: baseFloor })

      // Present variant plate overrides only plate while keeping base floor.
      const varDir = path.join(dir, 'podcast-studio@christmas')
      fs.mkdirSync(varDir, { recursive: true })
      const varPlate = path.join(varDir, 'plate.jpg')
      fs.writeFileSync(varPlate, 'xmas-plate')
      const combined = await setArtFiles('podcast-studio', 'christmas', { artDir: dir, manifest: {} })
      expect(combined).toEqual({ plate: varPlate, floor: baseFloor })
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
