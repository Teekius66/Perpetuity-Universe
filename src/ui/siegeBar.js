// ui/siegeBar.js — how far a siege has come (ui__kb: Occupation and Siege Display): filled = now, pale = after the next turn at today's speed, both in the besieger's colour. What the next turn takes away is striped.
import { h } from './dom.js'
const clamp = x => Math.min(1, Math.max(0, x)), share = x => `${+(x * 100).toFixed(1)}%`
export const siegeColor = (countries, id) => countries[id]?.color ?? '#777'
/** `s` = {progress, speed} in shares of a capture -> [now, after the next turn]. */
export const siegeSpan = s => [clamp(s.progress), clamp(s.progress + s.speed)]
export function siegeBar(s, color) { const [now, next] = siegeSpan(s), part = (cls, from, to) => h('i', { class: `fill ${cls}`, style: { left: `${from * 100}%`, width: `${(to - from) * 100}%`, background: color } })
  return h('span', { class: 'siege' }, h('span', { class: 'bar siege-bar', title: `${share(now)} now, ${share(next)} after the next turn` }, part('now', 0, now), next > now ? part('next', now, next) : next < now ? h('i', { class: 'fill lost', style: { left: `${next * 100}%`, width: `${(now - next) * 100}%` } }) : null), ` ${share(now)}`) }
/** The same bar on the canvas of the main map, `w` wide around (x, y). */
export function drawSiegeBar(ctx, x, y, w, s, color) { const [now, next] = siegeSpan(s), t = w * .2, l = x - w / 2, top = y - t / 2
  ctx.save(); ctx.fillStyle = '#222'; ctx.fillRect(l, top, w, t); ctx.fillStyle = color; ctx.globalAlpha = .45; ctx.fillRect(l, top, w * Math.max(now, next), t); ctx.globalAlpha = 1; ctx.fillRect(l, top, w * Math.min(now, next), t); ctx.strokeStyle = '#fff'; ctx.lineWidth = t * .2; ctx.strokeRect(l, top, w, t); ctx.restore() }
