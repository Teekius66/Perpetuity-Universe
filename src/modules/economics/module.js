import { economicsDerive } from './derive.js'
import { step3, drawFromZone } from './step.js'
import { borderShortages } from './shortages.js'
/** `shared`: what step 3 writes anew every turn. Until then a turn only reads last turn's record, so the engine does not copy it (kernel/clone.js). Never edit one of these before step 3 has replaced it. */
const shared = ['lastTrade', 'lastMarket', 'lastConsumption', 'lastIncome', 'lastProduced', 'lastOutput', 'currentFlow'].map(k => `economy.${k}`)
export const economicsModule = { id: 'economics', shared, derive: { ...economicsDerive, borderShortages }, steps: { 3: step3 }, services: { draw: drawFromZone } }
