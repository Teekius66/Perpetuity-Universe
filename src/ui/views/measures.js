// ui/views/measures.js — the measure editor of the Debate Screen (ui__kb): who it applies to (with a map), taxes, Rights and Duties, goods. No typed values: choices and number fields.
import { h, card } from '../dom.js'
import { app } from '../app.js'
import { geometry, hexPath } from '../hexmap.js'
import { parseCellKey } from '../../kernel/ids.js'
import { estateParts } from '../../kernel/scope.js'

const DIMS = ['nation', 'estate', 'region']
export const blankEditor = () => ({ pick: { nation: new Set(), estate: new Set(), region: new Set() }, raisers: false, values: {}, open: new Set(['who']) })

/** The picked cells and the scope that names them: a shared scope when one exists, else the explicit group of cells. */
export function targetScope(cells, pick, raisers) {
  const has = (c, dim) => !pick[dim].size || (dim === 'estate' ? estateParts(c.estate).some(e => pick.estate.has(e)) : pick[dim].has(c[dim]))
  const list = cells.filter(c => (!raisers || raisers.has(c.key)) && DIMS.every(d => has(c, d)))
  const used = DIMS.filter(d => pick[d].size), one = d => [...pick[d]][0]
  let scope = { kind: 'group', cells: list.map(c => c.key) }
  if (!raisers && used.every(d => pick[d].size === 1)) {
    const kind = { '': 'empire', nation: 'nation', estate: 'estate', region: 'region', 'nation,region': 'nationRegion', 'estate,region': 'estateRegion', 'nation,estate,region': 'cell' }[used.join(',')]
    if (kind) scope = { kind, ...Object.fromEntries(used.map(d => [d, one(d)])) } }
  return { scope, list }
}

export async function measureEditor(d, ui, add) {
  const me = app.me(), [all, map] = await Promise.all([app.q('cells', { country: me }), app.q('map')])
  const cells = all.map(c => ({ ...c, ...parseCellKey(c.key) })), E = ui.editor, V = E.values, rules = app.rules
  const raisers = () => (E.raisers ? new Set(d.issues.flatMap(i => i.header.raisers)) : null), target = () => targetScope(cells, E.pick, raisers())

  // ---- who, with the map
  const regionPop = {}; for (const c of cells) regionPop[c.region] = (regionPop[c.region] ?? 0) + c.population
  const canvas = h('canvas', { class: 'deb-map' }), summary = h('p', { class: 'muted' })
  const mine = Object.values(map.hexes).filter(x => map.provinces[`p:${x.x},${x.y}`]?.owner === me)
  const paint = () => {
    const { list } = target(), hit = {}; for (const c of list) hit[c.region] = (hit[c.region] ?? 0) + c.population
    summary.textContent = `Applies to ${list.length} groups, ${Math.round(list.reduce((s, c) => s + c.population, 0)).toLocaleString('en')} people. Orange: affected provinces (darker = more of the Region's people).`
    if (!mine.length) return
    const g = geometry(map.grid), at = mine.map(x => g.ctr(x.x, x.y)), xs = at.map(p => p[0]), ys = at.map(p => p[1])
    const x0 = Math.min(...xs) - g.s, y0 = Math.min(...ys) - g.s, w = Math.max(...xs) + g.s - x0, hgt = Math.max(...ys) + g.s - y0, k = Math.min(520 / w, 300 / hgt)
    canvas.width = Math.ceil(w * k); canvas.height = Math.ceil(hgt * k)
    const c2 = canvas.getContext('2d'); c2.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
    for (const x of mine) { const [cx, cy] = g.ctr(x.x, x.y), r = map.regions[`p:${x.x},${x.y}`], share = regionPop[r] ? (hit[r] ?? 0) / regionPop[r] : 0
      hexPath(c2, cx, cy, g.s); c2.fillStyle = share ? `rgba(224,110,20,${0.35 + 0.65 * share})` : '#c9c4b8'; c2.fill(); c2.strokeStyle = 'rgba(0,0,0,.3)'; c2.lineWidth = 1 / k; c2.stroke() } }
  const check = (label, on, change) => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', checked: on, onchange: e => { change(e.target.checked); paint() } }), label)
  const dimValues = dim => [...new Set(cells.flatMap(c => (dim === 'estate' ? estateParts(c.estate) : [c[dim]])))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const section = (id, title, ...body) => h('details', { open: E.open.has(id), ontoggle: e => (e.target.open ? E.open.add(id) : E.open.delete(id)) }, h('summary', null, title), ...body)
  const who = card('Who the measure applies to', h('p', { class: 'muted' }, 'Tick to filter; nothing ticked in a row means all of it. One tick in each row is one group.'),
    DIMS.map(dim => section(dim, `${dim[0].toUpperCase()}${dim.slice(1)}s`, h('div', { class: 'deb-checks' }, dimValues(dim).map(v => check(v, E.pick[dim].has(v), on => (on ? E.pick[dim].add(v) : E.pick[dim].delete(v))))))),
    check('only the groups that raised these issues', E.raisers, on => { E.raisers = on }), summary, canvas)

  // ---- inputs
  const number = (key, { def = '', max, step = 1, name = key } = {}) => h('input', { type: 'number', name, class: 'deb-num', min: 0, max, step, value: V[key] ?? def, oninput: e => { V[key] = e.target.value } })
  const given = key => V[key] !== undefined && V[key] !== ''
  const problem = h('p', { class: 'bad' })
  const submit = async acts => { problem.textContent = ''
    if (!acts.length) { problem.textContent = 'Nothing chosen.'; return }
    if (!target().list.length && acts.some(a => a.params.scope || a.params.entries)) { problem.textContent = 'No group matches the ticks.'; return }
    for (const k of Object.keys(V)) delete V[k]
    await add(acts) }

  // ---- taxes
  const pctNow = x => +(x * 100).toFixed(2)
  const taxes = card('Taxes', h('label', null, 'Market ', number('tax.market', { def: pctNow(d.taxNow.market), max: 100 }), ' %'), h('label', null, 'Wealth ', number('tax.wealth', { def: pctNow(d.taxNow.wealth), max: 100 }), ' %'),
    h('button', { 'data-add': 'tax', onclick: () => submit([{ type: 'setTaxLaw', params: { scope: target().scope, market: (V['tax.market'] ?? pctNow(d.taxNow.market)) / 100, wealth: (V['tax.wealth'] ?? pctNow(d.taxNow.wealth)) / 100 } }]) }, 'Add tax law'))

  // ---- Rights and Duties
  const defs = [...rules.rights.map(id => ['rights', id]), ...rules.duties.filter(id => id !== 'Taxation').map(id => ['duties', id])]
  const type = (kind, id) => rules.defs?.[kind]?.[id]?.valueType ?? (kind === 'duties' ? 'amount' : ['Retinue', 'EstateMobility'].includes(id) ? 'scalar' : 'bool')
  const domains = rules.rights.filter(id => id.startsWith('Veto.')).map(id => id.slice(5))
  const lawRow = ([kind, id]) => { const key = `${kind}:${id}`, numeric = ['scalar', 'amount', 'rate'].includes(type(kind, id))
    const control = numeric ? h('span', null, number(key, { max: 100 }), ' %')
      : h('span', { class: 'deb-tri' }, ['add', 'neutral', 'remove'].map(v => h('label', null, h('input', { type: 'radio', name: key, value: v, checked: (V[key] ?? 'neutral') === v, onchange: () => { V[key] = v } }), v[0].toUpperCase() + v.slice(1))))
    return h('div', { class: 'deb-row' }, h('span', null, `${kind === 'rights' ? 'Right' : 'Duty'} · ${id}`), control,
      id === 'Council' ? h('span', { class: 'deb-checks' }, 'blocks: ', domains.map(x => check(x, !!V[`dom.${x}`], on => { V[`dom.${x}`] = on }))) : null) }
  const lawActs = () => { const scope = target().scope, entries = []
    for (const [kind, id] of defs) { const key = `${kind}:${id}`, v = V[key]; if (v === undefined || v === '' || v === 'neutral') continue
      const value = v === 'add' || v === 'remove' ? (id === 'SkilledLabourPermissions' ? (v === 'add' ? 'all' : []) : v === 'add') : Number(v) / 100
      entries.push({ kind, id, scope, value, ...(id === 'Council' && v === 'add' ? { domains: domains.filter(x => V[`dom.${x}`]) } : {}) }) }
    return entries.map(e => ({ type: 'reformRightsDuties', params: { entries: [e] } })) }
  const law = card('Rights and duties', h('div', { class: 'deb-scroll' }, defs.map(lawRow)), h('button', { 'data-add': 'law', onclick: () => submit(lawActs()) }, 'Add chosen laws'))

  // ---- goods
  const COLS = [['tariff', 'Tariff %', 100], ['subsidy', 'Subsidy per unit'], ['floor', 'Price floor'], ['ceiling', 'Price ceiling'], ['req', 'Requisition %', 100], ['grant', 'Grant quantity']]
  const relevant = new Set(d.relevantGoods), goods = [...rules.goods].sort((a, b) => relevant.has(b) - relevant.has(a))
  const goodActs = () => { const scope = target().scope, out = []
    for (const good of goods) { const k = c => `${c}:${good}`, n = c => Number(V[k(c)])
      if (given(k('tariff'))) out.push({ type: 'setTariff', params: { good, rate: n('tariff') / 100 } })
      if (given(k('subsidy'))) out.push({ type: 'setSubsidy', params: { good, perUnit: n('subsidy') } })
      if (given(k('floor')) || given(k('ceiling'))) out.push({ type: 'setPriceBand', params: { good, floor: given(k('floor')) ? n('floor') : null, ceiling: given(k('ceiling')) ? n('ceiling') : null } })
      if (given(k('req'))) out.push({ type: 'placeRequisition', params: { good, amount: n('req') / 100, scope } })
      if (n('grant') > 0) out.push({ type: 'governmentGrant', params: { good, qty: n('grant'), scope } }) }
    return out }
  const goodsCard = card('Goods and tariffs', h('p', { class: 'muted' }, 'Highlighted goods answer the needs under debate. Tariff, subsidy and price band are country-wide; requisition and grant follow the choice of who.'),
    h('div', { class: 'deb-scroll deb-goods' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, ['Good', ...COLS.map(c => c[1])].map(x => h('th', null, x)))),
      h('tbody', null, goods.map(g => h('tr', { class: relevant.has(g) ? 'deb-rel' : '' }, h('td', null, g), COLS.map(([c, , max]) => h('td', null, number(`${c}:${g}`, { max })))))))),
    h('button', { 'data-add': 'goods', onclick: () => submit(goodActs()) }, 'Add chosen goods measures'))
  paint()
  return { el: [who, taxes, law, goodsCard, problem], scope: () => target().scope }
}
