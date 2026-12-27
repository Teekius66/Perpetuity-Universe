// ui/views/debate.js — the Debate Screen (ui__kb): one package of measures for every debate with the same deadline. The package is the queued `proposeAnswer` order; every change re-queues it.
import { h, badge, bar, card } from '../dom.js'
import { app, renderAll, openDraft } from '../app.js'
import { FORMS } from '../forms.js'
import { debateScreen, debateGroups } from '../../client/debateScreen.js'
import { measureEditor, blankEditor } from './measures.js'

const ui = { key: null, editor: blankEditor() }
const who = k => k.split('|').join(' · '), pct = x => `${Math.round(x * 100)}%`, same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function openDebateScreen(key) { Object.assign(ui, { key, editor: blankEditor() }); return draw() }
const close = async () => { ui.key = null; document.getElementById('draft').replaceChildren(); document.getElementById('modal').replaceChildren(); await renderAll() }

/** The measures the player can add, by field. A type missing from the registry or the forms is left out. */
const IN_EDITOR = new Set(['setTaxLaw', 'reformRightsDuties', 'setTariff', 'setSubsidy', 'setPriceBand', 'placeRequisition', 'governmentGrant'])
export const MEASURES = {
  Economy: ['setTaxLaw', 'grantWealth', 'forgiveDebts', 'governmentGrant', 'setSubsidy', 'setPriceBand', 'governmentBuy', 'governmentSell', 'placeRequisition', 'setTariff', 'buildWarehouse', 'constructTradeInfra', 'fundIncentive', 'mint', 'borrow', 'setBorderPolicy'],
  'Law and estates': ['reformRightsDuties', 'setMobilityGap', 'structuralReform', 'setTitularNations', 'setAssimilationPolicy', 'answerAutonomy', 'directResettlement', 'expel'],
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
    : `${FORMS[a.type]?.title ?? a.type}: ${Object.entries(a.params ?? {}).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}`)

async function draw() {
  const me = app.me(), d = debateScreen(app.client, { key: ui.key, country: me }), host = document.getElementById('modal')
  if (!d) return close()
  const v = d.vote, player = !!app.client.state.countries[me]?.isPlayer, groups = debateGroups(app.client, me)
  const button = (text, onclick, props = {}) => h('button', { ...props, onclick }, text)
  const drop = async () => { for (const o of app.client.orders.filter(o => o.type === 'proposeAnswer' && o.actor.country === me && d.keys.includes(o.params.questionKey))) await app.client.removeOrder(o.id) }
  const set = async acts => { await drop(); if (acts.length) await app.client.submit({ actor: { kind: 'government', country: me }, type: 'proposeAnswer', params: { questionKey: d.keys[0], questionKeys: d.keys, acts } }); await draw() }
  const has = act => d.acts.some(a => same(a, act))
  // one law per subject and scope: a newer entry for the same tax, Right or good replaces the older one
  const subject = a => (a.type === 'setTaxLaw' ? [a.type, a.params.scope] : a.type === 'reformRightsDuties' ? [a.type, a.params.entries.map(e => [e.kind, e.id, e.scope])]
    : a.params.good ? [a.type, a.params.good, a.params.scope] : a)
  const addAll = acts => set([...d.acts.filter(a => !acts.some(b => same(subject(a), subject(b)))), ...acts]), add = act => addAll([act])
  // a measure the player endorsed is green; one an AI Government put there by itself is orange
  const mineCls = player || d.order ? 'deb-mine' : 'deb-auto'

  const tabs = h('div', { class: 'row deb-tabs' }, groups.map(g => button(`${g.turnsLeft <= 1 ? 'Ends this turn' : `Ends turn ${g.due - 1}`} · ${g.issues.map(i => i.need).join(', ')}`,
    () => { ui.key = g.issues[0].key; ui.editor = blankEditor(); return draw() }, { class: g.due === d.due ? 'tab active' : 'tab' })))

  const chosen = d.acts.map((a, i) => h('div', { class: `deb-measure ${mineCls}` }, h('span', null, actText(a)), v?.entries?.[i] ? h('span', { class: 'muted' }, `${v.entries[i].gain} gain, ${v.entries[i].pay} pay`) : null,
    d.open ? button('✕', () => set(d.acts.filter((_, j) => j !== i)), { title: 'remove this measure' }) : null))
  const carried = d.carried.map(c => h('div', { class: 'deb-measure deb-carried', title: `proposed as a solution for turn ${c.turn - 1}, but has not been implemented yet` }, h('span', null, actText(c.act)), d.open ? button('Add', () => add(c.act)) : null))
  const pack = card('Your package', chosen.length ? chosen : h('p', { class: 'muted' }, 'Empty. Endorse a wanted measure or add your own.'), v?.invalid ? badge(v.invalid, 'bad') : null, carried)

  const wanted = d.suggested.length ? card('Wanted by the estates', d.suggested.map(s => h('div', { class: `deb-measure ${has(s.act) ? 'deb-mine' : 'deb-auto'}` }, h('span', null, actText(s.act), h('span', { class: 'muted' }, ` (for ${s.needs.join(', ')})`)),
    has(s.act) ? badge('endorsed', 'good') : button('Endorse', () => add(s.act))))) : null

  const types = app.client.registry.types, editor = d.open ? await measureEditor(d, ui, addAll) : null
  const others = d.open ? card('Other measures', Object.entries(MEASURES).map(([group, list]) => h('details', null, h('summary', null, group), h('div', { class: 'row deb-compose' }, list.filter(t => FORMS[t] && types.has(t) && !IN_EDITOR.has(t)).map(t =>
    button(FORMS[t].title, () => openDraft(t, {}, { scope: editor.scope(), take: order => add({ type: order.type, params: order.params }) }), { 'data-measure': t })))))) : null

  // issues the package leaves alone: warned above the scrolling part
  const unmet = d.open ? d.issues.filter(i => !i.addressed) : []
  const warnings = unmet.length ? h('div', { class: 'deb-warn' }, unmet.map(i => h('div', null, `⚠ ${i.need} is not addressed. ${d.acts.length ? 'If this package passes' : 'If nothing is done'}, ${i.outlook.groups} groups (${i.outlook.people.toLocaleString('en')} people) gain ${i.header.inaction ? `+${i.header.inaction} unfairness` : 'no new grievance, enough was conceded'}.`))) : null

  const n = x => x.toLocaleString('en'), line = (label, b, tone) => h('div', { class: 'deb-row' }, h('span', null, label), b.groups ? badge(`${b.groups} groups, ${n(b.people)} people`, tone) : h('span', { class: 'muted' }, 'none'))
  const issues = card(`Issues in this package (${d.issues.length})`, d.issues.map(i => { const x = i.header, o = i.outlook
    return h('details', { open: i.key === ui.key }, h('summary', null, `${i.need}: ${pct(i.overall.gap)} over compliance, ${n(o.people)} people`),
      h('p', { class: 'muted' }, `Raised by ${x.name.replace(/^[^:]+: /, '')}${x.petition ? ', by petition' : ''}. Debated in the ${x.assembly?.replace(':', ' of ') ?? '—'} assembly.`),
      h('b', null, x.inaction ? `If nothing is decided: +${x.inaction} unfairness for the raisers` : 'If nothing is decided: no new grievance, enough was conceded'),
      line('Unfairness rises above compliance', o.newlyUnfair, 'warn'), line(`Petitions and hoarding within ${o.turns} turns`, o.petition, 'warn'),
      line('Tax refusal and withheld duties', o.disobedience, 'bad'), line('Armed rung (rebels if they have a retinue)', o.armed, 'bad'),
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
  host.replaceChildren(h('div', { class: 'sheet neg deb-sheet' }, h('div', { class: 'deb-head' }, h('h3', null, 'Debates'), tabs, warnings), h('div', { class: 'neg-body' }, h('div', null, pack, wanted, editor?.el, others), h('div', null, vote, issues, effects)), foot))
  host.querySelector('.neg-body').scrollTop = top
}
