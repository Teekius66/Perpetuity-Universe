// ui/mapview.js — zoom and pan of the map viewport, as pure maths (tested in Node). Spec: ui__spec.md, Grid (rendering).
// A view is {scale, cx, cy}: screen pixels per map unit and the map point at the middle of the viewport. null = bird view.
// g = hexmap geometry, v = viewport {w, h} in CSS pixels.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

/** Zoomed all the way out the whole map fits; all the way in one hex fills the viewport. */
export function limits(g, v) { const min = Math.min(v.w / g.W, v.h / g.H); return { min, max: Math.max(min, Math.min(v.w / g.w, v.h / (2 * g.s))) } }
/** Scale within the limits; an axis on which the map fits is centred, otherwise the edge of the viewport stays on the map. */
export function fit(view, g, v) {
  const { min, max } = limits(g, v), scale = clamp(view?.scale ?? min, min, max)
  const axis = (c, size, px) => (size * scale <= px ? size / 2 : clamp(c ?? size / 2, px / 2 / scale, size - px / 2 / scale))
  return { scale, cx: axis(view?.cx, g.W, v.w), cy: axis(view?.cy, g.H, v.h) }
}
export const toMap = (view, v, x, y) => [view.cx + (x - v.w / 2) / view.scale, view.cy + (y - v.h / 2) / view.scale]
/** Zoom by `factor`, keeping the map point under the screen point (x, y) where it is (as far as the edges allow). */
export function zoomAt(view, g, v, factor, x, y) {
  const a = fit(view, g, v), [mx, my] = toMap(a, v, x, y), { min, max } = limits(g, v), scale = clamp(a.scale * factor, min, max)
  return fit({ scale, cx: mx - (x - v.w / 2) / scale, cy: my - (y - v.h / 2) / scale }, g, v)
}
export const panBy = (view, g, v, dx, dy) => fit({ scale: view.scale, cx: view.cx - dx / view.scale, cy: view.cy - dy / view.scale }, g, v)
export function nearestHex(g, hexes, mx, my) {
  let best = null, bd = Infinity
  for (const h of hexes) { const [cx, cy] = g.ctr(h.x, h.y), d = (cx - mx) ** 2 + (cy - my) ** 2; if (d < bd) { bd = d; best = h } }
  return bd <= g.s * g.s ? best : null
}
/** The view that shows the hexes `points` ([x, y] pairs) in the middle, with room around them and never closer than `span` hexes across. */
export function focusOn(g, v, points, span = 14) {
  const xs = points.map(([x, y]) => g.ctr(x, y)[0]), ys = points.map(([x, y]) => g.ctr(x, y)[1]), lo = [Math.min(...xs), Math.min(...ys)], hi = [Math.max(...xs), Math.max(...ys)], room = 3 * g.w
  const scale = Math.min(v.w / (hi[0] - lo[0] + 2 * room), v.h / (hi[1] - lo[1] + 2 * room), v.w / (span * g.w))
  return fit({ scale, cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2 }, g, v) }
/** How large map symbols are drawn, in map units, at a scale: lines and fortresses (`line`), army markers (`army`). */
export const symbolSize = scale => { const line = Math.min(1, 2 / scale); return { line, army: 7 * Math.max(line, Math.min(1, 4 / scale)) } }
/** Where the mark of a battle stands: the upper right of its province, clear of the armies in the middle. */
export const battleSpot = (g, id) => { const [x, y] = g.ctr(...id.slice(2).split(',').map(Number)); return [x + g.s * .5, y - g.s * .5] }
export const battleSize = (g, scale) => Math.max(g.s * .34, 1.15 * symbolSize(scale).army)
/** What stands under the map point (mx, my): {armies} at a marker, else {fort} (the border [a, b]), else {province}, else null.
 *  {battle: province} comes before all of them, at the mark of a battle (`battles` = the provinces that have one).
 *  `armies` = [{position}], `forts` = [[a, b]]; the nearest symbol wins, a marker reaches 3 screen pixels past its edge. */
export function hitAt(g, scale, hexes, armies, forts, mx, my, battles = []) {
  const { line, army } = symbolSize(scale), slack = 3 / scale, spot = id => g.ctr(...id.slice(2).split(',').map(Number)), far = ([x, y]) => Math.hypot(x - mx, y - my)
  const fought = battles.find(p => far(battleSpot(g, p)) <= battleSize(g, scale)); if (fought) return { battle: fought }
  let best = null, bd = Infinity
  for (const position of new Set(armies.map(a => a.position))) { const d = far(spot(position)); if (d <= army + slack && d < bd) { bd = d; best = { armies: armies.filter(a => a.position === position) } } }
  for (const [a, b] of forts) { const A = spot(a), B = spot(b), d = far([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]); if (d <= 9 * line + slack && d < bd) { bd = d; best = { fort: [a, b] } } }
  if (best) return best
  const hex = nearestHex(g, hexes, mx, my); return hex ? { province: `p:${hex.x},${hex.y}` } : null }
