// ui/extras.js — Message Feed, badges, Preflight, Allocation Dial widget, Region and Nation cards, explorer (ui__kb). UI-local state only.
import { namer } from '../client/negotiationScreen.js'
import { decisionText } from '../client/termWords.js'
import { turnMessages, splitPlace, warNews, MESSAGE_GROUPS } from '../client/messages.js'
import { WAR_BROKE_OUT } from '../modules/diplomacy/treaties.js'
import { h, card, table, kv, bar, badge, fmt } from './dom.js'
import { app, select, openDraft, renderAll, renderTray } from './app.js'
import { covers } from '../kernel/scope.js'
import { targetLabel } from '../client/measureEdit.js'
import { breakdown } from './views/breakdown.js'
import { actText, openDebateScreen } from './views/debate.js'
import { mobilizeEmpire } from './views/mobilize.js'
import { focusPlace } from './views/map.js'
import { openTalks, warWith } from './views/negotiation.js'
import { problemsOf, nextProblem } from '../client/problems.js'

// ---- Message Feed and attention badges
/** The log keeps the last messages of every Country played; only those of the Country played now are shown and counted. */
export const feedOf = app => app.ui.feed.filter(m => m.country === app.me())
const post = (app, list) => { app.ui.feed.unshift(...list.map(m => ({ ...m, unread: true })).reverse()); app.ui.feed.length = Math.min(app.ui.feed.length, 200) }
/** Files the messages of a turn (client/messages.js); true when one of them is urgent. */
export function collect(app, rep, turn) {
  const list = turnMessages(app.client.state, rep, turn, app.me(), actText); post(app, list)
  return list.some(m => m.urgent) }
/** Diplomacy news for the player: a session or term from the other side, an incoming proposal, a war declared on it. Each is reported once; the first look at a Country only records what is there. A row = [key, workspace, text, the other Country, tab, more of the message: its `screen`, `kind`, `place`]. */
export async function diploNews(app, turn) {
  const me = app.me(), [ng, tr] = await Promise.all([app.q('negotiations', { country: me }), app.q('treaties', { country: me })]), news = [], N = namer(app.client.state)
  for (const n of ng.filter(x => x.state === 'open')) { const other = n.a === me ? n.b : n.a, peace = n.kind === 'peace' ? 'Peace Conference' : 'Negotiation'
    if (n.a !== me) news.push([`ng:${n.id}`, 'Diplomacy', `${peace} opened by ${N(other)}`, other, 'Negotiations', { screen: ['talks', { id: n.id }] }])
    for (const t of n.terms.filter(t => t.by !== me)) news.push([`term:${n.id}:${t.id}`, 'Diplomacy', `${peace} with ${N(other)}: new terms on the table`, other, 'Negotiations', { screen: ['talks', { id: n.id }] }]) }
  for (const p of tr.proposals.filter(p => p.incoming)) news.push([`pr:${p.id}`, 'Diplomacy', `Proposal from ${N(p.from)}`, p.from, 'Negotiations', { screen: ['talks', { with: p.from }] }])
  const D = app.client.state.diplomacy, WHY = { veto: 'your estates vetoed it', 'their-veto': 'their estates vetoed it', unsigned: 'they did not sign it' }
  for (const [id, f] of Object.entries(D.failedPeace ?? {})) { const w = app.client.state.war.wars.find(x => x.id === id); if (w && f.side === me) news.push([`peace-failed:${id}:${f.turn}`, 'Diplomacy', `The peace you signed with ${N(w.a === me ? w.b : w.a)} did not come about: ${WHY[f.why]}`, w.a === me ? w.b : w.a, 'Negotiations', { screen: ['talks', { war: id }] }]) }
  for (const e of D.joint ?? []) { if (e.member === me && e.atOnce) news.push([`joint:${e.id}`, 'Diplomacy', `${N(e.by)} was sure you agree and acted at once: ${decisionText(e, N, D)}`, e.by, 'Treaties'])
    else if (e.member === me && !e.vetoed) news.push([`joint:${e.id}`, 'Diplomacy', `${N(e.by)} means to ${decisionText(e, N, D).replace(/^./, c => c.toLowerCase())}. You may veto it this turn`, e.by, 'Treaties'])
    if (e.by === me && e.vetoed) news.push([`joint:${e.id}`, 'Diplomacy', `${N(e.member)} vetoed your decision: ${decisionText(e, N, D)}`, e.member, 'Treaties']) }
  for (const n of ng.filter(x => x.state !== 'open')) { const other = n.a === me ? n.b : n.a
    if (n.reason === WAR_BROKE_OUT) news.push([`ceased:${n.id}`, 'Diplomacy', `War broke out: the talks with ${N(other)} are over`, other, 'Negotiations'])
    for (const x of n.allies ?? []) if (x.side === me) news.push([`ally:${n.id}:${x.country}`, 'Diplomacy', x.joint ? `${N(x.country)} made peace with ${N(other)} together with you` : `${N(x.country)} fights on against ${N(other)}: it calls your peace a broken promise`, x.country, 'Negotiations']) }
  for (const c of D.calls ?? []) { if (c.to === me && c.state === 'open') { const w = app.client.state.war.wars.find(x => x.id === c.war); news.push([`call:${c.id}`, 'Diplomacy', `${N(c.by)} calls you to its war with ${N(w?.a === c.by ? w?.b : w?.a)}`, c.by, 'War', { screen: ['war', c.id] }]) }
    if (c.by === me && c.state === 'joined') news.push([`call:${c.id}:end`, 'Diplomacy', `${N(c.to)} answered your call to war`, c.to, 'War'])
    if (c.by === me && c.state === 'refused') news.push([`call:${c.id}:end`, 'Diplomacy', `${N(c.to)} refused your call to war`, c.to, 'War']) }
  for (const c of D.consents ?? []) if (c.to === me && c.answer === undefined) news.push([`consent:${c.id}`, 'Diplomacy', `${N(c.of)} asks for your consent to a treaty with ${N(c.with)}`, c.of, 'Negotiations', { screen: ['consents', c.id] }])
  for (const w of warNews(app.client.state, me)) news.push([w.key, 'Diplomacy', w.text, w.other, 'War', { kind: w.kind, place: w.place }])
  const first = app.ui.seen?.country !== me; if (first) app.ui.seen = { country: me, keys: new Set() }
  const fresh = news.filter(([key]) => !app.ui.seen.keys.has(key)); for (const [key] of fresh) app.ui.seen.keys.add(key)
  if (first) return false
  post(app, [...new Map(fresh.map(f => [f[2], f])).values()].map(([, ws, text, other, tab, more]) => ({ turn, country: me, kind: 'diplomacy', group: 'Diplomacy', ws, tab, text, urgent: true, place: `country:${other}`, ...more })))
  return fresh.length > 0 }
/** The badge of a workspace tab. The Map has none: its messages are counted in the log alone (designer 2026-12-29). */
export const badgeCount = (app, ws) => (ws === 'Map' ? [] : feedOf(app)).filter(m => m.unread && m.ws === ws).length
export const read = (app, ws) => feedOf(app).forEach(m => { if (m.ws === ws) m.unread = false })
const openTab = async (app, m) => { app.ui.workspace = m.ws; if (m.tab) app.ui.tab[m.ws] = m.tab; if (m.sub) app.ui.tab[m.tab] = m.sub; read(app, m.ws); await renderAll() }
/** Screens that open over the page one is on, the map included: `screen` of a message or a problem = [name, argument]. Each says whether it could open. */
const SCREENS = {
  talks: async to => { const S = app.client.state, n = to.id && S.diplomacy.negotiations[to.id], w = to.war ? S.war.wars.find(x => x.id === to.war) : to.with ? warWith(to.with) : null
    if (to.id ? n?.state !== 'open' : w ? w.ended || !w.active : !to.with) return false
    await openTalks(to); return true },
  war: async () => { app.ui.workspace = 'Diplomacy'; app.ui.tab.Diplomacy = 'War'; await renderAll(); return true },
  consents: async () => { app.ui.workspace = 'Diplomacy'; app.ui.tab.Diplomacy = 'Negotiations'; await renderAll(); return true },
  debate: async key => { const d = app.client.state.polity.debate?.[key]; if (!d || d.decided || d.expired) return false
    await openDebateScreen(key); return true } }
const openScreen = async ([name, arg]) => { for (const id of ['draft', 'modal']) document.getElementById(id).replaceChildren(); return SCREENS[name](arg) }
/** The button of a message: its screen over the page as it is, else (it has none, or the talks are over) the tab it belongs to. */
const openSource = async (app, m) => { m.unread = false; if (!m.screen || !await openScreen(m.screen)) await openTab(app, m) }
/** "Session" in the top bar: opens the screen of the most urgent problem not looked at yet, and starts over after the last. */
export const problems = app => (app.me() ? problemsOf(app.client, app.me(), actText) : [])
const shown = new Set()
export async function openNextProblem(app) { const p = nextProblem(problems(app), shown); if (p) await openScreen(p.screen) }
/** A click on a message shows its place on the map; without one it opens the tab the message belongs to, which also has a button of its own. */
const openMessage = async (app, m) => { m.unread = false; if (!m.place || !await focusPlace(app, m.place)) await openSource(app, m) }
const placeName = (N, place) => { const [kind, id] = splitPlace(place), rs = id?.split(',') ?? []; return kind === 'country' ? N(id) : kind === 'regions' ? `${rs.slice(0, 3).join(', ')}${rs.length > 3 ? ` and ${rs.length - 3} more` : ''}` : id ?? '' }
/** Laws taken up by the Council are blue lines, by an Assembly purple ones (designer 2026-12-29). */
const BODY_TONE = { Council: 'council', Assembly: 'assembly' }
/** The log in the bottom bar: a bold title that is no button, and a button per tab. A click opens the log on that tab; a click on the open one closes it. */
export function feedTabs(app) {
  const all = feedOf(app), at = app.ui.feedOpen ? app.ui.feedTab : null
  return [h('b', { class: 'feed-title' }, 'Messages:'), ...MESSAGE_GROUPS.map(g => { const fresh = all.filter(m => m.group === g && m.unread)
    return h('button', { class: `tab${g === at ? ' on' : ''}${fresh.some(m => m.urgent) ? ' urgent' : ''}`, 'data-feed': g, 'aria-expanded': String(g === at), onclick: () => { app.ui.feedOpen = g !== at; app.ui.feedTab = g; return renderTray() } }, fresh.length ? `${g} (${fresh.length})` : g) })] }
export function feedList(app, battleCard) {
  const at = app.ui.feedTab, N = namer(app.client.state), list = feedOf(app).filter(m => m.group === at)
  if (!list.length) return h('p', { class: 'muted' }, 'No messages yet.')
  const report = m => h('details', { open: m.open, ontoggle: e => { m.open = e.target.open } }, h('summary', null, 'Battle report'), battleCard(m.battle))
  return table([{ key: 'turn', label: 'turn' }, { key: 'kind', label: 'kind', render: m => badge(m.kind, BODY_TONE[m.kind] ?? (m.urgent ? 'warn' : 'muted')) },
    { key: 'text', label: 'message', render: m => h('div', { 'data-place': m.place }, h('a', { class: `link ${BODY_TONE[m.kind] ?? ''}`, title: m.place ? 'Show it on the map' : `Open ${m.ws}`, onclick: () => openMessage(app, m) }, m.unread ? h('b', null, m.text) : m.text), m.battle ? report(m) : null) },
    { key: 'place', label: 'place', render: m => placeName(N, m.place) }, { key: 'ws', label: '', render: m => (m.ws === 'Map' ? '' : h('button', { onclick: () => openSource(app, m) }, `Open ${m.tab ?? m.ws}`)) }], list, { id: `feed:${at}` }) }

// ---- End Turn Preflight: advisory, never blocks
export async function preflightSheet(app, go) {
  const r = await app.client.preflight(app.me()).catch(() => []), w = (Array.isArray(r) ? r : r.warnings ?? []).filter(x => x.kind !== 'emptyTray')
  if (!w.length) return go()
  const m = document.getElementById('modal'), close = () => m.replaceChildren()
  m.replaceChildren(h('div', { class: 'sheet', id: 'preflight' }, h('h3', null, `Before you end the turn (${w.length})`), h('ul', null, w.map(x => h('li', null, badge(x.kind, 'warn'), ' ', Object.entries(x).filter(([k]) => k !== 'kind').map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : fmt(v)}`).join(' · ')))),
    h('p', { class: 'muted' }, 'Estimates; shocks and unobserved state are excluded.'), h('div', { class: 'row' }, w.some(x => x.kind === 'ledgerShortfall') ? h('button', { onclick: () => { close(); openDraft('borrow') } }, 'Borrow') : null,
      h('button', { id: 'preflight-go', class: 'primary', onclick: () => { close(); go() } }, 'End turn anyway'), h('button', { onclick: close }, 'Back')))) }

// ---- Allocation Dial: priority stack with waterline, floors, linked surplus sliders, locks
export function dialWidget(app, title, type, dial, supply, ests) {
  let es = structuredClone(dial.entries ?? []).sort((a, b) => a.priority - b.priority); const locks = new Set(), box = h('div')
  const at = new Map(es.map(e => [e, (dial.entries ?? []).findIndex(x => JSON.stringify(x) === JSON.stringify(e))]))      // its place in the dial that is in force
  const cellsIn = t => (t.kind === 'item' ? 1 : t.kind === 'empire' ? ests.length : ests.filter(e => covers(t, e.key, {})).length)
  const link = (e, v) => { const free = es.filter(x => x !== e && !locks.has(x)), room = 100 - es.filter(x => locks.has(x) && x !== e).reduce((s, x) => s + x.surplusWeight, 0), mine = free.length ? Math.min(v, room) : room, old = free.reduce((s, x) => s + x.surplusWeight, 0)
    e.surplusWeight = mine; for (const x of free) x.surplusWeight = old ? (x.surplusWeight / old) * (room - mine) : (room - mine) / free.length }
  const tot = es.reduce((s, e) => s + (e.surplusWeight ?? 0), 0); for (const e of es) e.surplusWeight = tot ? ((e.surplusWeight ?? 0) / tot) * 100 : 100 / es.length
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= es.length) return; [es[i], es[j]] = [es[j], es[i]]; es.forEach((e, k) => { e.priority = k + 1 }); draw() }
  const draw = () => { let used = 0
    box.replaceChildren(...es.map((e, i) => { const n = cellsIn(e.target), need = (e.floor ?? 0) * n; used += need
      return h('div', { class: `dialrow ${used > supply + 1e-9 ? 'under' : ''}` }, h('button', { onclick: () => move(i, -1) }, '↑'), h('button', { onclick: () => move(i, 1) }, '↓'), h('b', null, targetLabel(e.target, ests)),
        h('label', null, 'floor ', h('input', { type: 'number', min: 0, value: e.floor, onchange: ev => { e.floor = +ev.target.value; draw() } })), h('span', { class: 'muted' }, `× ${n} = ${fmt(need, 0)}`),
        h('label', null, `surplus ${Math.round(e.surplusWeight)}% `, h('input', { type: 'range', min: 0, max: 100, value: e.surplusWeight, onchange: ev => { link(e, +ev.target.value); draw() } })),
        h('label', null, h('input', { type: 'checkbox', checked: locks.has(e), onchange: ev => (ev.target.checked ? locks.add(e) : locks.delete(e)) }), 'lock'), e.target.kind === 'item' ? null : h('button', { onclick: () => openDraft(type, { edit: at.get(e), target: e.target, floor: dial.entries[at.get(e)].floor ?? 0, priority: dial.entries[at.get(e)].priority, surplusWeight: dial.entries[at.get(e)].surplusWeight ?? 0 }) }, 'Edit'), h('button', { onclick: () => { es.splice(i, 1); locks.delete(e); draw() } }, '✕')) }),
      h('p', { class: used > supply ? 'err' : 'muted' }, es.length ? `Headroom: ${fmt(supply - used, 0)} (supply ${fmt(supply, 0)} − floors ${fmt(used, 0)})` : 'No entries.')) }
  draw()
  return card(title, box, h('div', { class: 'row' }, h('button', { class: 'primary', onclick: async () => { await app.client.submit({ actor: { kind: 'government', country: app.me() }, type, params: { ...dial, entries: es } }); await renderAll() } }, 'Apply'),
    h('button', { id: type === 'setControlAllocation' ? 'draft-control' : 'draft-observation', onclick: () => openDraft(type) }, 'Add entry for current Scope'))) }

// ---- explorer: any readout, opened level by level, six children at a time
export function explore(value, label = 'Explore everything') {
  if (value === null || typeof value !== 'object') return h('div', null, h('span', { class: 'muted' }, `${label}: `), fmt(value))
  const keys = Object.keys(value), body = h('div', { class: 'tree' }); let shown = 0
  const more = () => { body.querySelector(':scope>button')?.remove(); body.append(...keys.map(k => explore(value[k], k))); shown = keys.length }
  const el = h('details', null, h('summary', null, `${label} (${keys.length})`), body); el.addEventListener('toggle', () => { if (el.open && !shown) more() }); return el }

// ---- Region card and Nations tab
export async function regionCard(app, id) {
  const r = await app.q('regionCard', { id }), act = type => () => { app.ui.filter = { region: id }; openDraft(type) }
  return card(`Region ${id}`, kv({ Owner: r.owner, Capital: r.capital ?? '—', Provinces: r.provinces.length, Population: r.population, 'Observation committed': r.observation, 'Control received': r.control, 'Hottest cell': r.hottest ? h('a', { class: 'link', onclick: () => select('cell', r.hottest) }, r.hottest) : '—' }),
    r.owner === app.me() ? h('div', { class: 'row' }, h('button', { class: 'primary', onclick: act('mobilize') }, 'Mobilize Region'), h('button', { onclick: mobilizeEmpire }, 'Mobilize Empire'), h('button', { onclick: act('demobilize') }, 'Demobilize'), h('button', { onclick: () => openDraft('setRegionCapital') }, 'Set capital')) : null,
    await breakdown(app, { region: id }), h('h4', null, 'Cells'), table([{ key: 'key', label: 'cell' }, { key: 'population', label: 'pop', num: true }, { key: 'heat', label: 'grievance', render: c => bar(c.heat, { tone: 'bad' }) }], r.cells, { sortKey: 'population', onRow: c => select('cell', c.key) }), explore(r)) }
export async function nationsTab(app) {
  const ns = await app.q('nations', { country: app.me() })
  return card(`Nations (${ns.length})`, ns.map(n => h('details', null, h('summary', null, `${n.nation} · ${n.population} people${n.titular ? ' · titular' : ''}`),
    kv({ 'Share of your people': bar(n.share), 'Mean grievance': bar(n.heat, { tone: 'bad' }) }), explore(n.regions, 'Presence by Region'), h('div', { class: 'row' }, h('button', { onclick: () => { app.ui.filter = { nation: n.nation }; renderAll() } }, 'Scope to Nation'), h('button', { onclick: () => openDraft('setAssimilationPolicy', { nation: n.nation }) }, 'Policy'))))) }
