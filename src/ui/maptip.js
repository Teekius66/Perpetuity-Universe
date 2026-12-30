// ui/maptip.js — the tooltip of the main map (ui__kb, Map Tooltips): what it says depends on what is under the cursor, an army, a fortress or land.
import { h, fmt, badge } from './dom.js'
import { namer } from '../client/negotiationScreen.js'
import { beliefPct } from '../client/foreignActs.js'
import { STATE } from './views/world.js'
import { siegeBar, siegeColor } from './siegeBar.js'
const pct = x => `${Math.round((x ?? 0) * 100)}%`, count = x => Math.round(x).toLocaleString('en'), signed = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x)}%`

/** The siege an army lays or would lay (`siegeForecast`) and the fortresses it is reducing (`fortForecast`), as [label, value] pairs. `color` = of the army's Country. */
export const siegeLines = (s, forts, color) => [...provinceSiege(s, color), ...(forts ?? []).map(f => [`Fortress toward ${f.toward}`, siegeBar(f, color)])]
function provinceSiege(s, color) {
  if (!s) return []
  const share = x => `${x < 0 ? '−' : ''}${+Math.abs(x * 100).toFixed(1)}%`, plus = x => `${x > 0 ? '+' : ''}${share(x)}`
  return [['Siege progress', siegeBar({ progress: s.progress, speed: s.fight || s.leaving ? 0 : s.speed }, color)], ['Siege speed', `${plus(s.speed)} a turn${Math.abs(s.speed - s.own) > 1e-6 ? ` (this army ${plus(s.own)})` : ''}, ${s.turns ? `captured in about ${s.turns} ${s.turns === 1 ? 'turn' : 'turns'}` : 'the garrison holds'}`],
    ...(s.fight ? [['Siege waits', 'enemy armies here must be beaten first']] : s.leaving ? [['Estimate', 'if the army stayed; it has orders to march on']] : !s.begun ? [['Estimate', 'the siege begins this turn']] : []), ...(s.cutOff ? [['Garrison', 'cut off, half its defence']] : [])] }

/** The tooltip of one map: `show(hit, x, y)` at a point of the window, `hide()`. `hit` = `hitAt`'s answer. The figures are asked for at the first hover, so a map nobody points at costs nothing. */
export function mapTip(app, map, armies, lens, battles = [], sieges = {}) {
  const el = h('div', { id: 'maptip', role: 'tooltip', hidden: true }), me = app.me(), N = namer(app.client.state)
  let facts = null, key = null, at = [0, 0]
  const load = () => (facts ??= Promise.all([app.q('relationStates', { country: me }), app.q('world', { country: me }), app.q('mapForts')]).then(([states, w, forts]) => ({ states, views: Object.fromEntries(w.others.map(o => [o.id, beliefPct(o.reputationOfMe)])), forts })))
  const line = (label, value) => h('div', null, h('span', { class: 'muted' }, `${label} `), value)
  /** A Country and how it stands to the player: its state of affairs and its opinion. */
  const nation = (id, f) => { if (!id) return h('b', null, 'Unclaimed land'); if (id === me) return [h('b', null, N(id)), ' · your country']
    const [word, tone] = STATE[f.states[id]] ?? ['Neutral', 'muted'], v = f.views[id]
    return [h('b', null, map.countries[id] ? N(id) : 'Rebels'), map.countries[id] ? [' · ', badge(word, tone), v != null ? line('Opinion of you', signed(v)) : null] : null] }
  const army = (a, f) => h('div', { class: 'tip-part' }, h('div', null, `Army ${a.id}`), h('div', null, nation(a.owner, f)), line('Men', count(a.men)), line('Cohesion', pct(a.cohesion)), line('Supply', pct(a.supply)), a.owner === me && a.destination ? line('Marches to', a.destination) : null, siegeLines(a.siege, a.forts, siegeColor(map.countries, a.owner)).map(([k, v]) => line(k, v)))
  const fort = ([a, b], f) => { const all = f.forts.filter(x => x.edges.some(e => e[0] === a && e[1] === b)); return all.length ? all.map(r => h('div', { class: 'tip-part' }, fortress(r, f))) : null }
  const fortress = (r, f) => { const built = r.builders.filter(x => !r.holders.includes(x))
    return [h('div', null, 'Fortress'), r.holders.map(x => h('div', null, nation(x, f))), built.length ? line('Built by', built.map(N).join(', ')) : null, line('Strength', `${fmt(r.strength, 1)} of ${fmt(r.capacity, 1)}`), r.men ? line('Garrison', `${count(r.men)} men`) : null,
      line('Blocks', 'armies and supply'), r.progress > 0 ? line('Siege progress', pct(r.progress)) : null, r.state === 'standing' ? null : line('State', r.state)] }
  const battle = p => battles.filter(b => b.battle.province === p).map(b => h('div', { class: 'tip-part' }, h('b', null, 'Battle'), h('div', null, `${N(b.battle.sides[b.winner])} won against ${N(b.battle.sides[b.winner === 'A' ? 'B' : 'A'])}`), line('Losses', `${count(b.total_casualties_A + b.total_casualties_B)} men`), h('div', { class: 'muted' }, 'Click for the battle report')))
  const land = (id, f) => { const p = map.provinces[id]; if (!p) return null
    if (p.terrain === 'Sea') return h('div', null, p.waterBody === 'lake' ? 'Lake' : 'Sea')
    const occ = map.occupations[id]?.occupier, v = lens?.values?.[id]
    return [h('div', null, nation(p.owner, f)), h('div', { class: 'muted' }, [id, map.regions[id], p.terrain].filter(Boolean).join(' · ')), occ && occ !== p.owner ? line('Occupied by', N(occ)) : null, sieges[id] ? [h('div', null, 'Under siege'), line('Siege progress', siegeBar(sieges[id], siegeColor(map.countries, sieges[id].besieger)))] : null,
      lens && lens.lens !== 'diplomacy' && v != null ? line(lens.param ?? lens.lens[0].toUpperCase() + lens.lens.slice(1), typeof v === 'number' ? fmt(v, 1) : v) : null] }
  const place = () => { const [x, y] = at, w = el.offsetWidth, t = el.offsetHeight; el.style.left = `${Math.max(4, x + 16 + w > innerWidth ? x - w - 12 : x + 16)}px`; el.style.top = `${Math.max(4, y + 16 + t > innerHeight ? y - t - 12 : y + 16)}px` }
  const hide = () => { key = null; el.hidden = true }
  const show = async (hit, x, y) => { if (!hit) return hide()
    at = [x, y]; const now = hit.battle ? `b${hit.battle}` : hit.armies ? `a${hit.armies[0].position}` : hit.fort ? `f${hit.fort}` : `p${hit.province}`; if (now === key) return place()
    key = now; const f = await load(); if (key !== now) return                                       // the cursor went on meanwhile
    const parts = [hit.battle ? battle(hit.battle) : hit.armies ? [hit.armies.slice(0, 4).map(a => army(a, f)), hit.armies.length > 4 ? h('div', { class: 'muted' }, `and ${hit.armies.length - 4} more armies`) : null] : hit.fort ? fort(hit.fort, f) : land(hit.province, f)].flat(Infinity).filter(Boolean)
    if (!parts.length) return hide()
    el.replaceChildren(...parts); el.hidden = false; place() }
  return { el, show, hide } }
