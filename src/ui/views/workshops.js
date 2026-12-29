// ui/views/workshops.js — the Build workshops window (ui__kb, Workspace Specs, Economy): which good, how many in which Regions, and what they would add. Every number is the `workshopPlan` or `balance` query's.
import { h, table, fmt } from '../dom.js'
import { app, renderAll } from '../app.js'
import { minimap } from '../minimap.js'
import { slider, changes } from '../bundleForm.js'
import { goodOptions, qty } from './goods.js'
const n0 = x => Math.round(x).toLocaleString('en'), PALE = [233, 228, 216], GREEN = [46, 139, 87]
const shade = (x, max) => { const t = max > 0 ? Math.sqrt(Math.max(0, x) / max) : 0; return `rgb(${PALE.map((v, i) => Math.round(v + (GREEN[i] - v) * t))})` }

/** Opens the window; `regions` = those ticked at the start. */
export async function openWorkshops({ good, regions = [] } = {}) {
  const host = document.getElementById('draft'), me = app.me(), map = await app.q('map'), V = { good: app.rules.made.includes(good) ? good : app.rules.made[0], number: 1, picked: new Set(regions) }
  let asked = 0
  const close = () => { asked++; host.replaceChildren() }, order = () => ({ actor: { kind: 'government', country: me }, type: 'buildWorkshops', params: { good: V.good, number: V.number, regions: [...V.picked].sort() } })
  const draw = async () => { const n = ++asked, args = { country: me, good: V.good, number: V.number, regions: [...V.picked] }, [plan, rows, check] = await Promise.all([app.q('workshopPlan', args), app.q('balance', { country: me }), app.q('preview', { order: order() })]); if (n !== asked) return
    const known = new Set(plan.rows.map(r => r.region)); for (const r of [...V.picked]) if (!known.has(r)) V.picked.delete(r)
    const B = g => rows.find(r => r.id === g) ?? { stock: 0, production: 0, supply: 0, demand: 0, diff: 0 }, now = B(V.good), most = Math.max(1, Math.min(100, Math.max(0, ...plan.rows.filter(r => !V.picked.size || V.picked.has(r.region)).map(r => r.buildable))))
    const flip = r => { V.picked.has(r) ? V.picked.delete(r) : V.picked.add(r); return draw() }, use = r => (r.extra > 0 ? r.extra : 0), top = Math.max(0, ...plan.rows.map(use)), saving = Math.max(0, ...plan.rows.map(r => r.saved)), by = Object.fromEntries(plan.rows.map(r => [r.region, r]))
    const effect = r => (r.extra > 0.5 ? `+${qty(r.extra)} ${V.good} a turn` : r.saved > 0.5 ? 'saves raw goods only' : 'adds nothing')
    const tint = r => (by[r] ? (top > 0.5 ? shade(by[r].extra, top) : shade(by[r].saved, saving)) : null), hint = r => (by[r] ? `${r}: ${effect(by[r])} (${by[r].why})` : r)
    const reason = !V.picked.size ? 'Choose at least one Region.' : check.valid ? (check.blocked ? `Refused by ${check.holders.map(k => k.split('|').join(' · ')).join(', ')}` : null) : `Not possible: ${(check.reasons ?? []).join(', ')}`
    const old = host.querySelector('.sheet')?.scrollTop ?? 0
    host.replaceChildren(h('div', { class: 'sheet neg', id: 'workshops' }, h('h3', null, 'Build workshops'),
      h('p', { class: 'muted' }, `A workshop makes ${Math.round(plan.more * 100)}% more out of the same goods for up to ${n0(plan.each)} ${V.good} a turn. It works only as far as people of the ${plan.pool} trade live near it; new ones go where most of them are.`),
      h('div', { class: 'neg-body' },
        h('div', null,
          h('div', { class: 'bf-field' }, h('span', null, 'Good'), h('select', { id: 'ws-good', onchange: e => { V.good = e.target.value; return draw() } }, goodOptions(app.rules, app.rules.made, V.good))),
          h('div', { class: 'bf-field' }, h('span', null, 'Workshops in each Region'), slider({ label: 'Workshops in each Region', min: 1, max: Math.max(most, V.number), step: 1 }, V.number, x => { V.number = Math.max(1, Math.round(x)); return draw() }, 'number')),
          h('div', { class: 'bf-field' }, h('span', null, 'Regions'), h('div', { class: 'deb-checks' }, plan.rows.map(r => r.region).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(r => h('label', { class: 'deb-check', title: hint(r) }, h('input', { type: 'checkbox', checked: V.picked.has(r), 'data-region': r, onchange: () => flip(r) }), r)))),
          table([{ key: 'region', label: 'Region' }, { key: 'extra', label: 'would add', num: true, render: r => h('b', { class: r.extra > 0.5 ? 'green' : '' }, r.extra > 0.5 ? `+${qty(r.extra)}` : '0') }, { key: 'why', label: 'why' }, { key: 'workers', label: `${plan.pool} workers`, num: true, render: r => n0(r.workers) }, { key: 'room', label: 'workshops they can still staff', num: true, render: r => n0(r.room) }, { key: 'standing', label: 'workshops now', num: true, render: r => n0(r.standing) }, { key: 'buildable', label: 'can be built now', num: true, render: r => h('span', { title: `${n0(r.builders)} free Builders` }, n0(r.buildable)) }], plan.rows, { sortKey: 'extra', selected: r => V.picked.has(r.region), onRow: r => flip(r.region) })),
        h('div', null,
          minimap(map, me, V.picked, { width: 420, height: 300, tint, label: hint, outlined: V.picked, onRegion: r => known.has(r) && flip(r) }),
          h('p', { class: 'muted' }, h('b', { class: 'green' }, 'Green'), top > 0.5 ? ': the Regions where a workshop adds most.' : saving > 0.5 ? ': the Regions where a workshop saves most raw goods; all that is needed is made already.' : ': none, a workshop would add nothing now.', ' Chosen Regions are outlined.'),
          h('h4', null, `${V.good} in the Empire`),
          plan.recorded ? changes([{ label: 'Made each turn', now: Math.round(now.production), then: Math.round(now.production + plan.extra) }, { label: 'Balance', now: Math.round(now.diff), then: Math.round(now.diff + plan.extra) }]) : h('p', { class: 'muted' }, 'Nothing recorded yet: end a turn first.'),
          h('p', null, `${n0(now.demand)} needed last turn, ${n0(now.stock)} in stock: `, h('b', { class: now.diff < 0 ? 'red' : 'green' }, now.diff < 0 ? 'a shortage' : 'no shortage'), '.'),
          h('h4', null, 'Goods it is made from'),
          table([{ key: 'id', label: 'good' }, { key: 'stock', label: 'stock', num: true, render: r => n0(r.stock) }, { key: 'supply', label: 'supply', num: true, render: r => n0(r.supply) }, { key: 'demand', label: 'demand', num: true, render: r => n0(r.demand) }, { key: 'diff', label: 'balance', num: true, render: r => h('b', { class: r.diff < 0 ? 'red' : 'green' }, `${r.diff > 0 ? '+' : r.diff < 0 ? '−' : ''}${n0(Math.abs(r.diff))}`) }, { key: 'saved', label: 'saved by the workshops', num: true, render: r => qty(r.saved) }], plan.saved.flatMap(x => x.any.map(g => ({ ...B(g), id: g, saved: x.saved / x.any.length })))),
          h('p', { class: 'muted' }, 'The forecast holds last turn’s needs, goods and workers. Where these goods run out, only the extra yield counts: a workshop does not bring more of them.'))),
      h('div', { class: 'row neg-foot' }, h('span', { class: plan.cost > plan.ledger ? 'red' : '' }, `Cost ${fmt(plan.cost, 1)} of ${fmt(plan.ledger, 1)} in the Ledger, ${n0(V.number * plan.unit.builders)} free Builders needed in each Region`), reason ? h('span', { class: 'bf-why' }, reason) : h('span', { class: 'muted' }, 'at the end of the turn'),
        h('button', { class: 'yes', id: 'ws-queue', disabled: !V.picked.size || !check.valid || !!check.blocked, onclick: async () => { await app.client.submit(order()); close(); app.ui.trayOpen = true; await renderAll() } }, 'Queue order'), h('button', { class: 'no', onclick: close }, 'Cancel'))))
    host.querySelector('.sheet').scrollTop = old }
  await draw() }
