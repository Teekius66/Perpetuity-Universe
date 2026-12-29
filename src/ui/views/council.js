// ui/views/council.js — Polity > Council (ui__kb): the matters before the Council and before the Assemblies, each in a list of its own.
import { h, card, tabs, table, badge, fmt } from '../dom.js'
import { renderAll } from '../app.js'
import { councilScreen } from '../../client/councilScreen.js'
import { decisionsDue, topicName } from '../../client/debateScreen.js'
import { actText, openDebateScreen } from './debate.js'
import { openLaw } from './laws.js'

const TONE = { debate: 'warn', passed: 'ok', decided: 'ok', lapsed: 'bad', waiting: 'muted' }, STATE = { debate: 'in debate', passed: 'passed', decided: 'decided', lapsed: 'lapsed', waiting: 'waiting' }
const listed = (l, n = 3) => (l.length > n ? `${l.slice(0, n).join(', ')} and ${l.length - n} more` : l.join(', '))
const people = x => fmt(x, 0)
/** The first three groups by name; the rest, and how each would vote, in the hint. */
function groupsText(r) {
  const voted = r.share !== null, side = g => (!voted || !(g.yes + g.no) ? '' : g.no <= 0 ? ' (for)' : g.yes <= 0 ? ' (against)' : ' (divided)'), name = g => `${g.nation} ${g.estate}${side(g)}`
  return h('span', { title: r.groups.map(g => `${name(g)}: ${people(g.population)} people in ${listed(g.regions, 5)}`).join('\n') }, listed(r.groups.map(name))) }
const scopeText = r => (r.scope.kind === 'empire' ? 'Empire' : `Region ${listed(r.scope.regions)}`)

/** `dueRow(app, x)` draws a decision that takes effect when the turn ends (views/polity.js). */
export function councilTab(app, dueRow) {
  const me = app.me(), at = app.ui.tab.Council === 'Assembly' ? 'Assembly' : 'Council', S = councilScreen(app.client, me), empire = at === 'Council', B = empire ? S.empire : S.region, exists = empire ? B.exists : B.exists.length > 0
  const due = decisionsDue(app.client, me).filter(x => (x.assemblies[0] ?? '').startsWith('empire') === empire)
  const note = empire ? (exists ? `The Council sits for the whole country. ${people(B.seats)} people have a seat in it.` : 'You have no Council, so nobody votes on these matters for the whole country except those with the right to petition.')
    : exists ? `There is an Assembly in ${listed(B.exists, 6)}. ${people(B.seats)} people have a seat there.` : 'None of your regions has an Assembly, so nobody votes on their matters except those with the right to petition.'
  return h('div', null, h('div', { class: 'row toolbar', id: 'council-tabs' }, tabs(['Council', 'Assembly'], at, async t => { app.ui.tab.Council = t; await renderAll() })),
    due.length ? card(`Decided (${due.length})`, due.map(x => dueRow(app, x))) : null,
    card(`${empire ? 'Matters before the Council' : 'Matters before the Assemblies'} (${B.rows.length})`, h('p', { class: 'muted' }, note), h('div', { class: 'row' }, h('button', { onclick: () => openLaw('rights:Assembly') }, 'Council and Assemblies'), h('button', { onclick: () => openLaw(empire ? 'rights:CouncilNational' : 'rights:CouncilRegional') }, empire ? 'Council seat' : 'Assembly seat')),
      table([{ key: 'open', label: '', render: r => (r.state === 'debate' ? h('button', { onclick: () => openDebateScreen(r.key) }, 'open debate') : ''), sort: r => Number(r.state === 'debate') },
        { key: 'what', label: 'question', render: r => (r.law ? `Your law: ${actText(r.law)}` : `${topicName(r.need)}${r.petition ? ' (petition)' : ''}`), sort: r => (r.law ? '0' : topicName(r.need)) },
        { key: 'state', label: 'state', render: r => h('span', null, badge(STATE[r.state], TONE[r.state]), h('span', { class: 'muted' }, ` ${r.why}`), r.vote ? h('div', { class: 'muted' }, r.vote) : null), sort: r => r.state },
        { key: 'groups', label: 'interested groups', render: groupsText, sort: r => r.groups[0] ? `${r.groups[0].nation} ${r.groups[0].estate}` : '' }, { key: 'scope', label: 'scope', render: r => h('span', { title: r.scope.regions.length ? `Regions: ${r.scope.regions.join(', ')}` : '' }, scopeText(r)), sort: scopeText }], B.rows, { id: `council-${at}`, empty: empire ? 'Nothing is before the Council.' : 'Nothing is before an Assembly.' }))) }
