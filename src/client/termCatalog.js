// client/termCatalog.js — every term the rules allow between two sides, as an offer the Negotiation screen can draw (ui__kb, Negotiation Screen; Interaction Principles 4-6). Pure: no DOM, nothing here changes the game state.
// Offer = { id, group, name, doc, many?, fields(values) -> [field], build(values) -> spec, read(spec) -> values | null }; `values` starts from the fields' defaults.
// Field = { name, label, type, def, doc?, ... }: `choice` {options: [{v, l, doc?}]}, `ticks` {options}, `number` {min, max, step, unit}, `goods` (value {all, by: {good: n}}; {max, unit, noAll?}), `regions` {country}.
import { bestCBRank, armyMen } from '../modules/diplomacy/readouts.js'
import { treatiesOf, partiesOf, countryIds, isCountry } from '../modules/diplomacy/common.js'
import { tariffRate } from '../modules/diplomacy/tradeActs.js'
import { isPeace, isInternal, otherOf } from '../modules/diplomacy/negotiation.js'
import { SPHERES, turnIncome } from '../modules/diplomacy/confederation.js'
import { LAW, DOMAINS, DUTY, SPHERE } from './termWords.js'

const sum = a => a.reduce((s, x) => s + x, 0)
const landOwners = ctx => Object.values(ctx.state.world.provinces).map(p => p.owner)
/** What crossed the border between two Countries last turn, in Wealth: {out: {good: from a to b}, in: {good: from b to a}}. */
export function pairTrade(ctx, a, b) {
  const T = ctx.state.economy?.lastTrade, out = {}, back = {}, owner = z => T.zones?.[z]?.owner
  for (const [edge, goods] of Object.entries(T?.value ?? {})) { const [from, to] = edge.split('~'), into = owner(from) === a && owner(to) === b ? out : owner(from) === b && owner(to) === a ? back : null
    if (into) for (const [g, v] of Object.entries(goods)) into[g] = (into[g] ?? 0) + v }
  return { out, in: back, total: sum(Object.values(out)) + sum(Object.values(back)) } }
/** One row per good for a slider list, most traded first: what `me` and `them` charge each other now (percent) and last turn's trade. */
export function goodsRows(ctx, me, them) {
  const t = pairTrade(ctx, me, them)
  return Object.keys(ctx.ruleset.goods ?? {}).map(g => ({ good: g, mine: Math.round(100 * tariffRate(ctx, me, them, g)), theirs: Math.round(100 * tariffRate(ctx, them, me, g)), out: t.out[g] ?? 0, in: t.in[g] ?? 0 })).sort((x, y) => y.out + y.in - x.out - x.in) }

/** The third Countries that matter to a deal between two: those bordering one of them, at war with one, or bound to one by a treaty or a cause for war. */
export function thirdCountries(ctx, a, b) {
  const P = ctx.state.world.provinces, near = new Set()
  for (const [id, p] of Object.entries(P)) if (p.owner === a || p.owner === b) for (const q of ctx.derive.worldmap.neighbors(id)) if (P[q]?.owner) near.add(P[q].owner)
  for (const w of ctx.state.war.wars) if (!w.ended) for (const [x, y] of [[w.a, w.b], [w.b, w.a]]) if (x === a || x === b) near.add(y)
  for (const t of treatiesOf(ctx)) { const ps = partiesOf(t); if (ps.includes(a) || ps.includes(b)) ps.forEach(x => near.add(x)) }
  const alive = new Set(landOwners(ctx))
  return countryIds(ctx).filter(c => c !== a && c !== b && isCountry(ctx, c) && alive.has(c) && (near.has(c) || bestCBRank(ctx, a, c) || bestCBRank(ctx, b, c))) }

export const TIERS = [{ v: 'Defensive', l: 'Defensive pact', doc: 'Neither attacks the other, and each joins when the other is attacked.' },
  { v: 'StandingOffensive', l: 'Standing offensive alliance', doc: 'Neither attacks the other, and each joins every war of the other.' }]
const AXIS_OPTIONS = [
  { v: 'ForeignPolicy', l: 'Foreign policy', doc: 'It signs no treaty the other opposes, and its land can be ceded by the other in a peace.' }, { v: 'MilitaryCap', l: 'Limit on the army', doc: 'Its army may not pass the size set below.' },
  { v: 'DomainVeto', l: 'Veto over its laws', doc: 'The other may refuse its laws in the chosen fields while it thinks badly of it.' }, { v: 'CultureLanguageSovereignty', l: 'Culture and language', doc: 'The other chooses its ruling nations.' },
  { v: 'Fortification', l: 'Fortresses', doc: 'No new fortresses, or none at all.' }, { v: 'ResourceExportBan', l: 'Export of goods', doc: 'Trade in the chosen goods between the two stops.' }, { v: 'LaborMigrationBan', l: 'Closed to workers', doc: 'No people move between the two.' }]
const DURATION = { name: 'duration', label: 'Lasts', type: 'number', min: 0, max: 100, step: 1, def: 0, unit: 'turns', doc: '0 = until one side ends it.' }
const EMBARGO = { name: 'stop', label: 'Trade to stop', type: 'goods', max: 100, unit: '%', def: { all: 100, by: {} } }

/** A `goods` value as TradeAccess embargo terms, one per strength: [{embargo, strength, goods?, regions?}]. */
export function embargoAxes(country, stop, regions, goods) {
  const by = Object.entries(stop.by ?? {}).filter(([, v]) => v !== stop.all), extra = regions?.length ? { regions } : {}
  if (!by.length) return stop.all > 0 ? [{ axis: 'TradeAccess', terms: { embargo: country, strength: stop.all / 100, ...extra } }] : []
  const groups = new Map(); for (const g of goods) { const v = stop.by?.[g] ?? stop.all; if (v > 0) groups.set(v, [...(groups.get(v) ?? []), g]) }
  return [...groups].map(([v, list]) => ({ axis: 'TradeAccess', terms: { embargo: country, strength: v / 100, goods: list, ...extra } })) }
/** The reverse of `embargoAxes`: {stop, regions}. */
export function readEmbargo(axes) {
  const terms = axes.filter(g => g.axis === 'TradeAccess' && g.terms?.embargo).map(g => g.terms), whole = terms.find(t => !t.goods)
  return { stop: { all: whole ? Math.round((whole.strength ?? 1) * 100) : 0, by: Object.fromEntries(terms.filter(t => t.goods).flatMap(t => t.goods.map(g => [g, Math.round((t.strength ?? 1) * 100)]))) }, regions: terms[0]?.regions ?? [] } }

/** The fields and the axes of a bundle of concessions (`S` gives something up). */
function axisFields(ctx, v, S) {
  const has = a => (v.axes ?? []).includes(a), men = Math.round(armyMen(ctx, S))
  return [has('MilitaryCap') && capField(men), has('DomainVeto') && DOMAIN_FIELD, has('Fortification') && FORT_FIELD, has('ResourceExportBan') && BAN_FIELD].filter(Boolean) }
const capField = men => ({ name: 'maxMen', label: 'Largest army', type: 'number', min: 0, max: Math.max(2000, Math.ceil(men * 1.5 / 100) * 100), step: 100, def: Math.max(1000, Math.round(men / 200) * 100), unit: 'men', doc: `It has ${men.toLocaleString('en')} men in the field now.` })
const DOMAIN_FIELD = { name: 'domains', label: 'Fields of law', type: 'ticks', options: Object.entries(DOMAINS).map(([v, l]) => ({ v, l })), def: ['war', 'treaty'] }
const FORT_FIELD = { name: 'mode', label: 'Fortresses', type: 'choice', options: [{ v: 'ban', l: 'Build no new ones', doc: 'What stands may stay.' }, { v: 'dismantle', l: 'Tear all down', doc: 'Every fortress on the land concerned is removed at once.' }], def: 'ban' }
const BAN_FIELD = { name: 'ban', label: 'Goods', type: 'goods', max: 100, unit: '%', noAll: true, def: { all: 0, by: {} }, doc: 'How much of the trade in each good stops. Each good counts as one more demand.' }
const axisSpec = (axis, v) => (axis === 'MilitaryCap' ? [{ axis, terms: { maxMen: v.maxMen } }] : axis === 'DomainVeto' ? [{ axis, terms: { domains: v.domains } }] : axis === 'Fortification' ? [{ axis, terms: { mode: v.mode, ...(v.regions?.length ? { regions: v.regions } : {}) } }]
  : axis === 'ResourceExportBan' ? Object.entries(v.ban?.by ?? {}).filter(([, s]) => s > 0).map(([good, s]) => ({ axis, terms: { good, strength: s / 100 } })) : [{ axis, terms: {} }])
function readAxes(axes = []) {
  const t = a => axes.find(g => g.axis === a)?.terms, bans = axes.filter(g => g.axis === 'ResourceExportBan'), cap = t('MilitaryCap')?.maxMen, fort = t('Fortification'), veto = t('DomainVeto')
  return { axes: [...new Set(axes.map(g => g.axis))], ...(cap != null ? { maxMen: cap } : {}), ...(veto ? { domains: veto.domains ?? [] } : {}), ...(fort ? { mode: fort.mode ?? 'ban', regions: fort.regions ?? [] } : {}),
    ...(bans.length ? { ban: { all: 0, by: Object.fromEntries(bans.map(g => [g.terms.good, Math.round((g.terms.strength ?? 1) * 100)])) } } : {}) } }

// ---- a confederation: joint spheres, and what each side takes on (values are kept per side: duties_me, money_me, goods_me, ...)
const DUTY_KINDS = Object.keys(DUTY)
function dutyFields(ctx, v, side, c, name) {
  const has = k => (v[`duties_${side}`] ?? []).includes(k), g = ctx.state.admin?.governments?.[c] ?? {}, ledger = Math.max(0, Math.round(g.ledger ?? 0)), income = Math.round(turnIncome(ctx, c)), top = Math.max(100, ledger, income), step = top > 2000 ? 10 : 1
  const share = (k, label, doc) => has(k) && { name: `${k}_${side}`, label, type: 'number', min: 5, max: 100, step: 5, def: 50, unit: '%', doc }
  return [{ name: `duties_${side}`, label: name, type: 'ticks', options: DUTY_KINDS.map(k => ({ v: k, l: DUTY[k].l, doc: DUTY[k].doc })), def: [] },
    has('money') && { name: `money_${side}`, label: 'Money each turn', type: 'number', min: step, max: Math.ceil(top / step) * step, step, def: Math.max(step, Math.round(income / 10 / step) * step), unit: '', doc: `The treasury holds ${ledger.toLocaleString('en')} now and took in ${income.toLocaleString('en')} last turn.` },
    has('good') && { name: `goods_${side}`, label: 'Goods each turn', type: 'goods', noAll: true, def: { all: 0, by: {} }, unit: '', stock: { ...g.inventory }, max: Math.max(100, ...Object.values(g.inventory ?? {}).map(Math.ceil)), doc: 'Taken from the government stock. What is missing there on the day is a broken promise.' },
    share('information', 'Observation lent', 'This share of its watch also guards the other against agents.'), share('support', 'Support lent', 'This share of its good name counts for the other in talks.')].filter(Boolean) }
const dutyList = (v, side, by) => (v[`duties_${side}`] ?? []).flatMap(kind => (kind === 'good' ? (l => (l.length ? l : [{ by, kind, amount: 0 }]))(Object.entries(v[`goods_${side}`]?.by ?? {}).filter(([, q]) => q > 0).map(([good, amount]) => ({ by, kind, good, amount })))
  : [{ by, kind, ...(['money', 'information', 'support'].includes(kind) ? { amount: v[`${kind}_${side}`] } : {}) }]))
function readDuties(duties = [], side, by) {
  const mine = duties.filter(d => d.by === by), out = { [`duties_${side}`]: [...new Set(mine.map(d => d.kind))] }
  for (const d of mine) if (d.kind === 'good') (out[`goods_${side}`] ??= { all: 0, by: {} }).by[d.good] = d.amount; else if (d.amount) out[`${d.kind}_${side}`] = d.amount
  return out }

/** The offers of the side `me` on the table `n`. `N(id)` gives names. */
export function offers(ctx, n, me, N = x => x) {
  if (isInternal(n)) return internalOffers(ctx, n)
  const them = otherOf(n, me), peace = isPeace(n), third = thirdCountries(ctx, me, them), goods = Object.keys(ctx.ruleset.goods ?? {}), side = (l, doc) => [{ v: them, l: l(N(them)), doc }, { v: me, l: l('You') }]
  const trade = (terms, v) => ({ kind: 'Cooperation', cooperation: ['Trade'], axes: [{ axis: 'TradeAccess', terms }], ...(v.duration > 0 ? { duration: v.duration } : {}) })
  const whole = s => { const t = access(s); return !!t && t.access >= 100 && t.exemption >= 100 && !t.goods }
  const access = s => s.kind === 'Cooperation' && s.axes?.find(g => g.axis === 'TradeAccess')?.terms
  const against = { name: 'third', label: 'Against', type: 'choice', options: third.map(c => ({ v: c, l: N(c) })), def: third[0] }
  const demand = (id, axis, name, doc, fields = () => []) => ({ id, group: 'Demands', name, doc, fields, build: v => ({ kind: 'Demand', axes: axisSpec(axis, v) }), read: s => (s.kind === 'Demand' && s.axes?.every(g => g.axis === axis) ? readAxes(s.axes) : null) })
  const regions = { name: 'regions', label: 'Where', type: 'regions', country: them, def: [], doc: 'Nothing ticked = everywhere.' }
  const list = [
    { id: 'ceiling', group: 'Trade', name: 'Limit tariffs', doc: 'A highest tariff on the goods crossing your border, for all goods or good by good.', fields: () => [{ name: 'who', label: 'Bound side', type: 'choice', options: [{ v: 'both', l: 'Both sides' }, { v: them, l: `Only ${N(them)}` }, { v: me, l: 'Only you' }], def: 'both' },
        { name: 'caps', label: 'Highest tariff', type: 'goods', max: 100, unit: '%', def: { all: 1, by: {} } }, DURATION],
      build: v => trade({ tariffCap: v.caps.all, ...(Object.keys(v.caps.by).length ? { goodCaps: v.caps.by } : {}), ...(v.who === 'both' ? {} : { of: v.who }) }, v),
      read: s => { const t = access(s); return t && (typeof t.tariffCap === 'number' || t.goodCaps) ? { who: t.of ?? 'both', caps: { all: t.tariffCap ?? 100, by: { ...t.goodCaps } }, duration: s.duration ?? 0 } : null } },
    { id: 'openBorder', group: 'Trade', name: 'Open the border completely', doc: 'No tariffs either way and full access: the trade zones on both sides can grow into one market with one price.', fields: () => [DURATION],
      build: v => trade({ access: 100, exemption: 100 }, v), read: s => (whole(s) ? { duration: s.duration ?? 0 } : null) },
    { id: 'exemption', group: 'Trade', name: 'Waive tariffs', doc: 'Both sides drop a share of whatever tariffs they set, now and later.', fields: () => [{ name: 'share', label: 'Share waived', type: 'number', min: 1, max: 100, step: 1, def: 100, unit: '%' }, { name: 'only', label: 'Only these goods', type: 'ticks', options: goods.map(g => ({ v: g, l: g })), def: [], doc: 'Nothing ticked = every good.', long: true }, DURATION],
      build: v => trade({ exemption: v.share, ...(v.only.length ? { goods: v.only } : {}) }, v), read: s => { const t = access(s); return t?.exemption ? { share: t.exemption, only: t.goods ?? [], duration: s.duration ?? 0 } : null } },
    { id: 'market', group: 'Trade', name: 'Open the markets', doc: 'Merchants carry goods over the border for a smaller gain in price, so more is traded.', fields: () => [{ name: 'share', label: 'How open', type: 'number', min: 1, max: 100, step: 1, def: 100, unit: '%' }, DURATION],
      build: v => trade({ access: v.share }, v), read: s => { const t = access(s); return t?.access ? { share: t.access, duration: s.duration ?? 0 } : null } },
    { id: 'cooperation', group: 'Trade', name: 'Cooperate', doc: 'A treaty of friendship without duties. Your people welcome it.', fields: () => [{ name: 'fields', label: 'In', type: 'ticks', options: ['Trade', 'Science', 'Culture'].map(v => ({ v, l: v })), def: ['Trade'] }],
      build: v => ({ kind: 'Cooperation', cooperation: v.fields, axes: [] }), read: s => (s.kind === 'Cooperation' && !s.axes?.length ? { fields: s.cooperation ?? [] } : null) },
    { id: 'jointEmbargo', group: 'Trade', name: 'Embargo a third country together', doc: 'Both of you stop trading with it.', many: true, missing: third.length ? null : 'no other country has to do with either of you', fields: () => [against, EMBARGO], build: v => ({ kind: 'Cooperation', cooperation: ['Trade'], axes: embargoAxes(v.third, v.stop, null, goods) }),
      read: s => { const t = access(s); return t?.embargo ? { third: t.embargo, ...readEmbargo(s.axes) } : null } },
    { id: 'neutrality', group: 'Security', name: 'Military', doc: 'Benevolent neutrality: neither attacks the other, and neither has to fight for the other.', fields: () => [], build: () => ({ kind: 'Alliance', tier: 'BenevolentNeutrality', axes: [] }), read: s => (s.kind === 'Alliance' && s.tier === 'BenevolentNeutrality' ? {} : null) },
    { id: 'alliance', group: 'Security', name: 'Alliance', doc: 'A higher step replaces the lower ones, benevolent neutrality included.', fields: () => [{ name: 'tier', label: 'How close', type: 'choice', options: TIERS, def: 'Defensive' }], build: v => ({ kind: 'Alliance', tier: v.tier, axes: [] }), read: s => (s.kind === 'Alliance' && TIERS.some(t => t.v === s.tier) ? { tier: s.tier } : null) },
    { id: 'guarantee', group: 'Security', name: 'Guarantee of safety', doc: 'The guarantor joins when the other is attacked, and owes nothing in return.', fields: () => [{ name: 'who', label: 'Guarantor', type: 'choice', options: side(x => x), def: them }], build: v => ({ kind: 'Alliance', tier: 'Guarantee', guarantor: v.who, axes: [] }), read: s => (s.tier === 'Guarantee' ? { who: s.guarantor } : null) },
    { id: 'coalition', group: 'Security', name: 'Coalition against a third country', doc: 'Each joins the other\u2019s attack on it.', many: true, missing: third.length ? null : 'no other country has to do with either of you', fields: () => [against], build: v => ({ kind: 'Alliance', tier: 'Coalition', against: v.third, axes: [] }), read: s => (s.tier === 'Coalition' ? { third: s.against } : null) },
    ...(peace ? [] : [{ id: 'passage', group: 'Security', name: 'Passage for the army', doc: 'Armies may be supplied across the land of the side that grants it.', fields: () => [{ name: 'who', label: 'Granted by', type: 'choice', options: side(x => x), def: them }], build: v => ({ kind: 'MilitaryAccess', grantor: v.who, axes: [] }), read: s => (s.kind === 'MilitaryAccess' ? { who: s.grantor } : null) }]),
    { id: 'dependency', group: 'Status', name: 'Dependency', doc: 'One side becomes the overlord of the other and receives the powers ticked here.', fields: v => [{ name: 'overlord', label: 'Overlord', type: 'choice', options: [{ v: me, l: 'You' }, { v: them, l: N(them) }], def: me }, { name: 'axes', label: 'Powers of the overlord', type: 'ticks', options: AXIS_OPTIONS, def: ['ForeignPolicy'] }, ...axisFields(ctx, v, v.overlord === them ? me : them)],
      build: v => ({ kind: 'Dependency', overlord: v.overlord, axes: v.axes.flatMap(a => axisSpec(a, v)) }), read: s => (s.kind === 'Dependency' ? { overlord: s.overlord, ...readAxes(s.axes) } : null) },
    { id: 'confederation', group: 'Status', name: 'Confederation', doc: 'Neither attacks the other, and both count as one side in talks. You decide the chosen matters together, and each side takes on what it is willing to.',
      fields: v => [{ name: 'spheres', label: 'Decided together', type: 'ticks', options: SPHERES.map(d => ({ v: d, l: SPHERE[d].l, doc: SPHERE[d].doc })), def: ['war', 'treaty'], doc: 'In these matters each of you may veto a decision of the other.' }, ...dutyFields(ctx, v, 'me', me, 'You take on'), ...dutyFields(ctx, v, 'them', them, `${N(them)} takes on`)],
      build: v => ({ kind: 'Confederation', axes: [], spheres: v.spheres, duties: [...dutyList(v, 'me', me), ...dutyList(v, 'them', them)] }), read: s => (s.kind === 'Confederation' ? { spheres: s.spheres ?? [], ...readDuties(s.duties, 'me', me), ...readDuties(s.duties, 'them', them) } : null) },
    ...(peace ? [] : [{ id: 'merger', group: 'Status', name: 'Merger', doc: 'The two become one country at once. It cannot be undone.', fields: () => [{ name: 'senior', label: 'Remaining country', type: 'choice', options: side(x => x).reverse(), def: me }], build: v => ({ kind: 'Merger', senior: v.senior, axes: [] }), read: s => (s.kind === 'Merger' ? { senior: s.senior } : null) }]),
    demand('foreignPolicy', 'ForeignPolicy', 'Foreign policy', 'They sign no treaty you oppose.'), demand('armyCap', 'MilitaryCap', 'Limit their army', 'Their army may not pass this size.', () => [capField(Math.round(armyMen(ctx, them)))]),
    demand('forts', 'Fortification', 'Their fortresses', 'No new fortresses, or none at all.', () => [FORT_FIELD, regions]), demand('domainVeto', 'DomainVeto', 'A veto over their laws', 'You may refuse their laws in these fields.', () => [DOMAIN_FIELD]),
    demand('culture', 'CultureLanguageSovereignty', 'Culture and language', 'They accept yours as official.'), demand('exportBan', 'ResourceExportBan', 'Stop their export of goods', 'Trade in these goods between you stops.', () => [BAN_FIELD]), demand('labour', 'LaborMigrationBan', 'Close the border to workers', 'No people move between your countries.'),
    ...(peace ? [{ id: 'sanction', group: 'Demands', name: 'Embargo on them after the war', doc: 'You go on limiting trade with them, and they accept it.', fields: () => [EMBARGO, regions], build: v => ({ kind: 'Sanction', axes: embargoAxes(them, v.stop, v.regions, goods) }), read: s => (s.kind === 'Sanction' ? readEmbargo(s.axes) : null) }] : [])]
  return list }

/** Duties that name goods, trades or a second party: they are not introduced through a peace. */
const NEEDS_PICKS = ['Taxation', 'Requisition', 'SkilledLabourDuty', 'Demotion']
/** What a Government can put to its rebels: every Right they lack, every Duty they bear, and secession. */
function internalOffers(ctx, n) {
  const bloc = ctx.state.war.blocs?.[ctx.state.war.wars.find(w => w.id === n.war)?.b], key = bloc && Object.values(ctx.state.polity.cells).find(c => c.flags?.rebel === bloc.id)?.key
  const entry = (kind, id, def) => { const cur = key && (kind === 'rights' ? ctx.derive.polity.right(key, id) : ctx.derive.polity.duty(key, id, 0)), type = def.valueType, sworn = kind === 'duties' && type === 'bool', rate = kind === 'duties' && !sworn, now = typeof cur === 'number' ? cur : 0
    if (type === 'bitmask' || (sworn ? cur !== true : type === 'bool' && cur === true && kind !== 'rights') || (type === 'veto' && [true, 'strong'].includes(cur)) || (type === 'scopeList' && cur) || (rate && !(now > 0) && ((cur && typeof cur === 'object') || NEEDS_PICKS.includes(id)))) return null
    // a term may also be worse for them than what they have: they weigh it like the rest (designer 2026-12-29). Such a law holds for the rebels alone.
    const top = rate ? 100 : Math.max(1, now + 1), held = type === 'bool' && cur === true, only = Object.values(ctx.state.polity.cells).filter(c => c.flags?.rebel === bloc?.id).map(c => c.key).sort(), scope = { kind: 'group', cells: only }, worse = x => kind === 'duties' ? x > now : x < now
    return { id: `${kind}:${id}`, group: kind === 'duties' ? (sworn || now > 0 ? 'Lighter duties' : 'New duties') : held ? 'Rights withdrawn' : 'New rights', name: LAW[id] ?? id, doc: held ? 'They have it now; it would be withdrawn from them.' : sworn ? 'They are bound by it now; it would be lifted.' : rate ? `They bear ${+(now * 100).toFixed(1)}% now.` : typeof cur === 'number' ? `It stands at ${cur} now.` : 'They do not have it now.',
      fields: () => (type === 'bool' || type === 'veto' || type === 'scopeList' ? [] : [{ name: 'value', label: 'New value', type: 'number', min: 0, max: +top.toFixed(2), step: rate ? 1 : 0.1, def: rate ? (now > 0 ? 0 : 10) : top, unit: rate ? '%' : '', doc: rate && now > 0 ? `Above ${+(now * 100).toFixed(1)}% it is a heavier burden, for the rebels alone.` : null }]),
      build: v => { const value = held || sworn ? false : type === 'veto' ? 'strong' : type === 'bool' || type === 'scopeList' ? true : rate ? v.value / 100 : v.value; return { kind: 'Concession', entry: { kind, id, value, ...(held || (typeof value === 'number' && worse(value)) ? { scope } : {}) } } },
      read: s => (s.kind === 'Concession' && s.entry?.kind === kind && s.entry.id === id ? (typeof s.entry.value === 'number' ? { value: rate ? s.entry.value * 100 : s.entry.value } : {}) : null) } }
  return [...Object.entries(ctx.ruleset.rights ?? {}).map(([id, d]) => entry('rights', id, d)), ...Object.entries(ctx.ruleset.duties ?? {}).map(([id, d]) => entry('duties', id, d))].filter(Boolean)
    .concat({ id: 'secession', group: 'Secession', name: 'Let them leave', doc: 'The rebels found their own country on the land of their nation that they hold. The rest returns to you.', fields: () => [], build: () => ({ kind: 'Secession' }), read: s => (s.kind === 'Secession' ? {} : null) },
      { id: 'surrender', group: 'Complete surrender', name: 'Complete surrender', doc: 'The rebels admit that they lost the war, lay down their arms and get nothing. No other term can stand beside it.', fields: () => [], build: () => ({ kind: 'Surrender' }), read: s => (s.kind === 'Surrender' ? {} : null) }) }

/** The starting values of an offer; fields that appear only for some choices get theirs when they appear. */
export function valuesOf(offer, v = {}) { let out = { ...v }; for (let i = 0; i < 3; i++) for (const f of offer.fields(out)) if (out[f.name] === undefined) out = { ...out, [f.name]: structuredClone(f.def) }; return out }
/** The offer and values that would build a term already on the table, or null. */
export function reopen(list, spec) { for (const o of list) { const v = o.read(spec); if (v) return { offer: o.id, values: valuesOf(o, v) } } return null }
