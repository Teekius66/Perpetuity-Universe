// client/measureEdit.js — from a choice of people to a scope, and from a measure in the debate package back to the panel or form it was made with, so that it can be changed there (ui__kb, Debate Screen). No DOM.
import { CROWN, LORD } from './lawWords.js'
import { namedLords } from '../modules/polity/standIn.js'
import { estateParts } from '../kernel/scope.js'
import { DOMAINS } from '../modules/polity/say.js'
export const DIMS = ['nation', 'estate', 'region']
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), noPick = () => ({ nation: new Set(), estate: new Set(), region: new Set() })

/** The picked cells and the scope that names them: a shared scope when one exists, else the explicit group of cells. `fixed` = a Set of cells kept as they are, whatever is ticked. */
export function targetScope(cells, pick, raisers, fixed = null) {
  if (fixed) { const list = cells.filter(c => fixed.has(c.key)); return { scope: { kind: 'group', cells: list.map(c => c.key) }, list } }
  const has = (c, dim) => !pick[dim].size || (dim === 'estate' ? estateParts(c.estate).some(e => pick.estate.has(e)) : pick[dim].has(c[dim]))
  const list = cells.filter(c => (!raisers || raisers.has(c.key)) && DIMS.every(d => has(c, d)) && (!pick.cell?.size || pick.cell.has(c.key)))
  if (pick.cell?.size) { const [c] = list; return { scope: list.length === 1 && !c.estate.includes('+') ? { kind: 'cell', nation: c.nation, estate: c.estate, region: c.region } : { kind: 'group', cells: list.map(x => x.key) }, list } }
  const used = DIMS.filter(d => pick[d].size), one = d => [...pick[d]][0]
  let scope = { kind: 'group', cells: list.map(c => c.key) }
  if (!raisers && used.every(d => pick[d].size === 1)) {
    const kind = { '': 'empire', nation: 'nation', estate: 'estate', region: 'region', 'nation,region': 'nationRegion', 'estate,region': 'estateRegion', 'nation,estate,region': 'cell' }[used.join(',')]
    if (kind) scope = { kind, ...Object.fromEntries(used.map(d => [d, one(d)])) } }
  return { scope, list }
}

/** The ticks that choose the same people as `scope`: {pick, raisers, fixed}. A group no ticks can name is kept as it is in `fixed`. `cells` = [{key, nation, estate, region}], `raisers` = the cells behind the debate. */
export function pickOf(scope, cells, raisers) {
  const pick = noPick()
  if (scope.kind !== 'group') { for (const d of DIMS) if (scope[d]) pick[d].add(scope[d]); return { pick, raisers: false, fixed: null } }
  if (scope.by) return { pick: { ...pick, ...Object.fromEntries(Object.entries(scope.by).map(([d, l]) => [d, new Set(l)])) }, raisers: false, fixed: null }
  const want = new Set(scope.cells), chosen = cells.filter(c => want.has(c.key)), found = list => list.length === chosen.length && list.every(c => want.has(c.key))
  const dims = d => new Set(chosen.flatMap(c => (d === 'estate' ? estateParts(c.estate) : [c[d]]))), all = d => new Set(cells.flatMap(c => (d === 'estate' ? estateParts(c.estate) : [c[d]])))
  for (const d of DIMS) { const x = dims(d); if (x.size < all(d).size) pick[d] = x }
  for (const only of [false, true]) { if (found(targetScope(cells, noPick(), only ? raisers : null).list)) return { pick: noPick(), raisers: only, fixed: null }
    if (found(targetScope(cells, pick, only ? raisers : null).list)) { for (const d of DIMS) { const less = { ...pick, [d]: new Set() }; if (found(targetScope(cells, less, only ? raisers : null).list)) pick[d] = less[d] }      // no tick that changes nothing
      return { pick, raisers: only, fixed: null } } }
  return { pick: noPick(), raisers: false, fixed: want } }

/** A standing choice (dials, propaganda): several ticks stay a filter, single cells stay a list. */
export const standing = (scope, pick) => (scope.kind === 'group' && !pick.cell?.size ? { ...scope, by: Object.fromEntries(DIMS.filter(d => pick[d].size).map(d => [d, [...pick[d]]])) } : scope)
/** The people of a dial entry or of propaganda in words: 'Venz \u00b7 Peasants', 'Regions r1, r2', '5 chosen cells'. */
export function targetLabel(target, cells) {
  if (!target || target.kind === 'empire') return 'Empire'
  if (target.kind === 'item') return target.id
  if (target.kind !== 'group') return DIMS.map(d => target[d]).filter(Boolean).join(' \u00b7 ')
  const { pick, fixed } = pickOf(target, cells), few = l => (l.length > 4 ? `${l.slice(0, 4).join(', ')} and ${l.length - 4} more` : l.join(', '))
  if (fixed) return `${fixed.size} chosen cells`
  return DIMS.filter(d => pick[d].size).map(d => (pick[d].size > 1 ? `${d[0].toUpperCase()}${d.slice(1)}s ${few([...pick[d]])}` : [...pick[d]][0])).join(' \u00b7 ') || 'Empire' }

const pc = x => String(+(x * 100).toFixed(6)), text = x => (x === null || x === undefined ? '' : String(x))
/** The panel values of each measure that has a panel: {id, values}; null when the panel can not show it. */
const VALUES = {
  setTaxLaw: p => ({ id: 'taxes', values: Object.fromEntries(['market', 'wealth'].filter(x => p[x] !== undefined).map(x => [`tax.${x}`, pc(p[x])])) }),
  setTariff: p => (p.good ? { id: 'tariffs', values: { [`${p.border === 'internal' ? 'inner' : 'tariff'}:${p.good}`]: pc(p.rate) } } : null),
  setSubsidy: p => ({ id: 'subsidies', values: { [`subsidy:${p.good}`]: text(p.perUnit) } }),
  setPriceBand: p => ({ id: 'priceBands', values: { [`floor:${p.good}`]: text(p.floor), [`ceiling:${p.good}`]: text(p.ceiling) } }),
  governmentGrant: p => ({ id: 'grantGoods', values: { [`grant:${p.good}`]: text(p.qty), turns: text(p.turns ?? 0), ...(p.order === false ? { order: false } : p.order ? { order: true, orderBy: p.order.qty == null ? 'need' : 'number', orderTurns: text(p.order.turns), ...(p.order.qty == null ? {} : { orderQty: text(p.order.qty) }) } : {}) } }),
  grantWealth: p => ({ id: 'grantWealth', values: { wealth: text(p.amount) } }),
  forgiveDebts: () => ({ id: 'forgiveDebts', values: {} }),
  setAssembly: p => ({ id: 'rights:Assembly', values: p.level === 'empire' ? { 'asm.empire': p.on ? 'on' : 'off' } : Object.fromEntries(p.regions.map(r => [`asm.region:${r}`, p.on ? 'on' : 'off'])) }),
  reformRightsDuties: (p, { goods = [], trades = [], labourPools = [], skilledGoods = [] }) => { const values = {}, kind = p.entries[0]?.kind, laws = new Set(p.entries.map(e => `${e.kind}:${e.id.startsWith('Veto.') ? 'Veto' : e.id}`)), [id] = laws
    if (laws.size !== 1) return null      // each law has a window of its own
    if (id === 'duties:Requisition') return p.entries.some(e => e.precedence) ? null : { id, values: Object.fromEntries(goods.map(g => [`take:${g}`, pc(Math.min(1, p.entries.filter(e => !e.goods || e.goods.includes(g)).reduce((s, e) => s + (e.value ?? 0), 0)))])) }
    if (new Set(p.entries.map(e => e.id)).size < p.entries.length) return null
    for (const e of p.entries) { if (e.kind !== kind || e.id === 'Taxation' || e.precedence) return null
      const v = e.value; if (typeof v === 'number') values[`${kind}:${e.id}`] = pc(v); else if (e.id.startsWith('Veto.') && v) values[`${kind}:${e.id}`] = v === 'weak' ? 'weak' : 'strong'; else if (v === true || v === 'all') values[`${kind}:${e.id}`] = 'add'; else if (v === false || (Array.isArray(v) && !v.length)) values[`${kind}:${e.id}`] = 'remove'; else if (v === null) values[`${kind}:${e.id}`] = 'inherit'; else if (e.id === 'SkilledLabourPermissions' && Array.isArray(v)) { values[`${kind}:${e.id}`] = 'add'; for (const p of trades) values[`trade.${p}`] = v.includes(p) } else return null
      if (e.goods && e.id === 'SkilledLabourDuty') for (const g of skilledGoods) values[`state.${g}`] = e.goods.includes(g)
      else if (e.goods) for (const g of goods) values[`free.${g}`] = e.goods.includes(g)
      if (e.pools) for (const x of labourPools) values[`pool.${x}`] = e.pools.includes(x)
      if (e.id === 'Corvee' && e.suzerain !== undefined) values[LORD] = namedLords(e.suzerain).join() || CROWN
      if (e.binding) values[`bind.${e.id}`] = true
      if (e.domains) for (const x of DOMAINS) if (!e.domains.includes(x)) values[`dom.${e.id}.${x}`] = false }
    return { id, values } },
}
const SCOPED = new Set(['taxes', 'subsidies', 'grantGoods', 'grantWealth', 'forgiveDebts', 'reformRightsDuties'])      // panel ids, and the act of the Rights and Duties
/** How to change a measure of the package: {panel, values, pick, raisers, fixed} for one with a panel, {form, values, pick, ...} for one with an ordinary form, null when it has nothing to set or belongs to another screen.
 *  A form is offered only if it builds the very same measure again from the values. */
export function editOf(act, { cells, raisers, forms, goods, trades, labourPools, skilledGoods }) {
  const p = act.params ?? {}, made = VALUES[act.type]?.(p, { goods, trades, labourPools, skilledGoods })
  if (made) { const scopes = p.entries ? p.entries.map(e => e.scope) : [p.scope ?? (act.type === 'setSubsidy' ? { kind: 'empire' } : undefined)]
    if (!SCOPED.has(made.id) && !SCOPED.has(act.type)) return { panel: made.id, values: made.values, ...pickOf({ kind: 'empire' }, cells, raisers) }
    return scopes[0] && scopes.every(s => same(s, scopes[0])) ? { panel: made.id, values: made.values, ...pickOf(scopes[0], cells, raisers) } : null }
  const f = VALUES[act.type] ? null : forms[act.type]; if (!f || !Object.keys(p).length) return null
  let built = null; try { built = f.build({ ...p }, { scope: p.scope }) } catch { return null }
  const sorted = o => Object.fromEntries(Object.entries(o ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)))
  return !built.error && same(sorted(built.params), sorted(p)) ? { form: act.type, values: { ...p }, ...pickOf(p.scope ?? { kind: 'empire' }, cells, raisers) } : null }
