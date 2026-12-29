import { worldmapModule } from './worldmap/module.js'
import { administrationModule } from './administration/module.js'
import { economicsModule } from './economics/module.js'
import { polityModule } from './polity/module.js'
import { warModule } from './war/module.js'
import { diplomacyModule } from './diplomacy/module.js'
import { countriesModule } from './countries/module.js'
import { nationsModule } from './nations/module.js'
import { registerNationsActions } from './nations/actions.js'
import { registerAssimilationActions } from './nations/policy.js'
import { registerAutonomyActions } from './nations/autonomy.js'
import { registerDiplomacyActions } from './diplomacy/actions.js'
import { registerWarActions } from './war/actions.js'
import { ActionRegistry } from '../engine/engine.js'
import { registerPolityActions } from './polity/actions.js'
import { registerRemainingActions } from './polity/remaining.js'
import { registerWorldmapActions } from './worldmap/actions.js'
import { registerAdministrationActions } from './administration/actions.js'
import { registerEconomicsActions } from './economics/actions.js'
import { registerAiActions } from './ai/actions.js'
export const createModules = () => [worldmapModule, administrationModule, economicsModule, polityModule, warModule, diplomacyModule, countriesModule, nationsModule]
/** Acts that change no owner, Region, presence or list of cells: what was derived from those stays good after them (kernel/derive.js). Add an act only when its `apply` cannot reach any of them. */
const KEEPS_LAND = ['governmentGrant', 'governmentBuy', 'constructTradeInfra', 'buildWarehouse', 'buildWorkshops', 'setSpendingDial', 'forgiveDebts', 'grantWealth', 'borrow', 'improveRelations', 'cellRitual', 'cellMint', 'cellBuildGranary',
  'proposeTreaty', 'proposeTradeAgreement', 'proposeTariffExemption', 'openNegotiation', 'putTerm', 'setObservationAllocation', 'counterIntelligence', 'foreignPropaganda', 'liftCovert', 'setStandingShare', 'buildTradeInfra',
  'armedRevolt', 'hoard', 'counterPropaganda', 'taxRefusal', 'dutyWithholding', 'petition', 'persuade', 'orderMove', 'setStance', 'refitArmor', 'governmentSell', 'proposePeace', 'imposeTariff']
/** Acts that write only what no readout reads (the AI's own memory): nothing derived is dropped after them. */
const KEEPS_ALL = ['aiMemo']
export function createRegistry() { const r = new ActionRegistry(); registerPolityActions(r); registerRemainingActions(r); registerWorldmapActions(r); registerAdministrationActions(r); registerEconomicsActions(r); registerWarActions(r); registerDiplomacyActions(r); registerAiActions(r); registerNationsActions(r); registerAssimilationActions(r); registerAutonomyActions(r); for (const id of KEEPS_LAND) r.get(id).keepsLand = true; for (const id of KEEPS_ALL) r.get(id).keepsAll = true; return r }
