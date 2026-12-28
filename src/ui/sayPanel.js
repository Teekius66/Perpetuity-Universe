// ui/sayPanel.js — the parts of the Rights panel on who has a say (ui__kb, Laws: Say in government): the domains of a seat, the Council and the Assemblies, and the Vetoes, which open in a window of their own.
// Values: `dom.<seat>.<domain>` = false for a domain the seat does not speak on; `bind.<seat>` = true when its decisions are obligatory; `asm.empire` / `asm.region:<Region>` = 'on' | 'off', absent = don't change.
import { h } from './dom.js'
import { app } from './app.js'
import { sayFacts } from '../client/lawBook.js'
import { DOMAIN, VETO_LEVEL } from '../client/lawWords.js'

export const SEAT_IDS = ['CouncilNational', 'CouncilRegional']
const count = x => Math.round(x).toLocaleString('en'), changed = el => el.dispatchEvent(new Event('change', { bubbles: true }))
export const domainsOf = P => P.rules.rights.filter(id => id.startsWith('Veto.')).map(id => id.slice(5))
const speaks = (V, id, x) => V[`dom.${id}.${x}`] !== false
/** What those who hold a seat now may speak on. */
export const seatNow = e => (e.held > 0 ? `Those seated now may speak on ${e.domains.length === 8 ? 'everything' : e.domains.map(x => DOMAIN[x] ?? x).join(', ') || 'nothing'}. Decisions are ${e.bound <= 0 ? 'consultative' : e.bound >= e.held * 0.999 ? 'obligatory for you' : `obligatory toward ${count(e.bound)} of these people`}.` : null)
/** What a seat may speak on; every domain until one is cleared. */
export function seatTicks(P, V, id) {
  const box = h('div', { class: 'deb-checks', 'data-seat': id }), draw = () => { const list = domainsOf(P), on = list.filter(x => speaks(V, id, x)), tick = (label, checked, set) => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', checked, onchange: e => { set(e.target.checked); draw(); changed(box) } }), label)
    box.replaceChildren('They may speak, ask and vote on: ', tick('everything', on.length === list.length, all => { for (const x of list) if (all) delete V[`dom.${id}.${x}`]; else V[`dom.${id}.${x}`] = false }),
      ...list.map(x => tick(DOMAIN[x] ?? x, speaks(V, id, x), yes => { if (yes) delete V[`dom.${id}.${x}`]; else V[`dom.${id}.${x}`] = false }))) }
  const way = (on, label, title) => h('label', { class: 'deb-check', title }, h('input', { type: 'radio', name: `law.bind.${id}`, checked: !!V[`bind.${id}`] === on, onchange: () => { if (on) V[`bind.${id}`] = true; else delete V[`bind.${id}`]; changed(box) } }), label)
  draw(); return h('div', { class: 'law-seat' }, box, h('div', { class: 'deb-checks' }, 'What they decide by the needed majority is: ', way(false, 'consultative', 'You may overrule it. Those who voted for it only mind what they lose.'), way(true, 'obligatory for you', 'You may still overrule it, but that is unlawful: they feel wronged and obey less for a while.'))) }
export const seatDomainsOf = (P, V, id) => domainsOf(P).filter(x => speaks(V, id, x))

/** Founding and closing the Council (one choice) and the Assemblies (one tick per Region): a part of the Rights panel. They hold for the Country, whatever the target groups. */
export function assemblyEntry(P, V) {
  const S = sayFacts(app.client, { country: app.me() }), box = h('div', { class: 'law-entry', 'data-law': 'assemblies' })
  const draw = () => { const set = (k, v) => { if (v === null) delete V[k]; else V[k] = v; draw(); changed(box) }, E = V['asm.empire']
    const radio = (v, label, off) => h('label', { class: off ? 'deb-same' : '' }, h('input', { type: 'radio', name: 'law.asm.empire', value: v, checked: (E ?? 'keep') === v, disabled: off, onchange: () => set('asm.empire', v === 'keep' ? null : v) }), label)
    const own = Object.keys(V).some(k => k.startsWith('asm.')), there = S.regions.filter(r => r.exists).length
    box.className = own ? 'law-entry bf-own' : 'law-entry'
    box.replaceChildren(h('div', { class: 'law-line' }, h('div', null, h('b', null, 'Council'), h('span', { class: 'muted' }, ` now: ${S.empire ? 'exists' : 'none'}`), h('div', { class: 'muted' }, 'For the whole country, whatever the target groups. Laws on matters its seats may speak on are debated there first. It decides by a simple majority of the voting weight; if a weak veto is raised, by two thirds.')),
        h('span', { class: 'deb-tri' }, radio('on', 'Found', S.empire), radio('keep', 'Don’t change'), radio('off', 'Close', !S.empire))),
      h('div', { class: 'deb-hint' }, `${count(S.seats)} people hold Council seats${S.empire ? '' : S.seats ? ', which count for nothing without a Council' : ''}.`),
      h('div', null, h('b', null, 'Assemblies'), h('span', { class: 'muted' }, ` now: ${there ? `in ${there} of ${S.regions.length} regions` : 'none'}`), h('div', { class: 'muted' }, 'A law made for one region is debated in the Assembly of that region. Tick the regions that have one.')),
      h('div', { class: 'deb-checks' }, S.regions.map(r => { const k = `asm.region:${r.id}`, on = V[k] ? V[k] === 'on' : r.exists
        return h('label', { class: `deb-check ${V[k] ? 'deb-ok' : ''}`, title: `${count(r.seats)} people hold Assembly seats there` }, h('input', { type: 'checkbox', checked: on, onchange: e => set(k, e.target.checked === r.exists ? null : e.target.checked ? 'on' : 'off') }), `${r.id}${r.claim ? ' (claimed)' : ''}`) })),
      S.regions.some(r => r.claim) ? h('div', { class: 'deb-hint' }, h('span', { class: 'deb-lack' }, `${count(S.regions.reduce((s, r) => s + (r.claim ? r.seats : 0), 0))} people hold Assembly seats but have no Assembly: they claim one, and miss self-rule until they get it.`)) : '') }
  draw(); return box }
export function assemblyActs(V) {
  const at = v => Object.keys(V).filter(k => k.startsWith('asm.region:') && V[k] === v).map(k => k.slice(11)).sort(), act = params => ({ type: 'setAssembly', params })
  return [...(V['asm.empire'] ? [act({ level: 'empire', on: V['asm.empire'] === 'on' })] : []), ...['on', 'off'].filter(v => at(v).length).map(v => act({ level: 'region', regions: at(v), on: v === 'on' }))] }

export const VETO_HELP = 'Strong: they can block any decision, yours or that of the other estates. Weak: they can block it unless two thirds of the Council or Assembly are in favour. You can force a decision through a veto: those you ignore will resent it hugely, the other holders of a veto less. Where no Council or Assembly speaks on the matter, ignoring a weak veto costs much less.'
/** The price of forcing a decision through, as the hint of its button; `mild` of the `all` ignored holders have a weak veto that no Council or Assembly could override. */
export const forceHint = (all, mild) => (mild && mild === all ? 'They obey. Their veto is weak and no Council or Assembly speaks on this, so they and the other holders of a veto will resent it only a little' : `They obey, but those whose veto you ignore will resent it hugely${mild ? ' (those with a weak veto much less)' : ''}, and the other holders of a veto less`)
/** One line for all Vetoes, with a button that opens them in a window of their own. `entry(id)` builds an entry of the panel; the choices count at once, the window only closes. */
export function vetoLine(P, V, F, ids, entry) {
  const line = h('div', { 'data-law': 'vetoes' }), chosen = () => ids.filter(id => V[`rights:${id}`] !== undefined), held = ids.filter(id => F.entries[id].held > 0)
  const say = held.map(id => `${DOMAIN[id.slice(5)] ?? id.slice(5)} (${[...new Set(F.entries[id].values)].map(v => VETO_LEVEL[v]).filter(Boolean).join(' and ')})`).join(', ')
  const open = () => { const win = h('dialog', { class: 'veto-win', id: 'veto-window' }), shut = () => { win.close(); win.remove(); draw() }
    win.append(h('h3', null, 'Veto'), h('p', { class: 'muted' }, VETO_HELP), h('div', { class: 'law-list' }, ids.map(entry)), h('div', { class: 'row neg-foot' }, h('button', { class: 'yes', onclick: shut }, 'Done')))
    win.addEventListener('cancel', e => { e.preventDefault(); shut() }); line.append(win); win.showModal() }
  const draw = () => { const n = chosen().length; line.className = n ? 'law-entry bf-own' : 'law-entry'
    line.replaceChildren(h('div', { class: 'law-line' }, h('div', null, h('b', null, 'Veto'), h('span', { class: 'muted' }, ` now: ${say || 'none'}`), n ? h('div', { class: 'muted' }, `Changed here: ${chosen().map(id => DOMAIN[id.slice(5)] ?? id.slice(5)).join(', ')}`) : null), h('button', { class: 'veto-open', onclick: open }, 'Open'))) }
  draw(); return line }
