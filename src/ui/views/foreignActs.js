// ui/views/foreignActs.js — the Foreign Action screen (ui__kb): everything a Country does toward another one without its consent, ticked into one bundle, checked, explained and sent once.
import { h, badge, card } from '../dom.js'
import { app, renderAll, openDraft } from '../app.js'
import { offerList, changes, swap } from '../bundleForm.js'
import { actsDesk, blankActs } from '../../client/foreignActs.js'
import { talkPartners, namer } from '../../client/negotiationScreen.js'
import { talkButton } from './negotiation.js'

const drafts = new Map(), ui = { target: null, take: null, taken: null, E: { open: new Set(['g:Trade']), uid: 0 } }, key = () => `${app.me()}|${ui.target}`
const button = (text, onclick, props = {}) => h('button', { ...props, onclick }, text), host = () => document.getElementById(ui.take ? 'draft' : 'modal')
/** `take(acts)`: hand the bundle to a debate package instead of queuing it. `tick`: an offer to start with. */
export async function openActs(target, { take, tick } = {}) {
  Object.assign(ui, { target: target ?? talkPartners(app.client.viewCtx(), app.me()).countries[0]?.id, take: take ?? null, taken: null })
  const e = entry(); if (tick && !e.draft.items.some(i => i.offer === tick)) { for (const id of e.sent ?? []) await app.client.removeOrder(id); e.sent = null; e.draft.items.push({ uid: ++ui.E.uid, offer: tick, values: {} }); ui.E.open.add(tick.startsWith('joint:') ? 'g:Joint decisions' : /^(call|intervene):/.test(tick) ? 'g:War' : 'g:Treaties to end') }
  return draw() }
const close = async () => { const el = host(), packed = !!ui.take; ui.target = ui.take = ui.taken = null; el.replaceChildren(); if (!packed) await renderAll() }
function entry() {
  const turn = app.client.state.meta.turn; if (ui.take) return (ui.taken ??= { draft: blankActs(), sent: null, turn })
  let e = drafts.get(key()); if (e?.sent && !e.sent.some(id => app.client.orders.some(o => o.id === id))) { if (e.turn !== turn) e = null; else e.sent = null }
  if (!e) drafts.set(key(), e = { draft: blankActs(), sent: null, turn }); return e }

async function draw() {
  const me = app.me(), e = entry(), d = actsDesk(app.client, { country: me, target: ui.target, draft: e.draft }); if (!d) return close()
  const map = await app.q('map'), N = namer(app.client.state), items = e.draft.items, name = N(d.target), partners = talkPartners(app.client.viewCtx(), me).countries
  const changed = async () => { if (e.sent) { for (const id of e.sent) await app.client.removeOrder(id); e.sent = null } await draw() }
  const holders = l => (l.holders.length ? ` (veto by ${l.holders.slice(0, 3).map(k => String(k).split('|').join(' \u00b7 ')).join(', ')}${l.holders.length > 3 ? ` and ${l.holders.length - 3} more` : ''})` : '')
  const ctx = { map, rows: d.goods, E: ui.E, blockOf: uid => { const l = d.lines.find(x => x.uids.includes(uid) && x.blocked); return l ? `${l.blocked}${holders(l)}` : null } }
  const list = offerList(d.offers, items, changed, ctx), rows = d.after ? [['treasury', 'Your treasury'], ['tariff', 'Average tariff on their goods', '%'], ['openness', 'Border openness', '%'], ['belief', 'What they think of you (−100% to 100%)', '%'], ['goodwill', 'Their goodwill, of the most possible', '%'], ['economic', 'Your economic leverage over them']].filter(([k]) => d.now[k] !== d.after[k]).map(([k, label, unit]) => ({ label, now: d.now[k], then: d.after[k], unit })) : []
  const fresh = d.after ? d.after.causes.filter(c => !d.now.causes.includes(c)) : []
  const effect = card('What this changes', d.lines.length ? d.lines.map(l => h('div', { class: `bf-line ${l.blocked ? 'bf-bad' : 'bf-on'}` }, h('div', null, l.text), l.blocked ? h('div', { class: 'bf-why' }, `Cannot be sent: ${l.blocked}${holders(l)}`) : null, l.warning ? h('div', { class: 'bf-warn' }, l.warning) : null)) : h('p', { class: 'muted' }, 'Tick an act to see what it does.'),
    d.after ? [changes(rows), rows.length ? null : h('p', { class: 'muted' }, 'None of the figures between you changes at once.'), fresh.length ? h('div', { class: 'bf-warn' }, `They gain a cause for war: ${fresh.join(', ')}.`) : h('p', { class: 'muted' }, 'They gain no new cause for war at once.'), d.now.trade ? h('p', { class: 'muted' }, `Trade between you was worth ${d.now.trade.toLocaleString('en')} last turn.`) : h('p', { class: 'muted' }, 'There was no trade between you last turn.')] : null)
  const send = async () => { if (ui.take) { const t = ui.take, acts = d.orders.map(({ type, params }) => ({ type, params })); await close(); return t(acts) }
    const ids = []; for (const o of d.orders) { await app.client.submit(o); ids.push(app.client.orders.at(-1)?.id) } Object.assign(e, { sent: ids, turn: app.client.state.meta.turn }); await close() }
  const foot = h('div', { class: 'neg-foot' }, d.blocks.length ? h('div', { class: 'bf-why' }, `Send is off: ${[...new Set(d.blocks)].join('; ')}.`) : null, h('div', { class: 'row' }, e.sent ? badge('sent: it is decided next turn', 'ok') : null, h('span', { class: 'bf-gap' }),
    button('Discard draft', () => { e.draft = blankActs(); return changed() }, { class: 'no', disabled: !items.length }), ui.take ? button('Cancel', close, { class: 'no' }) : button(items.length && !e.sent ? 'Save draft' : 'Close', close, { class: items.length && !e.sent ? 'third' : '', title: 'Closes the screen and keeps the draft; nothing is sent' }), button(ui.take ? 'Add to package' : 'Send', send, { id: 'acts-send', class: 'yes', disabled: !items.length || !!d.blocks.length || !!e.sent, title: d.blocks[0] ?? 'Sends everything chosen here with the next turn' })))
  const go = open => async () => { const take = ui.take, target = d.target; await close(); return open(target, take) }
  swap(host(), h('div', { class: 'sheet neg bf-sheet' }, h('div', { class: 'row' }, h('h3', null, 'Unilateral act toward'), h('select', { id: 'acts-target', 'aria-label': 'Country', onchange: x => { ui.target = x.target.value; ui.taken = null; draw() } }, partners.map(c => h('option', { value: c.id, selected: c.id === d.target }, c.name))), h('span', { class: 'bf-gap' }), talkButton(d.target, {}, { take: ui.take, before: () => { host().replaceChildren(); ui.target = ui.take = ui.taken = null } }), ui.take ? null : button('Declare war\u2026', go(t => openDraft('declareWar', { target: t })), { class: 'no' })),
    h('p', { class: 'muted' }, `Nothing here needs the consent of ${name}.`), h('div', { class: 'neg-body' }, h('div', { class: 'bf-left' }, card('What you can do', list)), h('div', { class: 'bf-right' }, effect)), foot)) }
