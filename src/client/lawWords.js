// client/lawWords.js — every Right and Duty in human words for the law screens (ui__kb, Interaction Principle 6): its name, the group it is listed under, and what it does.
// `inert` = the engine reads it for Prestige only so far; the screens say so instead of promising an effect.
export const RIGHT_GROUPS = ['Say in government', 'Trade and money', 'Freedom and courts', 'Arms and land']
const right = (group, name, doc, inert = false) => ({ group: RIGHT_GROUPS[group], name, doc, inert })
export const RIGHT = {
  CouncilRegional: right(0, 'Assembly seat', 'A place in the Assembly of their region, if there is one; if not, they claim it. They speak and vote only on the matters ticked below.'),
  CouncilNational: right(0, 'Council seat', 'A place in the Council, which sits for the whole country, if there is one. They speak and vote only on the matters ticked below.'),
  Petition: right(0, 'Petition', 'Their issues reach the council sooner, and refusing to hear them costs more. (Everybody may ask for a better life without it: see Petitions under Polity, Questions.)'),
  'Veto.war': right(0, 'Veto over war', 'They can refuse a declaration of war or an annexation.'),
  'Veto.treaty': right(0, 'Veto over foreign policy', 'They can refuse what you sign with other countries.'),
  'Veto.taxLaw': right(0, 'Veto over taxes', 'They can refuse taxes and tariffs.'),
  'Veto.market': right(0, 'Veto over markets', 'They can refuse requisitions, border rules and limits on trade.'),
  'Veto.skilledLabour': right(0, 'Veto over skilled labour', 'They can refuse laws on skilled trades.'),
  'Veto.administration': right(0, 'Veto over administration', 'They can refuse changes to seats, levies, local courts, moving between estates and regions.'),
  'Veto.retinue': right(0, 'Veto over Military', 'They can refuse laws on retinues, and the call-up of their own people and of those who owe them Corvee. In a war they refuse less often.'),
  'Veto.autonomyTitular': right(0, 'Veto: National autonomy', 'They can refuse a change of the ruling nations or of the policy toward a nation.'),
  MarketAccess: right(1, 'Use of the market', 'Without it they can buy nothing on the market and live on what they are given.'),
  ForeignTradeAccess: right(1, 'Trade abroad', 'Their goods may leave the country and they may buy foreign goods. Without it they trade at home only. In a shortage their goods can leave too.'),
  TariffExemption: right(1, 'Freedom from tariffs', 'They pay no state tariffs on the ticked goods they buy from abroad or from other regions of the country. You lose that income; those who still pay see it as unfair.'),
  Lending: right(1, 'Lending money', 'They may lend, to people and to the Government. Without it there is less credit.'),
  Minting: right(1, 'Minting coin', 'They buy precious metal and coin it for a profit. More coins raise prices.'),
  TradeInfraConstruction: right(1, 'Building trade roads', 'The rich among them build roads and depots with their own money.'),
  MovementAutonomy: right(2, 'Freedom to move', 'They may leave their region. Forcing them to resettle breaks this right.'),
  EstateMobility: right(2, 'Moving between estates', 'How many of those who may change estate do so. The limits are set under Estates.'),
  MarriageAutonomy: right(2, 'Freedom to marry', 'They marry as they like, also into other estates. Without it they obey more easily, but are unhappier and seldom change estate.'),
  LegalImmunity: right(2, 'Immunity from courts', 'Your courts can not touch them. They feel safe and free, you hold them less firmly, and their neighbours feel less safe.'),
  LocalJurisdiction: right(2, 'Own local courts', 'They judge their neighbours, and take a toll on the goods that enter their trade zone.'),
  SkilledLabourPermissions: right(2, 'Access to skilled trades', 'The trades they may work in. Nobody works in a closed trade: those people slowly learn another, and the others in the trade earn more. Farming is always open.'),
  Retinue: right(3, 'Retinue', 'The share of their own trained men who serve them. If they rebel, these men fight you.'),
  Settlement: right(3, 'Settling new land', 'They may claim and settle land that nobody owns.'),
}
export const DUTY = {
  Levy: { name: 'Military levy', doc: 'The share of their trained men you can call up.' },
  Requisition: { name: 'Requisition', doc: 'The Government takes this share of the goods you choose by force, in war and in peace. They go into your stock, and you use them as you like: for your armies, for grants or for sale. Requisitions of several laws add up.' },
  Demotion: { name: 'Demotion for debt', doc: 'Those who owe more than they own sink to a lower estate. You gain some Control, they resent it for long.' },
  SkilledLabourDuty: { name: 'Skilled work for the state', doc: 'This share of the goods you choose goes from their workshops into your stock, unpaid, before anything is sold.' },
  Corvee: { name: 'Corvee', doc: "This share of the labour pools you choose works unpaid: for the suzerains you name. The state's part goes into roads, depots and ruined fortresses." },
  RoadWork: { name: 'Road building', doc: 'This share of all their work, except soldiers, builds roads in their region, unpaid. A suzerain does not change that.' },
  Hospitality: { name: 'Housing officials and troops', doc: 'They feed your troops who stand in their region: up to 30% of what an army needs, at their own cost.' },
  LoyaltyOath: { name: 'Oath of loyalty', doc: 'They obey more of their own will, but every disappointment grows larger.' },
  Taxation: { name: 'Taxes', doc: 'Set under Taxes.' },
}
export const lawWord = (kind, id) => (kind === 'rights' ? RIGHT : DUTY)[id] ?? { name: id, doc: '', group: RIGHT_GROUPS[2] }
/** The body behind the ids 'empire:<Country>' and 'region:<Region>' (designer, 2026-12-28): the Council sits for the whole Country, an Assembly for one Region. */
export const bodyName = list => { const l = [list].flat().filter(Boolean); return !l.length ? '—' : l[0].startsWith('empire') ? 'Council' : l.length > 1 ? `Assemblies of ${l.map(x => x.slice(7)).join(', ')}` : `Assembly of ${l[0].slice(7)}` }
/** What a seat may speak on, and what a Veto covers. */
export const DOMAIN = { war: 'war', treaty: 'foreign policy', taxLaw: 'taxes', market: 'markets', skilledLabour: 'skilled labour', administration: 'administration', retinue: 'retinues', autonomyTitular: 'national autonomy' }
/** The strength of a Veto; `true` in older laws is a strong one. */
export const VETO_LEVEL = { strong: 'strong', true: 'strong', weak: 'weak' }
export const POLICY = [
  { v: 'none', l: 'No policy', doc: 'They change at their own pace.' },
  { v: 'accommodate', l: 'Respect their ways', doc: 'They feel safer in their identity. It holds some of your Coordination every turn.' },
  { v: 'fund_culture', l: 'Fund their culture', doc: 'They get more of the culture that is made, and become like you more slowly.' },
  { v: 'language_policy', l: 'One official language', doc: 'They become like you faster, and their identity suffers a little.' },
  { v: 'suppress', l: 'Suppress', doc: 'They become like you fastest, and their identity suffers much.' },
]
/** The value of the law window that holds the suzerains of a Corvee, joined by commas; `CROWN` = the state (as `STATE` in polity/standIn.js). */
export const LORD = 'lord.Corvee', CROWN = 'state'
