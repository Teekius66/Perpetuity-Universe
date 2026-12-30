// client/termWords.js — treaty terms, laws and queued orders as plain sentences (ui__kb, Interaction Principle 6). Pure: `N(id)` gives a Country's or province's name.
/** The type of a treaty as the screens name it. Benevolent neutrality binds nobody to fight, so it is not an Alliance (designer 2026-12-28). */
export const isNeutrality = t => t.kind === 'Alliance' && t.tier === 'BenevolentNeutrality'
export const treatyType = t => (t.kind === 'MilitaryAccess' ? 'Passage' : isNeutrality(t) ? 'Military' : t.kind)
export const TIER = { BenevolentNeutrality: 'benevolent neutrality', Defensive: 'a defensive pact', StandingOffensive: 'a standing offensive alliance', Coalition: 'a coalition', Guarantee: 'a guarantee' }
export const LAW = {
  CouncilRegional: 'a seat in the Assembly of their region', CouncilNational: 'a seat in the Council', 'Veto.war': 'a veto over war and peace', 'Veto.autonomyTitular': 'a veto over national autonomy', 'Veto.market': 'a veto over market rules', 'Veto.skilledLabour': 'a veto over skilled labour rules', 'Veto.administration': 'a veto over administration',
  'Veto.retinue': 'a military veto', 'Veto.treaty': 'a veto over foreign policy', 'Veto.taxLaw': 'a veto over taxes', LocalJurisdiction: 'their own local courts', Petition: 'the right to petition', Retinue: 'a retinue', MarriageAutonomy: 'freedom to marry', MovementAutonomy: 'freedom to move',
  LegalImmunity: 'immunity from the courts', SkilledLabourPermissions: 'access to skilled trades', MarketAccess: 'access to markets', ForeignTradeAccess: 'the right to trade abroad', Minting: 'the right to mint coin', Lending: 'the right to lend money', TradeInfraConstruction: 'the right to build trade routes',
  Settlement: 'the right to settle new land', TariffExemption: 'freedom from tariffs', EstateMobility: 'movement between estates',
  Taxation: 'their taxes', Levy: 'their levy of soldiers', SkilledLabourDuty: 'their skilled labour duty', Requisition: 'the goods taken from them', Corvee: 'their Corvee', RoadWork: 'their road building', Hospitality: 'their duty to house the army', LoyaltyOath: 'their oath of loyalty', Demotion: 'the lowering of their estate' }
export const DOMAINS = { war: 'war and peace', taxLaw: 'taxes', treaty: 'foreign policy', market: 'market rules', retinue: 'retinues', administration: 'administration' }
/** The joint spheres of a confederation. */
export const SPHERE = { war: { l: 'War', doc: 'Declaring war and annexing land.' }, treaty: { l: 'Foreign policy', doc: 'Treaties, sanctions and recognising rebels.' }, market: { l: 'Markets', doc: 'Rules on who may trade, and goods taken by order.' }, taxLaw: { l: 'Taxes and tariffs', doc: 'Tax law and the general tariff.' }, administration: { l: 'Administration', doc: 'Regions, control and who may move between estates.' }, retinue: { l: 'Retinues', doc: 'Retinues of the estates.' } }
/** What a member of a confederation can take on. */
export const DUTY = { money: { l: 'Pay money', doc: 'A sum every turn.' }, good: { l: 'Deliver goods', doc: 'From the government stock, every turn.' }, army: { l: 'Fight its wars', doc: 'Joins every war of the other.' }, protection: { l: 'Defend it', doc: 'Joins when the other is attacked.' }, information: { l: 'Share information', doc: 'Helps to find foreign agents.' }, support: { l: 'Support it in talks', doc: 'Lends its diplomatic leverage.' }, technology: { l: 'Share military technology', doc: 'The other fights with its weapons, if they are better.' } }
export const dutyText = (d, N, to) => ({ money: `pays ${Number(d.amount).toLocaleString('en')} a turn`, good: `delivers ${Number(d.amount).toLocaleString('en')} ${d.good} a turn`, army: `joins every war of ${to}`, protection: `defends ${to}`, information: `shares ${d.amount}% of its observation`, support: `lends ${d.amount}% of its diplomatic leverage`, technology: 'shares its military technology' })[d.kind]
export const CAUSE = { 'separate-peace': 'a separate peace', 'unmet-duty': 'unmet duties', 'cap-breach': 'an army over the agreed size', 'broken-treaty': 'a broken treaty', 'ad-hoc-sanction': 'your sanctions', 'recognized-rebels': 'recognising their rebels', 'tariff-asymmetry': 'uneven tariffs', 'covert-influence': 'exposed covert work', 'false-flag-exposed': 'an exposed false flag', 'occupied-territory': 'occupied land', 'unremedied-breach': 'an unrepaired breach', claim: 'a claim on land', nationalism: 'kin living across the border',
  'militaristic-disposition': 'a record of wars', oppression: 'an oppressed nation', 'coalition-action': 'a coalition against you', 'kin-appeal': 'an appeal from kin' }
/** What a Country remembers of another's conduct (the reasons of the Reputational Leverage stack). */
/** Standing reasons for distrust (diplomacy/rivalry.js), as the observer would put them about you. */
export const SUSPICION = { base: 'No treaty binds you', border: 'You share a border', peer: 'You compete for the first place', claimed: 'You have a standing cause for war against it', covet: 'It has a standing cause for war against you', kin: 'You both speak for the same nation', values: 'Your ideals differ', 'foes-friend': 'You are bound to its enemy', 'common-cause': 'You face the same danger' }
export const DEED = { 'refused-call': 'Refused a call to war', 'answered-call': 'Came when called to war', 'unpaid-alliance': 'Did not pay for the alliance', withdrawal: 'Left the talks as the stronger side', 'broken-promise': 'Broke a treaty', 'recognized-rebels': 'Recognised rebels', 'recognized-state': 'Recognised the new state', sanction: 'Imposed a sanction', overreach: 'War aims beyond its cause for war', annexation: 'Annexed land without agreement', covert: 'Caught at covert work', 'false-flag': 'Blamed another for its covert work', 'gave-away-our-land': 'Gave away our land', 'separate-peace': 'Made a separate peace', 'unmet-duty': 'Did not deliver what it owed', 'joint-veto': 'Vetoed a decision', 'coalition-demand': 'Made demands with a coalition', threat: 'Forced a deal with a threat' }
const lower = list => list.map(x => String(x).toLowerCase()).join(', ')
const listed = (list, n = 3) => (list.length > n ? `${list.slice(0, n).join(', ')} and ${list.length - n} more` : list.join(', '))
const perGood = o => listed(Object.entries(o ?? {}).map(([g, v]) => `${g} ${Math.round(v)}%`))
const embargo = t => `${Math.round((t.strength ?? 1) * 100)}% of the trade${t.goods ? ` in ${listed(t.goods)}` : ''}${t.regions?.length ? ` with ${listed(t.regions)}` : ''}`

const AXIS = {
  CultureLanguageSovereignty: (S, H) => `${S} must accept the culture and language of ${H} as official`,
  MilitaryCap: (S, H, t) => `${S} must keep its army under ${t.maxMen != null ? `${Number(t.maxMen).toLocaleString('en')} men` : 'an agreed size'}`,
  ForeignPolicy: (S, H) => `${S} may sign no treaty that ${H} opposes`,
  TradeAccess: (S, H, t) => (t.embargo ? `${H} stops ${embargo(t)} with ${S}` : `${S} opens its market to ${H}`),
  Fortification: (S, H, t) => `${S} ${t.mode === 'dismantle' ? 'must tear down its fortresses' : 'may build no new fortresses'}${t.regions?.length ? ` in ${listed(t.regions)}` : ''}`,
  ResourceExportBan: (S, H, t) => `${S} may not export ${t.good ?? 'the named goods'} to ${H}${(t.strength ?? 1) < 1 ? ` (${Math.round(t.strength * 100)}% stopped)` : ''}`,
  LaborMigrationBan: (S, H) => `no workers may move between ${S} and ${H}`,
  DomainVeto: (S, H, t) => `${H} may veto the laws of ${S}${t.domains?.length ? ` on ${listed(t.domains.map(d => DOMAINS[d] ?? d), 6)}` : ''}` }
export const axisText = (g, S, H) => AXIS[g.axis]?.(S, H, g.terms ?? {}) ?? `${S}: ${g.axis}`
const value = e => (e.value === null ? 'as in the general law' : e.kind === 'duties' && typeof e.value === 'boolean' ? (e.value ? 'on' : 'off') : e.value === true ? 'granted' : e.value === false ? 'withdrawn' : typeof e.value === 'number' ? (e.kind === 'duties' && e.value <= 1 ? `${Math.round(e.value * 100)}%` : String(e.value)) : JSON.stringify(e.value))

const lowerFirst = s => s.charAt(0).toLowerCase() + s.slice(1)

/** A term as a sentence about who does what. `by` put the term, `other` is the other side. */
export function termText(spec, by, other, N) {
  const both = `${N(by)} and ${N(other)}`, axes = (S, H) => (spec.axes ?? []).map(g => axisText(g, N(S), N(H))).join('; '), also = (S, H) => (spec.axes?.length ? `: ${axes(S, H)}` : ''), time = spec.duration ? `, for ${spec.duration} turns` : ''
  if (spec.kind === 'Demand' && spec.onBehalf && by !== spec.onBehalf) return termText({ ...spec, onBehalf: undefined }, spec.onBehalf, other, N)
  if (spec.kind === 'Cede') return `${N(spec.recipient === by || spec.onBehalf ? other : by)} cedes ${N(spec.province)} to ${N(spec.recipient)}`
  if (spec.kind === 'Cooperation') { const t = spec.axes?.find(g => g.axis === 'TradeAccess')?.terms
    if (t?.embargo) return `${both} stop ${embargo(t)} with ${N(t.embargo)}${time}`
    if (t?.access >= 100 && t.exemption >= 100 && !t.goods) return `${both} open their border completely to trade, without tariffs${time}`
    if (t?.access) return `${both} open ${t.access}% of their markets to each other${time}`
    if (t?.exemption) return `${both} waive ${t.exemption}% of the tariffs on ${t.goods ? `each other's ${listed(t.goods)}` : `each other's goods`}${time}`
    if (typeof t?.tariffCap === 'number' || t?.goodCaps) { const who = t.of ? `${N(t.of)} takes` : `${both} take`, own = perGood(t.goodCaps)
      return `${who} ${typeof t.tariffCap === 'number' ? `at most ${t.tariffCap}% in tariffs on ${t.of ? `the goods of ${N(t.of === by ? other : by)}` : `each other's goods`}${own ? `, except ${own}` : ''}` : `at most these tariffs: ${own}`}${time}` }
    return `${both} cooperate in ${lower(spec.cooperation ?? []) || 'trade'}${time}` }
  if (spec.kind === 'MilitaryAccess') return `${N(spec.grantor)} lets the army of ${N(spec.grantor === by ? other : by)} cross its land`
  if (spec.kind === 'Alliance') return spec.tier === 'Guarantee' ? `${N(spec.guarantor)} guarantees the safety of ${N(spec.guarantor === by ? other : by)}` : `${both} agree on ${TIER[spec.tier]}${spec.against ? ` against ${N(spec.against)}` : ''}`
  if (spec.kind === 'Dependency') { const S = spec.overlord === by ? other : by; return `${N(S)} becomes a dependency of ${N(spec.overlord)}${also(S, spec.overlord)}` }
  if (spec.kind === 'Confederation') return `${both} form a confederation${spec.spheres?.length ? ` and decide together on ${lower(spec.spheres.map(s => SPHERE[s]?.l ?? s))}` : ''}${[by, other].map(c => (spec.duties ?? []).filter(d => d.by === c)).filter(l => l.length).map(l => `; ${N(l[0].by)} ${l.map(d => dutyText(d, N, N(l[0].by === by ? other : by))).join(', ')}`).join('')}${spec.axes?.length ? `: ${axes(by, other)}, and the same the other way` : ''}`
  if (spec.kind === 'Merger') return `${N(spec.senior === by ? other : by)} joins ${N(spec.senior)} and ceases to exist`
  if (spec.kind === 'Concession') return `Grant the rebels ${LAW[spec.entry?.id] ?? spec.entry?.id}: ${value(spec.entry ?? {})}`
  if (spec.kind === 'Surrender') return 'The rebels surrender completely'
  if (spec.kind === 'Act') return `${spec.threat ? `If ${N(other)} refuses, ${N(spec.actor)} will act` : `${N(spec.actor)} promises`}: ${lowerFirst(orderText({ type: spec.act.type, params: spec.act.params, actor: { country: spec.actor } }, N, N.D).replace('Lift your special', 'Lift the special'))}`
  if (spec.kind === 'Secession') return `Let the rebels leave with the land of their nation that they hold${spec.vassal ? `; ${N(other)} becomes a dependency of their new country` : ''}`
  const s = axes(other, by); return s.charAt(0).toUpperCase() + s.slice(1) }

/** An active treaty as a sentence. */
export function treatyText(t, N) {
  if (t.kind === 'Sanction') return `${t.imposers.map(N).join(' and ')} against ${N(t.target)}: ${(t.axes ?? []).map(g => axisText(g, N(t.target), N(t.imposers[0]))).join('; ')}${t.stripsCB ? '; its causes for war are not recognised' : ''}`
  if (t.kind === 'Dependency') return termText(t, t.overlord, t.subject, N)
  const [a, b] = t.kind === 'Demand' ? [t.from, t.to] : t.tier === 'Guarantee' ? [t.parties[0], t.parties[1]] : t.parties
  return termText({ ...t, ...(t.tier === 'Guarantee' ? { guarantor: a } : {}), duration: undefined }, a, b, N) + (t.expires ? `, until turn ${t.expires}` : '') }

/** The enemy of `side` in the war an order names; `N.wars` = the wars of the game. */
const foeOf = (p, side, N) => { const w = (N.wars ?? []).find(x => x.id === p.war); return w ? N(w.a === side ? w.b : w.a) : 'their enemy' }
/** A diplomatic order as a sentence; null for any other order. `D` = the Diplomacy state, to name the talks, treaty or proposal it is about. */
export function orderText(a, N, D = {}) {
  const p = a.params ?? {}, me = a.actor?.country, n = D.negotiations?.[p.id], treaty = D.treaties?.find(t => t.id === p.id), offer = D.proposals?.find(x => x.id === p.id), them = p.with ?? (n && (n.a === me ? n.b : n.a))
  switch (a.type) {
    case 'sendTerms': { const parts = [...(p.put?.length ? [p.put.length > 2 ? `${p.put.length} terms put on the table` : p.put.map(t => termText({ axes: [], ...t }, me, n ? (n.a === me ? n.b : n.a) : p.with, N)).join('; ')] : []), ...(p.remove?.length ? [`${p.remove.length} taken off`] : []), ...(p.sign ? ['signed'] : [])]
      return `${p.war || n?.kind === 'peace' ? 'Peace Conference' : 'Talks'}${them ? ` with ${N(them)}` : ''}: ${parts.join(', ')}` }
    case 'withdrawNegotiation': return `Leave the talks${them ? ` with ${N(them)}` : ''}`
    case 'answerProposal': return `${p.accept ? 'Accept' : 'Refuse'} ${offer ? `the offer: ${termText({ axes: [], ...offer }, offer.from, offer.to, N)}` : 'their offer'}`
    case 'imposeTariff': return p.tariff === 0 && !Object.values(p.rates ?? {}).some(Boolean) ? `Lift your special tariff on the goods of ${N(p.target)}` : `Extra tariff of ${-p.tariff}% on the goods of ${N(p.target)}${p.rates ? `, except ${listed(Object.entries(p.rates).map(([g, r]) => `${g} ${-r}%`))}` : ''}`
    case 'imposeSanction': return `Sanction ${N(p.target)}: ${[...(p.axes ?? []).map(g => axisText(g, N(p.target), N(me))), ...(p.stripsCB ? ['do not recognise its causes for war'] : [])].join('; ')}`
    case 'denounceTreaty': return treaty ? `End the treaty: ${treatyText(treaty, N)}` : 'End a treaty'
    case 'improveRelations': return `Spend ${Math.round(p.amount)} on better relations with ${N(p.target)}`
    case 'grantFacilitation': return `Give ${p.qty} ${p.good} to ${N(p.to)}`
    case 'recognizeBloc': return 'Recognise a rebel movement'
    case 'forceTitularNations': return `Impose ${lower(p.nations ?? [])} as the ruling nations of ${N(p.subject)}`
    case 'proposeTreaty': return `Propose to ${N(p.to)}: ${termText({ axes: [], ...p }, me, p.to, N)}`
    case 'foreignPropaganda': return `Propaganda in ${p.region} (${N(p.target)}), ${Math.round(p.labour)} agents`
    case 'covertInfluence': return `Covert influence in ${p.region} (${N(p.target)}), ${Math.round(p.labour)} agents`
    case 'liftCovert': return 'End a covert operation'
    case 'vetoJoint': { const e = (D.joint ?? []).find(x => x.id === p.id); return `Veto ${e ? `a decision of ${N(e.by)}: ${decisionText(e, N, D)}` : 'a decision of an ally'}` }
    case 'callToWar': return `Call ${N(p.target)} to your war with ${foeOf(p, me, N)}`
    case 'interveneInWar': return `Intervene in the war of ${N(p.target)} with ${foeOf(p, p.target, N)}`
    case 'answerCall': { const c = (D.calls ?? []).find(x => x.id === p.id), by = c ? N(c.by) : 'an ally'; return p.accept ? `Join the war of ${by}` : `Refuse the call to war of ${by}` }
    case 'answerConsent': { const c = (D.consents ?? []).find(x => x.id === p.id); return !c ? 'Answer a question of consent' : p.accept ? `Agree to the treaty of ${N(c.of)} with ${N(c.with)}` : `Refuse the treaty of ${N(c.of)} with ${N(c.with)}` }
    case 'declareWar': return `Declare war on ${N(p.target)}`
    default: return null } }
const DECISION = { setTaxLaw: 'change the tax law', setTariff: 'change the general tariff', reorganizeRegions: 'redraw regions', transferProvinces: 'move provinces between regions', setControlAllocation: 'move administrative control', setMobilityGap: 'change who may move between estates', declareConvergence: 'merge two nations in law', annexProvince: 'annex an occupied province' }
/** A waiting or vetoed decision of a confederate (`state.diplomacy.joint`) as a phrase. */
export const decisionText = (e, N, D) => orderText({ ...e.order, actor: { country: e.by } }, N, D) ?? DECISION[e.order.type] ?? e.order.type.replace(/([A-Z])/g, ' $1').toLowerCase()
