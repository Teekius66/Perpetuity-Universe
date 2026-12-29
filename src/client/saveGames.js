// client/saveGames.js — save snapshot format and storage. A snapshot is plain JSON and carries its own ruleset,
// so a game keeps the numbers it was started with. Spec: kernel_engine__spec.md §13.
import { upgradeAct, upgradeLaw, upgradeRules } from '../modules/polity/say.js'
export const SAVE_FORMAT = 'elental.save', SAVE_VERSION = 1

export const makeSnapshot = client => structuredClone({ format: SAVE_FORMAT, version: SAVE_VERSION, turn: client.state.meta.turn,
  ruleset: client.ruleset, state: client.state, orders: client.orders, seq: client.seq, history: client.history })

/** Snapshot (object or JSON text) → the EngineClient fields it restores. Throws on anything that is not a save of this version. */
export function readSnapshot(snapshot) {
  const s = typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot
  if (s?.format !== SAVE_FORMAT) throw new Error('not an Elental save')
  if (s.version !== SAVE_VERSION) throw new Error(`save version ${s.version} is not supported (expected ${SAVE_VERSION})`)
  if (!s.state?.meta || !s.ruleset?.tuning) throw new Error('the save is incomplete')
  const out = structuredClone({ ruleset: s.ruleset, state: s.state, orders: s.orders ?? [], seq: s.seq ?? 0, history: s.history ?? [] })
  upgradeRules(out.ruleset); const army = [...new Set([...Object.values(out.ruleset.pools ?? {}).flatMap(p => Object.keys(p.combat?.upkeep ?? {})), 'Gunpowder'])].filter(g => out.ruleset.goods?.[g])
  for (const law of Object.values(out.state.polity?.law ?? {})) upgradeLaw(law, army)      // a save from before the seats were split, or with two kinds of requisition
  const act = a => upgradeAct(a, out.state.polity?.law?.[a?.actor?.country ?? out.state.player]); out.orders = out.orders.map(act)
  for (const d of Object.values(out.state.polity?.debate ?? {})) { if (d.bill?.law) d.bill.law = act(d.bill.law); if (d.proposal?.act) d.proposal.act = act(d.proposal.act); if (d.proposal?.acts) d.proposal.acts = d.proposal.acts.map(act); if (d.proposal?.saved) d.proposal.saved.acts = d.proposal.saved.acts.map(act) }
  return out
}

/** Named slots. `backend` = {get, set, delete, keys}, all async or sync; IndexedDB in the browser. */
export const saveSlots = (backend = idbBackend()) => ({
  save: async (name, client) => { await backend.set(name, await client.save()) },
  load: async (name, client) => { const s = await backend.get(name); if (!s) throw new Error(`no save named ${name}`); return client.load(s) },
  remove: async name => { await backend.delete(name) },
  list: async () => [...await backend.keys()].sort(),
})
export const memoryBackend = (m = new Map()) => ({ get: k => m.get(k), set: (k, v) => { m.set(k, structuredClone(v)) }, delete: k => { m.delete(k) }, keys: () => m.keys() })
export function idbBackend(factory = globalThis.indexedDB, db = 'elental', store = 'saves') {
  let opened
  const open = () => opened ??= new Promise((ok, no) => { const r = factory.open(db, 1); r.onupgradeneeded = () => r.result.createObjectStore(store); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const run = async (mode, op) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(store, mode), r = op(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error) }) }
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)), delete: k => run('readwrite', s => s.delete(k)), keys: () => run('readonly', s => s.getAllKeys()) }
}
