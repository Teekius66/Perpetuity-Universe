// client/termFacts.js — what one term changes, as numbers now and after, and one sentence on what it leads to (ui__kb, Interaction Principle 5). Pure, read-only.
// facts(ctx, n, me, spec, by) -> { rows: [{ label, now, then, unit? }], note }. `N(id)` gives names. A number already in force is read from the state; nothing is guessed: a term without a number has only its sentence.
import { tariffRate, ceilingCut, tariffExemption, tradeAccess } from '../modules/diplomacy/tradeActs.js'
import { ownerTradeFactor } from '../modules/diplomacy/border.js'
import { fortsOf } from '../modules/war/forts.js'
import { armyMen, treatyTier, leverage } from '../modules/diplomacy/readouts.js'
import { supportedTier, turnIncome, SPHERES } from '../modules/diplomacy/confederation.js'
import { SPHERE } from './termWords.js'
import { onMap } from '../modules/countries/lifecycle.js'
import { landOf, otherOf } from '../modules/diplomacy/negotiation.js'
import { pairTrade } from './termCatalog.js'
import { wantsFrom } from '../modules/ai/aiTalks.js'
import { actTarget, actWeight } from '../modules/diplomacy/actTerms.js'
import { concessionValue, leavingLand } from '../modules/war/internal.js'
import { commitmentParts, keepOf } from '../modules/diplomacy/rivalry.js'

const sum = a => a.reduce((s, x) => s + x, 0), pct = x => Math.round(x * 1000) / 10
const owned = (ctx, c) => Object.entries(ctx.state.world.provinces).filter(([, p]) => p.owner === c), people = ps => Math.round(sum(ps.map(([, p]) => p.population ?? 0)))
const fortsOn = (ctx, c, regions) => { const mine = new Set(owned(ctx, c).map(([id]) => id).filter(p => !regions?.length || regions.includes(ctx.state.world.regionSnapshot.assignment[p]))); return Object.entries(ctx.state.world.edges).flatMap(([k, e]) => fortsOf(e).filter(f => (f.home ? mine.has(f.home) : k.split(/[~|]/).some(p => mine.has(p))))).length }
const fighting = (ctx, c, not) => ctx.state.war.wars.filter(w => !w.ended && !w.internal && [w.a, w.b].includes(c)).map(w => (w.a === c ? w.b : w.a)).filter(x => x !== not)

/** Share of last turn's trade between two Countries (or of the goods themselves, when nothing was traded) that these embargo terms stop: percent. */
function stopped(ctx, a, b, axes) {
  const t = pairTrade(ctx, a, b), goods = Object.keys(ctx.ruleset.goods ?? {}), worth = g => (t.total > 0 ? (t.out[g] ?? 0) + (t.in[g] ?? 0) : 1), all = sum(goods.map(worth)) || 1
  const cut = g => 1 - ownerTradeFactor(ctx, a, b, g, axes.map(x => ({ grantor: b, grantee: a, axis: x.axis, terms: { ...x.terms, ...(x.terms?.embargo ? { embargo: b } : {}) } })))
  return { share: pct(sum(goods.map(g => worth(g) * cut(g))) / all), value: Math.round(sum(goods.map(g => ((t.out[g] ?? 0) + (t.in[g] ?? 0)) * cut(g)))), total: Math.round(t.total) } }

/** Rows and a note for a list of powers `S` gives `H`. */
function axisFacts(ctx, axes, S, H, N) {
  const rows = [], notes = [], bans = axes.filter(g => g.axis === 'ResourceExportBan'), all = axes.filter(g => g.axis !== 'ResourceExportBan')
  for (const g of all) { const t = g.terms ?? {}
    if (g.axis === 'MilitaryCap') { const men = Math.round(armyMen(ctx, S)); rows.push({ label: `${N(S)}: men in the field`, now: men, then: Math.min(men, t.maxMen ?? men) }); notes.push(men > t.maxMen ? `${N(S)} is over the limit and can raise no more men.` : `${N(S)} can still raise ${Math.round(t.maxMen - men).toLocaleString('en')} men.`) }
    if (g.axis === 'Fortification') { const f = fortsOn(ctx, S, t.regions); rows.push({ label: `${N(S)}: fortified borders`, now: f, then: t.mode === 'dismantle' ? 0 : f }); notes.push(t.mode === 'dismantle' ? 'Its land lies open to an army.' : 'Its defences stop growing.') }
    if (g.axis === 'ForeignPolicy') notes.push(`Every new treaty of ${N(S)} needs the good will of ${N(H)}.`)
    if (g.axis === 'DomainVeto') notes.push(`${N(H)} can refuse new laws of ${N(S)} in ${(t.domains ?? []).length} ${(t.domains ?? []).length === 1 ? 'field' : 'fields'}, as long as it thinks badly of ${N(S)}.`)
    if (g.axis === 'CultureLanguageSovereignty') notes.push(`${N(H)} may choose the ruling nations of ${N(S)}; nations left out will resent it.`)
    if (g.axis === 'LaborMigrationBan') notes.push('People looking for work or food stay where they are, on both sides.') }
  if (bans.length) { const s = stopped(ctx, H, S, bans); rows.push({ label: 'Trade between the two', now: s.total, then: s.total - s.value }); notes.push(`${bans.length} ${bans.length === 1 ? 'good stops' : 'goods stop'} crossing the border, in both directions.`) }
  return { rows, notes } }

/** What the joint spheres and duties do, side by side with what the giver has now. */
function confederationNotes(ctx, spec, me, them, N, add) {
  const notes = [], who = c => (c === me ? 'You' : N(c)), G = c => ctx.state.admin?.governments?.[c] ?? {}, money = {}, spheres = (spec.spheres ?? []).filter(s => SPHERES.includes(s))
  if (spheres.length) notes.push(`On ${spheres.map(s => SPHERE[s].l.toLowerCase()).join(', ')} ${N(them)} may veto what you decide, and you may veto what it decides; you see its decisions a turn ahead.`)
  for (const d of spec.duties ?? []) { const to = d.by === me ? them : me
    if (d.kind === 'money') { money[d.by] = (money[d.by] ?? 0) - d.amount; money[to] = (money[to] ?? 0) + d.amount; if (turnIncome(ctx, d.by) < d.amount) notes.push(`${who(d.by)} took in less than that last turn.`) }
    if (d.kind === 'good') { const held = Math.floor(G(d.by).inventory?.[d.good] ?? 0); add(`${who(d.by)}: ${d.good} in the government stock`, held, Math.max(0, held - d.amount)); notes.push(held < d.amount ? `The stock does not cover even one delivery of ${d.good}.` : `The ${d.good} in stock lasts ${Math.floor(held / d.amount)} ${Math.floor(held / d.amount) === 1 ? 'turn' : 'turns'} without new purchases.`) }
    if (d.kind === 'army' || d.kind === 'protection') add(`Men beside ${to === me ? 'you' : N(to)} ${d.kind === 'army' ? 'in any war' : 'when attacked'}`, Math.round(armyMen(ctx, to)), Math.round(armyMen(ctx, to) + armyMen(ctx, d.by)))
    if (d.kind === 'support') { const rest = Object.keys(ctx.state.countries).filter(c => c !== me && c !== them && onMap(ctx.state.countries[c])), of = c => leverage(ctx, c, rest).diplomatic; add(`${who(to)}: diplomatic leverage over the rest of the world`, Math.round(of(to) * 100) / 100, Math.round((of(to) + of(d.by) * d.amount / 100) * 100) / 100) }
    if (d.kind === 'information') notes.push(`${N(d.by)} helps to find foreign agents in the land of ${N(to)}.`)
    if (d.kind === 'technology') notes.push(supportedTier(ctx, d.by) === supportedTier(ctx, to) ? 'Both armies have the same technology now, so sharing it changes nothing yet.' : `The armies of ${N(to)} fight with the weapons of ${N(d.by)}.`) }
  for (const c of [me, them]) if (money[c]) add(`${who(c)}: treasury income a turn`, Math.round(turnIncome(ctx, c)), Math.round(turnIncome(ctx, c) + money[c]))
  if ((spec.duties ?? []).some(d => ['money', 'good'].includes(d.kind))) notes.push('A delivery that falls short makes the other side think worse of the debtor.')
  return notes }

/** What weighs against the treaty for the other side, heaviest first (diplomacy/rivalry.js), and what speaks for it. */
function weighs(ctx, them, me, spec, N) {
  const c = commitmentParts(ctx, them, me, spec), under = spec.kind === 'Dependency', against = [['base', under ? 'its independence' : 'the promise itself'], ['suspicion', 'its distrust of you'], ['load', spec.kind === 'Cooperation' ? 'the partners it already has' : 'the promises it already keeps'], ['quarrels', 'your quarrels with others']].filter(([k]) => c[k] < -0.05).sort((x, y) => c[x[0]] - c[y[0]]).map(x => x[1])
  return [...(against.length ? [`For ${N(them)} this weighs against it: ${against.join(', ')}.`] : []), ...(c.common > 0.05 ? [under ? 'Its need of protection speaks for it.' : 'You face a common danger, which speaks for it.'] : [])] }

/** Does this law leave the rebels worse off than they are? */
function worsens(ctx, n, entry) { const w = ctx.state.war.wars.find(x => x.id === n.war), bloc = ctx.state.war.blocs?.[w?.b]; return !!bloc && !!entry && concessionValue(ctx, bloc, [entry]) < 0 }
/** What a promised act changes at once. */
function actFacts(ctx, spec, me, N) {
  const rows = [], notes = [], p = spec.act.params ?? {}, A = spec.actor, T = actTarget(ctx, spec), who = c => (c === me ? 'You' : N(c)), { harm } = actWeight(ctx, spec), G = c => ctx.state.admin?.governments?.[c]?.ledger ?? 0
  if (spec.act.type === 'imposeTariff') { const gs = Object.keys(ctx.ruleset.goods ?? {}), now = tariffRate(ctx, A, T); rows.push({ label: `${who(A)}: average tariff on the goods of ${T === me ? 'your country' : N(T)}`, now: pct(now), then: pct(Math.max(0, Math.min(1, now + (gs.length ? harm : 0)))), unit: '%' }) }
  if (spec.act.type === 'improveRelations') rows.push({ label: `${who(A)}: treasury`, now: Math.round(G(A)), then: Math.round(G(A) - p.amount) })
  if (spec.act.type === 'interveneInWar') notes.push(`${who(A)} ${A === me ? 'fight' : 'fights'} beside ${T === me ? 'you' : N(T)} from the next turn on.`)
  if (spec.act.type === 'imposeSanction') { const t = pairTrade(ctx, A, T); rows.push({ label: `Trade between ${N(A)} and ${N(T)} last turn`, now: Math.round(t.total), then: Math.round(t.total - stopped(ctx, A, T, p.axes ?? []).value) }) }
  if (spec.act.type === 'denounceTreaty') { const t = ctx.state.diplomacy.treaties.find(x => x.id === p.id); if (t && t.kind !== 'Sanction') notes.push(`${T === me ? 'You get' : `${N(T)} gets`} a cause for war against ${A === me ? 'you' : N(A)}.`) }
  if (['recognizeBloc', 'imposeSanction', 'proposeTreaty'].includes(spec.act.type) && T) notes.push(`${T === me ? 'You' : N(T)} will hold it against ${A === me ? 'you' : N(A)}.`)
  notes.push('It is carried out once, when the deal is signed.'); return { rows, notes } }

export function termFacts(ctx, n, spec, by, me, N) {
  const other = otherOf(n, by), them = otherOf(n, me), rows = [], notes = [], add = (label, now, then, unit) => rows.push({ label, now, then, unit }), trade = spec.kind === 'Cooperation' && spec.axes?.find(g => g.axis === 'TradeAccess')?.terms
  const mean = (x, y) => pct(tariffRate(ctx, x, y)), side = c => (c === me ? 'You' : N(c))
  if (trade?.embargo) for (const c of [me, them]) { const s = stopped(ctx, c, trade.embargo, spec.axes); add(`${side(c)}: trade with ${N(trade.embargo)}`, s.total, s.total - s.value) }
  else if (typeof trade?.tariffCap === 'number' || trade?.goodCaps) { for (const [c, o] of [[me, them], [them, me]]) add(`${side(c)}: average tariff on ${o === me ? 'your' : `${N(o)}\u2019s`} goods`, mean(c, o), pct(tariffRate(ctx, c, o) - ceilingCut(ctx, c, o, trade)), '%')
    notes.push('Tariffs may still be lower than the limit. Cheaper crossing means more goods and less income from the border.') }
  else if (trade?.access >= 100 && trade.exemption >= 100 && !trade.goods) { for (const [c, o] of [[me, them], [them, me]]) add(`${side(c)}: average tariff on ${o === me ? 'your' : `${N(o)}\u2019s`} goods`, mean(c, o), 0, '%'); add('Open market between you', pct(tradeAccess(ctx, me, them)), 100, '%')
    const shut = [me, them].filter(c => (ctx.state.admin?.governments?.[c]?.borderPolicy ?? 1) < 1); notes.push('Your trade zones can then grow over the border into one market, so prices become the same on both sides.', shut.length ? `This needs a fully open border policy, which ${shut.map(c => (c === me ? 'you do' : `${N(c)} does`)).join(' and ')} not have now.` : 'An embargo, or a special tariff between you, closes it again.') }
  else if (trade?.exemption) { const x = Math.max(tariffExemption(ctx, me, them), trade.goods ? 0 : trade.exemption / 100), cut = r => (trade.goods ? r * (1 - trade.goods.length / Object.keys(ctx.ruleset.goods).length * trade.exemption / 100) : tariffExemption(ctx, me, them) < 1 ? r / (1 - tariffExemption(ctx, me, them)) * (1 - x) : 0)
    for (const [c, o] of [[me, them], [them, me]]) add(`${side(c)}: average tariff on ${o === me ? 'your' : `${N(o)}\u2019s`} goods`, mean(c, o), Math.round(cut(mean(c, o)) * 10) / 10, '%'); notes.push('It also covers tariffs set later.') }
  else if (trade?.access) { const now = pct(tradeAccess(ctx, me, them)); add('Open market between you', now, Math.max(now, trade.access), '%'); notes.push('Smaller price differences are enough to move goods, so prices on both sides come closer.') }
  else if (spec.kind === 'Cooperation') notes.push('No number changes by itself. The people of both sides see a friendly treaty, which makes later ones easier to accept.')
  if (trade && !trade.embargo) for (const [c, o] of [[me, them], [them, me]]) { const w = wantsFrom(ctx, c, o), list = [...w.tariffed, ...w.free]; if (list.length) notes.push(`${c === me ? 'Your people' : `The people of ${N(c)}`} at the border lack goods that ${o === me ? 'you sell' : `${N(o)} sells`}: ${list.slice(0, 4).join(', ')}${list.length > 4 ? ` and ${list.length - 4} more` : ''}.`) }
  if (spec.kind === 'Sanction') { const s = stopped(ctx, by, other, spec.axes); add('Trade between you', s.total, s.total - s.value); notes.push('Their markets lose your goods, and yours lose theirs.') }
  if (spec.kind === 'Demand') { const f = axisFacts(ctx, spec.axes, other, by, N); rows.push(...f.rows); notes.push(...f.notes) }
  if (spec.kind === 'Dependency') { const S = spec.overlord === by ? other : by, f = axisFacts(ctx, spec.axes ?? [], S, spec.overlord, N); rows.push(...f.rows); notes.push(...f.notes, `Attacking ${N(S)} or breaking the treaty gives a strong cause for war.`) }
  if (spec.kind === 'Confederation') { const f = axisFacts(ctx, spec.axes ?? [], them, me, N), g = axisFacts(ctx, spec.axes ?? [], me, them, N); rows.push(...f.rows, ...g.rows.filter(x => !f.rows.some(y => y.label === x.label))); notes.push('War between you is ruled out, and others negotiate with you as one side.', ...confederationNotes(ctx, spec, me, them, N, add)) }
  if (spec.kind === 'Alliance') { const men = c => Math.round(armyMen(ctx, c)), mine = men(me), theirs = men(them)
    if (spec.tier === 'Guarantee') { const g = spec.guarantor, o = g === me ? them : me; add(`Men who defend ${o === me ? 'you' : N(o)}`, men(o), men(o) + men(g)); notes.push(`${g === me ? 'You go' : `${N(g)} goes`} to war with whoever attacks ${o === me ? 'you' : N(o)}.`) }
    else if (spec.tier === 'BenevolentNeutrality') notes.push('War between you is ruled out while it stands.')
    else { add(spec.tier === 'Coalition' ? `Men against ${N(spec.against)}` : 'Men on your side in a shared war', mine, mine + theirs)
      const w = fighting(ctx, them, me); notes.push(spec.tier === 'Defensive' ? 'An attack on one of you is war with both.' : spec.tier === 'Coalition' ? `If one of you attacks ${N(spec.against)}, the other joins.` : 'Every war of one becomes a war of both.', w.length ? `${N(them)} is at war with ${w.map(N).join(', ')} now.` : `${N(them)} is at war with nobody now.`) }
    if (treatyTier(ctx, me, them) && spec.tier !== 'Guarantee') notes.push('It replaces a lower step of your present alliance.')
    for (const c of [me, them]) { const cost = keepOf(ctx, c, { ...spec, parties: [me, them] }), income = turnIncome(ctx, c); if (cost >= 0.5) add(`${side(c)}: treasury income a turn`, Math.round(income), Math.round(income - cost)) } }
  if ((['Alliance', 'Cooperation', 'Confederation'].includes(spec.kind) && !trade?.embargo) || (spec.kind === 'Dependency' && spec.overlord === me && n.kind !== 'peace')) notes.push(...weighs(ctx, them, me, spec, N))
  if (spec.kind === 'MilitaryAccess') notes.push(`${N(spec.grantor === by ? other : by)} can supply its army through the land of ${N(spec.grantor)}.`)
  if (spec.kind === 'Merger') { const S = spec.senior, L = S === by ? other : by, a = owned(ctx, S), b = owned(ctx, L); add(`Provinces of ${N(S)}`, a.length, a.length + b.length); add(`People of ${N(S)}`, people(a), people(a) + people(b)); notes.push(`${N(L)} ends as a country. Its estates bring their grievances with them.`) }
  if (spec.kind === 'Concession') notes.push(worsens(ctx, n, spec.entry) ? 'This leaves the rebels worse off, so it speaks against signing for them.' : '','It becomes law when the settlement is signed, and the rebels lay down their arms.')
  if (spec.kind === 'Surrender') notes.push('The war ends as your victory. The rebels are held down by martial law for a while and think worse of you, and no law changes.')
  if (spec.kind === 'Act') { const f = actFacts(ctx, spec, me, N); rows.push(...f.rows); notes.push(...f.notes) }
  if (spec.kind === 'Secession') { const w = ctx.state.war.wars.find(x => x.id === n.war), bloc = ctx.state.war.blocs[w?.b], held = (bloc ? leavingLand(ctx, bloc) : []).map(p => [p, ctx.state.world.provinces[p]]), mine = owned(ctx, me)
    add('Your provinces', mine.length, mine.length - held.length); add('Your people', people(mine), people(mine) - people(held)); notes.push('A new country appears on your border.', spec.vassal ? 'It then directs your foreign policy.' : '') }
  return { rows, note: notes.filter(Boolean).join(' ') } }

/** What a list of ceded provinces changes: land, people and Regions of both sides. */
export function cedeFacts(ctx, n, provinces, recipient, me, N, giver = otherOf(n, recipient)) {
  const rows = [], P = ctx.state.world.provinces, given = provinces.map(p => [p, P[p]]), from = new Map(); for (const [p, x] of given) from.set(x.owner, [...(from.get(x.owner) ?? []), [p, x]])
  const line = (c, list, k) => { const own = owned(ctx, c), name = c === me ? 'You' : N(c); rows.push({ label: `${name}: provinces`, now: own.length, then: own.length + k * list.length }, { label: `${name}: people`, now: people(own), then: people(own) + k * people(list) }) }
  line(recipient, given, 1); for (const [c, list] of from) line(c, list, -1)
  const lent = [...from.keys()].filter(c => c !== giver && landOf(ctx, giver, recipient).includes(c)), regions = new Set(provinces.map(p => ctx.state.world.regionSnapshot.assignment[p]))
  return { rows, note: [`The land lies in ${regions.size} ${regions.size === 1 ? 'region' : 'regions'}. The people on it bring their nations, needs and grievances to their new country.`, ...(lent.length ? [`${lent.map(N).join(' and ')} had no say and will think worse of ${giver === me ? 'you' : N(giver)}.`] : [])].join(' ') } }
