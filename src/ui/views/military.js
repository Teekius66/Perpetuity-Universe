// ui/views/military.js — Military workspace (ui__kb, Rule 33): Armies | Plans | Forts | Strength | Levy | Wars | Peace conferences. The last two show the same as Diplomacy > War and its Peace Conferences. Every number comes from the `forces` readout.
import { h, card, tabs, table, fmt, bar } from '../dom.js'
import { select, openDraft, renderAll } from '../app.js'
import { plansTab } from './plans.js'
import { mobilizationTab } from './mobilize.js'
import { minimap } from '../minimap.js'
import { warTab, peaceTab } from './world.js'
import { namer } from '../../client/negotiationScreen.js'
const goods = g => Object.entries(g).map(([k, v]) => `${k} ${fmt(v, 1)}`).join(', ') || '—'
const cost = c => `${fmt(c.coin, 1)} coin (${goods(c.goods)})`
export async function render(app) {
  const u = app.ui, tab = u.tab.Military ?? 'Armies', f = await app.q('forces', { country: app.me() }), go = (label, type, preset) => h('button', { onclick: () => openDraft(type, preset) }, label)
  const head = h('div', { class: 'row toolbar' }, tabs(['Armies', 'Plans', 'Forts', 'Strength', 'Levy', 'Wars', 'Peace conferences'], tab, async t => { u.tab.Military = t; await renderAll() }))
  const num = (key, label) => ({ key, label, num: true }), open = async r => { await select('army', r.id); await renderAll() }
  if (tab === 'Armies') { const map = await app.q('map'), leaving = new Set((await app.q('orders')).filter(o => o.type === 'disbandArmy').map(o => o.params.armyId)), abroad = f.armies.filter(a => map.provinces[a.position]?.owner !== app.me())
    const off = r => h('button', { disabled: leaving.has(r.id), title: leaving.has(r.id) ? 'Ordered this turn' : 'Send the whole army home, levies and standing troops', onclick: e => { e.stopPropagation(); return openDraft('disbandArmy', { armyId: r.id }) } }, leaving.has(r.id) ? 'Disbanding' : 'Disband')
    const where = card('Where they stand', minimap(map, app.me(), new Set(), { width: 420, height: 260, armies: f.armies, onArmy: id => open({ id }) }), h('p', { class: 'muted' }, abroad.length ? `Outside your land: ${abroad.map(a => `${a.id} at ${a.position}`).join(', ')}.` : 'Circles are your armies. Click one to open it.'))
    return h('div', null, head, card(`Armies (${f.armies.length}) · ${f.total.men} men · strength ${f.total.strength}`, table([{ key: 'id', label: 'army' }, { key: 'position', label: 'at' }, { key: 'men', label: 'men/levy/standing', num: true, render: r => `${r.men}/${r.men - r.standing}/${r.standing}` }, num('strength', 'strength'), num('vanguard', 'vanguard'), num('center', 'center'), num('rearguard', 'rearguard'), { key: 'composition', label: 'composition', render: r => goods(r.composition) }, { key: 'consumption', label: 'consumes per turn', render: r => cost(r.consumption) }, { key: 'supply', label: 'supply', render: r => bar(r.supply) }, { key: 'disband', label: '', render: off }], f.armies, { onRow: open, empty: 'No armies in the field.' }),
    h('div', { class: 'row' }, go('Field an army', 'fieldUnits'), go('Order move', 'orderMove'), go('Tactic', 'setTactic'), go('Merge', 'mergeArmies'), go('Split', 'splitArmy'))), where) }
  if (tab === 'Wars' || tab === 'Peace conferences') return h('div', null, head, await (tab === 'Wars' ? warTab : peaceTab)(app, app.me(), namer(app.client.state)))
  if (tab === 'Plans') return h('div', null, head, await plansTab(app))
  if (tab === 'Forts') { const rows = await app.q('forts', { country: app.me() })
    return h('div', null, head, card(`Forts (${rows.length}) · ${rows.reduce((s, r) => s + r.men, 0)} garrison men at your forts`, table([{ key: 'borders', label: 'borders' }, { key: 'region', label: 'Region' }, { key: 'controller', label: 'controlled by' }, { key: 'type', label: 'type' }, { key: 'state', label: 'state' }, num('men', 'upkeep (garrison men)'), num('strength', 'garrison strength'), num('capacity', 'full strength')], rows, { empty: 'No fortresses.' }),
      h('p', { class: 'muted' }, 'A fortress costs no coin. A garrison is held by a province at war, so two forts of one province share it. Forts are built from Actions › Economy › Building.'))) }
  if (tab === 'Strength') return h('div', null, head, card('Strength by army type', table([{ key: 'pool', label: 'type' }, num('men', 'men'), num('standing', 'standing'), num('levy', 'levy'), num('strength', 'strength'), { key: 'c', label: 'consumes per turn', render: r => cost(r.consumption) }], f.types, { empty: 'No troops.' })), card('Total resource consumption per turn', h('p', null, cost(f.total.consumption))))
  return h('div', null, head, await mobilizationTab(f)) }
