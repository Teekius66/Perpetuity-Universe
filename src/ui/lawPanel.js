// ui/lawPanel.js — one law as a panel (ui__kb, Laws): a Right, a Duty, every kind of Veto, or the Council and the Assemblies, with its name in plain words, what it does, what the chosen people have now, ready choices or sliders, and what the choice changes.
// Used by the law window (views/laws.js) and by the Debate Screen (views/measures.js). Values: `rights:<id>` / `duties:<id>` = 'add' | 'remove' | 'inherit' | a number in per cent, absent = don't change; a Veto takes 'strong' | 'weak' for 'add'; a council seat has its domains (sayPanel.js); `free.<good>` / `trade.<pool>` = false for a good or a trade left out of a list; `take:<good>` = the share of a good that a requisition takes, in per cent.
import { h } from './dom.js'
import { app } from './app.js'
import { slider } from './bundleForm.js'
import { entryFacts, ownRequisition } from '../client/lawBook.js'
import { CROWN, LORD, lawWord } from '../client/lawWords.js'
import { lordsNamed, namedLords } from '../modules/polity/standIn.js'
import { SEAT_IDS, seatTicks, seatDomainsOf, seatNow, VETO_HELP, assemblyEntry, assemblyActs } from './sayPanel.js'

const sum = a => a.reduce((s, x) => s + x, 0), num = x => (Math.abs(x) < 10 ? +x.toFixed(2) : Math.round(x)).toLocaleString('en'), pct = x => `${+(x * 100).toFixed(1)}%`
const numeric = (rules, kind, id) => ['scalar', 'amount', 'rate'].includes(rules.defs?.[kind]?.[id]?.valueType ?? (kind === 'duties' ? 'amount' : ['Retinue', 'EstateMobility'].includes(id) ? 'scalar' : 'bool'))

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
  Corvee: (F, v, has) => { const on = F.labourPools.filter(has), lost = on.some(p => p.worth === null) ? null : sum(on.map(p => p.worth)) * v, part = F.sales > 0 && lost !== null ? lost / F.sales : null
    return `You can reach about ${num(sum(on.map(p => p.workers)))} workers in these pools: about ${num(sum(on.map(p => p.workers)) * v)} of them would work unpaid, and they resent it. ${lost === null ? '' : `They lose about ${num(lost)} of income a turn${part === null ? '' : ` (${pct(Math.min(1, part))} of what they sell)`}. `}They still buy their own food, so those who run out of money go hungry. ${!F.lord ? 'They have no suzerain, so they work for the country: on roads, depots and ruined fortresses.' : Array.isArray(F.lord) ? `What they earn is split by the political Weight of the suzerains in each region: ${Object.entries(F.split(F.lord)).sort((a, b) => b[1] - a[1]).map(([x, part]) => `${x} ${pct(part)}`).join(', ')}. The part of the state goes into roads, depots and ruined fortresses.` : `What they earn goes to the ${F.lord} of their own region, ${num(F.pairs[F.lord]?.lords ?? 0)} people, those of their own nation first.${F.pairs[F.lord]?.served < F.people ? ` ${num(F.people - (F.pairs[F.lord]?.served ?? 0))} of them have no ${F.lord} in their region and work for the country.` : ''}`}` },
  RoadWork: (F, v) => { const men = sum(F.labourPools.map(p => p.workers)), known = F.labourPools.every(p => p.worth !== null), lost = known ? sum(F.labourPools.map(p => p.worth)) * v : null
    return `You can reach about ${num(men)} workers: about ${num(men * v)} of them would build roads unpaid, and they resent it.${known ? ` They lose about ${num(lost)} of income a turn.` : ''} Corvee comes first: both together never take more than all their work.` },
  Hospitality: (F, v) => `They carry up to ${pct(F.lawKeys['law.hosting.share'] * v * F.firm)} of the needs of an army in their region, if all people there owe the same.${F.took.host > 0 ? ` Last turn it cost them ${num(F.took.host)}.` : ' No army of yours was fed by them last turn.'}`,
  LoyaltyOath: (F, v) => `${pct(F.willing)} of them obey willingly now. The oath ${v ? 'adds' : 'would add'} ${pct(F.lawKeys['law.oath.voluntary'])}, and ${v ? 'makes' : 'would make'} each new grievance ${pct(F.lawKeys['law.oath.grievance'])} larger.`,
  TradeInfraConstruction: F => `${F.rich} of these ${F.groups} groups are rich enough to build.`,
}
/** Duties that suzerains pass on to their serfs (polity/standIn.js), and what that means for the chosen people at forced labour `corvee` and size `v`. */
const PASSED = { Levy: 'their trained men', SkilledLabourDuty: 'these goods', Requisition: 'what is asked of them', Corvee: 'their work in these pools', RoadWork: 'their work' }
function passedOn(id, F, v, corvee) {
  if (!PASSED[id] || !(v > 0)) return []
  return [(id === 'Corvee' ? namedLords(F.lord).some(x => F.pairs[x]?.served > 0) : F.serfs > 0) && corvee > 0 ? `Their suzerains who owe the same can make them do it in their place, up to about ${pct(id === 'Corvee' || id === 'RoadWork' ? corvee * v : Math.min(corvee * v, 1 - v))} of ${PASSED[id]} (Corvee ${pct(corvee)} × ${pct(v)}). ${id === 'Corvee' && Array.isArray(F.lord) ? 'Each suzerain can use only its own part of the Corvee. ' : ''}${id === 'Corvee' || id === 'RoadWork' ? 'It is taken from the Corvee they do anyway.' : 'It comes on top of their own share.'}` : null,
    F.suzerains > 0 ? `Those who are suzerains pass this on to their serfs ${id === 'Corvee' ? 'as far as their Corvee allows' : 'who owe it too'}. You get as much as before, but from others.` : null] }
/** The suzerains in the window: those the player ticked, else those in force (`lordsNamed`; null = the state alone). */
const suzerainOf = (V, F) => (V[LORD] === undefined ? F.suzerain : lordsNamed(V[LORD].split(',').filter(Boolean)))
/** What a change of `up` does to their Prestige. */
const standing = (F, up) => (Math.abs(up) >= 0.005 ? h('span', { class: up > 0 ? 'deb-ok' : 'deb-lack' }, `Their Prestige ${up > 0 ? 'rises' : 'falls'} from ${num(F.prestige)} to ${num(F.prestige + up)}. ${up > 0 ? 'They welcome it, and count for more against the others.' : 'They lose standing, and resent it if it is forced on them.'}`) : 'It does not change their Prestige.')
/** Lines under one entry. `v` = the chosen size, null = no change. */
function hints(kind, id, F, v, has = () => true) {
  const own = F.entries[id], e = { ...own, ...(own.reachFor?.[v] ?? {}) }, w = lawWord(kind, id), size = v ?? e.now, up = v === null ? 0 : (kind === 'rights' ? 1 : -1) * e.weight * (v * e.reach - e.reachNow)
  return [MEANS[id]?.(F, size, has), ...(kind === 'duties' ? passedOn(id, F, size, id === 'Corvee' ? size : F.entries.Corvee?.now ?? 0) : []), SEAT_IDS.includes(id) ? seatNow(e) : null, v === null ? null : standing(F, up),
    v !== null && e.reach < 0.999 ? h('span', { class: 'deb-lack' }, `${num(F.people * (1 - e.reach))} of ${num(F.people)} people have a law of their own on this, which stays: choose exactly them to change it.`) : null,
    v !== null && w.inert ? 'It has no other effect in the game yet.' : null].filter(Boolean) }

// ---- Requisition: a share for each good. Laws add up (internal_politics__kb), so each line shows what the other laws take, what this one takes, and both together.
const takeKey = g => `take:${g}`, set = (V, k) => V[k] !== undefined && V[k] !== ''
/** The share of each good this law takes: what the player set, else what it takes today. */
const shares = (goods, V, own) => Object.fromEntries(goods.map(g => [g, set(V, takeKey(g)) ? Math.min(1, Math.max(0, Number(V[takeKey(g)]) / 100)) : own[g] ?? 0]))
/** The entries of one requisition: one for each different share, with its goods; no list when all goods give the same; a lifted law when nothing is taken. */
export function requisitionEntries(byGood, scope) {
  const goods = Object.keys(byGood), sizes = [...new Set(goods.map(g => byGood[g]))].filter(x => x > 0).sort((a, b) => a - b), base = { kind: 'duties', id: 'Requisition', scope }
  return !sizes.length ? [{ ...base, value: null }] : sizes.map(value => { const mine = goods.filter(g => byGood[g] === value); return { ...base, value, ...(mine.length < goods.length ? { goods: mine } : {}) } }) }
function requisitionBody(P, V, F) {
  const e = F.entries.Requisition, w = lawWord('duties', 'Requisition'), G = new Map(F.takenGoods.map(g => [g.id, g])), order = P.goods.filter(g => G.has(g)), own = Object.fromEntries(F.takenGoods.map(g => [g.id, g.mine]))
  const mine = () => shares(order, V, own), all = g => Math.min(1, g.share + mine()[g.id]), got = g => Math.min(g.other + g.made * mine()[g.id], g.made, g.left), known = !F.takenGoods.some(g => g.made === null)
  const told = h('div', { class: 'deb-hint' }), whole = h('span'), rows = h('tbody'), root = h('div', { class: 'law-entry', 'data-law': 'duties:Requisition' }), changed = () => { root.dispatchEvent(new Event('change', { bubbles: true })) }
  const put = (g, x) => { if (x === null) delete V[takeKey(g)]; else V[takeKey(g)] = String(x); draw(); changed() }
  const line = id => { const g = G.get(id), on = set(V, takeKey(id)), now = mine()[id]
    return h('tr', { 'data-good': id, class: P.relevant.has(id) ? 'deb-rel' : on ? 'bf-own' : '' }, h('td', null, id), h('td', { class: 'num' }, g.share > 0.0005 ? pct(g.share) : '—'),
      h('td', { class: 'law-share' }, slider({ label: id, min: 0, max: 100, step: 1, unit: '%' }, +(now * 100).toFixed(1), x => put(id, x), takeKey(id)), on ? h('button', { onclick: () => put(id, null) }, 'Don’t change') : null),
      h('td', { class: 'num' }, pct(all(g))), h('td', { class: 'num' }, known ? num(got(g)) : '—'), h('td', { class: 'num' }, num(g.held))) }
  const draw = () => { const now = mine(), values = Object.values(now), same = values.every(x => Math.abs(x - values[0]) < 0.0005), any = order.some(id => set(V, takeKey(id)))
    root.className = any ? 'law-entry bf-own' : 'law-entry'
    whole.replaceChildren(slider({ label: 'All goods', min: 0, max: 100, step: 1, unit: '%' }, same ? +(values[0] * 100).toFixed(1) : 0, x => { for (const id of order) V[takeKey(id)] = String(x); draw(); changed() }, 'take-all'), same ? '' : h('span', { class: 'muted' }, ' differs from good to good'), any ? h('button', { onclick: () => { for (const id of order) delete V[takeKey(id)]; draw(); changed() } }, 'Don’t change') : '')
    rows.replaceChildren(...order.map(line))
    const full = Math.max(0, ...F.takenGoods.map(all)), lost = known ? sum(F.takenGoods.map(g => got(g) * g.price)) : 0, lifted = any && !values.some(x => x > 0)
    told.replaceChildren(...[!known ? 'What they make is known after the first turn.' : lost > 0 ? `You get goods worth about ${num(lost)} a turn${F.sales > 0 ? `, ${pct(lost / F.sales)} of what they sell` : ''}, and they lose that income.` : null,
      F.takenGoods.some(g => g.share > 0.0005) ? 'Requisitions of several laws add up, never to more than all of a good. A share here changes only the law for exactly these people.' : null, 'What the workshops use up the same turn can not be taken. Your armies use the stock before they buy anything.',
      ...passedOn('Requisition', F, full, F.entries.Corvee?.now ?? 0), any ? standing(F, -e.weight * (full - e.reachNow)) : null,
      lifted ? (Object.values(own).some(x => x > 0) ? 'The requisition for exactly these people is lifted; the others go on.' : 'There is no requisition for exactly these people. To take less from them, change the law for the wider group.') : null].filter(Boolean).map(x => h('div', null, x))) }
  root.append(h('div', null, h('div', null, h('b', null, w.name), h('span', { class: 'muted' }, ` now: ${e.held > 0 ? `up to ${pct(e.now)}` : 'none'}`), h('div', { class: 'muted' }, w.doc)), h('div', { class: 'law-all' }, h('b', null, 'All goods '), whole)), told,
    h('div', { class: 'deb-scroll deb-goods' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, [['Good'], ['Other laws', 'what the laws for wider or narrower groups take, on average'], ['This law', 'the share taken from the target groups'], ['Together'], ['A turn', 'what you get each turn'], ['In stock']].map(([l, t]) => h('th', { title: t ?? null }, l)))), rows)))
  draw(); return root }

/** The Rights and Duties that name a list: what is listed, the words, and the entry the ticks make (for a sized Duty `field` = where its list goes). Values `<mark>.<name>` = false for what is not ticked. */
const LISTS = {
  TariffExemption: { mark: 'free', add: 'Free from tariffs', remove: 'Pays tariffs', title: 'Goods without tariffs for them:', items: F => F.tariffGoods.map(g => ({ id: g.id, label: g.id, on: g.free })), entry: (ids, all) => (!ids.length ? { value: false } : ids.length === all.length ? { value: true } : { value: true, goods: ids }) },
  SkilledLabourDuty: { mark: 'state', field: 'goods', title: 'Goods they make for the state:', items: F => F.stateGoods.map(g => ({ id: g.id, label: g.id, on: g.on })) },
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


/** The choice that turns an entry round, from `entryFacts`: a Veto somebody has goes, one nobody has comes as a weak one; another entry goes when all have it, else all get it. */
export const oppositeOf = (F, id) => { const e = F.entries[id]; return id.startsWith('Veto.') ? (e.held > 0 ? 'remove' : 'weak') : e.held >= F.people * 0.999 ? 'remove' : 'add' }

/** The panel of the law `<kind>:<only>`; 'rights:Veto' = every kind of Veto, 'rights:Assembly' = founding and closing the Council and the Assemblies, for the whole Country. */
export function lawPanel(kind, only) {
  const ids = P => P.rules[kind].filter(id => (only === 'Veto' ? id.startsWith('Veto.') : id === only)), given = (V, k) => V[k] !== undefined && V[k] !== '' && V[k] !== 'keep'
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
      control.replaceChildren(...(sized ? [slider({ label: w.name, min: 0, max: 100, step: 1, unit: '%' }, on && V[key] !== 'inherit' ? Number(V[key]) : +(e.now * 100).toFixed(1), x => set(String(x)), key), on ? h('button', { onclick: () => set(null) }, 'Don’t change') : null].filter(Boolean)
        : [h('span', { class: 'deb-tri' }, ...(veto ? [radio('strong', 'Strong'), radio('weak', 'Weak'), radio('remove', 'None')] : [radio('add', list?.add ?? (kind === 'duties' ? 'On' : 'Grant'))]), radio('keep', 'Don’t change'), ...(veto ? [] : [radio('remove', list?.remove ?? (kind === 'duties' ? 'Off' : 'Take away'))]), radio('inherit', 'As the wider law', e.own ? 'Lifts the law for exactly these people; what holds for the wider group applies to them again' : 'These people have no law of their own on this', !e.own))]))
      if (picks) picks.replaceChildren(...((sized ? v > 0 : V[key] === 'add') ? [ticks(list, F, V, sized ? tell : undefined)] : []))
      if (seat) seat.style.display = V[key] === 'add' ? '' : 'none'
      tell() }
    // Suzerains: every estate that lives beside these people, except their own, and the state. The last tick can not go: without estates the work is the state's
    const lord = id === 'Corvee' ? h('div', { class: 'law-ticks', id: 'corvee-lords' }) : null, chosen = () => { const l = namedLords(suzerainOf(V, F)); return l.length ? l : [CROWN] }
    const drawLords = () => { const now = chosen(), tick = (x, label) => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', value: x, checked: now.includes(x), onchange: ev => { const next = ev.target.checked ? [...now, x] : now.filter(y => y !== x); V[LORD] = (next.length ? next : [CROWN]).join(); drawLords(); if (!given(V, key) || V[key] === 'inherit') set(String(+(e.now * 100).toFixed(1))); else { draw(); row.dispatchEvent(new Event('change', { bubbles: true })) } } }), label)
      lord.replaceChildren(h('div', { title: 'The estates these serfs belong to. They get what the serfs earn, and can make them do their own duties.' }, 'Suzerains:'), h('div', { class: 'deb-checks' }, ...Object.keys(F.pairs).filter(x => F.pairs[x].served > 0 || now.includes(x)).map(x => tick(x, x)), tick(CROWN, 'The state'))) }
    if (lord) drawLords()
    const tell = () => { told.replaceChildren(...hints(kind, id, { ...F, lord: suzerainOf(V, F) }, sizeNow(), has).map(x => h('div', null, x)), ...(V[key] === 'inherit' ? [h('div', null, 'Their own law is lifted; the law for the wider group holds for them again.')] : [])) }
    row.append(h('div', { class: 'law-line' }, h('div', null, h('b', veto ? { class: 'law-name', title: 'Chooses the opposite of what they have now', onclick: () => set(oppositeOf(F, id)) } : null, w.name), h('span', { class: 'muted' }, ` now: ${now}`), h('div', { class: 'muted' }, w.doc)), control), told, ...(lord ? [lord] : []), ...(picks ? [picks] : []), ...(seat ? [seat] : [])); draw(); return row }
  if (only === 'Assembly') return { help: 'Only what you change becomes law.', body: (P, V) => assemblyEntry(P, V), acts: (P, V) => assemblyActs(V) }
  const facts = P => entryFacts(app.client, { country: app.me(), kind, keys: P.keys, scope: P.scope })
  if (only === 'Requisition') return { scoped: true, help: 'Only what you change becomes law.', body: (P, V) => requisitionBody(P, V, facts(P)),
    acts: (P, V) => { const goods = P.rules.goods, some = x => Object.values(x).some(v => v > 0); if (!goods.some(g => set(V, takeKey(g)))) return []
      const told = goods.every(g => set(V, takeKey(g))) && some(shares(goods, V, {})), own = told ? {} : ownRequisition(app.client, { country: app.me(), scope: P.scope }), next = shares(goods, V, own); if (!some(own) && !some(next)) return []
      return [{ type: 'reformRightsDuties', params: { entries: requisitionEntries(next, P.scope) } }] } }
  return { scoped: true, help: only === 'Veto' ? VETO_HELP : 'Only what you change becomes law.',
    /** Fills in the opposite of what the chosen people have; nothing for a size, or where the window holds several entries. */
    opposite: (P, V) => { if (only === 'Veto' || numeric(P.rules, kind, only)) return; const F = facts(P), v = oppositeOf(F, only); if (v === 'add' && LISTS[only]) startTicks(LISTS[only], F, V); V[`${kind}:${only}`] = v },
    body: (P, V) => { const F = facts(P); return h('div', { class: 'law-list' }, ids(P).map(id => entry(P, V, F, id))) },
    acts: (P, V) => ids(P).filter(id => given(V, `${kind}:${id}`)).map(id => { const v = V[`${kind}:${id}`], word = v === 'add' || v === 'remove', veto = v === 'strong' || v === 'weak'
      const list = kind === 'rights' && v === 'add' ? LISTS[id] : null, all = list ? (id === 'TariffExemption' ? P.rules.goods : P.rules.trades) : [], made = list ? list.entry(all.filter(x => V[`${list.mark}.${x}`] !== false), all) : null
      const duty = kind === 'duties' && v !== 'inherit' && Number(v) > 0 ? LISTS[id] : null, every = duty ? (id === 'Corvee' ? P.rules.labourPools : P.rules.skilledGoods) : [], asked = every.filter(x => V[`${duty.mark}.${x}`] !== false)
      const value = duty && !asked.length ? 0 : v === 'inherit' ? null : veto ? v : made ? made.value : word ? (id === 'SkilledLabourPermissions' ? [] : v === 'add') : Number(v) / 100
      return { type: 'reformRightsDuties', params: { entries: [{ kind, id, scope: P.scope, value, ...(made?.goods ? { goods: made.goods } : {}), ...(asked.length && asked.length < every.length ? { [duty.field]: asked } : {}), ...(id === 'Corvee' && value !== null ? { suzerain: suzerainOf(V, facts(P)) } : {}), ...(SEAT_IDS.includes(id) && v === 'add' ? { domains: seatDomainsOf(P, V, id), ...(V[`bind.${id}`] ? { binding: true } : {}) } : {}) }] } } }) } }
