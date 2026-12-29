// ui/views/negotiation.js — the Negotiation screen (ui__kb): the talks with one Country, or the Peace Conference of one war. Terms are ticked into a draft, checked, explained, and sent as one act (`sendTerms`).
// The draft is screen state, kept per counterpart until it is sent or discarded; once sent it is an order in the tray, and changing it takes the order back.
import { h, badge, card } from '../dom.js'
import { app, renderAll } from '../app.js'
import { geometry, hexPath } from '../hexmap.js'
import { offerList, changes, count, signed, swap } from '../bundleForm.js'
import { talksDesk, talkPartners, negotiationOutlook, awaitsSignature, blankTalks, isBlank, namer } from '../../client/negotiationScreen.js'
import { termText } from '../../client/termWords.js'
import { openActs } from './foreignActs.js'
export { termText }

const drafts = new Map()          // `me|counterpart` -> { draft, answers: {proposalId: bool}, sent: [order ids] | null, turn }
const warned = new Set()         // failed peaces already shown in a conference: `war|turn`
const ui = { failed: null, where: null, take: null, taken: null, E: { open: new Set(), uid: 0 }, way: 'take', pick: 'region', outlook: null, leaving: false }
const keyOf = where => `${app.me()}|${where.war ?? where.with}`
const who = k => String(k).split('|').join(' \u00b7 '), holdersText = list => (list.length ? `veto by ${list.slice(0, 3).map(who).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}` : null)

/** The war between you and a Country, or null. While there is one, talks with it are a Peace Conference. */
export const warWith = c => app.client.state.war.wars.find(w => !w.ended && [w.a, w.b].includes(app.me()) && [w.a, w.b].includes(c)) ?? null
/** The Peace Conference going on for a war: from then on it is opened, not proposed. */
export const conferenceOn = war => Object.values(app.client.state.diplomacy.negotiations).some(n => n.kind === 'peace' && n.war === war && n.state === 'open')
export const peaceTitle = war => (conferenceOn(war) ? 'Open Peace Conference\u2026' : 'Propose Peace Conference\u2026')
export const talkTitle = c => (warWith(c) ? peaceTitle(warWith(c).id) : 'Negotiate\u2026')
/** The button that opens the talks with a Country, or the Peace Conference while at war with it. */
export function talkButton(c, props = {}, opts = {}) { const w = warWith(c); return h('button', { ...props, disabled: !!w && !w.active, title: w && !w.active ? 'The war was only just declared. A conference is possible once the fighting has begun.' : null, onclick: () => (opts.before?.(), openTalks(w ? { war: w.id } : { with: c }, { take: opts.take })) }, talkTitle(c)) }

/** `to`: {with: Country} | {war} | {id: session} | {} (whoever you are talking with, else the nearest Country). `take(acts)`: hand the bundle to a debate package instead of queuing it. */
export function openTalks(to = {}, { take } = {}) {
  const S = app.client.state, me = app.me(), n = to.id && S.diplomacy.negotiations[to.id]; let where = n ? (n.kind === 'peace' ? { war: n.war } : { with: n.a === me ? n.b : n.a }) : to.war ? { war: to.war } : to.with ? { with: to.with } : null
  if (!where) { const p = talkPartners(app.client.viewCtx(), me), talking = Object.values(S.diplomacy.negotiations).find(x => x.state === 'open' && x.kind !== 'peace' && [x.a, x.b].includes(me))
    where = to.peace && p.wars.length ? { war: p.wars[0].id } : { with: talking ? (talking.a === me ? talking.b : talking.a) : p.countries.find(c => !c.atWar)?.id } }
  if (where.with) { const w = warWith(where.with); if (w) { if (!w.active) return; where = { war: w.id } } }
  const f = where.war && S.diplomacy.failedPeace?.[where.war], mark = f && `${where.war}|${f.turn}`; ui.failed = f && !warned.has(mark) ? f : null; if (ui.failed) warned.add(mark)
  Object.assign(ui, { where, take: take ?? null, taken: null, outlook: null, leaving: false }); return draw() }

function entry() {
  const turn = app.client.state.meta.turn
  if (ui.take) return (ui.taken ??= { draft: blankTalks(), answers: {}, sent: null, turn })
  let e = drafts.get(keyOf(ui.where)); const queued = e?.sent?.some(id => app.client.orders.some(o => o.id === id))
  if (e?.sent && !queued) { if (e.turn !== turn) e = null; else e.sent = null }                       // resolved by a turn: a new draft; only taken out of the tray: a draft again
  if (!e) drafts.set(keyOf(ui.where), e = { draft: blankTalks(), answers: {}, sent: null, turn })
  const offer = awaitsSignature(app.client.state, app.me(), ui.where); if (offer !== (e.offer ?? null)) { if (offer && isBlank(e.draft)) e.draft.sign = true; else if (!offer && !e.sent) e.draft.sign = false; e.offer = offer }      // they opened the talks and signed: your signature is ticked beforehand, and you may untick it
  return e }
const host = () => document.getElementById(ui.take ? 'draft' : 'modal')
const close = async () => { const el = host(), packed = !!ui.take; ui.where = ui.take = ui.taken = null; el.replaceChildren(); if (!packed) await renderAll() }
const button = (text, onclick, props = {}) => h('button', { ...props, onclick }, text)

async function draw() {
  const me = app.me(), e = entry(), dr = e.draft, d = talksDesk(app.client, { country: me, where: ui.where, draft: dr })
  if (!d) { await close(); return }
  const map = await app.q('map'), N = namer(app.client.state), peace = d.kind === 'peace', them = d.them, them_ = N(them), partners = talkPartners(app.client.viewCtx(), me)
  const changed = async () => { if (e.sent) { for (const id of e.sent) await app.client.removeOrder(id); e.sent = null } ui.outlook = null; ui.leaving = false; await draw() }
  const text = (spec, by) => termText(spec, by, by === me ? them : me, N), moves = w => (w ? h('span', { class: 'muted', title: 'how far this moves each side between leaving (0%) and signing (100%)' }, `you ${signed(w[me], '%')}, ${them_} ${signed(w[them], '%')}`) : null)
  const lineText = l => (l.specs[0].onBehalf ? `For ${N(l.specs[0].onBehalf)}: ${l.specs.map(s => (s.kind === 'Cede' ? N(s.province) : text(s, me))).slice(0, 4).join(', ')}${l.specs.length > 4 ? ` and ${l.specs.length - 4} more` : ''}` : l.specs[0].kind === 'Cede' ? `${l.specs[0].recipient === me ? them_ : 'You'} ${l.specs[0].recipient === me ? 'cedes' : 'cede'} ${l.specs.length} ${l.specs.length === 1 ? 'province' : 'provinces'} to ${l.specs[0].recipient === me ? 'you' : them_}` : text(l.specs[0], me))

  // ---- head: who talks with whom
  const at = d.where.war ? `w:${d.where.war}` : `c:${them}`, move = v => openTalks(v.startsWith('w:') ? { war: v.slice(2) } : { with: v.slice(2) }, { take: ui.take })
  const chooser = h('select', { id: 'talks-with', 'aria-label': 'Counterpart', onchange: x => move(x.target.value) }, partners.wars.length ? h('optgroup', { label: 'Peace Conference' }, partners.wars.map(w => h('option', { value: `w:${w.id}`, selected: at === `w:${w.id}` }, `Peace with ${w.name}`))) : null,
    h('optgroup', { label: 'Open negotiations' }, partners.countries.filter(c => c.talking && !c.atWar).map(c => h('option', { value: `c:${c.id}`, selected: at === `c:${c.id}` }, `Talks with ${c.name}`))), !peace && !partners.countries.some(c => c.id === them && c.talking) ? h('optgroup', { label: 'Not opened yet' }, h('option', { value: at, selected: true }, them_)) : null)
  const starter = h('select', { id: 'talks-new', 'aria-label': 'Open new talks', onchange: x => x.target.value && move(`c:${x.target.value}`) }, h('option', { value: '' }, 'Open new talks with\u2026'), partners.countries.filter(c => !c.talking && !c.atWar && c.id !== them).map(c => h('option', { value: c.id }, c.name)))
  const meter = c => { const a = d.after[c], b = d.before[c], none = d.empty && !peace
    return h('div', { class: 'bf-meter' }, none ? h('div', { class: 'muted' }, 'nothing on the table yet') : [h('div', { class: 'bf-track', title: '0% = this side leaves the talks, 100% = it signs' }, h('div', { class: `bf-fill ${a >= 100 ? 'bf-yes' : a <= 0 ? 'bf-no' : ''}`, style: { width: `${a}%` } })), h('div', null, h('b', null, `${a}%`), a !== b && d.id ? h('span', { class: 'muted' }, ` (was ${b}%)`) : null, a >= 100 ? (c === me ? ' in your interest' : ' ready to sign') : a <= 0 ? ' about to leave' : ' ready')]) }
  const signedNow = c => (d.accepted?.[c] ? badge('has signed the table', 'ok') : null)
  const sides = h('div', { class: 'neg-sides' }, d.sides.map(s => h('div', { class: 'neg-side' }, h('div', { class: 'neg-main' }, s.id === me ? `${N(s.id)} (you)` : N(s.id)), s.participants.length ? h('div', { class: 'chips' }, s.participants.map(p => h('span', { class: 'chip', title: 'stands with this side' }, N(p)))) : null, meter(s.id), signedNow(s.id))))

  // ---- proposals made outside the talks
  const answer = (id, v) => { v === null ? delete e.answers[id] : (e.answers[id] = v); return changed() }
  const proposals = d.proposals.length ? card(`Offers between you and ${them_}`, d.proposals.map(p => h('div', { class: 'bf-line' }, h('div', null, text({ axes: [], ...p.spec }, p.by)), p.incoming ? [changes(p.facts.rows), h('div', { class: 'muted' }, p.facts.note), h('div', { class: 'bf-options bf-inline' }, [[null, 'Not yet'], [true, 'Accept'], [false, 'Refuse']].map(([v, l]) => h('label', null, h('input', { type: 'radio', name: `answer:${p.id}`, checked: (e.answers[p.id] ?? null) === v, onchange: () => answer(p.id, v) }), ` ${l}`)))] : h('div', { class: 'muted' }, 'Waiting for their answer.')))) : null

  // ---- the table as it stands
  const tableLine = t => { const cede = t.specs[0].kind === 'Cede', ally = t.specs[0].onBehalf, mine = t.by === me, opt = peace && t.klass === 'optional', off = t.removed || t.replaced
    return h('div', { class: `bf-line${off ? ' bf-off' : ''}` }, h('div', { class: 'row' }, h(off ? 's' : 'span', null, cede ? `${N(t.specs[0].recipient === t.by || ally ? (mine ? them : me) : t.by)} cedes ${t.specs.length} ${t.specs.length === 1 ? 'province' : 'provinces'} to ${N(t.specs[0].recipient)}` : text(t.specs[0], t.by)), opt ? badge('optional', 'muted') : null, t.replaced ? badge('replaced by your new term', 'warn') : null),
      h('div', { class: 'row' }, h('span', { class: 'muted' }, `asked by ${mine ? 'you' : them_}${ally ? ` for ${N(ally)}` : ''}`), moves(t.weight)), off ? null : [changes(t.facts.rows), t.facts.note ? h('div', { class: 'muted' }, t.facts.note) : null],
      opt && !mine ? h('label', null, h('input', { type: 'checkbox', checked: t.ids.every(i => dr.optional.includes(i)), onchange: x => { dr.optional = x.target.checked ? [...new Set([...dr.optional, ...t.ids])] : dr.optional.filter(i => !t.ids.includes(i)); changed() } }), ' I accept this one when I sign') : null,
      mine ? h('div', { class: 'row' }, t.removed ? button('Keep it', () => { dr.remove = dr.remove.filter(i => !t.ids.includes(i)); changed() }) : [button('Take off', () => { dr.remove.push(...t.ids); changed() }), t.again && !cede && !ally ? button('Change', () => { dr.remove.push(...t.ids); dr.items.push({ uid: ++ui.E.uid, ...t.again, klass: t.klass }); const o = d.offers.find(o => o.id === t.again.offer); ui.E.open.add(`g:${o.group}`); changed() }) : null]) : null) }
  const table = card('On the table', d.table.length ? d.table.map(tableLine) : h('p', { class: 'muted' }, peace ? (d.drafted.length ? 'Nothing yet but your draft.' : 'No terms. Signed like this, the war ends as a white peace: no land changes hands, and every occupied province returns to its owner.') : 'Nothing yet. Tick terms below; your first offer opens the talks.'))

  // ---- terms to add
  const lineOf = uid => d.drafted.find(l => l.uid === uid), klassPick = (value, set, name) => h('div', { class: 'bf-options bf-inline' }, [['obligatory', 'Must be accepted'], ['optional', 'They may refuse it and still sign']].map(([v, l]) => h('label', null, h('input', { type: 'radio', name, checked: value === v, onchange: () => set(v) }), ` ${l}`)))
  const ctx = { map, rows: d.goods, E: ui.E, blockOf: uid => { const l = lineOf(uid); return l?.blocked ? [l.blocked, holdersText(l.holders)].filter(Boolean).join(': ') : null }, extra: it => (peace && !d.internal ? klassPick(it.klass ?? 'obligatory', v => { it.klass = v; changed() }, `k:${it.uid}`) : null) }
  const land = d.land ? card('Provinces', landPicker(d, dr, map, N, changed), dr.take.length + dr.give.length ? klassPick(dr.klass, v => { dr.klass = v; changed() }, 'k:land') : null) : null
  // ---- what the allies ask
  const back = (k, on) => { dr.support = on ? [...new Set([...dr.support, ...k])] : dr.support.filter(x => !k.includes(x)); changed() }
  const askLine = (list, label) => { if (!list.length) return null; const free = list.filter(x => !x.onTable).map(x => x.key), on = free.filter(k => dr.support.includes(k)).length, box = h('input', { type: 'checkbox', checked: !free.length || on === free.length, disabled: !free.length, 'data-f': `ally:${label}:${list[0].key}`, onchange: x => back(free, x.target.checked) }); box.indeterminate = on > 0 && on < free.length
    return h('label', { class: 'neg-ask' }, box, ` ${label}`, free.length ? null : [' ', badge('on the table', 'ok')]) }
  const allies = d.allies.length ? card('Demands of your allies', d.allies.map(x => { const land = m => x.demands.filter(s => s.must === m && s.spec.kind === 'Cede'), rest = x.demands.filter(s => s.spec.kind !== 'Cede'), some = land(true)
    const provs = (list, word) => { const n = list.length; return n ? h('div', null, askLine(list, `${word}: ${n} ${n === 1 ? 'province' : 'provinces'} it occupies`), n > 1 ? h('details', { class: 'bf-fold' }, h('summary', null, 'Province by province'), h('div', { class: 'deb-checks' }, list.map(s => askLine([s], N(s.spec.province))))) : null) : null }
    return h('div', { class: `bf-line${x.unmet ? ' bf-bad' : ' bf-on'}` }, h('div', { class: 'row' }, h('b', null, N(x.country)), x.unmet ? badge('fights on', 'warn') : badge('makes peace with you', 'ok')), provs(some, 'Must have'), provs(land(false), 'Would like'), rest.map(s => askLine([s], `Would like: ${text(s.spec, me)}`)), x.demands.length ? null : h('div', { class: 'muted' }, 'It asks for nothing.')) }),
    d.separate ? h('div', { class: 'bf-warn' }, `This is a separate peace. ${d.separate.allies.map(N).join(' and ')} would fight on against ${them_}${d.separate.leads ? `, and ${d.separate.allies.length > 1 ? 'the strongest of them leads' : 'leads'} the war in your place` : ''}. ${d.separate.allies.length > 1 ? 'They get' : 'It gets'} a grievance against you for the broken promise, and ${d.separate.allies.length > 1 ? 'think' : 'thinks'} worse of you.`) : null) : null
  const WHY = { veto: 'your own estates refused it', 'their-veto': `the estates of ${them_} refused it`, unsigned: `${them_} did not sign` }
  const failed = ui.failed ? h('div', { class: 'bf-line bf-bad', id: 'peace-failed' }, h('b', null, 'The last peace did not come about'), h('div', null, `It was signed in turn ${ui.failed.turn}, but ${WHY[ui.failed.why]}${ui.failed.holders?.length ? ` (${holdersText(ui.failed.holders)})` : ''}. The war goes on.`)) : null
  const add = card('Terms you can add', offerList(d.offers, dr.items, changed, ctx))

  // ---- consequences
  const drafted = d.drafted.map(l => h('div', { class: `bf-line ${l.blocked ? 'bf-bad' : 'bf-on'}` }, h('div', null, lineText(l)), l.blocked ? h('div', { class: 'bf-why' }, `Cannot be sent: ${l.blocked}${l.holders.length ? ` (${holdersText(l.holders)})` : ''}`) : null, moves(l.weight), changes(l.facts.rows), l.facts.note ? h('div', null, l.facts.note) : null,
    l.refusal ? h('div', { class: 'bf-warn' }, l.refusal.holders.length ? `As things stand their own estates would refuse it (${holdersText(l.refusal.holders)}).` : `As things stand it would fail on their side: ${l.refusal.reason}.`) : null))
  const pairRows = keys => keys.flatMap(([k, label, unit]) => [me, them].filter(c => d.effects.now[c][k] !== d.effects.after[c][k]).map(c => ({ label: `${c === me ? 'You' : N(c)}: ${label}`, now: d.effects.now[c][k], then: d.effects.after[c][k], unit })))
  const pair = d.effects ? pairRows([['openness', 'border openness', '%'], ['economic', 'economic leverage'], ['diplomatic', 'diplomatic leverage'], ['military', 'military leverage'], ['cultural', 'cultural leverage']]) : []
  const tenth = x => Math.round(x * 10) / 10, cent = x => Math.round(x * 100) / 100, still = o => (outRows(o).some(r => r.now !== r.then) ? null : h('p', { class: 'muted' }, o.without.between.trade > 0 ? 'None of these figures changes in the first turn.' : 'None of these figures changes in the first turn: your countries trade nothing with each other.'))
  const outRows = o => [['production', 'production'], ['income', 'treasury'], ['subsistence', 'needs of life met', '%']].flatMap(([k, label, unit]) => [me, them].map(c => ({ label: `${c === me ? 'You' : N(c)}: ${label}`, now: tenth(o.without[c][k]), then: tenth(o.with[c][k]), unit })))
    .concat([['trade', 'goods traded between you, in Wealth'], ['tariffs', 'tariffs on that trade, in Wealth']].map(([k, label]) => ({ label, now: cent(o.without.between[k]), then: cent(o.with.between[k]) })))
  const effect = card('What this changes', drafted.length ? drafted : h('p', { class: 'muted' }, 'Tick a term to see what it does.'), d.effects ? h('div', null, h('h4', null, 'If the whole table is agreed'), pair.length ? changes(pair) : h('p', { class: 'muted' }, 'Border openness and leverage between you stay as they are.')) : d.effectsError ? h('p', { class: 'muted' }, `Cannot be estimated: ${d.effectsError}`) : null,
    d.internal || !d.terms ? null : ui.outlook ? h('div', null, h('h4', null, 'Next turn, without and with the table (estimate)'), changes(outRows(ui.outlook)), still(ui.outlook)) : button('Estimate the next turn', async x => { x.target.disabled = true; x.target.textContent = 'calculating\u2026'; await new Promise(r => setTimeout(r, 30))
      try { ui.outlook = negotiationOutlook(app.client, { country: me, where: ui.where, draft: dr }); await draw() } catch (err) { x.target.textContent = `cannot be estimated: ${err.message}` } }))
  const LEV = { economic: 'Economic', diplomatic: 'Diplomatic', military: 'Military', cultural: 'Cultural' }
  const factors = d.factors ? card('Your leverage over them', Object.entries(d.factors).map(([k, list]) => { const el = h('details', { class: 'bf-fold' }, h('summary', null, `${LEV[k]}${d.effects ? `: ${count(d.effects.now[me][k])}` : ''}`), list.length ? list.map(f => h('div', { class: 'neg-term' }, h('span', null, f.label), h('span', null, signed(f.value)))) : h('p', { class: 'muted' }, 'nothing counts here')); return el })) : null

  // ---- foot
  const answers = Object.entries(e.answers).filter(([id]) => d.proposals.some(p => p.id === id)), edits = !!(d.order.params.put || d.order.params.remove), something = d.changes || answers.length > 0, blocked = d.blocks.length > 0
  const signTick = peace ? h('label', { title: d.sign.blocked ? holdersText(d.sign.holders) : null }, h('input', { id: 'talks-sign', type: 'checkbox', checked: dr.sign, disabled: d.sign.blocked && !dr.sign, onchange: x => { dr.sign = x.target.checked; changed() } }), d.sign.blocked ? ` Sign the peace (${holdersText(d.sign.holders)})` : ' Sign the peace with these terms')
    : edits ? h('span', { class: 'muted' }, 'Sending your terms also signs them.') : d.terms ? h('label', null, h('input', { id: 'talks-sign', type: 'checkbox', checked: dr.sign, onchange: x => { dr.sign = x.target.checked; changed() } }), ' Sign the table as it stands') : null
  const orders = () => [...(d.changes ? [{ type: 'sendTerms', params: d.order.params }] : []), ...answers.map(([id, accept]) => ({ type: 'answerProposal', params: { id, accept } }))]
  const submit = async acts => { const ids = []; for (const a of acts) { await app.client.submit({ actor: { kind: 'government', country: me }, ...a }); ids.push(app.client.orders.at(-1)?.id) } return ids }
  const send = async () => { const acts = orders(); if (ui.take) { const t = ui.take; await close(); return t(acts) } e.sent = await submit(acts); e.turn = app.client.state.meta.turn; await close() }
  const leave = d.id && !ui.take ? (ui.leaving ? h('div', { class: 'bf-line bf-bad' }, h('div', null, `Leave the talks? The table is cleared and new talks start from nothing.${d.leave.mark ? ` You are the stronger side, so ${them_} will also think worse of you.` : ''}`), h('div', { class: 'row' }, button('Leave next turn', async () => { for (const id of e.sent ?? []) await app.client.removeOrder(id); drafts.set(keyOf(ui.where), { draft: blankTalks(), answers: {}, sent: await submit([{ type: 'withdrawNegotiation', params: { id: d.id } }]), turn: app.client.state.meta.turn }); await close() }, { class: 'no', id: 'talks-leave-yes' }), button('Stay', () => { ui.leaving = false; draw() }))) : null) : null
  const left = e.sent && isBlank(dr) && !answers.length
  const beaten = d.beaten.them ? h('div', { class: 'bf-line' }, badge(`${them_} must accept`, 'ok'), ` Every province of ${them_} is occupied and nobody fights beside it: it signs any terms, and its estates cannot veto them.`) : d.beaten.me ? h('div', { class: 'bf-line bf-bad' }, badge('You must accept', 'bad'), ` All your provinces are occupied and nobody fights beside you: whatever ${them_} puts on the table and signs is agreed, and your estates cannot veto it.`) : null
  const foot = h('div', { class: 'neg-foot' }, leave, blocked ? h('div', { class: 'bf-why' }, `Send is off: ${[...new Set(d.blocks)].join('; ')}.`) : null, h('div', { class: 'row' }, signTick,
    e.sent ? badge(left ? 'you leave the talks next turn' : 'sent: it is decided next turn', left ? 'warn' : 'ok') : null, h('span', { class: 'bf-gap' }),
    d.id && !ui.take && !ui.leaving && !left && !d.beaten.me ? button('Leave the talks\u2026', () => { ui.leaving = true; draw() }, { class: 'no' }) : null,
    button('Discard draft', () => { Object.assign(e, { draft: blankTalks(), answers: {} }); return changed() }, { class: 'no', disabled: isBlank(dr) && !answers.length && !left }), ui.take ? button('Cancel', close, { class: 'no' }) : button(something && !e.sent ? 'Save draft' : 'Close', close, { class: something && !e.sent ? 'third' : '', title: 'Closes the screen and keeps the draft; nothing is sent' }),
    button(ui.take ? 'Add to package' : 'Send', send, { id: 'talks-send', class: 'yes', disabled: !something || blocked || !!e.sent, title: blocked ? d.blocks[0] : 'Sends everything chosen here with the next turn' })))

  swap(host(), h('div', { class: 'sheet neg bf-sheet' }, h('div', { class: 'row' }, h('h3', null, peace ? 'Peace Conference' : 'Negotiation'), chooser, starter, h('span', { class: 'bf-gap' }), !d.internal ? button('Unilateral act\u2026', async () => { const take = ui.take, target = them; await close(); return openActs(target, { take }) }) : null), failed, beaten, sides, h('div', { class: 'neg-body' }, h('div', { class: 'bf-left' }, proposals, table, allies, land, add), h('div', { class: 'bf-right' }, effect, factors)), foot)) }

/** Provinces to cede, both ways: a tick per Region, and a map where a click takes a Region or a single province. Land outside the two sides and their dependencies is not offered. */
function landPicker(d, dr, map, N, changed) {
  const way = ui.way, owners = d.land[way], onTable = new Set(d.table.filter(t => !t.removed).flatMap(t => t.specs).filter(s => s.kind === 'Cede').map(s => s.province)), free = Object.keys(map.provinces).filter(p => owners.includes(map.provinces[p].owner) && !onTable.has(p)), chosen = new Set(dr[way]), held = free.filter(p => map.occupations[p]?.occupier === (way === 'take' ? d.me : d.them)), whole = free.filter(p => map.provinces[p].owner === owners[0])
  const set = s => { dr[way] = free.filter(p => s.has(p)); changed() }, regions = new Map(); for (const p of free) { const r = map.regions[p]; regions.set(r, [...(regions.get(r) ?? []), p]) }
  const flip = ps => { const s = new Set(chosen), all = ps.every(p => s.has(p)); ps.forEach(p => (all ? s.delete(p) : s.add(p))); set(s) }
  const g = geometry(map.grid), hexes = Object.values(map.hexes).map(x => ({ ...x, id: `p:${x.x},${x.y}` })).filter(x => x.surface === 'land' && [...d.land.take, ...d.land.give].includes(map.provinces[x.id]?.owner)), here = hexes.filter(x => owners.includes(map.provinces[x.id].owner)).map(x => g.ctr(x.x, x.y)), at = hexes.map(x => g.ctr(x.x, x.y)), xs = here.map(p => p[0]), ys = here.map(p => p[1]), edge = 4 * g.s          // the map is cropped to the land on offer and what borders it
  const x0 = Math.min(...xs) - edge, y0 = Math.min(...ys) - edge, w = Math.max(...xs) + edge - x0, t = Math.max(...ys) + edge - y0, k = Math.min(460 / w, 320 / t), dpr = globalThis.devicePixelRatio || 1, canvas = h('canvas', { class: 'bf-land', width: Math.ceil(w * k * dpr), height: Math.ceil(t * k * dpr), style: { width: `${w * k}px`, height: `${t * k}px` } }), c = canvas.getContext('2d')
  c.setTransform(k * dpr, 0, 0, k * dpr, -x0 * k * dpr, -y0 * k * dpr)
  hexes.forEach((x, i) => { const p = map.provinces[x.id], on = chosen.has(x.id); hexPath(c, ...at[i], g.s); c.globalAlpha = owners.includes(p.owner) ? 1 : 0.35; c.fillStyle = on ? 'rgb(224,110,20)' : onTable.has(x.id) ? '#555' : map.countries[p.owner]?.color ?? '#999'; c.fill(); c.globalAlpha = 1; c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 0.5 / k; c.stroke()
    if (map.occupations[x.id]) { c.save(); c.clip(); c.strokeStyle = map.countries[map.occupations[x.id].occupier]?.color ?? '#000'; c.lineWidth = g.s / 4; const [cx, cy] = at[i]; for (const o of [-0.6, 0, 0.6]) { c.beginPath(); c.moveTo(cx - g.s + o * g.s, cy + g.s); c.lineTo(cx + g.s + o * g.s, cy - g.s); c.stroke() } c.restore() } })
  canvas.onclick = ev => { const r = canvas.getBoundingClientRect(), mx = (ev.clientX - r.left) / k + x0, my = (ev.clientY - r.top) / k + y0; let best = -1, near = g.s * g.s; at.forEach(([x, y], i) => { const q = (x - mx) ** 2 + (y - my) ** 2; if (q < near) { near = q; best = i } })
    const id = best < 0 ? null : hexes[best].id; if (id && free.includes(id)) flip(ui.pick === 'region' ? regions.get(map.regions[id]) : [id]) }
  const radios = (name, value, list, on) => h('div', { class: 'bf-options bf-inline' }, list.map(([v, l]) => h('label', null, h('input', { type: 'radio', name, checked: value === v, onchange: () => on(v) }), ` ${l}`)))
  return h('div', null, radios('land-way', way, [['take', `${N(d.them)} cedes to you${dr.take.length ? ` (${dr.take.length})` : ''}`], ['give', `You cede to ${N(d.them)}${dr.give.length ? ` (${dr.give.length})` : ''}`]], v => { ui.way = v; draw() }), owners.length > 1 ? h('p', { class: 'muted' }, `Includes the land of ${owners.slice(1).map(N).join(', ')}, whose foreign policy is held by ${way === 'take' ? N(d.them) : 'you'}.`) : null,
    h('div', { class: 'row' }, whole.length ? button(`${way === 'take' ? `The whole land of ${N(d.them)}` : 'All your land'} (${whole.length})`, () => set(new Set([...chosen, ...whole])), { id: 'land-whole', title: 'Occupied or not. A Country that gives away its last province ceases to exist.' }) : null, held.length ? button(`All that ${way === 'take' ? 'you occupy' : 'they occupy'} (${held.length})`, () => set(new Set([...chosen, ...held]))) : null, button('None', () => set(new Set()), { disabled: !chosen.size })),
    h('div', { class: 'neg-cede' }, h('div', { class: 'neg-list' }, [...regions].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).map(([r, ps]) => { const n = ps.filter(p => chosen.has(p)).length, box = h('input', { type: 'checkbox', checked: n === ps.length, 'data-f': `land:${r}`, onchange: () => flip(ps) }); box.indeterminate = n > 0 && n < ps.length; return h('label', null, box, ` ${r} (${n ? `${n} of ` : ''}${ps.length})`) })),
      h('div', null, radios('land-pick', ui.pick, [['region', 'Click takes a region'], ['province', 'Click takes one province']], v => { ui.pick = v; draw() }), canvas, h('div', { class: 'muted' }, 'Orange = chosen, dark = already on the table, striped = occupied.')))) }
