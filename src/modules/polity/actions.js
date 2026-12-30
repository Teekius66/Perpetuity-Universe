// polity/actions.js — Government action types (with `impact` for gating/acceptance) and the first cell action types.
import { scopeCtx } from '../administration/module.js'
import { covers } from '../../kernel/scope.js'
import { registerReformActions } from './reforms.js'
import { parseCellKey } from '../../kernel/ids.js'
const clamp01 = x => Math.min(1, Math.max(0, x))
const cellsMap = ctx => ctx.state.polity.cells
const entryKey = e => JSON.stringify(e.scope)
const scale = (ctx, c) => Math.max(1, (c.salesValue ?? 0) + c.wealth)
const maxGrievance = (c, needs) => Math.max(0, ...needs.map(n => c.grievance?.[n] ?? 0))
const tax = (ctx, key) => ctx.derive.polity.duty(key, 'Taxation', { market: 0, wealth: 0 })
const EI = 'extraction_investment'

export function registerPolityActions(reg) {
  registerReformActions(reg)
  // ---------------- Government (and Country) actions
  // `axisShift(ctx, a)` (optional) = the act's realized direction on the Portrait axes, evaluated by the engine BEFORE apply and snapshotted on the Decision Log entry (`loads`);
  // `axisLoads` stays the static default (gating stance, older log entries). Tax rise / bigger requisition = Extraction (+1); tax cut / smaller or lifted requisition = Investment (-1). Sign everywhere: + = Pole A.
  reg.register({ id: 'setTaxLaw', module: 'polity', class: 'event', gateDomain: () => 'taxLaw', defaultVisibility: 'public',
    validate: (ctx, a) => { const r = ['market', 'wealth'].map(x => a.params?.[x]).filter(x => x !== undefined); return r.length && r.every(x => typeof x === 'number') ? { ok: true } : { ok: false, reasons: ['a market or wealth rate is required'] } },      // a rate left out stays as it is (designer 2026-12-29)
    costs: () => [], axisLoads: { [EI]: 1 },
    axisShift: (ctx, a) => { const country = a.actor.country, scope = a.params.scope ?? { kind: 'empire' }, sc = scopeCtx(ctx, country); let d = 0, r = 0      // d = value-weighted change of the take, r = plain sum of rate changes (fallback)
      for (const [key, c] of Object.entries(cellsMap(ctx))) { if (ctx.derive.worldmap.regionOwner(parseCellKey(key).region) !== country || !covers(scope, key, sc)) continue
        const cur = tax(ctx, key), { market = cur.market, wealth = cur.wealth } = a.params, dm = market - cur.market, dw = wealth - cur.wealth
        d += dm * (c.salesValue ?? 0) + dw * c.wealth; r += dm + dw }
      const s = d !== 0 ? d : r; return s > 0 ? { [EI]: 1 } : s < 0 ? { [EI]: -1 } : {} },
    impact: (ctx, a, key) => { const scope = a.params.scope ?? { kind: 'empire' }; if (!covers(scope, key, scopeCtx(ctx, a.actor.country))) return { cost: 0, relief: 0 }
      const cur = tax(ctx, key), { market = cur.market, wealth = cur.wealth } = a.params, c = cellsMap(ctx)[key], delta = (market - cur.market) * (c.salesValue ?? 0) + (wealth - cur.wealth) * c.wealth
      return { cost: clamp01(Math.max(0, delta) / scale(ctx, c)), relief: clamp01(Math.max(0, -delta) / scale(ctx, c)) } },
    apply: (ctx, a) => { const country = a.actor.country, law = (ctx.state.polity.law[country] ??= { rights: {}, duties: {} })
      const scope = a.params.scope ?? { kind: 'empire' }, { market, wealth } = a.params, value = { ...(market === undefined ? {} : { market }), ...(wealth === undefined ? {} : { wealth }) }
      const list = (law.duties.Taxation ??= []).flatMap(e => { if (entryKey(e) !== JSON.stringify(scope)) return [e]; const kept = Object.entries(e.value).filter(([x]) => !(x in value)); return kept.length ? [{ ...e, value: Object.fromEntries(kept) }] : [] })      // the rate that is not named keeps its older law
      list.push({ scope, value, declaredTurn: ctx.state.meta.turn }); law.duties.Taxation = list } })
  reg.register({ id: 'setControlAllocation', module: 'administration', class: 'dial', gateDomain: () => 'administration', defaultVisibility: 'public',
    validate: (ctx, a) => (Array.isArray(a.params?.entries) ? { ok: true } : { ok: false, reasons: ['entries required'] }), costs: () => [], impact: () => ({ cost: 0, relief: 0 }),
    apply: (ctx, a) => { ctx.state.admin.governments[a.actor.country].controlDial = { entries: a.params.entries } } })
  reg.register({ id: 'setSpendingDial', module: 'polity', class: 'dial', gateDomain: () => null, defaultVisibility: 'public',
    validate: (ctx, a) => (Array.isArray(a.params?.entries) ? { ok: true } : { ok: false, reasons: ['entries required'] }), costs: () => [],
    apply: (ctx, a) => { ctx.state.admin.governments[a.actor.country].spendingDial = { entries: a.params.entries, reserve: a.params.reserve ?? 0, sink: a.params.sink ?? 'keep' } } })

  // ---------------- Cell actions (availability class: permitted | granted | defiance); chosen by the stance skeleton, gated by rung
  reg.register({ id: 'petition', module: 'polity', class: 'event', cellAvailability: 'permitted', minRung: 1, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    propose: (ctx, key) => { const c = cellsMap(ctx)[key], need = Object.keys(c.grievance ?? {}).sort((a, b) => c.grievance[b] - c.grievance[a])[0]; return need && c.grievance[need] > 0 ? { need } : null },
    utility: (ctx, key, p) => ctx.T('petition.effect') * (cellsMap(ctx)[key].grievance?.[p.need] ?? 0) - 0.01,
    validate: () => ({ ok: true }), apply: (ctx, a) => { (ctx.state.polity.petitions ??= []).push({ cell: a.actor.key, need: a.params.need, turn: ctx.state.meta.turn }) } })
  reg.register({ id: 'taxRefusal', module: 'polity', class: 'commitment', cellAvailability: 'defiance', minRung: 2, defaultVisibility: 'public', costs: () => [], axisLoads: { [EI]: -1 },
    propose: (ctx, key) => { const r = tax(ctx, key); return r.market > 0 || r.wealth > 0 ? {} : null },
    utility: (ctx, key) => { const c = cellsMap(ctx)[key], inv = ctx.derive.polity.compliance(key).involuntary, anger = maxGrievance(c, ['subsistence', 'fairness'])
      const r = tax(ctx, key), burden = clamp01((r.market * (c.salesValue ?? 0) + r.wealth * c.wealth) / scale(ctx, c)); return anger * (1 - inv) - ctx.T('defy.risk') * inv + 0.5 * burden },
    validate: () => ({ ok: true }), apply: (ctx, a) => { const c = cellsMap(ctx)[a.actor.key]; c.defiance = { ...(c.defiance ?? {}), tax: clamp01((a.params.scale ?? 1) * (1 - ctx.derive.polity.compliance(a.actor.key).involuntary)) } } })
  // Strike / Duty-withholding: the cell's Levy and Requisition are not delivered and half that share of its labour stays idle
  reg.register({ id: 'dutyWithholding', module: 'polity', class: 'commitment', cellAvailability: 'defiance', minRung: 2, defaultVisibility: 'public', costs: () => [], axisLoads: { [EI]: -1 },
    propose: (ctx, key) => (Number(ctx.derive.polity.duty(key, 'Levy', 0)) > 0 || Number(ctx.derive.polity.duty(key, 'Requisition', 0)) > 0 ? {} : null),
    utility: (ctx, key) => { const inv = ctx.derive.polity.compliance(key).involuntary; return maxGrievance(cellsMap(ctx)[key], ['subsistence', 'fairness']) * (1 - inv) - ctx.T('defy.risk') * inv },
    validate: () => ({ ok: true }), apply: (ctx, a) => { const c = cellsMap(ctx)[a.actor.key]; c.defiance = { ...(c.defiance ?? {}), duty: clamp01((a.params.scale ?? 1) * (1 - ctx.derive.polity.compliance(a.actor.key).involuntary)) } } })
  reg.register({ id: 'hoard', module: 'polity', class: 'commitment', cellAvailability: 'permitted', minRung: 1, defaultVisibility: 'covert', costs: () => [], axisLoads: {},
    propose: () => ({}), utility: (ctx, key) => (cellsMap(ctx)[key].grievance?.subsistence ?? 0) * 0.5 - 0.05,
    validate: () => ({ ok: true }), apply: (ctx, a) => { cellsMap(ctx)[a.actor.key].hoardFrac = ctx.T('hoard.frac') * (a.params.scale ?? 1) } })
  reg.register({ id: 'buildTradeInfra', module: 'economics', class: 'commitment', cellAvailability: 'permitted', minRung: 0, defaultVisibility: 'public', costs: () => [], axisLoads: { [EI]: -1 },
    propose: (ctx, key) => { const c = cellsMap(ctx)[key]; return ctx.derive.polity.right(key, 'TradeInfraConstruction') !== false && c.wealth > c.population * ctx.T('infra.richPerCap') ? {} : null },
    utility: (ctx, key) => { const c = cellsMap(ctx)[key], cost = Math.min(c.population * ctx.T('infra.costPerCap'), 0.1 * c.wealth); return clamp01(c.wealth / (c.population * ctx.T('infra.richPerCap'))) * 0.1 - cost / Math.max(1, c.wealth) },
    validate: () => ({ ok: true }), apply: (ctx, a) => { const c = cellsMap(ctx)[a.actor.key], cost = Math.min(c.population * ctx.T('infra.costPerCap'), 0.1 * c.wealth)
      c.wealth -= cost; for (const p of ctx.derive.worldmap.regionProvinces(c.region)) ctx.state.economy.tradeInfra[p] = Math.min(100, (ctx.state.economy.tradeInfra[p] ?? 0) + ctx.T('infra.delta') * (a.params.scale ?? 1)) } })
}
