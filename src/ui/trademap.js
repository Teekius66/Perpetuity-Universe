// ui/trademap.js — the map of the Trade tab: land coloured by trade zone, Country borders as thick lines, and an arrow for every net flow of goods, red where the goods leave and green where they arrive.
import { h } from './dom.js'
import { geometry, hexPath, SURFACE } from './hexmap.js'
import { borders } from './minimap.js'
const RED = '#c0392b', GREEN = '#1f8a4c'
/** `map` = the `map` query; `trade` = `tradeRoutes` ({zones, arrows}); `size(arrow)` = how much it carries; `label(arrow)`, `place(provinceId, zone)` = hover texts. Cropped to the Country, its zones and the zones it trades with.
 *  `canvas.highlight(test)` enlarges the arrows that pass `test(arrow)` and fades the others; `null` ends it. */
export function tradeMap(map, country, trade, { width = 600, height = 500, size, label, place }) {
  const hexes = Object.values(map.hexes).map(x => ({ ...x, id: `p:${x.x},${x.y}` })), at = id => { const [x, y] = id.slice(2).split(',').map(Number); return g.ctr(x, y) }, g = geometry(map.grid), canvas = h('canvas')
  const zoneOf = {}; for (const [z, v] of Object.entries(trade.zones)) for (const p of v.provinces) zoneOf[p] = z
  const tint = Object.fromEntries(Object.keys(trade.zones).sort().map((z, i) => [z, `hsl(${(i * 137.5) % 360} 55% 55%)`]))      // far apart in hue, so that neighbours can be told apart
  const land = x => x.surface === 'land', dry = new Set(hexes.filter(land).map(x => x.id)), used = new Set(trade.arrows.flatMap(a => (a.kind === 'zone' ? [a.from, a.to] : [a.zone])))
  for (const [z, v] of Object.entries(trade.zones)) if (v.owner === country || v.countries.includes(country)) used.add(z)
  const near = hexes.filter(x => land(x) && (used.has(zoneOf[x.id]) || map.provinces[x.id]?.owner === country)); if (!near.length) return canvas
  const pts = near.map(x => g.ctr(x.x, x.y)), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 1.5 * g.s, x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad, w = Math.max(...xs) + pad - x0, t = Math.max(...ys) + pad - y0
  const k = Math.min(width / w, height / t), dpr = globalThis.devicePixelRatio || 1, c = canvas.getContext('2d')
  canvas.width = Math.ceil(w * k * dpr); canvas.height = Math.ceil(t * k * dpr); Object.assign(canvas.style, { width: `${w * k}px`, height: 'auto' }); c.setTransform(k * dpr, 0, 0, k * dpr, -x0 * k * dpr, -y0 * k * dpr)
  for (const x of hexes) { hexPath(c, ...g.ctr(x.x, x.y), g.s); c.globalAlpha = 1; c.fillStyle = land(x) ? '#ddd8cc' : SURFACE[x.surface]; c.fill(); if (land(x) && zoneOf[x.id]) { c.globalAlpha = 0.55; c.fillStyle = tint[zoneOf[x.id]]; c.fill() } }
  c.globalAlpha = 1; c.lineCap = 'round'
  c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 1 / k; borders(c, g, hexes, p => (dry.has(p) ? zoneOf[p] : null), { inner: true })
  c.strokeStyle = '#111'; c.lineWidth = 4 / k; borders(c, g, hexes, p => (dry.has(p) ? map.provinces[p]?.owner : null), { inner: true })
  /** Where an arrow starts or ends: the hub of a zone, or the middle of a Country's part of a zone (its province nearest to the centre of them all). */
  const spot = (a, end) => { if (a.kind === 'zone') return at(end)
    const ps = trade.zones[a.zone].provinces.filter(p => dry.has(p) && map.provinces[p]?.owner === end).map(at); if (!ps.length) return null
    const mx = ps.reduce((s, p) => s + p[0], 0) / ps.length, my = ps.reduce((s, p) => s + p[1], 0) / ps.length, far = p => (p[0] - mx) ** 2 + (p[1] - my) ** 2; return ps.reduce((b, p) => (far(p) < far(b) ? p : b)) }
  const max = Math.max(0, ...trade.arrows.map(size)), drawn = [...trade.arrows].sort((p, q) => size(p) - size(q)).map(a => ({ a, A: spot(a, a.from), B: spot(a, a.to) })).filter(({ A, B }) => A && B && (A[0] !== B[0] || A[1] !== B[1]))
  const arrow = ({ a, A, B }, big) => { const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uy = (B[1] - A[1]) / len, width = 1.5 + 4.5 * Math.sqrt(size(a) / max), lw = (big ? Math.max(7, 2 * width) : width) / k, tip = Math.min(3 * lw, len / 2), ex = B[0] - ux * tip, ey = B[1] - uy * tip, grad = c.createLinearGradient(...A, ...B), edge = big ? '#111' : 'rgba(255,255,255,.85)'
    grad.addColorStop(0, RED); grad.addColorStop(1, GREEN); c.lineCap = 'butt'
    const line = (style, more) => { c.strokeStyle = style; c.lineWidth = lw + more; c.setLineDash(a.kind === 'country' ? [3 * lw, 2 * lw] : []); c.beginPath(); c.moveTo(...A); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]) }
    line(edge, (big ? 4 : 2) / k); line(grad, 0)
    c.beginPath(); c.moveTo(...B); c.lineTo(ex - uy * tip * 0.6, ey + ux * tip * 0.6); c.lineTo(ex + uy * tip * 0.6, ey - ux * tip * 0.6); c.closePath(); c.fillStyle = GREEN; c.fill(); c.strokeStyle = edge; c.lineWidth = (big ? 2 : 1) / k; c.stroke() }
  const base = document.createElement('canvas'); base.width = canvas.width; base.height = canvas.height; base.getContext('2d').drawImage(canvas, 0, 0)      // the map without arrows, kept so that a highlight only redraws the arrows
  canvas.highlight = test => { const hit = test ? drawn.filter(d => test(d.a)) : []
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(base, 0, 0); c.restore()
    c.globalAlpha = hit.length ? 0.25 : 1; for (const d of drawn) if (!hit.includes(d)) arrow(d, false)
    c.globalAlpha = 1; for (const d of hit) arrow(d, true) }
  canvas.highlight(null)
  canvas.onmousemove = e => { const r = canvas.getBoundingClientRect(), f = r.width / w, mx = (e.clientX - r.left) / f + x0, my = (e.clientY - r.top) / f + y0; let hit = null, best = 6 / f
    for (const { a, A, B } of drawn) { const dx = B[0] - A[0], dy = B[1] - A[1], s = Math.max(0, Math.min(1, ((mx - A[0]) * dx + (my - A[1]) * dy) / (dx * dx + dy * dy))), d = Math.hypot(A[0] + s * dx - mx, A[1] + s * dy - my); if (d < best) { best = d; hit = a } }
    if (hit) { canvas.title = label(hit); return }
    let hex = null, close = g.s; for (const x of hexes) { const [hx, hy] = g.ctr(x.x, x.y), d = Math.hypot(hx - mx, hy - my); if (d < close) { close = d; hex = x } }
    canvas.title = hex && land(hex) ? place(hex.id, zoneOf[hex.id] ?? null) : '' }
  return canvas }
