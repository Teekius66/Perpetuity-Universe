// ui/views/dock.js — DockedDetailPanel: the one place object cards live (province, actor cell, country, army). Persistent selection, never a modal.
import { h, card, kv, bar, badge, radar, fmt, rawView, tierTone, table } from '../dom.js'
import { explore, regionCard } from '../extras.js'
import { select, openDraft, renderAll } from '../app.js'
import { breakdown, breakdownTitle } from './breakdown.js'
import { goodsFilters, goodsFiltersShown, qty } from './goods.js'
import { councilMap, councilShown } from './council.js'
import { tradeMapCard, tradeShown } from './trade.js'
import { talkButton, warWith } from './negotiation.js'
import { openActs } from './foreignActs.js'
import { siegeLines } from '../maptip.js'
import { siegeBar, siegeColor } from '../siegeBar.js'
import { belief } from './world.js'
import { treatyText, CAUSE } from '../../client/termWords.js'
import { namer } from '../../client/negotiationScreen.js'
/** Last turn's trade between the player's Country and the selected one (`tradeWith`). */
function tradeSection(t) {
  const pct = x => (x === null ? '\u2014' : x > 0 && x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`), money = x => (x > 0 && x < 0.05 ? '<0.1' : fmt(x, 1)), num = (key, label, f) => ({ key, label, num: true, render: r => f(r[key]) })
  const rows = (list, sold, share) => table([{ key: 'good', label: 'good' }, num('qty', 'amount', qty), num('ours', 'your tariff', pct), num('theirs', 'their tariff', pct), ...(sold ? [num('sold', 'from sales', money)] : [num('value', 'paid for it', money)]),
    { key: 'gain', label: 'from tariffs', num: true, render: r => h('span', { title: r.localGain > 0 ? `${money(r.localGain)} of it goes to your people with a local court` : null }, money(r.gain)) }, num('share', share, pct)], list, { id: sold ? 'trade-with:out' : 'trade-with:in', sortKey: 'value', page: 12 })
  const kind = (title, list, sold, share, none) => [h('h4', null, title), list.length ? h('div', { class: 'scroll-x trade-with' }, rows(list, sold, share)) : h('p', { class: 'muted' }, none)]
  return h('details', { class: 'trade-with-country', open: true }, h('summary', null, h('b', null, 'Trade between your countries')), !t.recorded ? h('p', { class: 'muted' }, 'Nothing recorded yet: end a turn first.') : [
    kv({ 'Your people earned from sales': money(t.totals.sold), 'Tariffs brought you': money(t.totals.tariffs), 'Your people paid for their goods': money(t.totals.spent) }),
    kind('Your export', t.out, true, '% of your supply', 'You sold them nothing last turn.'), kind('Your import', t.in, false, '% of your demand', 'You bought nothing from them last turn.'),
    h('p', { class: 'muted' }, 'Last turn, in Wealth. Your supply is what you make and buy abroad. Inside a trade zone you share, who bought from whom is worked out, not recorded.')]) }
export async function dockContent(app, sel) {
  if (councilShown(app.ui)) return h('div', null, await councilMap(app), sel ? await cardOf(app, sel) : null)
  return cardOf(app, sel) }
async function cardOf(app, sel) {
  if (goodsFiltersShown(app.ui)) return goodsFilters(app)
  if (tradeShown(app.ui)) return tradeMapCard(app)
  if (!sel) { const onMap = app.ui.workspace === 'Map', scoped = Object.values(app.ui.filter).some(Boolean)
    const hint = card('Details', h('p', { class: 'muted' }, onMap ? 'Select a province on the map to see its details here. The needs, opinion and income of the whole Empire are in Polity, Estates.' : 'Select a province on the Map, a row in Estates, or a Country in Diplomacy to see its card here.'))
    return (onMap && scoped) || (app.ui.workspace === 'Polity' && app.ui.tab.Polity === 'Estates') ? h('div', null, card(breakdownTitle(app.ui.filter), await breakdown(app, { country: app.me(), ...app.ui.filter })), hint) : hint }
  const dbg = app.ui.debug
  if (sel.kind === 'region') return regionCard(app, sel.id)
  if (sel.kind === 'province') { const c = await app.q('provinceCard', { id: sel.id })
    return card(`Province ${c.id}`, kv({ ...(c.siege ? { 'Under siege': h('span', { 'data-place': `country:${c.siege.besieger}` }, namer(app.client.state)(c.siege.besieger)), 'Siege progress': siegeBar(c.siege, siegeColor(app.client.state.countries, c.siege.besieger)) } : {}), Terrain: `${c.terrain} · forest ${c.forestation}%`, Habitability: c.habitability, Water: c.waterSource, Region: h('a', { class: 'link', 'data-place': c.region ? `region:${c.region}` : null, onclick: () => select('region', c.region) }, c.region), Population: c.population, Owner: c.owner && h('span', { 'data-place': `country:${c.owner}` }, c.owner), Controller: c.controller, Forts: c.forts.length ? c.forts.map(f => `toward ${f.toward}${f.reduced ? ' (reduced)' : ''}`).join(', ') : 'none', Roads: c.infrastructure, Commerce: c.tradeInfrastructure }),
      h('h4', null, 'Stock'), h('div', { class: 'chips' }, Object.entries(c.stock).map(([g, v]) => h('span', { class: 'chip', 'data-place': `good:${g}` }, `${g} ${v}`))), h('h4', null, 'Nation presence'), h('div', { class: 'chips' }, Object.entries(c.presence).map(([n, v]) => h('span', { class: 'chip', 'data-place': `nation:${n}` }, `${n} ${v}`))),
      h('h4', null, 'Cells in this Region'), h('div', { class: 'col' }, c.cells.map(k => h('a', { class: 'link', onclick: () => select('cell', k) }, k))),
      c.armies.length ? [h('h4', null, 'Armies here'), c.armies.map(id => h('a', { class: 'link', 'data-place': `army:${id}`, onclick: () => select('army', id) }, id))] : null,
      h('div', { class: 'row' }, h('button', { onclick: () => openDraft('fieldUnits') }, 'Field army here'), h('button', { onclick: () => openDraft('orderMove') }, 'Move army here'), h('button', { onclick: () => openDraft('grantFacilitation') }, 'Grant from here'), h('button', { title: 'Raise a fortress on one of this province\u2019s borders', onclick: () => openDraft('buildFortress', { a: c.id }) }, 'Build fort')), c.cells.length ? [h('h4', null, `The people of Region ${c.region}`), await breakdown(app, { region: c.region })] : null, explore(c), rawView(c, dbg)) }
  if (sel.kind === 'question') { const { questions } = await app.q('questions', { country: app.me() }), q = questions.find(x => x.key === sel.id)
    return card('Question', q ? [h('p', null, q.name), kv({ Tier: q.tier, Cells: q.cells.length, Population: q.population, 'Highest rung': q.rung ?? '?' }), h('h4', null, 'Faction (share of its priority)'),
      h('table', { class: 'grid mini' }, q.members.slice(0, 20).map(m => h('tr', null, h('td', null, h('a', { class: 'link', onclick: () => select('cell', m.cell) }, m.cell.split('|').join(' '))), h('td', { class: 'num' }, `${Math.round(m.share * 100)}%`), h('td', null, bar(m.gap, { tone: 'bad' }))))),
      q.members.length > 20 ? h('p', { class: 'muted' }, `${q.members.length - 20} more cells`) : null] : h('p', { class: 'muted' }, 'No longer live.')) }
  if (sel.kind === 'cell') { const c = await app.q('cellCard', { key: sel.id }), [nation, estate, region] = sel.id.split('|')
    return card(`Cell ${c.key}`, kv({ Population: c.population, Wealth: c.wealth, Prestige: c.prestige, Weight: c.weight, Awareness: c.awareness, 'Control grant': c.controlGrant }),
      await breakdown(app, { nation, estate, region }),
      h('h4', null, 'Compliance'), kv({ voluntary: bar(c.compliance.voluntary), involuntary: bar(c.compliance.involuntary), total: bar(c.compliance.total) }),
      c.escalation.length ? [h('h4', null, 'Escalation'), c.escalation.map(e => badge(`${e.need}: rung ${e.rung ?? '?'}${e.stamp && e.stamp !== 'live' ? ` (${e.stamp})` : ''}`, e.rung >= 3 ? 'bad' : 'warn'))] : null,
      c.questions.length ? [h('h4', null, 'Member of these factions'), h('div', { class: 'col' }, c.questions.map(q => h('a', { class: 'link', onclick: () => select('question', q.key) }, q.name)))] : null,
      h('h4', null, 'Preference (Portrait axes)'), radar(c.pref),
      h('h4', null, 'Control allocation here'), c.controlFilters.length ? h('table', { class: 'grid mini' }, c.controlFilters.map(f => h('tr', null, h('td', null, `filter ${f.entry}`), h('td', { class: 'num' }, `floor ${f.floor}`), h('td', { class: 'num' }, `prio ${f.priority}`), h('td', { class: 'num' }, `grant ${fmt(f.grant)}`)))) : h('p', { class: 'muted' }, 'No filter reaches this cell.'),
      h('h4', null, 'Rights & Duties in force'), h('div', { class: 'chips' }, [...c.rights.map(([id, v]) => h('span', { class: 'chip' }, `${id}${v === true ? '' : '=' + JSON.stringify(v)}`)), ...c.duties.map(([id, v]) => h('span', { class: 'chip duty' }, `${id} ${JSON.stringify(v)}`))]),
      c.flags && Object.keys(c.flags).length ? h('p', { class: 'muted' }, 'flags: ' + JSON.stringify(c.flags)) : null,
      h('div', { class: 'row' }, h('button', { onclick: async () => { app.ui.filter = { nation, estate, region }; await renderAll() } }, 'Scope to this cell'), h('button', { onclick: () => { app.ui.filter = { nation, estate, region }; openDraft('reformRightsDuties') } }, 'Reform for this cell'), h('button', { onclick: () => { app.ui.filter = { nation, estate, region }; openDraft('mobilize') } }, 'Mobilize this cell'), h('button', { onclick: () => select('region', region) }, 'Region')), explore(c), rawView(c, dbg)) }
  if (sel.kind === 'country') { const p = await app.q('pair', { a: app.me(), b: sel.id }), name = app.pkg.countries.countries[sel.id]?.name ?? sel.id, lev = (await app.q('countries')).find(x => x.id === sel.id) ?? {}, trade = sel.id === app.me() ? null : await app.q('tradeWith', { country: app.me(), other: sel.id })
    return card(name, kv({ 'What you think of them': belief(p.reputation.aOfB), 'What they think of you': belief(p.reputation.bOfA), 'Economic (world mean)': lev.economic, 'Diplomatic (world mean)': lev.diplomatic, 'Military (world mean)': lev.military, 'Cultural (world mean)': lev.cultural }),
      h('h4', null, 'Your causes for war'), p.cbs.aAgainstB.length ? p.cbs.aAgainstB.map(c => h('div', null, badge(c.tier, tierTone(c.tier)), ` ${CAUSE[c.reason] ?? c.reason}${c.recognised === false ? ' · others do not recognise it' : ''}`)) : h('p', { class: 'muted' }, 'none'),
      h('h4', null, 'Their causes for war'), p.cbs.bAgainstA.length ? p.cbs.bAgainstA.map(c => h('div', null, badge(c.tier, tierTone(c.tier)), ` ${CAUSE[c.reason] ?? c.reason}`)) : h('p', { class: 'muted' }, 'none'),
      h('h4', null, 'Treaties'), p.treaties.length ? p.treaties.map(t => h('div', null, treatyText(t, namer(app.client.state)))) : h('p', { class: 'muted' }, 'none'),
      trade ? tradeSection(trade) : null,
      h('div', { class: 'row' }, talkButton(sel.id), h('button', { onclick: () => openActs(sel.id) }, 'Unilateral act\u2026'), warWith(sel.id) ? null : h('button', { class: 'no', onclick: () => openDraft('declareWar', { target: sel.id }) }, 'Declare war')), explore(p), rawView(p, dbg)) }
  if (sel.kind === 'army') { const m = await app.q('military', { country: app.me() }), a = m.armies.find(x => x.id === sel.id)
    return card(`Army ${sel.id}`, a ? [kv({ Owner: a.owner, Position: a.position, Destination: a.destination ?? '—', Men: a.men, Cohesion: bar(a.cohesion), Supply: bar(a.supply), Tactic: a.tactics ? ['vanguard', 'center', 'rearguard'].map(d => `${d} ${a.tactics[d] ?? a.tactic}`).join(', ') : a.tactic, ...Object.fromEntries(siegeLines(a.siege, a.forts, siegeColor(app.client.state.countries, a.owner))) }), h('div', { class: 'chips' }, Object.entries(a.composition).map(([p, n]) => h('span', { class: 'chip' }, `${p} ${n}`))),
      a.owner === app.me() ? h('div', { class: 'row' }, h('button', { onclick: () => openDraft('orderMove', { armyId: a.id }) }, 'Order move'), h('button', { onclick: () => openDraft('setTactic', { armyId: a.id }) }, 'Tactic'), h('button', { id: 'army-disband', title: 'Send the whole army home, levies and standing troops', onclick: () => openDraft('disbandArmy', { armyId: a.id }) }, 'Disband')) : null, rawView(a, dbg)] : h('p', { class: 'muted' }, 'gone')) }
  return card('Details', h('p', { class: 'muted' }, 'nothing selected')) }
