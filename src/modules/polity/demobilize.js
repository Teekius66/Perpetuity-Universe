// polity/demobilize.js — sending the levy home as a demand of the estates (kb internal_politics__kb.md, Requests; designer 2026-12-27). Derived, never stored. Standing units are not part of it.
//  - In peace, with no Country felt as a threat, the groups with levied men under arms raise a Request of their own: key `country|demobilization|request`.
//  - Under any other debate, the raisers may want it as a measure when the army weighs on them (client/debateScreen.js, `armyWeight`).
import { unitKind } from '../war/kinds.js'
export const DEMOB = 'demobilization', DEMOB_DEFAULTS = { 'demob.min': 0.01, 'demob.threat': -0.3 }      // placeholders: the least share of a group's people under arms; the Reputational Leverage from which on a Country is felt as a threat
const T = (ctx, k) => ctx.ruleset.tuning?.[k]?.value ?? DEMOB_DEFAULTS[k]

/** Levied men under arms, wounded included: {country: {cell: men}}; empty when nobody is called up. */
export function levyMen(ctx) {
  const W = ctx.state.war, out = {}; if (!W?.units) return out
  for (const u of Object.values(W.units)) { if (unitKind(u) !== 'levy') continue
    const owner = W.armies[u.army]?.owner; if (!owner || !ctx.state.polity.cells[u.originCell]) continue
    let men = u.n; for (const w of u.wounded ?? []) men += w.n
    const c = (out[owner] ??= {}); c[u.originCell] = (c[u.originCell] ?? 0) + men }
  return out }

/** The Countries the estates of `country` feel threatened by: [{country, why: 'war' | 'claim' | 'hostile'}]. War includes rebels; a claim is a CB held against us; hostile = either side thinks badly enough of the other. Treaty partners bound to peace are no threat. */
export function threatsTo(ctx, country, any = false) {      // `any`: stop at the first one found
  const out = [], at = new Set(), dip = ctx.derive.diplomacy
  for (const w of ctx.state.war?.wars ?? []) if (!w.ended && (w.a === country || w.b === country)) { const x = w.a === country ? w.b : w.a; if (!at.has(x)) { at.add(x); out.push({ country: x, why: 'war' }) } }
  if (!dip?.reputation || (any && out.length)) return out
  for (const x of Object.keys(ctx.state.countries)) { if (x === country || at.has(x) || dip.warForbidden?.(x, country)) continue
    if (dip.bestCBRank(x, country) > 0) out.push({ country: x, why: 'claim' }); else if (Math.min(dip.reputation(x, country), dip.reputation(country, x)) <= T(ctx, 'demob.threat')) out.push({ country: x, why: 'hostile' })
    if (any && out.length) return out }
  return out }

/** The claims behind the Request of peace: one per group with enough of its people under arms; `gap` = that share. */
export function demobClaims(ctx) {
  const out = []
  for (const [country, men] of Object.entries(levyMen(ctx))) { if (!ctx.state.countries[country] || threatsTo(ctx, country, true).length) continue
    for (const [cell, n] of Object.entries(men)) { const c = ctx.state.polity.cells[cell], gap = Math.min(1, n / Math.max(1, c.population))
      if (gap >= T(ctx, 'demob.min') && ctx.derive.worldmap.regionOwner(c.region) === country) out.push({ cell, need: DEMOB, gap, tier: 'request' }) } }
  return out }
