// ui/minimap.js — a small map of one Country with some of its Regions highlighted, or each Region in a colour of its own (`tint(region)`, named on hover by `label(region, provinceId)`) (the same hex geometry as the game map). Clicking a hex reports its Region. `fill(provinceId)` colours province by province instead; the Regions in `outlined` get a thick border.
// `armies` = [{id, position, men}] are drawn over the map as circles in the Country's colour, those outside its land left out; they take no clicks unless `onArmy(id)` is given, so ticking Regions works through them.
import { h } from './dom.js'
import { geometry, hexPath } from './hexmap.js'
const PICKED = 'rgb(224,110,20)', OTHER = '#c9c4b8'
const NEAR = [[[1, 0], [-1, 0], [0, 1], [0, -1], [-1, 1], [-1, -1]], [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1]]]
/** Strokes the hex sides where `group(provinceId)` changes, in the current line style. A side counts if its own hex has a group and the neighbour's differs; with `inner`, only between two groups. */
export function borders(c, g, hexes, group, { inner = false } = {}) {
  c.beginPath()
  for (const x of hexes) { const own = group(x.id); if (own == null) continue
    const [ax, ay] = g.ctr(x.x, x.y)
    for (const [dx, dy] of NEAR[x.y & 1]) { const other = group(`p:${x.x + dx},${x.y + dy}`); if (other === own || (inner && other == null)) continue
      const [bx, by] = g.ctr(x.x + dx, x.y + dy), mx = (ax + bx) / 2, my = (ay + by) / 2, len = Math.hypot(bx - ax, by - ay), ux = -(by - ay) / len * g.s / 2, uy = (bx - ax) / len * g.s / 2
      c.moveTo(mx - ux, my - uy); c.lineTo(mx + ux, my + uy) } }
  c.stroke() }
/** `map` = the `map` query; `picked` = Set of Region ids; the map is cropped to the Country and fits in `width` x `height` CSS pixels. */
export function minimap(map, country, picked, { width = 240, height = 150, onRegion, tint, label, fill, outlined, armies = [], onArmy } = {}) {
  const hexes = Object.values(map.hexes).map(x => ({ ...x, id: `p:${x.x},${x.y}` })).filter(x => map.provinces[x.id]?.owner === country), canvas = h('canvas', { title: onRegion ? 'Click a Region to tick or untick it' : onArmy ? 'Click an army to open it' : null })
  if (!hexes.length) return canvas
  const g = geometry(map.grid), at = hexes.map(x => g.ctr(x.x, x.y)), xs = at.map(p => p[0]), ys = at.map(p => p[1]), x0 = Math.min(...xs) - g.s, y0 = Math.min(...ys) - g.s, w = Math.max(...xs) + g.s - x0, t = Math.max(...ys) + g.s - y0
  const k = Math.min(width / w, height / t), dpr = globalThis.devicePixelRatio || 1, c = canvas.getContext('2d')
  canvas.width = Math.ceil(w * k * dpr); canvas.height = Math.ceil(t * k * dpr); Object.assign(canvas.style, { width: `${w * k}px`, height: `${t * k}px`, cursor: onRegion || onArmy ? 'pointer' : '' })
  c.setTransform(k * dpr, 0, 0, k * dpr, -x0 * k * dpr, -y0 * k * dpr)
  hexes.forEach((x, i) => { hexPath(c, ...at[i], g.s); c.fillStyle = fill?.(x.id) ?? tint?.(map.regions[x.id]) ?? (picked.has(map.regions[x.id]) ? PICKED : OTHER); c.fill(); c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 0.5 / k; c.stroke() })
  if (outlined?.size) { c.strokeStyle = '#111'; c.lineWidth = 2.5 / k; borders(c, g, hexes, p => (outlined.has(map.regions[p]) ? 'in' : null)) }
  const spots = new Map(); for (const a of armies) { const i = hexes.findIndex(x => x.id === a.position); if (i >= 0) (spots.get(i) ?? spots.set(i, []).get(i)).push(a) }
  const radius = Math.min(g.s * 1.6, Math.max(g.s * .45, 5 / k)); for (const i of spots.keys()) { c.beginPath(); c.arc(...at[i], radius, 0, 7); c.fillStyle = map.countries[country]?.color ?? '#555'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3.5 / k; c.stroke(); c.strokeStyle = '#111'; c.lineWidth = 1 / k; c.stroke() }
  const armiesAt = e => { const r = canvas.getBoundingClientRect(), mx = (e.clientX - r.left) / k + x0, my = (e.clientY - r.top) / k + y0; let best = null, near = (radius + 3 / k) ** 2
    for (const i of spots.keys()) { const d = (at[i][0] - mx) ** 2 + (at[i][1] - my) ** 2; if (d < near) { near = d; best = i } } return best === null ? null : spots.get(best) }
  const hexAt = e => { const r = canvas.getBoundingClientRect(), mx = (e.clientX - r.left) / k + x0, my = (e.clientY - r.top) / k + y0
    let best = -1, near = g.s * g.s; at.forEach(([x, y], i) => { const d = (x - mx) ** 2 + (y - my) ** 2; if (d < near) { near = d; best = i } })
    return best < 0 ? null : hexes[best].id }, regionAt = e => map.regions[hexAt(e)]
  if (onRegion) canvas.onclick = e => { const region = regionAt(e); if (region) onRegion(region) }
  else if (onArmy) canvas.onclick = e => { const here = armiesAt(e); if (here) onArmy(here[0].id) }
  if (label || spots.size) { const plain = canvas.title; canvas.onmousemove = e => { const here = armiesAt(e), p = here || !label ? null : hexAt(e), region = map.regions[p]; canvas.title = here ? here.map(a => `Army ${a.id}: ${Math.round(a.men)} men`).join('\n') : label ? (region ? label(region, p) : '') : plain } }
  return canvas }
