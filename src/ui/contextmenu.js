// ui/contextmenu.js — the map's right-click menu (ui__kb: Map). Every action is reached from here; what is listed depends on whose province was clicked.
import { h } from './dom.js'
import { FORMS, SCREENS, ACTION_MENU } from './forms.js'
import { TIPS } from './pickers.js'
import { enemiesOf } from '../modules/war/plans.js'
import { app, openDraft, openMerge, startPaint, renderAll } from './app.js'
import { openTalks, warWith, talkTitle, peaceTitle } from './views/negotiation.js'
import { openActs } from './views/foreignActs.js'
import { openLaw } from './views/laws.js'
import { openWorkshops } from './views/workshops.js'
const DIPLOMATIC = new Set(['declareWar', 'screen:peace'])

/** Groups shown for a province: your own = every tab but Foreign; foreign = Foreign. Military on both, its diplomatic acts on foreign land only. */
export function menuFor(own) {
  const military = Object.fromEntries(Object.entries(ACTION_MENU.Military).map(([k, ids]) => [k, own ? ids.filter(id => !DIPLOMATIC.has(id)) : ids]))
  if (!own) return { Foreign: ACTION_MENU.Foreign, Military: military }
  return { ...Object.fromEntries(Object.entries(ACTION_MENU).filter(([k]) => k !== 'Foreign' && k !== 'Military')), Military: military } }

export const closeContextMenu = () => document.getElementById('ctxmenu')?.remove()
export function openContextMenu({ id, province, region, x, y }) {
  closeContextMenu()
  const me = app.me(), owner = province.owner, own = owner === me, foreign = !!owner && !own
  const preset = { province: id, at: id, to: id, region, target: owner }
  const run = fn => () => { closeContextMenu(); fn() }
  const war = foreign && app.client.state.war.wars.find(w => w.active && !w.ended && [w.a, w.b].includes(me) && [w.a, w.b].includes(owner))
  const screens = { 'screen:workshops': () => openWorkshops({ good: app.ui.goods?.good, regions: region ? [region] : [] }), 'screen:talks': () => openTalks({ with: owner }), 'screen:acts': () => openActs(owner), 'screen:peace': () => openTalks({ war: war.id }), 'screen:requisition': () => openLaw('duties:Requisition', { scope: region ? { region } : app.ui.filter }) }
  const item = action => (action === 'declareWar' && warWith(owner) ? null : screens[action] ? h('button', { 'data-action': action, title: action === 'screen:peace' && !war ? 'you are not at war with them' : SCREENS[action].help, disabled: (!foreign && !['screen:requisition', 'screen:workshops'].includes(action)) || (action === 'screen:peace' && !war) || (action === 'screen:talks' && !!warWith(owner) && !war), onclick: run(screens[action]) }, action === 'screen:talks' ? talkTitle(owner) : action === 'screen:peace' && war ? peaceTitle(war.id) : SCREENS[action].title) : h('button', { 'data-action': action, title: TIPS[action] ?? FORMS[action].help ?? FORMS[action].title,
    onclick: run(() => openDraft(action, action === 'orderMove' ? { to: id } : preset)) }, FORMS[action].title))
  const sub = (label, kids) => h('details', null, h('summary', null, label), h('div', { class: 'ctxsub' }, kids))
  const foes = foreign ? enemiesOf({ state: app.client.state }, me) : [], peace = foreign && !foes.includes(owner) ? 'You are not at war with them' : null
  const plan = (label, objective, target, off) => h('button', { disabled: !!off, title: off || null, onclick: run(async () => {
    const { plans } = await app.q('plans', { country: me }); let n = 1; while (plans.some(p => p.id === `bp.${me}.${n}`)) n++
    await app.client.submit({ actor: { kind: 'government', country: me }, type: 'setBattlePlan', params: { planId: `bp.${me}.${n}`, objective, target, setting: 'balanced' } })
    app.ui.workspace = 'Military'; app.ui.tab.Military = 'Plans'; await renderAll() }) }, label)
  const held = own && app.client.state.commitments.find(c => c.type === 'colonizeProvince' && c.actor.country === me && c.params.province === id)
  const settlers = held ? h('button', { id: 'ctx-colonize', onclick: run(() => openDraft('liftFreeColonization', { id: held.id })) }, 'Stop colonizing this province…')
    : h('button', { id: 'ctx-colonize', disabled: foreign || province.terrain === 'Sea', title: foreign ? 'It belongs to another country' : province.terrain === 'Sea' ? 'People can not settle on water' : null, onclick: run(() => openDraft('colonizeProvince', { province: id })) }, 'Colonize this province…')
  const quick = [settlers, h('button', { id: 'ctx-merge', onclick: run(() => openMerge(id)) }, 'Merge armies here…'),
    own && region ? h('button', { id: 'ctx-transfer', onclick: run(() => startPaint(region)) }, `Transfer provinces into ${region}…`) : null,
    own && region ? plan(`Battle plan: defend ${region}`, 'defend', { regions: [region] }) : null,
    own ? plan('Battle plan: defend the whole country', 'defend_country', null) : null,
    foreign && region ? plan(`Battle plan: capture ${region}`, 'capture_region', { regions: [region] }, peace) : null,
    foreign ? plan('Battle plan: capture the whole country', 'capture_country', { countries: [owner] }, peace) : null]
  const menu = h('div', { id: 'ctxmenu' }, h('h3', null, `${id} · ${own ? 'your land' : owner ? app.pkg.countries.countries[owner]?.name ?? owner : 'unclaimed'}`), quick,
    Object.entries(menuFor(own)).map(([group, cats]) => sub(group, Object.entries(cats).filter(([, ids]) => ids.length).map(([cat, ids]) => sub(cat, ids.map(item))))))
  document.body.append(menu)
  const place = () => { menu.style.left = `${Math.max(0, Math.min(x, innerWidth - menu.offsetWidth - 4))}px`; menu.style.top = `${Math.max(0, Math.min(y, innerHeight - menu.offsetHeight - 4))}px` }
  place(); menu.addEventListener('toggle', place, true)
  setTimeout(() => document.addEventListener('pointerdown', function away(e) { if (menu.contains(e.target)) return; document.removeEventListener('pointerdown', away); closeContextMenu() }), 0) }
