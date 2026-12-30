// ui/battleReport.js — the detailed report of one battle (ui__kb: Battle report screen): the detachments as squares on the field, a slider through the phases, and their figures in each. Opened from the crossed swords on the map and from the battle's message.
import { h, svg, table, badge, fmt } from './dom.js'
import { namer } from '../client/negotiationScreen.js'
import { battlePositions, troopSpots, PHASES } from '../client/battleField.js'
const W = 860, H = 480, count = x => Math.round(x).toLocaleString('en'), pct = x => `${Math.round(x * 100)}%`, OLD = { aggressive: 'seek_battle', defensive: 'hold' }, words = s => String(s ?? '').replaceAll('_', ' '), title = s => s[0].toUpperCase() + s.slice(1)

/** The battles of the turn that has just passed; the map marks them for one turn. */
export const latestBattles = app => { const turn = app.client.snapshotMeta().turn; return (app.ui.report?.battles ?? []).filter(b => b.battle.turn === turn - 1) }

/** `battles` = one report or several of the same place, then with a choice between them. */
export function openBattleReport(app, battles, at = 0) {
  const list = [battles].flat(), b = list[at], { province, turn, sides } = b.battle, N = namer(app.client.state), F = b.field, host = document.getElementById('modal'), close = () => host.replaceChildren()
  const color = s => app.client.state.countries[sides[s]]?.color ?? '#777', side = s => `${N(sides[s])} (${s === 'A' ? 'attacker' : 'defender'})`
  const region = app.client.state.world.regionSnapshot?.assignment?.[province]
  const head = [h('h3', null, `Battle at ${province}${region ? `, ${region}` : ''}, turn ${turn}`),
    list.length > 1 ? h('div', { class: 'row' }, list.map((x, i) => h('button', { class: i === at ? 'primary' : '', onclick: () => openBattleReport(app, list, i) }, `${N(x.battle.sides.A)} against ${N(x.battle.sides.B)}`))) : null,
    h('p', null, h('b', null, `${N(sides[b.winner])} won. `), `Losses: ${side('A')} ${count(b.total_casualties_A)} men, ${side('B')} ${count(b.total_casualties_B)} men.`)]
  const body = F?.phases?.some(p => p.A.length && p.B.length) ? field() : [h('p', { class: 'muted' }, 'One side had no troops left to fight, so there is nothing to show phase by phase.')]
  host.replaceChildren(h('div', { class: 'sheet neg battle-sheet', id: 'battleReport' }, head, body, h('div', { class: 'neg-foot row' }, h('button', { id: 'battle-close', onclick: close }, 'Close'))))

  function field() {
    const box = { w: W, h: H, top: 24, foot: 34 }, places = battlePositions(b), most = Math.max(1, ...F.phases[0].A.concat(F.phases[0].B).flatMap(x => x.parts).map(x => x.men)), size = men => (men < 1 ? 10 : 16 + 18 * Math.sqrt(men / most)), arrows = svg('g'), marks = new Map(), groups = new Map(), frames = svg('g'), squares = svg('g')
    for (const s of ['A', 'B']) for (const x of F[s]) { const frame = svg('rect', { class: 'bt-frame', rx: 6 }), label = svg('text', { class: 'bt-side', 'text-anchor': 'middle' }, title(x.d)), all = svg('title'); groups.set(s + x.d, { frame, label, all }); frames.append(svg('g', { class: 'bt-group', 'data-group': `${s}:${x.d}` }, all, frame, label))
      for (const pool of Object.keys(x.pools)) { const box = svg('rect', { fill: color(s), stroke: '#fff', 'stroke-width': 2, rx: 3, ...(x.missed ? { 'stroke-dasharray': '4 3', 'fill-opacity': .45 } : {}) }), men = svg('text', { class: 'bt-men', 'text-anchor': 'middle', 'dominant-baseline': 'central' }), name = svg('text', { class: 'bt-name', 'text-anchor': 'middle' }, pool), back = svg('rect', { class: 'bt-back', height: 4 }), fill = svg('rect', { class: 'bt-fill', height: 4 }), tip = svg('title'), g = svg('g', { class: 'bt-unit', 'data-unit': `${s}:${x.d}:${pool}` }, tip, box, men, name, back, fill)
        marks.set(`${s}${x.d}|${pool}`, { g, box, men, name, back, fill, tip }); squares.append(g) } }
    const line = h('p', { id: 'battle-phase' }), rows = h('div', { id: 'battle-rows' }), range = h('input', { type: 'range', id: 'battle-slider', min: 0, max: F.phases.length - 1, step: 1, value: 0, 'aria-label': 'Phase of the battle' }), stops = F.phases.map((p, i) => h('button', { class: 'tab', onclick: () => show(i) }, PHASES[p.step]))
    const set = (el, o) => { for (const [k, v] of Object.entries(o)) el.setAttribute(k, v) }
    const show = i => { const p = F.phases[i], r = b.rounds.find(x => x.step === p.step), spots = Object.fromEntries(['A', 'B'].flatMap(s => F[s].map(x => [s + x.d, troopSpots(places[i][s][x.d], Object.keys(x.pools), s, box)])))
      range.value = i; stops.forEach((e, k) => { e.className = k === i ? 'tab on' : 'tab' })
      const list = ['A', 'B'].flatMap(s => F[s].flatMap(x => { const now = p[s].find(y => y.d === x.d), [fx, fy, fw, fh] = spots[s + x.d].frame, g = groups.get(s + x.d)
        set(g.frame, { x: fx, y: fy, width: fw, height: fh }); set(g.label, { x: fx + fw / 2, y: fy + 11 }); g.all.textContent = `${title(x.d)} of ${N(sides[s])}: ${count(now.men)} men, cohesion ${pct(now.cohesion)}, tactic ${words(OLD[x.tactic] ?? x.tactic)}`
        return now.parts.map(y => ({ s, d: x.d, tactic: x.tactic, missed: x.missed, start: x.pools[y.pool], ...y })) }))
      for (const x of list) { const m = marks.get(`${x.s}${x.d}|${x.pool}`), z = size(x.men), [cx, cy] = spots[x.s + x.d].at[x.pool]; m.g.style.transform = `translate(${cx}px, ${cy}px)`
        set(m.box, { x: -z / 2, y: -z / 2 - 6, width: z, height: z }); set(m.men, { y: -6 }); m.men.textContent = count(x.men); set(m.name, { y: 26 }); set(m.back, { x: -17, y: 12, width: 34 }); set(m.fill, { x: -17, y: 12, width: 34 * Math.max(0, Math.min(1, x.cohesion)) })
        m.tip.textContent = `${x.pool}, ${title(x.d)} of ${N(sides[x.s])}: ${count(x.men)} men, cohesion ${pct(x.cohesion)}, tactic ${words(OLD[x.tactic] ?? x.tactic)}` }
      arrows.replaceChildren(...list.filter(x => x.foe && x.dealt >= 0.5).map(x => { const [ax, ay] = spots[x.s + x.d].at[x.pool], [bx, by] = spots[(x.s === 'A' ? 'B' : 'A') + x.foe.d].at[x.foe.pool], up = x.s === 'A' ? -10 : -2, dir = x.s === 'A' ? -1 : 1, tx = bx + dir * 21
        return svg('g', { stroke: color(x.s), fill: 'none', 'stroke-width': 2.5 }, svg('path', { d: `M${ax} ${ay + up}L${tx} ${by + up}` }), svg('path', { d: `M${tx + dir * 7} ${by + up - 5}L${tx} ${by + up}L${tx + dir * 7} ${by + up + 5}` })) }))
      line.textContent = p.step === 'deployment' ? 'The armies as they met. The gaps inside an army are its real spread; a detachment too far behind misses the battle.' : `${title(r?.actions ?? '')}. Losses in this phase: ${N(sides.A)} ${count(r?.casualties_A ?? 0)}, ${N(sides.B)} ${count(r?.casualties_B ?? 0)}.`
      rows.replaceChildren(table([{ key: 's', label: 'side', render: x => N(sides[x.s]) }, { key: 'd', label: 'detachment', render: x => title(x.d) }, { key: 'pool', label: 'troops at the start', render: x => `${x.pool} ${count(x.start)}` },
        { key: 'men', label: 'men', num: true, render: x => count(x.men) }, { key: 'cohesion', label: 'cohesion', num: true, render: x => pct(x.cohesion) }, { key: 'strength', label: 'strength', num: true, render: x => count(x.strength) }, { key: 'dealt', label: 'damage delivered', num: true, render: x => (x.dealt > 0 ? `${fmt(x.dealt, 1)} men` : '\u2014') }, { key: 'lost', label: 'men lost', num: true, render: x => (x.lost > 0 ? fmt(x.lost, 1) : '\u2014') },
        { key: 'tactic', label: 'tactic', render: x => words(OLD[x.tactic] ?? x.tactic) }, { key: 'stance', label: 'stance', render: x => words(x.stance) }, { key: 'note', label: '', render: x => (x.missed ? badge('missed the battle', 'warn') : x.charge ? badge('charged', 'ok') : '') }], list, { id: 'battle', page: 30 })) }
    range.oninput = () => show(+range.value)
    const pic = svg('svg', { id: 'battle-field', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Detachments on the field' }, svg('line', { x1: W / 2, x2: W / 2, y1: 0, y2: H, class: 'bt-mid' }), svg('text', { x: 8, y: H - 8, class: 'bt-side' }, side('A')), svg('text', { x: W - 8, y: H - 8, class: 'bt-side', 'text-anchor': 'end' }, side('B')), frames, arrows, squares)
    show(0)
    return [pic, h('div', { class: 'battle-time' }, range, h('div', { class: 'tabs' }, stops)), line, rows, h('p', { class: 'muted' }, 'Each frame is a detachment, each square one type of troops in it, its size their men, the bar under it their cohesion. An arrow points at the enemy it hit hardest. Between the phases the places are drawn from who fought whom.')] } }
