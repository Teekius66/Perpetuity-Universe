// ui/views/mobilize.js — Military › Levy (Regions ticked in a table or on a mini-map) and the window that confirms a call-up or sends levies home (ui__kb: Mobilization and Standing Army controls).
import { h, card, table, badge, fmt } from '../dom.js'
import { app, openDraft, renderAll } from '../app.js'
import { minimap } from '../minimap.js'
import { scopeLabel } from '../scope.js'
import { count } from '../bundleForm.js'
import { forceHint } from '../sayPanel.js'
const coin = x => `${fmt(x, 1)} coin`, pct = share => Math.round(share * 100), same = (a, b) => JSON.stringify(a) === JSON.stringify(b), regionScope = region => ({ kind: 'region', region })
const queuedFor = (orders, scope, type) => orders.filter(o => o.type === type && o.actor.country === app.me() && same(o.params.scope, scope))
const shareOf = o => o.params.share ?? 1

/** Opens the window for a scope picked elsewhere (a Region card, a menu, a cell); a scope with no window of its own leads to the tab. */
export async function mobilizeFrom(mode, scope) {
  if (scope.kind === 'region' || scope.kind === 'cell') return openMobilize(mode, [scope])
  app.ui.workspace = 'Military'; app.ui.tab.Military = 'Levy'; return renderAll() }
export async function mobilizeEmpire() {
  const { regions } = await app.q('forces', { country: app.me() }), able = regions.filter(r => r.potential > 0)
  return able.length ? openMobilize('mobilize', able.map(r => regionScope(r.region))) : mobilizeFrom('mobilize', { kind: 'empire' }) }

/** The tick "Only willing", the same on the tab and in the window. */
const willingTick = (id, checked, set) => h('label', { title: 'Leave out people who withhold their Duties. Those who refuse with a Veto over Military, and those who owe them Corvee, stay at home in any case' }, h('input', { type: 'checkbox', id, checked, onchange: e => set(e.target.checked) }), ' Only willing')

export async function mobilizationTab(f) {
  const u = app.ui, map = await app.q('map'), orders = await app.q('orders'), full = await app.q('mobilization', { country: app.me(), willing: !!u.mobWilling, levies: f.regions.map(r => ({ scope: regionScope(r.region), share: 1 })) }), why = new Map(full.lines.map(l => [l.region, l.why])), can = new Map(full.lines.map(l => [l.region, l.men])), sends = r => (u.mobWilling ? can.get(r.region) : r.potential)
  // Only willing: Regions where a Veto over Military refuses, or nobody answers the call, are left out of the table and can not be ticked
  const shown = u.mobWilling ? f.regions.filter(r => sends(r) > 0) : f.regions, able = new Map(shown.map(r => [r.region, r])), usable = r => sends(r) > 0 || r.levy > 0, gone = f.regions.filter(r => r.potential > 0 && !able.has(r.region)), deaf = full.lines.reduce((s, l) => s + l.deaf, 0)
  const picked = u.mobPick = new Set([...(u.mobPick ?? [])].filter(r => able.has(r) && usable(able.get(r)))), boxes = new Map(), side = h('div'), buttons = h('div', { class: 'row mob-buttons' })
  const chosen = test => shown.filter(r => picked.has(r.region) && test(r)).map(r => regionScope(r.region))
  const toggle = region => { const r = able.get(region); if (!r || !usable(r)) return; if (!picked.delete(region)) picked.add(region); draw() }
  const all = on => { picked.clear(); if (on) shown.filter(usable).forEach(r => picked.add(r.region)); draw() }
  const draw = () => {
    for (const [region, box] of boxes) box.checked = picked.has(region)
    side.replaceChildren(minimap(map, app.me(), picked, { width: 300, height: 260, onRegion: toggle, armies: f.armies }))
    const up = chosen(r => sends(r) > 0), home = chosen(r => r.levy > 0)
    buttons.replaceChildren(h('button', { id: 'mob-all', onclick: () => all(true) }, 'Select all'), h('button', { id: 'mob-none', disabled: !picked.size, onclick: () => all(false) }, 'Clear'),
      h('button', { id: 'mob-open', class: 'primary', disabled: !up.length, title: up.length ? 'Choose how much of each levy to call up' : 'Tick a Region that can still send men', onclick: () => openMobilize('mobilize', up) }, `Mobilize ${up.length || ''}\u2026`),
      h('button', { id: 'mob-home', disabled: !home.length, title: home.length ? 'Send the levies of these Regions home' : 'Tick a Region with a levy in the field', onclick: () => openMobilize('demobilize', home) }, `Demobilize ${home.length || ''}\u2026`)) }
  const tick = r => { const box = h('input', { type: 'checkbox', checked: picked.has(r.region), disabled: !usable(r), 'data-region': r.region, 'aria-label': r.region, onchange: () => toggle(r.region) }); boxes.set(r.region, box); return h('label', { title: why.get(r.region) }, box, ` ${r.region}`) }
  const queued = r => { const up = queuedFor(orders, regionScope(r.region), 'mobilize')[0], home = queuedFor(orders, regionScope(r.region), 'demobilize')[0]
    return h('span', null, up ? badge(`call up ${pct(shareOf(up))}%`, 'warn') : null, home ? badge('going home', 'ok') : null, up || home ? null : '\u2014') }
  const upkeep = r => (r.levy ? h('b', { class: 'red' }, coin(r.on.coin)) : sends(r) ? h('span', { class: 'muted' }, `${coin(u.mobWilling ? full.lines.find(l => l.region === r.region).upkeep.coin : r.on.coin)} if all are called up`) : '\u2014')
  const rows = table([{ key: 'region', label: 'Region', render: tick }, { key: 'levy', label: 'levies in the field', num: true }, { key: 'potential', label: 'can still send', num: true, sort: sends, render: r => sends(r) || h('span', { class: 'muted' }, why.get(r.region) ?? '0') }, { key: 'state', label: 'upkeep per turn', render: upkeep, sort: r => (r.levy ? r.on.coin : 0) }, { key: 'queued', label: 'ordered this turn', render: queued }], shown, { empty: 'No Region is willing to send men.' })
  const filter = h('div', { class: 'row' }, willingTick('mob-willing', !!u.mobWilling, async on => { u.mobWilling = on; await renderAll({ quiet: true }) }),
    u.mobWilling ? h('span', { class: 'muted', id: 'mob-left-out' }, [gone.length ? `Left out: ${gone.map(r => `${r.region} (${why.get(r.region) ?? 'nobody answers'})`).join(', ')}.` : 'Every Region that can send men is willing.', deaf ? ` ${deaf} ${deaf === 1 ? 'group withholds its' : 'groups withhold their'} Duties and ${deaf === 1 ? 'is' : 'are'} not called.` : ''].join('')) : null)
  draw()
  // a Country that never laid the Duty on anyone has no levy at all: say so and lead to the reform
  const idle = f.regions.every(r => /Levy Duty/.test(why.get(r.region) ?? '')) ? h('div', { class: 'row', id: 'mob-duty' }, h('span', { class: 'bf-warn' }, 'Nobody in your country owes a levy, so no one can be called up.'), h('button', { class: 'primary', onclick: () => openDraft('reformRightsDuties', { only: 'duties:Levy' }) }, 'Lay a Levy Duty\u2026')) : null
  return h('div', null, card('Standing army', h('b', { class: 'red' }, `${f.standing.men} men: ${coin(f.standing.cost.coin)}`), h('div', { class: 'row' }, h('button', { onclick: () => openDraft('setStandingShare') }, 'Set standing share'))),
    card('Levies by Region', h('p', { class: 'muted' }, 'Tick the Regions here or on the map. How much of each levy to call up is chosen in the next step. Men bound by Corvee do not count toward the levy. Circles are your armies.'), idle, filter, buttons, h('div', { class: 'split' }, rows, side))) }

/** Disband one army (ui__kb, Armies): what goes home and what it saves, then one order. */
export async function openDisband(id) {
  const me = app.me(), host = document.getElementById('draft'), a = (await app.q('forces', { country: me })).armies.find(x => x.id === id), close = () => host.replaceChildren(); if (!a) return
  const same = o => o.type === 'disbandArmy' && o.params.armyId === id, queued = (await app.q('orders')).some(same)
  const send = async () => { if (!queued) await app.client.submit({ actor: { kind: 'government', country: me }, type: 'disbandArmy', params: { armyId: id } }); close(); app.ui.trayOpen = true; await renderAll() }
  host.replaceChildren(h('div', { class: 'sheet', id: 'disbandSheet' }, h('h3', null, `Disband army ${id}`),
    h('p', null, h('b', null, `${count(a.men)} men`), ` go home from ${a.position}: ${count(a.men - a.standing)} of the levy${a.standing ? ` and ${count(a.standing)} standing troops` : ''}. ${coin(a.consumption.coin)} per turn is saved.`),
    h('p', { class: 'muted' }, 'They return to work when the turn ends, the wounded too. The army is gone, with its orders and its place in a Battle Plan. The levy can be called up again.'), queued ? h('p', { class: 'bf-warn' }, 'This army is already ordered to disband this turn.') : null,
    h('div', { class: 'row' }, h('span', { class: 'bf-gap' }), h('button', { class: 'no', onclick: close }, 'Cancel'), h('button', { id: 'disband-go', class: 'yes', disabled: queued, onclick: send }, 'Disband')))) }

/** The window. mobilize: a share of the levy per line, with the men it gives; demobilize: who goes home. One order per line, replacing the one queued before.
 *  "Only willing" starts as it is set on the tab, from wherever the window is opened; a change here holds for this window alone. */
export async function openMobilize(mode, scopes) {
  const up = mode === 'mobilize'; let willing = up && !!app.ui.mobWilling
  const me = app.me(), host = document.getElementById('draft'), orders = await app.q('orders'), order = (scope, params = {}) => ({ actor: { kind: 'government', country: me }, type: mode, params: { scope, ...(willing ? { willing } : {}), ...params } })
  const before = up ? scopes.map(s => queuedFor(orders, s, mode)[0]) : [], d = { all: 1, armor: before.find(Boolean)?.params.armor ?? 0 }
  const rows = scopes.map((scope, i) => ({ scope, own: before[i] ? shareOf(before[i]) : null })), share = r => r.own ?? d.all
  // who refuses does not depend on the share, so it is asked once; a refusal keeps only the refusing people and their serfs at home
  const holders = new Set(), mild = new Set(), who = k => String(k).split('|').join(' \u00b7 ')
  const askVetoes = async () => { const all = await Promise.all(rows.map(r => app.q('preview', { order: order(r.scope) }))); holders.clear(); mild.clear()
    rows.forEach((r, i) => { const pv = all[i]; const no = pv.blocked || pv.leftOut?.length > 0; r.barred = pv.blocked; r.refused = no ? pv.holders.map(who) : null; if (no) { pv.holders.forEach(k => holders.add(who(k))); pv.mild.forEach(k => mild.add(who(k))) } }) }
  await askVetoes()
  const close = () => host.replaceChildren(), total = h('div', { id: 'mob-total' }), foot = h('div', { class: 'neg-foot' })
  /** Slider and box in per cent; every movement counts at once. */
  const slider = (value, set, label, id) => { const range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: pct(value), 'aria-label': label, id }), box = h('input', { type: 'number', class: 'bf-num', min: 0, max: 100, step: 1, value: pct(value), 'aria-label': label })
    const show = x => { range.value = box.value = pct(x) }, hear = el => () => { const x = Math.min(100, Math.max(0, Math.round(+el.value || 0))) / 100; if (el === range) box.value = pct(x); else range.value = pct(x); set(x) }
    range.oninput = hear(range); box.oninput = hear(box); box.onchange = () => show(Math.min(1, Math.max(0, (+box.value || 0) / 100)))
    return { el: h('span', { class: 'bf-slide' }, range, box, ' %'), show } }
  for (const r of rows) { r.cells = Object.fromEntries(['field', 'men', 'weapons', 'upkeep', 'note'].map(k => [k, h('td', { class: k === 'note' ? '' : 'num' })])); r.line = h('tr', { 'data-line': scopeLabel(r.scope) })
    if (up) { r.slide = slider(share(r), x => { r.own = x; refresh() }, `Share of the levy of ${scopeLabel(r.scope)}`); r.back = h('button', { title: 'Follow the value for all Regions', onclick: () => { r.own = null; r.slide.show(d.all); refresh() } }, 'As all') } }
  const many = rows.length > 1, general = up && many ? slider(d.all, x => { d.all = x; for (const r of rows) if (r.own === null) r.slide.show(x); refresh() }, 'Share of the levy, all Regions', 'mob-all-share') : null
  const ask = (forced = false) => app.q('mobilization', { country: me, willing, forced, levies: rows.map(r => ({ scope: r.scope, share: up && (forced || !r.barred) ? share(r) : 0 })) }), few = a => (a.length > 3 ? `${a.slice(0, 3).join(', ')} and ${a.length - 3} more` : a.join(', '))
  let asked = 0
  async function refresh() {
    const turn = ++asked, veto = holders.size > 0, q = await ask(), whole = veto ? await ask(true) : q; if (turn !== asked) return       // a later movement of a slider has overtaken this answer
    const bad = []
    q.lines.forEach((l, i) => { const r = rows[i], c = r.cells, tiny = l.owed > 0 && !l.asked, kept = r.barred || (l.refusedBy.length > 0 && !l.owed), deaf = willing && !kept && !l.owed && l.deaf > 0, wrong = up && !kept && !deaf && share(r) > 0 && !l.men && !tiny; if (wrong) bad.push(scopeLabel(r.scope)); r.line.className = wrong ? 'mob-bad' : ''
      c.field.textContent = count(l.field); if (!up) { c.upkeep.textContent = coin(l.fieldUpkeep.coin); return }
      c.men.replaceChildren(h('b', null, count(l.men)), h('span', { class: 'muted' }, ` of ${count(l.owed)}`)); c.weapons.textContent = `${count(l.weapons.need)} of ${count(l.weapons.stock)}`; c.upkeep.textContent = coin(l.upkeep.coin)
      c.note.replaceChildren(kept ? h('span', { class: 'bf-warn' }, `left out: a Veto over Military refuses (${few(r.refused)})`) : deaf ? h('span', { class: 'bf-warn' }, 'left out: its people withhold their Duties') : wrong ? h('span', { class: 'bf-why' }, l.why) : tiny ? h('span', { class: 'muted' }, share(r) ? 'not one man at this share: left out' : 'left out') : l.men < l.asked && l.weapons.need > l.weapons.stock ? h('span', { class: 'bf-warn' }, `Cold Weapons for only ${count(l.men)} of ${count(l.asked)} men`) : r.refused ? h('span', { class: 'bf-warn' }, `some stay at home: a Veto over Military refuses (${few(r.refused)})`) : l.standIns ? h('span', { class: 'muted' }, `${count(l.standIns)} of them go in the place of their suzerains`) : ''); r.back.hidden = !many || r.own === null })
    const t = q.total, stops = [...(bad.length ? [`nobody can be raised in ${few(bad)} (set 0% to leave it out)`] : []), ...(t.over ? [`a treaty limits your army to ${count(t.cap)} men`] : [])], none = up ? !t.men : !t.field, wt = whole.total, barred = bad.length > 0 || wt.over || !wt.men
    total.replaceChildren(h('p', null, up ? [h('b', { id: 'mob-men' }, `${count(t.men)} men`), ` called up for ${coin(t.coin)} per turn. Your army grows from ${count(t.now)} to ${count(t.after)} men${t.cap === null ? '' : ` (a treaty allows ${count(t.cap)})`}.`] : [h('b', { id: 'mob-men' }, `${count(t.field)} men`), ` go home and ${coin(t.fieldCoin)} per turn is saved. Your army shrinks from ${count(t.now)} to ${count(t.now - t.field)} men.`]),
      h('p', { class: 'muted' }, up ? `${willing ? 'Only willing people are called. ' : ''}They leave their work until you send them home. Each Region forms one army.` : 'They return to work at once. Standing troops stay under arms.'))
    const send = force => async () => { const { lines } = await ask(force); for (const [i, r] of rows.entries()) { for (const o of queuedFor(await app.q('orders'), r.scope, mode)) await app.client.removeOrder(o.id)
        if (!up || lines[i].men > 0) await app.client.submit({ ...order(r.scope, up ? { share: share(r), armor: d.armor } : {}), ...(force ? { forceThroughControl: true } : {}) }) }
      close(); app.ui.mobPick?.clear(); app.ui.trayOpen = true; await renderAll() }
    const names = [...holders], off = none || stops.length > 0
    foot.replaceChildren(stops.length ? h('div', { class: 'bf-why' }, `Confirm is off: ${stops.join('; ')}.`) : '', veto ? h('div', { class: 'bf-why' }, none ? `Refused by ${few(names)}.` : `Refused by ${few(names)}: they and those who owe them Corvee stay at home, the others are called up.`) : '',
      h('div', { class: 'row' }, h('span', { class: 'bf-gap' }), h('button', { id: 'mob-cancel', class: 'no', title: 'Close without ordering anything', onclick: close }, 'Cancel'), veto ? h('button', { id: 'mob-force', class: 'third', disabled: barred, title: `${count(wt.men)} men, those who refuse included. ${forceHint(holders.size, mild.size)}`, onclick: send(true) }, 'Force through veto') : null,
        h('button', { id: 'mob-go', class: 'yes', disabled: off, title: 'Queue the order for this turn', onclick: send(false) }, up ? `Mobilize ${count(t.men)} men` : `Send ${count(t.field)} men home`))) }
  const head = up ? ['Region', 'In the field', 'Share of the levy', 'Men', 'Cold Weapons', 'Upkeep per turn', '', ''] : ['Region', 'Men in the field', 'Upkeep saved per turn']
  for (const r of rows) { const c = r.cells; r.line.append(h('td', null, scopeLabel(r.scope)), c.field, ...(up ? [h('td', null, r.slide.el), c.men, c.weapons, c.upkeep, c.note, h('td', null, r.back)] : [c.upkeep])) }
  const title = `${up ? 'Mobilize' : 'Demobilize'} ${many ? `${rows.length} Regions` : scopeLabel(rows[0].scope)}`
  await refresh()
  host.replaceChildren(h('div', { class: 'sheet mob-sheet', id: 'mobSheet' }, h('h3', null, title), general ? h('div', { class: 'row' }, h('b', null, 'All Regions'), general.el, h('span', { class: 'muted' }, 'A Region follows this value until you change its own.')) : null,
    up ? h('div', { class: 'row' }, willingTick('mob-sheet-willing', willing, async on => { willing = on; await askVetoes(); await refresh() })) : null,
    h('div', { class: 'mob-lines' }, h('table', { class: 'grid' }, h('thead', null, h('tr', null, head.map(x => h('th', null, x)))), h('tbody', null, rows.map(r => r.line)))),
    up ? h('div', { class: 'row' }, h('span', null, 'Armour share'), slider(d.armor, x => { d.armor = x }, 'Armour share', 'mob-armor').el, h('span', { class: 'muted' }, 'More armour: fewer losses, slower march.')) : null, total, foot)) }
