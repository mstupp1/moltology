/**
 * Give the community gift (src/lib/server/gear-gift.ts): unlock its pieces for every member and
 * dress the simulated members in them. Real members' outfits are never changed.
 *
 *   npm run gear:gift             # dry run: who gets what, writes nothing
 *   npm run gear:gift -- --apply  # writes to DATABASE_URL
 *
 * Safe to run again: pieces a member already owns are skipped, and bots get the same outfit.
 * Refuses the production database unless --allow-prod is passed.
 */
import 'dotenv/config'
import { getDb } from '../src/db'
import { giveCommunityGift } from '../src/lib/server/gear-gift'

const host = (url?: string) => (url ? new URL(url).hostname.replace('-pooler', '') : 'unknown')
const apply = process.argv.includes('--apply')
const target = host(process.env.DATABASE_URL)
if (process.env.PROD_DATABASE_URL && target === host(process.env.PROD_DATABASE_URL) && !process.argv.includes('--allow-prod')) {
  console.error('DATABASE_URL is production. Pass --allow-prod once the gift is approved.')
  process.exit(1)
}

console.log(`[GIFT] Target: ${target} (${apply ? 'apply' : 'dry run'})`)
const gift = await giveCommunityGift(getDb(), { apply })
const name = new Map(gift.pieces.map((p) => [p.id, p.name]))
console.log(`[GIFT] ${gift.pieces.map((p) => `${p.name} (${p.rarity})`).join(', ')}`)
for (const d of gift.dressed) console.log(`[GIFT] ${d.handle ?? 'no handle'}: ${d.skipped ?? Object.values(d.wears).map((id) => name.get(id)).join(', ')}`)
console.log(`[GIFT] ${apply ? 'Added' : 'Would add'} ${gift.newUnlocks} unlocks across ${gift.members} members; ${apply ? 'dressed' : 'would dress'} ${gift.dressed.filter((d) => !d.skipped).length} simulated members.`)
process.exit(0)
