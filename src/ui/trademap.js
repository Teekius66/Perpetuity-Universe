// ui/trademap.js — the map of the Trade tab: land coloured by trade zone, Country borders as thick lines, and an arrow for every net flow of goods, red where the goods leave and green where they arrive.
import { h } from './dom.js'
import { geometry, hexPath, SURFACE } from './hexmap.js'
import { borders } from './minimap.js'
import { fit, limits, toMap, zoomAt, panBy } from './mapview.js'
const RED = '#c0392b', GREEN = '#1f8a4c'
/** The view that shows the Country's own land with a margin, as large as it fits in the viewport `v`. */
export function empireView(g, v, points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]), pad = 1.5 * g.s, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad
  return points.length ? fit({ scale: Math.min(v.w / (x1 - x0), v.h / (y1 - y0)), cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }, g, v) : fit(null, g, v) }

/** `map` = the `map` query; `trade` = `tradeRoutes` ({zones, arrows}); `size(arrow)` = how much it carries; `label(arrow)`, `place(provinceId, zone)` = hover texts. It opens on the Country's own land and can be zoomed out to the
 *  whole world; `store[country]` keeps the view between redraws of the page.
 *  `highlight(test)` of the element enlarges the arrows that pass `test(arrow)` and fades the others; `null` ends it. */
export function tradeMap(map, country, trade, { width = 600, height = 500, size, label, place, store = {} }) {
  const g = geometry(map.grid), hexes = Object.values(map.hexes).map(x => { const [mx, my] = g.ctr(x.x, x.y); return { ...x, id: `p:${x.x},${x.y}`, mx, my } }), at = id => { const [x, y] = id.slice(2).split(',').map(Number); return g.ctr(x, y) }, canvas = h('canvas')
  const zoneOf = {}; for (const [z, v] of Object.entries(trade.zones)) for (const p of v.provinces) zoneOf[p] = z
  const tint = Object.fromEntries(Object.keys(trade.zones).sort().map((z, i) => [z, `hsl(${(i * 137.5) % 360} 55% 55%)`]))      // far apart in hue, so that neighbours can be told apart
  const land = x => x.surface === 'land', dry = new Set(hexes.filter(land).map(x => x.id)), v = { w: Math.round(width), h: Math.round(height) }, dpr = globalThis.devicePixelRatio || 1, c = canvas.getContext('2d')
  const home = empireView(g, v, hexes.filter(x => map.provinces[x.id]?.owner === country).map(x => [x.mx, x.my])), view = () => fit(store[country] ?? home, g, v)
  canvas.width = Math.ceil(v.w * dpr); canvas.height = Math.ceil(v.h * dpr); Object.assign(canvas.style, { width: `${v.w}px`, height: `${v.h}px`, touchAction: 'none', cursor: 'grab' })
  /** Where an arrow starts or ends: the hub of a zone, or the middle of a Country's part of a zone (its province nearest to the centre of them all). */
  const spot = (a, end) => { if (a.kind === 'zone') return at(end)
    const ps = trade.zones[a.zone].provinces.filter(p => dry.has(p) && map.provinces[p]?.owner === end).map(at); if (!ps.length) return null
    const mx = ps.reduce((s, p) => s + p[0], 0) / ps.length, my = ps.reduce((s, p) => s + p[1], 0) / ps.length, far = p => (p[0] - mx) ** 2 + (p[1] - my) ** 2; return ps.reduce((b, p) => (far(p) < far(b) ? p : b)) }
  const max = Math.max(0, ...trade.arrows.map(size)), drawn = [...trade.arrows].sort((p, q) => size(p) - size(q)).map(a => ({ a, A: spot(a, a.from), B: spot(a, a.to) })).filter(({ A, B }) => A && B && (A[0] !== B[0] || A[1] !== B[1]))
  const arrow = ({ a, A, B }, big, k) => { const len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uy = (B[1] - A[1]) / len, width = 1.5 + 4.5 * Math.sqrt(size(a) / max), lw = (big ? Math.max(7, 2 * width) : width) / k, tip = Math.min(3 * lw, len / 2), ex = B[0] - ux * tip, ey = B[1] - uy * tip, grad = c.createLinearGradient(...A, ...B), edge = big ? '#111' : 'rgba(255,255,255,.85)'
    grad.addColorStop(0, RED); grad.addColorStop(1, GREEN); c.lineCap = 'butt'
    const line = (style, more) => { c.strokeStyle = style; c.lineWidth = lw + more; c.setLineDash(a.kind === 'country' ? [3 * lw, 2 * lw] : []); c.beginPath(); c.moveTo(...A); c.lineTo(ex, ey); c.stroke(); c.setLineDash([]) }
    line(edge, (big ? 4 : 2) / k); line(grad, 0)
    c.beginPath(); c.moveTo(...B); c.lineTo(ex - uy * tip * 0.6, ey + ux * tip * 0.6); c.lineTo(ex + uy * tip * 0.6, ey - ux * tip * 0.6); c.closePath(); c.fillStyle = GREEN; c.fill(); c.strokeStyle = edge; c.lineWidth = (big ? 2 : 1) / k; c.stroke() }
  const base = document.createElement('canvas'), b = base.getContext('2d'); base.width = canvas.width; base.height = canvas.height      // the map without arrows, kept so that a highlight only redraws the arrows
  const place2 = (x, { scale, cx, cy }) => { const k = scale * dpr; x.setTransform(k, 0, 0, k, canvas.width / 2 - cx * k, canvas.height / 2 - cy * k) }
  const ground = now => { const k = now.scale, [x0, y0] = toMap(now, v, 0, 0), [x1, y1] = toMap(now, v, v.w, v.h), m = 2 * g.s, seen = hexes.filter(x => x.mx > x0 - m && x.mx < x1 + m && x.my > y0 - m && x.my < y1 + m)
    b.setTransform(1, 0, 0, 1, 0, 0); b.globalAlpha = 1; b.clearRect(0, 0, base.width, base.height); place2(b, now)
    for (const x of seen) { hexPath(b, x.mx, x.my, g.s); b.globalAlpha = 1; b.fillStyle = land(x) ? '#ddd8cc' : SURFACE[x.surface]; b.fill(); if (land(x) && zoneOf[x.id]) { b.globalAlpha = 0.55; b.fillStyle = tint[zoneOf[x.id]]; b.fill() } }
    b.globalAlpha = 1; b.lineCap = 'round'
    b.strokeStyle = 'rgba(0,0,0,.45)'; b.lineWidth = 1 / k; borders(b, g, seen, p => (dry.has(p) ? zoneOf[p] : null), { inner: true })
    b.strokeStyle = '#111'; b.lineWidth = 4 / k; borders(b, g, seen, p => (dry.has(p) ? map.provinces[p]?.owner : null), { inner: true }) }
  let test = null, frame = 0, stale = true
  const paint = () => { frame = 0; const now = view(), hit = test ? drawn.filter(d => test(d.a)) : []; if (stale) { ground(now); stale = false }
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.clearRect(0, 0, canvas.width, canvas.height); c.drawImage(base, 0, 0); place2(c, now)
    c.globalAlpha = hit.length ? 0.25 : 1; for (const d of drawn) if (!hit.includes(d)) arrow(d, false, now.scale)
    c.globalAlpha = 1; for (const d of hit) arrow(d, true, now.scale) }
  const move = next => { if (next) store[country] = next; else delete store[country]; stale = true; frame ||= requestAnimationFrame(paint) }
  const spotOf = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * v.w / r.width, (e.clientY - r.top) * v.h / r.height] }, zoom = (factor, x = v.w / 2, y = v.h / 2) => move(zoomAt(view(), g, v, factor, x, y))
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.0015), ...spotOf(e)) }, { passive: false })
  const held = new Map()
  canvas.addEventListener('pointerdown', e => { if (e.button) return; held.set(e.pointerId, spotOf(e)); canvas.setPointerCapture(e.pointerId) })
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, e => held.delete(e.pointerId))
  canvas.addEventListener('pointermove', e => { const [px, py] = spotOf(e), was = held.get(e.pointerId)
    if (was) { const other = [...held].find(([id]) => id !== e.pointerId)?.[1], far = p => Math.hypot(p[0] - other[0], p[1] - other[1]); held.set(e.pointerId, [px, py])
      return other ? zoom(far([px, py]) / (far(was) || 1), (px + other[0]) / 2, (py + other[1]) / 2) : move(panBy(view(), g, v, px - was[0], py - was[1])) }
    const now = view(), [mx, my] = toMap(now, v, px, py); let hit = null, best = 6 / now.scale
    for (const { a, A, B } of drawn) { const dx = B[0] - A[0], dy = B[1] - A[1], s = Math.max(0, Math.min(1, ((mx - A[0]) * dx + (my - A[1]) * dy) / (dx * dx + dy * dy))), d = Math.hypot(A[0] + s * dx - mx, A[1] + s * dy - my); if (d < best) { best = d; hit = a } }
    if (hit) { canvas.title = label(hit); return }
    let hex = null, close = g.s; for (const x of hexes) { const d = Math.hypot(x.mx - mx, x.my - my); if (d < close) { close = d; hex = x } }
    canvas.title = hex && land(hex) ? place(hex.id, zoneOf[hex.id] ?? null) : '' })
  paint()
  const btn = (text, title, fn) => h('button', { title, onclick: fn }, text)
  const box = h('div', null, h('div', { class: 'row' }, btn('+', 'Zoom in', () => zoom(1.5)), btn('−', 'Zoom out', () => zoom(1 / 1.5)), btn('Empire', 'Your own land', () => move(null)), btn('Whole world', 'The whole map', () => move({ scale: limits(g, v).min, cx: g.W / 2, cy: g.H / 2 }))), canvas)
  box.highlight = f => { test = f; frame ||= requestAnimationFrame(paint) }
  return box }
