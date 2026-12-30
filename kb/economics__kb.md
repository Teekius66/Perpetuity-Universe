# Economics — Knowledge Base

Status: core mechanisms settled — resource tiers, skilled labor pools,
consumption tiers, money, trade-zone network, warehousing. Formulas/
coefficients open pending pacing pass. Estate-level economic *profiles*
live in `internal_politics__kb.md`, not here.

**2026-11-01 overhaul pass**: Requisition (in-kind claim) and Government
market-buyer rules added; contribution valuation for Internal Politics'
Fairness bucket assigned here (open); Culture/Printed Goods/Teaching output
can be directed to propaganda.

**2026-11-02 rules pass**: contribution valuation settled for Teaching and
Meteomancy/Theurgy (Meteomancy rituals carry authored relative prices);
three-pool default coefficients moved here from Administration (numbers pass).

**2026-11-02 (second pass)**: Credit (obligation records), Prices, minting
content/fineness, `trade_infrastructure_level`, Land share bookkeeping and the
Teaching dead-end rule settled; numeraire for authored relative values is the
money metal (Refined Precious Metals), not a food unit.

**2026-11-09 designer input**: Government as seller/grantor of goods (Rule 23); numbers-pass calibration target (Rule 24); pool wiring audit flagged open. See Status.

**2026-12-04 designer input**: the Government's voluntary Default is ungated (no Veto domain covers it) and, for a foreign creditor, carries a Rights-tier Restitution CB (Credit rev 3, Rule 25). **Confirmed in full by the designer 2026-12-07** (the CB is event-based, the automatic default creates it too, "Restitution" names the consequence).

**2026-12-19 designer input**: supply response. Labour answers prices by three paths, fastest first — Teaching (fast, directed), natural re-skilling (slowest, no Teachers) and market re-focus (effort moves, nobody retrains) — and the Government gets three levers (planning-posture tilt, price band, production subsidy). Teaching is no longer the only pool conversion (Skilled Labor Pools rev 2, Rules rev 5, Rules 1 and 26). See Rules, Supply response.

## Data Structures

### Resource Tiers (45 goods, 5 tiers)
| Tier | Count | Goods |
|---|---|---|
| Raw | 16 | Grain, Livestock, Fine Horses, Fish, Timber, Stone, Iron Ore, Precious Metal Ore, Coal, Sulfur, Fiber, Wool, Hides, Salt, Herbs, Magical Reagents |
| Semi-Finished | 13 | Flour, Lumber, Cut Stone, Steel, Refined Precious Metals, Cloth, Tanned Leather, Preserved Food, Gunpowder, Processed Reagents, Paper, Ink, Quills/Printing Colors |
| Light Industry | 6 | Bread, Garments, Furniture/Household Goods, Medicine, Consumer/Luxury Goods, Printed Goods |
| Heavy Industry | 7 | Cold Weapons, Armor, Firearms, Artillery, Tools & Machinery, Ships, Fortifications |
| Transport | 3 | Draft Animals, Carts/Carriages, Transport Machinery (later tech) |

Flexible sourcing: Preserved Food (Livestock or Fish+Salt); Draft Animals (Livestock or Fine Horses). Fuel (a Subsistence need, not a good) is met by Coal or Lumber. Magical Reagents→Processed Reagents is a
terminal two-tier chain, consumed by ritual action, never stockpilable.

### Skilled Labor Pools (20, independent, non-fungible)
`Agriculture, Mining, Woodcraft, Crafting/Industry, Meteomancy/Theurgy,
Worship, Culture, Medicine, Builders, Diplomacy, Espionage, Trade/Commerce,
Teaching, Bureaucrats, Shock Infantry, Pike Infantry, Skirmishers,
Cavalry, Artillery, Siege Corps`

- Pools convert in two ways, both toward the cell's target profile and both specific to the target pool: **Teaching** (Teachers retrain people; the fast, directed path) and **natural re-skilling** (people drift toward the same target with no Teachers; the slowest path; designer 2026-12-19). **Market re-focus** moves a cell's effort between pools for one turn without converting anyone (Rules, Supply response). **Permanent loss is possible (settled 2026-11-02)**: a pool with zero population in a whole Country can neither be taught nor re-skilled back and is recoverable only by importing teachers from another Country (Diplomacy's LaborMigrationBan axis); a pool absent from one cell but alive elsewhere in the Country rebuilds normally, at the Teaching rate or, with no Teachers, slowly by natural re-skilling; a pool extinct worldwide stays gone. Resurrecting a tradition from zero (events/politics) is post-alpha and not designed.
- Each pool is a **dual-claim stock**: normal production output, or administrative directive output (Control/Coordination/Observation) — mutually exclusive, zero-sum per turn. The split is set by an Allocation Dial (`actions__kb.md`): floors for administrative and Army claims by priority, production as the natural sink.
- **Worship (2026-12-26)** is the pool behind Faith services; it is separate from Meteomancy/Theurgy, and the word "ritual" stays with the latter. Armed labour and Bureaucrats supply order.

### Administrative Capability Envelope (per pool — production side)
```
envelope(pool) = { Control: c, Coordination: n, Observation: o }   // per committed unit
combined_envelope(axis) = Σ [pool_units_committed × pool_envelope(axis)]          // linear in committed units (settled 2026-11-14)
```
Output is **per committed unit and linear**: a pool with no committed units
provides nothing, every unit adds its envelope, and there is no
diminishing return at large numbers (no division by total units). Which
axes the Government gets follows from which pools it commits. No hardcoded
institutions exist in the data model — a directive is a player-set C/C/O
weighting over whichever pool(s) are committed that turn.
This is the **production** step only; targeting the resulting output to
specific Actor cells is Administration's Control Allocation (see
`administration__kb.md`) — Economics owns the labor-supply fact, not the
targeting layer. Coefficients per pool: **open, deferred**.

### Consumption Tiers
| Tier | Goods | Failure |
|---|---|---|
| Subsistence | Bread or Preserved Food, Garments, Fuel | Crisis state after sustained failure |
| Comfort | Furniture, Medicine, higher-volume Garments/Fuel | Pressure only |
| Luxury | Consumer/Luxury Goods, Printed Goods | Status signal only, no material cost |

Resolution order: Subsistence → Comfort → Luxury, each gated by market
access/tariffs/throughput. Taxation applies **after** the cascade.

**Alternatives (confirmed 2026-12-17)**: an item met by "A or B" (Bread or
Preserved Food, Coal or Lumber) is bought cheapest alternative first; what a
sold-out alternative leaves unmet is bought from the next one, so a Region is
not short of Fuel while Coal sits unsold.

**Booking demand (confirmed 2026-12-17)**: a zone's demand for such an item is
booked, for production and for prices, on the alternatives in stock (cheapest
first) and, for what stock cannot cover, on the cheapest alternative that can
be produced; a raw good like Coal is never the one production is asked to make.
A workshop's input with alternatives (Cloth or Tanned Leather for Garments) works
the same way: stores first, all of them, and the rest is asked of the alternative
the zone can make most of (2026-12-28; before, one leftover hide kept a zone full
of wool from weaving).

**Consumption record (2026-12-27)**: each turn the game keeps, per cell and
per consumption item, the amount needed, the amount of each good consumed, the
amount granted in kind, and the one reason for what is missing: sold out, could
not afford it, or barred from the market. It replaces last turn's record and
changes no result. Of the causes listed under "Paying demand and goods flows",
only these three are told apart; the rest wait for that change.

**Requisition (settled 2026-11-01)**: an Internal Politics
Requisition Duty is an in-kind claim on a share of the goods it names (one Duty since 2026-12-28, in war and in peace), scoped
to a cell, Estate, Nation, Region or Empire. It resolves
*before* the cell's cascade; any shortfall feeds subsistence Grievance
through normal channels. Taxation is unchanged (post-cascade). Because it bypasses the Prestige/market structure, a shortage propagates through the normal cascade and prices to the wider society — except where the good is abundant, where no shortage arises (the Opinion cost remains; see Internal Politics).

**Government as buyer**: absent a Requisition Duty the Government buys
goods and labour as an ordinary market participant (Ledger Wealth, tariffs,
throughput, prices) and competes with cells under the usual rules.

**Alpha form (2026-12-13)**: an Event buying a quantity of a good from the zone's warehouses into the Government inventory at the last derived price; the Ledger pays the zone's cells by population. **Spending-dial form (2026-12-14)**: a dial item `buy:<good>` spends its grant every turn on the capital zone's market; what finds no seller returns to the Ledger.
**Armies first (2026-12-28, proposed)**: a standing purchase leaves on the market the share `purchase.leaveArmies` of what the armies supplied from that trade zone still need, whoever's they are, and a Government keeps the same share of its own armies' need in its stock before it pays its upkeep in kind. The ordinary value is 1. At 0 a purchase may take everything that households left, armies' food included; a scenario may set its own value. A standing order for goods is not held back.
**Government as seller / grantor (2026-11-09)**: the Government may (i) **sell** goods from its inventory (requisitioned or bought) into a zone market at the derived price — proceeds to the Ledger, price pressure through scarcity — or (ii) **grant** goods in kind to a cell, scope filter or Nation (a benefit: pain-alleviating if it relieves a need, joy-giving otherwise; no Ledger flow). Both are Event Drafts (goods, quantity, province/zone, target).

### Non-Material Consumption Channel
Fed by Culture-good output, satisfies IP's Grievance buckets
(Identity/Autonomy, Solidarity, Purpose/Meaning; Faith/Cosmology open).
**Not stockpiled** — unconsumed output is lost each turn.
Culture-good, Printed Goods and Teaching output may instead be
*directed* to propaganda/education (Internal Politics' cell Preference
vectors) — zero-sum with its ordinary use, not a new pool-claim type (settled 2026-11-03).
Capability is pool-gated, not tech-gated (Government propaganda draws on
Administration's Coordination pool instead); later tech eras are intended to
amplify it (post-alpha, not designed). Printed Goods consumption is also an
awareness input; abundance alone does not set orientation.

**Alpha shape of the delivery (confirmed 2026-12-11)**: each turn a Country's cultural output (its free Culture labour, minus what is committed or directed to propaganda, times a rate) is shared out over its cells for Identity/Autonomy, Solidarity and Purpose/Meaning, in proportion to each cell's grievance in that need times its population, never beyond what the cell needs; what is not delivered is lost. A cell's need is its population times one level per turn. Switched off until the numbers pass.

**Services (2026-12-26)**: one pattern for every non-material need (table: `internal_politics__kb.md`, Non-material needs: delivery).
- A service is **provided by the Government** (to everyone or to a scope, like a subsidy in kind), **delegated to cells** by Rights, or **bought on the market** if the cell can afford it. Courts and laws raise order.
- Services are used the same turn, never stored, and take real labour. Buildings are stock that improves a service.
- One pool can serve several needs, so shares trade off (Teachers who run schools are not retraining).

### Contribution valuation (supplies Internal Politics' Fairness bucket — settled 2026-11-02 except ritual catalogue)
```
contribution_share(cell) = cell's share of current value to the common pool
  = f(market output value × pool scarcity)      // derived, never stored
```
Economics owns the valuation; Internal Politics owns the bucket. Market
output is straightforward; non-market contribution = **need satisfaction
delivered** (settled 2026-11-01): military pools scale with live war
Questions, Culture/Clergy with the grievance their output relieves. For
landholding Estates the computation uses the Land layer (below).
- **Teaching (settled 2026-11-02)** has two outputs. *Retraining* is credited as the **marginal value the conversion adds**, as a flow while conversion happens (not a permanent credit; avoids double-counting with the receiving cell's own output). *Education/propaganda* directed at cells is valued like Culture (need relief delivered: Identity, Awareness).
- **Meteomancy/Theurgy (settled 2026-11-02, revised 2026-11-03)** is its own arcane pool (not Clergy) and **not a mana-like commodity**. Its rituals are preconditions for special actions (Actions: Ritual) that directly resolve, alleviate or change a crisis. Every **population-scale** ritual type gets a **manually authored relative price**, a multiple of the numeraire (a unit of Refined Precious Metals, the money metal) — relative, never absolute; **character-scale rituals are post-alpha**. The authored price is the ritual's value in numeraire units: contribution = authored price × rituals performed (× the general pool-scarcity factor applied to every pool). There is **no scarcity market and no live-crisis demand term**; a crisis is changed by the ritual's own authored effect. Reagent inputs are real goods, but their cost is not itself contribution.
- **Alpha catalogue (crises chosen by the designer 2026-12-14; effects and numbers placeholders)**: one per crisis.

| Ritual | crisis | lasts | Meteomancy labour | Reagents | authored price | effect on completion |
|---|---|---|---|---|---|---|
| Calling the rains | food shortage | 2 turns | 20 | 4 | 30 | next harvest's Agriculture output in the Region ×1.25 |
| Consecration | unrest | 1 | 15 | 3 | 20 | every Grievance in the Region ×0.7 |
| War storm | battle / siege | 1 | 25 | 5 | 40 | in the Region: enemy armies cohesion −0.2, own +0.1, own sieges +10% of the capture threshold |

  A Government performs one at a time per Region, pays the price and the reagents from the Ledger, and the labour is committed until completion. A cell holding enough Meteomancers performs Calling the rains or Consecration for its own sharpest grievance (above 0.2), paying only the reagents; the authored price counts as its contribution.
  **Reagents (designer, 2026-12-14)**: the alpha world seeds Reagent Gathering as 5% of the peasants' field labour in Regions with Jungle.
- **Open**: more rituals (epidemic and others).

**2026-12-21 (kb review, proposed; numbers are placeholders).** Military contribution = `contrib.military` (1) x the cell's committed armed labour x the share of its Country's cells that hold a live security Question.

### Land (ownership share — settled 2026-11-02)
Land ownership is a Right (Internal Politics checklist) expressed as a
per-cell ownership share of a province's output — no stock separate from
Wealth; the owner's income is its share of that production.
- **Shares** across holders total at most 1; the **remainder stays with the producing cells** as ordinary output.
- **Absentee holders allowed**: a cell may hold shares in provinces outside its own Region.
- **Transfers** only through Events (grant/revoke a Right, sale, conquest/occupation per War); inheritance is not modeled.
- **Order**: production → **Land split** → Requisition → consumption cascade → taxation (see Resolution order).
- **No double-dip**: Land applies to origin production; Estate-Tariffs apply to transit. They are different bases; one cell holding both is intended (subinfeudation).
- Feeds `contribution_share` for landholding Estates. Numeric shares: numbers pass.

### Money (settled 2026-11-02)
Single world-wide metallic standard. Refined Precious Metals *are* money;
minting = conversion to coined form (State-only unless granted as a Right).
No exchange-rate layer.
```
Coin = { face_value, fineness }        // fineness = metal content
price_level = f(coined_money_supply / cleared_transaction_volume)
```
- **Debasement is a content parameter** on the Mint Event (minting/recoining at lower fineness) — not a separate event type.
- **Fineness record per issuer**: each issuer's fineness is a derived record of its mint events.
- Coins are legal tender at **face value** domestically; between issuers they are valued by **fineness** — the standard is metal weight, so no exchange-rate table exists.
- Face-value supply drives `price_level` (inflation); the issuer's gain (seigniorage) is the metal saved.
- **Loans stay nominal** (face value): debasement erodes creditors' real claims (see Credit).
- Debasement is a causal action (public or covert in the Decision Log); discontent follows awareness × causal visibility (Internal Politics).
- Open: recoinage cost; how fast an issuer's fineness record shifts (numbers pass).
- **Alpha forms (2026-12-14)**: a cell holding the `Minting` Right buys metal on its zone market and coins it at fineness 0.9. Valuation between issuers by fineness enters lending between zones: a lender asks a spread wider by 0.2 × the shortfall of the borrower's coin against its own.

### Credit (obligation records — settled shape 2026-11-02)
```
Obligation = { creditor: cell, debtor: cell | Government, principal_outstanding, terms }
net_position(actor) = Wealth + Σ claims − Σ obligations owed      // derived
```
- **No anonymous debts**: every debt is an obligation record with a named creditor.
- **Records are merged (2026-12-22, designer asked for merging; the form and the number are proposed)**: a new loan joins the loan already standing between the same creditor and debtor, unless that one is in arrears. A share of a debt that follows migrants joins such a loan at the destination; with none to join, a share under the minimum record (0.01) stays with the source. A debt between cells that has fallen under the minimum is repaid as far as the debtor's Wealth allows and closed, with no default consequences.
- **Any cell may lend unless a law forbids it**: Lending is a Rights-checklist permission (default permitted, forbiddable per scope); cells lend to each other and to the Government.
- **Cells are actors (2026-11-03)**: a cell lends where Lending is permitted (default permitted), out of Wealth beyond its own needs, and borrows against shortfalls; the Government's demand is its Borrow Event. Credit still resolves as one derived market pass (supply, demand, clearing) and clearing creates obligation records.
- **Interest is derived** per trade zone from lendable Wealth versus demand, with an **optional legal ceiling** (usury law) as a Right/Duty. Numbers pass.
- **Range follows the trade-zone network, like goods**: mostly within a zone; inter-zone lending is possible through zone edges (cross-Empire edges gated by Diplomacy). Cross-zone friction (settled 2026-11-03) is a spread between zone rates, derived from the lower of the two hubs' `trade_infrastructure_level` and any Diplomacy gating on the edge; lending flows until the rate gap equals the spread. No new stock. Cross-Country default has no collection mechanism: the creditor's remedy is Opinion/Grievance and a Rights-tier CB for its Country.
- **Debt service (settled 2026-11-03)** comes after the consumption cascade (necessities first) and taxation; a shortfall is arrears; default costs the creditor its claim and Opinion/Grievance, and the debtor's net position falls (Demotion Duty trigger).
- **Creditor's Opinion/Grievance (settled 2026-11-15)**: a default hits the creditor cell twice — an Opinion-toward-Government hit and a Fairness grievance — each sized by the creditor's loss share, principal ÷ (Wealth + principal). The debtor takes no extra Opinion hit (its cost is the net-position fall above). The sizing and the hits' decay are Internal Politics' (`internal_politics__kb.md`, Requisition Duty and credit defaults).
- **Voluntary Default (settled 2026-12-04 and confirmed in full 2026-12-07, designer; the Event's details are Economics' spec)**: besides the automatic default after the arrears limit, the Government may **repudiate its own obligations** by the Event `defaultDebt`, all of them or only those owed to a named creditor cell. The effect is the same as an automatic default: the principal and its arrears are removed, the creditor cells take the same Opinion and Fairness hits in the same turn, the debtor's net position rises by the debt removed and borrowing stays possible. **No Veto domain covers it** (settled): it is the Government's own decision, ungated, and its cost is its consequences. **A foreign creditor** (a creditor cell of another Country) gains a **Rights-tier CB** against the defaulting Country, the **Restitution** consequence named under Cross-Country default above; no other consequence (no separate Reputational Leverage penalty) is defined. The CB is **event-based** (a decaying modifier, since the debt record is gone and no grounding fact remains, Diplomacy's persistence classes) and the **automatic default creates it too** (both confirmed 2026-12-07); Diplomacy owns the CB (`diplomacy__kb.md`, Casus Belli rev 2, Rule 32).
- **Loans stay nominal**: debasement hurts creditors (Money).

**Lending between zones — alpha form (2026-12-13, numbers delegated; placeholders)**: before matching, lending supply moves along a zone edge to the dearer zone until the rate gap equals the spread. `spread = 0.01 × (1 + 4 × (1 − weaker hub infrastructure / 100)) / border openness`; a closed border lends nothing. The loan is recorded in the borrower's zone rate, the creditor stays where it is.

**Loan tracking threshold (2026-12-24, alpha)**: a cell below `debt.trackMinPopShare` = 1% of its Country's population neither borrows nor lends; an existing record with such a cell is settled from what the debtor has and closed. Setting the key to 0 restores tracking for every cell.

### Prices (settled shape 2026-11-02)
```
price(good, zone) = base_value(good) × scarcity(good, zone) × price_level   // derived at resolution, never stored
```
- **base_value is manually authored and relative**, expressed in units of the **numeraire — Refined Precious Metals (the money metal)**; same convention as Meteomancy ritual prices.
- **Tiers cost more (designer, 2026-12-29)**: made goods cost considerably more than raw ones. Alpha numbers: a semi-processed good is worth **5 times** the raw goods in it, a light or heavy good (and transport goods) **10 times**. Where a recipe takes one of several inputs, the dearest counts, so no choice of input makes the work a loss (Draft Animals follow Livestock, not Fine Horses). The money metal stays 1. Raw goods keep their values. This holds in every scenario.
- **scarcity** is derived from the zone's supply–demand balance at resolution, in **a single pass** inside Economics' step (no stored prices, no equilibrium solver).
- Cross-zone flows move goods from surplus to shortage up to `throughput_cap`, net of tariffs.
- **Workshops count (proposed 2026-12-29)**: demand is what people and armies want **and what the workshops asked for** this turn; the supply it is weighed against is the stock plus what the workshops used up. A zone whose workshops got all they asked for is in balance; one that ran out of Timber pays more for it and draws it in from other zones, abroad included; and a zone keeps what its own workshops lacked before anything leaves. Before, raw and semi-processed goods were priced as if nobody wanted them and hardly left their zone. `price.workshops` sets how far they count (1 = fully, 0 = the old rule).
- The global `price_level` applies to all goods; the numeraire's own scarcity is expressed through `price_level`, not through its own multiplier (settled 2026-11-03).
- Open: scarcity function shape (numbers pass).

### Resolution order within Economics (settled 2026-11-03)
production → **Land split** → Requisition (pre-cascade) → consumption cascade → taxation → debt service (existing obligations) → credit clearing (new loans, Borrow) → Ledger → Government upkeep shortfall (Actions pipeline step 3). Government market purchases are funded from the start-of-turn Ledger balance; this turn's taxation lands for next turn.

**Upkeep shortfall per pool (settled 2026-11-13)**: the Ledger step is also where the shortfall is written for Administration's proportional degradation. Each mandatory upkeep row of the Government's spending dial belongs to a pool (wages/rations of its committed labour, supply, maintenance); after the dial's priority truncation, `unmet(pool) = 1 − granted / floor` over that pool's mandatory rows. Administration reads `unmet(pool)` to degrade that pool's C/C/O output (`administration__kb.md`, Government upkeep); a row with no pool feeds only the aggregate readout. The cut order stays the player's spending priority.

### Paying demand and goods flows (2026-12-26, agreed, not built)
- **Paying demand drives goods flows.** Under a free market goods follow paying demand; under planning they follow need; laws in between blend the two.
- Trade cells receive the margin. No merchant agents for now.
- **Flows are recorded** so each missing unit of a good in a cell has one cause: not produced, exported, requisitioned or taken by the army, hoarded or spoiled, unaffordable, sold out, or barred from market.
- Current code differs: pro rata rationing, need capped by cash, one price per zone, only surplus over need exported, and only stock, demand and price kept per zone.

### Trade-Zone Network
- Provinces form a graph via World Map adjacency.
- Membership **derived, not stored**: `trade-gravity = production_output × trade_infrastructure_level`; resolves to strongest-pulling neighbor hub. No separate hysteresis rule (settled 2026-11-02): membership is always derived at read time (Rule 7) and the slow-moving `trade_infrastructure_level` stock damps hub switching.
- **Bounded by Country borders (designer, 2026-12-29; replaces the rule of 2026-11-13)**: a trade zone stays inside one Country, unless treaties make the border between two Countries **completely transparent**. Inside one Country the pull is whole, lowered across a Region border by its internal tariff (Estate-Tariffs). Goods still move between the zones of two Countries along the edges below. No entity is specially "a capital" — just the highest-gravity province.
- **A completely transparent border (alpha shape, proposed 2026-12-29)**: a treaty gives full trade access (100%); treaties free every good from the external tariffs of both sides (an exemption or a ceiling of 0%); no tariff is imposed on either as an act; and nothing else holds goods back (no embargo, no export ban, neither border policy closed). Then the hub climb crosses the border as if it were not there; in every other case not at all. **Unowned land and water never pull across an owner boundary.** Diplomacy says whether a border is open.
- **Limit**: two Countries without such a treaty between them can still meet in one zone through a third that is fully open to both. The external tariffs between them are due there all the same.
- `trade_infrastructure_level` is an Economics-owned **per-province stock** (commercial institutions: markets, banks), **distinct** from World Map's `infrastructure_level` (roads/logistics) — settled 2026-11-02: built with Builders + Wealth by **any cell including the Government unless forbidden** (Rights checklist: Trade-infrastructure construction, default permitted); decays without upkeep; **no Trade/Commerce labour cap**. **No builder return (settled 2026-11-02)**: it is a costly public investment whose payoff is the increased flow of goods that benefits everyone if built at the proper time.

### Trade-Zone Edges
```
edge = (zone_A, zone_B, throughput_cap, current_flow)
```
`throughput_cap` is a hard per-turn ceiling, raised by infrastructure
investment. Cross-Empire edges additionally gated by Diplomacy.

**Work for neighbours (proposed 2026-12-29; only where a scenario switches it on: `trade.orders`, 0 to 1, 0 by default)**:
workshops otherwise make only what their own zone needs, so made goods, the
greater part of all value, never cross a border. With the switch on they also
make what the zone next door lacks of a made good, as far as the border lets
it through (throughput, embargoes, tariffs). Several neighbours share one lack
by the room at their borders. A zone that lacks the good itself, or buys it
from next door, gets no such work: nothing is made in one zone to be passed on
through another.

**Trade record (2026-12-27)**: each turn the game keeps, per trade zone, the
zone's provinces and the Country whose tariffs apply to it; what each Region
put on that market (and which cell made it); what its workshops used up; what
the armies supplied from it asked for and received; the tariffs its people
paid per good; the value of each flow between zones; the export and import
rate on each flow and what was paid, the internal rate too; what the State tariffs
brought on trade inside zones; what each zone's Estate-tariff took and
which cells received it. Together with `current_flow` this tells internal trade (both
zones under one Country) from external trade. It changes no result.
**Not recorded**: the Country where goods were first made once they have passed
through a second zone; who bought whose goods inside a zone shared by several
Countries (goods are pooled); the Trade tab works that out: a Country that
put in more than it took out supplies those that took out more, each in
proportion; Government purchases and sales. Paying demand still does not move goods (section above, not built).

### Shortages at the border (designer 2026-12-29; details proposed)
A Country may ask a neighbour for lower tariffs when cells of a **border Region** go without **half or more** (`shortage.deprived`) of a need and a foreign trade zone next to that Region could sell the good. Economics gives the list, derived from last turn's records; Diplomacy asks (`diplomacy__kb.md`).
- One row per Region and need: the cells, how many people they are, what they need and miss, and the sellers: Country, zone, good, price, surplus, and the tariffs of both sides on it.
- A **seller** is a zone of another Country that touches the Region and holds more of the good than its own demand. Made goods are mostly made to order, so a zone that has left over what the Region's own zone **ran out of** while making the good is a seller too (Grain for Bread).
- Left out: cells that a law keeps from the market or from foreign goods, and sellers behind a ban, because lower tariffs help neither.

### Laws in the market (designer, 2026-12-28)
Four laws act inside the economy step; their meaning is owned by `internal_politics__kb.md` (Effects of Rights and Duties).
- *Closed trades* give no labour and draw no market re-focus; Teaching and natural re-skilling move their people to the open ones.
- *Forced labour and skilled work for the state* come off before anything is sold. What forced hands make stays on the market, but its makers are not paid for it: under a local court the holders are, otherwise the worth goes into roads and depots, which wear out by themselves and cost the Ledger nothing. Forced labour thus never makes a good scarce; it makes people poor, and they buy their own food (designer, 2026-12-28).
- *Road building* works like forced labour without a court: the goods are sold, the makers earn nothing, and only roads grow. Holders of a local court pass skilled work, forced labour, road building and requisitions on to others in their Region (`internal_politics__kb.md`, Duties passed on).
- *Requisitioned goods* and skilled work for the state leave the zone's stores when they enter the Government's stock: a unit is in one place only. What the stock covers of an army's need is no demand on the markets.
- *Foreign trade*: goods of barred cells do not cross a border between trade zones. The barred part is taken Country-wide, so goods do not slip out through a zone that only passes them on. Barred cells sell at the price the good would have without the exports. **Limit**: a trade zone is one market, so trade inside a zone that reaches across a border is not stopped.

### Estate-Tariffs
```
shipment_value_realized = base_value − State_tariff(origin) − Σ estate_tariff(transit) − State_tariff(destination)
```
**Alpha form (2026-12-13)**: State tariffs only, one rate per Country in [0, 1] (a dial, `taxLaw` Veto). On goods crossing its border between zones the rate cuts throughput and the zone hub pull; the origin zone's sellers and the destination zone's people pay it from Wealth into the two Ledgers.

**Internal and external tariffs (designer, 2026-12-28)**: a Government sets two State tariffs, each for all goods and, in its place, for a single good. The **external** tariff is due on goods that pass between two Countries, the **internal** one on goods that pass between two Regions of its own Country. Both start at 0. The rest of this block is **proposed**:
- *Where*: wherever goods change hands so, between trade zones **and inside one**. A zone is one market, so what passed between its Regions is worked out: a Region that put in more than its people, workshops and armies took out supplies those that took out more, its own Country's first, other Countries' after that, each in proportion. What left for or came from another zone is taken off first, so nothing pays twice for one move. The external tariff therefore also holds inside a zone shared by several Countries (until 2026-12-28 it did not).
- *Who pays*: the internal tariff is due once, from the Wealth of the people of the Region that receives the goods, shared by population, into the Ledger. The external one stays as it was: the sellers pay the exporter's rate, the buyers the importer's.
- *Effect on trade*: between zones the internal rate cuts throughput, like the external one. Inside a zone the amount does not change, but the mean internal rate weakens the pull of a hub across a Region border (factor 1 − rate, closed under `zone.openFloor`), so high internal tariffs break zones up along the Regions' borders. A middling rate brings the most; at 100% almost nothing moves and nothing is earned.
- *Freedom from tariffs* covers both kinds, for the goods ticked.
- *Local courts* go on levying their Estate-tariff on goods entering their zone, beside either State tariff.
- *Treaties*: tariff ceilings, exemptions and Impose Tariff concern external tariffs only. The Veto over taxes covers both.

**Per-good tariffs (designer 2026-12-27)**: a Government may set a rate for a single good; it replaces the Country-wide rate for that good.
**Estate-tariffs, alpha form (designer, 2026-12-14)**: cells holding Local Jurisdiction levy on goods **entering the zone where they rule**: 5% of the inbound value, paid from Wealth by the zone's other cells, shared by population. Throughput is unchanged.
Levied by any Actor/Estate-cell holding Local Jurisdiction over a transited
province. Affects extracted value only, never `throughput_cap`.

### Warehousing (per province)
```
warehouse(province) = { capacity, built_cost, upkeep_cost }
```
Tracked per province (not per zone). Built via Builders + Wealth. Overflow:
perishables spoil at a decay rate; non-perishables degrade slower, exposed
to theft/seizure during unrest.
**Alpha form (2026-12-13, numbers delegated to Claude; placeholders)**: capacity = 2 units per inhabitant plus what was built (a scenario `capacity` wins). Only the stock above capacity spoils: perishables at the good's decay rate, the rest at 0.2 of it; the numeraire keeps. Unrest (the Region's share of people rebelling or refusing) strips up to 10% of non-perishables per turn. The Government builds capacity for 0.5 Ledger per unit, needing 1 free Builder in the Region per 20 units (an immediate check, the Builder is not tied up), and pays 0.02 per built unit per turn; unpaid capacity is lost.

```
Placeholder pools (flag placeholder = true, replaceable at the numbers pass): Fishing, Reagent Gathering
raw-good extraction pool (authored per good): Agriculture <- Grain, Livestock, Fine Horses, Fiber, Wool, Hides, Herbs
                                              Mining      <- Stone, Iron Ore, Precious Metal Ore, Coal, Sulfur, Salt
                                              Woodcraft   <- Timber
                                              Fishing*    <- Fish          Reagent Gathering* <- Magical Reagents
Government inventory: requisitioned goods go to an abstract Government inventory consumed by upkeep
                      (armies eat from it first, then draw provincial warehouses)
```


### Workshops (designer 2026-12-28; how they work and all numbers are proposed)
The designer asked for an act that builds workshops for a good in chosen Regions, with a forecast that respects the goods the workshop uses. Until then "workshop" was only a word for people working on a recipe. Measured in the four scenarios on 2026-12-28: making goods from others is held back by missing inputs or by need, never by missing workers, so a workshop that only saved labour would do nothing.
```
workshops(province, good) = number, for a good made from others (it has a recipe)
effect:  each serves up to 100 recipe runs a turn and yields 25% more from the same inputs,
         as far as people of the recipe's pool live in its province (each worker stands in one workshop)
cost:    40 from the Ledger and 10 free Builders of the Region each (an immediate check; Builders are not tied up)
place:   ordered by Region; each stands in the province of the Region where most people of the trade have no workshop yet
```
- **Inputs stay the limit**: a workshop brings no raw goods. Where an input runs out, only the extra yield is gained; where the need is met already, fewer inputs are used for the same output.
- What a workshop adds belongs to those of the trade who live in its province, and is sold and taxed like other output.
- The Government builds them; nobody else owns a share. They have no upkeep, do not wear out, and stay with the province when it changes hands. AI Governments do not build them yet.
- Without any workshop, results are the same as before.

## Rules
1. Pools convert only by Teaching (fast, directed) or by natural re-skilling (the slowest, no Teachers), both toward the cell's target profile; market re-focus moves effort without converting anyone (2026-12-19, replaces "only via slow Teaching").
2. Labor committed to an administrative directive is fully unavailable to production that turn (zero-sum, no partial residual).
3. No named administrative institution is hardcoded — all C/C/O output is a computed sum over committed pool units (linear per committed unit).
4. Consumption resolves Subsistence→Comfort→Luxury strictly; Taxation is post-cascade.
5. Non-material consumption is never stockpiled.
6. Money is a single global standard; no per-country currency/exchange rate.
7. Trade-zone membership is always computed at read-time, never persisted.
8. Estate-tariffs modify realized value only, never `throughput_cap`.
9. Warehouse capacity is a province-level stock, independent of current trade-zone membership.
10. Requisition is a pre-cascade in-kind claim; Taxation stays post-cascade.
11. Absent a Requisition Duty the Government is an ordinary market buyer.
12. Propaganda/education draws on the same Culture/Print/Teaching output, zero-sum with its ordinary use.
13. No anonymous debts: every debt is an obligation record with a named creditor; lending is a Rights permission (default allowed) resolving through a derived credit market.
14. Interest is derived per trade zone (optional legal ceiling); lending range follows the trade-zone network like goods; loans stay nominal.
15. Prices are base_value (authored, relative, in numeraire units) × derived scarcity × global price_level, computed in a single pass; never stored.
16. Debasement is a content (fineness) parameter on the Mint Event; fineness is recorded per issuer; coins trade at face domestically and by fineness between issuers.
17. Land shares total at most 1 per province, the remainder stays with the producing cells; the Land split precedes Requisition.
18. `trade_infrastructure_level` is a per-province stock any permitted cell may build; it decays without upkeep and carries no labour cap.
19. Permanent loss of a Skilled Labor pool is possible; recovery requires importing teachers.
20. Raw goods are extracted by an existing labour pool where one fits, otherwise by a placeholder pool.
21. Processing labour is allocated across feasible recipes by value added (price of output − input cost); the Government's `planning_posture` dial blends this toward Government-demanded goods.
22. Labour and population spread over the provinces of a Region by the cell's presence share per province.
23. The Government may sell inventory goods into a zone market at the derived price (proceeds to the Ledger, price pressure through scarcity) or grant goods in kind to a cell, scope filter or Nation (a benefit, no Ledger flow); both are Event Drafts (2026-11-09).
24. **Calibration target (numbers pass)**: starting numbers must make aggregate labour in food-relevant pools only slightly above what subsistence needs require, so the disposable surplus is a thin margin — medieval societies spend almost all agricultural output on subsistence. A demo run that piles up grain nobody can use fails the target. Spoilage (Warehousing) is the natural sink for excess perishables. No number is changed here (2026-11-09).
25. **(2026-12-04, designer; confirmed 2026-12-07)** The Government's voluntary Default (`defaultDebt`) has no Veto domain and is ungated; it removes the Government's obligations (all, or those owed to a named creditor) with the same creditor hits as an automatic default, and a foreign creditor's Country gains a Rights-tier CB (Restitution), event-based, for the automatic default too. No other consequence is defined.

26. **(2026-12-19, designer)** Labour answers prices three ways: Teaching (fast), natural re-skilling (slowest, no Teachers) and market re-focus (effort only, nobody retrains); the market also tilts the target the first two move toward. Everything is derived from this turn's prices and nothing is stored beyond the labour pools themselves (Supply response).

**Planning posture — alpha form (2026-12-13)**: a standing Government dial in [0, 1]. In processing, each pool's labour weights blend the market's value weights with the plan's (priority × quantity needed; subsistence and military chains 3, comfort 1, luxury 0.3, or priorities the Government names). Output per run falls by up to 2% at full planning. A zone follows its hub owner's posture. Extraction is not planned.

**Supply response (2026-12-17; paths of labour and Government levers confirmed 2026-12-19, designer)**
- *Live before 2026-12-19*: within a pool, extraction labour follows each good's live value (base × scarcity); processing labour follows value added and is capped by net need (derived demand, net of stock); the planning posture blends that toward the plan; goods move between zones by price gap within throughput; cells build granaries, hoard, mint and build trade infrastructure; the Government buys, sells, requisitions, sets tariffs, builds infrastructure and warehouses, spends on `buy:<good>` dial items and shifts a Region's labour profile with `fundIncentive`.
- *Gap that is closed*: labour used to move between pools only through Teaching toward the Estate's profile, and the profile changed only by Government acts, so a Timber or Fuel shortage could not correct itself.
- *Price pressure (derived each turn, never stored; replaces the raw profit signal, 2026-12-19 smoke run)*: a cell's **pool profit** = profit per unit of labour of the best work the pool has in the cell's Region and zone this turn — extraction: yield × value of the best good; processing: value added of the best recipe per run's labour, live only where there is net need and inputs in stock. A pool's **price pressure** = its live profit (at this turn's scarcity, with the Country's subsidy) ÷ its profit at base prices: 1 = prices as normal, above 1 = its goods are scarce or subsidised, 0 = no work that pays. Static differences in yield or base value cancel, so a glut or an even market moves nobody. Both re-focus and the tilt read the pressure; its **mean** is weighted by uncommitted labour.
- *Path 1, Teaching* (fast, directed): unchanged — Teachers × `teach.rate`, toward the target below.
- *Path 2, natural re-skilling* (slowest): with no Teachers, up to `adapt.selfRetrain` × population of a cell's uncommitted people a turn move toward the same target by the same rules as Teaching (weighted by deficit × Nation affinity, never past the target, extinct pools unreachable, committed labour untouched, headcount kept). It is not credited as contribution. Ordering is a requirement of the numbers pass: Teaching at a real Teacher share is faster than natural re-skilling.
- *Market tilt of the target*: the profile target (profile × population) is tilted by the market before either path moves toward it: each producing pool of the profile is scaled by 1 + `adapt.bound` × clamp(pool pressure ÷ mean pressure − 1, −1, 1), then rescaled so the producing pools keep their total. A pool absent from the Estate's profile is not reached by the tilt (only by re-focus and by Government acts); non-producing pools are untouched.
- *Path 3, market re-focus* (no retraining; within the turn): people do what pays more as far as they are able to commit such labour. A pool whose pressure is below the mean releases up to `refocus.cap` of its uncommitted labour, in proportion to its shortfall × `refocus.rate`; pools whose pressure is above it take the released labour in proportion to their surplus, each at most `refocus.reach` of its own labour (a tenth of the cell's for a pool the cell barely has), and what arrives works at `refocus.efficiency` (the rest is lost). The change is effort for this turn only: no stock changes, nothing is stored, the pools themselves are unchanged. Committed labour never moves.
- *Government levers (designer 2026-12-19, confirmed and built 2026-12-19)*: (1) the **planning posture** tilts the profit signal of both the tilt and re-focus toward planned goods, in proportion to the posture; (2) a standing **price band** per good (`setPriceBand`, a dial): in the zone of its capital the Government buys a share (`band.step`) of the surplus (stock over demand) when the price is under the floor, and sells the same share of the shortfall from its inventory when the price is over the ceiling, at the derived price; buying draws on a share of the start-of-turn Ledger (`band.budgetShare`), sales go to the Ledger; (3) a per-unit **production subsidy** per good (`setSubsidy`, a dial), for the whole Country or for chosen Regions, Nations, Estates or cells (designer 2026-12-29): each producing cell it is meant for is paid the subsidy per unit it produced, before Requisition, from a share of the start-of-turn Ledger (`subsidy.budgetShare`; pro rata when short), and the subsidy counts as profit (so as pressure) in the signal. **A subsidy lowers the price (designer 2026-12-27; replaces the ruling of the same day that it does not)**: the makers pass a share of it (`subsidy.passThrough`, half, **proposed**) on to the buyers and keep the rest, which draws labour to the good, so that supply holds or grows over some turns. A subsidy as large as the price therefore halves the price. The price falls on every market of the Country, only as far as the subsidised makers cover what those markets want (stock from earlier turns was not subsidised), and never below a tenth of itself (`subsidy.minPrice`, **proposed**). Goods still move between trade zones at the price without the subsidy. *Chosen people (2026-12-29; the rules below are **proposed**)*: only their output is paid for and only their profit rises, while the lower price still reaches every market of the Country, as far as their output covers what it wants. A maker gets one subsidy per good, never a sum: the one set last for them counts, and 0 set for some people exempts them. A subsidy for the whole Country replaces all earlier ones of that good. Ticked Regions, Nations and Estates stay a filter, so people who join them later are covered; single cells stay a list. Both spend before the spending dial, which resolves on what is left, so neither can starve the mandatory upkeep beyond its share. The planning tilt: the signal of a Country at posture p is (1 − p) × the market's relative pressure + p × the plan's relative pull (planned demand or net need × goods priority, per worker), both read against the labour-weighted mean.
- Numbers: `refocus.rate` 0.5, `refocus.cap` 0.15, `refocus.reach` 0.25, `refocus.efficiency` 0.6, `adapt.bound` 0.3, `adapt.selfRetrain` 0.00002, `band.step` 0.25, `band.budgetShare` 0.2, `subsidy.budgetShare` 0.3, `subsidy.passThrough` 0.5, `subsidy.minPrice` 0.1 (placeholders; 0 switches a path off). `teach.rate` raised from 0.02 to 0.25 (2026-12-19) so that Teaching is the fast path: 100 Teachers move about 25 people a turn, natural re-skilling about 0.35 for a cell of 17,500.

**Government treasury — alpha forms (2026-12-14, numbers delegated; placeholders)**
- **Upkeep in kind**: inventory goods of the subsistence and comfort tiers are consumed at the last price up to the mandatory upkeep floors, before the spending dial resolves; what they cover stays in the Ledger.
- **Trade infrastructure by the Government**: an Event, 10 Ledger per level, 1 free Builder in the Region per level (not tied up), up to 100.
- **Borrowing ceiling**: outstanding Government principal may not exceed the larger of 500 and 5 × last turn's tax revenue.

**Further alpha forms (2026-12-14, placeholders)**
- **Private granaries**: a rich cell adds warehouse capacity where a province is at least 80% full; private capacity wears down by the upkeep rate.
- **Essentialness of a Requisition**: the direct Opinion hit weighs the good by its tier: subsistence 1.5, comfort 1, luxury 0.6, others 1.
- **Flow friction**: the base friction, up to doubled by poor trade infrastructure at the weaker hub. What moved on each zone edge this turn is recorded.

- **Production record (2026-12-24)**: each turn's produced quantity per good is kept for readouts (raw goods by province, recipe outputs by Region); it drives nothing.

## Cross-references
- **Internal Politics** — Estate economic profiles use this file's vocabulary; unmet consumption feeds Grievance; Local Jurisdiction enables estate-tariffs.
- **Administration** — consumes envelope output via Control Allocation (targeting layer, not defined here).
- **World Map** — terrain/adjacency feeds yields and the trade graph; `infrastructure_level` ≠ `trade_infrastructure_level` (see World Map Rule 9). Sea provinces (2026-11-09) are unsettleable in alpha and so yield nothing.
- **Diplomacy** — reads trade capacity; gates cross-Empire edges (TradeAccess/ResourceExportBan axes).
- **War** — Firearms/Artillery build+use cost; garrison-directed Army labor competes with War's draw on the same pools.
- **Internal Politics (2026-11-01)** — Fairness bucket reads this file's contribution valuation; Requisition Duty and Government material needs defined there; propaganda directs Culture/Print/Teaching output. **(2026-11-02)** Ledger inflows read State tariffs and minting here; Borrowing creates obligations settled through Wealth Flow channels.
- **Administration (2026-11-01)** — enforces Requisition scope via Control Allocation; unmet Government upkeep degrades C/C/O.
- **Internal Politics (2026-11-02)** — Rights checklist gains Lending and Trade-infrastructure construction (default permitted); Wealth debt becomes obligation records; Demotion Duty reads net position.
- **Diplomacy (2026-11-02)** — cross-Empire edges also gate inter-zone lending; LaborMigrationBan blocks teacher import after pool extinction.
- **Internal Politics / UI (2026-11-09)** — a Government grant of goods is a benefit (pain-alleviating or joy-giving); the UI Trade Zones lens reads derived membership (`ui__kb.md`).
- **Diplomacy (2026-11-13)** — the border's trade openness (embargo, tariffs, restrictions) also scales the pull a neighbour exerts across it in the zone hub climb.
- **Administration (2026-11-13)** — reads the per-pool unmet-upkeep fraction written by the Ledger step (`administration__kb.md`, Government upkeep).
- **Diplomacy / Internal Politics (2026-11-15)** — Diplomacy defines a border's openness as the share of goods that can cross it (this file, Trade-Zone Network); Internal Politics owns the creditor's Opinion and Fairness hits from a credit default (Credit).
- **Diplomacy (2026-12-04; Casus Belli written 2026-12-07)** — owns the CB a foreign creditor's Country gains from a Government default, automatic or voluntary (Credit, Voluntary Default; `diplomacy__kb.md`, Casus Belli rev 2, Rule 32).

## Status
- Resource tiers, pool list (19), consumption tiers, money standard, trade-zone shape, estate-tariffs, warehousing ownership: **settled**.
- Envelope coefficients, production-chain formulas, Teaching retraining rate, trade-gravity formula: **open, deferred** (numbers pass).
- **2026-11-01 — settled**: Government buys under ordinary market rules absent a Requisition Duty; Requisition exists at any scope; propaganda capability is pool-gated.
- **2026-11-03 — settled**: propaganda as directed (not new-claim) pool output.
- **2026-11-01 — open** (contribution valuation resolved 2026-11-02): tech-era propaganda amplification (post-alpha).
- **2026-11-01 (confirmed) — settled**: Requisition is pre-cascade; non-market contribution = need satisfaction delivered.
- **2026-11-01 — exogenous shocks**: harvest variance perturbs yields; epidemic burden is read against the Medicine pool (World Map holds the risk drivers); no Events module in alpha. Variance magnitudes: numbers pass.
- **2026-11-02 — settled**: Teaching valuation (retraining as marginal flow; education/propaganda like Culture); Meteomancy/Theurgy valued by authored relative per-ritual price anchored to a numeraire (a unit of Refined Precious Metals, the money metal); no scarcity market and no crisis-demand term (2026-11-03).
- **2026-11-02 — open**: ritual catalogue, effects and prices (numbers pass); three-pool default envelope coefficients (moved here from Administration, numbers pass).
- **2026-11-02 (later) — settled**: credit as obligation records with a derived, nominal market (interest derived per zone, optional legal ceiling, range follows the trade-zone network); `trade_infrastructure_level` as a per-province stock; Land share bookkeeping and ordering (absentee holders allowed); Prices = authored base × derived scarcity in a single pass, numeraire = the money metal; minting content/fineness parameter with a record per issuer; Teaching permanent loss.
- **2026-11-02 (later) — confirmed**: credit as a derived market; Wealth never negative with derived net position; no builder return on trade infrastructure.
- **2026-11-02 (later) — proposed/open**: recoinage cost; numeric shapes (numbers pass). Debt-service position and numeraire scarcity via price_level settled 2026-11-03.
- **2026-11-03 (dial pass) — settled**: dual-claim pool splits use the Allocation Dial (floors for administrative/Army claims by priority, production as the sink); Government spending is a standing dial with a reserve floor (Actions, Internal Politics).
- **2026-11-03 — settled**: cells are actors (credit supply/demand are cell acts, cleared as one derived pass); debt-service position; numeraire scarcity via `price_level` (now in the price formula); cross-zone friction spread; propaganda as directed output; Government purchases funded from the start-of-turn Ledger; Meteomancy revised (rituals are preconditions for crisis-resolving actions, no scarcity market, character-scale post-alpha); Fuel is flexible sourcing, 45 goods.
- **2026-11-04 — settled**: placeholder pools; extraction-pool map (placeholders aside); production-planning rule; Government inventory.
- **2026-11-09 — designer input (settled as worded)**: Government as seller/grantor of goods (Rule 23); calibration target for starting numbers (Rule 24; numbers-pass requirement, no number changed).
- **2026-11-09 — open (pool wiring audit)**: every one of the 19 pools needs at least one live sink — production pools → goods; Meteomancy/Theurgy → rituals (catalogue empty, so no sink yet); Culture → non-material channel/propaganda; Medicine → epidemic burden; Builders → infrastructure/warehouses/fortifications; Diplomacy/Espionage → their action models; Trade/Commerce → trade gravity; Teaching → retraining/propaganda; Bureaucrats → C/C/O; army pools → armies. Playtest 2026-11-09: only Bureaucrats visibly used. Open: which pools are wired in the engine but unfed by demo labour data (the README claims several are wired).
- **2026-11-13 — designer decisions on three kb ↔ code conflicts**: (1) trade zones are not bounded by Country borders, except where foreign trade is very heavily restricted (then the trade-volume calculation splits them) — Trade-Zone Network; (2) the Capability Envelope is **per committed unit and linear** (revised 2026-11-14: the first reading, a blend dividing by total committed units, was dropped because output would not grow with the units committed) — Administrative Capability Envelope rev 2; (3) the Ledger step writes the per-pool unmet-upkeep fraction (designer delegated the mechanics, tag of the row's pool confirmed 2026-11-14) — Resolution order rev 2.
- **2026-11-14 — confirmed**: the multiplicative border-openness shape of Trade-Zone Network for alpha (rev 3; finer border agreements are post-alpha and not designed).
- **2026-11-15 — settled (designer-confirmed implementation choices)**: border openness as the share of goods that can cross, with a closed-border floor and no pull from unowned land or water across an owner boundary (Trade-Zone Network rev 4); the creditor's Opinion and Fairness hits from a credit default (Credit rev 2, detail in Internal Politics). Floor value and hit sizes: numbers pass.
- **2026-12-04 — settled (designer; Credit rev 3, Rule 25); all three proposals confirmed in full 2026-12-07**: the Government's voluntary Default has **no Veto domain** (ungated), and a **foreign creditor's Country gains a Rights-tier CB (Restitution)**, **event-based**, and **the automatic default creates it too**; no reputation consequence beyond it. Code and tests written 2026-12-07 (`polity/step.js` `readPolityQueue` calls Diplomacy's `grantCB`; not run). **Open**: the CB's magnitude (`cb.mag.default`, numbers pass); the form for `defaultDebt` in the UI.
- **2026-12-11 — confirmed**: the alpha shape of the cultural delivery above (Non-Material Consumption Channel rev 2); until now non-material needs were never delivered and so never relieved. Spec: economics__spec.md.
- **2026-12-12 — confirmed**: Culture workers are credited for the relief their output delivers, as non-market contribution (the kb's rule that Culture contributes the grievance its output relieves); size placeholder, off until the numbers pass.
- **2026-12-19 — confirmed (designer) and built**: three paths of labour (Teaching, natural re-skilling, market re-focus) and the market tilt of the target (Skilled Labor Pools rev 2, Rules rev 5, Rules 1 and 26; code `economics/adapt.js`, `teaching.js`). **Also built 2026-12-19**: the three Government levers (planning-posture tilt, price band, production subsidy; `economics/levers.js`) and `teach.rate` 0.25. **Smoke run 2026-12-19** (alpha, 30 turns, AI on): the raw-profit signal cost subsistence (0.83 against 0.89 with the response off) because static yield differences kept moving people; with price pressure subsistence is 0.97–1.0 and population 467k against 414k. No Timber shortage arose in either run: every good fell to about 0.1 × base by turn 5 (a glut; `Fuel` is not a good id in the alpha ruleset). **Open (numbers pass)**: all supply-response keys are placeholders; the alpha glut.
- **2026-12-26 — designer input**: paying demand drives goods flows (law-blended with need), Trade cells get the margin; the service pattern for non-material needs; Worship as the 20th pool. Not built. **Open**: blend weights, margin size (numbers pass).
- **2026-12-29 — designer**: base values by tier (semi-processed 5 times, light, heavy and transport goods 10 times the raw goods in them); trade zones inside borders unless treaties make them completely transparent. **Proposed**: the shape of a transparent border, shortages at the border, prices that count what workshops need, work for neighbours (`elental_balance` only).
- **Rev:** (tracked = every `###` under Data Structures; `Rules` as one section while it has no `###`; bootstrap 2026-11-13)
  - Data Structures > Resource Tiers (45 goods, 5 tiers) = 1
  - Data Structures > Skilled Labor Pools (20, independent, non-fungible) = 3
  - Data Structures > Administrative Capability Envelope (per pool — production side) = 2
  - Data Structures > Consumption Tiers = 6
  - Data Structures > Non-Material Consumption Channel = 3
  - Data Structures > Contribution valuation (supplies Internal Politics' Fairness bucket — settled 2026-11-02 except ritual catalogue) = 2
  - Data Structures > Land (ownership share — settled 2026-11-02) = 1
  - Data Structures > Money (settled 2026-11-02) = 1
  - Data Structures > Credit (obligation records — settled shape 2026-11-02) = 5
  - Data Structures > Prices (settled shape 2026-11-02) = 2
  - Data Structures > Resolution order within Economics (settled 2026-11-03) = 5
  - Data Structures > Paying demand and goods flows (2026-12-26, agreed, not built) = 1
  - Data Structures > Trade-Zone Network = 6
  - Data Structures > Trade-Zone Edges = 6
  - Data Structures > Shortages at the border (designer 2026-12-29; details proposed) = 1
  - Data Structures > Laws in the market (designer, 2026-12-28) = 4
  - Data Structures > Estate-Tariffs = 4
  - Data Structures > Warehousing (per province) = 3
  - Data Structures > Workshops (designer 2026-12-28; how they work and all numbers are proposed) = 1
  - Rules = 10
