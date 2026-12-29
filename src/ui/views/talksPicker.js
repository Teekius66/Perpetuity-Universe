// ui/views/talksPicker.js — "Open negotiations" (ui__kb, Workspace Specs, Negotiations): every Country in columns by its tie with yours; one is chosen, then talks are proposed to it. While at war that is the Peace Conference.
import { h, badge } from '../dom.js'
import { app } from '../app.js'
import { openTalks, warWith, peaceTitle } from './negotiation.js'
import { talkPartners } from '../../client/negotiationScreen.js'
import { byTie } from '../../client/ties.js'
import { swap } from '../bundleForm.js'

export async function openPicker() {
  const me = app.me(), states = await app.q('relationStates', { country: me }), { countries } = talkPartners(app.client.viewCtx(), me), host = document.getElementById('modal'); let chosen = null
  const close = () => host.replaceChildren(), draw = () => {
    const c = countries.find(x => x.id === chosen), w = c && warWith(c.id), word = !c ? 'Propose negotiations\u2026' : w ? peaceTitle(w.id) : c.talking ? 'Continue the talks\u2026' : 'Propose negotiations\u2026'
    const go = () => { close(); return openTalks(w ? { war: w.id } : { with: c.id }) }
    swap(host, h('div', { class: 'sheet neg bf-sheet', id: 'talks-picker' }, h('h3', null, 'Open negotiations'), h('p', { class: 'muted' }, 'Choose a country. Nothing is sent before you put terms on the table.'),
      h('div', { class: 'tie-columns' }, byTie(countries, states).map(({ title, list }) => h('div', { class: 'tie-column' }, h('h4', null, `${title} (${list.length})`), list.map(x => h('button', { class: `tie-pick${x.id === chosen ? ' sel' : ''}`, 'data-partner': x.id, 'aria-pressed': String(x.id === chosen), onclick: () => { chosen = x.id; draw() } }, x.name, states[x.id] === 'overlord' ? [' ', badge('your overlord', 'warn')] : null, x.talking ? [' ', badge('talks open', 'ok')] : null))))),
      h('div', { class: 'neg-foot' }, w && !w.active ? h('div', { class: 'muted' }, 'The war was only just declared. A conference is possible once the fighting has begun.') : null, h('div', { class: 'row' }, h('button', { onclick: close }, 'Close'), h('span', { class: 'bf-gap' }), h('button', { class: 'yes', id: 'talks-propose', disabled: !c || (!!w && !w.active), onclick: go }, word))))) }
  draw() }
