// ui/lawPanel.js — the Rights and the Duties as a panel (ui__kb, Laws): every entry with its name in plain words, what it does, what the chosen people have now, ready choices or a slider, and what the choice changes.
// Used by the law window (views/laws.js) and by the Debate Screen (views/measures.js). Values: `rights:<id>` / `duties:<id>` = 'add' | 'remove' | 'inherit' | a number in per cent, absent = don't change; a Veto takes 'strong' | 'weak' for 'add'; a council seat has its domains (sayPanel.js); `free.<good>` / `trade.<pool>` = false for a good or a trade left out of a list.
import { h } from './dom.js'
import { app } from './app.js'
import { slider } from './bundleForm.js'
import { entryFacts } from '../client/lawBook.js'
import { RIGHT_GROUPS, lawWord } from '../client/lawWords.js'
import { SEAT_IDS, seatTicks, seatDomainsOf, seatNow, vetoLine, VETO_HELP, assemblyEntry, assemblyActs } from './sayPanel.js'

const sum = a => a.reduce((s, x) => s + x, 0), num = x => (Math.abs(x) < 10 ? +x.toFixed(2) : Math.round(x)).toLocaleString('en'), pct = x => `${+(x * 100).toFixed(1)}%`
const open = new Set()                                                          // the groups the player unfolded or folded, kept between openings
const numeric = (rules, kind, id) => ['scalar', 'amount', 'rate'].includes(rules.defs?.[kind]?.[id]?.valueType ?? (kind === 'duties' ? 'amount' : ['Retinue', 'EstateMobility'].includes(id) ? 'scalar' : 'bool'))

const sameShare = l => l.every(g => Math.abs(g.share - l[0].share) < 0.0005)
/** The largest share of any good that a requisition of size `v` and the other laws add up to. */
const takenInAll = (F, v, has) => Math.max(0, ...F.takenGoods.map(g => Math.min(1, g.share + (has(g) ? v : 0))))
/** What the size `v` (0..1) of an entry means for the chosen people, from `entryFacts`. */
const MEANS = {
  Levy: (F, v) => `${num(F.trained)} trained men live there and you can reach about ${num(F.called)} of them: this calls up about ${num(F.called * v)}. Men in the army do no other work.`,
  Retinue: (F, v) => `${num(F.trained)} trained men live there: about ${num(F.trained * v)} would follow them instead of you if they rebelled.`,
  EstateMobility: (F, v) => `Each turn about ${num(F.people * F.mobilityShare * v)} of ${num(F.people)} people could change estate, where the limits allow it.`,
  Demotion: (F, v) => (F.indebted.groups ? `${F.indebted.groups} groups (${num(F.indebted.people)} people) owe more than they own${v > 0 ? ' and would start to sink' : ''}.` : 'None of them owe more than they own: nobody is hit today.'),
  MarketAccess: (F, v) => (F.bought === null ? 'What they buy is known after the first turn.' : v ? `They bought goods for ${num(F.bought)} last turn.` : `They bought goods for ${num(F.bought)} last turn. Without the market they lose all of it, and hunger and unrest follow.`),
  Lending: (F, v) => `They have lent ${num(F.lent)}.${v ? '' : ' Old loans stay; there will be no new ones, so credit gets dearer.'}`,
  LocalJurisdiction: (F, v) => (F.tolls > 0 ? `Their tolls brought them ${num(F.tolls)} last turn${v ? '' : ', which they would lose'}.` : v ? 'They will take a toll on goods that enter their trade zone; the others there pay it.' : null),
  ForeignTradeAccess: (F, v) => (v ? null : 'They get no share of the gain from exports, and go without where a good comes only from abroad.'),
  TariffExemption: (F, v) => (F.tariffs === null ? 'What they pay is known after the first turn.' : `They paid ${num(F.tariffs)} in state tariffs last turn. What they no longer pay is lost to you, not moved to the others.`),
  MarriageAutonomy: (F, v) => (v ? null : `Each unit of Control holds them as firmly as ${num(1 / (1 - F.lawKeys['law.marriage.control']))} units do now. Moving between estates slows to ${pct(F.lawKeys['law.marriage.mobility'])}, and they miss their freedom.`),
  LegalImmunity: (F, v) => (v ? `Taxes and duties reach ${pct(F.lawKeys['law.immunity.control'])} less of them, however much Control you spend. Today they reach ${pct(F.firm)}.${F.neighbours > 0 ? ` ${num(F.neighbours)} neighbours feel less safe.` : ''}` : `Taxes and duties reach ${pct(F.firm)} of them today.`),
  SkilledLabourPermissions: F => `${num(F.trades.reduce((s, t) => s + t.workers, 0))} of them have a skilled trade.`,
  SkilledLabourDuty: (F, v, has) => `${F.stateGoods.every(g => g.worth === null) ? 'What they make is known after the first turn.' : `At this size you get goods worth about ${num(sum(F.stateGoods.filter(has).map(g => g.worth)) * v)} a turn, and they lose that income.`}${F.took.state > 0 ? ` Last turn it was ${num(F.took.state)}.` : ''}`,
  Requisition: (F, v, has) => { const got = g => Math.min(g.other + (has(g) ? g.made * v : 0), g.made, g.left), army = 'Your armies use the stock before they buy anything.', others = F.takenGoods.filter(g => g.share > 0.0005), all = g => Math.min(1, g.share + (has(g) ? v : 0))
    const top = (l, by) => [...l].sort((a, b) => by(b) - by(a)).slice(0, 4), told = others.length ? `Other laws take ${sameShare(others) ? `${pct(others[0].share)} of ${others.length === F.takenGoods.length ? 'all goods' : `${top(others, g => g.share).map(g => g.id).join(', ')}${others.length > 4 ? ` and ${others.length - 4} more` : ''}`}` : top(others, g => g.share).map(g => `${pct(g.share)} of ${g.id}`).join(', ')}. Requisitions add up${v > 0 ? `: together it is ${top(others.filter(has).length ? others.filter(has) : others, all).map(g => `${pct(all(g))} of ${g.id}`).join(', ')}` : ''}, never more than all of it. ` : ''
    if (F.takenGoods.some(g => g.made === null)) return `${told}What they make is known after the first turn. ${army}`
    const lost = sum(F.takenGoods.map(g => got(g) * g.price)), most = top(F.takenGoods.filter(g => got(g) >= 0.5), g => got(g) * g.price)
    if (!(lost > 0)) return `${told}${army}`
    return `${told}You get goods worth about ${num(lost)} a turn${F.sales > 0 ? `, ${pct(lost / F.sales)} of what they sell` : ''}, and they lose that income.${most.length ? ` Mostly ${most.map(g => `${num(got(g))} ${g.id} (you hold ${num(g.held)})`).join(', ')}.` : ''} What the workshops use up the same turn can not be taken. ${army}` },
  Corvee: (F, v, has) => { const on = F.labourPools.filter(has), lost = on.some(p => p.worth === null) ? null : sum(on.map(p => p.worth)) * v, part = F.sales > 0 && lost !== null ? lost / F.sales : null
    return `You can reach about ${num(sum(on.map(p => p.workers)))} workers in these pools: about ${num(sum(on.map(p => p.workers)) * v)} of them would work unpaid, and they resent it. ${lost === null ? '' : `They lose about ${num(lost)} of income a turn${part === null ? '' : ` (${pct(Math.min(1, part))} of what they sell)`}. `}They still buy their own food, so those who run out of money go hungry. ${F.courts ? 'Where there is a local court, the court gets what they earn.' : 'Nobody there holds a local court, so they work on roads and depots.'}` },
  RoadWork: (F, v) => { const men = sum(F.labourPools.map(p => p.workers)), known = F.labourPools.every(p => p.worth !== null), lost = known ? sum(F.labourPools.map(p => p.worth)) * v : null
    return `You can reach about ${num(men)} workers: about ${num(men * v)} of them would build roads unpaid, and they resent it.${known ? ` They lose about ${num(lost)} of income a turn.` : ''} Corvee comes first: both together never take more than all their work.` },
  Hospitality: (F, v) => `They carry up to ${pct(F.lawKeys['law.hosting.share'] * v * F.firm)} of the needs of an army in their region, if all people there owe the same.${F.took.host > 0 ? ` Last turn it cost them ${num(F.took.host)}.` : ' No army of yours was fed by them last turn.'}`,
  LoyaltyOath: (F, v) => `${pct(F.willing)} of them obey willingly now. An oath of this size adds ${pct(F.lawKeys['law.oath.voluntary'] * v)}, and makes each new grievance ${pct(F.lawKeys['law.oath.grievance'] * v)} larger.`,
  TradeInfraConstruction: F => `${F.rich} of these ${F.groups} groups are rich enough to build.`,
}
/** Duties that holders of a local court pass on to others in their Region (polity/standIn.js), and what that means for the chosen people at forced labour `corvee` and size `v`. */
const PASSED = { Levy: 'their trained men', SkilledLabourDuty: 'these goods', Requisition: 'what is asked of them', Corvee: 'their work in these pools', RoadWork: 'their work' }
function passedOn(id, F, v, corvee) {
  if (!PASSED[id] || !(v > 0)) return []
  return [F.underCourts > 0 && corvee > 0 ? `Holders of a local court in their region who owe the same can make them do it in their place, up to about ${pct(id === 'Corvee' || id === 'RoadWork' ? corvee * v : Math.min(corvee * v, 1 - v))} of ${PASSED[id]} (Corvee ${pct(corvee)} × ${pct(v)}). ${id === 'Corvee' || id === 'RoadWork' ? 'It is taken from the Corvee they do anyway.' : 'It comes on top of their own share.'}` : null,
    F.courtHolders > 0 ? `Those with a local court pass this on to people of their region ${id === 'Corvee' ? 'who owe it too' : 'who owe both this and Corvee'}. You get as much as before, but from others.` : null] }
/** Lines under one entry. `v` = the chosen size, null = no change. */
function hints(kind, id, F, v, has = () => true, corvee = 0) {
  const e = F.entries[id], w = lawWord(kind, id), adds = id === 'Requisition', size = v ?? (adds ? e.mine : e.now), full = adds ? takenInAll(F, size, has) : size, up = v === null ? 0 : (kind === 'rights' ? 1 : -1) * e.weight * ((adds ? full : v * e.reach) - e.reachNow), say = MEANS[id]?.(F, size, has)
  return [say, ...(kind === 'duties' ? passedOn(id, F, full, corvee) : []), SEAT_IDS.includes(id) ? seatNow(e) : null, v === null ? null : Math.abs(up) >= 0.005 ? h('span', { class: up > 0 ? 'deb-ok' : 'deb-lack' }, `Their Prestige ${up > 0 ? 'rises' : 'falls'} from ${num(F.prestige)} to ${num(F.prestige + up)}. ${up > 0 ? 'They welcome it, and count for more against the others.' : 'They lose standing, and resent it if it is forced on them.'}`) : 'It does not change their Prestige.',
    v !== null && e.reach < 0.999 ? h('span', { class: 'deb-lack' }, `${num(F.people * (1 - e.reach))} of ${num(F.people)} people have a law of their own on this, which stays: choose exactly them to change it.`) : null,
    v !== null && w.inert ? 'It has no other effect in the game yet.' : null].filter(Boolean) }
/** The Rights and Duties that name a list: what is listed, the words, and the entry the ticks make (for a sized Duty `field` = where its list goes). Values `<mark>.<name>` = false for what is not ticked. */
const LISTS = {
  TariffExemption: { mark: 'free', add: 'Free from tariffs', remove: 'Pays tariffs', title: 'Goods without tariffs for them:', items: F => F.tariffGoods.map(g => ({ id: g.id, label: g.id, on: g.free })), entry: (ids, all) => (!ids.length ? { value: false } : ids.length === all.length ? { value: true } : { value: true, goods: ids }) },
  SkilledLabourDuty: { mark: 'state', field: 'goods', title: 'Goods they make for the state:', items: F => F.stateGoods.map(g => ({ id: g.id, label: g.id, on: g.on })) },
  Requisition: { mark: 'take', field: 'goods', title: 'Goods that are taken:', items: F => F.takenGoods.map(g => ({ id: g.id, label: g.id, on: g.on })) },
  Corvee: { mark: 'pool', field: 'pools', title: 'Labour pools under Corvee:', items: F => F.labourPools.map(p => ({ id: p.id, label: `${p.id} (${num(p.workers)})`, on: p.on })) },
  SkilledLabourPermissions: { mark: 'trade', add: 'Choose the trades', remove: 'Close all', title: 'Trades open to them:', items: F => F.trades.map(t => ({ id: t.id, label: `${t.id} (${num(t.workers)})`, on: t.open })), entry: (ids, all) => ({ value: ids.length === all.length ? 'all' : ids }) },
}
/** The ticks of a list, with one tick for all of them. `changed` is called after each tick. */
function ticks(L, F, V, changed = () => {}) {
  const items = L.items(F), at = x => `${L.mark}.${x.id}`, has = x => V[at(x)] !== false, all = h('input', { type: 'checkbox', onchange: e => { for (const x of items) V[at(x)] = e.target.checked; draw(); changed() } }), box = h('div', { class: 'deb-checks' }), count = h('span', { class: 'muted' })
  const draw = () => { const n = items.filter(has).length; all.checked = n === items.length; all.indeterminate = n > 0 && n < items.length; count.textContent = `${n} of ${items.length}`
    box.replaceChildren(...items.map(x => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', checked: has(x), onchange: e => { V[at(x)] = e.target.checked; draw(); changed() } }), x.label))) }
  draw(); return h('div', { class: 'law-ticks' }, h('div', null, L.title, ' ', h('label', { class: 'deb-check' }, all, '(Un)select all'), ' ', count), box) }
/** The ticks when the player starts: what these people have now, or everything when they have nothing yet. */
function startTicks(L, F, V) { const items = L.items(F); if (items.some(x => V[`${L.mark}.${x.id}`] !== undefined) || !items.some(x => x.on)) return
  for (const x of items) V[`${L.mark}.${x.id}`] = x.on }


/** `only` = the one entry the panel shows (a window for a single law). */
export function lawPanel(kind, only = null) {
  const ids = P => P.rules[kind].filter(id => (only === 'Veto' ? id.startsWith('Veto.') : only ? id === only : id !== 'Taxation')), given = (V, k) => V[k] !== undefined && V[k] !== '' && V[k] !== 'keep'
  function entry(P, V, F, id) {
    const key = `${kind}:${id}`, w = lawWord(kind, id), e = F.entries[id], sized = numeric(P.rules, kind, id), told = h('div', { class: 'deb-hint' }), control = h('span'), row = h('div', { class: 'law-entry', 'data-law': key })
    const held = e.held, now = sized ? (held <= 0 ? 'none' : `${pct(e.now)}${held < F.people * 0.999 ? ' on average' : ''}`) : held <= 0 ? 'nobody' : held >= F.people * 0.999 ? 'everyone' : `${num(held)} of ${num(F.people)} people`
    const list = LISTS[id] ?? null, has = x => !list || (V[`${list.mark}.${x.id}`] ?? (given(V, key) || x.on || !list.items(F).some(y => y.on))) !== false, picks = list && h('div')
    const set = v => { if (list && v !== null && v !== 'remove' && v !== 'inherit') startTicks(list, F, V); if (v === null) delete V[key]; else V[key] = v; draw(); row.dispatchEvent(new Event('change', { bubbles: true })) }
    const seat = SEAT_IDS.includes(id) ? seatTicks(P, V, id) : null, veto = id.startsWith('Veto.')
    const sizeNow = () => (!given(V, key) || V[key] === 'inherit' ? null : V[key] === 'add' || V[key] === 'strong' ? 1 : V[key] === 'weak' ? 0.5 : V[key] === 'remove' ? 0 : Number(V[key]) / 100)
    const draw = () => { const on = given(V, key), v = sizeNow()
      row.className = on ? 'law-entry bf-own' : 'law-entry'
      const radio = (x, label, title, off = false) => h('label', { title, class: off ? 'deb-same' : '' }, h('input', { type: 'radio', disabled: off, name: `law.${key}`, value: x, checked: (V[key] ?? 'keep') === x, onchange: () => set(x === 'keep' ? null : x) }), label)
      control.replaceChildren(...(sized ? [slider({ label: w.name, min: 0, max: 100, step: 1, unit: '%' }, on && V[key] !== 'inherit' ? Number(V[key]) : +((e.mine ?? e.now) * 100).toFixed(1), x => set(String(x)), key), on ? h('button', { onclick: () => set(null) }, 'Don’t change') : null].filter(Boolean)
        : [h('span', { class: 'deb-tri' }, ...(veto ? [radio('strong', 'Strong'), radio('weak', 'Weak'), radio('remove', 'None')] : [radio('add', list?.add ?? 'Grant')]), radio('keep', 'Don’t change'), ...(veto ? [] : [radio('remove', list?.remove ?? 'Take away')]), radio('inherit', 'As the wider law', e.own ? 'Lifts the law for exactly these people; what holds for the wider group applies to them again' : 'These people have no law of their own on this', !e.own))]))
      if (picks) picks.replaceChildren(...((sized ? v > 0 : V[key] === 'add') ? [ticks(list, F, V, sized ? tell : undefined)] : []))
      if (seat) seat.style.display = V[key] === 'add' ? '' : 'none'
      tell() }
    const tell = () => { const on = given(V, key), v = sizeNow()
      told.replaceChildren(...hints(kind, id, F, v, has, kind !== 'duties' ? 0 : given(V, 'duties:Corvee') && V['duties:Corvee'] !== 'inherit' ? Number(V['duties:Corvee']) / 100 : F.entries.Corvee?.now ?? 0).map(x => h('div', null, x)), ...(id === 'Requisition' && on && !(v > 0) ? [h('div', null, e.own ? 'The requisition for exactly these people is lifted; the others go on.' : 'There is no requisition for exactly these people. To take less from them, change the law for the wider group.')] : []), ...(id === 'Requisition' && e.mixed ? [h('div', { class: on ? 'deb-lack' : 'muted' }, 'Their own law takes different shares of different goods. A change here sets one share for all the goods you tick.')] : []), ...(V[key] === 'inherit' ? [h('div', null, 'Their own law is lifted; the law for the wider group holds for them again.')] : [])) }
    row.append(h('div', { class: 'law-line' }, h('div', null, h('b', null, w.name), h('span', { class: 'muted' }, ` now: ${now}`), h('div', { class: 'muted' }, w.doc)), control), told, ...(picks ? [picks] : []), ...(seat ? [seat] : [])); draw(); return row }
  return { scoped: true, help: only === 'Veto' ? VETO_HELP : 'Only what you change becomes law.',
    body: (P, V) => { const F = entryFacts(app.client, { country: app.me(), kind, keys: P.keys, scope: P.scope }), list = ids(P); if (kind === 'duties' || only) return h('div', { class: 'law-list' }, list.map(id => entry(P, V, F, id)))
      return h('div', { class: 'law-list' }, RIGHT_GROUPS.map((g, i) => { const mine = list.filter(id => lawWord(kind, id).group === g), changed = mine.some(id => given(V, `${kind}:${id}`)) || (i === 0 && assemblyActs(V).length > 0)
        return mine.length ? h('details', { class: 'deb-subgroup', open: changed || (open.has(g) ? open.has(`${g}+`) : i === 0), ontoggle: e => { open.add(g); if (e.target.open) open.add(`${g}+`); else open.delete(`${g}+`) } }, h('summary', null, g), mine.filter(id => !id.startsWith('Veto.')).map(id => entry(P, V, F, id)), i === 0 ? assemblyEntry(P, V) : null, i === 0 ? vetoLine(P, V, F, mine.filter(id => id.startsWith('Veto.')), id => entry(P, V, F, id)) : null) : null })) },
    acts: (P, V) => [...(kind === 'rights' ? assemblyActs(V) : []), ...ids(P).filter(id => given(V, `${kind}:${id}`)).map(id => { const v = V[`${kind}:${id}`], word = v === 'add' || v === 'remove', veto = v === 'strong' || v === 'weak'
      const list = kind === 'rights' && v === 'add' ? LISTS[id] : null, all = list ? (id === 'TariffExemption' ? P.rules.goods : P.rules.trades) : [], made = list ? list.entry(all.filter(x => V[`${list.mark}.${x}`] !== false), all) : null
      const duty = kind === 'duties' && v !== 'inherit' && Number(v) > 0 ? LISTS[id] : null, every = duty ? (id === 'Corvee' ? P.rules.labourPools : id === 'Requisition' ? P.rules.goods : P.rules.skilledGoods) : [], asked = every.filter(x => V[`${duty.mark}.${x}`] !== false)
      const value = (duty && !asked.length) || (id === 'Requisition' && !(Number(v) > 0)) ? (id === 'Requisition' ? null : 0) : v === 'inherit' ? null : veto ? v : made ? made.value : word ? (id === 'SkilledLabourPermissions' ? [] : v === 'add') : Number(v) / 100
      return { type: 'reformRightsDuties', params: { entries: [{ kind, id, scope: P.scope, value, ...(made?.goods ? { goods: made.goods } : {}), ...(asked.length && asked.length < every.length ? { [duty.field]: asked } : {}), ...(SEAT_IDS.includes(id) && v === 'add' ? { domains: seatDomainsOf(P, V, id), ...(V[`bind.${id}`] ? { binding: true } : {}) } : {}) }] } } })] } }
