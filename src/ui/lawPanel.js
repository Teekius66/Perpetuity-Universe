// ui/lawPanel.js — the Rights and the Duties as a panel (ui__kb, Laws): every entry with its name in plain words, what it does, what the chosen people have now, ready choices or a slider, and what the choice changes.
// Used by the law window (views/laws.js) and by the Debate Screen (views/measures.js). Values: `rights:<id>` / `duties:<id>` = 'add' | 'remove' | 'inherit' | a number in per cent, absent = don't change; `dom.<domain>` = a domain the council seat can refuse.
import { h } from './dom.js'
import { app } from './app.js'
import { slider } from './bundleForm.js'
import { entryFacts } from '../client/lawBook.js'
import { RIGHT_GROUPS, lawWord, DOMAIN } from '../client/lawWords.js'

const num = x => (Math.abs(x) < 10 ? +x.toFixed(2) : Math.round(x)).toLocaleString('en'), pct = x => `${+(x * 100).toFixed(1)}%`
const open = new Set()                                                          // the groups the player unfolded or folded, kept between openings
const numeric = (rules, kind, id) => ['scalar', 'amount', 'rate'].includes(rules.defs?.[kind]?.[id]?.valueType ?? (kind === 'duties' ? 'amount' : ['Retinue', 'EstateMobility'].includes(id) ? 'scalar' : 'bool'))

/** What the size `v` (0..1) of an entry means for the chosen people, from `entryFacts`. */
const MEANS = {
  Levy: (F, v) => `${num(F.trained)} trained men live there and you can reach about ${num(F.called)} of them: this calls up about ${num(F.called * v)}. Men in the army do no other work.`,
  Retinue: (F, v) => `${num(F.trained)} trained men live there: about ${num(F.trained * v)} would follow them instead of you if they rebelled.`,
  EstateMobility: (F, v) => `Each turn about ${num(F.people * F.mobilityShare * v)} of ${num(F.people)} people could change estate, where the limits allow it.`,
  Demotion: (F, v) => (F.indebted.groups ? `${F.indebted.groups} groups (${num(F.indebted.people)} people) owe more than they own${v > 0 ? ' and would start to sink' : ''}.` : 'None of them owe more than they own: nobody is hit today.'),
  MarketAccess: (F, v) => (F.bought === null ? 'What they buy is known after the first turn.' : v ? `They bought goods for ${num(F.bought)} last turn.` : `They bought goods for ${num(F.bought)} last turn. Without the market they lose all of it, and hunger and unrest follow.`),
  Lending: (F, v) => `They have lent ${num(F.lent)}.${v ? '' : ' Old loans stay; there will be no new ones, so credit gets dearer.'}`,
  LocalJurisdiction: (F, v) => (F.tolls > 0 ? `Their tolls brought them ${num(F.tolls)} last turn${v ? '' : ', which they would lose'}.` : v ? 'They will take a toll on goods that enter their trade zone; the others there pay it.' : null),
  TradeInfraConstruction: F => `${F.rich} of these ${F.groups} groups are rich enough to build.`,
}
/** Lines under one entry. `v` = the chosen size, null = no change. */
function hints(kind, id, F, v) {
  const e = F.entries[id], w = lawWord(kind, id), up = v === null ? 0 : (kind === 'rights' ? 1 : -1) * e.weight * (v * e.reach - e.reachNow), say = MEANS[id]?.(F, v ?? e.now)
  return [say, v === null ? null : Math.abs(up) >= 0.005 ? h('span', { class: up > 0 ? 'deb-ok' : 'deb-lack' }, `Their Prestige ${up > 0 ? 'rises' : 'falls'} from ${num(F.prestige)} to ${num(F.prestige + up)}. ${up > 0 ? 'They welcome it, and count for more against the others.' : 'They lose standing, and resent it if it is forced on them.'}`) : 'It does not change their Prestige.',
    v !== null && e.reach < 0.999 ? h('span', { class: 'deb-lack' }, `${num(F.people * (1 - e.reach))} of ${num(F.people)} people have a law of their own on this, which stays: choose exactly them to change it.`) : null,
    v !== null && w.inert ? 'It has no other effect in the game yet.' : null].filter(Boolean) }

export function lawPanel(kind) {
  const ids = P => P.rules[kind].filter(id => id !== 'Taxation'), domains = P => P.rules.rights.filter(id => id.startsWith('Veto.')).map(id => id.slice(5)), given = (V, k) => V[k] !== undefined && V[k] !== '' && V[k] !== 'keep'
  function entry(P, V, F, id) {
    const key = `${kind}:${id}`, w = lawWord(kind, id), e = F.entries[id], sized = numeric(P.rules, kind, id), told = h('div', { class: 'deb-hint' }), control = h('span'), row = h('div', { class: 'law-entry', 'data-law': key })
    const held = e.held, now = sized ? (held <= 0 ? 'none' : `${pct(e.now)}${held < F.people * 0.999 ? ' on average' : ''}`) : held <= 0 ? 'nobody' : held >= F.people * 0.999 ? 'everyone' : `${num(held)} of ${num(F.people)} people`
    const set = v => { if (v === null) delete V[key]; else V[key] = v; draw(); row.dispatchEvent(new Event('change', { bubbles: true })) }
    const seat = id === 'Council' ? h('div', { class: 'deb-checks' }, 'The seat can refuse laws on: ', domains(P).map(x => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', checked: !!V[`dom.${x}`], onchange: ev => { V[`dom.${x}`] = ev.target.checked } }), DOMAIN[x] ?? x))) : null
    const draw = () => { const on = given(V, key), v = !on || V[key] === 'inherit' ? null : V[key] === 'add' ? 1 : V[key] === 'remove' ? 0 : Number(V[key]) / 100
      row.className = on ? 'law-entry bf-own' : 'law-entry'
      const radio = (x, label, title, off = false) => h('label', { title, class: off ? 'deb-same' : '' }, h('input', { type: 'radio', disabled: off, name: `law.${key}`, value: x, checked: (V[key] ?? 'keep') === x, onchange: () => set(x === 'keep' ? null : x) }), label)
      control.replaceChildren(...(sized ? [slider({ label: w.name, min: 0, max: 100, step: 1, unit: '%' }, on && V[key] !== 'inherit' ? Number(V[key]) : +(e.now * 100).toFixed(1), x => set(String(x)), key), on ? h('button', { onclick: () => set(null) }, 'Don’t change') : null].filter(Boolean)
        : [h('span', { class: 'deb-tri' }, radio('add', 'Grant'), radio('keep', 'Don’t change'), radio('remove', 'Take away'), radio('inherit', 'As the wider law', e.own ? 'Lifts the law for exactly these people; what holds for the wider group applies to them again' : 'These people have no law of their own on this', !e.own))]))
      if (seat) seat.style.display = V[key] === 'add' ? '' : 'none'
      told.replaceChildren(...hints(kind, id, F, v).map(x => h('div', null, x)), ...(V[key] === 'inherit' ? [h('div', null, 'Their own law is lifted; the law for the wider group holds for them again.')] : [])) }
    row.append(h('div', { class: 'law-line' }, h('div', null, h('b', null, w.name), h('span', { class: 'muted' }, ` now: ${now}`), h('div', { class: 'muted' }, w.doc)), control), told, ...(seat ? [seat] : [])); draw(); return row }
  return { scoped: true, help: 'Only what you change becomes law.',
    body: (P, V) => { const F = entryFacts(app.client, { country: app.me(), kind, keys: P.keys, scope: P.scope }), list = ids(P); if (kind === 'duties') return h('div', { class: 'law-list' }, list.map(id => entry(P, V, F, id)))
      return h('div', { class: 'law-list' }, RIGHT_GROUPS.map((g, i) => { const mine = list.filter(id => lawWord(kind, id).group === g), changed = mine.some(id => given(V, `${kind}:${id}`))
        return mine.length ? h('details', { class: 'deb-subgroup', open: changed || (open.has(g) ? open.has(`${g}+`) : i === 0), ontoggle: e => { open.add(g); if (e.target.open) open.add(`${g}+`); else open.delete(`${g}+`) } }, h('summary', null, g), mine.map(id => entry(P, V, F, id))) : null })) },
    acts: (P, V) => ids(P).filter(id => given(V, `${kind}:${id}`)).map(id => { const v = V[`${kind}:${id}`], word = v === 'add' || v === 'remove'
      const value = v === 'inherit' ? null : word ? (id === 'SkilledLabourPermissions' ? (v === 'add' ? 'all' : []) : v === 'add') : Number(v) / 100
      return { type: 'reformRightsDuties', params: { entries: [{ kind, id, scope: P.scope, value, ...(id === 'Council' && v === 'add' ? { domains: domains(P).filter(x => V[`dom.${x}`]) } : {}) }] } } }) } }
