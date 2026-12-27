// ui/views/debugGrievance.js — DEBUG ONLY (Debug Mode, Polity > Estates): sets the grievance of the global Scope by hand, to bring up Questions for testing.
import { h, card } from '../dom.js'
import { renderAll } from '../app.js'
import { breakdownTitle, needName } from './breakdown.js'
const pct = x => `${Math.round(x * 100)}%`
export async function grievanceDebug(app) {
  const scope = { country: app.me(), ...app.ui.filter }, need = (app.ui.debugNeed ??= app.rules.needs[0]), g = await app.q('grievanceLevel', { ...scope, need })
  const out = h('output', null, pct(g.mean)), range = h('input', { id: 'debug-grievance', type: 'range', min: 0, max: 100, value: Math.round(g.mean * 100), disabled: !g.cells, oninput: () => { out.textContent = `${range.value}%` }, onchange: async () => { await app.client.debugSetGrievance(scope, need, +range.value / 100); await renderAll() } })
  return card('Debug: raise grievance', h('div', { class: 'row' }, h('span', null, breakdownTitle(app.ui.filter).split(' · ').slice(1).join(' · ')), h('select', { onchange: async e => { app.ui.debugNeed = e.target.value; await renderAll() } }, app.rules.needs.map(n => h('option', { value: n, selected: n === need }, needName(n)))), range, out),
    h('p', { class: 'muted' }, g.cells ? `Compliance here is ${pct(g.lowest)}${g.highest - g.lowest > 0.005 ? ` to ${pct(g.highest)}` : ''}. Grievance is above it in ${g.over} of ${g.cells} cells, and each of those presses the issue.` : 'No people here.')) }
