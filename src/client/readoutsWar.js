// client/readoutsWar.js — the wars of a Country for Diplomacy > War (ui__kb, Workspace Specs, World): forces, potential, land taken, and an estimate of who is winning. Derived only.
import { alliesIn } from '../modules/diplomacy/alliedPeace.js'
import { joinFault, warTie } from '../modules/diplomacy/warCalls.js'
import { validate, gate } from '../engine/engine.js'
import { mobilizationPlan } from '../modules/war/mobilization.js'
import { namer } from './negotiationScreen.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp = x => Math.max(-1, Math.min(1, x)), lead = (x, y) => (x + y > 0 ? (x - y) / (x + y) : 0)
/** What the estimate is made of (proposed): each part runs from -1 (all theirs) to 1 (all yours). */
export const BALANCE = { forces: 0.4, potential: 0.3, land: 0.3 }

/** Men of a Country or rebel bloc: under arms (standing, levy), the levy still at home, and the fighting strength of the armies (men x cohesion x supply). */
export function forceOf(ctx, id) {
  const W = ctx.state.war, units = Object.values(W.armies).filter(a => a.owner === id).flatMap(a => a.units.map(u => W.units[u])), men = us => Math.round(sum(us.map(u => u.n)))
  const standing = men(units.filter(u => u.kind === 'standing')), levy = men(units) - standing, home = ctx.state.countries[id] ? Math.round(sum(mobilizationPlan(ctx, id, { kind: 'empire' }).map(p => p.men))) : 0
  return { id, standing, levy, home, men: standing + levy, potential: standing + levy + home, strength: Math.round(sum(units.map(u => u.n * u.cohesion * u.supply))) } }

/** Share of the people of `country` (0-1) that live in provinces held by one of `holders`, and how many provinces. null for a side without land of its own. */
export function conquered(ctx, country, holders) {
  const land = Object.entries(ctx.state.world.provinces).filter(([, p]) => p.owner === country); if (!ctx.state.countries[country] || !land.length) return null
  const lost = land.filter(([id]) => holders.includes(ctx.state.war.occupations[id]?.occupier)), people = l => sum(l.map(([, p]) => p.population ?? 0)), all = people(land)
  return { share: all ? people(lost) / all : lost.length / land.length, provinces: lost.length, of: land.length } }

const total = list => Object.fromEntries(['standing', 'levy', 'home', 'men', 'potential', 'strength'].map(k => [k, sum(list.map(x => x[k]))]))
export const warReadouts = {
  /** `mine`: one row per war of the Country that has not ended; `others`: the wars it has no part in. `balance` from -1 (they win) to 1 (you win), with its `parts`. */
  warDesk(client, ctx, { country: me }) {
    const N = namer(ctx.state), nameOf = id => (ctx.state.countries[id] ? N(id) : 'the rebels'), open = ctx.state.war.wars.filter(w => !w.ended && (!w.internal || ctx.state.war.blocs?.[w.b]?.status === 'active')), talks = Object.values(ctx.state.diplomacy.negotiations ?? {})
    const mine = open.filter(w => [w.a, w.b].includes(me)).map(w => { const enemy = w.a === me ? w.b : w.a, team = side => [side, ...alliesIn(ctx, w, side).map(x => x.country)], us = team(me), them = team(enemy)
      const row = id => ({ ...forceOf(ctx, id), name: nameOf(id), lost: conquered(ctx, id, us.includes(id) ? them : us) }), sides = { us: us.map(row), them: them.map(row) }, a = total(sides.us), b = total(sides.them)
      const parts = { forces: lead(a.strength, b.strength), potential: lead(a.potential, b.potential), land: clamp((sides.them[0].lost?.share ?? 0) - (sides.us[0].lost?.share ?? 0)) }
      return { id: w.id, enemy, name: nameOf(enemy), internal: !!w.internal, active: !!w.active, attacker: w.a === me, since: w.startedTurn ?? null, sides, totals: { us: a, them: b }, parts, balance: sum(Object.entries(BALANCE).map(([k, x]) => x * parts[k])),
        conference: talks.some(n => n.kind === 'peace' && n.war === w.id && n.state === 'open') } })
    const could = (joiner, side, w) => !w.internal && ctx.state.countries[joiner] && warTie(ctx, joiner, side) && !joinFault(ctx, joiner, side, w.id), all = Object.keys(ctx.state.countries).filter(c => c !== me).sort()
    const asked = (ctx.state.diplomacy.calls ?? []), answer = { actor: { kind: 'government', country: me }, type: 'answerCall' }
    for (const m of mine) { const w = open.find(x => x.id === m.id); m.callable = all.filter(c => could(c, me, w)).map(c => ({ id: c, name: N(c) })); m.called = asked.filter(c => c.by === me && c.war === m.id).map(c => ({ name: N(c.to), state: c.state, why: c.reason ?? null })) }
    const calls = asked.filter(c => c.to === me && c.state === 'open').map(c => { const a = { id: 'answer', ...answer, params: { id: c.id, accept: true } }, v = validate(ctx, a), w = ctx.state.war.wars.find(x => x.id === c.war)
      return { id: c.id, by: c.by, name: N(c.by), enemy: w ? nameOf(w.a === c.by ? w.b : w.a) : '', left: Math.max(1, ctx.T('treaty.proposalTTL') - (ctx.state.meta.turn - c.turn)), blocked: !v.ok ? v.reasons?.[0] ?? 'not possible' : gate(ctx, a).blocked ? 'your estates veto it' : null } })
    return { mine, calls, others: open.filter(w => ![w.a, w.b].includes(me)).map(w => ({ id: w.id, a: nameOf(w.a), b: nameOf(w.b), active: !!w.active, help: [w.a, w.b].filter(c => ctx.state.countries[c] && could(me, c, w)).map(c => ({ id: c, name: N(c) })) })) } },
}
