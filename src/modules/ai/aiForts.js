// ai/aiForts.js — AI-War Rule 17 (ai_war__kb): how an army of a non-player Country gets past enemy fortresses. It goes round them; where there is no way round, or the way is longer than a siege, it reduces the one in front.
import { pathLengths, breachRoute } from '../war/graph.js'
import { atWar } from '../war/step.js'
import { fortsOf, fortController } from '../war/forts.js'
import { objectives } from './aiFormation.js'
/** Everyone the Country is at war with, rebel blocs included. */
export const foesOf = (ctx, cid) => [...Object.keys(ctx.state.countries), ...Object.keys(ctx.state.war.blocs ?? {})].filter(o => o !== cid && atWar(ctx, cid, o))
/** Whether any standing fortress is held by one of `enemies`: without one nothing here needs a search. */
export const fortsHeld = (ctx, enemies) => { const W = ctx.state.war, P = ctx.state.world.provinces
  return Object.values(ctx.state.world.edges ?? {}).some(e => (e.fortress || e.twin) && fortsOf(e).some(f => !f.reduced && enemies.includes(fortController(f, P, W.occupations ?? {})))) }
/** For one idle army: null = march as planned; {siege} = reduce the fortress before it; {to, breach: true} = march before a fortress to reduce it; {to} = the nearest objective that can be reached, when `prefer` cannot. */
export function fortPlan(ctx, army, enemies, prefer) {
  const goals = objectives(ctx, army.owner, enemies); if (!goals.length || goals.includes(army.position)) return null
  const steps = pathLengths(ctx, army.position, army), cost = ctx.T('war.siege.turns'), open = goals.map(p => ({ p, d: steps(p) })).filter(x => x.d !== null).sort((x, y) => x.d - y.d || (x.p < y.p ? -1 : 1))[0]
  if (!open || open.d > cost + 1) { const way = breachRoute(ctx, army, goals, { cost, foe: c => enemies.includes(c) })
    if (way?.front && (!open || way.dist < open.d)) return way.front === army.position ? { siege: true, breach: true } : { to: way.front, breach: true } }
  return open && steps(prefer) === null ? { to: open.p } : null }
