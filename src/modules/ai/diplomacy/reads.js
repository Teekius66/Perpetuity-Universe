// ai/diplomacy/reads.js — the ONLY file of the AI-Diplomacy agent that touches ctx.state / ctx.derive / other modules. Every function takes ctx first; tests inject a fake with the same keys.
// ctx.derive.<module>.<fn> is already bound to ctx by the engine (makeCtx), so it is called WITHOUT ctx here. Spec: ai_diplomacy__spec.md §3
import { atWar } from '../../war/step.js'
import { regard, rivalKey } from '../../diplomacy/rivalry.js'
import { wouldSign, warChain } from '../../diplomacy/treaties.js'
import { worthTrading } from '../aiTalks.js'
import { cellsOfCountry } from '../../worldmap/regions.js'
const zero = { economic: 0, diplomatic: 0, military: 0, cultural: 0 }, sum = a => a.reduce((s, x) => s + x, 0)
const dip = ctx => ctx.derive?.diplomacy, partiesOf = t => t.parties ?? [t.overlord, t.subject, t.target, ...(t.imposers ?? [])].filter(Boolean)
const TIER_RANK = { Grievance: 1, Rights: 2, Sovereignty: 3, Existential: 4 }
export const reads = {
  countries: ctx => Object.keys(ctx.state.countries).filter(c => !ctx.state.countries[c].mergedInto && ctx.state.countries[c].dissolved === undefined && !ctx.state.countries[c].landless).sort(),
  isPlayer: (ctx, c) => !!ctx.state.countries[c]?.isPlayer,
  turn: ctx => ctx.state.meta.turn,
  opinion: (ctx, a, b) => ctx.derive.countries?.opinion?.(a, b) ?? ctx.ruleset.aiDiplomacy?.initialOpinion?.[`${a}>${b}`] ?? 0,
  leverage: (ctx, a, b) => dip(ctx)?.leverage?.(a, b) ?? zero,                       // a's leverage over b, per category, never summed here
  reputation: (ctx, a, b) => dip(ctx)?.reputation?.(a, b) ?? 0,                      // observer a's belief about subject b
  regard: (ctx, a, b) => regard(ctx, a, b),                                            // the same less the standing suspicion (diplomacy/rivalry.js)
  rival: (ctx, a, b) => regard(ctx, a, b) <= rivalKey(ctx, 'rival.at'),
  wants: (ctx, a, p) => wouldSign(ctx, a, { ...p, from: a, axes: p.axes ?? [] }),            // would `a` sign its own offer? A treaty has a price for the one who offers it too
  cbs: (ctx, holder, target) => dip(ctx)?.activeCBs?.(holder, target) ?? [],
  bestCBRank: (ctx, a, b) => Math.max(0, ...reads.cbs(ctx, a, b).map(c => TIER_RANK[c.tier] ?? 0)),
  warForbidden: (ctx, a, b) => !!dip(ctx)?.warForbidden?.(a, b),
  treatyTier: (ctx, a, b) => dip(ctx)?.treatyTier?.(a, b) ?? null,
  broken: (ctx, a, b) => (ctx.state.diplomacy?.treaties ?? []).filter(t => t.status === 'broken' && t.breach?.by === b && (t.parties ?? []).includes(a)).map(t => ctx.state.meta.turn - t.breach.turn),   // ages of the treaties b broke with a
  ledger: (ctx, a) => ctx.state.admin?.governments?.[a]?.ledger ?? 0,
  tradeAccess: (ctx, a, b) => dip(ctx)?.tradeAccess?.(a, b) ?? 0,                         // Trade Agreement access in force, 0..1
  exemption: (ctx, a, b) => dip(ctx)?.tariffExemption?.(a, b) ?? 0,                      // Tariff Exemption in force (all goods), 0..1
  worthTrading: (ctx, a, b, terms) => worthTrading(ctx, a, b, terms),                    // would the agreement change anything? (kb Rule 20)
  tradeDep: (ctx, a, b) => dip(ctx)?.tradeDependency?.(a, b) ?? 0,
  power: (ctx, c) => dip(ctx)?.power?.(c) ?? 1,
  treaties: (ctx, c) => (dip(ctx)?.treaties?.() ?? []).filter(t => partiesOf(t).includes(c)),
  tariffAsym: (ctx, a, b) => ctx.derive.economics?.tariffAsymmetry?.(a, b) ?? 0,     // not implemented in Economics yet
  portrait: (ctx, c) => ctx.derive.polity?.amalgam?.(c) ?? {},
  atWar: (ctx, a, b) => atWar(ctx, a, b),
  /** -1..1: the power of everybody who would fight on `a`'s side against that of everybody who would stand by `b`, the alliances of both included. */
  odds: (ctx, a, b) => { const { attackers, defenders } = warChain(ctx, { a, b }), p = l => sum(l.map(c => reads.power(ctx, c))), x = p(attackers), y = p(defenders); return x + y > 0 ? (x - y) / (x + y) : 0 },
  borders: (ctx, a, b) => !!dip(ctx)?.landBorders?.()?.[a]?.[b],
  /** Turns since `a` last fought, 0 while it does (an internal war counts), Infinity when it never has. */
  peaceFor: (ctx, a) => Math.min(Infinity, ...(ctx.state.war.wars ?? []).filter(w => [w.a, w.b].includes(a)).map(w => (w.ended === undefined || w.ended === null || w.ended === false ? 0 : ctx.state.meta.turn - w.ended))),
  regions: (ctx, c) => [...new Set(cellsOfCountry(ctx, c).map(([, x]) => x.region))].sort(),
  regionPop: (ctx, r) => sum(ctx.derive.worldmap.regionProvinces(r).map(p => ctx.state.world.provinces[p].population)),
  targetScale: (ctx, r) => dip(ctx)?.targetScale?.(r) ?? 1,
  opThreshold: (ctx, p) => dip(ctx)?.opThreshold?.(p) ?? Infinity,
  detection: (ctx, c, r) => dip(ctx)?.detectionStrength?.(c, r) ?? 0,                // exact in alpha (kb Rule 11)
  espionageFree: (ctx, c) => dip(ctx)?.espionageFree?.(c) ?? 0,
  conceal: (ctx, which, level) => ctx.T(level ? `conceal.${which}.${level}` : `conceal.${which}`),
  hasCommitment: (ctx, a, type, match) => (ctx.state.commitments ?? []).some(c => c.actor?.country === a && c.type === type && Object.entries(match).every(([k, v]) => c.params?.[k] === v)),
  inboundProposals: (ctx, c) => (ctx.state.diplomacy?.proposals ?? []).filter(p => p.to === c && p.status === 'pending' && !p.accepted),
  registered: (ctx, type) => !!ctx.registry?.types?.has(type),
  validate: (ctx, order) => { const t = ctx.registry?.types?.get(order.type); if (!t) return false; try { return (t.validate?.(ctx, order) ?? { ok: true }).ok !== false } catch { return false } },
}
