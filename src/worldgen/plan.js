// worldgen/plan.js — a scenario made from another one and a table (spec worldgen__spec.md, "Scenario plans"): the land of one Country of the base scenario is divided among the Countries of the table.
// Pure and deterministic: (base documents, plan) -> {docs, report}. `plan` is scenarios/<id>/plan.json, hand-editable; nothing about a Country is written in this file.
// The base's map, its other Countries, their people and laws are kept; Region ids are derived again, so the kept cells are renamed to them.
import { neighbors, provId, edgeKey, distance } from '../modules/worldmap/hex.js'
import { regionsOf } from '../data/validators/index.js'
import { defaultLaborProfile } from '../modules/nations/profile.js'
import { makeRng } from './terrain.js'
const sum = a => a.reduce((s, x) => s + x, 0), byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** Whole numbers proportional to `parts` that add up to `total`. */
export function shareOut(total, parts) {
  const all = sum(parts); if (!(all > 0)) return parts.map(() => 0)
  const raw = parts.map(x => total * x / all), out = raw.map(Math.floor); let left = total - sum(out)
  for (const i of raw.map((x, i) => i).sort((a, b) => (raw[b] - out[b]) - (raw[a] - out[a]) || a - b)) { if (left <= 0) break; if (parts[i] > 0) { out[i]++; left-- } }
  return out }

export function assembleFromPlan(base, plan) {
  const docs = structuredClone(base), { world, nations, countries, polity } = docs, P = world.provinces, { w, h } = world.grid
  const ids = Object.keys(P).sort(byId), rng = makeRng(`${plan.manifest.seed}:plan`), around = id => neighbors(P[id].x, P[id].y, w, h).map(n => provId(n.x, n.y)), room = p => p.maxPopulationDensity * p.maxArea
  const old = regionsOf(base).regions, C = plan.countries, names = Object.keys(C), codeOf = Object.fromEntries(names.map(c => [C[c].code, c]))

  // ---- land and people: every settled province at `density` of what it can hold, the rest empty and unowned
  if (plan.realm.length !== h || plan.realm.some(r => r.length !== w)) throw new Error(`plan: 'realm' must be ${h} rows of ${w} characters`)
  const freed = ids.filter(id => P[id].owner === plan.replaces), land = Object.fromEntries(names.map(c => [c, []]))
  for (const id of freed) { const p = P[id]; delete p.owner; Object.assign(p, { habitability: 'Wasteland', population: 0, urbanization: 0, sanitation: 0, infrastructureLevel: 0, tradeInfrastructureLevel: 0 }); nations.presence[id] = {}; world.warehouses[id] = { capacity: null, stock: {} } }
  plan.realm.forEach((row, y) => [...row].forEach((code, x) => { if (code === '.') return
    const id = provId(x, y), c = codeOf[code]; if (!c) throw new Error(`plan: unknown Country code '${code}' at ${x},${y}`)
    if (!freed.includes(id)) throw new Error(`plan: ${id} is not land of ${plan.replaces} in the base scenario`)
    land[c].push(id) }))
  const capital = {}
  for (const c of names) { const mine = land[c].sort(byId), at = C[c].at ? { x: C[c].at[0], y: C[c].at[1] } : { x: Math.round(sum(mine.map(p => P[p].x)) / mine.length), y: Math.round(sum(mine.map(p => P[p].y)) / mine.length) }
    capital[c] = [...mine].sort((a, b) => room(P[b]) - room(P[a]) || distance(P[a], at) - distance(P[b], at) || byId(a, b))[0]
    for (const id of mine) { const p = P[id]
      Object.assign(p, { owner: c, habitability: 'Settled', ...plan.province, ...(id === capital[c] ? plan.capital : {}), population: Math.round(room(p) * plan.density * (1 + plan.densityNoise * (2 * rng() - 1))) })
      const yields = plan.land[c]; if (yields) p.resourceOverrides = { ...yields } } }

  // ---- roads through every range: a Mountain-Mountain border without a pass is closed to armies
  if (plan.openMountains) { const known = new Set(world.edges.map(e => edgeKey(e.a, e.b)))
    for (const a of ids) if (P[a].terrain === 'Mountain') for (const b of around(a)) if (a < b && P[b].terrain === 'Mountain' && !known.has(edgeKey(a, b))) world.edges.push({ a, b, type: 'mountain_pass', fortress: false, bridge: false })
  }
  for (const [a, b] of plan.lanes ?? []) world.edges.push({ a, b, type: 'sea_lane', fortress: false, bridge: false })
  world.edges.sort((x, y) => byId(edgeKey(x.a, x.b), edgeKey(y.a, y.b)))

  // ---- fortresses: `forts[c]` = [[neighbour, borders], ...]; each is one unbroken line of open borders (never a pass: that would close the road) around the border nearest to the capital
  const forts = {}, touches = ([a, b], [c, d]) => { const s = [a, b].filter(p => p === c || p === d); return s.length === 1 && around(a === s[0] ? b : a).includes(c === s[0] ? d : c) }
  for (const [c, list] of Object.entries(plan.forts ?? {})) for (const [other, n] of list) { const known = new Map(world.edges.map(e => [edgeKey(e.a, e.b), e]))
    const open = land[c].flatMap(a => around(a).filter(b => P[b].owner === other && !known.has(edgeKey(a, b))).map(b => [a, b])).sort((x, y) => distance(P[x[0]], P[capital[c]]) - distance(P[y[0]], P[capital[c]]) || byId(edgeKey(...x), edgeKey(...y)))
    if (!open.length) throw new Error(`plan: ${c} has no open border with ${other} for a fortress`)
    const line = [open.shift()]; while (line.length < n) { const i = open.findIndex(e => line.some(l => touches(l, e))); if (i < 0) break; line.push(...open.splice(i, 1)) }
    const fort = `fort.0.${line.map(e => edgeKey(...e)).sort()[0]}`; (forts[c] ??= []).push(line)
    for (const [a, b] of line) world.edges.push({ a, b, fortress: true, bridge: false, owner: c, home: a, fort }) }
  world.edges.sort((x, y) => byId(edgeKey(x.a, x.b), edgeKey(y.a, y.b)))

  // ---- the kept Countries' cells under the new Region ids
  const regions = regionsOf(docs).regions, idOf = new Map(Object.entries(regions).map(([r, x]) => [x.provinces.join(), r])), kept = {}
  for (const [k, cell] of Object.entries(polity.cells)) { const [n, e, r] = k.split('|'); if (old[r].owner === plan.replaces) continue
    const now = idOf.get(old[r].provinces.join()); if (!now) throw new Error(`plan: Region ${r} of ${old[r].owner} is not the same Region any more`)
    kept[`${n}|${e}|${now}`] = cell }
  polity.cells = kept
  const of = Object.fromEntries(names.map(c => [c, Object.keys(regions).filter(r => regions[r].owner === c).sort((a, b) => a.slice(1) - b.slice(1))]))

  // ---- Nations: a minority lives mostly in the Region nearest to its own Country, the rest is spread over the other Regions
  for (const [id, n] of Object.entries(plan.nations)) nations.nations[id] = { name: n.name, color: n.color, reactionTemperament: n.temperament, poolAffinity: { ...n.affinity }, prefTraits: { ...n.pref } }
  const home = Object.fromEntries(names.map(c => [C[c].nation, c]).reverse()), focus = {}
  for (const c of names) { const people = p => P[p].population, all = sum(land[c].map(people)), part = Object.fromEntries(land[c].map(p => [p, {}])); focus[c] = {}
    for (const [n, share] of Object.entries(C[c].minorities ?? {})) {
      const theirs = land[home[n]] ?? land[c], far = r => Math.min(...regions[r].provinces.flatMap(p => theirs.map(q => distance(P[p], P[q])))) - 1e-7 * sum(regions[r].provinces.map(people)), free = of[c].filter(r => !Object.values(focus[c]).includes(r))
      const r = focus[c][n] = (free.length ? free : of[c]).sort((a, b) => far(a) - far(b) || byId(a, b))[0], there = regions[r].provinces, single = of[c].length === 1
      const inFocus = single ? share * all : Math.min(plan.minority.focus * share * all, plan.minority.local * sum(there.map(people))), rest = land[c].filter(p => single || !there.includes(p)), others = sum(rest.map(people))
      for (const p of there) part[p][n] = inFocus / sum(there.map(people))
      if (!single) for (const p of rest) part[p][n] = (part[p][n] ?? 0) + (share * all - inFocus) / others }
    for (const p of land[c]) { const ns = Object.keys(part[p]), row = shareOut(people(p), [1 - sum(Object.values(part[p])), ...ns.map(n => part[p][n])]); nations.presence[p] = Object.fromEntries([C[c].nation, ...ns].map((n, i) => [n, row[i]]).filter(([, x]) => x > 0)) } }

  // ---- cells: the Estates of the form of government; work = the Estate's template, bent by the Nation's affinity and by the Country's own `work`
  const jungle = r => regions[r].provinces.some(p => P[p].terrain === 'Jungle')
  for (const c of names) for (const r of of[c]) { const G = plan.matrices[C[c].matrix], estates = Object.keys(G.estates)
    for (const n of Object.keys(nations.nations)) { const pop = sum(regions[r].provinces.map(p => nations.presence[p][n] ?? 0)); if (pop < 1) continue
      const heads = shareOut(pop, estates.map(e => G.estates[e]))
      estates.forEach((e, i) => { if (!heads[i]) return
        const E = polity.estates[e], work = defaultLaborProfile(E.labourShare, nations.nations[n].poolAffinity); for (const [pool, x] of Object.entries(plan.work[c] ?? {})) if (work[pool]) work[pool] *= x
        const all = sum(Object.values(work)), f = all > 0.95 ? 0.95 / all : 1, labour = Object.fromEntries(Object.entries(work).map(([pool, x]) => [pool, Math.round(heads[i] * x * f)]))
        if (e === 'peasants' && jungle(r) && plan.reagents) { const m = Math.round(labour.Agriculture * plan.reagents); labour.Agriculture -= m; labour['Reagent Gathering'] = m }
        polity.cells[`${n}|${e}|${r}`] = { population: heads[i], wealth: Math.round(heads[i] * (E.wealthPerCap ?? 0)), labour } }) } }

  // ---- Countries, laws, stores
  delete countries.countries[plan.replaces]; delete polity.countryLaws[plan.replaces]; delete polity.lawTemplates[plan.replaces]; delete polity.governments[plan.replaces]
  for (const c of Object.values(countries.countries)) { c.isPlayer = false; c.aiProfile ??= 'default' }
  const entry = (scope, value) => ({ scope, value, declaredTurn: 0 }), estate = e => ({ kind: 'estate', estate: e }), tensions = {}
  for (const c of names) { const x = C[c], G = plan.matrices[x.matrix], has = e => e in G.estates, rights = {}, duties = { Taxation: [entry({ kind: 'empire' }, { ...G.tax, ...(x.tax ?? {}) })] }, requisitions = [], put = (t, id, e) => (t[id] ??= []).push(e)
    const grant = {}; for (const by of [G.grant, plan.forms[x.government]]) for (const [id, es] of Object.entries(by)) for (const [e, v] of Array.isArray(es) ? es.map(e => [e, true]) : Object.entries(es)) if (has(e)) (grant[id] ??= {})[e] ??= v      // a list = the Right itself; {estate: level} = a Veto's level
    for (const [id, es] of Object.entries(grant)) for (const [e, v] of Object.entries(es)) put(rights, id, { ...entry(estate(e), v), ...(id === 'CouncilNational' && G.bindingCouncil ? { binding: true } : {}) })
    for (const [id, es] of Object.entries(G.deny)) for (const e of es) put(rights, id, entry(estate(e), false))
    for (const [e, v] of Object.entries(G.retinue)) put(rights, 'Retinue', entry(estate(e), v))
    for (const [id, by] of Object.entries({ ...G.duties, ...(x.duties ?? {}) })) for (const [e, v] of Object.entries(by)) put(duties, id, entry(estate(e), v))
    countries.countries[c] = { name: x.name, color: x.color, titularNations: [x.nation], isPlayer: c === plan.player, aiProfile: c === plan.player ? null : 'default' }

    // ---- tensions: each sits in a Region of its own (a Country of one Region has both there); its standing laws keep it alive, `start` is the grievance on the first turn
    const used = Object.values(focus[c]); tensions[c] = []
    for (const t of x.tensions) { const K = plan.tensionKinds[t.kind], laws = K.laws.map(([kind, id, who, value]) => [kind, id, who, t.sizes?.[id] ?? value]), people = K.people === 'nation' ? [] : K.people.filter(has), crowd = r => sum(regions[r].provinces.map(p => P[p].population))
      const region = K.people === 'nation' ? focus[c][t.nation] : [...of[c]].sort((a, b) => used.includes(a) - used.includes(b) || crowd(b) - crowd(a) || byId(a, b))[0]
      if (!region) throw new Error(`plan: ${c} has no minority '${t.nation}'`)
      used.push(region)
      const scopes = who => (who === 'people' && K.people === 'nation' ? [{ kind: 'nationRegion', nation: t.nation, region }] : (who === 'people' ? people : K.lords.filter(has)).map(e => ({ kind: 'estateRegion', estate: e, region })))
      for (const [kind, id, who, value] of laws) for (const scope of scopes(who)) {
        if (kind === 'requisitions') requisitions.push({ scope, target: { good: id }, amount: value, unit: 'fraction' }); else put(kind === 'rights' ? rights : duties, id, entry(scope, value)) }
      if (K.policy) (countries.countries[c].assimilationPolicy ??= {})[t.nation] = K.policy
      const cells = Object.entries(polity.cells).filter(([k]) => { const [n, e, r] = k.split('|'); return r === region && (K.people === 'nation' ? n === t.nation : people.includes(e)) })
      for (const [, cell] of cells) cell.grievance = { ...(cell.grievance ?? {}), [K.need]: t.start ?? K.start }
      tensions[c].push({ kind: t.kind, need: K.need, region, ...(t.nation ? { nation: t.nation } : {}), population: sum(cells.map(([, cell]) => cell.population)) }) }

    polity.lawTemplates[c] = { rights, duties, requisitions, ...(grant.CouncilNational ? { assemblies: { empire: { since: 0 } } } : {}) }
    polity.countryLaws[c] = { template: c, overrides: { estateLabels: { ...G.labels } } }
    const people = sum(land[c].map(p => P[p].population)), borders = sum((forts[c] ?? []).map(f => f.length))
    polity.governments[c] = { ledger: Math.round(people * (x.ledgerPerHead ?? plan.ledgerPerHead) + borders * plan.fortReserve * plan.fortCost), commitBureaucrats: 1 }
    for (const p of land[c]) world.warehouses[p] = { capacity: null, stock: Object.fromEntries(Object.entries({ ...plan.stockPerHead, ...(plan.stock[c] ?? {}) }).map(([g, q]) => [g, Math.round(P[p].population * q)]).filter(([, q]) => q > 0)) } }
  for (const [c, x] of Object.entries(plan.landless ?? {})) { countries.countries[c] = { name: x.name, color: x.color, titularNations: [], isPlayer: c === plan.player, aiProfile: null, landless: true }
    polity.lawTemplates[c] = { rights: {}, duties: {}, requisitions: [] }; polity.countryLaws[c] = { template: c }; polity.governments[c] = { ledger: 0, commitBureaucrats: 0 } }

  // ---- relations: a claim covers the target's Region nearest to the holder
  const nearest = (from, to) => [...of[to]].sort((a, b) => { const d = r => Math.min(...regions[r].provinces.flatMap(p => land[from].map(q => distance(P[p], P[q])))); return d(a) - d(b) || byId(a, b) })[0]
  docs.relations = { ...docs.relations, claims: [...(docs.relations.claims ?? []), ...plan.claims.flatMap(([holder, target]) => regions[nearest(holder, target)].provinces.map(province => ({ holder, target, province })))],
    treaties: [...(docs.relations.treaties ?? []), ...plan.dependencies.map(([overlord, subject]) => ({ kind: 'Dependency', overlord, subject, parties: [overlord, subject], axes: [{ axis: 'ForeignPolicy', terms: {} }] }))] }
  docs.manifest = { schemaVersion: 1, ...plan.manifest }; docs.scenario = { ...docs.scenario, playerCountry: plan.player }; delete docs.overrides
  const report = { free: freed.length - sum(names.map(c => land[c].length)), countries: Object.fromEntries(names.map(c => [c, { capital: capital[c], provinces: land[c].length, forts: (forts[c] ?? []).map(f => f.length), regions: of[c], population: sum(land[c].map(p => P[p].population)), focus: focus[c], tensions: tensions[c] }])) }
  return { docs, report } }
