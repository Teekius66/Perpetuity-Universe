// client/readoutsMobilization.js — what calling up part of the levy gives, per Region (ui__kb: Mobilization window). Derived with the same rules the order uses (war/mobilization.js).
import { gate } from '../engine/engine.js'
import { mobilizationPlan, demobilizable, levyCall, calledUp, covered, calledOn, underArms, standIns, standingShare } from '../modules/war/mobilization.js'
import { needOf } from '../modules/war/logistics.js'
import { needsWeapons } from '../modules/war/pools.js'
import { regionStock } from '../modules/war/stock.js'
import { unitKind } from '../modules/war/kinds.js'
const sum = a => a.reduce((s, x) => s + x, 0), r2 = x => Math.round(x * 100) / 100

export const mobilizationReadouts = {
  /** `levies` = [{scope, share}]. Per line: `owed` men still to come from the full levy, `asked` at the share, `men` really raised (Cold Weapons limit them), `standIns` of them sent in the place of their suzerains, `why` when none is; then the total against a treaty limit.
   *  Cells that a Veto over Military keeps at home (`kept`: those who refuse and their serfs) are not counted; `refusedBy` = whose Veto it is, `barred` = nobody is left to call. `forced` = as if the Vetoes were forced through.
   *  `willing` = count only the cells that answer the call; `deaf` = how many that leaves out. */
  mobilization(client, ctx, { country, levies, willing = false, forced = false }) {
    const W = ctx.state.war, level = ctx.derive.economics.priceLevel(), price = g => (ctx.ruleset.goods[g]?.baseValue ?? 1) * level, perMan = ctx.T('war.field.goodsPerMan'), serving = underArms(ctx), subs = standIns(ctx)
    const upkeep = units => { const goods = needOf(ctx, units); return { coin: r2(sum(Object.entries(goods).map(([g, q]) => q * price(g)))), goods: Object.fromEntries(Object.entries(goods).map(([g, q]) => [g, r2(q)])) } }
    const men = units => Math.round(sum(units.map(u => u.n)))
    const lines = levies.map(({ scope, share }) => {
      const keys = calledOn(ctx, country, scope, willing), region = scope.region, field = demobilizable(ctx, country, scope), deaf = willing ? covered(ctx, country, scope).length - keys.length : 0
      const act = { type: 'mobilize', actor: { kind: 'government', country }, params: { scope, willing } }, verdict = forced ? {} : gate(ctx, act), barred = !!verdict.blocked, refusedBy = verdict.leftHolders ?? (barred ? verdict.holders ?? [] : []), part = verdict.leftShare ?? {}, except = barred ? keys : (verdict.leftOut ?? []).filter(k => !(k in part)), called = keys.filter(k => !except.includes(k))
      const all = levyCall(ctx, called, serving, subs, willing, except, part), levy = part => calledUp(all, part).flatMap(o => Object.entries(o.pools)), count = list => sum(list.map(([, n]) => n))
      const asked = levy(share), parts = share > 0 ? mobilizationPlan(ctx, country, scope, share, willing, except, part).flatMap(g => g.parts) : [], owed = count(levy(1))
      const units = parts.flatMap(p => { const standing = Math.round(p.n * standingShare(ctx, p.cell)); return [{ pool: p.pool, originCell: p.cell, n: standing, kind: 'standing' }, { pool: p.pool, originCell: p.cell, n: p.n - standing, kind: 'levy' }].filter(u => u.n > 0) })
      const raised = men(units), weapons = { need: Math.ceil(count(asked.filter(([p]) => needsWeapons(ctx.ruleset.pools[p]))) * perMan), stock: Math.floor(regionStock(ctx, region, 'Cold Weapons')) }
      const why = raised ? null : barred || (refusedBy.length && !owed) ? 'a Veto over Military refuses' : deaf && !keys.length ? 'its people withhold their Duties' : !owed ? (keys.some(k => Number(ctx.derive.polity.duty(k, 'Levy', ctx.T('war.levy.default'))) > 0) ? (field.length ? 'the whole levy is already in the field' : 'nobody who owes a levy is free and trained') : 'no Levy Duty is laid on anyone here') : count(asked) ? 'no Cold Weapons in stock' : null
      return { scope, region, share, owed, asked: count(asked), men: raised, refusedBy, barred, kept: except.length, deaf, standIns: sum(parts.filter(p => p.for).map(p => p.n)), weapons, why, field: men(field), upkeep: upkeep(units), fieldUpkeep: upkeep(field) } })
    const now = men(Object.values(W.armies).filter(a => a.owner === country).flatMap(a => a.units.map(id => W.units[id]))), raised = sum(lines.map(l => l.men)), cap = ctx.derive.diplomacy?.militaryCap(country) ?? Infinity
    return { lines, total: { men: raised, now, after: now + raised, cap: cap < Infinity ? cap : null, over: raised > 0 && now + raised > cap, coin: r2(sum(lines.map(l => l.upkeep.coin))), field: sum(lines.map(l => l.field)), fieldCoin: r2(sum(lines.map(l => l.fieldUpkeep.coin))) } } },
}
