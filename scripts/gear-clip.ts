/**
 * Clipping report: puts gear on both species across builds, head shapes and poses, and lists
 * where the body shows through it (src/lib/avatar3d/gear-clip.ts). No browser, a few seconds a set.
 *
 *   npm run gear:clip                              # everything that wraps the trunk
 *   npm run gear:clip -- --pieces coral-cape,ink-scholar-robe
 *   npm run gear:clip -- --poses rest --min 0      # rest pose only, list every piece
 */
import { AVATAR_BUILDS, AVATAR_HEAD_SHAPES, AVATAR_POSES, type AvatarPose } from '../src/lib/avatar/traits'
import { buildCharacter } from '../src/lib/avatar3d/character'
import { gearClips, type GearClip } from '../src/lib/avatar3d/gear-clip'
import { withLoftDetail } from '../src/lib/avatar3d/loft'
import { baselineLook } from '../src/lib/avatar3d/look'
import { GEAR_PIECES } from '../src/lib/gear/pieces'

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 ? undefined : process.argv[at + 1]
}
const list = (name: string) => arg(name)?.split(',').map((s) => s.trim()).filter(Boolean)
const wanted = list('pieces')
const poses = (list('poses') ?? ['rest', 'strut', 'cheer', 'flex']).filter((p): p is AvatarPose => (AVATAR_POSES as readonly string[]).includes(p))
const min = Number(arg('min') ?? 0.5) / 100
const TRUNK = ['shell-plate', 'garment', 'belt-plate']
const pieces = GEAR_PIECES.filter((p) => (wanted ? wanted.includes(p.key) : TRUNK.includes(p.shape)))
if (!pieces.length) throw new Error('No pieces matched')

const rows: { key: string; race: string; worst: GearClip; where: string; mean: number }[] = []
for (const piece of pieces) {
  for (const race of ['lobster', 'crab'] as const) {
    let worst: GearClip = { share: 0, depth: 0, part: '' }
    let where = ''
    let sum = 0
    let count = 0
    // Every head shape once, each on the next build and pose, so all three axes are covered.
    AVATAR_HEAD_SHAPES.forEach((headShape, i) => {
      for (const pose of i ? [poses[i % poses.length]] : poses) {
        const build = AVATAR_BUILDS[i % AVATAR_BUILDS.length]
        const look = { ...baselineLook(race), headShape, build, pose, equipment: { [piece.slot]: { visualKey: piece.key, rarity: 'common' as const } } }
        const character = withLoftDetail(0.7, () => buildCharacter(look))
        for (let f = 0; f < 45; f++) character.update(1 / 30, f / 30, true)
        const clip = gearClips(character).get(piece.key)
        character.dispose()
        if (!clip) continue
        sum += clip.share
        count++
        if (clip.share > worst.share) {
          worst = clip
          where = `${headShape}/${build}/${pose}`
        }
      }
    })
    if (count) rows.push({ key: piece.key, race, worst, where, mean: sum / count })
  }
}
rows.sort((x, y) => y.worst.share - x.worst.share)
for (const r of rows.filter((x) => x.worst.share >= min)) {
  console.log(`${r.key.padEnd(26)} ${r.race.padEnd(8)} worst ${(r.worst.share * 100).toFixed(1).padStart(5)}%  mean ${(r.mean * 100).toFixed(1).padStart(5)}%  deep ${r.worst.depth.toFixed(3)}  ${r.worst.part.padEnd(8)} ${r.where}`)
}
const mean = rows.reduce((t, r) => t + r.mean, 0) / rows.length
console.log(`\n${rows.length} fits checked. Average showing through: ${(mean * 100).toFixed(2)}%. Over ${(min * 100).toFixed(1)}%: ${rows.filter((r) => r.worst.share >= min).length}.`)
