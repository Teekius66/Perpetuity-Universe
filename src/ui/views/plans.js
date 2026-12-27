// ui/views/plans.js — Military › Plans (ui__kb, Rule 44): make a Battle Plan and drag armies onto it. A plan's title is its goal filter: name, objective, target and setting, always open to change. Every change is a queued order; the cards show the queued state.
import { h, card, badge } from '../dom.js'
import { renderAll } from '../app.js'
import { splitArmies } from '../split.js'
import { planName, PLAN_NAME_MAX, targetCountries, targetRegions } from '../../modules/war/plans.js'
const OBJECTIVES = { defend: 'Defend Regions', defend_country: 'Defend the whole country', screen_plan: 'Screen another plan', capture_province: 'Capture a province', capture_region: 'Capture Regions', capture_country: 'Capture whole countries', eliminate: 'Eliminate armies' }
const MULTI = new Set(['defend', 'capture_region'])                  // these take several Regions
const ATTACKS = new Set(['capture_province', 'capture_region', 'capture_country', 'eliminate'])      // only against those you are at war with
const SETTINGS = ['aggressive', 'balanced', 'cautious']
const PLAN_ORDERS = ['setBattlePlan', 'assignBattlePlan', 'deleteBattlePlan']

/** State plans with the queued plan orders applied on top. */
export function withQueued({ plans, armies, enemies = [] }, orders) {
  const P = new Map(plans.map(p => [p.id, p])), A = new Map(armies.map(a => [a.id, { ...a }]))
  for (const o of orders.filter(o => PLAN_ORDERS.includes(o.type))) { const q = o.params
    if (o.type === 'setBattlePlan') P.set(q.planId, { id: q.planId, objective: q.objective, target: q.target, setting: q.setting, name: q.name ?? P.get(q.planId)?.name, queued: P.get(q.planId)?.queued ?? !P.has(q.planId) })
    else if (o.type === 'deleteBattlePlan') { P.delete(q.planId); for (const a of A.values()) if (a.plan === q.planId) a.plan = null }
    else if (A.has(q.armyId)) A.get(q.armyId).plan = q.planId }
  return { plans: [...P.values()].sort((a, b) => a.id.localeCompare(b.id)), armies: [...A.values()], enemies } }

// A click elsewhere closes an open tick list.
const closeLists = (ui, keep) => document.querySelectorAll('.plan-pick[open]').forEach(el => { if (el.contains(keep)) return; ui.planOpen?.delete(el.dataset.pick); el.open = false })
let listening = false

export async function plansTab(app) {
  if (!listening) { listening = true; document.addEventListener('pointerdown', e => closeLists(app.ui, e.target)) }
  const me = app.me(), u = app.ui, orders = await app.q('orders'), map = await app.q('map'), world = await app.q('world', { country: me })
  const { plans, armies, enemies } = withQueued(await app.q('plans', { country: me }), orders)
  const redraw = () => renderAll({ quiet: true })                    // no "loading" flash: the page keeps its place
  const submit = (type, params) => app.client.submit({ actor: { kind: 'government', country: me }, type, params })
  const drop = async match => { for (const o of orders) if (match(o)) await app.client.removeOrder(o.id) }
  const assign = async (armyId, planId) => { await drop(o => o.type === 'assignBattlePlan' && o.params.armyId === armyId); await submit('assignBattlePlan', { armyId, planId }); await renderAll() }
  const remove = async p => { await drop(o => (o.type === 'setBattlePlan' || o.type === 'assignBattlePlan') && o.params.planId === p.id); if (!p.queued) await submit('deleteBattlePlan', { planId: p.id }); await renderAll() }
  const save = async p => { await drop(o => o.type === 'setBattlePlan' && o.params.planId === p.id); await submit('setBattlePlan', { planId: p.id, objective: p.objective, target: p.target, setting: p.setting, ...(p.name !== undefined ? { name: p.name } : {}) }); await redraw() }
  const provinces = Object.keys(map.provinces), regions = [...new Set(provinces.filter(p => map.provinces[p].owner === me).map(p => map.regions[p]))].filter(Boolean).sort()
  const nameOf = id => world.others.find(o => o.id === id)?.name ?? app.pkg.countries.countries[id]?.name ?? id
  const allRegions = [...new Set(Object.values(map.regions))].filter(Boolean).sort()
  const regionLabel = r => `${r} (${nameOf(map.provinces[Object.keys(map.regions).find(p => map.regions[p] === r)]?.owner) ?? 'unowned'})`
  const foes = new Set(enemies), hostile = p => foes.has(map.provinces[p]?.owner) || foes.has(map.occupations[p]?.occupier), hostileRegions = new Set(provinces.filter(hostile).map(p => map.regions[p]))
  const targets = (objective, self) => objective === 'defend' ? regions.map(r => [r, r])
    : objective === 'screen_plan' ? plans.filter(p => p.id !== self).map(p => [p.id, planName(p)])
    : objective === 'capture_region' ? allRegions.filter(r => hostileRegions.has(r)).map(r => [r, regionLabel(r)])
    : provinces.filter(p => map.provinces[p].terrain !== 'Sea' && hostile(p)).sort((a, b) => (a === u.selected?.id ? -1 : b === u.selected?.id ? 1 : a.localeCompare(b))).map(p => [p, `${p} (${nameOf(map.provinces[p].owner) ?? 'unowned'})`])
  const sel = (options, value, onchange, title) => h('select', { title, onchange: e => onchange(e.target.value) }, options.map(([v, l, off]) => h('option', { value: v, selected: v === value, disabled: !!off, title: off || null }, l)))
  const chip = a => h('span', { class: 'chip', 'data-army': a.id, draggable: 'true', title: 'Drag onto a plan', ondragstart: e => e.dataTransfer.setData('text/plain', a.id) }, `${a.id} · ${a.men} men at ${a.position} `, a.manual ? badge('manual order', 'warn') : null, a.merge ? badge(`merging at ${a.merge}`, 'muted') : null,
    sel([['', 'no plan'], ...plans.map(p => [p.id, planName(p)])], a.plan ?? '', v => assign(a.id, v || null), 'Move to a plan'))
  const zone = (planId, ...kids) => h('div', { class: 'col dropzone', ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (armies.some(a => a.id === id)) assign(id, planId) } }, kids)
  const members = planId => armies.filter(a => (a.plan ?? null) === planId).map(chip)
  /** Tick list that drops down from the title; it stays open while the player ticks. */
  const open = u.planOpen ??= new Set()
  const pickList = (id, title, options, picked, changed, none = 'choose\u2026', empty = 'Nothing to choose.') => { const key = `${id}:${title}`, names = options.filter(([v]) => picked.includes(v)).map(([, l]) => l)
    const el = h('details', { class: 'plan-pick', open: open.has(key), 'data-pick': key }, h('summary', { title: names.join(', ') || null }, `${title}: ${names.length ? names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '') : none}`),
      h('span', { class: 'multi' }, options.length ? options.map(([v, l]) => h('label', null, h('input', { type: 'checkbox', value: v, checked: picked.includes(v), onchange: e => { if (e.target.checked) picked.push(v); else picked.splice(picked.indexOf(v), 1); changed() } }), ` ${l}`)) : h('span', { class: 'muted' }, empty)))
    el.addEventListener('toggle', () => { if (!el.isConnected) return; if (el.open) open.add(key); else open.delete(key) }); return el }
  /** The goal filter in a plan's title, on a draft `d`. `changed(target)` hears every change, with null while the goal lacks a target. */
  const goalBar = (d, id, changed) => {
    const hunting = d.objective === 'eliminate', multi = MULTI.has(d.objective), whole = d.objective === 'defend_country', taking = d.objective === 'capture_country', free = !hunting && !multi && !whole && !taking, options = hunting || whole || taking ? [] : targets(d.objective, id)
    // what the plan aims at now stays on the list, taken or not
    if (d.objective === 'capture_region') for (const r of d.regions) if (!options.some(([v]) => v === r)) options.unshift([r, regionLabel(r)])
    if (d.objective === 'capture_province' && d.target && map.provinces[d.target] && !options.some(([v]) => v === d.target)) options.unshift([d.target, `${d.target} (${nameOf(map.provinces[d.target].owner) ?? 'unowned'})`])
    if (multi) d.regions = d.regions.filter(r => options.some(([v]) => v === r))
    const known = options.some(([v]) => v === d.target)
    const target = () => (taking ? (d.countries.length ? { countries: [...d.countries] } : null) : hunting ? (d.countries.length ? { countries: [...d.countries], regions: [...d.regions] } : null) : multi ? (d.regions.length ? { regions: [...d.regions] } : null)
      : whole ? (d.defend.length ? { countries: [...d.defend] } : null) : options.some(([v]) => v === d.target) ? d.target : null)
    const tell = () => changed(target()), others = world.others.map(o => [o.id, o.name]), noWar = 'You are not at war with anyone.'
    // enemies, and what the plan aims at already even if that war is over (rebels are fought, not annexed)
    const against = [...enemies.filter(c => hunting || world.others.some(o => o.id === c)).map(c => [c, nameOf(c)]), ...d.countries.filter(c => !foes.has(c)).map(c => [c, `${nameOf(c)} (not at war)`])]
    return { target, parts: [sel(Object.entries(OBJECTIVES).map(([k, l]) => [k, l, ATTACKS.has(k) && !enemies.length && k !== d.objective ? noWar : null]), d.objective, v => { d.objective = v; d.target = ''; d.regions = []; d.countries = []; tell() }, 'Objective'),
      free ? sel([...(known ? [] : [['', options.length ? 'choose a target\u2026' : 'nothing to choose']]), ...options], known ? d.target : '', v => { d.target = v; tell() }, 'Target') : null,
      whole ? pickList(id, 'Countries', [[me, `${nameOf(me)} (own)`], ...others], d.defend, tell) : null,
      multi ? pickList(id, 'Regions', options, d.regions, tell, undefined, d.objective === 'capture_region' ? noWar : undefined) : null,
      taking ? pickList(id, 'Countries', against, d.countries, tell, undefined, noWar) : null,
      hunting ? [pickList(id, 'Armies of', against, d.countries, tell, undefined, noWar), pickList(id, 'In', allRegions.map(r => [r, regionLabel(r)]), d.regions, tell, 'any Region')] : null] } }
  const settings = (value, on) => sel(SETTINGS.map(s => [s, s]), value, on, 'Setting: how strong the plan must be before it attacks')
  const nameBox = (value, shown, on) => h('input', { type: 'text', class: 'plan-name', maxlength: PLAN_NAME_MAX, value, placeholder: shown, title: 'Name of the plan; click to rename', 'aria-label': 'Name of the plan', onkeydown: e => { if (e.key === 'Enter') e.target.blur() }, onchange: e => on(e.target.value.trim()) })
  const draftOf = p => ({ objective: p.objective, target: typeof p.target === 'string' ? p.target : '', countries: ['eliminate', 'capture_country'].includes(p.objective) ? [...targetCountries(p.target)] : [],
    regions: p.objective === 'defend' || p.objective === 'capture_region' ? [...(p.target?.regions ?? [p.target])] : [...(p.target?.regions ?? [])], defend: [...(p.objective === 'defend_country' ? p.target?.countries ?? [me] : [me])] })
  const nextId = () => { let n = 1; while (plans.some(p => p.id === `bp.${me}.${n}`)) n++; return `bp.${me}.${n}` }
  const blank = () => ({ name: '', objective: 'defend', setting: 'balanced', target: '', countries: [], regions: [], defend: [me] })
  const d = u.planDraft ??= blank(), fresh = goalBar(d, 'new', redraw), id = nextId()
  // Goals changed but not yet complete (no target chosen): kept here, while the plan itself keeps its old goal.
  const pending = u.planEdits ??= {}
  for (const k of Object.keys(pending)) if (!plans.some(p => p.id === k)) delete pending[k]
  /** What an attack plan waits for: names of those it aims at who are no longer enemies. */
  const idle = p => (['capture_country', 'eliminate'].includes(p.objective) ? targetCountries(p.target).filter(c => !foes.has(c)).map(nameOf) : p.objective === 'capture_region' ? targetRegions(p.target).filter(r => !hostileRegions.has(r)).map(regionLabel)
    : p.objective === 'capture_province' && !hostile(p.target) && map.provinces[p.target]?.owner !== me ? [`${p.target} (${nameOf(map.provinces[p.target]?.owner) ?? 'unowned'})`] : [])
  const planCard = p => { const edit = pending[p.id] ?? draftOf(p), mine = members(p.id)
    const bar = goalBar(edit, p.id, target => { if (target === null) { pending[p.id] = edit; return redraw() } delete pending[p.id]; return save({ ...p, objective: edit.objective, target }) })
    return h('section', { class: 'card', 'data-plan': p.id }, h('div', { class: 'plan-title' }, nameBox(p.name ?? '', planName({ id: p.id }), name => save({ ...p, name })), bar.parts, settings(p.setting, v => save({ ...p, setting: v }))),
      pending[p.id] ? h('p', { class: 'bf-warn' }, `Choose a target. Until then the plan keeps its old goal (${OBJECTIVES[p.objective].toLowerCase()}).`) : null,
      idle(p).length ? h('p', { class: 'bf-warn' }, `No war over ${idle(p).join(', ')}: the plan does not attack there.`) : null,
      zone(p.id, mine.length ? mine : h('p', { class: 'muted' }, 'Drag armies here.')), h('div', { class: 'row' }, h('button', { onclick: () => remove(p) }, 'Delete plan'))) }
  const planList = [card('New battle plan', h('div', { class: 'plan-title', id: 'plan-new' }, nameBox(d.name, planName({ id }), v => { d.name = v }), fresh.parts, settings(d.setting, v => { d.setting = v }),
    h('button', { class: 'primary', id: 'plan-create', disabled: fresh.target() === null, onclick: () => { u.planDraft = null; return save({ id, objective: d.objective, setting: d.setting, target: fresh.target(), name: d.name }) } }, 'Create plan'))),
  plans.map(planCard)]
  const loose = armies.filter(a => !a.plan)
  const autoAssign = async () => { for (const [armyId, planId] of splitArmies(plans, loose, armies)) { await drop(o => o.type === 'assignBattlePlan' && o.params.armyId === armyId); await submit('assignBattlePlan', { armyId, planId }) } await renderAll() }
  const pool = card('Armies under manual command', h('button', { id: 'plan-auto', disabled: !plans.length || !loose.length, title: 'Share these armies among all plans by strength', onclick: autoAssign }, 'Auto-assign'), zone(null, members(null).length ? members(null) : h('p', { class: 'muted' }, 'None.')))
  return h('div', { class: 'plansplit' }, h('div', { id: 'planlist' }, planList), h('div', { id: 'planarmies' }, pool)) }
