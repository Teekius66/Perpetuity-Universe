# Economics — Specification

KB: `kb/economics__kb.md`. Mirror of its `##/###` headings; cross-references live in kb only. Split out of `economics_polity__spec.md` (§1–§5, the Economics rules and tuning keys) on 2026-11-13; the Internal Politics part lives in `internal_politics__spec.md`. Synced to kb 2026-11-15 (Trade-Zone Network rev 4, Credit rev 2); **2026-11-24: the derive `produceCCOByRegion` (written 2026-11-21 for the assembly queue) is added to the Administrative Capability Envelope section (no kb change), and two stale lines about the structural Requisition hit are corrected**; **2026-11-29: the Government's economic Events (`governmentSell`, `governmentGrant`, `mint`, `borrow`) are in code (`economics/actions.js` and edits in `step.js`); no kb change (the kb already settles them: Rule 23, Money, Credit), the forms are spec decisions**; **2026-12-04: the voluntary Default Event `defaultDebt` is in code (`economics/actions.js`; no kb change — `actions__kb.md` and the Credit section already settle "Default/Repudiate costs creditor Opinion/Grievance through the Wealth Flow channels"; its parameters are spec decisions)**; **2026-12-07: synced to kb Credit rev 3 / Rules rev 3 (the designer's decisions: no Veto domain covers the voluntary Default, and a foreign creditor's Country gains a Rights-tier Restitution CB; the hand-off is in `polity/step.js` `readPolityQueue`, `internal_politics__spec.md`; the CB itself is Diplomacy's, `diplomacy__spec.md`)**. Besides kb, sources: `src/modules/economics/{derive,step,upkeep,teaching,module,actions}.js`, `src/modules/polity/step.js` (`readPolityQueue`, edited 2026-12-07), `src/modules/diplomacy/border.js` (borderOpenness), `src/kernel/allocation.js` (row `pool` tag), `tests/econ_polity.test.js`, `tests/economics_upkeep.test.js`, `tests/economics_zones.test.js`, `tests/polity_queue.test.js`, `tests/economics_gov.test.js` (**written 2026-11-29, not run**), `tests/default_debt.test.js` (**written 2026-12-04, not run**), `tests/default_cb.test.js` (**written 2026-12-07, not run**); for `produceCCOByRegion` only `administration__spec.md` and the changelog of 2026-11-22 (`src/modules/economics/derive.js` was not re-read on 2026-11-24). Where code and the old spec disagree, **code wins** (**code-led**) — except where the designer has decided for the kb (2026-11-13/14/15, marked **(code to follow kb)**). Anything the kb does not state is **(spec decision)**; both are listed under Status. Sections the code has not reached are **(target)**.

## Data Structures

State and conventions:
```js
state.economy = { warehouses: Record<provId, {capacity: number|null /*null = unlimited, JSON-safe*/, stock: Record<good, number>}>,
                  tradeInfra: Record<provId, number>, obligations: Obligation[], coinage: {supply, ratio0, lastVolume, issuers?: Record<CountryId, {fineness, face, seigniorage}>},   // issuers: written by `mint` (2026-11-29)
                  land: Record<provId, {holder: CellKey, share: number}[]>, lastOutput: Record<provId, number> /*@cache*/,
                  lastMarket: Record<zone, Record<good, {stock, demand /*people and armies*/, price, used?, asked? /*workshops, this turn*/}>> /*@cache for the Economy workspace*/, lastRate: Record<zone, number> /*@cache*/,
                  lastConsumption: Record<CellKey, …> /*@cache, Consumption Tiers*/, lastTrade: {zones, supply, used, army} /*@cache, Trade-Zone Edges*/ }
state.admin.governments[country].poolUnmet: Record<pool, number>          // written by ledgerUpdate every turn (replaced, never accumulated); read by produceCCO
state.admin.governments[country].borrowRequest?: number                   // (2026-11-29) this turn's Borrow demand, written by `borrow`, cleared by creditClearing
state.admin.governments[country].borrowedThisTurn?: number                // written by creditClearing, added to the Ledger by ledgerUpdate and reset
cell (polity slice) fields read/written here: labour, labourCommitted, population, wealth, laborProfile, hoardFrac, hoard, cash, salesValue, salesValueBase, purchases, satisfaction{subsistence,comfort,luxury}, shortfall, flow.teaching, defiance.tax,
                                              provision (2026-11-29: Record<good, number>, goods granted in kind, eaten first by the cascade)
state.economy.lastIncome: Record<CellKey, {total, sales: Record<good, value>, purchases, tax: {market, wealth, due, paid}, requisition, flows: Record<stage, signed Wealth change>}>   // @cache for the UI (income.js, 2026-12-27); no rule reads it
          // stages: subsidies, governmentPurchases, tariffs, estateTariffs, rituals, debtService, loans; total = sales + positive flows without loans; requisition at base value
ctx.scratch (per step 3, never persisted): zs, need, demand, mil, prod, sales, price(g,z), signal(p,g), lastOutput, tax[country], govService[country]
T = ctx.T            // every number is a tuning key; ruleset.goods[g] = {tier, baseValue, recipe?: {pool, labourPerRun, inputs:[{any:[good], qty}], outQty}, extractPool?, decayRate?}
const cellProvShare = (ctx, key, p) => ctx.derive.worldmap.cellProvShare(key, p)      // labour/population spread over the Region's provinces by presence share (Rule 22)
```

### Resource Tiers (45 goods, 5 tiers)
Code: data in the scenario ruleset (`ruleset.goods`, built by `tools/buildRuleset.mjs`; `tests/fixtures.js` carries a reduced set)
- `ruleset.goods[g].tier ∈ raw | semi | light | heavy | transport`; the 45-good list is data, not code. Alternatives are `recipe.inputs[].any` / `ruleset.consumption[tier][].any` (Preserved Food from Livestock or Fish+Salt; Draft Animals from Livestock or Fine Horses; Fuel need met by Coal or Lumber, a need not a good). Magical Reagents → Processed Reagents is a terminal chain consumed by ritual action, never stockpilable (target: the consuming Ritual action does not exist).
- Raw goods carry `extractPool` (map below); processed goods carry `recipe.pool`.

### Skilled Labor Pools (20, independent, non-fungible)
Code: `derive.js` (`poolLabour`, `labourAt`), `teaching.js`; `ruleset.pools[pool] = {kind?, envelope?, combat?, placeholder?}`
```js
poolLabour(ctx, key, pool) = max(0, cell.labour[pool] − (cell.labourCommitted?.[pool] ?? 0))      // production side of the dual-claim split
labourAt(ctx, p, pool)     = Σ over the Region's cells of poolLabour × cellProvShare(cell, p)      // zero-sum: committed labour is fully unavailable to production
```
- `labourCommitted[pool]` is the claim taken off production by the pool split (administrative C/C/O commitments, Army fielding, Espionage, Teaching directed share). Dual-claim resolution by an Allocation Dial (`actions__spec.md` Shared pools): `setPoolSplit` is **not in code** (`administration__spec.md`); today commitments are written directly by the consuming modules.
- Pools convert by Teaching (fast) or natural re-skilling (slowest) — both in `teaching.js` (below); market re-focus moves effort only (`adapt.js`); permanent loss through `extinctPools` (neither path reaches an extinct pool).
- **Pool wiring audit (open in kb)**: verified live sinks in code: Agriculture/Mining/Woodcraft (extraction), Crafting/Industry (processing recipes), Teaching (retraining), pools with `envelope` (C/C/O through `produceCCO`), army pools (War fielding), Espionage (covert labour). **Not verified**: Meteomancy/Theurgy (no ritual action), Culture (non-material channel), Medicine (epidemic burden), Builders (infrastructure/warehouses), Diplomacy, Trade/Commerce, placeholder pools Fishing and Reagent Gathering.

### Administrative Capability Envelope (per pool — production side)
Code: `derive.js` (`produceCCO`, `produceCCOByRegion`)
```js
// kb (settled 2026-11-14): per committed unit, linear — no division by total units
produceCCO(ctx, country)[axis] = Σ over the Country's cells, over pool in cell.labourCommitted:  units × ruleset.pools[pool].envelope[axis] × (1 − (gov.poolUnmet?.[pool] ?? 0))
// → {control, coordination, observation}
produceCCOByRegion(ctx, region)[axis] = the same sum restricted to the cells whose Region is `region`                         // (2026-11-21, for the assembly queue; same `poolUnmet` factor of the Region's owner)
// → {control, coordination, observation};  Σ over a Country's Regions = produceCCO(country)
```
- Code matches the kb (a plain sum of unit × envelope, with the `poolUnmet` degradation read). The first reading of 2026-11-13 (a blend dividing by total committed units) was dropped by the designer on 2026-11-14: a pool with no committed units gives nothing, and output stays linear for large numbers.
- **`produceCCOByRegion` (2026-11-21, written, tests not yet run)**: the envelope of the pools **staffed from one Region's cells**, the Coordination of a Region's assembly (`administration__spec.md`, Assembly Queue: `assemblyCoordination(Region r)` reads `.coordination` and multiplies by `1 − extensionShare(owner)`). It adds no new rule and no new data: the Country sum stays the source, and the per-Region split follows from where the committed labour sits (a pool committed from a cell counts for that cell's Region). The Country's assembly uses `produceCCO(country)` as before. **(spec decision, not in the kb)** the additivity `Σ_regions produceCCOByRegion = produceCCO` is the test to pin (`tests/queue.test.js` is expected to check it; **not verified**). A `gov.coordinationSupply` override (scenario/test hook) is split by population by Administration, not here.
- **Pinned by tests (2026-11-15)** in `tests/economics_upkeep.test.js`: no committed units gives nothing; doubling committed units doubles every axis; the split across cells does not matter; a second pool adds without diluting the first; `poolUnmet[pool] = 0.5` halves that pool's contribution only.
- Upkeep degradation reads `gov.poolUnmet[pool]`; the writer is in `ledgerUpdate` (Resolution order below, implemented 2026-11-15).
- Targeting to cells: Control/Observation Allocation (`administration__spec.md`). Coefficients per pool are data (`envelope`), numbers pass.

### Consumption Tiers
Code: `step.js` (`cascade`, `inKind`, `dutyValue`), `ruleset.consumption[tier] = [{any:[good], perCapita}]`
```js
cascade (step 3, after pricePass): for keys sorted:
  cell.salesValue = Σ prod[g] × price(g, zone);  salesValueBase = Σ prod[g] × baseValue(g)
  cell.cash = salesValue + wealth × T('cash.wealthFraction');  cell.purchases = 0
for tier of subsistence → comfort → luxury (global per tier, so scarcity hits luxury first):
  for item of tier: for each cell: need = perCapita × population;  ik = inKind(cell, item, need)           // (2026-11-29) goods granted in kind are eaten first, from cell.provision
        alternatives cheapest first (`buyAlternatives`; demand is booked by `spreadDemand`: stock first, the rest on the cheapest producible alternative, in both the planner and the price pass): each buys q = min(need − ik − already bought, cash / price) while stock lasts, so unmet demand passes to the next alternative;   no marketAccess(key) (polity Right) → q = 0 for the cell (the in-kind part still counts)
    per (zone, good): fill = min(1, zoneStock / (Σ q + militaryDemand)) — the army is a participant in subsistence; its share stays in stock for War step 4
    buy: zoneTake, cash −= q × price, purchases += cost
  cell.satisfaction[tier] = mean over items of min(1, (bought + ik)/need)
state.economy.lastConsumption[cellKey] = [{tier, i /*index in ruleset.consumption[tier]*/, need, granted /*in kind*/, got: Record<good, qty>, why?: 'stock'|'money'|'barred'}]   // @cache, replaced every turn; `why` only when something is unmet
cell.shortfall = (1 − satisfaction.subsistence) × Σ subsistence need value (base values)         // credit demand
inKind(cell, item, need) = takes, from cell.provision over item.any in order, up to `need`; returns the quantity taken                          // exported for tests
```
- Subsistence failure → grievance through the polity accumulator (`internal_politics__spec.md`); Comfort pressure only; Luxury status signal only.
- **Requisition** (below Resolution order) and **Government as buyer**: see there. Tier-first under a cash limit and goods conservation are tested.
- **(2026-11-29, spec decision)** demand in `pricePass` still counts the whole `perCapita × population`, so a grant does not lower this turn's price signal; unconsumed `provision` carries over to the next turn (no decay yet).

### Non-Material Consumption Channel
Code: `economics/nonmaterial.js` (`cultureSupply`, `stepNonMaterial` at step 3 after Teaching; 2026-12-11, tested 2026-12-12 in `tests/nations_needs.test.js`, off at `nonmat.target` 0); `cell.reliefDelivered` is read by `contribution` and written by the polity step (not verified)
```js
// (spec decision), confirmed 2026-12-11
cultureSupply(c) = T('culture.rate') × Σ over c's cells of polity.freePoolLabour(cell, 'Culture')     // free = not committed, not directed; derived, never stored
needs = identity_autonomy, solidarity, purpose_meaning;  cap(cell, n) = T('nonmat.target') × population
weight(cell, n) = grievance[n] × population (+ 1e-9)  × nations.fundWeight(cell) for identity_autonomy
stepNonMaterial: if nonmat.target = 0 → nothing;  per Country: water-fill cultureSupply over (cell, n) by weight, at most 4 passes, each capped at cap;  the remainder is lost
  writes cell.target[n] = cap, cell.delivered[n] = the share   // polity updateGrievance reads them in step 5 the same turn: shortfall = 1 − delivered/target
```
- `culture.rate` (1) and `nonmat.target` (0) are code defaults, not in `tuning.defaults.json`. `cell.reliefDelivered` is written by `stepNonMaterial` (2026-12-12, proposed) and read by `contribution`; `nonmat.value` (0) is a code default. Faith/Cosmology and the material-linked needs are not delivered here.
- Target (kb): Culture-pool output (`labour × rate`, minus the directed share) relieves Identity/Solidarity/Purpose by grievance × population weighting; never stockpiled; Culture/Print/Teaching output may instead be directed to propaganda/education (polity `propaganda`/`counterPropaganda`, zero-sum with ordinary use, `ctx.derive.polity.directedShare(key, pool)`).
- Teaching reads `directedShare` (code, below); Government propaganda draws on Coordination (`administration__spec.md`). Printed Goods consumption is also an awareness input (polity; **not in code**).

### Contribution valuation (supplies Internal Politics' Fairness bucket — settled 2026-11-02 except ritual catalogue)
Code: `derive.js` (`poolScarcity`, `contribution`)
```js
poolScarcity(pool) = (Σ all labour / Σ labour[pool]) ^ T('contrib.beta')          // (code-led) no division by mean scarcity
contribution(key)  = salesValueBase × poolScarcity(main pool of the cell) + (cell.reliefDelivered ?? 0) + T('teach.value') × (cell.flow?.teaching ?? 0)
```
- Market output valued at `baseValue`, not live price; non-market contribution = need satisfaction delivered (military scales with live war Questions; Culture/Clergy with relief) via `reliefDelivered` (polity); Teaching retraining credited as a flow; education/propaganda valued like Culture.
- **Meteomancy/Theurgy**: `ritualAuthoredPrice × ritualsPerformed` is **not in code** (no Ritual action); prices are authored relative multiples of the numeraire; character-scale rituals post-alpha; no scarcity market and no crisis-demand term.
- Landholding Estates add the Land layer through `landSplit` (output already includes the held share).

**2026-12-21 (kb review, proposed; numbers are placeholders).** `economics/derive.js` `warQuestionShare(country)` and the military term of `contribution`. Also: the numeraire's price is `base x price_level` (`step.js`); cross-zone flows still follow its scarcity.

### Land (ownership share — settled 2026-11-02)
Code: `step.js` (`landSplit`)
```js
state.economy.land[p] = [{holder: CellKey, share}]          // Σ share ≤ 1; remainder stays with the producing cells; absentee holders allowed
landSplit(ctx): for each province p, holder h, producing cell k of p's Region (k ≠ h):  take = prod[k][g] × h.share × cellProvShare(k, p);  prod[k][g] −= take;  prod[h][g] += take
```
- Order: production → Land split → Requisition. Land applies to origin production; Estate-Tariffs to transit (no double dip). Transfers only through Events (grant/revoke a Right, sale, conquest) **(target: no transfer Event in code)**. `T`-free: numeric shares are scenario data.
- **(spec decision)** the holder takes the share from every producing cell of the Region in proportion to that cell's presence share in `p`.

### Money (settled 2026-11-02)
Code: `derive.js` (`priceLevel`); Mint: `actions.js` (`mint`, 2026-11-29, written, tests not run)
```js
priceLevel(ctx) = ((coinage.supply / coinage.lastVolume) / coinage.ratio0) ^ T('money.kappa')           // numeraire scarcity lives here only
coinage.lastVolume = max(1e-9, Σ cells salesValueBase)         // set at the end of step 3
// event mint {metal: q, fineness: f}  — Government actor only; class event; ungated (gateDomain null); public; costs() []        (code 2026-11-29)
//   validate: q > 0;  0 < f ≤ 1;  gov.inventory['Refined Precious Metals'] ≥ q
//   apply:    base = ruleset.goods['Refined Precious Metals'].baseValue;  F = q × base / f                      // face value issued
//             gov.inventory[metal] −= q;  gov.ledger += F;  coinage.supply += F;  seigniorage = F − q × base
//             issuers[country] = {fineness: (old.fineness × old.face + f × F) / (old.face + F), face: old.face + F, seigniorage: old.seigniorage + seigniorage}      // the record per issuer: face-weighted mean of its mint events
```
- Single world-wide metallic standard; Refined Precious Metals are money; coins are legal tender at face value domestically and by fineness between issuers; loans stay nominal; debasement is a content parameter on `mint` (public or covert in the Decision Log; awareness × causal visibility, polity). Recoinage cost and fineness record shift speed: numbers pass.
- **(code-led)** `mint` is the Government's Event only (the kb's "unless granted as a Right" `Minting` is not read; a cell never mints). The metal is drawn from the Government inventory (requisitioned metal), not from a cell or the market. The face value lands in the Ledger at once (step 2, so it is part of this turn's `L0`), and `coinage.supply` rises, so `priceLevel` follows the next price pass. The between-issuer valuation by fineness is **not read by anything** (no cross-issuer coin flow exists); `issuers` is a record only. **(spec decision)** the default visibility is `public`.

### Credit (obligation records — settled shape 2026-11-02)
Code: `step.js` (`debtService`, `creditClearing`), polity `step.js` (`readPolityQueue`), Borrow: `actions.js` (`borrow`, 2026-11-29, written, tests not run), Default: `actions.js` (`defaultDebt`, `repudiateGovernmentDebts`, 2026-12-04, written, tests not run)
```js
Obligation = {id: `o<n>.<turn>`, creditor: CellKey, debtor: CellKey | `gov:<CountryId>`, principal, arrears}     // (2026-11-29) a Government debtor is the string `gov:<country>`
netPosition(actor) = wealth + Σ claims − Σ obligations owed                                      // derived (polity Demotion reads it)
debtService (after taxation):  a cell-to-cell record with principal + arrears < debt.minRecord: paid = min(that, debtor.wealth), transfer, record removed (no default); otherwise
                               due = principal × (lastRate[zone] ?? credit.r0);  paid = min(due, debtor.wealth);  transfer;  arrears += due − paid
                               arrears > debt.arrearsLimit × principal → ctx.polityQueue.defaults.push({creditor, debtor, principal}), obligation removed (auto-default)
                               Government debtor: paid = min(due, ledger − govService[country] so far); creditor.wealth += paid; ctx.scratch.govService[country] += paid (deducted by ledgerUpdate); zone = the creditor's
creditClearing (one pass per zone, cells sorted by key):
  lenders   = cells with polity.canLend(key) and wealth > population × credit.reservePerCap → supply (wealth − reserve) × credit.lendFraction, desc
  borrowers = cells with shortfall > 0 → demand shortfall, desc;  plus each Government with gov.borrowRequest > 0 → demand borrowRequest, in the zone of its capital (derive.countries.capital, else its first province)
  r = min(polity.legalCeiling?.(zone) ?? ∞, credit.r0 × (Σ demand / Σ supply)^credit.eta);  lastRate[zone] = r
  greedy match → Obligation records (no anonymous debts), added to the pair's first record with no arrears when there is one; wealth moves lender → borrower;  a Government borrower gets `gov.borrowedThisTurn += amount` instead of wealth
  every Government's borrowRequest is reset to 0 afterwards (a request is for this turn only; the unmet part lapses)
// event borrow {amount}  — Government actor only; class event; ungated; public; costs() []: validate amount > 0;  apply: gov.borrowRequest = amount (replaces an earlier request this turn)       (code 2026-11-29)
// event defaultDebt {creditor?}  — Government actor only; class event; ungated (gateDomain null); public; costs() []        (code 2026-12-04; ungated and the CB settled by the designer 2026-12-07)
//   validate: a Government act; `creditor`, if given, is a polity cell key; at least one obligation with debtor `gov:<country>` (and that creditor, if given) exists
//   apply:    repudiateGovernmentDebts(ctx, country, creditor): every matching obligation is removed from state.economy.obligations (the whole principal, arrears with it) and
//             ctx.polityQueue.defaults.push({creditor, debtor: 'gov:<country>', principal}) for each — the SAME hand-off as the automatic default; returns the number repudiated
```
- **Debt records (2026-12-22)**: `debt.minRecord` 0.01 (placeholder; code default the same; 0 keeps every record). `polity/transfer.js` `splitObligations`: a share with no matching record to join and under the minimum is not split off (unless the whole cell moves). On elental the record count stays under 7 000 over 30 turns (178 000 before).
- Debt service comes after the cascade and taxation. **Default consequences (kb rev 2, implemented 2026-11-15)**: polity step 5 consumes `polityQueue.defaults` (`readPolityQueue`, `internal_politics__spec.md`, Credit default consequences): the creditor cell takes an Opinion-toward-Government hit and a Fairness grievance, each `coefficient × loss`, `loss = principal / (wealth + principal)`; the debtor takes no extra hit (its net-position effect works through the removed obligation and Demotion's `netPosition`). **Cross-Country remedy (kb rev 3, designer 2026-12-07; code 2026-12-07, not run)**: in the same function, when the creditor cell's Country differs from the debtor's (`gov:<country>` names it; a cell debtor resolves through its Region), the creditor's Country is granted a Rights-tier CB against the debtor's Country, reason `restitution`, magnitude `cb.mag.default` (1, placeholder, in the tuning file), through `services.diplomacy.grantCB`; event-based (decays with `cb.decay.Rights`), for the automatic default and the voluntary one alike; no separate reputation penalty; an absent Diplomacy service means no CB. Economics itself holds no CB code (`diplomacy__spec.md`, Casus Belli).
- **The voluntary Default (2026-12-04; ungated and CB confirmed by the designer 2026-12-07)**: `defaultDebt` runs at step 2 and `ctx.polityQueue` is one object of the turn's ctx, so its hits are read by polity step 5 of the same turn (`readPolityQueue` reads only `d.creditor`, `d.debtor` and `d.principal`: **re-read in `polity/step.js` on 2026-12-07**, so a `gov:` debtor id is handled); the removed records are not seen by this turn's `debtService`. **No Veto domain covers it** (settled 2026-12-07: ungated and public as coded). **(spec decisions, still to confirm)**: the whole principal is repudiated, the optional `creditor` narrows it to one cell's records; borrowing stays possible afterwards; repudiating again with nothing owed is rejected; no extra reputation or Decision-Log content beyond the public log entry.
- **Rituals and Estate-tariffs** (2026-12-14, `ritual.js`, `tests/economics_ritual.test.js`): `performRitual {ritual, province}`; `state.economy.rituals` (resolved after the cascade in `step3`), `state.economy.harvest[region]` (read once by extraction); `ritualDemand` asks each zone with Meteomancers for `ritual.reagentStock` Processed Reagents; `collectEstateTariffs` on `ctx.scratch.flows` (rate `tariff.estate`); `ruleset.rituals.<id>` overrides the catalogue.
- **Government borrowing ceiling** (2026-12-14): `borrowRoom` caps the clearing demand; `gov.lastRevenue` is written by `ledgerUpdate`. Tests: `tests/economics_treasury.test.js`.
- **Cross-zone lending** (2026-12-13): `planning.js` `crossZoneLending` / `spreadOf`, called by `creditClearing` before matching (bisection on the rate gap).
- **Not in code**: interest accrual beyond `principal × rate` per turn, the Government's own Wealth/net-position (the Ledger is not a cell).
- **(spec decision)** `rate` per turn is `principal × zone rate`; principal does not amortise. **(2026-11-29, spec decisions)** the Government borrows in one zone (its capital's); service of a Government debt comes out of the start-of-turn Ledger **in addition to** the spending dial's grants (the final `max(0, …)` floors the Ledger if both exceed it); a default hit reaches the creditor cell only (Government has no net-position record); `polity.legalCeiling` applies to Government loans as to cell loans.
- Tests: `tests/econ_polity.test.js` (shortfall cells borrow through explicit obligations); `tests/polity_queue.test.js` (default removes the obligation and hits the creditor); `tests/economics_gov.test.js` (the `borrow` request; **the clearing and service paths themselves have no test**); `tests/default_debt.test.js` (written 2026-12-04, not run: `repudiateGovernmentDebts` removes only the Government's own records, with or without a creditor, queues the `defaults` shape, and the action's validation); `tests/default_cb.test.js` (written 2026-12-07, not run: the foreign creditor's Country is granted the CB, a domestic creditor none, a cell debtor of another Country resolves, a missing Diplomacy service is harmless).

### Prices (settled shape 2026-11-02)
Code: `step.js` (`pricePass`), `derive.js` (`scarcity`, `priceLevel`)
```js
price(g, z) = baseValue(g) × scarcity(S[z][g], Dm[z][g]) × priceLevel          // derived at resolution, nothing stored (lastMarket is a re-derivable cache)
scarcity(S, D) = clamp((D + T('scar.eps')) / (S + T('scar.eps')), T('scar.min'), T('scar.max')) ^ T('scar.elasticity')
pricePass: S = zone stock + used;  Dm = cells' tier needs (best alternative by stock) + military demand + asked; pre = base × scarcity × level
  asked = recipe inputs asked for by derived demand at the start of production (ctx.scratch.asked);  used = lastTrade.used summed over the zone's Regions;  both × price.workshops (1; 0 = as before 2026-12-29)
  for each zone edge, each good: cap = throughputCap(a,b) × (diplomacy.tradeFactor(a,b,g) ?? 1);  [lo, hi] by pre price
    if pre(hi) > pre(lo) × (1 + T('flow.friction')): q = min(cap, max(0, S[lo] − Dm[lo]) × T('flow.share'), stock(lo)) → move goods lo → hi, update S
  final price(g, z) recomputed once from post-flow balances (no equilibrium solver)
balanceOf(lastMarket record) → {supply: stock + used, demand: demand + asked, spare, lack}      // price bands, agreementEffect, borderShortages, subsidy facts
```
- **2026-12-29**: base values by tier in `tools/buildRuleset.mjs`: semi = 5 × and light, heavy, transport = 10 × the raw goods in one unit (the dearest where inputs have alternatives; Draft Animals follow Livestock); Refined Precious Metals stays 1. Test: `tests/economics_prices.test.js`.
- **(code-led)** friction is `flow.friction` scaled by the weaker hub's infrastructure (`friction(a, b)`, in `derive.js`), not `1 / max(eps.infra, minTradeInfra(edge))`; no tariffs inside the flow (Estate-Tariffs target); `currentFlow` stored per turn since 2026-12-14; price pass runs after production and Requisition. Open: scarcity shape (numbers pass).

### Resolution order within Economics (settled 2026-11-03)
Code: `step.js` (`step3`), `upkeep.js` (`poolUnmetFrom`)
```js
step3(ctx): ctx.scratch = {};  L0 = {country: gov.ledger}                      // start-of-turn balance (after step 2: a sale, a mint, a persuade have already changed it): Government purchases fund from it
  production → landSplit → forcedWork → stateWork → requisition → fedFromStock → pricePass → cascade → taxation → debtService → creditClearing → stepTeaching → ledgerUpdate(L0) → payPromises → closePromises
  then lastOutput, trade infrastructure decay (tradeInfra −= T('infra.decay'), floor 0), coinage.lastVolume
requisition (pre-cascade; amounts first moved from holders of a court to others by passAmounts, polity/standIn.js): per Country, per good, per cell k with share = requisitionShares(entries, k).of(good) > 0: have = prod[k][good];  claimed = share × have
  delivered = stock.take(zone(k), good, min(have, claimed × polity.compliance(k).involuntary × (1 − defiance.duty)))      // leaves the market (2026-12-28; before, the goods stayed in store as well)
  prod[k][good] −= delivered;  gov.inventory[good] += delivered
  ctx.polityQueue.requisitionHits.push({cell, country, target, claimed, delivered, value: delivered × baseValue(good), shortfall: claimed − delivered})
fedFromStock: per army upkeep row {owner, province, good, qty} (`upkeepBySource`): min(qty, what is left of the owner's inventory) comes off scratch.mil[zone] and lastTrade.army[zone][region], so the price pass sees only what armies will buy
taxation (post-cascade): rate = polity.duty(key, 'Taxation', {market, wealth}) per cell;  due = rate.market × salesValue + rate.wealth × wealth
  paid = min(due × involuntary × (1 − defiance.tax), cash);  cash −= paid;  wealth = wealth + salesValue − purchases − paid (floored at 0);  tax[country] += paid
planBudget (budget.js, after landSplit): resolves the whole list against L0 -> scratch.plan[country] = {debt, subsidies, priceBands}, the ceilings of debtService, paySubsidies and applyPriceBands
ledgerUpdate (budget.js): lines = budgetLines(country, L0) without those three;  before = what they actually took;  r = resolveAllocation(lines, L0 + upkeep in kind − before);  mandatory = the player's rows with `mandatory`
  g.upkeepFraction = need > 0 ? clamp01(1 − Σ mandatory grants / Σ mandatory floors) : 0
  g.poolUnmet = poolUnmetFrom(r.rows)                                                  // per-pool shortfall, see below
  g.ledger = max(0, L0 + kind − before + band sales − cost of the lines + tax[country] + g.borrowedThisTurn);  g.borrowedThisTurn = 0           // this turn's taxes land for next turn's spending
payPromises -> closePromises (promises.js): hands over what was set aside, drops kept promises, renews the `promise.<id>` Fairness modifier of the open ones
```
- **Orders for goods (2026-12-27; `orders.js`; test `tests/orders.test.js`)**
```js
governments[c].orders = [{id, good, qty /*per turn*/, turns /*left, null = until cancelled*/, from: {kind: 'empire'} | {kind: 'regions', regions} | {kind: 'group', cells}, since, bought, spent, last?: {qty, bought, spent}, source?}]
placePurchaseOrder {good, qty, turns?, from?} · cancelPurchaseOrder {id}          // budget line order:<id>, due = quote(...).cost; closeOrders after closePromises counts the turn
orderNeed(ctx, country, good, extra) = {stock, promised, grants, incoming, need}   // need = extra + running grants (governments[c].grants, qty × turns) − max(0, stock − promised) − incoming
obligedOf(g, good) = Σ open promises + Σ running grants (qty × turns)                                  // 150% of it is the top of the UI's amount
autoOrders(ctx)      // end of stepGrants (step 3); orders with `auto: true`, source 'obligations'
  counts grants and promises whose `order` is absent or {turns}; not `false`, not {qty}
  turns = max(turns of the good's grants, 1);  trend = stockFlow.last[good]
  need = max(0, min(due, open promises − stock) − stock of the capital's zone) + max(0, later grants − max(0, stock − open promises) − turns × trend − incoming of the other orders);  qty = need / turns; need 0 → the order goes
  cancelPurchaseOrder on an auto order sets order = false on everything owed of the good
governments[c].stockFlow = {now, last: Record<good, signed units>}   // kernel/books.js noteStock: + requisition, stateWork; − upkeepInKind, war acquire; turned by turnStock at the start of step 3
```
- **Spending list, promises and books (2026-12-27; `budget.js`, `promises.js`, `kernel/books.js`; test `tests/ledger.test.js`)**
```js
budgetLines(ctx, country, start) -> [{id, entry, stored, due /*null = the player's own line*/}] by priority     // ids: debt, subsidies, priceBands, promise:<id>, warehouses, persuasion, keep, or the stored item / scope
  owed line: floor = min(due, entry.floor ?? due), cap = due; `keep` and items nothing pays for stay in the Ledger; warehouses and persuasion only set scratch.keptBack[country][id] once their floor is a number
governments[c].promises = [{id, type, params, unit: 'wealth' | good, total, paid, since, question}]
action type .obligation = {unit(params), total(params), pay(ctx, country, params, amount, total), targets(ctx, country, params)}      // grantWealth, fundIncentive, governmentGrant; only acts with `answerOf` may exceed what there is
shortfallOf(ctx, act) -> null | {unit, need, have}
state.admin.books = {turn, by: {[country]: {start, end, flows: {label: signed}, lines: {id: {due, paid}}, tax?: {market, wealth, due, uncollected: {control, refused, cash}, estate|region|nation: {id: {paid, due, income}}}}}}     // the engine books each act under its type; what nobody named is `other`
```
- **Upkeep shortfall per pool (kb rev 2; implemented and tested 2026-11-15)** — in `ledgerUpdate`, after `resolveAllocation`:
```js
// spending-dial entries carry an optional `pool` tag on `mandatory` rows (data, set by the Government-needs generator or the player); resolveAllocation keeps it on the row
poolUnmetFrom(rows): for each pool tagged on mandatory rows:  unmet = clamp01(1 − Σ grant / Σ floor)      // pools whose floors are met, and pools with no tagged row, are absent (read as 0)
g.poolUnmet = that object          // replaces last turn's value every turn, never accumulated; upkeepFraction stays as the aggregate readout
```
  `produceCCO` reads it next turn (one-turn lag, like taxation landing). Defection of a deeply unmet pool (`administration__kb.md`, leaderless defection) is in code since 2026-12-12 (`economics/defection.js`, step 3 after `ledgerUpdate`; proposed, no test; shape in `administration__spec.md`). A `Government needs` generator that emits the mandatory rows is **(spec decision)**: today a scenario must author rows with `mandatory: true` and a `pool`. **Since 2026-11-21 the same one-turn lag also reaches the assembly caps**: `produceCCOByRegion` reads `poolUnmet`, so a Region assembly's cap falls with unmet upkeep of the pools staffed from its cells.
- Requisition scope is enforced through Control (`administration__spec.md` `controlGrant`). **Hand-off consumed (2026-11-15)**: polity step 5 reads `polityQueue.requisitionHits` (`readPolityQueue`) and writes the direct Opinion-toward-Government hit (`req.opinionHit × burden`, `internal_politics__spec.md` Requisition Duty). **The structural hit (Extraction↔Investment alignment) is implemented since 2026-11-16 through the Government's action record, not in this module** (`reformRightsDuties.axisShift`, `internal_politics__spec.md`). Not implemented: essentialness weighting and crisis-acceptance softening of the direct hit.
- **(code-led)** the Ledger update buys goods only for `buy:<good>` lines and promised goods; it does not buy labour for Government items, nor add enterprises. (`persuade`, 2026-11-22, debits the Ledger from the Administration module's `apply`, not from `ledgerUpdate`; it is paid out of the start-of-turn-or-current balance in step 2 and `ledgerUpdate` then resolves the rest from `L0`: **not verified which balance `L0` reads**, to check when the Persuasion tests are run. Since 2026-11-29 `L0` is read at the start of step 3, so every step-2 change to the Ledger (`persuade`, a sale, a mint) is already in it; `governmentSell` and `mint` credit the Ledger in step 2 on that basis.)
- **Government as seller / grantor (code 2026-11-29, written, tests not run)**: `actions.js` — events `governmentSell`, `governmentGrant` (Government actor only, class event, ungated, public, `costs()` `[]`):
```js
// governmentSell {good, qty, province}
//   validate: known good; qty > 0; the province is owned by the actor's Country; gov.inventory[good] ≥ qty
//   apply:    wh = warehouses[province];  room = capacity === null ? ∞ : max(0, capacity − Σ stock);  placed = min(qty, room)         // only what fits is sold; overflow stays in the inventory
//             price = lastMarket[zoneOf(province)]?.[good]?.price ?? baseValue × priceLevel                                              // the last derived price; the pressure comes through the added stock in this turn's price pass
//             gov.inventory[good] −= placed;  wh.stock[good] += placed;  gov.ledger += placed × price
// governmentGrant {good, qty, scope}
//   validate: known good; qty > 0; scope is an object; gov.inventory[good] ≥ qty; the scope covers at least one populated cell of the actor's Country
//   apply:    cells = the Country's populated cells covered by scope;  each gets q = qty × pop / Σ pop into cell.provision[good]       // eaten first by the cascade (pain-alleviating where it meets a need)
//             and addOpinionMod(cell, {id: `grant.<turn>.<good>`, value: T('grant.opinion') × v / (wealth + v), decay: opinion.modDecay, source: 'grant'}),  v = q × baseValue         // joy-giving: a decaying positive Opinion-toward-Government modifier
//             gov.inventory[good] −= qty;  no Ledger flow
```
  The scope is the shared scope syntax (`covers(scope, key, scopeCtx(ctx, country))`; `actions__spec.md`). **(spec decisions, awaiting OK)**: the type names `governmentSell` / `governmentGrant`; ungated and public; the sale price is last turn's derived price and one sale does not slide along the demand curve within the turn; goods go to the **chosen province's** warehouse (the zone market is pooled); a grant is shared by population, always gives the Opinion modifier (sized like a loss share, inverse to the cell's Wealth) and, where a need is open, is eaten before the market; `grant.opinion` (1, placeholder; **in `tuning.defaults.json` since 2026-11-30**, the code keeps `ECON_GOV_DEFAULTS` as a fallback).
- **Grants over several turns (2026-12-27; `grants.js`; test `tests/grants.test.js`)**
```js
governmentGrant {good, qty /*per turn*/, scope, turns? /*in all, 0 = once*/, order?: {qty? /*in all; absent = orderNeed*/, turns}}
governments[c].grants = [{id, good, qty, scope, turns /*still to come*/, since, question}]          // cancelGrant {id}, class dial
holdGrant(ctx, act)      // after the first turn is paid (step 2): stores the rest, queues ctx.grantOrders
stepGrants(ctx, GRANT)   // step 3, before planBudget: deliverFromStock for open promises, then each grant with since < turn through payOrPromise, then placeOrder for the queue (qty = need / turns)
```
- **Government as buyer**: the Event `governmentBuy` (`trade.js`); the spending item `buy:<good>` buys every turn (`treasury.js` `dialPurchases`). Tuning `purchase.leaveArmies` (0..1, 1 by default; `elental_balance` sets 1 itself, so a general 0 limits the rule to that scenario): `trade.js` `leftForArmies(ctx, zone, good)` = the share of `ctx.scratch.mil[zone][good]` that `purchase` does not touch; `treasury.js` `armyNeed` keeps the Country's own need out of `upkeepInKind`. `orders.js` (`buyForOrder`) does not read it. Test: `tests/army_food.test.js`.
- Tests: `tests/econ_polity.test.js` (turn purity and determinism; taxation delivered × involuntary compliance and Wealth never negative; Ledger never negative and `upkeepFraction`; requisition into inventory); `tests/economics_upkeep.test.js` (`poolUnmet` per pool from tagged rows, replaced every turn, degrades `produceCCO` for that pool only); `tests/polity_queue.test.js` (requisition and default hand-offs); `tests/economics_gov.test.js` (the four Events and `inKind`, on a fake ctx); `tests/default_debt.test.js` (the fifth Event, on a fake ctx).

### Trade-Zone Network
Code: `derive.js` (`gravity`, `openness`, `hubOf`, `zoneOf`, `zones`, `cellZone`), `diplomacy/border.js` (`borderOpenness`)
```js
rawGravity(p) = (economy.lastOutput[p] ?? province.population) × (economy.tradeInfra[p] ?? 0)
gravity(p)    = rawGravity(p) + 0.5 × Σ neighbours rawGravity + tie(p)          // (code-led) smoothed, deterministic tie-break; cached per ctx in `_grav`, reset around step 3
pull(from p, to q) = gravity(q) × openness(owner(p), owner(q))
openness(a, b) = a === b ? 1 : (!a || !b) ? 0 : diplomacy.openBorder?.(a, b) ? 1 : 0      // cached with the gravity cache
hubOf(p)      = hill-climb over ALL neighbours with pull > 0, strongest pull first, ties by id, max 64 steps; moves while pull(best) > gravity(cur) (gravity rises strictly: no cycles)
zone = provinces with the same hub;  cellZone(key) = zone of the Region province where the cell's Nation has the largest presence
borderOpenness(A, B) = mean over ruleset goods of ownerTradeFactor(A, B, good)       // 1 unrestricted / same owner / unowned; 0 under embargo or a ResourceExportBan on every good; symmetric
ownerTradeFactor(A, B, good) = 0 if a ResourceExportBan on `good` or a TradeAccess embargo binds the pair, else 1          // owner-level twin of treaties.tradeFactor (keyed by zone hubs); kept equal by a test
```
- Membership derived at read time, never stored (Rule 7); the slow `tradeInfra` stock damps hub switching.
- **2026-12-29 (kb: bounded by borders)**: zones stay inside one Country unless `diplomacy.openBorder(a, b)` (`diplomacy/tradeActs.js`) says the border is completely transparent; unowned land and water never pull across an owner boundary. No Diplomacy module loaded means borders are closed. `borderOpenness` no longer scales the pull; it still serves lending, dependency and `openBorder`. `zone.openFloor` is only the floor for internal tariffs. Tests: `tests/economics_zones.test.js`.
- **Consequences to watch**: `zoneEdges` now has fewer cross-Country edges where borders are open, which lowers `tradeDependency` (Diplomacy leverage, overreach closeness) and gives War supply (`economics.draw`) cross-border zones. Existing Diplomacy/War tests that assumed per-Country zones may need updating; not verified.
- **(spec decision, confirmed 2026-11-15)** `borderOpenness` is the mean of per-good trade factors; `ownerTradeFactor` duplicates the matching in `treaties.tradeFactor` and should be folded onto it the next time `treaties.js` is touched.
- Tests: `tests/economics_zones.test.js` (open border one zone; single owner unchanged; embargo or all-goods ban splits; partial ban does not split; floor behaviour with 15 goods; unowned does not pull; `zoneEdges`; `borderOpenness` values; `ownerTradeFactor` agrees with `tradeFactor`).
- `tradeInfra[p]` is a per-province stock distinct from World Map `infrastructure_level`; built by `buildTradeInfra` (cell action, `polity/actions.js`) with Builders + Wealth by any cell including the Government unless forbidden (Right `Trade-infrastructure construction`, default permitted); decays by `infra.decay` per turn; no labour cap; no builder return. The Government builds with `constructTradeInfra {province, levels}` (`treasury.js`, 2026-12-14).

### Trade-Zone Edges
Code: `derive.js` (`zoneEdges`, `throughputCap`)
```js
zoneEdges(ctx) = unique unordered zone pairs whose provinces are adjacent
throughputCap(a, b) = T('zone.capBase') × min(tradeInfra[a], tradeInfra[b]) / 100          // indexed by the hub provinces; then × diplomacy.tradeFactor(a, b, g) in pricePass
```
- kb edge `(zone_A, zone_B, throughput_cap, current_flow)`: `current_flow` is not stored in code (flows are applied directly). Cross-Empire edges are additionally gated by Diplomacy (`tradeFactor`: embargo/ResourceExportBan = 0; `diplomacy__spec.md` Axis Bundle).
```js
state.economy.lastTrade = {                                       // written by production() (step.js), replaced every turn; read by client/readoutsGoods.js
  zones:  Record<hub, {owner: CountryId|null /*owner of the zone's first province, as in pricePass: decides border and tariffs*/, provinces: ProvId[]}>,
  supply: Record<hub, Record<RegionId, Record<good, qty>>>,       // what reached the market (goods a cell hoards are not in it), before the Land split and Requisition
  used:   Record<hub, Record<RegionId, Record<good, qty>>>,       // recipe inputs, credited by the labour of each Region like the output
  army:   Record<hub, Record<RegionId, Record<good, qty>>>,       // derive.war.upkeepBySource: asked for, not delivered
  drawn:  Record<hub, Record<RegionId, Record<good, qty>>>,       // drawFromZone (step 4): what armies received
  tariffs: Record<hub, Record<RegionId, Record<good, wealth>>>,   // collectTariffs (trade.js): who paid
  value:  Record<`${from}~${to}`, Record<good, wealth>>,          // currentFlow at the origin's price before the flow, the base of tariffs
  cells:  Record<CellKey, Record<good, qty>>,                     // `supply` by cell
  usedBy: Record<CellKey, Record<good, qty>>,                     // `used` by cell
  home:   Record<CellKey, hub>,                                   // the zone each cell trades in
  duties: Record<`${from}~${to}`, Record<good, {export?: {rate, paid}, import?: {rate, paid}, internal?: {rate, paid}}>>,   // collectTariffs (trade.js): flows between zones; internal = inside one Country
  inner:  Record<hub, Record<RegionId, Record<good, {rate, value, paid}>>>,              // internal tariff on goods a Region received from others of its Country in the zone
  shared: Record<hub, Record<`${from}~${to}` /*Countries*/, Record<good, {export, import: {rate, paid}}>>>,   // external tariffs inside a shared zone
  making: Record<hub, Record<good, {need, made, runs, held: number /*index of the input that ran out*/|'workers'|null, extra? /*by workshops*/}>>,   // recipe goods
  into:   Record<RegionId, Record<good /*made*/, Record<good /*input*/, qty>>>,            // `used`, split by what it was used for
  levies: Record<hub, {rate, value /*inbound*/, paid, to: Record<CellKey, wealth>}> }              // collectEstateTariffs (ritual.js): who received the Estate-tariff
state.economy.currentFlow = Record<`${from}~${to}`, Record<good, qty>>   // pricePass, one step per edge
```
- The zones are stored because gravity reads `lastOutput`, so zones derived after the turn can differ from the ones the turn used (demo, turn 1: 6 zones had no `lastMarket` entry).

**Work for neighbours** (kb Trade-Zone Edges; `economics/exportWork.js`; test `tests/economics_export_work.test.js`): `neighbourWork(ctx) → Map(zone → {good: qty}) | null`, read by `production` before demand is carried back through the recipes. For each zone edge and made good, unless the maker lacks the good or bought it last turn: `came = currentFlow[from~to][good]`, `short = balanceOf(lastMarket[to][good]).lack` split over the makers by `cap − came`; order = `trade.orders × min(cap, came + part of short) / flow.share` with `cap = throughputCap × tradeFactor × tariffs`. It is added to the zone's demand for production only, not to prices or `asked` of the good itself.

### Shortages at the border (designer 2026-12-29; details proposed)
Code: `economics/shortages.js`, `ctx.derive.economics.borderShortages(country)`; tests `tests/economics_shortages.test.js`.
```
borderShortages(country) → [{region, tier, item /*index in consumption[tier]*/, any, cells, people, share /*of the Region's people*/, need, missing,
                             sellers: [{country, zone, good, into? /*the good this input is for*/, price, surplus, export, import}]}]      // most people first
cell counts when  missing = need − granted − Σ got >= shortage.deprived (0.5) × need  and why is not 'barred' | 'foreign'          // lastConsumption
sellers: zones of lastTrade.zones that touch the Region under another owner, stock − demand >= 1 (lastMarket), tradeFactor > 0
         goods = the need's alternatives, then the inputs its own zone ran out of (making[..].held), down the chain;  order: the good itself first, then price × (1 + export + import)
```
Empty before the first turn has run. Tuning key `shortage.deprived` (code default 0.5).

### Estate-Tariffs
Code: none (target)
```js
realised(shipment) = baseValue − stateTariff(origin) − Σ estateTariff(transit provinces) − stateTariff(destination)          // value only; never throughput_cap
estateTariff(p) = rate set by the cell holding Local Jurisdiction over p (polity Right) ; stateTariff = Diplomacy action Impose Tariff / Tariff Exemption (diplomacy__spec.md)
```
- **Internal tariffs (code 2026-12-28)**: `setTariff {rate, good?, border?: 'external' | 'internal'}` (absent = external) → `economy.internalTariffs[country]`, `economy.internalGoodTariffs[country][good]`. `derive.js` `internalRate(ctx, country, good | null = mean)`.
  - `zoneIndex`: pull × (1 − mean internal rate) across a Region border inside one owner, 0 below `zone.openFloor`; untouched while every rate is 0.
  - `pricePass`: cap × (1 − rate × `crossing(a, b)`), `crossing` = 1 − Σ_region peopleShare_a × peopleShare_b; pushes `scratch.innerFlows {from, to, country, good, value, rate}`.
  - `zoneTrade(ctx) → {inside: [{zone, good, country, from, to /*Regions*/, qty, price}], across: [{zone, good, from, to /*Countries*/, qty, price}]}`: net per Region of `lastTrade` = supply − taken − used − drawn − consumed, less the zone's `currentFlow` in proportion; per Country min(surplus, shortfall) pro rata, the rest across Countries. `taken: Record<hub, Record<RegionId, Record<good, qty>>>` (absent when none) = requisitioned goods; goods of skilled work for the state are not in it. The step and the UI read the same records.
  - `collectTariffs`: `borderFlows` and `across` pay export and import rates (`rateOn`), `innerFlows` and `inside` the internal rate from the receiving Region's people; `freedGoods` applies to import and internal. In-zone trade is worked out only while some State tariff or `tariffActs` entry exists. `scratch.innerTax[country]` → the books' flow `internalTariffs` (`tariffs` = external).
- **State tariffs are pair rates (code 2026-12-20)**: `trade.js` `rateOn(country, other, good, role)` asks `derive.diplomacy.tariffRate` (the dial plus live Impose Tariff acts on imports, less Tariff Exemptions) and falls back to the dial; the throughput cap in `step.js`, `collectTariffs` and `borderOpenness` use it, `borderFlows` carry `good`, and a Trade Agreement's access lowers the border flow friction (`tradeAccess`).
- **Laws in step 3 (code 2026-12-28)**: `economics/laws.js`. `openLaws` sets `scratch.law: Map<cell, {barred, shut, load, lords, state}>` (null when no Country has such a law, and then every hook is a no-op). Order: `production` (`poolLabour` = 0 in a closed pool) → `landSplit` → `forcedWork` → `stateWork` → … → `publicWorks` at the end, after the warehouses are closed.
  - Foreign trade: `exportable(country, good)` = 1 − the barred cells' part of the Country's output; scales the surplus of flows between zones of two owners. `homePrices` / `sellPrice`: barred cells sell at min(price, price with the exports still at home). `splitImports`: barred buyers share stock − foreign goods; unmet reason `foreign`.
  - `forcedWork`: for the goods made in the named pools, `prod[k][good] −= share × prod` with `share` = the sum of `taken(load, pool)` (`polity/standIn.js`), so the cell is not paid for them; the zone's stock keeps them. With `lords` (`suzerainsOf`) the suzerains get the `corvee` part in their `prod`, by population; `works`, `lent` and `road` are paid to nobody. `stateWork`: only the named goods, at the share left after `passedState`, `stock.take` from the cell's zone.
  - `publicWorks` (workers = `works`, and `corvee` where there is no suzerain; `road` and `lent` count for roads only): `tradeInfra` += `law.corvee.road` × workers / people of the Region; `warehouse.private` += `law.corvee.depot` × workers / provinces; a third of the workers go to a ruined fortress (`edge.repair`, restored at `law.corvee.fort`).
  - `collectTariffs`: a cell with the good in `freedGoods` pays no import part; the part is not collected from the others.
  - `lastTrade.duty: Record<cell, {state?, court?, works? (workers), unpaid? (worth they were not paid for), host?}>` = what each Duty took last turn (UI only).
- Applied to the flow in `pricePass` when implemented (the gap test `pre(hi) > pre(lo) × (1 + friction)` becomes `(1 + friction + tariffs)`); revenue to the holder cell / the Ledger (State tariffs are a Ledger inflow). `derive.economics.tariffAsymmetry` (readout for Diplomacy) depends on it. State tariffs will also lower `borderOpenness` (Trade-Zone Network).

### Workshops
Code: `economics/workshops.js`, `production()` in `step.js`, forecast in `client/workshopPlan.js`; tests `tests/workshops.test.js`
```js
state.economy.workshops?: Record<ProvId, Record<good, number>>      // absent until the first is built
WORKSHOP_DEFAULTS = {'workshop.runs': 100, 'workshop.yield': 0.25, 'workshop.cost': 40, 'workshop.builders': 10}      // overridable in ruleset.tuning
openWorkshops(ctx, zoneOf, labour) → null | {room(z, good, def, most) → [{p, runs}]}      // reserves workers per province and pool
runs = min(runsFor(want / outQty, room, yield), inputs, labour);  runsFor(n, r, y) = r > 0 ? (n <= r(1+y) ? n/(1+y) : n − y·r) : n
out  = (runs + yield × min(runs, room)) × outQty × planEfficiency      // the added part goes to workers of the workshop's province
placeWorkshops(ctx, country, region, good, number) → Record<ProvId, number>      // used by the act and by the forecast
buildWorkshops {good, number, regions}      // Government Event, no Veto domain, `number` in each Region
```
- `runsFor` returns `n` unchanged with no workshops, so results without them are bit-identical (demo 12, alpha 5, elental 3, elental_balance 3 turns). Demand for inputs is not lowered by the better yield: they are ordered for the plain recipe.
- `workshopPlan {country, good, number, regions}` replays each zone's `making` record with the added room; needs, inputs and workers are held at last turn's. `rows` judges every Region alone.

### Warehousing (per province)
Code: `step.js` (`wh`, `zoneStock`, `zoneTake`, `zoneAdd`, `capOf`)
```js
warehouse(p) = {capacity: number|null, stock: {good: qty}}          // capacity null = unlimited; built_cost/upkeep_cost: target
zoneTake: draw pro rata from the zone's warehouses;  zoneAdd: into province warehouses by capacity headroom (finite capacity: overflow is lost); unlimited → first province
```
- Markets are zone-pooled; `drawFromZone(ctx, province, good, qty)` (service `economics.draw`) serves War supply. Capacity is a province stock independent of zone membership.
- `economics/trade.js` (2026-12-13, `tests/economics_gaps.test.js`): `capacityOf` (`w.capacity ?? capPerPop × population + w.built`), `spoilage`, `warehouseUpkeep`, `collectTariffs` (after `taxation`, on `ctx.scratch.borderFlows`), actions `setTariff {rate}`, `buildWarehouse {province, amount}`, `governmentBuy {good, qty, province}`; `state.economy.tariffs[country]`.
- **Not in code**: none here. Overflow is only lost at `zoneAdd`.
- **Placeholder pools and extraction**:
```js
extract(ctx, p, good):  wasteland → 0;  y(g) = resourceYield(g) × (province.resourceOverrides?.[g] ?? 1);  resourceYield = good === 'Timber' ? T('yield.timberPerForest') × forestation : T('yield.baseline') + (terrain.favor[good] ?? 0)
   weight(g) = (y(g) × baseValue(g) × signal(p, g)) ^ T('prod.theta');   signal = live scarcity this turn
   L = labourAt(p, pool) × weight(good) / Σ weight over the raw goods of that pool;   output = T('prod.k') × y(good) × L ^ T('prod.alpha')
raw output is credited to the Region's cells by labour × presence; a hoarding cell withholds `hoardFrac` of it (polity `hoard` action) and releases it when it stops
```
  Extraction pools (`goods[g].extractPool`): Agriculture ← Grain, Livestock, Fine Horses, Fiber, Wool, Hides, Herbs · Mining ← Stone, Iron Ore, Precious Metal Ore, Coal, Sulfur, Salt · Woodcraft ← Timber · Fishing (placeholder) ← Fish · Reagent Gathering (placeholder) ← Magical Reagents. Placeholder pools carry `placeholder: true` in `ruleset.pools`.
- **Processing** (zone level, tier by tier semi → light → heavy → transport, so chains complete in a turn):
```js
need[z][g] = net units still to be produced: final consumption (cells' tier items by best alternative, military `upkeepBySource`) propagated backward through recipes, net of stock
for tier, zone, pool: budget = Σ labourAt(p, pool) over the zone (one ledger `labLeft[z|pool]` shared across tiers: no double counting)
  // an input {any: [...]}: demand is booked on the stocks of all alternatives, the rest on `source` = the one with most makeable units (`askInput`); availability = the sum of the alternatives; runs take from the largest stock first (`byStock`). Test: tests/economics_alternatives.test.js
  feasible = recipes of that tier and pool with need > 0 and every input available;  margin = max(1e-6, baseValue × scarcity(stock, need) × outQty − Σ cheapest input baseValue × qty)
  weights = margin ^ T('prod.theta');  caps = min(need/outQty, input stock/qty);  water-filling (≤ 8 passes) allocates runs;  inputs consumed, outputs added, credited to the zone's cells by pool labour
```
  **Planning posture** (2026-12-13, `planning.js`: `blendWeights` on the water-filling weights, `planEfficiency` on output, dial `setPlanningPosture {posture, priorities?}`; `tests/economics_planning.test.js`). Government inventory is consumed by upkeep since 2026-12-14 (`treasury.js` `upkeepInKind`); a sale, a grant and a mint also draw it down. Military demand enters via `derive.war.upkeepBySource`.
- **Teaching** (the fast conversion; natural re-skilling beside it): `teaching.js` (`stepTeaching`, `teachCell`, `extinctPools`)
```js
capacity = max(0, free('Teaching') − directedShare(key, 'Teaching')) × T('teach.rate'), capped by uncommitted surplus above target;  target(pool) = laborProfile[pool] × population
deficits (pools below target, not extinct) weighted by deficit × nations.affinity[nation][pool] (default 1); water-filling, capped at each deficit; taken pro rata from pools above target
cell.flow.teaching = moved;   extinct = pools with zero labour country-wide (cannot be taught back; LaborMigrationBan gates importing teachers: Diplomacy)
target(pool) = tiltedTarget(profile target) × retinueBoost          // the market tilt below; unchanged outside a turn
natural re-skilling (same `convert`, run after Teaching): capacity = T('adapt.selfRetrain') × population, no Teachers; cell.flow.reskill = moved (not credited)
```
- **Supply response** (2026-12-19; kb Rules rev 5, Rules 1 and 26): `economics/adapt.js`, tests `tests/economics_supply.test.js`. Nothing stored; `ctx.scratch.refocus` is rebuilt each turn.
```js
poolProfit(ctx, key, live = true) = { pool: profit per unit of labour }  // live: this turn's scarcity + subsidy; else base prices; null before production set ctx.scratch.signal/zs/need
poolPressure(ctx, key) = { pool: live / base profit }   // 0 where base is 0; the signal refocus, tilt and planned() read
  extraction: T('prod.k') × yield × baseValue × signal(p, g), best good over the Region's non-Wasteland provinces;  processing: max(0, baseValue × scarcity(stock, need) × outQty − cheapest inputs) / labourPerRun, 0 without need or inputs
refocus(ctx)  // production, right after ctx.scratch.signal;  per cell: refocusDelta(free, pi, {rate, cap, reach, eff}) -> ctx.scratch.refocus[key][pool]
  mean = Σ free×pi / Σ free;  r = pi/mean;  r<1 gives free × min(cap, rate × (1−r));  r>1 wants (r−1), takes min(M × want/G, reach × max(free, 0.1 × cell labour)) at eff;  gives scaled by taken/M
poolLabour(ctx, key, pool) = max(0, free × (1 − 0.5 × strike) + refocus[key][pool])   // derive.js
tilt(base, pi, bound): out[p] = base[p] × (1 + bound × clamp(pi[p]/mean − 1, −1, 1)) over producing pools of the profile, rescaled to keep their total
```
  Government levers (`economics/levers.js`, tests in the same file): `setPriceBand {good, floor, ceiling}` (null both clears) and `setSubsidy {good, perUnit, scope?}` are dials, `government.priceBands` / `government.subsidies[good]` (whole Country) and `government.subsidyFor[good] = [{scope, perUnit}]` (chosen people, 2026-12-29; oldest first, the last covering entry wins, 0 = exempt; the same scope replaces its entry; no scope or `empire` clears the list; `scope.by` stays a filter). `subsidyRates(ctx, country)` → `(cellKey, good) => rate`, `meanSubsidy(ctx, country, good, [[cellKey, weight]])`, `hasSubsidies(g)`. While `subsidyFor` is set, `withProfitCache` keeps live profits per cell; `paySubsidies` runs after `landSplit` and before `requisition`, `applyPriceBands` after `pricePass`, both book `ctx.scratch.lever[country] = {spend, proceeds}`, and `ledgerUpdate` resolves the spending dial on `start + inKind − spend` and adds `proceeds` to the new Ledger. `adapt.planned(ctx, key, pi, weights)` blends the signal toward the plan at the Country's posture. A subsidy enters `poolProfit` and the processing planner's `value` as `keptSubsidy(ctx, country, good, makers?)` (makers = the cell itself, or the zone's workers of the pool) = (1 − `subsidy.passThrough`) × subsidy ÷ price level (2026-12-27; before, money was added to base values undivided). `paySubsidies` books `ctx.scratch.subsidised[country][good] = {paid, made}`; `pricePass` takes `priceCut(ctx, lot, demand, price)` = min(passThrough × paid / made × min(1, made / demand of the Country's zones), (1 − `subsidy.minPrice`) × price) off every zone of the Country and stores it as `lastMarket[zone][good].cut`. Cross-zone flows use the price before the cut.
  Keys (placeholders, `adaptKey` falls back to `ADAPT_DEFAULTS`): `refocus.rate` 0.5, `refocus.cap` 0.15, `refocus.reach` 0.25, `refocus.efficiency` 0.6, `adapt.bound` 0.3, `adapt.selfRetrain` 0.00002. Levers keys (`LEVER_DEFAULTS`): `band.step` 0.25, `band.budgetShare` 0.2, `subsidy.budgetShare` 0.3, `subsidy.passThrough` 0.5, `subsidy.minPrice` 0.1. `teach.rate` is 0.25 in the tuning file. **No UI forms yet** for `setPriceBand` and `setSubsidy` (`src/ui/forms.js`).

### Turn speed (2026-12-27, no change of results)
Code: `economics/stocks.js`, `step.js`, `adapt.js`, `trade.js`, `derive.js`
- **Flat stocks.** Through step 3 the warehouses are one `Float64Array` (`ctx._stocks`): good by good, the provinces of a zone side by side, with zone totals kept until a stock in the zone changes. `openStocks` fills it, `closeStocks` writes it back. Code that runs inside step 3 reads and writes stocks only through `stockOf` / `setStock` (or the class's `total`, `take`, `add`), never through `state.economy.warehouses[p].stock`; outside the step both use the plain records.
- Sums run in the order of the plain records and a province's goods keep the order they were first stored in, so results are the same to the last digit.
- **Trade zones** are worked out for all provinces at once on numbered provinces; the numbering and neighbours are kept with `world.hexes`, which all turns share. `cellsOfZone(zone)` lists a zone's sellers.
- `capacityOf` only reads: a province without a warehouse no longer gets an empty record by being asked.

## Rules
Code: per-rule notes
1. Only `teachCell` (Teaching, then natural re-skilling) changes pool membership of labour; market re-focus changes effective effort only (`tests/economics_supply.test.js`).
2. `labourCommitted` is fully unavailable to production (`poolLabour`); no partial residual.
3. C/C/O is a linear sum over committed pool units × `ruleset.pools[].envelope`; no institution is hardcoded (`produceCCO`; linearity pinned by `tests/economics_upkeep.test.js`); `produceCCOByRegion` is the same sum per Region and adds up to the Country's.
4. Cascade order strictly subsistence → comfort → luxury; taxation after it (tested).
5. Non-material output is never stockpiled (target; no code).
6. One global `coinage` record; no exchange rate.
7. Zones derived every call (`zones(ctx)`, cached per ctx only inside step 3).
8. Tariffs change realised value only (target).
9. Warehouse capacity is a province stock (`wh(p).capacity`).
10. Requisition pre-cascade; taxation post-cascade (tested).
11. Government buys as an ordinary market participant (target; `ledgerUpdate` does not buy).
12. Directed propaganda/education output is zero-sum with ordinary use (`directedShare` read in Teaching; polity side).
13. Every debt is an `Obligation` with named creditor and debtor (tested); **the Government borrows through the `borrow` Event and the same clearing pass, its debtor id is `gov:<country>` (code 2026-11-29, not run); the Government can repudiate its debts through the `defaultDebt` Event, which cancels the records and queues the same creditor hits as an automatic default (code 2026-12-04, not run; ungated by the designer's decision of 2026-12-07)**.
14. Interest per zone `credit.r0 × (D/S)^eta`, optional ceiling; loans nominal (`creditClearing`).
15. Price = base × scarcity × level in one pass (`pricePass`); never stored; `lastMarket` is a cache.
16. Debasement as a `mint` parameter (fineness); the fineness is recorded per issuer (code 2026-11-29, not run).
17. Land split before Requisition; Σ shares ≤ 1 (`landSplit`; sum constraint is scenario data, not asserted).
18. `tradeInfra` is a per-province stock decaying by `infra.decay`; `buildTradeInfra` by any permitted cell.
19. Permanent pool loss: `extinctPools` per Country.
20. `extractPool` per raw good; placeholder pools for Fish and Magical Reagents.
21. Processing labour by value added with water-filling; planning posture blends it (`planning.js`).
22. `cellProvShare` spreads labour and population over a Region's provinces.
23. **Government sells inventory goods into a province's market at the derived price (proceeds to the Ledger) and grants goods in kind to the cells of a scope (no Ledger flow; eaten first by the cascade; a decaying Opinion modifier) — `governmentSell`, `governmentGrant` (code 2026-11-29, not run).**
24. Calibration target: numbers pass; no code.
25. **(kb 2026-12-07, designer)** The voluntary Default has no Veto domain and is ungated; a default of either kind, on a creditor cell of another Country, grants that creditor's Country a Rights-tier Restitution CB against the defaulting Country through `polity/step.js` and `services.diplomacy.grantCB` (code 2026-12-07, not run); no other consequence is defined.

Supply response: the live parts are `extract` (derive.js), the processing planner and `blendWeights` (step.js, planning.js). **Not in code**: market adaptation of labour profiles, the price band and the production subsidy (kb Supply response, proposed).

- `loanTracked(ctx)` (`economics/step.js`) filters lenders and borrowers by `debt.trackMinPopShare` (0 = all); `debtService` closes records of untracked cells.

## Status
- **Implemented and tested** (`tests/econ_polity.test.js`): extraction with diminishing returns and Wasteland zero, cascade tier-first under a cash limit with goods conservation, taxation delivered × involuntary compliance, Ledger/spending dial with `upkeepFraction` and never negative, Requisition into inventory scaled by compliance, credit through obligation records, turn purity and determinism.
- **Implemented 2026-11-15, tests written the same day and not yet run by the designer** (a code rev set below on this basis is to be lowered to `-` if they fail): `produceCCO` linearity and the `poolUnmet` factor, the `poolUnmet` writer (`tests/economics_upkeep.test.js`); the cross-border hub pull, `borderOpenness` and `zone.openFloor` (`tests/economics_zones.test.js`); consumption of `polityQueue.requisitionHits` and `.defaults` by polity (`tests/polity_queue.test.js`). **Run status unknown**: the suite of 2026-11-17/18 was green through slice 3a and covered these files; the run of 2026-11-20 (194 tests) passed 186 with eight failures (a `transfer.js` debt-record explosion, a `reorg.js` duplicate, tests assuming nothing migrates) fixed and not re-run.
- **Written 2026-11-21, not yet run**: `produceCCOByRegion` (`economics/derive.js`; described from `administration__spec.md`, not re-read), used by the assembly queue (`administration/queue.js`) and checked through `tests/queue.test.js`. **Run `npm run build:data` first** (24 new tuning keys since 2026-11-19; none of them is an Economics key), then `npm test`.
- **Written 2026-11-29, tests written the same day and not run** (`tests/economics_gov.test.js`, in `npm test`): `economics/actions.js` (`governmentSell`, `governmentGrant`, `mint`, `borrow`, registered from `modules/index.js` `createRegistry`) and the `step.js` edits: `inKind` and the in-kind part of the cascade, a Government borrower in `creditClearing`, Government debtors in `debtService`, `govService` in `ledgerUpdate`. **Risks to look at first when the suite is run**: the cascade edit touches every turn (any test comparing satisfaction or goods conservation); `obligations` with a `gov:` debtor reaching code that expects a cell key (Demotion's `netPosition` compares `o.debtor === key`, fine; any UI list or test that looks the debtor up in `cells`); `ctx.derive.countries?.capital` (Countries module, registered last). *(`readPolityQueue` with a default whose debtor is not a cell: **checked 2026-12-04, it reads only `creditor` and `principal`**; since 2026-12-07 it also reads `debtor`, through `countryOfParty`, which tolerates any string or a missing value.)*
- **Written 2026-12-04, tests written the same day and not run** (`tests/default_debt.test.js`, 3 tests, added to `npm test`): `defaultDebt` and `repudiateGovernmentDebts` in `economics/actions.js` (the file was re-sent whole from the previous read; no `step.js` change). **Risks to look at first**: that `ctx.polityQueue` is the same object at step 2 and step 5 of one turn (read in `polity/step.js` and `economics/step.js`: both use `ctx.polityQueue`, and `makeCtx` builds it once per `resolveTurn`; **`makeCtx` itself was not re-read for this**); that no other consumer of `state.economy.obligations` (a UI list, a test) expects an obligation to survive a turn in which its Government defaulted; the one-turn lag is none: the hit lands the turn the Event executes.
- **Written 2026-12-07, tests written the same day and not run** (`tests/default_cb.test.js`, 4 tests, added to `npm test`): the cross-Country CB hand-off in `polity/step.js` (`countryOfParty`, the `grantCB` call in `readPolityQueue`) and the tuning keys `cb.mag.default` (new), `neg.peace.relief`, `neg.peace.cede`, `ai.peace.cooldown` (moved from code defaults) in `tuning.defaults.json`. **Risks to look at first**: `ctx.services.diplomacy` must exist and be bound without `ctx` in the real ctx (it is used so in `worldmap/migration.js`: `ctx.services.diplomacy?.grantCB?.(holder, target, tier, reason, mag)`; **`makeCtx` was not re-read**); a Country with several foreign creditors in one turn gets several `grantCB` calls whose magnitudes add on the one CB record (Diplomacy's `grantCB` finds the record by holder, target, tier and reason); the new CB shows up in `activeCBs` for any test that counts CBs after a default.
- **Implemented, no direct test**: zone gravity/hubs inside one Country, price pass and capped flows, derived demand and water-filling processing, Land split, debt service with auto-default, Teaching, trade infrastructure decay, Government inventory accumulation.
- **Written 2026-12-11, no test, not run**: the Non-Material Consumption Channel's delivery (`economics/nonmaterial.js`), off at `nonmat.target` 0. Confirmed the same day.
- **Written 2026-12-12, no test, not run**: the relief credit of Culture workers (`cell.reliefDelivered` = `nonmat.value` × own Culture output × the delivered share of the Country's output; `nonmat.value` 0 code default). Confirmed 2026-12-12 (the formula and that the cells producing the output are the ones credited).
- **2026-12-14** (`cellActs.js`, `tests/economics_cells.test.js`): cell commitments `cellMint` (Right `Minting`), `cellBuildGranary` (`w.private`), `cellRitual`; `planning.js` `exchangeRate` in `spreadOf(lender, borrower)` (`credit.debasement`); `essentialness` on `requisitionHits.essential`, read by `polity/step.js`; `friction(a, b)` (`flow.infraFriction`); `state.economy.currentFlow['lo~hi'][good]`.
- **Not in code**: `setPoolSplit` (superseded by Control Allocation, `administration__kb.md`). Theft during unrest is in code for warehouse stock (`trade.js` `spoilage`). Ritual, non-material delivery and the Requisition hits are in code (see above).
- **(code-led)**: `poolScarcity` without a mean divisor; smoothed gravity with tie-break; constant flow friction; one-pass demand from cells and military; `cash = salesValue + wealth × cash.wealthFraction`; `cellZone` by Nation presence; `shortfall` as unmet subsistence value; obligations cells-only **(now cells and Governments)**; arrears limit → removal; tuning keys `yield.baseline`, `yield.timberPerForest`, `cash.wealthFraction`, `credit.reservePerCap`, `infra.decay`, `teach.value`.
- **Decided and implemented (kb right)**: (1) 2026-11-13, shape confirmed 2026-11-14, aggregate and floor confirmed 2026-11-15: the cross-border pull scaled by border openness (kb rev 4); (2) 2026-11-14: `produceCCO` per committed unit and linear (kb rev 2); (3) 2026-11-13, tag confirmed 2026-11-14: `poolUnmet` written per pool by `ledgerUpdate` from `pool`-tagged mandatory rows (kb rev 2); (4) 2026-11-15: the creditor's Opinion and Fairness hits from a credit default (kb Credit rev 2, polity side); **(5) 2026-12-07 (designer): the voluntary Default has no Veto domain and a foreign creditor's Country gains a Rights-tier Restitution CB (kb Credit rev 3, Rule 25; code written, not run)**.
- **Confirmed 2026-11-15 (were spec decisions)**: `polityQueue` hand-offs (requisition hits carry `claimed`/`delivered`/`value`; defaults `{creditor, debtor, principal}`), `zone.openFloor`, the `borderOpenness` aggregate, no pull from unowned land or water across an owner boundary.
- **(spec decision)** (pending confirmation): production planning rule, extraction pool per raw good, processing at zone level, greedy credit matching, auto-default after the arrears limit, `harmQueue` hand-off, Government inventory, principal not amortising, Land share taken per presence share, a `Government needs` generator for the mandatory rows; **`produceCCOByRegion` as "the Country sum restricted to one Region's cells" and its additivity as the pinned property (2026-11-24; the Administration kb confirmed the Region assemblies' cap from "the Coordination produced by pools staffed from that Region's cells" on 2026-11-21, not the derive's exact form)**. **2026-11-29, awaiting OK**: the type names and forms of `governmentSell`, `governmentGrant`, `mint`, `borrow` (all ungated, public, Government actor only); the sale at last turn's derived price into the chosen province's warehouse (only what fits is sold); a grant shared by population into `cell.provision`, eaten first, with a decaying Opinion modifier sized `grant.opinion × v / (wealth + v)`; demand in `pricePass` unchanged by grants; `mint` drawing the Government inventory's metal, the face value `q × base / f` credited to the Ledger and `coinage.supply` at once, `issuers[country] = {fineness, face, seigniorage}` as a face-weighted record; `borrow` as a one-turn request cleared in the capital's zone, `gov:<country>` debtor ids, Government debt service from the start-of-turn Ledger. **2026-12-04 (the ungated status and the CB were settled by the designer 2026-12-07; the rest awaits OK)**: `defaultDebt {creditor?}` — the Event's name and shape, the whole principal and arrears repudiated at step 2 with the optional creditor narrowing, the hits handed to polity through the same `polityQueue.defaults` as an automatic default (landing the same turn), rejection when nothing is owed. **2026-12-07, to confirm**: the CB's reason string `restitution` (the designer named the consequence, not the string), its flat magnitude `cb.mag.default` (not scaled by the loss), and that a cell debtor of another Country opens the CB like a Government debtor.
- **Open (kb)**: ritual catalogue and prices; envelope coefficients; Teaching retraining rate; trade-gravity formula; recoinage cost; scarcity shape; pool wiring audit; numbers pass. **(Answered 2026-12-07: no Veto domain covers a voluntary Default; a foreign creditor's Country gains a Rights-tier Restitution CB, Diplomacy's; no reputation consequence.)**
- **Tuning keys** (placeholders; defaults in `tuning.defaults.json`): `prod.k` 1.0, `prod.alpha` 0.85, `prod.theta` 1.5, `yield.baseline`, `yield.timberPerForest`, `scar.eps` 1.0, `scar.min`/`scar.max` 0.25/4, `scar.elasticity` 0.8, `flow.share` 0.5, `flow.friction` 0.05, `zone.capBase` 100, `zone.openFloor` 0.1, `money.kappa` 1.0, `cash.wealthFraction`, `credit.lendFraction` 0.5, `credit.r0` 0.02, `credit.eta` 0.7, `credit.reservePerCap`, `debt.arrearsLimit` 0.5, `infra.decay`, `contrib.beta` 0.5, `teach.rate` 0.02, `teach.value`, `wh.slowFactor` 0.25 (target), `eps.infra` 0.05 (target). The hit coefficients `req.opinionHit`, `default.opinionHit`, `default.fairnessHit` belong to polity (`internal_politics__spec.md`); `defaultDebt` adds no key; **`cb.mag.default` 1 (placeholder, 2026-12-07, in the tuning file) is the magnitude of the default CB and belongs to Diplomacy's `cb.mag.*` family**. `grant.opinion` 1 has been in `tuning.defaults.json` since 2026-11-30 (the code default `ECON_GOV_DEFAULTS` is a fallback; the changelog of 2026-12-04 listed it wrongly as code-only).
- **Sync:** (`<section> = <kb rev> / <code rev>`; `-` = no or insufficient code+tests)
  - Data Structures > Resource Tiers (45 goods, 5 tiers) = 1 / -
  - Data Structures > Skilled Labor Pools (20, independent, non-fungible) = 2 / 2
  - Data Structures > Administrative Capability Envelope (per pool — production side) = 2 / 2
  - Data Structures > Consumption Tiers = 6 / 6
  - Data Structures > Non-Material Consumption Channel = 2 / 2
  - Data Structures > Contribution valuation (supplies Internal Politics' Fairness bucket — settled 2026-11-02 except ritual catalogue) = 2 / 2
  - Data Structures > Land (ownership share — settled 2026-11-02) = 1 / -
  - Data Structures > Money (settled 2026-11-02) = 1 / 1
  - Data Structures > Credit (obligation records — settled shape 2026-11-02) = 5 / 5
  - Data Structures > Prices (settled shape 2026-11-02) = 2 / 2
  - Data Structures > Resolution order within Economics (settled 2026-11-03) = 5 / 5
  - Data Structures > Trade-Zone Network = 6 / 6
  - Data Structures > Trade-Zone Edges = 6 / 6
  - Data Structures > Shortages at the border (designer 2026-12-29; details proposed) = 1 / 1
  - Data Structures > Laws in the market (designer, 2026-12-28) = 5 / 5
  - Data Structures > Estate-Tariffs = 4 / 4
  - Data Structures > Warehousing (per province) = 3 / 3
  - Data Structures > Workshops (designer 2026-12-28; how they work and all numbers are proposed) = 1 / 1
  - Rules = 10 / 10
