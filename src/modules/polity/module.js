import { politySvc } from './derive.js'
import { step5 } from './step.js'
import { remainingDerive, remainingHandlers } from './remaining.js'
import { portraitDerive, settledAct } from './portrait.js'
import { blockers, vetoLevel } from './say.js'
import { gateHolders, stanceFns, entitlementLoss, imposeLoss, overruleVeto, breakLaw, decideCellActions, decayFns, acceptance, cellRung, factions, crisisSeverity } from './behaviour.js'
export const polityModule = { id: 'polity', direct: ['right', 'duty'], land: ['rightsHeld', 'lawPrestige'], derive: { ...politySvc, ...remainingDerive, ...portraitDerive, acceptance, cellRung, factions, crisisSeverity }, steps: { 5: step5 }, decayFns, handlers: remainingHandlers, settled: { 'polity.log': settledAct },
  gateHolders, blockers, vetoLevel, stanceFns, entitlementLoss, imposeLoss, overruleVeto, breakLaw, decideCellActions }
