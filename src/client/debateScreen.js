// client/debateScreen.js — the Debate Screen's read side (ui__kb, Debate Screen): header, Why drill-down, the drafted answer with who pays and who gains, and the vote as it would fall now. Derived only.
import { gate } from '../engine/engine.js'
import { stance, approves } from '../kernel/stance.js'
import { parseCellKey } from '../kernel/ids.js'
import { addressed, debateLength } from '../modules/administration/step.js'
import { votersOf, entitlementSize, actsOf, addresses } from '../modules/administration/decision.js'
import { answerFor } from '../modules/ai/aiAnswer.js'
import { rungOf } from '../modules/polity/step.js'

const r2 = x => Math.round(x * 100) / 100, sum = a => a.reduce((s, x) => s + x, 0)

/** The queued answer of this debate (the draft), if any. */
export const draftAnswer = (orders, key, me) => orders.filter(o => o.type === 'proposeAnswer' && (o.params?.questionKey === key || o.params?.questionKeys?.includes(key)) && o.actor?.country === me).at(-1) ?? null

const isOpen = (ctx, q) => { const d = ctx.state.polity.debate?.[q.key]; return !!d && !!d.assembly && !d.decided && !d.expired && addressed(ctx, q, ctx.state.admin.governments[q.country]) }
const dueOf = (ctx, d) => d.since + debateLength(ctx, d)
const openOf = (ctx, country) => ctx.derive.polity.factionQuestions().filter(q => q.country === country && isOpen(ctx, q))

/** Open debates of a Country grouped by deadline, earliest first: each group is one package. */
export function debateGroups(client, country) {
  const ctx = client.viewCtx(), out = new Map()
  for (const q of openOf(ctx, country)) { const due = dueOf(ctx, ctx.state.polity.debate[q.key])
    if (!out.has(due)) out.set(due, { due, turnsLeft: Math.max(0, due - ctx.state.meta.turn), issues: [] })
    out.get(due).issues.push({ key: q.key, need: q.need, tier: q.tier, name: q.name }) }
  return [...out.values()].sort((a, b) => a.due - b.due) }

/** The package of one deadline, seen from the debate `key`. Returns null when the Question is gone. */
export function debateScreen(client, { key, country }) {
  const ctx = client.viewCtx(), S = ctx.state, all = ctx.derive.polity.factionQuestions(), q = all.find(x => x.key === key && x.country === country)
  if (!q) return null
  const d = S.polity.debate?.[key] ?? null, open = isOpen(ctx, q), weight = k => ctx.derive.polity.weight(k)
  const group = open ? openOf(ctx, country).filter(o => dueOf(ctx, S.polity.debate[o.key]) === dueOf(ctx, d)) : [q]
  const order = draftAnswer(client.orders, key, country), acts = order ? actsOf(order.params) : actsOf(d?.proposal)
  const issues = group.map(o => ({ ...issueOf(ctx, o), addressed: addresses(ctx, o, country, acts) })), mine = issues.find(i => i.key === key)
  const carried = [], seen = new Set(acts.map(a => JSON.stringify(a)))
  const carry = (act, turn) => { const id = JSON.stringify(act); if (!seen.has(id)) { seen.add(id); carried.push({ act, turn }) } }
  if (open) { for (const x of S.polity.shelved?.[country] ?? []) carry(x.act, x.turn)
    for (const o of openOf(ctx, country)) { const x = S.polity.debate[o.key]; if (dueOf(ctx, x) < dueOf(ctx, d)) for (const act of actsOf(draftAnswer(client.orders, o.key, country)?.params ?? x.proposal)) carry(act, dueOf(ctx, x)) } }
  const voters = open && !acts.length ? [...new Set(group.flatMap(o => votersOf(ctx, S.polity.debate[o.key], blank(country))))] : []
  return { header: mine.header, open, status: !d ? 'not debated' : d.decided ? 'decided' : d.expired ? 'ended' : open ? 'open' : 'not debated', why: mine.why, overall: mine.overall,
    due: open ? dueOf(ctx, d) : null, ...context(ctx, group), keys: group.map(o => o.key), issues, carried, suggested: open ? suggestions(ctx, group, country) : [],
    order: order?.id ?? null, act: acts[0] ?? null, acts, vote: open && acts.length ? forecast(client, ctx, { group, acts, country, weight }) : null, voters: voters.map(k => ({ cell: k, weight: r2(weight(k)) })) }
}

function issueOf(ctx, q) {
  const S = ctx.state, d = S.polity.debate?.[q.key] ?? null, cells = S.polity.cells
  const members = q.members.map(m => ({ cell: m.cell, ...parseCellKey(m.cell), gap: m.gap, population: cells[m.cell].population }))
  const roll = list => { const pop = sum(list.map(m => m.population)); return { population: Math.round(pop), gap: r2(sum(list.map(m => m.gap * m.population)) / (pop || 1)) } }
  const why = [...new Set(members.map(m => m.region))].map(region => { const list = members.filter(m => m.region === region).sort((a, b) => b.gap * b.population - a.gap * a.population)
    return { region, ...roll(list), cells: list.map(m => ({ cell: m.cell, nation: m.nation, estate: m.estate, gap: r2(m.gap), population: Math.round(m.population) })) } }).sort((a, b) => b.gap * b.population - a.gap * a.population)
  const petition = q.cells.some(k => ctx.derive.polity.right(k, 'Petition'))
  const inaction = (d?.conceded ?? 0) >= ctx.T('petition.comparable') ? 0 : r2(ctx.T('debate.expiryGrievance') * (petition ? ctx.T('petition.expiryMult') : 1))
  const header = { key: q.key, name: q.name, need: q.need, tier: q.tier, raisers: q.cells, assembly: d?.assembly ?? null, since: d?.since ?? null, petition,
    turnsLeft: d ? Math.max(0, dueOf(ctx, d) - S.meta.turn) : null, inaction, conceded: r2(d?.conceded ?? 0) }
  return { key: q.key, need: q.need, header, why, overall: roll(members), outlook: outlook(ctx, q, inaction > 0) }
}

/** What the measure editor starts from: the goods of the package's material needs, and the tax the first raiser pays today. */
function context(ctx, group) {
  const goods = [...new Set(group.flatMap(q => (ctx.ruleset.consumption?.[ctx.ruleset.needs[q.need]?.tier] ?? []).flatMap(c => c.any)))]
  const tax = ctx.derive.polity.duty(group[0].cells[0], 'Taxation', { market: 0, wealth: 0 })
  return { relevantGoods: goods, taxNow: { market: tax.market ?? 0, wealth: tax.wealth ?? 0 } } }

export const OUTLOOK_TURNS = 5
/** Forecast if the debate ends unresolved: the raisers' momentum is run `OUTLOOK_TURNS` turns ahead with today's compliance and grievance (the unfairness hit decaying), and the highest rung it reaches is counted. */
function outlook(ctx, q, hit) {
  const P = ctx.state.polity, rise = ctx.T('mom.rise'), keep = 1 - ctx.T('mom.decay'), count = () => ({ groups: 0, people: 0 })
  const out = { turns: OUTLOOK_TURNS, groups: q.cells.length, people: 0, newlyUnfair: count(), petition: count(), disobedience: count(), armed: count() }
  const add = (b, c) => { b.groups++; b.people += Math.round(c.population) }
  for (const k of q.cells) { const c = P.cells[k], comp = ctx.derive.polity.compliance(k).total
    out.people += Math.round(c.population)
    const extra = hit ? ctx.T('debate.expiryGrievance') * (ctx.derive.polity.right(k, 'Petition') ? ctx.T('petition.expiryMult') : 1) : 0, fair = c.grievance?.fairness ?? 0
    if (fair <= comp && fair + extra > comp) add(out.newlyUnfair, c)
    let top = 0
    for (const need of new Set([q.need, 'fairness'])) { let m = P.momentum?.[`${k}|${need}`] ?? 0, r = P.rung?.[`${k}|${need}`] ?? 0
      for (let t = 0; t < OUTLOOK_TURNS; t++) { const g = (c.grievance?.[need] ?? 0) + (need === 'fairness' ? extra * Math.exp(-ctx.T('opinion.modDecay') * t) : 0)
        m = m * keep + rise * Math.max(0, g - comp); r = rungOf(ctx, m, r); top = Math.max(top, r) } }
    if (top >= 1) add(out.petition, c)
    if (top >= 2) add(out.disobedience, c)
    if (top >= 4) add(out.armed, c) }
  return out
}

/** What the raisers would ask for: per issue, a tax cut (material needs) and the one Right or Duty change that gains their faction most. Offered, never added by itself. */
function suggestions(ctx, group, country) {
  const actor = { kind: 'government', country }, out = new Map()
  const offer = (act, need) => { const id = JSON.stringify(act); if (!out.has(id)) out.set(id, { act, needs: [] }); out.get(id).needs.push(need) }
  for (const q of group) {
    const tax = answerFor(ctx, q); if (tax) offer(tax, q.need)
    let best = null
    const material = ctx.ruleset.needs[q.need]?.kind === 'material'      // goods shortages are answered by taxes and Duties, the rest also by Rights (a Veto is never offered)
    for (const [kind, value] of [['rights', true], ['duties', null]]) for (const id of Object.keys(ctx.ruleset[kind] ?? {})) {
      if (kind === 'rights' && (material || id.startsWith('Veto'))) continue
      const act = { type: 'reformRightsDuties', params: { entries: [{ kind, id, scope: { kind: 'empire' }, value }] } }, a = { actor, ...act, visibility: 'public' }
      if (ctx.registry.get(a.type).validate?.(ctx, a)?.ok === false) continue
      const { gain, loss } = entitlementSize(ctx, a, q.cells), net = sum(q.cells.map(k => gain[k] - loss[k]))
      if (net > 0 && (!best || net > best.net)) best = { act, net } }
    if (best) offer(best.act, q.need) }
  return [...out.values()]
}
const blank = country => ({ actor: { kind: 'government', country }, type: 'reformRightsDuties', params: { entries: [] } })

/** The vote and the effects of the package as the state stands: the same checks as administration/decision.js, so stances and shares are exact today. */
function forecast(client, ctx, { group, acts, country, weight }) {
  const list = acts.map(x => ({ actor: { kind: 'government', country }, type: x.type, params: x.params ?? {}, visibility: 'public' }))
  for (const a of list) { const check = ctx.registry.get(a.type)?.validate?.(ctx, a); if (!ctx.registry.types.has(a.type) || check?.ok === false) return { invalid: `${a.type}: ${(check?.reasons ?? ['unknown']).join('; ')}` } }
  const gates = list.map(a => gate(ctx, a)), refused = gates.filter(g => g.blocked), fns = list.map(a => ctx.module('polity').stanceFns(ctx, a.type))
  const raisers = new Set(group.flatMap(q => q.cells))
  const voters = [...new Set(group.flatMap(q => list.flatMap(a => votersOf(ctx, ctx.state.polity.debate[q.key], a))))].sort()
    .map(k => ({ cell: k, weight: r2(weight(k)), raiser: raisers.has(k), yes: approves(sum(list.map((a, i) => stance(k, a, ctx, fns[i]))), ctx) }))
  const total = sum(voters.map(v => weight(v.cell))), yes = sum(voters.filter(v => v.yes).map(v => weight(v.cell))), need = ctx.T('decision.majority')
  const mine = Object.keys(ctx.state.polity.cells).filter(k => ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country)
  const sizes = list.map(a => entitlementSize(ctx, a, mine))
  const gainOf = k => sum(sizes.map(s => s.gain[k])), lossOf = k => sum(sizes.map(s => s.loss[k]))
  const effects = { gain: mine.filter(k => gainOf(k) > 0).map(k => ({ cell: k, size: r2(gainOf(k)) })), pay: mine.filter(k => lossOf(k) > 0).map(k => ({ cell: k, size: r2(lossOf(k)) })) }
  const losers = new Set(effects.pay.map(x => x.cell)), inGroup = new Set(group.map(q => q.key))
  const harm = openOf(ctx, country).filter(o => !inGroup.has(o.key)).map(o => ({ key: o.key, name: o.name, cells: o.cells.filter(k => losers.has(k)) })).filter(o => o.cells.length)
  const entries = sizes.map((s, i) => ({ act: acts[i], gain: mine.filter(k => s.gain[k] > 0).length, pay: mine.filter(k => s.loss[k] > 0).length }))
  return { voters, share: voters.length ? r2(yes / total) : null, need: r2(need), passes: !refused.length && (!voters.length || yes >= need * total - 1e-9), blockedBy: refused.length ? refused.flatMap(g => g.holders ?? []) : null, effects, entries, harm }
}
