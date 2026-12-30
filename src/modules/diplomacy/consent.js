// diplomacy/consent.js — who must agree before a Country enters a new Dependency or Confederation (diplomacy__kb, Sanction / Dependency / Alliance; designer 2026-12-30): its overlord, and the other members of its Confederations.
// An AI Country decides on the spot, the player is asked: the treaty waits, signed, until the answer; without one within `treaty.proposalTTL` turns it counts as refused.
// state.diplomacy.consents = [{id, to, of, with, spec, turn, answer?}]: `of` wants the treaty `spec` with `with`, `to` is asked. Kept a few turns after the answer, so that the same question is not asked again at once.
import { D, treatiesOf, treatyPartner, isCountry } from './common.js'
import { addReputation } from './readouts.js'
import { regard } from './rivalry.js'
import { confKey } from './confederation.js'

export const CONSENT_DEFAULTS = { 'consent.join': -0.3, 'consent.release': 1, 'consent.kept': 5 }
const key = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? CONSENT_DEFAULTS[k]
const subjectOf = p => p.subject ?? (p.overlord === p.from ? p.to : p.from)
/** Who has a say in `p` ({kind, from, to, overlord?}): [{to, of, with, bond: 'Dependency' | 'Confederation'}]. The two sides of the treaty agree by signing it. */
export function guardians(ctx, p) {
  if (!['Dependency', 'Confederation'].includes(p.kind) || !isCountry(ctx, p.from) || !isCountry(ctx, p.to)) return []
  const out = [], entering = p.kind === 'Dependency' ? [subjectOf(p)] : [p.from, p.to]
  for (const of of entering) for (const t of treatiesOf(ctx)) {
    const to = t.kind === 'Dependency' && t.subject === of ? t.overlord : t.kind === 'Confederation' && t.parties.includes(of) ? treatyPartner(t, of) : null
    if (to && ![p.from, p.to].includes(to) && isCountry(ctx, to) && !out.some(x => x.to === to && x.of === of)) out.push({ to, of, with: of === p.from ? p.to : p.from, bond: t.kind }) }
  return out }

const atWar = (ctx, x, y) => ctx.state.war.wars.some(w => !w.ended && [w.a, w.b].includes(x) && [w.a, w.b].includes(y))
/** Does an AI Country agree? (proposed) Never to a treaty with its enemy; to a new Confederation unless it is wary of the newcomer; an overlord gives up its dependency only to a friend. */
const agrees = (ctx, g, p) => !atWar(ctx, g.to, g.with) && regard(ctx, g.to, g.with) >= key(ctx, p.kind === 'Dependency' && g.bond === 'Dependency' ? 'consent.release' : 'consent.join')

const pick = p => JSON.parse(JSON.stringify({ kind: p.kind, overlord: p.overlord, axes: p.axes ?? [], spheres: p.spheres ?? [], duties: p.duties ?? [] }))
const entryOf = (ctx, g, p) => { const s = JSON.stringify(pick(p)); return (D(ctx).consents ?? []).find(e => e.to === g.to && e.of === g.of && e.with === g.with && JSON.stringify(e.spec) === s) }
const lapsed = (ctx, e) => e.answer === undefined && ctx.state.meta.turn - e.turn >= ctx.T('treaty.proposalTTL')
/** {ok, reason?, waits: [guardian]}: `waits` names the player while it has not answered. `forced`: a beaten Country signs anything, nobody is asked. */
export function consentTo(ctx, p, forced = false) {
  const waits = []; if (forced) return { ok: true, waits }
  for (const g of guardians(ctx, p)) { const player = ctx.state.countries[g.to].isPlayer, e = player ? entryOf(ctx, g, p) : null, name = c => ctx.state.countries[c].name ?? c
    if (player && (!e || (e.answer === undefined && !lapsed(ctx, e)))) { waits.push(g); continue }
    if (player ? e.answer !== true : !agrees(ctx, g, p)) return { ok: false, waits: [], reason: g.bond === 'Dependency' ? `${name(g.to)} is the overlord of ${name(g.of)} and does not agree` : `${name(g.to)} is in a confederation with ${name(g.of)} and does not agree` } }
  return { ok: true, waits } }
/** Step 7: puts the question to the player, once. */
export function askConsent(ctx, p, waits) { for (const g of waits) if (!entryOf(ctx, g, p)) (D(ctx).consents ??= []).push({ id: ctx.nextId('co'), to: g.to, of: g.of, with: g.with, spec: pick(p), turn: ctx.state.meta.turn }) }
/** Step 7, at the end: old questions are forgotten. */
export function expireConsents(ctx) { const l = D(ctx).consents; if (l) D(ctx).consents = l.filter(e => ctx.state.meta.turn - e.turn < ctx.T('treaty.proposalTTL') + key(ctx, 'consent.kept')) }
/** The questions `me` has not answered yet: [{...entry, left}], `left` = turns until it counts as refused. */
export const openConsents = (ctx, me) => (D(ctx).consents ?? []).filter(e => e.to === me && e.answer === undefined && !lapsed(ctx, e)).map(e => ({ ...e, left: ctx.T('treaty.proposalTTL') - (ctx.state.meta.turn - e.turn) }))

export function registerConsentActions(reg) {
  const find = (ctx, a) => (D(ctx).consents ?? []).find(e => e.id === a.params?.id && e.to === a.actor.country && e.answer === undefined && !lapsed(ctx, e))
  reg.register({ id: 'answerConsent', module: 'diplomacy', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => (find(ctx, a) ? { ok: true } : { ok: false, reasons: ['no such question waits for you'] }),
    apply: (ctx, a) => { const e = find(ctx, a); if (!e) return; e.answer = !!a.params.accept; if (!e.answer) addReputation(ctx, e.of, e.to, -confKey(ctx, 'conf.vetoMark'), 'joint-veto') } }) }
