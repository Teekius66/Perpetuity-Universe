// ui/views/debate.js — the Debate Screen (ui__kb): one package of measures for every debate with the same deadline. The draft is the queued `proposeAnswer` order; every change re-queues it as a draft, Accept makes it the Government's decision.
import { h, badge, bar, card } from '../dom.js'
import { app, renderAll, openDraft } from '../app.js'
import { FORMS } from '../forms.js'
import { debateScreen, debateGroups, settleVetoes } from '../../client/debateScreen.js'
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
  const send = async (acts, state) => { const vetoes = settleVetoes(app.client, me, d.keys[0], acts, d); await drop()
    if (acts.length || d.proposed) await app.client.submit({ actor: { kind: 'government', country: me }, type: 'proposeAnswer', params: { questionKey: d.keys[0], questionKeys: d.keys, acts, vetoes, [state]: true } }) }
  const set = async acts => { await send(acts, 'draft'); await draw() }      // any change turns an accepted package back into a draft
  const has = act => d.acts.some(a => same(a, act))
  // one law per subject and scope: a newer entry for the same tax, Right or good replaces the older one
  const subject = a => (a.type === 'setTaxLaw' ? [a.type, a.params.scope] : a.type === 'reformRightsDuties' ? [a.type, a.params.entries.map(e => [e.kind, e.id, e.scope])]
    : a.params.good ? [a.type, a.params.good, a.params.scope] : a.params.scope ? [a.type, a.params.scope] : a)
  const addAll = acts => set([...d.acts.filter(a => !acts.some(b => same(subject(a), subject(b)))), ...acts]), add = act => addAll([act])
  // a measure the player endorsed is green; one an AI Government put there by itself is orange
  const mineCls = player || d.order ? 'deb-mine' : 'deb-auto'

  const tabs = h('div', { class: 'row deb-tabs' }, groups.map(g => button(`${g.turnsLeft <= 1 ? 'Ends this turn' : `Ends turn ${g.due - 1}`} · ${g.issues.map(i => i.need).join(', ')}`,
    () => { ui.key = g.issues[0].key; ui.editor = blankEditor(); return draw() }, { class: g.due === d.due ? 'tab active' : 'tab' })))

  const vetoed = i => (d.vetoes[i]?.length ? h('details', { class: 'deb-veto' }, h('summary', null, `veto by ${d.vetoes[i].slice(0, 3).map(who).join(', ')}${d.vetoes[i].length > 3 ? ` and ${d.vetoes[i].length - 3} more` : ''}`), d.vetoes[i].length > 3 ? h('div', { class: 'deb-scroll' }, d.vetoes[i].map(k => h('div', null, who(k)))) : null) : null)
  const chosen = d.acts.map((a, i) => h('div', { class: `deb-measure ${d.vetoes[i]?.length ? 'deb-vetoed' : mineCls}` }, h('span', null, actText(a), d.owed[i] ? h('div', { class: 'deb-lack' }, `${count(d.owed[i].amount)} ${d.owed[i].unit} more than you hold: owed until paid`) : null, vetoed(i)), v?.entries?.[i]?.sized ? h('span', { class: 'muted' }, `${v.entries[i].gain} gain, ${v.entries[i].pay} pay`) : null,
    d.open ? button('✕', () => set(d.acts.filter((_, j) => j !== i)), { title: 'remove this measure' }) : null))
  const carried = d.carried.map(c => h('div', { class: 'deb-measure deb-carried', title: `proposed as a solution for turn ${c.turn - 1}, but has not been implemented yet` }, h('span', null, actText(c.act)), d.open ? button('Add', () => add(c.act)) : null))
  const pack = card('Your package', chosen.length ? chosen : h('p', { class: 'muted' }, 'Empty: the issues are ignored. Endorse a wanted measure or add one from Measures.'), v?.invalid ? badge(v.invalid, 'bad') : null, carried)

  const wanted = d.suggested.length ? card('Wanted by the estates', d.suggested.map(s => h('div', { class: `deb-measure ${has(s.act) ? 'deb-mine' : 'deb-auto'}` }, h('span', null, actText(s.act), h('span', { class: 'muted' }, ` (for ${s.needs.join(', ')})`)),
    has(s.act) ? badge('endorsed', 'good') : button('Endorse', () => add(s.act))))) : null

  const types = app.client.registry.types
  const openMeasure = async id => { if (PANELS[id]) return openPanel(id, d, ui.editor, addAll)
    const who = FORMS[id].scoped ? await whoCard(d, ui.editor) : null
    return openDraft(id, {}, { ...(who ? { scope: who.scope, top: who.el } : {}), answerOf: d.keys[0], take: order => add({ type: order.type, params: order.params }) }) }
  const measures = d.open ? card('Measures', h('p', { class: 'muted' }, 'Pick a measure to set its details.'), Object.entries(MEASURES).map(([group, list]) => h('div', null, h('h4', null, group), h('div', { class: 'row deb-compose' }, list.filter(t => PANELS[t] || (FORMS[t] && types.has(t))).map(t =>
    button(PANELS[t]?.title ?? FORMS[t].title, () => openMeasure(t), { 'data-measure': t })))))) : null

  // what happens without a decision, and whom the measures leave out: fixed above the scrolling part
  const blocked = d.vetoes.some(v => v.length), missed = d.acts.length ? d.issues.filter(i => !i.addressed) : []
  const lines = !d.open ? [] : [...(d.accepted ? [] : d.issues.filter(i => i.header.inaction).map(i => `⚠ ${i.need}: without a decision by the end of turn ${d.due - 1}, ${i.header.raisers.length} groups (${count(i.overall.population)} people) gain +${i.header.inaction} unfairness.${d.acts.length ? ' A draft is not a decision yet.' : ''}`)),
    ...missed.map(i => `These measures do not reach most of the people who raised ${i.need}. They may stay unsatisfied.`)]
  const warnings = lines.length ? h('div', { class: 'deb-warn' }, lines.map(x => h('div', null, x))) : null

  const outlook = h('div')
  if (d.open) { const now = unrest(app.client.viewCtx(), me), acts = d.acts.filter((_, i) => !d.vetoes[i]?.length)
    if (ui.forecast?.client !== app.client) ui.forecast = new PackageForecast(app.client)
    const show = f => outlook.replaceChildren(prognosis(acts, now, f, forecastLength(d.turnsLeft))), request = { country: me, keys: d.keys, acts, turns: forecastLength(d.turnsLeft) }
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

  const list = v?.voters ?? d.voters
  const vote = card('What the estates think of it', v?.share != null ? h('div', { class: 'deb-tally', title: `${pct(v.share)} in favour, two thirds is marked` }, h('div', { class: 'deb-yes', style: { width: pct(v.share) } }), h('div', { class: 'deb-mark', style: { left: pct(v.need) } })) : null,
    v?.share != null ? h('p', null, `${pct(v.share)} of the voting weight in favour`, h('span', { class: 'muted' }, '. You can accept without a majority; only a Veto stops you.')) : d.open && !list.length ? h('p', { class: 'muted' }, 'Nobody holds a seat, a Petition Right or a Veto here.') : null,
    list.length ? h('details', null, h('summary', null, `Voters (${list.length})`), h('div', { class: 'deb-scroll' }, list.map(c => h('div', { class: 'deb-row' }, h('span', null, who(c.cell)), h('span', { class: 'muted' }, `weight ${c.weight}`), c.yes == null ? null : badge(c.yes ? 'for' : 'against', c.yes ? 'good' : 'bad'))))) : null)

  const turn = app.client.state.meta.turn, why = !d.acts.length ? 'The package is empty.' : blocked ? 'Remove the measures under Veto first.' : v?.invalid ? v.invalid : null
  const foot = h('div', { class: 'row neg-foot' }, d.open ? [h('span', { class: 'muted' }, d.accepted ? `Accepted: carried out in turn ${turn + 1}. Any change makes it a draft again.` : d.acts.length && !player ? 'Proposed by this AI Government' : why && d.acts.length ? why : ''),
    button('Discard draft', async () => { await set([]) }, { id: 'debate-discard', disabled: !d.acts.length }),
    button('Save draft', async () => { if (d.acts.length && (d.order || d.accepted)) await send(d.acts, 'draft'); await close() }, { id: 'debate-save', title: 'Keep the measures and decide later; nothing is carried out' }),
    button('Accept', async () => { await send(d.acts, 'accept'); await close() }, { id: 'debate-accept', class: 'primary', disabled: !!why || d.accepted, title: why ?? `The debate counts as addressed; the measures are carried out in turn ${turn + 1}` }),
    d.accepted || !d.acts.length ? button('Close', close) : null] : [badge(d.status), button('Close', close, { class: 'primary' })])

  const top = host.querySelector('.neg-body')?.scrollTop ?? 0
  host.replaceChildren(h('div', { class: 'sheet neg deb-sheet' }, h('div', { class: 'deb-head' }, h('h3', null, 'Debates'), tabs, warnings), h('div', { class: 'neg-body' }, h('div', null, pack, wanted, measures), h('div', null, outlook, vote, issues, effects)), foot))
  host.querySelector('.neg-body').scrollTop = top
}

/** What to expect with the measures in the draft (client/packageForecast.js), at the last turn played so far: whose mood changes, how many factions stop complying, and what forms that takes. */
function prognosis(acts, now, f, turns) {
  const end = f.rows.at(-1), name = need => need.replaceAll('_', ' '), cap = x => x[0].toUpperCase() + x.slice(1), size = b => `${count(b.groups)} groups, ${count(b.people)} people`
  const line = (label, b, tone, was) => h('div', { class: 'deb-row' }, h('span', null, label), h('span', null, b.groups ? badge(size(b), tone) : h('span', { class: 'muted' }, 'none'), was ? h('span', { class: 'muted' }, ` now ${was.groups ? size(was) : 'none'}`) : null))
  const dropped = end?.dropped.map(x => h('p', null, badge('would not be carried out', 'bad'), ` ${actText(acts[x.act])}: ${x.reason}`)), none = { groups: 0, people: 0 }
  const last = app.client.state.meta.turn + turns, title = acts.length ? 'Prognosis with these measures' : 'Prognosis if nothing is decided'
  if (!end) return card(title, f.error ? badge(`cannot be calculated: ${f.error}`, 'bad') : h('p', { class: 'muted' }, 'Calculating…'))
  const before = need => now.factions.find(x => x.need === need) ?? none, factions = [...end.factions, ...now.factions.filter(x => !end.factions.some(y => y.need === x.need)).map(x => ({ need: x.need, ...none }))]
  return card(title, h('p', { class: 'muted' }, f.done ? `By turn ${last}, if you give no further orders.` : `Calculating: turn ${end.turn} of ${last}…`), f.error ? badge(`stopped: ${f.error}`, 'bad') : null, dropped,
    h('h4', null, 'Grievances and satisfaction'), end.mood.length ? end.mood.flatMap(m => [m.up.groups ? line(`${cap(name(m.need))} ${m.what} rises`, m.up, m.what === 'grievance' ? 'bad' : 'good') : null, m.down.groups ? line(`${cap(name(m.need))} ${m.what} falls`, m.down, m.what === 'grievance' ? 'good' : 'bad') : null]) : h('p', { class: 'muted' }, 'No noticeable change.'),
    h('h4', null, `Factions that do not comply: ${end.factions.length} (now ${now.factions.length})`), factions.map(x => line(cap(name(x.need)), x, 'warn', before(x.need))),
    h('h4', null, 'Forms of non-compliance'), line('Petitions and hoarding', end.forms.petition, 'warn', now.forms.petition), line('Tax refusal and withheld duties', end.forms.refusal, 'bad', now.forms.refusal), line('Armed (rebels if they have a retinue)', end.forms.armed, 'bad', now.forms.armed))
}
