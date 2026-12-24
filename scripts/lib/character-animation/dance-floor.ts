import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MirroredRepeatWrapping,
  PlaneGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Texture,
} from 'three'

export const locations = ['club', 'rooftop', 'marquee'] as const
export type Location = (typeof locations)[number]
export interface DanceFloor {
  bpm: number
  headline: string
  hue: number
  art?: Partial<Record<Location, string | string[]>>
  scenes: { beat: number; location: Location }[]
}

// Surfaces live in stage units. The rig camera supplies perspective, including on pans and dollies.
function surface(size: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.scale(size / 1200, size / 1200)
  paint(ctx)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return new MeshBasicMaterial({ map, toneMapped: false })
}

function backdrop(location: Location, hue: number) {
  return surface(2048, (ctx) => {
    const sky = ctx.createRadialGradient(600, 1030, 0, 600, 1030, 550)
    sky.addColorStop(0, location === 'rooftop' ? '#ff9670' : location === 'marquee' ? '#ec384e' : `hsl(${hue},90%,53%)`)
    sky.addColorStop(
      0.53,
      location === 'rooftop' ? '#632785' : location === 'marquee' ? '#570728' : `hsl(${hue + 46},88%,17%)`,
    )
    sky.addColorStop(1, '#05051d')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 1200, 1200)
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = i % 3 ? '#fff8' : '#ffe7b4'
      ctx.beginPath()
      ctx.arc((i * 137.4) % 1200, (i * i * 7.13) % 1200, 0.45 + (i % 3) * 0.5, 0, Math.PI * 2)
      ctx.fill()
    }
    if (location === 'rooftop') {
      ctx.fillStyle = '#fff2bd'
      ctx.beginPath()
      ctx.arc(652, 962, 91, 0, Math.PI * 2)
      ctx.fill()
      for (let i = 0; i < 60; i++) {
        const top = 1060 + ((i * 73) % 103)
        ctx.fillStyle = i % 2 ? '#151335' : '#251643'
        ctx.fillRect(i * 20, top, 21, 1200 - top)
        for (let y = top + 5; y < 1200; y += 7) {
          ctx.fillStyle = y % 3 ? '#ffd990' : '#ad61d5'
          if (y % 4) ctx.fillRect(i * 20 + 4, y, 11, 2)
        }
      }
    }
    if (location === 'marquee') {
      for (let x = 0; x < 1200; x += 22) {
        const fold = ctx.createLinearGradient(x, 0, x + 22, 0)
        fold.addColorStop(0, '#130019a6')
        fold.addColorStop(0.65, '#ff928325')
        fold.addColorStop(1, '#240415c0')
        ctx.fillStyle = fold
        ctx.fillRect(x, 0, 22, 1200)
      }
    }
  })
}

// Keep the full wall for extreme camera angles. Frame the illustration in the
// visible 7.5-unit square at its natural aspect, with clamp-to-edge overscan.
function artWall(image: HTMLImageElement) {
  const map = new Texture(image)
  map.colorSpace = SRGBColorSpace
  const y = 16 / 7.5
  const x = (y * image.naturalHeight) / image.naturalWidth
  map.repeat.set(x, y)
  map.offset.set((1 - x) / 2, 0.24)
  map.needsUpdate = true
  return new MeshBasicMaterial({ map, toneMapped: false })
}

// Eight beats out and eight back. Both turnarounds meet on the same source
// frame even when the generated clip has different first and last poses.
export function loopIndex(beat: number, length: number) {
  return Math.round((1 - Math.abs((beat % 16) - 8) / 8) * (length - 1))
}

type Pictures = Partial<Record<Location, { material: MeshBasicMaterial; seek?: (beat: number) => Promise<void> }>>
export async function decodeDanceArt(art: DanceFloor['art']) {
  const pictures: Pictures = {}
  for (const location of locations) {
    const url = art?.[location]
    if (!url) continue
    const image = new Image()
    image.src = typeof url === 'string' ? url : url[0]
    await image.decode()
    const material = artWall(image)
    pictures[location] = { material }
    if (Array.isArray(url)) {
      let current = 0
      pictures[location].seek = async (beat) => {
        const next = loopIndex(beat, url.length)
        if (next === current) return
        image.src = url[next]
        await image.decode()
        material.map!.needsUpdate = true
        current = next
      }
    }
  }
  return pictures
}

function room(location: Location, hue: number, picture?: Pictures[Location]) {
  const root = new Group()
  const wall = new Mesh(new PlaneGeometry(16, 16), picture?.material ?? backdrop(location, hue))
  wall.position.set(0, 8, -4)
  root.add(wall)
  const tiles = surface(2048, (ctx) => {
    ctx.fillStyle = '#09061b'
    ctx.fillRect(0, 0, 1200, 1200)
    for (let i = 0; i < 40; i++)
      for (let j = 0; j < 40; j++) {
        const light = (i * 13 + j * 7) % 5
        ctx.fillStyle =
          location === 'club'
            ? `hsl(${hue + light * 14},80%,${14 + light * 6}%)`
            : location === 'marquee'
              ? i >= 15 && i < 25
                ? '#8a1037'
                : '#310c24'
              : '#1a1940'
        ctx.fillRect(30 * i, 30 * j, 29, 29)
      }
    if (location !== 'club') {
      ctx.fillStyle = location === 'rooftop' ? '#ff8dcd' : '#ffcf76'
      for (const x of [450, 750]) ctx.fillRect(x, 0, 3, 1200)
    }
    const pool = ctx.createRadialGradient(600, 550, 30, 600, 550, 240)
    pool.addColorStop(0, '#ffefe833')
    pool.addColorStop(1, '#03001488')
    ctx.fillStyle = pool
    ctx.fillRect(0, 0, 1200, 1200)
  })
  // The shallowest wide shot sees past z=8. Continue the tiles toward the lens
  // without stretching them or moving the pool of light under the performers.
  tiles.map!.wrapT = MirroredRepeatWrapping
  tiles.map!.repeat.y = 2
  tiles.map!.offset.y = -1
  const floor = new Mesh(new PlaneGeometry(16, 32), tiles)
  floor.position.z = 8
  floor.rotation.x = -Math.PI / 2
  root.add(floor)
  const bar = (x: number, y: number, z: number, w: number, h: number, color: string) => {
    const mesh = new Mesh(new BoxGeometry(w, h, 0.07), new MeshBasicMaterial({ color, toneMapped: false }))
    mesh.position.set(x, y, z)
    root.add(mesh)
    return mesh
  }
  const beams: Mesh[] = []
  const rings: Mesh[] = []
  if (location === 'club') {
    const light = surface(256, (ctx) => {
      const fade = ctx.createLinearGradient(0, 1200, 0, 0)
      fade.addColorStop(0, '#ffffff90')
      fade.addColorStop(0.6, '#b4dcff21')
      fade.addColorStop(1, '#ffffff00')
      ctx.fillStyle = fade
      ctx.beginPath()
      ctx.moveTo(560, 1200)
      ctx.lineTo(640, 1200)
      ctx.lineTo(1200, 0)
      ctx.lineTo(0, 0)
      ctx.fill()
    })
    light.transparent = true
    light.depthWrite = false
    for (const x of [-2, -1.8, 1.8, 2]) {
      const beam = new Mesh(new PlaneGeometry(1.2, 7).translate(0, 3.5, 0), light)
      beam.position.set(x, 0.01, -2.25)
      root.add(beam)
      beams.push(beam)
    }
    for (let i = 0; i < (picture ? 2 : 5); i++) {
      const ring = new Mesh(
        new TorusGeometry(1.72 + i * 0.14, 0.022, 8, 128),
        new MeshBasicMaterial({ color: i % 2 ? '#ff90da' : '#90ffff', toneMapped: false }),
      )
      ring.position.set(0, 1.29, -3.84 + i * 0.29)
      root.add(ring)
      rings.push(ring)
    }
  } else if (location === 'rooftop') {
    bar(0, 0.55, -2.6, 15, 0.05, '#fd85d5')
    for (let i = -9; i <= 9; i++) bar(i * 0.68, 0.26, -2.6, 0.046, 0.52, '#27153d')
  } else {
    for (let i = -4; i <= 4; i++) {
      const x = i * 1.38 + 0.69
      bar(x, 2, -2.85, 0.13, 4, '#672b19')
      for (let j = 0; j < 20; j++) bar(x, j * 0.2 + 0.1, -2.77, 0.075, 0.075, '#ffe0a2')
    }
  }
  return { root, rings, tiles, beams }
}

export function danceFloor({ bpm, hue, scenes }: DanceFloor, pictures: Pictures = {}) {
  const root = new Group()
  const newestFirst = [...scenes].reverse()
  const rooms = new Map(
    [...new Set(scenes.map((s) => s.location))].map((name) => [name, room(name, hue, pictures[name])]),
  )
  // Change the club lighting on the drop without moving the set.
  const drop = room('club', hue + 85, pictures.club)
  root.add(drop.root)
  for (const set of rooms.values()) root.add(set.root)
  return {
    root,
    update(seconds: number) {
      const beat = (seconds * bpm) / 60
      const location = newestFirst.find((s) => s.beat <= beat + 1e-6)!.location
      const active = location === 'club' && beat >= 16 ? drop : rooms.get(location)!
      for (const group of root.children) group.visible = group === active.root
      active.beams.forEach(
        (beam, i) =>
          (beam.rotation.z = -Math.sign(beam.position.x) * (0.45 + 0.4 * Math.sin((beat * Math.PI) / 4 + i * 1.2))),
      )

      const pulse = Math.exp(-4 * (beat % 1))
      active.tiles.color.setScalar(0.76 + 0.24 * pulse)
      active.rings.forEach((ring, i) => ring.scale.setScalar(1 + 0.025 * Math.sin(beat * Math.PI - i * 0.75)))
      return pictures[location]?.seek?.(beat)
    },
  }
}

// The title belongs to the screen. Everything else is rendered by the same camera as the cast.
// Kept safely below Instagram's top-right Play icon and inside the 3:4 profile grid crop.
export function danceTitle({ bpm, headline }: DanceFloor, width: number, height: number, fontFamily = '"Anton", "Space Grotesk", sans-serif') {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.scale(width / 540, height / 960)
  const words = headline.trim().split(/\s+/)
  const lines = words.length > 2
    ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')]
    : [headline.trim()]
  return (seconds: number, cast: HTMLCanvasElement) => {
    if ((seconds * bpm) / 60 >= 8) return cast
    ctx.drawImage(cast, 0, 0, 540, 960)
    const centerY = 268
    const scrim = ctx.createRadialGradient(256, centerY, 20, 256, centerY, 230)
    scrim.addColorStop(0, 'rgba(5, 5, 22, 0.72)')
    scrim.addColorStop(0.65, 'rgba(5, 5, 22, 0.34)')
    scrim.addColorStop(1, 'rgba(5, 5, 22, 0)')
    ctx.fillStyle = scrim
    ctx.fillRect(0, 140, 540, 270)
    let size = lines.length === 1 ? 82 : 74
    while (size > 48) {
      ctx.font = `400 ${size}px ${fontFamily}`
      if (lines.every((line) => ctx.measureText(line).width <= 420)) break
      size -= 2
    }
    const lineH = size * 0.96
    const startY = centerY - ((lines.length - 1) * lineH) / 2
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = `400 ${size}px ${fontFamily}`
    lines.forEach((line, i) => {
      const y = startY + i * lineH
      ctx.save()
      ctx.shadowColor = 'rgba(0, 0, 0, 0.88)'
      ctx.shadowBlur = 20
      ctx.shadowOffsetY = 5
      ctx.fillStyle = i === lines.length - 1 && lines.length > 1 ? '#ffe066' : '#fbfaf4'
      ctx.fillText(line, 256, y, 420)
      ctx.restore()
    })
    return canvas
  }
}
