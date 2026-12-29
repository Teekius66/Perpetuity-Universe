// diplomacy/rivalry.js — what sets Countries against each other, and what a commitment costs (diplomacy__kb, Suspicion; The price of cooperation; spec: diplomacy__spec.md).
// Suspicion is DERIVED, never stored: standing reasons to distrust a Country, whatever it has done. `regard` = the belief about its conduct (Reputational Leverage) less the suspicion: what the UI shows as
// one Country's opinion of another, and what the state of affairs (rival, wary) and the AI's Posture read. Leverage and foreign Vetoes keep reading the conduct alone.
import { D, treatiesOf, countryIds, isCountry, clamp01 } from './common.js'
import { reputation, addReputation, activeCBs, power } from './readouts.js'
import { goodwill } from './relations.js'
import { turnIncome } from './confederation.js'
import { bookFlow } from '../../kernel/books.js'

/** Placeholders; a scenario may override any of them in its tuning. Suspicion is on the scale of the belief: 3 = 100%. */
export const RIVAL_DEFAULTS = {
  'rival.at': -1, 'rival.waryAt': -0.3, 'rival.cap': 2.4, 'rival.base': 0.15, 'rival.border': 0.35, 'rival.far': 0.3, 'rival.fear': 0.9, 'rival.peer': 0.7, 'rival.claimed': 0.35, 'rival.covet': 0.2, 'rival.kin': 0.3, 'rival.values': 2.5, 'rival.foesFriend': 0.4, 'rival.common': 0.8, 'rival.commonFoe': 0.8,
  'price.base': 0.45, 'price.suspicion': 0.35, 'price.load': 0.3, 'price.quarrel': 0.2, 'price.common': 0.7, 'price.neutrality': 0.6, 'price.light': 0.3, 'price.far': 0.3, 'price.trade': 0.1, 'price.tradeLoad': 0.05,
  'price.keep.BenevolentNeutrality': 0.01, 'price.keep.Defensive': 0.03, 'price.keep.StandingOffensive': 0.05, 'price.keep.Coalition': 0.02, 'price.keep.Guarantee': 0.03, 'price.unpaid': 0.1,
  'price.sovereignty': 1.5, 'price.smallState': 0.5, 'price.shelter': 1.2, 'price.overrun': 1 }
export const rivalKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? RIVAL_DEFAULTS[k]
const LADDER = ['BenevolentNeutrality', 'Defensive', 'StandingOffensive']

/** {country: {neighbour: true}} over land. */
export function landBorders(ctx) {
  const P = ctx.state.world?.provinces, out = {}, near = ctx.derive?.worldmap?.neighbors; if (!P || !near) return out
  for (const id in P) { const a = P[id].owner; if (!a) continue
    for (const n of near(id)) { const b = P[n]?.owner; if (b && b !== a) { (out[a] ??= {})[b] = true; (out[b] ??= {})[a] = true } } }
  return out }
// While the proposals of a turn are signed one after another (`ctx._sign`, set by treaties.js), nobody's armies, land or ideals change, but every signature voids the memo: these are read once.
const once = (ctx, k, f) => { const m = ctx._sign ?? ctx._plan; if (!m) return f(); if (!m.has(k)) m.set(k, f()); return m.get(k) }
const borders = ctx => once(ctx, 'borders', () => ctx.derive?.diplomacy?.landBorders?.() ?? landBorders(ctx))
const powerOf = (ctx, c) => once(ctx, `power|${c}`, () => ctx.derive?.diplomacy?.power?.(c) ?? power(ctx, c))
const worldPower = ctx => once(ctx, 'world', () => { const ids = alive(ctx); return { n: ids.length, all: ids.reduce((s, c) => s + powerOf(ctx, c), 0) || 1 } })
const ideals = (ctx, c) => once(ctx, `ideals|${c}`, () => ctx.derive?.polity?.amalgam?.(c) ?? {})
const standing = (ctx, x, y) => once(ctx, `cb|${x}|${y}`, () => (ctx.derive?.diplomacy?.activeCBs?.(x, y) ?? activeCBs(ctx, x, y)).some(c => c.class !== 'event'))
const alive = ctx => countryIds(ctx).filter(c => isCountry(ctx, c))
/** 1 on a shared land border, else `rival.far`. */
const nearness = (ctx, a, b) => (borders(ctx)[a]?.[b] ? 1 : rivalKey(ctx, 'rival.far'))
/** How far `b` outweighs `a`, 0..1, by how near it is. */
const fear = (ctx, a, b) => { const x = powerOf(ctx, a), y = powerOf(ctx, b); return x + y > 0 ? clamp01((y - x) / (x + y)) * nearness(ctx, a, b) : 0 }
const quarrels = (ctx, c) => new Set([...ctx.state.war.wars.filter(w => !w.ended && !w.internal && [w.a, w.b].includes(c)).map(w => (w.a === c ? w.b : w.a)),
  ...treatiesOf(ctx).filter(t => t.kind === 'Sanction' && (t.target === c || t.imposers.includes(c))).flatMap(t => (t.target === c ? t.imposers : [t.target]))].filter(x => x !== c))
const quarrelsOf = (ctx, c) => ctx.derive?.diplomacy?.quarrels?.(c) ?? [...quarrels(ctx, c)]
export const quarrelList = (ctx, c) => [...quarrels(ctx, c)].sort()
const friends = (ctx, c) => { const k = `friends|${c}`, plan = ctx._plan; let l = plan?.get(k); if (!l) { l = friendsNow(ctx, c); plan?.set(k, l) } return l }
const friendsNow = (ctx, c) => treatiesOf(ctx).filter(t => (t.kind === 'Alliance' || t.kind === 'Confederation') && t.parties.includes(c)).flatMap(t => t.parties).filter(x => x !== c)

/** What brings the two together: 0..1 the same stronger neighbour to fear, and whether they have a foe in common. */
export function commonCause(ctx, a, b) {
  const third = alive(ctx).filter(c => c !== a && c !== b), foes = quarrelsOf(ctx, a), theirs = new Set(quarrelsOf(ctx, b))
  return { threat: once(ctx, a < b ? `threat|${a}|${b}` : `threat|${b}|${a}`, () => Math.max(0, ...third.map(c => Math.min(fear(ctx, a, c), fear(ctx, b, c))))), foe: foes.some(c => theirs.has(c)) } }

/** Why `a` distrusts `b`: [{reason, value}], negative = distrust, positive = what eases it (never more than the distrust). */
export function suspicionParts(ctx, a, b) {
  if (a === b || !isCountry(ctx, a) || !isCountry(ctx, b)) return []
  const K = k => rivalKey(ctx, `rival.${k}`), out = [], add = (reason, v) => { if (v > 1e-3) out.push({ reason, value: -v }) }, world = worldPower(ctx), size = c => powerOf(ctx, c) / world.all * world.n
  if (!friends(ctx, a).includes(b)) add('base', K('base'))                                                         // no Country trusts another without a treaty
  if (borders(ctx)[a]?.[b]) add('border', K('border'))
  add('stronger', K('fear') * fear(ctx, a, b))
  add('peer', K('peer') * clamp01(Math.min(size(a), size(b)) - 1))                                           // both above the average: they compete for the first place, however far apart
  const titular = c => ctx.state.countries[c].titularNations ?? []
  if (standing(ctx, b, a)) add('claimed', K('claimed')); if (standing(ctx, a, b)) add('covet', K('covet'))
  if (titular(a).some(n => titular(b).includes(n))) add('kin', K('kin'))                                        // two states of one Nation: each could rule the other's people
  const mine = ideals(ctx, a), theirs = ideals(ctx, b), axes = Object.keys(mine).filter(k => theirs[k] !== undefined)
  if (axes.length) add('values', K('values') * axes.reduce((s, k) => s + Math.abs(mine[k] - theirs[k]) / 2, 0) / axes.length)
  const foes = quarrelsOf(ctx, a); if (foes.length && !foes.includes(b) && friends(ctx, b).some(c => foes.includes(c))) add('foes-friend', K('foesFriend'))
  const total = Math.min(K('cap'), -out.reduce((s, x) => s + x.value, 0)), raw = -out.reduce((s, x) => s + x.value, 0); if (raw > total) for (const x of out) x.value *= total / raw
  if (total > 0) { const c = commonCause(ctx, a, b), ease = Math.min(total, K('common') * c.threat + (c.foe ? K('commonFoe') : 0)); if (ease > 1e-3) out.push({ reason: 'common-cause', value: ease }) }
  return out }
/** 0 = no standing reason for distrust. */
export const suspicion = (ctx, a, b) => Math.max(0, -suspicionParts(ctx, a, b).reduce((s, x) => s + x.value, 0))
export const suspicionOf = (ctx, a, b) => ctx.derive?.diplomacy?.suspicion?.(a, b) ?? suspicion(ctx, a, b)
/** What `a` thinks of `b`: its conduct less the standing suspicion. */
export const regard = (ctx, a, b) => reputation(ctx, a, b) - suspicionOf(ctx, a, b)

// ---- the price of cooperation
/** What a Country weighs before it puts itself under an overlord: its independence, which a Country much weaker than the overlord holds less dear, and its distrust; for it speak a stronger neighbour the overlord could shelter it from (a distant one hardly), and land lost to an enemy. */
function submissionParts(ctx, party, overlord, K) {
  const mine = powerOf(ctx, party), theirs = powerOf(ctx, overlord), foes = alive(ctx).filter(c => c !== party && c !== overlord), shelter = c => (powerOf(ctx, c) > 0 ? Math.min(1, theirs / powerOf(ctx, c)) : 1)
  const land = Object.entries(ctx.state.world?.provinces ?? {}).filter(([, p]) => p.owner === party), lost = land.filter(([p]) => { const o = ctx.state.war.occupations?.[p]?.occupier; return o && o !== party && o !== overlord }).length / (land.length || 1)
  return { base: -K('sovereignty') * (1 - K('smallState') * (1 - (theirs > 0 ? Math.min(1, mine / theirs) : 1))), suspicion: -K('suspicion') * suspicionOf(ctx, party, overlord), load: 0, quarrels: 0,
    common: nearness(ctx, party, overlord) * K('shelter') * Math.max(0, ...foes.map(c => fear(ctx, party, c) * shelter(c))) + K('overrun') * lost } }
const bound = (ctx, c) => treatiesOf(ctx).filter(t => t.kind === 'Alliance' && t.parties.includes(c) && (LADDER.includes(t.tier) || (t.tier === 'Guarantee' && t.parties[0] === c)))
/** What speaks against (negative) or for binding itself to `other`, beside the plain benefit of the treaty: {base, suspicion, load, quarrels, common}. Non-aggression alone asks `price.neutrality` of it; Cooperation asks less, but each partner more makes the next one dearer. */
export function commitmentParts(ctx, party, other, p) {
  const none = { base: 0, suspicion: 0, load: 0, quarrels: 0, common: 0 }, K = k => rivalKey(ctx, `price.${k}`); if (!isCountry(ctx, party) || !isCountry(ctx, other)) return none
  const fights = p.kind === 'Confederation' || (p.kind === 'Alliance' && p.tier !== 'BenevolentNeutrality'), share = fights ? 1 : K('neutrality')
  if (p.kind === 'Cooperation') { const partners = new Set(treatiesOf(ctx).filter(t => t.kind === 'Cooperation' && t.parties.includes(party)).flatMap(t => t.parties).filter(c => c !== party && c !== other))
    return { ...none, base: -K('trade'), suspicion: -K('neutrality') * K('suspicion') * suspicionOf(ctx, party, other), load: -K('tradeLoad') * partners.size } }
  if (p.kind === 'Dependency') return p.overlord === other ? submissionParts(ctx, party, other, K) : none
  if (!fights && p.kind !== 'Alliance') return none
  if (p.tier === 'Guarantee' && p.guarantor !== party) return none                                                 // it is protected and promises nothing
  const weight = {}; for (const t of bound(ctx, party)) for (const x of t.parties) if (x !== party && x !== other) weight[x] = Math.max(weight[x] ?? 0, fights && t.tier === 'BenevolentNeutrality' ? K('light') : 1)      // a promise not to attack hardly stands in the way of a promise to fight
  const mine = new Set(quarrelsOf(ctx, party)), held = Object.values(weight).reduce((s, x) => s + x, 0), c = commonCause(ctx, party, other)
  const near = borders(ctx)[party]?.[other] || c.threat > 0.1 || c.foe
  return { base: -share * (K('base') + (near ? 0 : K('far'))), suspicion: -share * K('suspicion') * suspicionOf(ctx, party, other), load: -share * K('load') * held, quarrels: fights ? -K('quarrel') * quarrelsOf(ctx, other).filter(x => x !== party && !mine.has(x)).length : 0, common: share * K('common') * Math.min(1, 2 * c.threat + (c.foe ? 1 : 0)) } }
export const commitment = (ctx, party, other, p) => { const c = commitmentParts(ctx, party, other, p); return c.base + c.suspicion + c.load + c.quarrels + c.common }
/** Goodwill bought with money or gifts is the price that can win over a reluctant Country (`relations.cap`). */
export const priced = (ctx, party, other, p) => commitment(ctx, party, other, p) + goodwill(ctx, party, other)

/** What an Alliance of this tier costs `country` each turn: envoys, garrisons and supplies, a share of what its Government takes in. A Guarantee costs the guarantor alone. */
export const keepOf = (ctx, country, t) => (t.kind !== 'Alliance' || (t.tier === 'Guarantee' && (t.guarantor ?? t.parties?.[0]) !== country) ? 0 : (rivalKey(ctx, `price.keep.${t.tier}`) ?? 0) * turnIncome(ctx, country))
/** Step 7. A Government that cannot pay lets its ally down: the ally thinks worse of it. */
export function payAlliances(ctx) {
  const G = ctx.state.admin?.governments ?? {}, due = []
  for (const t of treatiesOf(ctx)) if (t.kind === 'Alliance') for (const c of t.parties) if (G[c] && isCountry(ctx, c)) due.push([t, c, keepOf(ctx, c, t)])
  for (const [t, c, want] of due) { if (!(want > 0)) continue
    const paid = Math.min(want, Math.max(0, G[c].ledger ?? 0)); G[c].ledger -= paid; bookFlow(ctx, c, 'alliances', -paid)
    if (paid < want - 1e-9) addReputation(ctx, t.parties.find(x => x !== c), c, -rivalKey(ctx, 'price.unpaid') * (1 - paid / want), 'unpaid-alliance') } }
