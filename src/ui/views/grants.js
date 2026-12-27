// ui/views/grants.js — goods the Government gives turn by turn, in Polity > Government (ui__kb): what still runs, and a button to stop it. New grants come from a debate (views/measures.js).
import { h, card, table } from '../dom.js'
import { renderAll } from '../app.js'
import { scopeLabel } from '../scope.js'
import { openGrants } from '../../modules/economics/grants.js'
const num = x => Math.round(x).toLocaleString('en-US')
export function grantsCard(app) {
  const country = app.me(), rows = openGrants(app.client.state.admin.governments[country]); if (!rows.length) return null
  const stop = id => app.client.submit({ actor: { kind: 'government', country }, type: 'cancelGrant', params: { id } }).then(renderAll)
  return card('Goods given every turn', table([{ key: 'good', label: 'Good' }, { key: 'qty', label: 'a turn', num: true, render: x => num(x.qty) }, { key: 'turns', label: 'turns to come', num: true }, { key: 'scope', label: 'to', sort: x => scopeLabel(x.scope), render: x => (x.scope.kind === 'group' ? `${x.scope.cells.length} chosen cells` : scopeLabel(x.scope)) },
    { key: 'id', label: '', render: x => h('button', { class: 'bad', title: 'Stop giving; what was given stays with the people', onclick: () => stop(x.id) }, 'Stop') }], rows)) }
