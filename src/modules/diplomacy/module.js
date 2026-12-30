// diplomacy/module.js — Diplomacy (diplomacy__kb, admin_war_diplomacy__spec §5-§6). Step 7: negotiations -> proposals -> decay -> (covert: not yet) -> war-declaration effects run via the scheduler handler.
import { actWorth } from './actTerms.js'
import { payGifts, decayGoodwill, tariffAsymmetry } from './relations.js'
import { makeDiplomacyState } from './common.js'
import { reputation, leverage, activeCBs, bestCBRank, kinAbroad, homesOf, menUnderArms, worldPeople, externallyRecognised, greatPowerBacked, power, warForbidden, tradeDependency, treatyTier, axisGrants, decayStacks, addReputation, grantCB } from './readouts.js'
import { resolveCovert, observationAt, detectionStrength, counterIntel, espionageFree, targetScale, opThreshold } from './covert.js'
import { resolveProposals, installTreaty, warDeclared, militaryCap, tradeFactor, titularForced, laborMigrationBanned, fortificationBanned, foreignVetoes, recognizersOf, onBlocEnded, onFormation, dissolveCountry, rivalOffer, recognitionRoute } from './treaties.js'
import { borderOpenness } from './border.js'
import { openBorder, tariffRate, tradeAccess, tariffExemption, expireTradeActs } from './tradeActs.js'
import { mergerReadout } from './merger.js'
import { resolveDuties, expireJoint, noteJoint, noteAtOnce } from './confederation.js'
import { suspicion, regard, landBorders, quarrelList, payAlliances } from './rivalry.js'
import { resolveCalls, callAnswer, joinFault, warTie } from './warCalls.js'
import { expireConsents } from './consent.js'
import { settleAllies, obligatoryAsks } from './alliedPeace.js'
import { pressRebels, noteRefusedPeace, resolveNegotiations, negotiationReadout, negotiationsOf } from './negotiation.js'
export { makeDiplomacyState }
/** A Country fielding more men than its MilitaryCap gives every neighbouring Country a Grievance casus belli (renewed only once the last one has lapsed). */
export function capBreaches(ctx) {
  const provinces = Object.entries(ctx.state.world.provinces)
  for (const country of Object.keys(ctx.state.countries).sort()) {
    const cap = militaryCap(ctx, country); if (!Number.isFinite(cap)) continue
    const men = Object.values(ctx.state.war.armies).filter(a => a.owner === country).reduce((s, a) => s + a.units.reduce((t, id) => t + (ctx.state.war.units[id]?.n ?? 0), 0), 0)
    if (!(men > cap)) continue
    const near = new Set(provinces.filter(([, p]) => p.owner === country).flatMap(([id]) => ctx.derive.worldmap.neighbors(id).map(n => ctx.state.world.provinces[n]?.owner)).filter(o => o && o !== country && ctx.state.countries[o]))
    for (const o of [...near].sort()) if (!ctx.state.diplomacy.cbs.some(c => c.holder === o && c.target === country && c.reason === 'cap-breach')) grantCB(ctx, o, country, 'Grievance', 'cap-breach', ctx.T('cb.mag.sanction')) } }
export function step7(ctx) { expireTradeActs(ctx); resolveDuties(ctx); payGifts(ctx); payAlliances(ctx); expireJoint(ctx); resolveNegotiations(ctx); pressRebels(ctx); resolveProposals(ctx); resolveCalls(ctx); expireConsents(ctx); resolveCovert(ctx); decayStacks(ctx); decayGoodwill(ctx); tariffAsymmetry(ctx); capBreaches(ctx) }      // detection uses this turn's Observation + counter-intelligence claims; a concluded session installs its treaties before the proposals resolve
export const diplomacyModule = { id: 'diplomacy', steps: { 7: step7 }, handlers: { 'diplomacy.warDeclared': warDeclared }, foreignVetoes,
  onRefused: (ctx, a, g) => { noteRefusedPeace(ctx, a, g); const domain = ctx.registry.get(a.type).gateDomain?.(ctx, a); if (domain) noteJoint(ctx, a, g, domain) },
  onAct: (ctx, a, t) => { const domain = t.gateDomain?.(ctx, a); if (domain) noteAtOnce(ctx, a, domain) },
  direct: ['tradeFactor'],                                        // nearly every call has new arguments: cheaper to compute than to cache
  land: ['kinAbroad', 'homesOf'],
  derive: { callAnswer, joinFault, warTie, openBorder, actWorth, kinAbroad, homesOf, menUnderArms, worldPeople, suspicion, regard, landBorders, quarrels: quarrelList, fortificationBanned, rivalOffer, recognitionRoute, observationAt, detectionStrength, counterIntel, espionageFree, targetScale, opThreshold, reputation, leverage, activeCBs, bestCBRank, greatPowerBacked, power, warForbidden, tradeDependency, treatyTier, axisGrants, militaryCap, tradeFactor, borderOpenness, tariffRate, tradeAccess, tariffExemption, titularForced, laborMigrationBanned, recognizersOf, mergerReadout, negotiation: negotiationReadout, negotiations: negotiationsOf,
    externallyRecognisedCB: (ctx, cb) => externallyRecognised(ctx, cb), treaties: ctx => ctx.state.diplomacy.treaties.filter(t => t.status === 'active'), proposals: ctx => ctx.state.diplomacy.proposals,
    foreignStanding: (ctx, bloc, country) => (recognizersOf(ctx, bloc).includes(country) ? ctx.T('recog.standing') : 0) },
  services: { dissolveCountry, installTreaty, onBlocEnded, onFormation, addReputation, grantCB, settleAllies, obligatoryAsks } }
