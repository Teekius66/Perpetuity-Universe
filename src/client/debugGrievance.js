// client/debugGrievance.js — DEBUG ONLY: sets the grievance over one need for every cell of a scope, to bring up Questions on demand. Never used by turn resolution, which moves it on from there by its own rules.
import { cellsOfScope } from './readoutsLedger.js'

export function debugSetGrievance(state, ruleset, ctx, scope, need, value) {
  if (!ruleset.needs[need] || !(value >= 0 && value <= 1)) return 0
  const keys = cellsOfScope(ctx, scope).map(c => c.key); for (const k of keys) (state.polity.cells[k].grievance ??= {})[need] = value
  return keys.length }
