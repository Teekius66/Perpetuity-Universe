// ui/views/debate.js — the Debate Screen (ui__kb): one package of measures for every debate with the same deadline. The draft is the queued `proposeAnswer` order; every change re-queues it as a draft, Accept makes it the Government's decision.
import { h, badge, bar, card, closedCard } from '../dom.js'
import { app, renderAll, openDraft } from '../app.js'
import { FORMS, SCREENS } from '../forms.js'
import { openTalks } from './negotiation.js'
import { openActs } from './foreignActs.js'
import { lawWord, bodyName, DOMAIN, POLICY, VETO_LEVEL } from '../../client/lawWords.js'
import { orderText } from '../../client/termWords.js'
import { namer } from '../../client/negotiationScreen.js'
import { debateScreen, debateGroups, settleVetoes, topicName } from '../../client/debateScreen.js'
import { PackageForecast, forecastLength, sideOf, peopleOf } from '../../client/packageForecast.js'
import { shortages } from '../../client/measureFacts.js'
import { editOf } from '../../client/measureEdit.js'
import { parseCellKey } from '../../kernel/ids.js'
import { PANELS, LAW_IDS, inRules, openPanel, whoCard, blankEditor } from './measures.js'
import { DEMOB } from '../../modules/polity/demobilize.js'
import { lawsNamed } from '../../modules/administration/assembly.js'
import { CLAIM, SEAT_WISH } from '../../modules/polity/say.js'
import { isPersuasion } from '../../modules/administration/decision.js'
import { minimap } from '../minimap.js'
import { whyRefused } from '../vetoBars.js'

const ui = { key: null, editor: null, forecast: null, open: new Set(), raisers: new Set() }      // `open` = the measure groups the player has unfolded
const who = k => k.split('|').join(' · '), pct = x => `${Math.round(x * 100)}%`, count = x => Math.round(x).toLocaleString('en'), same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function openDebateScreen(key) { Object.assign(ui, { key, editor: blankEditor() }); return draw() }
const close = async () => { ui.key = null; ui.forecast?.stop(); document.getElementById('draft').replaceChildren(); document.getElementById('modal').replaceChildren(); await renderAll() }

/** The Measures window, by field and subgroup: a panel of this screen (`PANELS`, views/measures.js) or an ordinary form (`FORMS`). A form missing from the registry is left out. */
export const MEASURES = {
  Economy: {
    'Help the people': ['grantGoods', 'grantWealth', 'forgiveDebts'],
    'Taxes and trade': ['taxes', 'tariffs', 'requisition', 'setBorderPolicy'],
    'Prices and stocks': ['subsidies', 'priceBands', 'governmentBuy', 'governmentSell'],
    'Works and labour': ['buildWarehouse', 'constructTradeInfra', 'fundIncentive'],
    Treasury: ['mint', 'borrow'] },
  'Law and estates': {
    'Rights and Duties': { ...LAW_IDS.rights, Duties: LAW_IDS.duties },
    Estates: ['setMobilityGap', 'structuralReform'],
    Nations: ['setTitularNations', 'setAssimilationPolicy', 'answerAutonomy'],
    Settlement: ['directResettlement', 'expel'] },
  Diplomacy: ['screen:talks', 'screen:acts'],
  'War and peace': ['declareWar', 'screen:peace', 'demobilize'],
}

const scopeText = s => (!s || s.kind === 'empire' ? 'the whole country' : s.kind === 'group' && ui.raisers.has([...s.cells].sort().join()) ? 'those who raised the issue' : s.kind === 'group' ? `${s.cells.length} chosen groups` : [s.nation, s.estate, s.region].filter(Boolean).join(' · '))
/** What a sized Duty names: the few it asks for, or the few it leaves out. */
const dutyListText = e => { const l = e.goods ?? e.pools; if (!l) return ''; const out = (e.pools ? app.rules.labourPools : e.id === 'Requisition' ? app.rules.goods : app.rules.skilledGoods).filter(x => !l.includes(x)); return out.length < l.length ? ` of everything but ${out.join(', ')},` : ` of ${l.join(', ')},` }
const entryText = e => { const name = lawWord(e.kind, e.id).name, who = scopeText(e.scope); return e.id === 'Requisition' && e.value === null ? `${name}: lifted for ${who}` : typeof e.value === 'number' ? `${name}: ${pct(e.value)}${dutyListText(e)} for ${who}${e.suzerain ? `, owed to the ${[e.suzerain].flat().join(', ')}` : ''}` : e.id === 'SkilledLabourPermissions' && Array.isArray(e.value) && e.value.length ? `${name}: closed ${app.rules.trades.filter(t => !e.value.includes(t)).join(', ')}, for ${who}` : e.kind === 'duties' && typeof e.value === 'boolean' ? `${name}: ${e.value ? 'on' : 'off'} for ${who}` : `${e.value === null ? 'Follow the wider law on' : e.value && !(Array.isArray(e.value) && !e.value.length) ? 'Grant' : 'Take away'}: ${name}${e.id.startsWith('Veto.') && e.value ? ` (${VETO_LEVEL[e.value]})` : ''}${e.goods ? ` on ${e.goods.join(', ')}` : ''}${e.domains && e.domains.length < 8 && e.value ? ` (may speak on ${e.domains.map(d => DOMAIN[d] ?? d).join(', ') || 'nothing'})` : ''}${e.binding && e.value ? ', with obligatory decisions' : ''}, for ${who}` }
/** Laws in words. The shares of one Requisition for the same people make one sentence. */
const entriesText = list => { const said = new Set(), out = []
  for (const e of list) { const alike = e.id === 'Requisition' && e.value !== null ? list.filter(x => x.id === e.id && x.value !== null && same(x.scope, e.scope)) : [e]; if (said.has(e)) continue; for (const x of alike) said.add(x)
    out.push(alike.length < 2 ? entryText(e) : `${lawWord(e.kind, e.id).name}: ${alike.map(x => `${pct(x.value)}${dutyListText(x).replace(/,$/, '') || ' of all goods'}`).join('; ')}, for ${scopeText(e.scope)}`) }
  return out.join('; ') }
const peopleIn = keys => keys.reduce((s, k) => s + (app.client.state.polity.cells[k]?.population ?? 0), 0)
const needText = n => n.replaceAll('_', ' ')
/** Why the levy should go home, in numbers. */
const levyWhy = w => [`${count(w.men)} men under arms${w.own ? `, ${count(w.own)} of them from these groups` : ''}`, ...(Object.keys(w.eats).length ? [`they use up ${Object.entries(w.eats).map(([g, q]) => `${count(q)} ${g}`).join(' and ')} a turn`] : []), w.threats.length ? `they serve against ${w.threats.slice(0, 3).map(t => app.client.state.countries[t.country]?.name ?? t.country).join(', ')}` : 'no country threatens you'].join('; ')
/** Measures of the ordinary forms in words. */
const SAY = {
  proposeAnswer: p => { const on = [...new Set((p.questionKeys ?? [p.questionKey]).map(k => needText(topicName(k.split('|')[1]))))].join(', '), n = p.acts?.length ?? (p.act ? 1 : 0); return p.due ? `Accept your saved draft on ${on}, as its debate ends` : p.accept && p.speed ? `Accept the measures on ${on} and end the debate early` : p.accept ? `Accept the measures on ${on}` : !n && !p.saved ? `Withdraw the measures on ${on}` : p.draft ? `Keep the draft on ${on}` : `Put the measures on ${on} to the vote` },
  persuade: p => `Persuade those who raised ${needText(topicName(p.questionKey.split('|')[1]))}: opinion of you +${pct(p.amount)}`,
  setAssembly: p => (p.level === 'empire' ? `${p.on ? 'Found' : 'Close'} the Council` : `${p.on ? 'Found' : 'Close'} ${p.regions.length > 1 ? 'Assemblies' : 'an Assembly'} in ${p.regions.join(', ')}`),
  demobilize: p => `Send the levy of ${scopeText(p.scope)} home`,
  governmentBuy: p => `Buy ${count(p.qty)} ${p.good} in ${p.province}`, governmentSell: p => `Sell ${count(p.qty)} ${p.good} in ${p.province}`, buildWarehouse: p => `Build storage for ${count(p.amount)} goods in ${p.province}`,
  constructTradeInfra: p => `Build ${p.levels} levels of trade roads in ${p.province}`, fundIncentive: p => `Pay ${count(p.amount)} to draw ${[p.nation, p.estate].filter(Boolean).join(' ')} into ${p.pool}`, mint: p => `Mint ${count(p.metal)} metal at ${pct(p.fineness)} fineness`,
  borrow: p => `Borrow ${count(p.amount)}`, setBorderPolicy: p => `Open the border to ${pct(p.openness)}`, setMobilityGap: p => `Allow moving from ${p.from} to ${p.to} up to a Prestige gap of ${p.gap}`, structuralReform: p => `Move ${pct(p.shift)} of the work of ${[p.nation, p.estate].filter(Boolean).join(' ')} into ${p.pool}`,
  setTitularNations: p => `Titular Nations: ${p.nations.join(', ')}`, setAssimilationPolicy: p => `Policy toward ${p.nation}: ${POLICY.find(x => x.v === p.policy)?.l ?? p.policy.replaceAll('_', ' ')}`, answerAutonomy: p => `${p.grant ? 'Grant' : 'Refuse'} autonomy to ${p.nation}`,
  directResettlement: p => `Resettle ${pct(p.share)} of ${scopeText(p.scope)} to ${p.province}`, expel: p => `Expel ${pct(p.share)} of ${scopeText(p.scope)} to ${p.province}, taking ${pct(p.confiscate ?? 0)} of what they own` }
export const actText = a => orderText({ actor: { country: app.me() }, ...a }, namer(app.client.state), app.client.state.diplomacy) ?? (a.type === 'reformRightsDuties' ? entriesText(a.params.entries)
  : a.type === 'setTaxLaw' && a.params.wealth === undefined ? `Tax ${pct(a.params.market)} on market, wealth tax unchanged, for ${scopeText(a.params.scope)}`
    : a.type === 'setTaxLaw' && a.params.market === undefined ? `Tax ${pct(a.params.wealth)} on wealth, market tax unchanged, for ${scopeText(a.params.scope)}`
    : a.type === 'setTaxLaw' ? `Tax ${pct(a.params.market ?? 0)} on market, ${pct(a.params.wealth ?? 0)} on wealth, for ${scopeText(a.params.scope)}`
    : a.type === 'setTariff' ? `${a.params.border === 'internal' ? 'Internal' : 'External'} tariff ${pct(a.params.rate)}${a.params.good ? ` on ${a.params.good}` : ''}`
    : a.type === 'setSubsidy' ? (a.params.scope ? `Subsidy of ${a.params.perUnit} per unit of ${a.params.good} for ${scopeText(a.params.scope)}` : `Subsidy of ${a.params.perUnit} per unit of ${a.params.good}`)
    : a.type === 'setPriceBand' ? `Price of ${a.params.good}: floor ${a.params.floor ?? 'none'}, ceiling ${a.params.ceiling ?? 'none'}`
    : a.type === 'governmentGrant' ? `Grant ${count(a.params.qty)} ${a.params.good}${a.params.turns > 1 ? ` a turn for ${a.params.turns} turns` : ''} to ${scopeText(a.params.scope)}${a.params.order ? `, and order ${a.params.order.qty == null ? 'what is missing' : `${count(a.params.order.qty)} ${a.params.good}`}${a.params.order.turns > 1 ? ` over ${a.params.order.turns} turns` : ''}` : ''}`
    : a.type === 'grantWealth' && a.params.scope ? `Grant ${count(a.params.amount)} wealth to ${scopeText(a.params.scope)}`
    : a.type === 'forgiveDebts' && a.params.scope ? `Forgive the debts of ${scopeText(a.params.scope)}`
    : SAY[a.type] ? SAY[a.type](a.params)
    : `${FORMS[a.type]?.title ?? a.type}: ${Object.entries(a.params ?? {}).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}`)

/** Region colour on the approval map: neutral to green for approval, neutral to red against. */
export const moodColour = score => { const [r, g, b] = score >= 0 ? [40, 140, 70] : [190, 40, 30], k = 0.15 + 0.85 * Math.min(1, Math.abs(score)), mix = (a, z) => Math.round(a + (z - a) * k); return `rgb(${mix(201, r)},${mix(196, g)},${mix(184, b)})` }

/** The proposed measures that are not in the package yet; of two for the same tax, law or good in the same scope only the first, as the package holds one. */
const notYet = (proposed, held, subject) => proposed.filter((a, i) => !held.some(b => same(a, b)) && proposed.findIndex(b => same(subject(a), subject(b))) === i)

async function draw() {
  const me = app.me(), d = debateScreen(app.client, { key: ui.key, country: me }), host = document.getElementById('modal')
  if (!d) return close()
  ui.raisers = new Set(d.issues.map(i => [...i.header.raisers].sort().join()))
  const map = await app.q('map')
  const v = d.vote, player = !!app.client.state.countries[me]?.isPlayer, groups = debateGroups(app.client, me)
  const button = (text, onclick, props = {}) => h('button', { ...props, onclick }, text)
  const drop = async () => { for (const o of app.client.orders.filter(o => o.type === 'proposeAnswer' && o.actor.country === me && d.keys.includes(o.params.questionKey))) await app.client.removeOrder(o.id) }
  const send = async (acts, state, more = {}, saved = d.saved) => { const vetoes = settleVetoes(app.client, me, d.keys[0], acts, d); if (saved === 'now') saved = acts.length ? { acts, vetoes } : null; await drop()      // what was last saved with the button goes along with every later change
    if (acts.length || saved || d.proposed) await app.client.submit({ actor: { kind: 'government', country: me }, type: 'proposeAnswer', params: { questionKey: d.keys[0], questionKeys: d.keys, acts, vetoes, [state]: true, ...(saved && state !== 'vote' ? { saved: { acts: saved.acts, vetoes: saved.vetoes } } : {}), ...more } }) }
  const law = d.law, set = async list => { const acts = law && list.every(isPersuasion) ? [] : list; await send(acts, law ? 'vote' : 'draft'); await draw() }      // any change turns an accepted package back into a draft; a law stays before its body
  const has = act => d.acts.some(a => same(a, act))
  // one law per subject and scope: a newer entry for the same tax, Right or good replaces the older one
  const subject = a => (a.type === 'setTaxLaw' ? [a.type, a.params.scope] : a.type === 'reformRightsDuties' ? [a.type, lawsNamed(a.params.entries)]
    : a.params.good ? [a.type, a.params.good, a.params.scope] : a.params.scope ? [a.type, a.params.scope] : a)
  // a tax with one rate only joins the other rate the package already holds for the same people
  const joined = act => { const old = act.type === 'setTaxLaw' && d.acts.find(a => same(subject(a), subject(act))); if (!old) return act; const { scope, market = old.params.market, wealth = old.params.wealth } = act.params; return { ...act, params: { scope, ...(market === undefined ? {} : { market }), ...(wealth === undefined ? {} : { wealth }) } } }
  const addAll = acts => set([...d.acts.filter(a => !acts.some(b => same(subject(a), subject(b)))), ...acts.map(joined)]), add = act => addAll([act])
  // a measure the player endorsed is green; one an AI Government put there by itself is orange
  const mineCls = player || d.order ? 'deb-mine' : 'deb-auto'

  const tabs = h('div', { class: 'row deb-tabs' }, groups.map(g => button(`${g.turnsLeft <= 1 ? 'Ends this turn' : `Ends turn ${g.due - 1}`} · ${g.issues.map(i => `${i.law ? `Law: ${actText(i.law)}` : topicName(i.need)}${i.request && !topicName(i.need).startsWith('claim') ? ' (petition)' : ''}`).join(', ')}`,
    () => { ui.key = g.issues[0].key; ui.editor = blankEditor(); return draw() }, { class: g.issues.some(i => i.key === ui.key) ? 'tab active' : 'tab' })))

  // a measure of the package is changed in the panel or form it was made with; the new one takes its place, and vetoes, vote and prognosis are worked out again
  const people = d.open && d.acts.length ? (await app.q('cells', { country: me })).map(c => ({ key: c.key, ...parseCellKey(c.key) })) : [], raisers = new Set(d.issues.flatMap(i => i.header.raisers)), edits = d.open ? d.acts.map(a => editOf(a, { cells: people, raisers, forms: FORMS, goods: app.rules.goods, trades: app.rules.trades, labourPools: app.rules.labourPools, skilledGoods: app.rules.skilledGoods })) : []
  const change = async i => { const x = edits[i], E = { ...blankEditor(), pick: x.pick, raisers: x.raisers, fixed: x.fixed }, put = acts => set(d.acts.flatMap((a, j) => (j === i ? acts : acts.some(b => same(subject(a), subject(b))) ? [] : [a])))
    if (x.panel) return openPanel(x.panel, d, E, put, { values: x.values, index: i })
    const who = FORMS[x.form].scoped ? await whoCard(d, E) : null
    return openDraft(x.form, x.values, { ...(who ? { scope: who.scope, top: who.el } : {}), answerOf: d.keys[0], save: true, take: order => put([{ type: order.type, params: order.params }]) }) }
  const vetoed = i => (d.vetoes[i]?.length ? h('details', { class: 'deb-veto' }, h('summary', null, `veto by ${d.vetoes[i].slice(0, 3).map(who).join(', ')}${d.vetoes[i].length > 3 ? ` and ${d.vetoes[i].length - 3} more` : ''}`), d.vetoes[i].length > 3 ? h('div', { class: 'deb-scroll' }, d.vetoes[i].map(k => h('div', null, who(k)))) : null, whyRefused({ type: d.acts[i].type, params: d.acts[i].params, answerOf: d.keys[0] }, d.vetoes[i])) : null)
  const packed = (a, i, note = null) => h('div', { class: `deb-measure ${d.vetoes[i]?.length ? 'deb-vetoed' : mineCls}` }, h('span', null, actText(a), d.owed[i] ? h('div', { class: 'deb-lack' }, `${count(d.owed[i].amount)} ${d.owed[i].unit} more than you hold: owed until paid`) : null, vetoed(i), note), v?.entries?.[i]?.sized ? h('span', { class: 'muted' }, `${v.entries[i].gain} gain, ${v.entries[i].pay} pay`) : null,
    d.open && (edits[i] || isPersuasion(a)) ? button('Edit', () => (isPersuasion(a) ? persuade(a.params.questionKey, i) : change(i)), { title: 'change who, how much or how long' }) : null,
    d.open ? button('✕', () => set(d.acts.filter((_, j) => j !== i)), { title: 'remove this measure' }) : null)
  const chosen = d.acts.map((a, i) => (isPersuasion(a) ? null : packed(a, i))).filter(Boolean)
  // persuasion goes along with the package but is no measure: one row per issue, under a bold line
  const persuade = (key, i = -1) => openDraft('persuade', i < 0 ? { questionKey: key } : { ...d.acts[i].params }, { answerOf: d.keys[0], save: true, take: order => set([...d.acts.filter(a => !(isPersuasion(a) && [key, order.params.questionKey].includes(a.params.questionKey))), { type: 'persuade', params: order.params }]) })
  const talk = !d.open ? d.acts.map((a, i) => (isPersuasion(a) ? packed(a, i) : null)).filter(Boolean) : d.issues.map(x => { const i = d.acts.findIndex(a => isPersuasion(a) && a.params.questionKey === x.key)
    return i >= 0 ? packed(d.acts[i], i, h('div', { class: 'muted' }, `Costs ${d.persuasion[i] < 1 ? 'less than 1' : count(d.persuasion[i])} wealth, paid when you end the turn${law ? ', before the vote' : ''}.`)) : h('div', { class: 'deb-measure' }, h('span', { class: 'muted' }, `Nobody is persuaded over ${law ? 'this law' : needText(topicName(x.need))}.`), button('Persuade', () => persuade(x.key))) })
  const persuasion = talk.length ? closedCard('Persuasion', d.acts.filter(isPersuasion).length, h('div', { class: 'deb-persuasion' }, talk)) : null
  const carried = d.carried.map(c => h('div', { class: 'deb-measure deb-carried', title: `proposed as a solution for turn ${c.turn - 1}, but has not been implemented yet` }, h('span', null, actText(c.act)), d.open ? button('Add', () => add(c.act)) : null))
  const pack = closedCard(law ? 'Your law, and what you add to win support' : 'Your package', chosen.length, chosen.length ? chosen : h('p', { class: 'muted' }, law ? 'Empty: the law is withdrawn when you end the turn.' : 'Empty: the issues are ignored. Endorse a wanted measure or add one from Measures.'), v?.invalid ? badge(v.invalid, 'bad') : null, carried)

  const wish = s => h('div', { class: `deb-measure ${has(s.act) ? 'deb-mine' : 'deb-auto'}` }, h('span', null, s.rank && !s.further ? h('b', null, `${s.rank}. `) : null, actText(s.act), h('span', { class: 'muted' }, ` (for ${s.needs.map(needText).join(', ')})`), s.why ? h('div', { class: 'muted' }, levyWhy(s.why)) : null),
    has(s.act) ? button('Endorsed ✓', () => set(d.acts.filter(a => !same(a, s.act))), { class: 'good', title: 'Click again to take it out of the package', 'aria-pressed': 'true' }) : button('Endorse', () => add(s.act), { 'aria-pressed': 'false' }))
  const more = d.suggested.filter(s => s.further), missing = notYet(d.suggested.map(s => s.act), d.acts, subject)
  const wanted = d.suggested.length ? closedCard(law ? 'Wanted by those against it' : 'Wanted by the estates', d.suggested.length, law || more.length === d.suggested.length ? null : h('p', { class: 'muted' }, 'What people usually ask for over these issues. 1 is the most usual demand.'), h('div', { class: 'row' }, button('Select all proposed', () => addAll(missing), { id: 'debate-all', disabled: !missing.length })), d.suggested.filter(s => !s.further).map(wish),
    more.map(wish)) : null

  const types = app.client.registry.types
  const atWar = app.client.state.war.wars.some(w => w.active && !w.ended && [w.a, w.b].includes(me)), screens = { 'screen:talks': () => openTalks({}, { take: addAll }), 'screen:acts': () => openActs(null, { take: addAll }), 'screen:peace': () => openTalks({ peace: true }, { take: addAll }) }
  const openMeasure = async id => { if (screens[id]) return screens[id](); if (PANELS[id]) return openPanel(id, d, ui.editor, addAll)
    const who = FORMS[id].scoped ? await whoCard(d, ui.editor) : null
    return openDraft(id, {}, { ...(who ? { scope: who.scope, top: who.el } : {}), answerOf: d.keys[0], take: order => add({ type: order.type, params: order.params }) }) }
  const fold = (id, title, cls, ...body) => h('details', { class: cls, open: ui.open.has(id), ontoggle: e => { if (e.target.open) ui.open.add(id); else ui.open.delete(id) } }, h('summary', null, title), ...body)
  const row = list => h('div', { class: 'row deb-compose' }, list.filter(t => (screens[t] && (t !== 'screen:peace' || atWar)) || (PANELS[t] && inRules(t)) || (FORMS[t] && types.has(t))).map(t => button((SCREENS[t] ?? PANELS[t] ?? FORMS[t]).title, () => openMeasure(t), { 'data-measure': t })))
  const folds = (id, title, x, cls = 'deb-subgroup') => fold(id, title, cls, Array.isArray(x) ? row(x) : Object.entries(x).map(([name, y]) => folds(`${id}/${name}`, name, y)))
  const measures = d.open ? closedCard('Measures', null, h('p', { class: 'muted' }, 'Open a group and pick a measure to set its details.'), Object.entries(MEASURES).map(([group, x]) => folds(group, group, x, 'deb-group'))) : null

  // what happens without a decision, and whom the measures leave out: fixed above the scrolling part
  const blocked = d.vetoes.some(v => v.length), weak = v?.weak ?? [], foreign = d.vetoes.flat().some(k => !k.includes('|')), missed = d.acts.length ? d.issues.filter(i => !i.addressed) : []
  const why = !d.acts.length ? 'The package is empty.' : blocked ? 'Remove the measures under Veto first, or force them through.' : weak.length ? 'A weak veto stands. Win two thirds of the vote, or force it through.' : v?.invalid ? v.invalid : null
  const lines = !d.open ? [] : [...(d.accepted || (d.saved && !d.saved.why) ? [] : d.acts.length ? d.saved ? [`The saved draft cannot be accepted as it is: ${d.saved.why.split('|').join(' ')}.`] : [] : d.issues.filter(i => i.header.inaction).map(i => `⚠ ${i.need}: without a decision by the end of turn ${d.due - 1}, ${i.header.raisers.length} groups (${count(i.overall.population)} people) gain +${i.header.inaction} unfairness.${d.saved ? ` The saved draft cannot be accepted as it is: ${d.saved.why.split('|').join(' ')}.` : ''}`)),
    ...(law && !d.accepted && d.acts.length ? [`${d.vote?.passes ? `The vote is in favour: the law passes when you end the turn, and is in force a turn later.` : `The vote is not in favour. Without ${v?.objected?.length ? 'two thirds' : 'a majority'} of the vote, or your Accept, by the end of turn ${d.due - 1} the law lapses.`}`] : []),
    ...(weak.length && !d.forced ? [`Weak veto by ${weak.slice(0, 3).map(who).join(', ')}${weak.length > 3 ? ` and ${weak.length - 3} more` : ''}: two thirds of the vote are needed, ${pct(v.share)} are in favour.`] : []),
    ...(v?.bound?.length ? [`The majority is against it, and for ${count(peopleIn(v.bound))} people its decision is obligatory: to accept anyway is unlawful, and they will obey less.`] : []),
    ...missed.filter(i => !law).map(i => `These measures do not reach most of the people who raised ${i.need}. They may stay unsatisfied.`),
    ...(d.acts.length && !why && d.haste?.groups && !law ? [d.speed ? `You end the debate ${d.haste.turns} turns early: ${d.haste.groups} groups (${count(d.haste.people)} people) your measures do not reach gain +${d.haste.value} unfairness.` : `If you speed it up, the debate ends ${d.haste.turns} turns early, and ${d.haste.groups} groups (${count(d.haste.people)} people) your measures do not reach gain +${d.haste.value} unfairness.`] : [])]
  // how many will not comply is known once the prognosis is worked out
  const defy = h('div'), warnings = h('div', { class: 'deb-warn', hidden: !lines.length }, lines.map(x => h('div', null, x)), defy)

  const outlook = h('div')
  if (d.open) { const now = peopleOf(app.client.viewCtx(), me), acts = d.acts.filter((_, i) => !d.vetoes[i]?.length)
    if (ui.forecast?.client !== app.client) ui.forecast = new PackageForecast(app.client)
    const turns = forecastLength(d.turnsLeft), ask = (acts, f) => ui.forecast.get({ country: me, keys: d.keys, acts, turns, speed: d.speed && acts.length > 0 }, f), run = {}
    const show = () => { if (!run.end || !run.base) return
      const told = defiance(run.end, acts.length ? run.base : null); defy.replaceChildren(...told.map(x => h('div', null, x))); warnings.hidden = !lines.length && !told.length
      outlook.replaceChildren(prognosis({ acts, now, ...run, lacks: acts.length ? lacksOf(d) : [] })) }
    const on = part => f => { run[part] = f; show() }
    run.base = ask([], on('base')); run.end = acts.length ? ask(acts, on('end')) : run.base
    if (!acts.length) run.base.onChange = f => { run.base = run.end = f; show() }
    show() }
  const issues = closedCard(`Issues in this package (${d.issues.length})`, null, d.issues.map(i => { const x = i.header
    return fold(`issue:${i.key}`, law ? `Law under consideration: ${actText(law)}` : i.need === CLAIM ? `Claim: ${count(i.overall.population)} people hold Assembly seats but have no Assembly` : Object.values(SEAT_WISH).includes(i.need) ? `${topicName(i.need)}: a petition of ${count(i.overall.population)} people` : i.need === DEMOB ? `Demobilization: a petition of ${count(i.overall.population)} people, ${pct(i.overall.gap)} of them under arms` : x.request ? `${i.need}: a petition, grievance ${pct(i.overall.gap)}, ${count(i.overall.population)} people` : `${i.need}: ${pct(i.overall.gap)} over compliance, ${count(i.overall.population)} people`, '',
      law ? h('p', { class: 'muted' }, 'You put this law forward; the seats that may speak on it debate and vote.') : i.need === CLAIM ? h('p', { class: 'muted' }, 'They want an Assembly to sit in. Refusing costs nothing by itself, but as long as they have none they miss self-rule, and that grievance grows.') : Object.values(SEAT_WISH).includes(i.need) ? h('p', { class: 'muted' }, `Nobody sits in the ${i.need === SEAT_WISH.empire ? 'Council' : 'Assembly'} you founded, so these people ask for seats there. Refusing costs nothing.`) : i.need === DEMOB ? h('p', { class: 'muted' }, 'There is peace and no country threatens you, so these people want their men back at work. Refusing costs nothing.') : x.request ? h('p', { class: 'muted' }, 'These people comply, but ask for a better life. Ignoring or refusing a petition costs nothing.') : null,
      h('p', { class: 'muted' }, `${law ? '' : `Raised by ${x.name.replace(/^[^:]+: /, '')}${x.petition ? ', by Petition Right' : ''}. `}Debated in the ${bodyName(x.assemblies ?? x.assembly)}.`),
      d.open && !x.request ? h('div', { class: 'row' }, button('Extend', () => openDraft('extendDebates', { questionKey: i.key }))) : null,
      law ? null : h('details', null, h('summary', null, `Why: by Region (${i.why.length})`), h('div', { class: 'deb-scroll' }, i.why.map(r => h('details', null, h('summary', null, h('span', null, r.region), bar(r.gap, { tone: 'bad' }), h('span', { class: 'muted' }, `${r.population} people`)),
        r.cells.map(c => h('div', { class: 'deb-row' }, h('span', null, `${c.nation} ${c.estate}`), bar(c.gap, { tone: 'bad' }), h('span', { class: 'muted' }, `${c.population}`)))))))) }))

  const group = (title, list, tone) => (list.length ? h('details', null, h('summary', null, `${title} (${list.length} groups)`), h('div', { class: 'deb-scroll' }, list.map(e => h('div', { class: 'deb-row' }, h('span', null, who(e.cell)), badge(`${tone === 'good' ? '+' : '−'}${e.size}`, tone))))) : null)
  const effects = v?.effects ? closedCard('Gains and burdens', null, group('Gains', v.effects.gain, 'good'), group('Pays', v.effects.pay, 'bad'), !v.effects.gain.length && !v.effects.pay.length ? h('p', { class: 'muted' }, 'Nobody gains or loses a right or duty.') : null,
    v.harm.map(o => h('p', null, badge('hurts another debate', 'warn'), ` ${o.name}`))) : null

  const list = v?.voters ?? d.voters
  const judged = !!v?.regions, R = d.regions, blank = v?.invalid ?? (d.open ? 'Add measures to see who likes them.' : null)      // the map is always there; without measures to judge it has no colours
  const mood = h('div', { class: 'deb-mood' }, minimap(map, me, new Set(), { width: 330, height: 200, tint: r => (judged && R[r] ? moodColour(R[r].score) : null),
    label: r => (!R[r] ? `${r}: nobody lives here` : judged ? `${r}: ${count(R[r].forIt)} people in favour, ${count(R[r].against)} against` : `${r}: ${count(R[r].population)} people`) }),
    judged ? h('p', { class: 'muted' }, 'Green: the people there approve, the greener the more. Red: they are unhappy with these measures. Hover for numbers.') : blank ? h('p', { class: 'muted' }, blank) : null)
  const vote = card('What the estates think of it', v?.share != null ? h('div', { class: 'deb-tally', title: `${pct(v.share)} in favour, ${v.objected.length ? 'two thirds' : 'half'} is marked` }, h('div', { class: 'deb-yes', style: { width: pct(v.share) } }), h('div', { class: 'deb-mark', style: { left: pct(v.need) } })) : null,
    v?.share != null ? h('p', null, `${pct(v.share)} of the voting weight in favour`, h('span', { class: 'muted' }, `. ${v.objected.length ? 'A weak veto is raised, so two thirds pass it' : 'More than half pass it'}. You can accept it without them${law ? ', but those against will resent it as unfair' : ''}; only a veto stops you, and you can force it through.`)) : d.open && !list.length ? h('p', { class: 'muted' }, 'Nobody holds a seat, a Petition Right or a Veto here.') : null, mood,
    list.length ? h('details', null, h('summary', null, `Voters (${list.length})`), h('div', { class: 'deb-scroll' }, list.map(c => h('div', { class: 'deb-row' }, h('span', null, who(c.cell)), h('span', { class: 'muted' }, `weight ${c.weight}`), c.yes == null ? null : badge(c.yes ? 'for' : 'against', c.yes ? 'good' : 'bad'))))) : null)

  const foot = h('div', { class: 'row neg-foot' }, d.open ? [h('span', { class: 'muted' }, d.accepted ? d.speed ? 'Accepted and sped up: carried out when you end the turn, and the debate ends then. Any change makes it a draft again.' : d.forced ? 'Forced through the veto: carried out when you end the turn. Any change makes it a draft again.' : 'Accepted: carried out when you end the turn. Any change makes it a draft again.' : d.acts.length && !player ? 'Proposed by this AI Government' : law ? (d.acts.length && why) || '' : `${d.acts.length && why ? `${why} ` : ''}${d.saved ? d.saved.same ? `Saved: accepted when the debate ends, at the end of turn ${d.due - 1}, unless you decide otherwise.` : `Changed since you saved it. Unless you save again, the draft as you saved it (${d.saved.acts.length} ${d.saved.acts.length === 1 ? 'measure' : 'measures'}) is accepted at the end of turn ${d.due - 1}.` : d.acts.length ? 'Not saved: it will not be accepted when the debate ends.' : ''}`),
    button(law ? 'Withdraw the law' : 'Discard draft', async () => { await send([], law ? 'vote' : 'draft', {}, null); await draw() }, { id: 'debate-discard', class: 'no', disabled: !d.acts.length && !d.saved }),
    button(law ? 'Leave it to the vote' : 'Save draft', async () => { if (!law) await send(d.acts, 'draft', {}, 'now'); else if (d.acts.length && (d.order || d.accepted)) await send(d.acts, 'vote'); await close() }, { id: 'debate-save', class: 'third', title: law ? 'The vote is taken when you end the turn; the law passes with more than half, or two thirds against a weak veto' : 'Keep the measures and decide later. If you do not decide, the draft as saved now is accepted when the debate ends; later changes count only if you save again' }),
    d.acts.length && (blocked || weak.length) && !d.accepted ? button('Force through veto', async () => { await send(d.acts, 'accept', { force: true }); await close() }, { id: 'debate-force', class: 'third', disabled: foreign || !!v?.invalid, title: foreign ? 'Another country refuses it: that can not be forced' : 'Carried out when you end the turn. Those whose veto you ignore will resent it hugely, the other holders of a veto less. A weak veto costs much less where no Council or Assembly speaks on the matter' }) : null,
    button('Accept', async () => { await send(d.acts, 'accept'); await close() }, { id: 'debate-accept', class: 'yes', disabled: !!why || (d.accepted && !d.speed), title: why ?? 'The debate counts as addressed; the measures are carried out when you end the turn' }),
    d.haste && !law ? button('Accept and speed up', async () => { await send(d.acts, 'accept', { speed: true }); await close() }, { id: 'debate-speed', class: 'yes', disabled: !!why || d.speed, title: why ?? (d.haste.groups ? `The debate ends with this turn, ${d.haste.turns} turns early. Your measures do not reach ${d.haste.groups} groups who raised these issues: they gain +${d.haste.value} unfairness` : `The debate ends with this turn, ${d.haste.turns} turns early. Your measures reach most of those who raised these issues, so nobody resents it`) }) : null,
    button('Close', close, { title: d.accepted || law || !d.acts.length || d.saved?.same ? null : 'Your changes stay here, but they are not saved' })] : [badge(d.status), button('Close', close, { class: 'primary' })])

  const top = host.querySelector('.neg-body')?.scrollTop ?? 0
  host.replaceChildren(h('div', { class: 'sheet neg deb-sheet' }, h('div', { class: 'deb-head' }, h('h3', null, 'Debates'), tabs, warnings), h('div', { class: 'neg-body' }, h('div', null, pack, wanted, persuasion, measures), h('div', null, vote, outlook, issues, effects)), foot))
  host.querySelector('.neg-body').scrollTop = top
}

/** Of the needs under debate, the goods that are still missing today and why, to say what a package without effect leaves out. */
function lacksOf(d) {
  const ctx = app.client.viewCtx(), keys = [...new Set(d.issues.flatMap(i => i.header.raisers))], tiers = new Set(d.issues.map(i => ctx.ruleset.needs[i.need]?.tier))
  return shortages(ctx, keys).filter(r => tiers.has(r.tier) && r.missing > 0).map(r => ({ goods: r.goods.join(' or '), share: r.missing / r.need, soldOut: r.short.some(s => s.why === 'stock'), money: r.short.some(s => s.why === 'money') })) }

/** Those who will not comply in the first turn after the debate ends, by what they do, for the warning at the top; `base` = the forecast without the measures, null when there are none. [] until the forecast is ready. */
function defiance(end, base) {
  const p = end.done && end.rows.at(-1).people.acts, w = base?.done && base.rows.at(-1).people.acts; if (!p || (base && !w)) return []
  const n = x => count(p[x].people), m = x => count(w[x].people), some = x => p[x].people >= 0.5
  return [some('armed') && (w ? `⚠ With these measures ${n('armed')} people will take up arms, without them ${m('armed')}.` : `⚠ If nothing is decided, ${n('armed')} people will take up arms.`),
    some('refusal') && (w ? `⚠ With these measures ${n('refusal')} people will refuse taxes and duties, without them ${m('refusal')}.` : `⚠ If nothing is decided, ${n('refusal')} people will refuse taxes and duties.`),
    some('petition') && (w ? `⚠ With these measures ${n('petition')} people will petition and hoard, without them ${m('petition')}.` : `⚠ If nothing is decided, ${n('petition')} people will petition and hoard.`)].filter(Boolean) }

/** What to expect in the first turn after the debate ends (client/packageForecast.js), in people: satisfied, not satisfied, not complying, and what those do. A row opens to the groups by Nation and Estate.
 *  `end` = the forecast of the package, `base` = the one without a decision (the same object when the package is empty), `now` = today. While a forecast is not there yet its numbers are dots. */
function prognosis({ acts, now, base, end: f, lacks }) {
  const row = f.done ? f.rows.at(-1) : null, without = base.done ? base.rows.at(-1) : null, p = row?.people, w = acts.length ? without?.people : null
  const broken = f.error ?? base.error, title = acts.length ? 'What to expect with these measures' : 'What to expect if nothing is decided'
  if (broken) return closedCard(title, null, badge(`cannot be calculated: ${broken}`, 'bad'))
  const n = b => (b ? count(b.people) : '…'), line = (label, get, tone) => { const b = p && get(p), groups = Object.entries(b?.by ?? {}).filter(([, x]) => x >= 0.5).sort((x, y) => y[1] - x[1])
    const head = [h('span', null, label), h('span', null, badge(`${n(b)} people`, b && b.people < 0.5 ? undefined : tone), h('span', { class: 'muted' }, ` now ${n(get(now))}${acts.length ? `, without them ${n(w && get(w))}` : ''}`))]
    return groups.length ? h('details', { class: 'deb-out' }, h('summary', { class: 'deb-row' }, head), h('div', { class: 'deb-scroll' }, groups.map(([id, x]) => h('div', { class: 'deb-row' }, h('span', null, id), h('span', { class: 'muted' }, `${count(x)} people`))))) : h('div', { class: 'deb-row' }, head) }
  const dropped = row?.dropped.map(x => h('p', null, badge('would not be carried out', 'bad'), ` ${actText(acts[x.act])}: ${x.reason}`))
  const side = acts.length && row && without ? sideOf(without.cells, row.cells) : null, felt = side && (side.better.people >= 0.5 || side.worse.people >= 0.5)
  return closedCard(title, null, dropped,
    line('Satisfied', x => x.satisfied, 'good'), line('Not satisfied, but they comply', x => x.unsatisfied, 'warn'), line('Not complying', x => x.defiant, 'bad'),
    h('h4', null, 'What those who do not comply will do'), line('Petitions and hoarding', x => x.acts.petition, 'warn'), line('Refuse taxes and duties', x => x.acts.refusal, 'bad'), line('Take up arms', x => x.acts.armed, 'bad'), line('Nothing yet', x => x.acts.waiting, 'warn'),
    side ? h('p', null, felt ? ['Your measures leave ', h('b', { class: 'green' }, `${count(side.better.people)} people better off`), ' and ', h('b', { class: 'red' }, `${count(side.worse.people)} worse off`), ' than no decision.'] : h('span', { class: 'deb-lack' }, 'Your measures change nothing people would notice.')) : null,
    side && !felt ? lacks.map(l => h('p', null, `${pct(l.share)} of the ${l.goods} is missing${l.soldOut ? ', because the market has sold out: more must be made, bought or granted' : l.money ? ', because people cannot pay for it' : ''}.`)) : null)
}
