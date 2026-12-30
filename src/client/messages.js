// client/messages.js — what a turn report says to one Country, and the place on the map each message is about (ui__kb, Shell: MessageFeed; Map Focus and Highlight). Pure: no DOM.
// A place is one string: 'province:<id>' | 'region:<id>' | 'regions:<id>,<id>…' | 'country:<id>' | 'nation:<id>' | 'army:<id>' | 'good:<id>'.
import { namer } from './negotiationScreen.js'
import { bodyName } from './lawWords.js'
import { topicName } from './debateScreen.js'
/** Domains whose acts are foreign affairs: their messages point at the other Country, all others at the people concerned. */
const FOREIGN = new Set(['war', 'treaty'])
/** The tabs of the log. Every message belongs to one of them (`group`). */
export const MESSAGE_GROUPS = ['Map', 'Diplomacy', 'Internal politics', 'Military']
/** Orders about building and land: the Map tab. Armies, levies and forts: Military. Acts toward other Countries: Diplomacy. All others, provinces moved between Regions among them: Internal politics (designer 2026-12-29). */
const MILITARY = new Set(['mobilize', 'demobilize', 'disbandArmy', 'refitArmor', 'resortArmy', 'reassignContingent', 'mergeArmies', 'splitArmy', 'orderMerge', 'cancelMerge', 'setGarrisonPriority', 'buildFortress', 'sally', 'assault', 'setBattlePlan', 'assignBattlePlan', 'deleteBattlePlan', 'setStance', 'fieldUnits', 'orderMove', 'setTactic', 'setStandingShare'])
const ON_MAP = new Set(['buildTradeInfra', 'constructTradeInfra', 'buildWarehouse', 'buildWorkshops', 'claimProvince', 'claimLand', 'setRegionCapital', 'settle', 'colonizeProvince'])
const ABROAD = new Set(['declareWar', 'callToWar', 'interveneInWar', 'answerCall', 'answerConsent', 'annexProvince', 'proposePeace', 'improveRelations', 'kinStateAppeal', 'foreignPropaganda', 'covertInfluence', 'counterIntelligence', 'liftCovert', 'openNegotiation', 'openPeaceConference', 'putTerm', 'removeTerm', 'acceptTerms', 'sendTerms', 'withdrawNegotiation', 'imposeTariff',
  'proposeTradeAgreement', 'proposeTariffExemption', 'vetoJoint', 'proposeTreaty', 'answerProposal', 'imposeSanction', 'denounceTreaty', 'grantFacilitation', 'recognizeBloc', 'ratifyTreaty'])
export const groupOfOrder = a => (ON_MAP.has(a.type) ? 'Map' : MILITARY.has(a.type) ? 'Military' : ABROAD.has(a.type) || FOREIGN.has(a.domain) ? 'Diplomacy' : 'Internal politics')
const isProvince = x => typeof x === 'string' && x.startsWith('p:')
export const splitPlace = place => { const s = String(place ?? ''), i = s.indexOf(':'); return i < 0 ? [null, null] : [s.slice(0, i), s.slice(i + 1)] }
const regionsPlace = list => { const rs = [...new Set(list.filter(Boolean))].sort(); return !rs.length ? null : rs.length === 1 ? `region:${rs[0]}` : `regions:${rs.join(',')}` }
/** The Regions of cells written 'nation|estate|region'. */
export const placeOfCells = keys => regionsPlace((keys ?? []).map(k => String(k).split('|')[2]))

/** The other Country an order is about: named in it, or a side of the talks, treaty or offer it names. */
function otherCountry(state, a, me) {
  const p = a.params ?? {}, D = state.diplomacy ?? {}, n = D.negotiations?.[p.id], w = state.war?.wars?.find(x => x.id === p.war || x.id === p.id), t = (D.treaties ?? []).find(x => x.id === p.id), o = (D.proposals ?? []).find(x => x.id === p.id)
  return [p.target, p.with, p.to, p.country, n?.a, n?.b, w?.a, w?.b, ...(t?.parties ?? []), t?.target, t?.overlord, t?.subject, ...(t?.imposers ?? []), o?.from, o?.to].find(c => c && c !== me && state.countries[c]) ?? null }
/** Where an order of `me` takes place. `domain` = its Veto domain; `holders` = the cells that refused it. */
export function placeOfOrder(state, a, me, { domain = null, holders = [] } = {}) {
  const p = a.params ?? {}, other = otherCountry(state, a, me), abroad = holders.find(k => state.countries[k])
  if (FOREIGN.has(domain)) return `country:${other ?? abroad ?? me}`
  if (holders.length) return placeOfCells(holders) ?? `country:${abroad ?? me}`
  const province = [p.province, p.at, p.to, p.a, p.edges?.[0]?.[0], [p.provinces].flat()[0], state.war?.armies?.[p.armyId]?.position].find(isProvince)
  if (province) return `province:${province}`
  const region = p.region ?? p.scope?.region ?? p.originCell?.split?.('|')[2] ?? regionsPlace((p.entries ?? []).map(e => e.scope?.region))?.replace(/^regions?:/, '')
  return region ? regionsPlace(String(region).split(',')) : `country:${other ?? me}` }

/** The messages of one turn for `me`: its own orders, battles it fights in or on its land, its laws and the losses of its people. Nothing about the affairs of others.
 *  `report` = the turn report, `state` = the state after the turn, `turn` = its number, `actText(order)` = an order in words. Message: {turn, country, kind, group, ws, text, urgent, place, battle?}; `group` = its tab of the log. */
export function turnMessages(state, report, turn, me, actText) {
  const out = [], N = namer(state), P = state.world.provinces, regionOf = state.world.regionSnapshot?.assignment ?? {}, held = new Set(Object.entries(regionOf).filter(([p]) => P[p]?.owner === me).map(([, r]) => r))
  const add = (kind, ws, text, place, urgent = false, more) => out.push({ turn, country: me, kind, group: kind === 'battle' ? 'Military' : 'Internal politics', ws, text, urgent, place, ...more }), mine = r => r.actor?.kind === 'government' && r.actor.country === me
  const here = p => P[p]?.owner === me || state.war.occupations?.[p]?.occupier === me
  for (const r of report.orders ?? []) if (mine(r)) add('order', 'Map', `Done: ${actText(r)}`, placeOfOrder(state, r, me, { domain: r.domain }), false, { group: groupOfOrder(r) })
  for (const r of report.rejected) if (mine(r)) add('rejected', 'Map', `Not possible: ${actText(r)} (${(r.reasons ?? []).join(', ')})`, placeOfOrder(state, r, me, { domain: r.domain }), true, { group: groupOfOrder(r) })
  for (const r of report.refused) if (mine(r)) add('refused', 'Polity', `Refused by ${who(r.holders, N)}: ${actText(r)}`, placeOfOrder(state, r, me, r), true, { group: groupOfOrder(r) })
  for (const r of report.leftOut ?? []) if (mine(r)) isProvince(r.parts[0]) ? add('refused', 'Polity', `Refused by ${who(r.holders, N)} in ${r.parts.join(', ')}, carried out in the other provinces: ${actText(r)}`, `province:${r.parts[0]}`, true, { group: groupOfOrder(r) })
    : add('refused', 'Polity', `Refused by ${who(r.holders, N)} for themselves and those who owe them Corvee, carried out for everybody else: ${actText(r)}`, placeOfCells(r.parts), true, { group: groupOfOrder(r) })
  for (const b of report.battles ?? []) { const { province, sides } = b.battle, fights = Object.values(sides).includes(me)
    if (fights || here(province)) add('battle', 'Military', `Battle at ${province}: ${N(sides[b.winner])} won against ${N(sides[b.winner === 'A' ? 'B' : 'A'])}`, `province:${province}`, fights, { battle: b }) }
  for (const d of report.disengagements ?? []) if (d.owner === me || here(d.province)) add('battle', 'Military', `${d.owner === me ? '' : `${N(d.owner)}: `}${d.outcome} at ${d.province}`, `province:${d.province}`)
  for (const [key, d] of Object.entries(state.polity.debate ?? {})) { if (!d.bill || key.split('|')[0] !== me) continue
    const what = actText(d.bill.law), now = turn - 1, list = [d.assemblies ?? d.assembly].flat().filter(Boolean), kind = list[0]?.startsWith('empire') ? 'Council' : 'Assembly', seats = list.filter(x => x.startsWith('region:')).map(x => x.slice(7)), place = regionsPlace(seats) ?? placeOfOrder(state, d.bill.law, me), at = { tab: 'Council', sub: kind, screen: ['debate', key] }
    if (d.decided?.turn === now && !d.decided.accepted) add(kind, 'Polity', `The ${bodyName(list)} passed your law, it is in force next turn: ${what}. You can still overrule it in Polity, Council`, place, false, at)
    else if (d.ended === now) add(kind, 'Polity', `Your law found no majority in the ${bodyName(list)} and lapsed: ${what}`, place, true, at)
    else if (!d.decided && d.bill.turn === now) add(kind, 'Polity', `The ${bodyName(list)} takes up your law and debates it first: ${what}`, place, true, at) }
  for (const x of report.entitlementLosses ?? []) { const cells = (x.holders ?? []).filter(k => held.has(String(k).split('|')[2])); if (cells.length) add('entitlement', 'Polity', `Veto overridden: ${who(cells, N)}`, placeOfCells(cells)) }
  return out }
/** The wars and armed rebellions `me` is in, as news: [{key, kind, text, place, other}], one per war, the same key every turn. A war `me` declared itself is left out: the order says so. `other` = the enemy, null for rebels. */
export function warNews(state, me) {
  const N = namer(state), wars = state.war?.wars ?? [], out = []
  for (const w of wars) { if (w.ended || ![w.a, w.b].includes(me)) continue
    const key = `war:${w.id}`, other = w.a === me ? w.b : w.a, cause = w.chained && wars.find(x => x.id === w.chainedFrom)
    if (w.internal) { const b = state.war.blocs?.[w.b]; if (w.a === me && b?.status === 'active') out.push({ key, kind: 'rebellion', other: null, place: placeOfCells(b.cells) ?? `country:${me}`, text: `Armed rebellion: ${who(b.cells, N)} ${b.goal === 'independence' ? 'fight for independence' : `rose over ${topicName(b.need)}`}` }) }
    else if (w.b === me) out.push({ key, kind: 'war', other, place: `country:${other}`, text: !cause ? `${N(other)} declared war on you` : cause.internal ? `${N(other)} joined the war of the rebels against you` : `${N(other)} joined the war against you` })
    else if (cause) out.push({ key, kind: 'war', other, place: `country:${other}`, text: `You are drawn into a war against ${N(other)}` }) }
  return out }
/** The first two holders of a Veto by name, and how many more. */
const who = (holders, N) => { const l = (holders ?? []).map(k => (String(k).includes('|') ? k.split('|').join(' ') : N(k))); return !l.length ? 'a Veto' : l.length > 2 ? `${l.slice(0, 2).join(', ')} and ${l.length - 2} more` : l.join(', ') }

/** The provinces of a place as {province: group}; each group gets an outline of its own. `map` = the `map` query; `values` = the lens values a nation (who is the largest there) or a good (how much is stored) is read from. */
export function provincesOfPlace(map, place, { values = {}, armies = [] } = {}) {
  const [kind, id] = splitPlace(place), all = f => Object.fromEntries(Object.keys(map.provinces).map(p => [p, f(p)]).filter(([, g]) => g))
  if (kind === 'province') return map.provinces[id] ? { [id]: id } : {}
  if (kind === 'army') { const a = armies.find(x => x.id === id); return a && map.provinces[a.position] ? { [a.position]: id } : {} }
  if (kind === 'region' || kind === 'regions') { const rs = new Set(id.split(',')); return all(p => (rs.has(map.regions[p]) ? map.regions[p] : null)) }
  if (kind === 'country') return all(p => (map.provinces[p].owner === id ? id : null))
  if (kind === 'nation') return all(p => (values[p] === id ? id : null))
  if (kind === 'good') return all(p => (values[p] >= 1 ? id : null))
  return {} }

/** Whether news end a run of `turns` turns: only an endless run, and not the one of a player who only watches the world (`watching`). */
export const newsEndRun = (turns, watching) => turns === Infinity && !watching
