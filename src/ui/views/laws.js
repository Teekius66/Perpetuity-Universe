// ui/views/laws.js — the law windows (ui__kb, Laws and Interaction Principles): one window for each law of the Country. Choose the people it is for, set it, see it checked and what it does next turn, enact. `openLaws` is the list of all laws, each opening its own window.
import { h } from '../dom.js'
import { app, renderAll } from '../app.js'
import { slider } from '../bundleForm.js'
import { forceHint } from '../sayPanel.js'
import { whyRefused, vetoNames } from '../vetoBars.js'
import { PANELS, LAW_IDS, inRules, whoCard, blankEditor } from './measures.js'
import { actText } from './debate.js'
import { measureFacts } from '../../client/measureFacts.js'
import { realmFacts, checkLaws, lawOrders, lawEffect, subjectOf, LawForecast } from '../../client/lawBook.js'
import { POLICY, RIGHT_GROUPS, bodyName, lawWord } from '../../client/lawWords.js'

const num = x => (Math.abs(x) < 10 ? +x.toFixed(2) : Math.round(x)).toLocaleString('en'), pct = x => `${+(x * 100).toFixed(1)}%`
const given = (V, k) => V[k] !== undefined && V[k] !== ''
const hint = (...lines) => h('div', { class: 'deb-hint' }, lines.filter(Boolean).map(l => h('div', null, l)))
/** A slider over a value in force; it changes nothing until it is moved, and "Don't change" puts it back. `note(value, changed)` = the lines under it. */
function setting(V, key, f, now, note) {
  const el = h('div'), draw = () => { const on = given(V, key), v = on ? Number(V[key]) : now ?? Math.max(f.min ?? 0, 0)
    el.replaceChildren(h('span', { class: on ? '' : 'deb-same' }, slider(f, v, x => { V[key] = String(x); draw(); el.dispatchEvent(new Event('change', { bubbles: true })) }, key)), on ? h('button', { onclick: () => { delete V[key]; draw() } }, 'Don’t change') : '', hint(...note(v, on))) }
  draw(); return el }
const choices = (V, key, now, options) => h('div', { class: 'bf-options' }, options.map(o => h('label', null, h('input', { type: 'radio', name: `law.${key}`, value: o.v, checked: (V[key] ?? now) === o.v, onchange: () => { if (o.v === now) delete V[key]; else V[key] = o.v } }), ` ${o.l}`, h('span', { class: 'muted' }, ` ${o.doc}`))))
const field = (label, ...kids) => h('div', { class: 'bf-field' }, h('div', { class: 'bf-label' }, label), h('div', null, kids))

const nationLine = (n, ...kids) => h('div', { class: 'law-entry', 'data-nation': n.nation }, h('b', null, n.nation), h('span', { class: 'muted' }, ` ${num(n.people)} people, ${pct(n.share)} of the country`), kids)

/** The laws without a panel in the Debate Screen; same contract as `PANELS`, with `P.realm` = `realmFacts`. */
const OWN = {
  border: { title: 'Open border', help: 'For the whole country. It works at once.',
    body: ({ realm: R }, V) => field('Open border', setting(V, 'open', { label: 'Open border', min: 0, max: 100, step: 5, unit: '%' }, Math.round(R.openness * 100), v => [`At ${v}%, trade, loans and movement with other countries run at ${v}% of what they could be; at 0% nothing crosses.`, R.trade ? `Last turn you bought goods for ${num(R.trade.in)} abroad and sold for ${num(R.trade.out)}.` : 'Trade is known after the first turn.'])),
    acts: (P, V) => (given(V, 'open') ? [{ type: 'setBorderPolicy', params: { openness: Number(V.open) / 100 } }] : []) },
  planning: { title: 'Central planning', help: 'For the whole country. It works at once.',
    body: ({ realm: R }, V) => field('Central planning', setting(V, 'plan', { label: 'Central planning', min: 0, max: 100, step: 5, unit: '%' }, Math.round(R.posture * 100), (v, on) => [`At ${v}%, ${v ? `${v}% of the choice of what to make follows the plan: food, clothing and fuel first, luxuries last` : 'people make what sells best'}.`, h('span', { class: v > 0 ? 'deb-lack' : 'muted' }, `Planning wastes work: output is ${pct(R.waste * v / 100)} lower than without it${on ? ` (now ${pct(R.waste * R.posture)})` : ''}.`)])),
    acts: (P, V) => (given(V, 'plan') ? [{ type: 'setPlanningPosture', params: { posture: Number(V.plan) / 100 } }] : []) },
  titular: { title: 'Ruling nations', help: 'Which nations the country belongs to.',
    body: ({ realm: R }, V) => R.nations.map(n => nationLine(n, h('label', null, h('input', { type: 'checkbox', checked: V[`rule:${n.nation}`] ?? n.titular, onchange: e => { if (e.target.checked === n.titular) delete V[`rule:${n.nation}`]; else V[`rule:${n.nation}`] = e.target.checked } }), ' The country is theirs'), hint(n.titular ? 'Losing this hurts their standing and their view of you.' : 'Gaining this raises their Prestige and their view of you.'))),
    acts: ({ realm: R }, V) => (R.nations.some(n => V[`rule:${n.nation}`] !== undefined) ? [{ type: 'setTitularNations', params: { nations: R.nations.filter(n => V[`rule:${n.nation}`] ?? n.titular).map(n => n.nation) } }] : []) },
  policy: { title: 'Policy toward a Nation', help: 'How you treat each nation of the country.',
    body: ({ realm: R }, V) => R.nations.map(n => nationLine(n, choices(V, `policy:${n.nation}`, n.policy, POLICY.map(o => (o.v === 'accommodate' ? { ...o, doc: `They feel safer in their identity. It holds ${num(R.impact.coordination)} of your Coordination every turn.` } : o))))),
    acts: ({ realm: R }, V) => R.nations.filter(n => V[`policy:${n.nation}`]).map(n => ({ type: 'setAssimilationPolicy', params: { nation: n.nation, policy: V[`policy:${n.nation}`] } })) },
  autonomy: { title: 'Answer a demand for autonomy', help: 'No answer counts as a refusal after a few turns.',
    body: ({ realm: R }, V) => { const asking = R.nations.filter(n => n.demand); return asking.length ? asking.map(n => nationLine(n, choices(V, `auto:${n.nation}`, 'later', [{ v: 'later', l: 'Answer later', doc: 'They go on waiting.' }, { v: 'yes', l: 'Grant', doc: 'They get a strong veto over national autonomy, and are content.' }, { v: 'no', l: 'Refuse', doc: 'Their rebels turn toward independence.' }]))) : h('p', { class: 'muted' }, 'No nation demands autonomy now.') },
    acts: ({ realm: R }, V) => R.nations.filter(n => ['yes', 'no'].includes(V[`auto:${n.nation}`])).map(n => ({ type: 'answerAutonomy', params: { nation: n.nation, grant: V[`auto:${n.nation}`] === 'yes' } })) },
  mobility: { title: 'Limits on moving between estates', help: 'Between which estates people may move.',
    body: ({ realm: R }, V) => [h('p', { class: 'muted' }, 'People may move when the step up in Prestige is not above the limit. How many do so is the Right “Moving between estates”.'),
      R.gaps.length ? h('div', { class: 'bf-goods' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, ['From', 'To', 'Step in Prestige', 'Limit'].map(x => h('th', null, x)))), h('tbody', null, R.gaps.map(g => h('tr', null, h('td', null, g.from), h('td', null, g.to), h('td', { class: 'num' }, num(g.rise)),
        h('td', null, setting(V, `gap:${g.from}>${g.to}`, { label: `${g.from} to ${g.to}`, min: -10, max: Math.max(10, Math.ceil(Math.abs(g.rise)) + 2), step: 0.5 }, g.now, (v, on) => [g.now === null && !on ? 'No limit is set: nobody may move.' : g.rise > v ? `On average the step is above this limit: most may not move.` : g.mobility > 0 ? `Open: about ${num(g.people * g.mobility * R.mobilityShare)} of ${num(g.people)} people a turn.` : h('span', { class: 'deb-lack' }, 'Open, but these people lack the Right to move between estates.')])))))) ) : h('p', { class: 'muted' }, 'You have one estate only.')],
    acts: ({ realm: R }, V) => R.gaps.filter(g => given(V, `gap:${g.from}>${g.to}`)).map(g => ({ type: 'setMobilityGap', params: { from: g.from, to: g.to, gap: Number(V[`gap:${g.from}>${g.to}`]) } })) },
  merge: { title: 'Merge equal estates', help: 'Estates that no longer differ become one.',
    body: ({ realm: R }, V) => [field('Merge equal estates', h('label', null, h('input', { type: 'checkbox', checked: !!V.merge, disabled: !R.pairs.length, onchange: e => { if (e.target.checked) V.merge = '1'; else delete V.merge } }), R.pairs.length ? ` Merge ${R.pairs.length} pairs` : ' Merge them'), hint(R.pairs.length ? 'Estates of one nation and region with the same Rights and Duties become one. This can not be undone.' : 'Not possible now: no two estates have the same Rights and Duties.'), R.pairs.length ? h('div', { class: 'deb-scroll' }, R.pairs.map(p => h('div', { class: 'muted' }, p.map(k => k.split('|').join(' · ')).join(' with ')))) : null)],
    acts: (P, V) => (V.merge ? [{ type: 'declareConvergence', params: { scope: null } }] : []) },
}
const lawOf = id => PANELS[id] ?? OWN[id]
/** Every law with a window of its own, in the groups of the list. */
const LAW_LIST = [...RIGHT_GROUPS.map(g => [g, LAW_IDS.rights[g]]), ['Duties', LAW_IDS.duties], ['Taxes and trade', ['taxes', 'tariffs', 'subsidies', 'priceBands', 'border', 'planning']], ['Nations', ['titular', 'policy', 'autonomy']], ['Estates', ['mobility', 'merge']]]
/** The window in which an act is made; the Rights and Duties have one each (`openLaws` lists them). */
export const LAW_WINDOW = { reformRightsDuties: null, setAssembly: 'rights:Assembly', setTaxLaw: 'taxes', setTariff: 'tariffs', setSubsidy: 'subsidies', setPriceBand: 'priceBands', setBorderPolicy: 'border', setPlanningPosture: 'planning', setTitularNations: 'titular', setAssimilationPolicy: 'policy', answerAutonomy: 'autonomy', setMobilityGap: 'mobility', declareConvergence: 'merge' }

const ui = { forecast: null, client: null, run: 0 }
/** The list of all laws; each one opens its own window. */
export function openLaws() {
  const host = document.getElementById('draft'); ui.run++; ui.forecast?.stop()
  host.replaceChildren(h('div', { class: 'sheet', id: 'lawChoice' }, h('h3', null, 'Laws'), h('p', { class: 'muted' }, 'Choose the law to make or to change.'), LAW_LIST.map(([group, ids]) => h('div', { class: 'law-group' }, h('h4', null, group), h('div', { class: 'row' }, ids.filter(inRules).map(id => h('button', { 'data-law': id, title: lawOf(id).doc ?? lawOf(id).help, onclick: () => openLaw(id, { opposite: true }) }, lawOf(id).title))))),
    h('div', { class: 'row neg-foot' }, h('button', { class: 'no', onclick: () => host.replaceChildren() }, 'Cancel')))) }
/** Opens the window of one law. `id` = 'rights:<id>' | 'duties:<id>' | 'rights:Veto' (every kind of Veto) | 'rights:Assembly' (the Council and the Assemblies) | a law of the whole Country ('taxes', 'tariffs', 'subsidies', 'priceBands', 'border', 'planning', 'titular', 'policy', 'autonomy', 'mobility', 'merge').
 *  `good` = listed first and marked, where the law has a line per good; `scope` = {nation, estate, region}, each one or several, ticked at the start (the global Scope otherwise); `opposite` = start with the opposite of what these people have now, for a law that is there or not; `values` = choices filled in at the start. */
export async function openLaw(id, { good = null, scope = app.ui.filter, opposite = false, values = {} } = {}) {
  const law = lawOf(id), me = app.me(), host = document.getElementById('draft'), E = blankEditor(), d = { issues: [], relevantGoods: [] }, forced = new Set(), relevant = new Set(good ? [good] : [])
  for (const k of ['nation', 'estate', 'region']) { E.open.add(k); for (const v of [scope?.[k] ?? []].flat()) E.pick[k].add(v) }
  let V = { ...values }, kept = [], seen = '', checks = []; const body = h('div', { 'data-chapter': id })
  if (ui.client !== app.client) Object.assign(ui, { client: app.client, forecast: new LawForecast(app.client) })
  const run = ++ui.run, close = () => { ui.run++; ui.forecast.stop(); host.replaceChildren() }
  const who = law.scoped ? await whoCard(d, E, () => { turn(); redraw() }) : null, realm = OWN[id] ? realmFacts(app.client, { country: me }) : null
  const params = () => { const keys = who?.keys() ?? []; return { rules: app.rules, relevant, drafted: {}, refresh: () => redraw(), scope: law.standing ? who?.standing() : who?.scope(), cells: who?.cells, keys, realm, goods: [...app.rules.goods].sort((a, b) => relevant.has(b) - relevant.has(a)), facts: PANELS[id] ? measureFacts(app.client, { country: me, id, keys }) : {} } }
  let turned = '{}'      // what `opposite` filled in: renewed for other people as long as the player has not changed it
  const turn = () => { if (!opposite || !law.opposite || JSON.stringify(V) !== turned) return; const P = params(); V = {}; if (P.keys.length) law.opposite(P, V); turned = JSON.stringify(V) }
  const redraw = () => { const P = params(); body.replaceChildren(h('p', { class: 'muted' }, law.help), ...[who && !P.keys.length ? h('p', { class: 'bf-why' }, 'No group matches the ticks.') : law.body(P, V)].flat().filter(Boolean)); collect() }

  /** The laws chosen now; a law that is not complete says why. */
  const chosen = () => { const problems = []; let live = []
    if (Object.keys(V).length) try { const P = params(); live = who && !P.keys.length ? [] : law.acts(P, V) } catch (e) { problems.push(e.message) }
    const now = new Set(live.map(subjectOf)); return { acts: [...kept.filter(a => !now.has(subjectOf(a))), ...live], problems, live } }
  const list = h('div', { id: 'law-list' }), result = h('div', { id: 'law-effect' }), foot = h('div', { class: 'row neg-foot' })
  let timer = null
  const collect = () => { clearTimeout(timer); timer = setTimeout(async () => { if (run !== ui.run) return
    const c = chosen(), mark = JSON.stringify([c, [...forced]]); if (mark === seen) return; seen = mark
    const found = await checkLaws(app.client, { country: me, acts: c.acts, forced }); if (run !== ui.run || mark !== seen) return
    checks = found; show(c) }, 120) }
  /** Takes a law out: a kept one from the list, else the choices that make it. */
  const drop = a => { const s = subjectOf(a), all = V, makes = k => { V = Object.fromEntries(Object.entries(all).filter(([x]) => x !== k)); return !chosen().live.some(x => subjectOf(x) === s) }
    if (kept.includes(a)) kept = kept.filter(x => x !== a); else V = Object.fromEntries(Object.entries(all).filter(([k]) => !makes(k)))
    redraw() }
  const names = list => `${list.slice(0, 3).map(k => k.split('|').join(' · ')).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`
  const souls = keys => keys.reduce((s, k) => s + (app.client.state.polity.cells[k]?.population ?? 0), 0)
  /** Where the law goes first, how the vote would fall now, and the way past it. */
  const inAssembly = (c, s, a) => { const A = c.assembly, where = bodyName(A.assemblies)
    return h('div', { class: c.imposed ? 'bf-warn' : 'law-asm' }, c.imposed ? `Put in force without the ${where}.` : `The ${where} ${A.assemblies.length > 1 ? 'debate' : 'debates'} it first, for up to ${A.turns} ${A.turns === 1 ? 'turn' : 'turns'}. ${pct(A.share)} of the voting weight is in favour now: ${A.passes ? 'it would pass this turn and be in force the next' : `not enough to pass by itself${A.weak.length ? '' : ', it takes more than half'}`}.`,
      A.against.length && !A.passes ? h('div', null, `Against it: ${names(A.against)}`, whyRefused(a, A.against)) : null, A.weak.length && !c.imposed ? h('div', null, `Weak veto by ${names(A.weak)}: it takes two thirds.`) : null, A.bound.length ? h('div', { class: 'deb-lack' }, `For ${num(souls(A.bound))} of those against, its decision is obligatory: to impose the law is unlawful, and they will obey less.`) : null,
      h('label', { class: 'law-force' }, h('input', { type: 'checkbox', checked: c.imposed, onchange: e => { if (e.target.checked) forced.add(s); else forced.delete(s); collect() } }), ' Impose it by Control: it is in force at once, and those against it resent it as unfair')) }
  const show = ({ acts, problems, live }) => {
    const bad = checks.filter(c => !c.ok).length + problems.length
    list.replaceChildren(h('h4', null, `Chosen laws (${acts.length})`), ...problems.map(p => h('div', { class: 'bf-why' }, p)), ...(acts.length ? [] : [h('p', { class: 'muted' }, who ? 'Nothing is changed yet. Choose the target groups and set the law for them.' : 'Nothing is changed yet.')]),
      ...acts.map((a, i) => { const c = checks[i], s = subjectOf(a); return h('div', { class: `deb-measure ${c.ok ? 'bf-on' : 'bf-bad'}` }, h('span', null, actText(a), h('span', { class: 'muted' }, c.assembly && !c.imposed && !c.refusers.length ? ` (to the ${bodyName(c.assembly.assemblies)})` : c.dial ? ' (at once)' : ' (at the end of the turn)'), c.why ? h('div', { class: 'bf-why' }, `Not possible: ${c.why}`) : null,
        c.refusers.length ? h('div', { class: c.imposed ? 'bf-warn' : 'bf-why' }, `Veto by ${names(c.refusers)}`, c.domains.length ? h('span', { class: 'muted' }, ' (', vetoNames(c.domains), ')') : null, c.foreign.length ? '. Another country refuses it, so it can not be imposed.' : c.imposed ? [`. You force it through: ${c.mild.length === c.refusers.length ? 'some' : 'huge'} grievance for these ${num(souls(c.refusers))} people${c.mild.length && c.mild.length < c.refusers.length ? ' (much less for the weak vetoes)' : ''}${c.others.length ? `, less for ${num(souls(c.others))} others who hold a veto` : ''}. `, h('button', { onclick: () => { forced.delete(s); collect() } }, 'Don’t force it')] : ['. ', h('button', { class: 'third law-through', title: forceHint(c.refusers.length, c.mild.length), onclick: () => { forced.add(s); collect() } }, 'Force through veto')]) : null, whyRefused(a, c.refusers), c.overridden?.length && !c.assembly ? h('div', { class: 'muted' }, `Two thirds of the vote override the weak veto of ${names(c.overridden)}.`) : null, c.assembly && !c.refusers.length ? inAssembly(c, s, a) : null), h('button', { class: 'x', title: 'Take this law out', onclick: () => drop(a) }, '✕')) }),
      live.length && who ? h('button', { title: 'Keeps this in the list and clears the choices, so that you can set the same law for other people', onclick: () => { kept = acts; V = {}; redraw() } }, 'Keep these and choose for other people') : '')
    foot.replaceChildren(h('button', { class: 'yes', id: 'law-enact', disabled: !acts.length || !!bad, onclick: () => enact(acts) }, acts.length > 1 ? `Enact ${acts.length} laws` : 'Enact'), h('button', { class: 'no', onclick: close }, 'Cancel'), h('span', { class: 'bf-why' }, bad ? `${bad} of the chosen laws can not pass. Change it, take it out or force it through.` : ''), ...[...new Set([...problems, ...checks.filter(c => !c.ok).map(c => (c.why ? `Not possible: ${c.why}` : `Veto by ${names(c.refusers)}`))])].slice(0, 3).map(x => h('span', { class: 'bf-why' }, x)))
    if (!acts.length || bad) { ui.forecast.stop(); return result.replaceChildren(acts.length ? h('p', { class: 'muted' }, 'The consequences are shown once every law can pass.') : '') }
    const mark = seen; effect(ui.forecast.get(me, lawOrders(me, acts, checks), f => { if (run === ui.run && mark === seen) effect(f) })) }

  const waits = () => checks.some(c => c.assembly && !c.imposed)
  const effect = f => { if (f.error) return result.replaceChildren(h('p', { class: 'bf-why' }, `The consequences could not be worked out: ${String(f.error).split('\n')[0]}`))
    if (!f.done) return result.replaceChildren(h('h4', null, 'Consequences next turn'), h('p', { class: 'muted' }, 'Working them out…'))
    const x = lawEffect(f.base.cells, f.end.cells), signed = (v, say) => `${v > 0 ? '+' : '−'}${say(Math.abs(v))}`
    const cell = (r, key, { share = false, goodUp = true } = {}) => { const a = r[key], by = a.to - a.from, least = share ? 0.0005 : Math.max(0.5, 0.0005 * Math.abs(a.from)), still = Math.abs(by) < least
      return h('td', { class: 'num', title: `${share ? pct(a.from) : num(a.from)} without these laws, ${share ? pct(a.to) : num(a.to)} with them` }, share ? pct(a.to) : num(a.to), ' ', h('span', { class: still ? 'muted' : (by > 0) === goodUp ? 'deb-ok' : 'deb-lack' }, still ? '±0' : share ? signed(by, pct) : a.from > 0 ? `${signed(by, num)} (${signed(by / a.from, pct)})` : signed(by, num))) }
    const row = (r, name) => h('tr', { class: name ? 'law-total' : '' }, h('td', null, name ?? r.name), h('td', { class: 'num' }, num(r.people)), cell(r, 'burden', { goodUp: false }), cell(r, 'grievance', { share: true, goodUp: false }), cell(r, 'opinion', { share: true }), cell(r, 'output'), cell(r, 'wealth'))
    const forms = [['petition', 'petitions'], ['refusal', 'refuse taxes and duties'], ['armed', 'ready to take up arms']].map(([k, l]) => ({ l, a: f.base.forms[k].people, b: f.end.forms[k].people })).filter(y => y.a || y.b)
    result.replaceChildren(h('h4', null, waits() ? 'Consequences once in force' : 'Consequences next turn'), waits() ? h('p', { class: 'muted' }, 'Some of these laws are debated first. This is the turn in which all of them are in force.') : '', h('p', { class: 'muted' }, 'Each number is what it will be with these laws, and how much of it comes from them.'),
      h('div', { class: 'bf-goods' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, [['Estate'], ['People'], ['Burden', 'taxes and goods taken from them'], ['Grievance', 'the worst need of each group, on average'], ['Opinion', 'of the Government, from −100% to 100%'], ['Output', 'what they make in a turn, at base prices'], ['Wealth']].map(([l, t]) => h('th', { title: t ?? null }, l)))), h('tbody', null, x.rows.map(r => row(r)), row(x.total, 'All')))),
      forms.length ? h('p', null, 'Not complying: ', forms.map((y, i) => [i ? '; ' : '', `${num(y.b)} people ${y.l} `, h('span', { class: y.b > y.a ? 'deb-lack' : y.b < y.a ? 'deb-ok' : 'muted' }, `(${y.b === y.a ? '±0' : signed(y.b - y.a, num)})`)])) : h('p', { class: 'deb-ok' }, 'Everybody complies.'), h('p', { class: 'muted' }, 'Laws go on working after this turn: Prestige, movement between estates and the ways of a nation change slowly.')) }

  const enact = async acts => { const orders = lawOrders(me, acts, checks); close(); let queued = false
    for (const o of orders) { const before = app.client.orders.length; if (await app.client.submit(o) > before) queued = true }
    if (queued) app.ui.trayOpen = true
    await renderAll() }

  const left = h('div', { class: 'bf-left' }, who?.el, body), sheet = h('div', { class: 'sheet neg bf-sheet', id: 'lawSheet', 'data-law-window': id }, h('h3', null, law.title), h('div', { class: 'neg-body' }, left, h('div', { class: 'bf-right' }, list, result)), foot)
  for (const e of ['input', 'change', 'click']) left.addEventListener(e, collect)
  host.replaceChildren(sheet); turn(); redraw() }
