// ui/fortMap.js — the borders of one province for building a fortress (ui__kb, Building a fortress): the province in the middle, its neighbours around it, terrain tinted with the owner's colour, rivers and standing fortresses. A click on a neighbour picks or drops the border toward it.
import { h } from './dom.js'
import { TERRAIN, SURFACE, geometry, hexPath } from './hexmap.js'
import { bordersTouch, fortsOf, fortHome, fortController } from '../modules/war/forts.js'
import { neighborIds } from '../modules/worldmap/hex.js'
const same = ([a, b], [c, d]) => (a === c && b === d) || (a === d && b === c)

/** What a click on the neighbour `to` of `at` does to the picked `edges`: {edges} after it, or {reason} why the border can not be picked. `adjacent(a, b)`: do two provinces touch. */
export function toggleBorder(map, edges, at, to, adjacent) {
  const e = [at, to]; if (edges.some(x => same(x, e))) return { edges: edges.filter(x => !same(x, e)) }
  if (!map.provinces[to] || map.provinces[to].terrain === 'Sea') return { reason: 'No land border on this side' }
  if (edges.length && !edges.some(x => bordersTouch(x, e, adjacent))) return { reason: 'The borders must join end to end' }
  return { edges: [...edges, e] } }

/** `vals.a` = the province, `vals.edges` = the picked borders, changed in place; `me` = the Country that builds; `nameOf(country)`; `onChange()` after every pick. */
export function fortMap(map, vals, me, nameOf, onChange) {
  const box = h('div', { class: 'fort-map' }), { grid } = map, near = id => neighborIds(id, grid.w, grid.h).filter(p => map.provinces[p]), adjacent = (a, b) => near(a).includes(b)
  const draw = () => { const at = vals.a, edges = (vals.edges ??= [])
    if (!map.provinces[at]) return box.replaceChildren(h('p', { class: 'muted' }, 'Right-click a province of yours on the map to build a fortress there.'))
    const ids = [at, ...near(at)], g = geometry(grid, 46), spot = id => g.ctr(...id.slice(2).split(',').map(Number)), [cx, cy] = spot(at), W = g.w * 3 + 12, H = g.s * 5 + 12, dpr = globalThis.devicePixelRatio || 1
    const canvas = h('canvas', { 'aria-label': `Borders of ${at}` }), c = canvas.getContext('2d'), tip = h('div', { class: 'fort-tip', hidden: true })
    canvas.width = Math.ceil(W * dpr); canvas.height = Math.ceil(H * dpr); Object.assign(canvas.style, { width: `${W}px`, height: `${H}px`, cursor: 'pointer' }); c.setTransform(dpr, 0, 0, dpr, (W / 2 - cx) * dpr, (H / 2 - cy) * dpr)
    for (const id of ids) { const p = map.provinces[id], [x, y] = spot(id), water = p.terrain === 'Sea'
      hexPath(c, x, y, g.s); c.fillStyle = water ? SURFACE[p.waterBody === 'lake' ? 'lake' : 'sea'] : TERRAIN[p.terrain]; c.fill()
      if (!water && p.owner) { c.save(); c.globalAlpha = .4; c.fillStyle = map.countries[p.owner]?.color ?? '#999'; c.fill(); c.restore() }
      c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1; c.stroke() }
    /** A line along the border of two provinces, moved `off` pixels toward the second. */
    const side = (a, b, color, width, { dash = [], off = 0 } = {}) => { const [ax, ay] = spot(a), [bx, by] = spot(b), len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, mx = (ax + bx) / 2 + ux * off, my = (ay + by) / 2 + uy * off, r = g.s / 2
      c.beginPath(); c.moveTo(mx + uy * r, my - ux * r); c.lineTo(mx - uy * r, my + ux * r); c.strokeStyle = color; c.lineWidth = width; c.setLineDash(dash); c.lineCap = dash.length ? 'butt' : 'round'; c.stroke(); c.setLineDash([]) }
    const shown = Object.values(map.edges).filter(e => ids.includes(e.a) && ids.includes(e.b))
    for (const e of shown) if (e.type === 'river') side(e.a, e.b, '#1d5fa8', 7)
    for (const e of shown) for (const f of fortsOf(e)) { const home = fortHome(f, map.provinces), other = home === e.a ? e.b : e.a; side(home, other, map.countries[fortController(f, map.provinces, map.occupations)]?.color ?? '#000', 5, { off: -6, dash: f.reduced ? [6, 5] : [] }) }
    for (const [a, b] of edges) if (ids.includes(a) && ids.includes(b)) { side(a, b, '#111', 11); side(a, b, '#ffd000', 7) }
    const hexAt = e => { const r = canvas.getBoundingClientRect(), x = e.clientX - r.left + cx - W / 2, y = e.clientY - r.top + cy - H / 2, d = id => Math.hypot(spot(id)[0] - x, spot(id)[1] - y), best = ids.reduce((a, b) => (d(b) < d(a) ? b : a)); return d(best) <= g.s ? best : null }
    canvas.onmousemove = e => { const id = hexAt(e), p = id && map.provinces[id]; tip.hidden = !p; if (!p) return
      const place = p.terrain === 'Sea' ? (p.waterBody === 'lake' ? 'Lake' : 'Sea') : p.owner ? `${nameOf(p.owner)}, ${p.terrain}` : `Unclaimed land, ${p.terrain}`, river = id !== at && shown.some(x => x.type === 'river' && same([x.a, x.b], [at, id])), no = id === at ? null : toggleBorder(map, edges, at, id, adjacent).reason
      tip.replaceChildren(h('div', null, h('b', null, place)), river ? h('div', null, 'River on this border') : '', no ? h('div', { class: 'muted' }, no) : ''); const r = box.getBoundingClientRect(); Object.assign(tip.style, { left: `${e.clientX - r.left + 14}px`, top: `${e.clientY - r.top + 14}px` }) }
    canvas.onmouseleave = () => { tip.hidden = true }
    canvas.onclick = e => { const id = hexAt(e); if (!id || id === at) return; const r = toggleBorder(map, edges, at, id, adjacent); if (r.edges) { vals.edges = r.edges; draw(); onChange() } }
    // a line of borders goes on in the next province of one's own that has a border touching it
    const onward = edges.length ? near(at).filter(q => map.provinces[q].owner === me && map.provinces[q].terrain !== 'Sea' && near(q).some(t => t !== at && map.provinces[t].terrain !== 'Sea' && !edges.some(x => same(x, [q, t])) && edges.some(x => bordersTouch(x, [q, t], adjacent)))) : []
    const go = to => ev => { ev.preventDefault(); vals.a = to; draw() }
    box.replaceChildren(canvas, tip, h('div', { class: 'row' }, edges.length ? [edges.map(e => h('span', { class: 'chip' }, `${e[0]} / ${e[1]}`)), h('button', { onclick: ev => { ev.preventDefault(); vals.edges = []; draw(); onChange() } }, 'Clear')] : h('span', { class: 'muted' }, 'No border picked.')),
      onward.length ? h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Continue the line in'), onward.map(q => h('button', { onclick: go(q) }, q))) : '') }
  draw(); return box }
