// ui/views/world.js — World workspace: Countries | Relations (ties, opinions with their reasons, how others see your rule) | Treaties | Negotiations (talks and Peace Conferences) | War.
import { onMap } from '../../modules/countries/lifecycle.js'
import { h, svg, card, tabs, table, sorting, holdButton, bar, badge, tierTone, rose } from '../dom.js'
import { select, openDraft, renderAll } from '../app.js'
import { openTalks, warWith, peaceTitle } from './negotiation.js'
import { openPicker } from './talksPicker.js'
import { openActs } from './foreignActs.js'
import { termText, treatyText, treatyType, decisionText, CAUSE, TIER } from '../../client/termWords.js'
import { openConsents } from '../../modules/diplomacy/consent.js'
import { treatiesOf } from '../../modules/diplomacy/common.js'
import { holdSeconds } from '../../client/settings.js'
import { namer, talkPartners, acceptState, leaveState } from '../../client/negotiationScreen.js'
import { answeredThisTurn, offerAnswered, consentAnswered } from '../../client/problems.js'
import { beliefPct, callWhy, AXES } from '../../client/foreignActs.js'
const TABS = ['Countries', 'Relations', 'Treaties', 'Negotiations', 'War'], KIND_COLOR = { Alliance: '#2e8b57', Military: '#4fa3a5', Confederation: '#1e6fb5', Dependency: '#b5651e', Sanction: '#c0392b', Cooperation: '#7a7a2e' }
const share = p => [bar(p / 100), ` ${p}%`]
/** What one Country believes of another: from -100% to 100%, a bar from the middle (0 = indifferent), left and red for bad, right and green for good. */
export const belief = x => h('span', { title: '\u2212100% = despised, 0% = indifferent, 100% = fully trusted' }, bar(x, { min: -3, max: 3, signed: true, tone: x < 0 ? 'bad' : 'ok' }), ` ${points(beliefPct(x))}`)
const points = x => `${x > 0 ? '+' : x < 0 ? '\u2212' : ''}${Math.abs(x)}%`
/** The state of affairs with a Country (`relationStates`). */
const STATE = { war: ['War', 'bad'], overlord: ['Your overlord', 'warn'], dependency: ['Your dependency', 'ok'], confederation: ['Confederation', 'ok'], alliance: ['Alliance', 'ok'], military: ['Military', 'ok'], rivalry: ['Rivalry', 'bad'], cooperation: ['Cooperation', 'ok'], wary: ['Wary', 'warn'] }
const stateBadge = s => (STATE[s] ? badge(...STATE[s]) : '\u2014')
/** Rows of an opinion, each a signed bar with its points: what is remembered, or what is felt. */
const factorRows = (rows, max) => h('table', { class: 'grid mini' }, h('tbody', null, rows.map(r => h('tr', null, h('td', null, r.label), h('td', { class: 'muted' }, r.turn == null ? '' : `turn ${r.turn}`), h('td', null, bar(r.value, { min: -max, max, signed: true, tone: r.value < 0 ? 'bad' : 'ok' })), h('td', { class: 'num' }, points(Math.round(r.value * 1000 / 3) / 10))))))
function opinionDetails(o) {
  const max = Math.max(0.5, ...[...o.conduct, ...o.feelings].map(r => Math.abs(r.value)))
  return h('div', { class: 'why-opinion' }, h('div', { class: 'row' }, h('b', null, 'What it believes of you'), belief(o.belief)), h('p', { class: 'muted' }, 'Every act it remembers moves it, and fades with time. A border, claims, foreign ideals and rival ambitions weigh on it for as long as they last.'), o.conduct.length ? factorRows(o.conduct, max) : h('p', { class: 'muted' }, 'It remembers nothing of note, good or bad.'),
    h('div', { class: 'row' }, h('b', null, 'What it feels for you'), belief(o.feelingsTotal)), h('p', { class: 'muted' }, 'The ties of its people and how your record fits their ideals. This changes slowly, as your record does.'), o.feelings.length ? factorRows(o.feelings, max) : h('p', { class: 'muted' }, 'Nothing draws it to you or away from you.')) }
/** Relations: one row per Country; a row opens in place on the reasons of its opinion and its causes for war (what the Mirror used to show). */
function relationsCard(app, me, others, states, mirror, N, trade) {
  const worth = (id, way) => trade.by[id]?.[way] ?? 0, money = (id, way) => { const v = worth(id, way), part = trade.income > 0 ? 100 * v / trade.income : 0; return v > 0 ? `${v < 10 ? v.toFixed(1) : men(v)} (${part < 10 ? part.toFixed(1) : Math.round(part)}%)` : '\u2014' }
  const open = (app.ui.openRelations ??= new Set()), body = h('tbody'), cbs = id => mirror.cbsAgainstMe.find(x => x.holder === id)?.cbs ?? []
  const details = async id => { const o = await app.q('opinionBreakdown', { observer: id, country: me }), against = cbs(id)
    return [h('h4', null, `Why ${N(id)} thinks so of you`), opinionDetails(o), h('b', null, 'Its causes for war against you'), against.length ? against.map(c => h('div', null, badge(c.tier, tierTone(c.tier)), ` ${CAUSE[c.reason] ?? c.reason}`, c.recognised === false ? ' \u00b7 others do not recognise it' : '')) : h('p', { class: 'muted' }, 'none')] }
  const tie = r => TIER[r.tier] ?? r.tier?.toLowerCase() ?? 'Neutral', head = [['name', 'Country'], ['state', 'Relations', r => STATE[states[r.id]]?.[0] ?? ''], ['tie', 'tie', tie], ['mine', 'what you think of them', r => r.reputationOfThem], ['theirs', 'what they think of you', r => r.reputationOfMe], ['export', 'Export', r => worth(r.id, 'out')], ['import', 'Import', r => worth(r.id, 'in')], ['cbs', 'causes for war against you', r => cbs(r.id).length], ['power', 'share of world power']]
  const S = sorting('relations', head.map(([key, label, sort]) => ({ key, label, sort })), 'power')
  const draw = async () => { const rows = []
    for (const r of S.rows(others)) { const on = open.has(r.id)
      rows.push(h('tr', { class: `click ${on ? 'sel' : ''}`, 'data-relation': r.id, 'aria-expanded': String(on), onclick: async () => { on ? open.delete(r.id) : open.add(r.id); await select('country', r.id); await draw() } }, h('td', null, `${on ? '\u25be' : '\u25b8'} ${r.name}`), h('td', null, stateBadge(states[r.id])), h('td', null, tie(r)), h('td', null, belief(r.reputationOfThem)), h('td', null, belief(r.reputationOfMe)), h('td', { class: 'num' }, money(r.id, 'out')), h('td', { class: 'num' }, money(r.id, 'in')), h('td', null, cbs(r.id).length ? badge(`${cbs(r.id).length}`, 'warn') : '\u2014'), h('td', null, share(Math.round(r.power * 100)))))
      if (on) rows.push(h('tr', { class: 'relation-more' }, h('td', { colspan: 9 }, await details(r.id)))) }
    body.replaceChildren(...rows) }
  draw(); return card('Relations (click a country for the reasons)', h('p', { class: 'muted' }, 'Export and Import: what your people sold there and bought there last turn, in Wealth, and in brackets as a share of all your people\u2019s income.'), h('div', { class: 'scroll-x' }, h('table', { class: 'grid' }, h('thead', null, h('tr', null, S.heads(draw))), body))) }

export { STATE }

// ---- War: every war of yours, side against side
const men = x => Math.round(x).toLocaleString('en'), pct = x => `${Math.round(x * 100)}%`
/** How the estimate reads, from the player's side. */
const verdict = b => (b >= 0.5 ? ['You are winning', 'ok'] : b >= 0.15 ? ['You have the upper hand', 'ok'] : b > -0.15 ? ['Evenly matched', 'muted'] : b > -0.5 ? ['They have the upper hand', 'warn'] : ['You are losing', 'bad'])
/** Two sides on one line: your part from the left in green, theirs from the right in red. */
const duel = (x, y) => h('div', { class: `duel ${x + y ? '' : 'none'}`, title: `${men(x)} against ${men(y)}` }, h('i', { style: { width: `${x + y ? 100 * x / (x + y) : 0}%` } }))
function warCard(w, me, N) {
  const { us, them } = w.totals, [text, tone] = verdict(w.balance), line = (label, k, hint) => h('tr', { title: hint }, h('td', null, label), h('td', { class: 'num' }, men(us[k])), h('td', null, duel(us[k], them[k])), h('td', { class: 'num' }, men(them[k])))
  const lost = r => (r.lost ? h('tr', null, h('td', null, r.id === me ? 'Yours' : r.name), h('td', null, bar(r.lost.share, { tone: w.sides.us.includes(r) ? 'bad' : 'ok' }), ` ${pct(r.lost.share)}`), h('td', { class: 'muted' }, `${r.lost.provinces} of ${r.lost.of} provinces`)) : null)
  const side = rows => rows.map(r => (r.id === me ? 'You' : r.name)).join(', '), part = (label, x) => h('span', { class: 'chip' }, `${label} ${points(Math.round(x * 100))}`)
  return card(`War with ${w.name}`, h('div', { class: 'row' }, badge(w.active ? 'fighting' : 'declared, fighting begins next turn', w.active ? 'bad' : 'warn'), h('span', { class: 'muted' }, `${w.attacker ? 'You attacked' : w.internal ? 'They rose' : 'They attacked'}${w.since == null ? '' : ` on turn ${w.since}`}`), badge(text, tone), w.conference ? badge('Peace Conference open', 'ok') : null),
    h('div', { class: 'row' }, h('b', null, 'Balance of power'), bar(w.balance, { min: -1, max: 1, signed: true, tone: w.balance < 0 ? 'bad' : 'ok', title: '\u2212100% = they win outright, 100% = you do' }), points(Math.round(w.balance * 100)), part('armies', w.parts.forces), part('potential', w.parts.potential), part('land', w.parts.land)),
    h('table', { class: 'grid mini war-sides' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', { class: 'num' }, side(w.sides.us)), h('th', null, ''), h('th', { class: 'num' }, side(w.sides.them)))), h('tbody', null,
      line('Strength of the armies', 'strength', 'men, weighed by their cohesion and supply'), line('Men under arms', 'men', 'standing army and levies in the field'), line('Total potential', 'potential', 'standing army, levies in the field and levies that can still be called up'), line('\u2003standing army', 'standing'), line('\u2003levies in the field', 'levy'), line('\u2003levies still at home', 'home'))),
    h('h4', null, 'Population conquered'), h('table', { class: 'grid mini' }, h('tbody', null, [...w.sides.us, ...w.sides.them].map(lost))),
    h('div', { class: 'row' }, h('button', { class: 'primary', 'data-war-peace': w.id, disabled: !w.active, title: w.active ? null : 'A conference is possible once the fighting has begun.', onclick: () => openTalks({ war: w.id }) }, peaceTitle(w.id)), w.callable.map(c => h('button', { 'data-call': c.id, onclick: () => openActs(c.id, { tick: `call:${w.id}` }) }, `Call ${c.name} to war\u2026`))),
    w.called.map(c => h('div', { class: 'muted' }, c.state === 'open' ? `${c.name} was called to this war and has not answered yet.` : c.state === 'joined' ? `${c.name} came when you called.` : c.state === 'refused' ? `${c.name} refused your call to war${c.why ? `: ${callWhy(c.why)}` : ''}.` : `The call to ${c.name} came to nothing: ${c.why}.`))) }
const answerCall = (app, me, id, accept) => async () => { await app.client.submit({ actor: { kind: 'government', country: me }, type: 'answerCall', params: { id, accept } }); await renderAll() }
function callsCard(app, me, calls) {
  return card(`Calls to war (${calls.length})`, calls.map(c => { const sent = app.client.orders.find(o => o.type === 'answerCall' && o.params.id === c.id)
    return h('div', { class: 'neg-term', 'data-call-from': c.by }, h('span', null, `${c.name} calls you to its war with ${c.enemy}. Without an answer within ${c.left} turns it counts as refused, and it will think worse of you.`), sent ? badge(sent.params.accept ? 'you join the war next turn' : 'you refuse', sent.params.accept ? 'ok' : 'warn')
      : h('div', { class: 'row' }, h('button', { class: 'yes', disabled: !!c.blocked, title: c.blocked, onclick: answerCall(app, me, c.id, true) }, 'Accept'), h('button', { class: 'no', onclick: answerCall(app, me, c.id, false) }, 'Refuse'), c.blocked ? h('span', { class: 'muted' }, c.blocked) : null)) })) }
export async function warTab(app, me, N) {
  const { mine, others, calls } = await app.q('warDesk', { country: me }), m = await app.q('military', { country: me }), free = Object.keys(app.client.state.countries).some(c => c !== me && onMap(app.client.state.countries[c]) && !warWith(c))
  return h('div', null, calls.length ? callsCard(app, me, calls) : null, mine.length ? mine.map(w => warCard(w, me, N)) : card('Your wars', h('p', { class: 'muted' }, 'You are at peace.')),
    free ? h('div', { class: 'row' }, h('button', { class: 'no', onclick: () => openDraft('declareWar') }, 'Declare war\u2026')) : null,
    others.length ? card('Wars without you', others.map(w => h('div', { class: 'row' }, `${w.a} against ${w.b}${w.active ? '' : ' (declared)'}`, w.help.map(c => h('button', { 'data-intervene': c.id, onclick: () => openActs(c.id, { tick: `intervene:${w.id}` }) }, `Intervene in war beside ${c.name}\u2026`))))) : null,
    m.blocs.length ? card('Rebels', table([{ key: 'country', label: 'against', render: b => N(b.country) }, { key: 'status', label: 'status', render: b => badge(b.status) }, { key: 'x', label: '', render: b => (b.status === 'active' && b.country !== me ? h('button', { onclick: () => openActs(b.country) }, 'Act\u2026') : '') }], m.blocs)) : null) }

// A Peace Conference that would conclude with no obligatory and no accepted optional term is a White Peace (ui__kb, Analysis Widgets, Rule 29): it is named and explained, never shown as an empty list.
const WHITE_PEACE = 'Both sides end the war with no terms: no province changes owner, no treaty is made, and every occupied province returns to its owner.'
/** Accept, held for a moment (`holdMs`, client/settings.js): sends one order. `state` as `acceptState` gives it; `sent` = an answer is already among the orders. */
const HOLD = `Hold for ${holdSeconds()} seconds to accept.`, HOLD_TABLE = `Hold for ${holdSeconds()} seconds: you sign the table as it stands.`, HOLD_PEACE = `Hold for ${holdSeconds()} seconds: you sign the peace as it stands, optional demands included.`
const HOLD_LEAVE = `Hold for ${holdSeconds()} seconds: you leave the talks next turn, and the table is cleared.`, HOLD_LEAVE_MARK = `Hold for ${holdSeconds()} seconds: you leave the talks next turn, and the table is cleared. You are the stronger side, so they will also think worse of you.`
const separateHint = names => `Hold for ${holdSeconds()} seconds: you sign the peace as it stands, optional demands included. It is a separate peace: ${names} would fight on.`
const acceptButton = (app, me, state, sent, order, hint) => (sent ? badge('sent: it is decided next turn', 'ok') : h('span', null,
  h('span', { title: state.ok ? null : state.reason }, holdButton('Accept', async () => { await app.client.submit({ actor: { kind: 'government', country: me }, ...order }); await renderAll() }, { class: 'yes', disabled: !state.ok, title: state.ok ? hint : state.reason })), state.separate?.length ? [' ', badge('a separate peace', 'warn')] : null))
function acceptSession(app, me, n, N) {
  const sent = answeredThisTurn(app.client, me, n), state = sent ? null : acceptState(app.client, { country: me, id: n.id })
  return [acceptButton(app, me, state, sent, { type: 'sendTerms', params: { id: n.id, sign: true } }, n.kind !== 'peace' ? HOLD_TABLE : state?.separate.length ? separateHint(state.separate.map(N).join(', ')) : HOLD_PEACE), sent ? null : leaveButton(app, me, n)] }
/** Leave talks, held in the same way. */
function leaveButton(app, me, n) { const s = leaveState(app.client, { country: me, id: n.id }), hint = s.ok ? (s.mark ? HOLD_LEAVE_MARK : HOLD_LEAVE) : s.reason
  return h('span', { title: s.ok ? null : hint }, holdButton('Leave talks', async () => { await app.client.submit({ actor: { kind: 'government', country: me }, type: 'withdrawNegotiation', params: { id: n.id } }); await renderAll() }, { class: 'no', 'data-leave': n.id, disabled: !s.ok, title: hint })) }
/** What a dependency or a confederate of yours wants to sign with somebody else, and cannot without you. */
function consentCard(app, me, N) {
  const list = openConsents(app.client.viewCtx(), me), answer = (id, accept) => async () => { await app.client.submit({ actor: { kind: 'government', country: me }, type: 'answerConsent', params: { id, accept } }); await renderAll() }; if (!list.length) return null
  return card(`Your consent is asked (${list.length})`, list.map(c => { const sent = consentAnswered(app.client, me, c.id), yours = c.spec.kind === 'Dependency' && treatiesOf(app.client.viewCtx()).some(t => t.kind === 'Dependency' && t.overlord === me && t.subject === c.of)
    return h('div', { class: 'neg-term', 'data-consent': c.id }, h('div', null, termText(c.spec, c.of, c.with, N), h('div', { class: 'muted' }, `Without an answer within ${c.left} turns it counts as refused.`), yours ? h('div', { class: 'bf-warn' }, `If you agree, ${N(c.of)} is no longer your dependency.`) : null), sent ? badge(sent.params.accept ? 'you agree' : 'you refuse', sent.params.accept ? 'ok' : 'warn')
      : h('div', { class: 'row' }, h('button', { class: 'yes', onclick: answer(c.id, true) }, 'Accept'), h('button', { class: 'no', onclick: answer(c.id, false) }, 'Refuse'))) })) }
/** The talks and, in a card of their own (`peace`), the Peace Conferences: one row per session, for reading only. Terms are put, taken off, signed and left on the Negotiation screen. */
function negotiationsCard(app, all, me, N, wars, peace) {
  const ng = all.filter(n => (n.kind === 'peace') === peace), other = n => (n.a === me ? n.b : n.a), side = n => (n.a === me ? 'a' : 'b'), them = n => (n.a === me ? 'b' : 'a'), open = ng.filter(n => n.state === 'open')
  const terms = n => { const cede = n.terms.filter(t => t.spec.kind === 'Cede'), rest = n.terms.filter(t => t.spec.kind !== 'Cede'), by = {}; for (const t of cede) by[t.spec.recipient] = (by[t.spec.recipient] ?? 0) + 1
    const lines = [...Object.entries(by).map(([c, k]) => h('div', null, `${N(c === n.a ? n.b : n.a)} cedes ${k} ${k === 1 ? 'province' : 'provinces'} to ${N(c)}`)), ...rest.map(t => h('div', null, termText(t.spec, t.by, t.by === n.a ? n.b : n.a, N), t.spec.class === 'optional' ? ' (optional)' : ''))]
    return [...lines, n.kind === 'peace' && n.whitePeace ? h('div', { class: 'white-peace', title: WHITE_PEACE }, badge('White peace', 'ok'), h('span', { class: 'muted' }, ` ${WHITE_PEACE}`)) : null, !lines.length && !n.whitePeace ? h('span', { class: 'muted' }, 'nothing yet') : null] }
  const ended = n => (n.state === 'concluded' ? (n.result ?? []).filter(r => !r.installed).map(r => h('div', null, `One term fell away: ${r.reason}`)).concat((n.allies ?? []).filter(x => x.side === me).map(x => h('div', null, x.joint ? `${N(x.country)} made peace too` : `${N(x.country)} fights on: a separate peace`))) : `${n.closedBy ? `${n.closedBy === me ? 'You' : N(n.closedBy)} left the talks` : 'The talks ended'}${n.reason && n.reason !== 'withdrawn' ? `: ${n.reason}` : ''}`)
  const go = peace ? (wars.length ? h('div', { class: 'row' }, h('button', { id: 'open-peace', class: 'primary', onclick: () => openTalks({ peace: true }) }, peaceTitle(wars[0].id))) : null)
    : h('div', { class: 'row' }, talksButton(), actsButton())
  return card(`${peace ? 'Peace Conferences' : 'Negotiations'} (${open.length} open)`, go,
    table([{ key: 'with', label: 'with', render: n => N(other(n)) }, { key: 'state', label: 'state', render: n => badge({ open: 'open', concluded: 'agreed', withdrawn: 'broken off' }[n.state] ?? n.state, n.state === 'open' ? 'ok' : n.state === 'concluded' ? 'muted' : 'warn') }, { key: 'terms', label: 'on the table', render: terms },
      { key: 'signed', label: 'signed by', render: n => (n.state === 'open' ? [n.accepted[side(n)] ? 'you' : null, n.accepted[them(n)] ? N(other(n)) : null].filter(Boolean).join(', ') || 'nobody' : '') },
      { key: 'meter', label: 'how ready they are (100% = they sign)', render: n => (n.state === 'open' ? (n.terms.length || n.kind === 'peace' ? share(n.approval[them(n)]) : '\u2014') : ended(n)) }, { key: 'x', label: '', render: n => (n.state === 'open' ? h('div', { class: 'row' }, h('button', { onclick: () => openTalks({ id: n.id }) }, 'Open'), acceptSession(app, me, n, N)) : '') }], ng, { id: peace ? 'talks:peace' : 'talks', empty: peace ? (wars.length ? 'No Peace Conference has been opened.' : 'You are at peace.') : 'No negotiations.' })) }
const talksButton = () => h('button', { id: 'open-negotiation', class: 'primary', onclick: () => openPicker() }, 'Open negotiations\u2026')
/** The card of Peace Conferences on its own, for the Military workspace. */
export async function peaceTab(app, me, N) { return negotiationsCard(app, await app.q('negotiations', { country: me }), me, N, talkPartners(app.client.viewCtx(), me).wars, true) }
const actsButton = () => h('button', { id: 'open-acts', onclick: () => openActs() }, 'Unilateral act\u2026')
export async function render(app) {
  const u = app.ui, tab = u.tab.Diplomacy ?? 'Countries', me = app.me(), N = namer(app.client.state), head = h('div', { class: 'row toolbar' }, tabs(TABS, tab, async t => { u.tab.Diplomacy = t; await renderAll() }))
  const states = tab === 'Relations' || tab === 'Countries' ? await app.q('relationStates', { country: me }) : {}
  if (tab === 'Relations') { const w = await app.q('world', { country: me }), m = await app.q('mirror', { country: me }), n = w.others.length, R = 110, C = 140, pos = Object.fromEntries(w.others.map((o, i) => { const a = (2 * Math.PI * i) / Math.max(1, n) - Math.PI / 2; return [o.id, [C + R * Math.cos(a), C + R * Math.sin(a)]] })); pos[me] = [C, C]
    const g = svg('svg', { viewBox: '0 0 280 280', width: 280, height: 280, id: 'egograph' }, w.edges.flatMap(e => { const ps = e.parties.filter(p => pos[p]); return ps.length >= 2 ? [svg('line', { x1: pos[ps[0]][0], y1: pos[ps[0]][1], x2: pos[ps[1]][0], y2: pos[ps[1]][1], stroke: KIND_COLOR[treatyType(e)] ?? '#888', 'stroke-width': 3 })] : [] }),
      w.others.map(o => svg('g', { class: `node${app.ui.selected?.kind === 'country' && app.ui.selected.id === o.id ? ' sel' : ''}`, 'data-tie': o.id, onclick: async () => { await select('country', o.id); await renderAll() } }, svg('circle', { cx: pos[o.id][0], cy: pos[o.id][1], r: 14 + 60 * o.power, fill: o.color, stroke: '#fff', 'stroke-width': 2 }), svg('text', { x: pos[o.id][0], y: pos[o.id][1] + 4, 'text-anchor': 'middle', 'font-size': 9, fill: '#fff' }, o.id.slice(0, 8)))),
      svg('circle', { cx: C, cy: C, r: 16 + 60 * w.myPower, fill: app.pkg.countries.countries[me].color, stroke: '#fff', 'stroke-width': 2 }), svg('text', { x: C, y: C + 4, 'text-anchor': 'middle', 'font-size': 9, fill: '#fff' }, 'you'))
    return h('div', null, head, relationsCard(app, me, w.others, states, m, N, await app.q('partnerTrade', { country: me })), h('div', { class: 'split', style: { gridTemplateColumns: 'minmax(300px,1fr) minmax(0,1.4fr)' } },
      card('Ties (click a country to see it in Details)', g, h('div', { class: 'chips' }, Object.entries(KIND_COLOR).map(([k, c]) => h('span', { class: 'chip', style: { borderColor: c } }, k)))),
      card('Portrait', h('p', { class: 'muted' }, 'The mix of ideals your rule serves, as others see it. Opposite petals are opposite ideals and share 100% between them; the middle ring is an even split.'), rose(m.portrait.amalgam, AXES)))) }
  if (tab === 'Treaties') { const t = await app.q('treaties', { country: me })
    const other = r => [...(r.imposers ?? []), r.target, r.overlord, r.subject, ...(r.parties ?? [])].find(c => c && c !== me)
    const joint = (app.client.state.diplomacy.joint ?? []).filter(e => e.member === me || e.by === me), D = app.client.state.diplomacy
    return h('div', null, head, h('div', { class: 'row' }, talksButton()), joint.length ? card('Joint decisions', joint.map(e => h('div', { class: 'neg-term' }, h('span', null, e.member === me ? (e.atOnce ? `${N(e.by)} was sure you agree and acted at once: ${decisionText(e, N, D)}` : e.vetoed ? `You vetoed ${N(e.by)}: ${decisionText(e, N, D)}` : `${N(e.by)} means to do this next turn: ${decisionText(e, N, D)}`) : `${N(e.member)} vetoed your decision: ${decisionText(e, N, D)}`), e.member === me && !e.vetoed && !e.atOnce ? h('button', { class: 'no', onclick: () => openActs(e.by, { tick: `joint:${e.id}` }) }, 'Veto\u2026') : null))) : null,
      card(`Active treaties (${t.active.length})`, table([{ key: 'with', label: 'with', render: r => N(other(r)) }, { key: 'kind', label: 'kind', render: r => badge(treatyType(r)) }, { key: 'text', label: 'what it says', render: r => treatyText(r, N) }, { key: 'since', label: 'since turn', num: true }, { key: 'x', label: '', render: r => (app.client.state.countries[other(r)] ? h('button', { class: 'no', onclick: () => openActs(other(r), { tick: r.kind === 'Sanction' && !r.imposers.includes(me) ? null : `end:${r.id}` }) }, 'End\u2026') : '') }], t.active, { empty: 'No treaties.' })),
      t.grants.length ? card('Goods given', table([{ key: 'turn', label: 'turn', num: true }, { key: 'grantor', label: 'from', render: r => N(r.grantor) }, { key: 'to', label: 'to', render: r => N(r.to) }, { key: 'good', label: 'good' }, { key: 'qty', label: 'amount', num: true }], t.grants)) : null) }
  if (tab === 'Negotiations') { const t = await app.q('treaties', { country: me }), ng = await app.q('negotiations', { country: me }), wars = talkPartners(app.client.viewCtx(), me).wars, incoming = t.proposals.filter(p => p.incoming)
    return h('div', null, head, consentCard(app, me, N), incoming.length ? card(`Waiting for your answer (${incoming.length})`, incoming.map(p => h('div', { class: 'neg-term' }, h('span', null, termText({ axes: [], ...p }, p.from, me, N)), h('div', { class: 'row' }, h('button', { onclick: () => openTalks({ with: p.from }) }, 'Answer'), acceptButton(app, me, { ok: true }, offerAnswered(app.client, me, p.id), { type: 'answerProposal', params: { id: p.id, accept: true } }, HOLD))))) : null,
      negotiationsCard(app, ng, me, N, wars, false), negotiationsCard(app, ng, me, N, wars, true),
      t.proposals.some(p => p.outgoing) || t.rejected.length ? card('Your offers outside the talks', t.proposals.filter(p => p.outgoing).map(p => h('div', null, `${termText({ axes: [], ...p }, me, p.to, N)}: waiting for an answer`)), t.rejected.length ? h('p', { class: 'muted' }, `Refused lately: ${t.rejected.map(r => r.reason).join('; ')}`) : null) : null) }
  if (tab === 'War') return h('div', null, head, await warTab(app, me, N))
  const nation = id => app.pkg.nations?.nations?.[id]?.name ?? id, nationsOf = r => { const own = r.nations.filter(x => x.titular), rest = r.nations.filter(x => !x.titular); return [h('b', null, own.map(x => `${nation(x.nation)} ${Math.round(x.share * 100)}%`).join(', ')), rest.length ? ` (${rest.map(x => `${nation(x.nation)} ${Math.round(x.share * 100)}%`).join(', ')})` : null] }
  const rows = await app.q('countries', { country: me }), n = (key, label) => ({ key, label, num: true })
  // DEBUG ONLY: tick Countries, then one button ends what forbids the war and declares it
  const marked = (u.debugWar ??= new Set())
  const pick = u.debug ? [{ key: 'pick', label: 'war?', render: r => (r.id === me ? '' : h('input', { type: 'checkbox', 'data-war': r.id, checked: marked.has(r.id), onclick: e => e.stopPropagation(), onchange: e => (e.target.checked ? marked.add(r.id) : marked.delete(r.id)) })) }] : []
  const war = u.debug ? h('div', { class: 'row' }, h('button', { id: 'debug-war', class: 'bad', onclick: async () => { await app.client.debugDeclareWar([...marked]); marked.clear(); await renderAll() } }, 'Debug: break treaties and declare war')) : null
  return h('div', null, head, card(`Countries (${rows.length}) · leverage is each Country’s mean over the world`, table([...pick, { key: 'name', label: 'Country' }, { key: 'nation', label: 'Nation', render: r => nationsOf(r), sort: r => nation(r.nations.find(x => x.titular)?.nation ?? '') }, { key: 'state', label: 'Relations', render: r => (r.id === me ? '' : stateBadge(states[r.id])), sort: r => states[r.id] ?? '' }, n('population', 'population'), n('strength', 'military strength'), n('income', 'output last turn'), n('economic', 'economic lev.'), n('diplomatic', 'diplomatic lev.'), n('military', 'military lev.'), n('cultural', 'cultural lev.')], rows, { sortKey: 'population', onRow: async r => { if (r.id !== me) { await select('country', r.id); await renderAll() } } }), war))
}
