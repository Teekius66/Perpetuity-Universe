// ui/views/debate.js — the Debate Screen (ui__kb): one package of measures for every debate with the same deadline. The package is the queued `proposeAnswer` order; every change re-queues it.
import { h, badge, bar, card } from '../dom.js'
import { app, renderAll, openDraft } from '../app.js'
import { FORMS } from '../forms.js'
import { debateScreen, debateGroups } from '../../client/debateScreen.js'
import { PackageForecast, forecastLength, unrest } from '../../client/packageForecast.js'
import { PANELS, openPanel, whoCard, blankEditor } from './measures.js'

const ui = { key: null, editor: blankEditor(), forecast: null }
const who = k => k.split('|').join(' · '), pct = x => `${Math.round(x * 100)}%`, count = x => Math.round(x).toLocaleString('en'), same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function openDebateScreen(key) { Object.assign(ui, { key, editor: blankEditor() }); return draw() }
const close = async () => { ui.key = null; ui.forecast?.stop(); document.getElementById('draft').replaceChildren(); document.getElementById('modal').replaceChildren(); await renderAll() }

/** The Measures window, by field: a panel of this screen (`PANELS`, views/measures.js) or an ordinary form (`FORMS`). A form missing from the registry is left out. */
export const MEASURES = {
  Economy: ['taxes', 'tariffs', 'subsidies', 'priceBands', 'requisition', 'grantGoods', 'grantWealth', 'forgiveDebts', 'governmentBuy', 'governmentSell', 'buildWarehouse', 'constructTradeInfra', 'fundIncentive', 'mint', 'borrow', 'setBorderPolicy'],
  'Law and estates': ['rights', 'duties', 'setMobilityGap', 'structuralReform', 'setTitularNations', 'setAssimilationPolicy', 'answerAutonomy', 'directResettlement', 'expel'],
  Diplomacy: ['improveRelations', 'proposeTreaty', 'openNegotiation', 'imposeSanction', 'denounceTreaty', 'recognizeBloc', 'grantFacilitation'],
  'War and peace': ['declareWar', 'proposePeace', 'openPeaceConference'],
}

const scopeText = s => (!s || s.kind === 'empire' ? 'the whole country' : s.kind === 'group' ? `${s.cells.length} chosen groups` : [s.nation, s.estate, s.region].filter(Boolean).join(' · '))
const entryText = e => `${e.value === null ? 'Lift the law on' : e.value === true ? 'Grant' : e.value === false ? 'Forbid' : `Set to ${JSON.stringify(e.value)}:`} ${e.id} for ${scopeText(e.scope)}`
const actText = a => (a.type === 'reformRightsDuties' ? a.params.entries.map(entryText).join('; ')
  : a.type === 'setTaxLaw' ? `Tax ${pct(a.params.market ?? 0)} on market, ${pct(a.params.wealth ?? 0)} on wealth, for ${scopeText(a.params.scope)}`
    : a.type === 'setTariff' ? `Tariff ${pct(a.params.rate)}${a.params.good ? ` on ${a.params.good}` : ''}`
    : a.type === 'setSubsidy' ? `Subsidy of ${a.params.perUnit} per unit of ${a.params.good}`
    : a.type === 'setPriceBand' ? `Price of ${a.params.good}: floor ${a.params.floor ?? 'none'}, ceiling ${a.params.ceiling ?? 'none'}`
    : a.type === 'placeRequisition' ? `Requisition ${pct(a.params.amount)} of ${a.params.good} from ${scopeText(a.params.scope)}`
    : a.type === 'governmentGrant' ? `Grant ${a.params.qty} ${a.params.good} to ${scopeText(a.params.scope)}`
    : a.type === 'grantWealth' && a.params.scope ? `Grant ${count(a.params.amount)} wealth to ${scopeText(a.params.scope)}`
    : a.type === 'forgiveDebts' && a.params.scope ? `Forgive the debts of ${scopeText(a.params.scope)}`
    : `${FORMS[a.type]?.title ?? a.type}: ${Object.entries(a.params ?? {}).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}`)

async function draw() {
  const me = app.me(), d = debateScreen(app.client, { key: ui.key, country: me }), host = document.getElementById('modal')
  if (!d) return close()
  const v = d.vote, player = !!app.client.state.countries[me]?.isPlayer, groups = debateGroups(app.client, me)
  const button = (text, onclick, props = {}) => h('button', { ...props, onclick }, text)
  const drop = async () => { for (const o of app.client.orders.filter(o => o.type === 'proposeAnswer' && o.actor.country === me && d.keys.includes(o.params.questionKey))) await app.client.removeOrder(o.id) }
  const set = async acts => { await drop(); if (acts.length || d.proposed) await app.client.submit({ actor: { kind: 'government', country: me }, type: 'proposeAnswer', params: { questionKey: d.keys[0], questionKeys: d.keys, acts } }); await draw() }
  const has = act => d.acts.some(a => same(a, act))
  // one law per subject and scope: a newer entry for the same tax, Right or good replaces the older one
  const subject = a => (a.type === 'setTaxLaw' ? [a.type, a.params.scope] : a.type === 'reformRightsDuties' ? [a.type, a.params.entries.map(e => [e.kind, e.id, e.scope])]
    : a.params.good ? [a.type, a.params.good, a.params.scope] : a.params.scope ? [a.type, a.params.scope] : a)
  const addAll = acts => set([...d.acts.filter(a => !acts.some(b => same(subject(a), subject(b)))), ...acts]), add = act => addAll([act])
  // a measure the player endorsed is green; one an AI Government put there by itself is orange
  const mineCls = player || d.order ? 'deb-mine' : 'deb-auto'

  const tabs = h('div', { class: 'row deb-tabs' }, groups.map(g => button(`${g.turnsLeft <= 1 ? 'Ends this turn' : `Ends turn ${g.due - 1}`} · ${g.issues.map(i => i.need).join(', ')}`,
    () => { ui.key = g.issues[0].key; ui.editor = blankEditor(); return draw() }, { class: g.due === d.due ? 'tab active' : 'tab' })))

  const chosen = d.acts.map((a, i) => h('div', { class: `deb-measure ${mineCls}` }, h('span', null, actText(a)), v?.entries?.[i]?.sized ? h('span', { class: 'muted' }, `${v.entries[i].gain} gain, ${v.entries[i].pay} pay`) : null,
    d.open ? button('✕', () => set(d.acts.filter((_, j) => j !== i)), { title: 'remove this measure' }) : null))
  const carried = d.carried.map(c => h('div', { class: 'deb-measure deb-carried', title: `proposed as a solution for turn ${c.turn - 1}, but has not been implemented yet` }, h('span', null, actText(c.act)), d.open ? button('Add', () => add(c.act)) : null))
  const pack = card('Your package', chosen.length ? chosen : h('p', { class: 'muted' }, 'Empty: the issues are ignored. Endorse a wanted measure or add one from Measures.'), v?.invalid ? badge(v.invalid, 'bad') : null, carried)

  const wanted = d.suggested.length ? card('Wanted by the estates', d.suggested.map(s => h('div', { class: `deb-measure ${has(s.act) ? 'deb-mine' : 'deb-auto'}` }, h('span', null, actText(s.act), h('span', { class: 'muted' }, ` (for ${s.needs.join(', ')})`)),
    has(s.act) ? badge('endorsed', 'good') : button('Endorse', () => add(s.act))))) : null

  const types = app.client.registry.types
  const openMeasure = async id => { if (PANELS[id]) return openPanel(id, d, ui.editor, addAll)
    const who = FORMS[id].scoped ? await whoCard(d, ui.editor) : null
    return openDraft(id, {}, { ...(who ? { scope: who.scope, top: who.el } : {}), take: order => add({ type: order.type, params: order.params }) }) }
  const measures = d.open ? card('Measures', h('p', { class: 'muted' }, 'Pick a measure to set its details.'), Object.entries(MEASURES).map(([group, list]) => h('div', null, h('h4', null, group), h('div', { class: 'row deb-compose' }, list.filter(t => PANELS[t] || (FORMS[t] && types.has(t))).map(t =>
    button(PANELS[t]?.title ?? FORMS[t].title, () => openMeasure(t), { 'data-measure': t })))))) : null

  // issues the package leaves alone: warned above the scrolling part
  const unmet = d.open ? d.issues.filter(i => !i.addressed) : []
  const warnings = unmet.length ? h('div', { class: 'deb-warn' }, unmet.map(i => h('div', null, `⚠ ${i.need} is not addressed. ${d.acts.length ? 'If this package passes' : 'If nothing is done'}, ${i.header.raisers.length} groups (${count(i.overall.population)} people) gain ${i.header.inaction ? `+${i.header.inaction} unfairness` : 'no new grievance, enough was conceded'}.`))) : null

  const outlook = h('div')
  if (d.open) { const ctx = app.client.viewCtx(), needs = d.issues.map(i => i.need), now = unrest(ctx, me, needs, {})
    for (const i of d.issues) now.needs[i.need] = unrest(ctx, me, [i.need], { [i.need]: i.header.raisers }).needs[i.need]
    if (ui.forecast?.client !== app.client) ui.forecast = new PackageForecast(app.client)
    const show = f => outlook.replaceChildren(forecastCard(d, now, f)), request = { country: me, keys: d.keys, acts: d.acts, turns: forecastLength(d.turnsLeft) }
    show(ui.forecast.get(request, show)) }
  const issues = card(`Issues in this package (${d.issues.length})`, d.issues.map(i => { const x = i.header
    return h('details', { open: i.key === ui.key }, h('summary', null, `${i.need}: ${pct(i.overall.gap)} over compliance, ${count(i.overall.population)} people`),
      h('p', { class: 'muted' }, `Raised by ${x.name.replace(/^[^:]+: /, '')}${x.petition ? ', by petition' : ''}. Debated in the ${x.assembly?.replace(':', ' of ') ?? '—'} assembly.`),
      d.open ? h('div', { class: 'row' }, button('Persuade', () => openDraft('persuade', { questionKey: i.key })), button('Extend', () => openDraft('extendDebates', { questionKey: i.key }))) : null,
      h('details', null, h('summary', null, `Why: by Region (${i.why.length})`), h('div', { class: 'deb-scroll' }, i.why.map(r => h('details', null, h('summary', null, h('span', null, r.region), bar(r.gap, { tone: 'bad' }), h('span', { class: 'muted' }, `${r.population} people`)),
        r.cells.map(c => h('div', { class: 'deb-row' }, h('span', null, `${c.nation} ${c.estate}`), bar(c.gap, { tone: 'bad' }), h('span', { class: 'muted' }, `${c.population}`)))))))) }))

  const group = (title, list, tone) => (list.length ? h('details', null, h('summary', null, `${title} (${list.length} groups)`), h('div', { class: 'deb-scroll' }, list.map(e => h('div', { class: 'deb-row' }, h('span', null, who(e.cell)), badge(`${tone === 'good' ? '+' : '−'}${e.size}`, tone))))) : null)
  const effects = v?.effects ? card('Who gains, who pays', group('Gains', v.effects.gain, 'good'), group('Pays', v.effects.pay, 'bad'), !v.effects.gain.length && !v.effects.pay.length ? h('p', { class: 'muted' }, 'Nobody gains or loses a right or duty.') : null,
    v.harm.map(o => h('p', null, badge('hurts another debate', 'warn'), ` ${o.name}`))) : null

  const verdict = v?.blockedBy ? badge(`refused by ${v.blockedBy.slice(0, 3).map(who).join(', ') || 'a Veto holder'}`, 'bad') : v && !v.invalid ? badge(v.passes ? 'the package passes next turn' : 'short of the majority', v.passes ? 'good' : 'warn') : null
  const list = v?.voters ?? d.voters
  const vote = card('The vote', v?.share != null ? h('div', { class: 'deb-tally', title: `${pct(v.share)} in favour, ${pct(v.need)} needed` }, h('div', { class: 'deb-yes', style: { width: pct(v.share) } }), h('div', { class: 'deb-mark', style: { left: pct(v.need) } })) : null,
    v?.share != null ? h('p', null, `${pct(v.share)} of the voting weight in favour, ${pct(v.need)} needed`) : d.open && !list.length ? h('p', { class: 'muted' }, 'Nobody else votes: the Government answers alone.') : null, verdict,
    list.length ? h('details', null, h('summary', null, `Voters (${list.length})`), h('div', { class: 'deb-scroll' }, list.map(c => h('div', { class: 'deb-row' }, h('span', null, who(c.cell)), h('span', { class: 'muted' }, `weight ${c.weight}`), c.yes == null ? null : badge(c.yes ? 'for' : 'against', c.yes ? 'good' : 'bad'))))) : null)

  const foot = h('div', { class: 'row neg-foot' }, d.open ? [h('span', { class: 'muted' }, d.order ? 'Package queued; it is voted on when the next turn is calculated' : d.acts.length ? (player ? 'This package is before the assembly' : 'Proposed by this AI Government') : ''),
    button('Discard draft', async () => { await drop(); await draw() }, { disabled: !d.order })] : badge(d.status), button(d.order ? 'Save draft and close' : 'Close', close, { class: 'primary' }))

  const top = host.querySelector('.neg-body')?.scrollTop ?? 0
  host.replaceChildren(h('div', { class: 'sheet neg deb-sheet' }, h('div', { class: 'deb-head' }, h('h3', null, 'Debates'), tabs, warnings), h('div', { class: 'neg-body' }, h('div', null, pack, wanted, measures), h('div', null, outlook, vote, issues, effects)), foot))
  host.querySelector('.neg-body').scrollTop = top
}

/** What the coming turns look like with the package as drafted (client/packageForecast.js): one row per kind of unrest, one column per turn, filled in as the turns are played. */
const ROWS = need => [['above', `${need} above compliance`], ['unfair', 'Unfairness above compliance'], ['petition', 'Petitions and hoarding'], ['refusal', 'Tax refusal, withheld duties'], ['armed', 'Armed (rebels if they have a retinue)']]
const compact = x => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e4 ? `${Math.round(x / 1e3)}k` : count(x))
function forecastCard(d, now, f) {
  const turn = app.client.state.meta.turn, cols = Array.from({ length: forecastLength(d.turnsLeft) }, (_, i) => f.rows[i])
  const grid = (rows, cell) => h('div', { class: 'deb-forecast' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, h('th', null, 'People'), h('th', { class: 'num' }, 'Now'), cols.map((_, i) => h('th', { class: 'num', title: `at the start of turn ${turn + i + 1}` }, `T${turn + i + 1}`)))),
    h('tbody', null, rows.map(([id, label]) => h('tr', { 'data-row': id }, h('td', null, label), [now, ...cols].map(c => cell(c, id)))))))
  const people = pickRow => (c, id) => { if (!c) return h('td', { class: 'num muted' }, '…')
    const b = pickRow(c)[id], was = pickRow(now)[id].people, step = 0.5 + 0.02 * was, tone = b.people < was - step ? 'deb-better' : b.people > was + step ? 'deb-worse' : ''
    return h('td', { class: `num ${tone}`, title: `${b.groups} groups, ${count(b.people)} people` }, compact(b.people)) }
  const total = (c, id) => { if (!c) return h('td', { class: 'num muted' }, '…')
    if (id === 'ledger') return h('td', { class: 'num' }, compact(c.ledger)); if (id === 'fed') return h('td', { class: 'num' }, pct(c.fed)); return people(x => x.all)(c, id) }
  const dropped = [...new Map(f.rows.flatMap(r => r.dropped).map(x => [x.act, x])).values()].filter(x => d.acts[x.act])
  return card(d.acts.length ? 'If this package passes' : 'If nothing is decided', h('p', { class: 'muted' }, d.acts.length ? `The coming turns played with these measures, which take effect in turn ${turn + 1}, and no further orders of yours.` : 'The coming turns played with no measure and no further orders of yours. Add measures to see them compared.', f.done || f.error ? '' : ' Calculating…'),
    f.error ? badge(`cannot be calculated: ${f.error}`, 'bad') : null, dropped.map(x => h('p', null, badge('would not be carried out', 'bad'), ` ${actText(d.acts[x.act])}: ${x.reason}`)),
    d.issues.map(i => h('details', { open: i.key === ui.key }, h('summary', null, i.need.replaceAll('_', ' ')), grid(ROWS(i.need.replaceAll('_', ' ')), people(c => c.needs[i.need])))),
    h('details', { open: true }, h('summary', null, 'Whole country, every need'), grid([...ROWS('Any need').map(([id, label]) => [id, label]), ['fed', 'Subsistence met'], ['ledger', 'Treasury']], total))) }
