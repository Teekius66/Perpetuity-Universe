# Internal Politics — Knowledge Base

Status: Actor model, Rights/Duties, Prestige/Wealth, Estate Labor Profile,
Estate Convergence/Mobility/Demotion Duty, compliance model, and
Government Portrait settled. **Control Allocation moved to
`administration__kb.md`** (this session) — Administration owns targeting
of Control output; IP owns the Actor-cell state it's targeted at. The
former embedded "outdated Administration" draft (Faction-as-spawned-actor,
Loyalty, three-pool templates) is removed from this file — see
`administration__kb.md` for its reconciled remnant and open items.
Occupation's IP-side consequences are recorded once, in `war__kb.md`
(War-triggered state) — not duplicated here. **Government Ledger**
settled 2026-11-02 and merged with the Government section (see "Government and Ledger" below).

**2026-12-26 designer input**: needs as debate topics with derived attitudes; delivery of each non-material need; Security both internal and external; Excellence as mastery; Superiority inward and outward; Control split into order and administration.

**2026-11-01 overhaul pass** (core-mechanics reformulation around cell
needs, contribution vs. entitlement, a resource-holding Government, and
active issue-scoped Factions): Fairness bucket + entitlement-loss modifier;
Awareness + attributed discontent; Government as resource-holder with
material needs only; acting Factions; per-cell Preference vector over the
Portrait axes with pool-gated propaganda; Requisition Duty; Questions
independent of Administration's active slate; Portrait split into
AI-behaviour driver / player-observed record. Items tagged **(proposed)**
were put forward in-session and not yet confirmed; untagged additions were
confirmed by the designer. See Status.

**2026-11-09 designer input**: Region is now the stored administrative Region (World Map); laws are set per Region; the scope ladder (with a Precedence flag) fixes Rights/Duties precedence; Estate/Empire scopes exist only when technology enables them; Question handling gains consultation and petition. Items tagged **(proposed)** await the designer's OK.

**2026-11-19/22 designer input**: a Question is discussed in a debate that freezes its escalation only while it lasts (settled: the mechanic is written here under Faction escalation state, the slate and the debate belong to `administration__kb.md`); an unresolved debate leaves a minor decaying grievance modifier on the faction that asked; the length of a debate follows the scope of the faction that raised the Question; Question handling (petition and Persuasion) is built next (Question handling — consultation and petition, below).

**2026-11-24 designer input**: the alpha shape of Question handling and Persuasion is **confirmed** (handling derived; petition refusal clock; moderate and minor expiry modifiers; Persuasion as a Ledger-paid concession; a concession of comparable size leaves no modifier); **a Right granted during a debate counts as a concession**, and its size measure `entitlement_loss_size` is defined (Entitlement loss, below; the conversion to the concession's unit is **proposed**); the early resolution of a debate is settled in `administration__kb.md` (decision rule: two thirds of the voting Weight, nothing gating it).

**Resolution note**: Actor resolution is `(Nation, Estate, Region)`, not
per-Country. Estate Convergence/Mobility/Demotion Duty are written below
(Region-level rules settled 2026-11-02 — see "Scope syntax and Region-level
Convergence/Mobility/Demotion" below).

## Data Structures

### Actor (base unit)
`Actor = (Nation, Estate, Region)`. Region is the **administrative Region** owned by World Map (a stored, player-reorganizable partition of a Country's provinces; see `world_map__kb.md`, updated 2026-11-09); no coarser or finer actor key
exists — province is never an IP key directly. Laws are therefore set per Region rather than by Nation/Estate alone.

**Constraint**: `Σ Estate.population(Nation_i, Region_j) = Estate.total_population`
and `Σ Nation.population(Estate_i, Region_j) = Nation.total_population_in_region`.

**Region fracture/merger/reorganization**: on partial Region conquest or a player Reorganization Event (World Map), an Actor cell's
stocks split proportionally by population share (Nations' data), each
fragment re-entering the new Region partition. Merger reverses. A moved cell's effective Rights/Duties are re-resolved under the new Region's laws; any worsening is an **entitlement loss** (existing decaying Fairness modifier).

**Reorganization gating (2026-11-09, proposed: "empire-wide question" read as Country-wide gating)**: a Region reorganization is an Event Draft. Gating consults **every Veto/Council holder (domain: administration) in the whole Country** — it is an empire-wide decision — then the affected cells' stance is self-interest × Preference alignment. If refused, forcing it through Control costs entitlement loss; cells strong enough take the existing escalation ladder (grievance → momentum → rung → armed revolt, War). **Rebellion is not a new mechanic.**

**Attributes per Actor cell:**
| Attribute | Type | Notes |
|---|---|---|
| Population | scalar | headcount |
| Weight | derived | `Population × Prestige` |
| Prestige | derived/turn | structural baseline (Rights/Duties balance) + decaying modifier stack |
| Grievance buckets | 8 psych + material + Fairness, per-need | leaky accumulator; existential fast-accumulate/slow-decay, secondary slow-accumulate/fast-decay |
| Opinion | scalar, signed, per (this Estate, other Nation) | decays toward 0 |
| Opinion-toward-Government | scalar, signed | separate channel; carries Estate Mobility/Demotion reactions; also the stock underlying `voluntary_compliance`; also receives attributed discontent and preference-alignment effects (below) |
| Preference vector | per Portrait axis: baseline + decaying modifier stack, ∈ [-1,+1] | see Cell Preferences & Propaganda |
| Awareness | derived | see Awareness and attributed discontent |
| Foreign Standing | scalar, per (this cell, foreign Country) | derived: the cell's Nation's Sympathy toward that Country + cell-specific terms (the Estate's own treatment, trade interest, propaganda, Preference alignment to that Country's observed Portrait); nothing aggregates back into Sympathy |
| Wealth | real stock; debt exists only as identified obligation records (Economics, Credit) | see Wealth Flow |
| Skilled Labor distribution | vector, per Economics pool | actual trained split; drifts toward Estate Labor Profile via Teaching |
| Rights checklist / Duties checklist | universal shape, per-cell configured | see below |
| Character-leader | optional | present when a fractured sub-faction acquires a leader |

### Government and Ledger (resource-holder, not a will — settled 2026-11-02)
```
Government = { Ledger Wealth: real stock, never negative,
               Control/Coordination/Observation pools (Administration) }
```
- **Not an Actor**: no `(Nation, Estate, Region)` key, no will, no Grievance/Opinion/Prestige of its own. Agency belongs to the Country's player or AI; the Government has material needs only.
- **The Ledger is only what the Government actually has.** It cannot spend beyond its balance. The sole way to spend more is **Borrowing** (an Event, see `actions__kb.md`), which adds to the balance and creates a repayment obligation to the lender(s).
- **Inflows**: Taxation (per active tax law), Government-owned enterprises (if/where configured), State tariffs (Economics), minting (State-only unless granted as a Right; price-level consequence, Economics), war indemnities (Peace Conference), Borrowing (obligation-creating).
- **Material needs (mandatory outflow)**: upkeep of the pools behind C/C/O — wages/rations for committed labour, army supply, maintenance. Acquired by Requisition (in-kind) or ordinary market purchase with Ledger Wealth (tariffs, throughput, prices).
- **Discretionary outflow**:
  - **Direct intervention**: spend Ledger Wealth unilaterally on a single cell/Region (gift, subsidy) — fast, targeted, bypasses broad-based economic participation.
  - **Restructuring**: route Ledger Wealth through a policy engaging several/all Estates' participation (e.g. funding a Profile shift's Incentive channel across a Nation) — slower, compounds into a stronger aggregate economy.
  - **Debt forgiveness**: void the obligation records a cell owes (Wealth never goes negative) without the Ledger paying anything out; cost is Opinion/Grievance from the creditor-side Estate(s), not Ledger Wealth.
- **Spending priority** is a standing **Allocation Dial** (Actions) over the combined list of upkeep items and discretionary actions, re-resolved every turn against the live balance; the player/AI may change it at any time. Upkeep items take floors by priority; discretionary actions (direct intervention, restructuring) take floors and an optional surplus share **only from balance above the reserve floor** (a player-set minimum balance; mandatory upkeep may dip into it). Unspent balance is kept by default. A shortfall truncates the lowest priority. **(2026-12-27)** Debts, standing measures and **promises made in debates** are lines of the same list; an unkept promise is a Fairness grievance of the people it was made to (`actions__kb.md`, Government spending). The reserve is unspent Wealth the cells can see, so it feeds the acceptance function's `visible_alternatives`.
- **Unmet upkeep** degrades the affected pools' C/C/O output in proportion to the unmet fraction (Administration executes); it never spawns Questions. A repressive pool whose upkeep goes unmet follows Administration's leaderless defection rule.
- **Labour**: not a separate stock — labour owed (Levy, Corvée, Skilled-labour Duty, Requisition) or bought (see make-vs-buy).
- **Scope rule**: an action draws on the Ledger only when it does **not** draw on another Actor's resources; anything that spends or redirects another Actor's Wealth/Skilled Labor/goods is an ordinary Control/Duty/Rights interaction already covered by existing mechanics.
- **No hardcoded institution (Economics Rule 3)**: the Ledger is a stock/rulebook entry, not a persisted Actor with behaviour of its own.
- **Lenders** are any cells permitted to lend (Rights checklist: Lending, default permitted), including cells in other trade zones within the credit range (Economics, Credit); the Government borrows from them like any debtor. Default or repudiation is an Event whose cost is creditor Opinion/Grievance through the normal Wealth Flow channels. Interest is derived per trade zone with an optional legal ceiling (Economics, Credit).
- Open (numbers pass): tax-law → inflow formula, enterprise shape, spend costs, Direct-vs-Restructuring payoff curve.

### Government values and Government-to-Government standing (settled 2026-11-03)
```
amalgam(axis)  = Σ_cells [ representation_weight(cell) × effective_pref(cell, axis) ] / Σ representation_weight
representation_weight(cell) = Weight (Population × Prestige) by default → the most powerful cells dominate
```
Derived, never stored. It is the value source of an **AI-run** Government (replacing the worldgen-assigned Portrait baseline; the
reinforcement modifier stack stays). For a **player-run** Government it is only a readout of whose wishes the action record currently serves —
the player's actions are the values. It is not a second will: agency stays with the player/AI. Cells far from the amalgam dislike the
Government through the existing alignment channel, so elite-serving rule has an emergent cost.
**Government-to-Government Foreign Standing** = Weight-aggregate of the powerful cells' Foreign Standing toward the other Country + alignment
between this Government's amalgam and the other's observed Portrait. This is `RelationState.opinion` (Countries). It is distinct from
Reputational Leverage (external belief about conduct, Diplomacy) and from Sympathy (Nation × Country).

### Estate Labor Profile (per (Nation, Estate, Region) cell)
```
LaborProfile = { pool: preference_weight } across Economics' 20 pools
```
Not shared across a Nation's cells of the same Estate, or across Regions.
A **target**, not actual distribution — pulls Teaching's direction, moves
at Teaching's normal slow rate. Two change channels:
1. **Structural reform** — Control-routed, immediate Grievance spike sized to shift magnitude.
2. **Incentive/inspiration** — Wealth/Persuasion-funded, gradual, low/no Grievance cost.

Example starting leans (configuration, not hardcoded type):
| Estate | Leans toward | Leans away |
|---|---|---|
| Nobility | Bureaucrats, Diplomacy, Cavalry/Shock Infantry | Agriculture, Mining, Woodcraft |
| Clergy | Worship, Bureaucrats, Diplomacy, Culture, Medicine, Teaching | heavy material extraction |
| Peasantry | Agriculture, Mining, Woodcraft, Builders | Bureaucrats, Diplomacy, Trade/Commerce |
| Citizens/Burghers | Crafting/Industry, Trade/Commerce | Agriculture, Mining, Woodcraft |

### Estate Convergence (structural, top-down; per (Nation, Region) cell pair — 2026-11-02)
```
Trigger: Rights AND Duties checklist distance → 0 between two same-Nation cells
Activation: ruler-declared (Control-gated) OR estate-forced (stalls into an
  ordinary Question, resolved via Outcome Asymmetry — no bespoke penalty)
Effect: cells merge; Labor Profile homogenizes to population-weighted blend
Reversible: yes, via later reform/drift
```
Seed mechanic for a possible future medieval→modern class-transition system
— out of Alpha scope, not designed further.

### Scope syntax and Region-level Convergence/Mobility/Demotion (settled 2026-11-02; ladder 2026-11-09)
- **Scope syntax and ladder**: Rights/Duties, Requisition and Control share one scope filter. Control and Requisition stack additively. Rights and the other Duties are states, so conflicts resolve by the **scope ladder**, narrowest first:
- **Chosen group (designer 2026-12-27)**: a player may target any set of cells picked with filters. When no shared scope names the set, the scope lists the cells (`group`), and ranks below a single cell and above Nation (**proposed**).
```
Cell (Nation,Estate,Region)  <  Nation  <  Regional-Estate (Estate,Region)  <  Region  <  Estate  <  Empire
```
  *Reading (proposed):* the **Nation** rung covers a Nation inside a Region and a Nation-wide declaration; **Estate** and **Empire** scopes exist **only when technology allows** them — in alpha (single tech era) the ruleset flag is off and laws are set per Region or finer. Two entries at the same rung: latest declared wins (supersedes the 2026-11-04 tie line "Region broader than Estate/Nation"). Silence is "allowed (default)", not a scope.
  Default precedence is **Autonomy** (narrower wins); the **Precedence flag** (Rights checklist) can reverse it per entry (Unitarism).
- **Convergence** is evaluated per (Nation, Region) cell pair; a Nation-wide declaration is the same act applied at wider scope. A merged cell carries a combined Estate label, preserving the population-sum constraint. Trigger unchanged: Rights **and** Duties checklist distance → 0. **Rarity must emerge, never be flagged**: closing the distance takes many gated, entitlement-loss-generating changes, so Convergence is a very unlikely outcome unless the player grinds centralization hard.
- **Estate Mobility** moves population between Estate-cells inside the same (Nation, Region). Movement between Regions is migration (World Map, Population dynamics). Movers carry their source cell's labour distribution and drift toward the target Profile via Teaching (the Profile stays a target only).
- **Demotion Duty** follows the same rule; the Prestige gap compares neighbouring cells in the same (Nation, Region).
- **Region split/merge** splits/sums all per-cell state by population share, including merged-cell flags and escalation state.
- **New Estate category mid-game**: post-alpha (alpha fixes four Estates).

**2026-12-21 (kb review, proposed; numbers are placeholders).** Alpha form of the Precedence flag: an entry may carry `precedence: unitarism | autonomy`. The broadest flagged entry covering a cell decides; under `unitarism` the widest scope wins, otherwise the narrowest.

### Existential vs. Secondary needs
Functional, not a fixed list: existential = sustained failure unlocks
state-changing action; secondary = accumulates Pressure only.
Identity/Autonomy and Solidarity are existential everywhere (every actor
carries a live Nation tag).

### Needs, attitudes and debate topics (2026-12-26)
The **need** is the topic of a Question; the **attitude** is the comparison, derived and never stored. One debate can show several.

| Attitude | The cell's delivery is compared with |
|---|---|
| Shortage | the need level |
| Defence | what the cell remembers getting: one slow-moving average per need |
| Claim | what a comparison group gets, or what the cell hopes for |

- **Comparison groups**: the same Estate in other Regions and in neighbouring Countries; for Identity also other Nations of the same Region. Only groups the cell is aware of count. Gaps between Estates stay with Fairness.
- **Severity** is the largest of the attitudes, never their sum; every attitude that applies is shown.
- Historical "families" of disputes are examples only, not a game object.
- Alpha has **no succession or misrule topics or mechanics**; bad government still shows as lowered needs.
- **War, tariffs and autonomy are not needs.** War and peace are measures in a draft (they answer Security, a Claim on kin or lost land, or Superiority; their costs show as harm to other needs). A tariff is a measure for producers in Defence, whose income fell because of imports. An autonomy demand is an ordinary Identity debate, gated by the same Veto holders (`nations__kb.md`).
- Each Question keeps its own debate (assembly, deadline, concessions), but debates with the same deadline are answered by **one package** (designer 2026-12-27, replaces "never bundled"; `administration__kb.md`, Assembly Queue).

### Non-material needs: delivery (2026-12-26)
| Need | What is delivered | Labour | Mostly supplied by |
|---|---|---|---|
| Identity | culture in the Nation's own language | Culture | Government funding per Nation, or the cell itself |
| Solidarity | festivals, alms, care in hardship | Culture, Medicine | cells with delegated rights |
| Purpose | schooling, public works | Teaching, Builders | Government |
| Faith | worship, temples | Worship | delegation or market |
| Security | order; external safety | armed labour, Bureaucrats; army, forts | see below |
| Excellence | mastery and strength of the country | Teaching, Builders, Culture | Government; the rest is won |
| Superiority | standing above others | none | not a service |
| Pleasure | spectacles, plus Luxury goods | Culture | market |

- The service pattern applies to all of them at once (`economics__kb.md`, Non-Material Consumption Channel). Superiority is the exception.
- **Autonomy** is a granted right (Local Jurisdiction, titular Veto), not a produced service.

**Security** has two sources and **the worse one sets the severity**.
- *Internal*: order, per cell, so security can be a privilege. Supplied by armed labour, Bureaucrats and courts (no new pool). War harm still lowers it.
- *External*: neighbours' strength against ours and our allies', felt most in border Regions. Supplied by army, forts, alliances and treaties. Shortage: we are outmatched; Defence: the balance turned against us; Claim: others are safer than we are.

**Excellence** is virtue: some people require mastery and do not accept a weak, feeble country. It asks whether the country is capable, not whether it is above someone.
- Delivered by skilled labour and schooling, great works and new buildings, a capable army, and a government that settles its Questions.
- Shortage: a feeble country; Defence: visible decline; Claim: others do things we cannot.

**Superiority** is feeling above others, inwards and outwards alike. Its two sources add up to a cap and stand in for each other.
- *Inward*: the gap in Rights, Duties and standing between the cell and those below it; lasts as long as the gap does.
- *Outward*: victories, submissions, tribute and dependencies; they fade and have to be renewed.
- **Appetite** (the need level) differs per cell: a base from its Preference axes, raised by its **current Prestige**. A fall in Prestige lowers the appetite, the more the larger the fall. No Prestige is remembered. Every Superiority attitude is measured no higher than the current appetite, so remembered delivery cannot keep a grievance above a lowered bar.
- Claim: below the appetite; Defence: lost part of what it had.
- There is no "humiliate" action: ordinary Rights and Duties changes move the gap, and their targets react through their own needs.

**Rights and buildings behind services** (confirmed 2026-12-27): *carry weapons* (new Right: self-protection, eases revolt); *Retinue* protects the holder and dependants and is usable against the government; *Local Jurisdiction* runs courts for others, takes a labour share and may neglect them; courthouses, temples and the like are stock that improves a service; neighbour army strength lowers Security.

### Fairness bucket (contribution vs. entitlement — settled 2026-11-01)
A Grievance bucket in its own right. The old vocabulary (Identity/
Autonomy, Solidarity, Purpose/Meaning, Faith/Cosmology open) is retained;
"fairness/security/prestige/autonomy" were broad-picture synonyms, not a
new need list. Prestige stays a derived standing, not a need.
```
entitlement_share(cell)  = cell's share of Prestige-weighted standing
                           (Rights/Duties structural baseline)
contribution_share(cell) = cell's share of current value to the common
                           pool — derived, never stored (Economics supplies
                           the valuation)
gap(cell) = contribution_share − entitlement_share   // shares normalized
                                                     // across the Country
gap > 0 (under-rewarded) → Fairness grievance accumulates
```
Over-rewarded cells accumulate nothing from the gap; their stake shows as
resistance when a held entitlement is cut (next section). Standing thus
tracks objective contribution against legacy law: laws once fair turn into
misuse as contribution shifts. Shifts come from events (plague, war, trade
boom, migration; cataclysm is post-alpha) — alpha has a single tech era, no tech-driven
shift.
**Settled 2026-11-01**: Fairness is secondary by default (existential only
via the general functional rule — sustained failure unlocking state-changing
action; no per-cell special-casing). Non-market contribution = **need
satisfaction delivered**: military pools scale with live war Questions,
Culture/Clergy with the grievance their output relieves. The Government
Triangle is **retired** (2026-11-01), so it plays no role in gap tolerance — any tolerance emerges from
per-cell world-view baselines (Preference vector) set during numbers design.
**Open**: accumulation/decay rates (pacing pass).

```
psychological needs (8): Identity/Autonomy, Solidarity, Purpose/Meaning, Faith/Cosmology,
                         Security, Excellence, Superiority, Pleasure
+ material tiers (Subsistence, Comfort, Luxury) + Fairness (contribution vs. entitlement)
```
Delivery of every non-material need is set in Non-material needs: delivery (2026-12-26). Portrait axes per need (spec default pairings are data in `ruleset.needs`: Security ← Ruthlessness↔Restraint & Conservatism; Excellence ← Extraction↔Investment & Reformism; Superiority ← Homogenizing↔Pluralist & Ruthlessness; Pleasure ← Luxury-tier satisfaction).


### Entitlement loss (decaying modifier on Fairness — settled shape)
Loss of a held entitlement (Right removed, Duty raised, Prestige baseline
cut) enters the Fairness bucket as a decaying modifier — not as part of the
static gap, and not as a fixed value from contribution/Prestige:
```
loss_modifier = entitlement_loss_size × (1 − acceptance)
acceptance    = f(crisis_severity, faction_exposure, burden_share,
                  visible_alternatives)                    // settled 2026-11-01
```
- crisis_severity — severity of the live existential Question the decision
  addresses (read from live Question state, never a stored global)
- faction_exposure — this faction's OWN exposure to that crisis
- burden_share — this cell's cost relative to others' sacrifice
- visible_alternatives — unspent Ledger Wealth / untouched cheaper levers
  the cell can see

Acceptance is judged from the faction's own exposure, never from
Government framing alone. A decision gravely unpopular in abundance is accepted almost
without resistance in disaster; the player may be forced to push an
unpopular decision onto a key faction and the faction understands it as the
lesser evil. Decay rate is read from the *current* crisis state (never from how long a
crisis has lasted): faster when the crisis is no longer live and the
entitlement is restored, slower while an emergency measure remains in force
without a live crisis (cf. Administration's Emergency Powers).

**The size measure (2026-11-24; confirmed that it is defined, the shape of the definition is proposed)**: `entitlement_loss_size` was the one undefined term here; it is **the act's own impact on the cell**, derived when the act is judged, never stored:
```
entitlement_loss_size(cell, act) = what the act takes from the cell's standing: Rights removed, Duties raised, the structural Prestige baseline cut   // the `cost` of the act's impact on the cell (Actions)
entitlement_gain_size(cell, act) = what the act adds to it: a Right granted, a Duty lowered, the baseline raised                                   // the `relief` of the same impact
both ≥ 0, in the unit of the act's impact; an act that both takes and gives has both
```
- The measure is the same one that sizes the loss modifier above (`cost × (1 − acceptance)`) and that the acceptance function's `burden_share` compares across cells, so a loss and a gain of one act are measured on one scale and a cell's loss is never judged on a different scale than another cell's.
- **A Right as a concession** (Question handling, below) is the gain side: the concession a Rights/Duties act makes to a faction is `concession.rightK × mean over the faction's cells of entitlement_gain_size` (proposed: only the gain to the cells of the faction that raised the Question counts; a loss the same act imposes on them is not subtracted, it takes its own path as an entitlement loss).

### Government benefits (settled shape 2026-11-01)
Two kinds: benefits that **alleviate pain** (relieve a Grievance bucket —
goods, Culture provision, a Right granted to close a Fairness gap) and
benefits that **give joy** (positive Opinion-toward-Government modifier —
favors, privileges, compensation after a loss). Granting a Right/entitlement
is also a benefit (raises entitlement_share). A benefit following a
requisition offsets its direct Opinion hit (see Requisition Duty). Payoff
curves and unit costs (incl. Direct-vs-Restructuring): numbers pass.

### Awareness and attributed discontent (settled shape 2026-11-01)
```
awareness(cell) = f(labour share in Teaching/Culture/Bureaucrats/Diplomacy/
                    Trade, Printed Goods consumption, urbanization_rate
                    (World Map), political Rights held: Council seat/
                    Petition/Veto)                // derived, never stored
attributed_discontent = harm × attributability(awareness,
                                  causal visibility of Government's role)
  → decaying modifier on Opinion-toward-Government
```
- Awareness gates **attribution, not suffering**: direct effects hit every
  cell through the existing buckets regardless.
- Intent is never modeled — only causal provenance. Unintended blunders
  and engineered crises use the same path. A fabricated emergency works
  only while the Government's causal role is low-visibility; when obvious,
  it surfaces as an "incompetent government" modifier on
  Opinion-toward-Government.
- One decision can yield two separate effects: need/Fairness grievance
  (what the cell wants fixed) and an Opinion-toward-Government hit (how
  willing it is to comply). Both feed the Question trigger.
- War harm is attributed to the enemy by default; the Government is blamed
  only when its causal role is very obviously incompetent (steep: near zero
  until causal visibility is very high). Declaring war is a public causal
  action, so a diversionary war gets no special rally effect (no bespoke rule).
- Low-awareness cells may attribute harm to the nearest
  visible authority (a Local Jurisdiction holder) or Faith/fate instead of
  the Government.
- **Dependency**: needs event provenance (which crisis traces to which
  decision) — Events is beyond alpha, so the alpha mechanism is a decision log, with public
  (state-level) vs. covert (Espionage) causal action as the visibility
  proxy. Fog-of-war remains deferred.

**2026-12-21 (kb review, proposed; numbers are placeholders).** Political Rights held add `aware.rights` (0.03) each, for Council seat, Petition and any Veto (at most three).

### Decision Log (alpha causal-provenance mechanism — settled shape 2026-11-01)
```
entry = { actor, action_type, visibility: public | covert, turn, affected_cells }
```
Owned by Internal Politics (attribution reads it); every module writes
through the Actions write path (`actions__kb.md`). Events is beyond alpha, so this
is the alpha mechanism; attributability reads `visibility` and recency.

### Rights checklist (universal, per-cell configurable)
Council seat · Assembly seat (each with its domains) · Veto (war/national autonomy/market/skilled-labour/
administration/retinue/foreign policy/tax-law, independently grantable; strong, weak or none) · Local Jurisdiction
(incl. estate-tariff levy) · Petition (Weight-multiplier in queue only,
not a bypass) · Land ownership (per-cell share of a province's output; Economics, settled 2026-11-02) · Armed retinue (scalar: maximum fraction of the cell's own armed pools that can serve as retinue; settled 2026-11-02) · Marriage/movement autonomy · Legal immunity ·
Skilled Labor permissions (bitmask) · Market access · Foreign trade
access · Minting (State-only default; fineness is a parameter of the Mint Event) · Lending (default permitted, forbiddable per scope) · Trade-infrastructure construction (default permitted, forbiddable per scope) · Settlement (default permitted, forbiddable per scope) · Internal/Foreign tariff rate ·
Tariff-exemption · Corvée (right) · **Estate Mobility** (scalar 0-100%) · **Precedence (Autonomy ↔ Unitarism)** (below)

**Precedence (Autonomy ↔ Unitarism) — 2026-11-09 (proposed shape)**: a flag attached to any other Right/Duty entry, declared at a scope. *Autonomy*: the narrower scope's entry wins over wider ones (the ladder as written — the default). *Unitarism*: the wider scope's entry wins over narrower ones. Local = cell, Nation, Estate; the scope at which the flag is declared is the level of autonomy it grants. Changing the flag changes effective Rights/Duties, so holders who lose from it register entitlement loss as usual.

Council seats and Vetoes: next section. (The rule of 2026-12-21, by which a seat could block its named domains, is replaced by it.)

### Council seats, Vetoes and assemblies (designer, 2026-12-28)
- **Names (designer, 2026-12-28)**: the **Council** sits for the whole Country, an **Assembly** for one Region. In lower case, "assembly" means either. The screens call each by its name.
- **Seats are two Rights**: a *Council seat* and an *Assembly seat*, the latter in the Assembly of the cell's Region. A seat counts only while its body exists.
- **Domains**: a seat names the domains on which its holders may voice an opinion, ask and demand (the Veto domains; all when none is named). On the others they are not heard: they cannot vote on such an act, nor put such a Question on the agenda with the seat alone. A seat never blocks.
- **Consultative or obligatory** (designer, 2026-12-28): the law on a seat also says whether what its body decides by the needed majority is only advice or binds the Government toward these holders. A seat without the word is consultative.
  - The Government can overrule either. Overruling an obligatory decision is **unlawful**: the holders on the winning side feel wronged (Fairness) and obey less, in willing and enforced compliance alike; both wear off. Overruling a consultative one costs only what those on the winning side lose by it (`administration__kb.md`).
  - Losing the seat, or a domain of it, is an entitlement loss; gaining one is a relief. All domains together weigh as much as the seat, obligatory decisions half as much (**proposed**). Cells whose seats differ in this do not count as identical for Convergence.
- **Veto**, per domain:

| Level | Effect |
|---|---|
| Strong | its holder blocks the decision, whether it is the Government's own or answers another Estate |
| Weak | its holder blocks it, unless two thirds of the Council or Assembly are in favour, by political Weight (designer, 2026-12-28; replaces the plain comparison of Weight). Where no Council or Assembly speaks on the domain no vote can override it, but it can be forced through at a much lower price (designer, 2026-12-28) |
| None | |

  - **Forcing through a Veto** (designer, 2026-12-28): the Government can force any decision through the Vetoes of its own estates, never through that of another Country; a Country that is beaten in a war (every province occupied, no ally left in it) must sign any terms at a Peace Conference, whatever its Veto holders say (`war__kb.md`, Rule 46b). The grievance is huge for the cells whose Veto is ignored (besides what the act itself takes from them), significant for the other holders of a strong Veto, slightly less for the holders of a weak one, and none for cells without a Veto. "Other holders" means a Veto on any domain (**proposed**). Several acts on one domain in one turn count once.
  - **Without a Council or Assembly** that speaks on the domain, a strong and a weak Veto can both be forced through; ignoring a weak one causes much less grievance (designer, 2026-12-28): 30% of the usual for its holders, and, when only weak ones are ignored, for the other holders of a Veto too (**proposed**).
  - A weak Veto that two thirds override has been heard: nobody resents it.
  - **Taking a Veto away** (designer, 2026-12-29; replaces "a Veto guards itself"): no Veto of any kind stops a law that only takes Vetoes away or makes them weak. Only the Council or an Assembly can bar it, and only where some seat there on that domain is **obligatory**; then the body debates the law and its seats alone vote, by simple majority. With consultative seats, or none, the law is in force at once. Granting a Veto, or making one strong, is judged by its holders as before.
  - **It reaches everyone it is made for** (designer, 2026-12-29): a law that takes a Veto away or makes it weak also ends the stronger Vetoes people inside that group hold by a narrower law. This is the one exception to "the narrowest scope wins"; a narrower law that gives less stays.
  - **A bundle of laws** is judged on every domain it touches, not only on its first (2026-12-29).
  - **Veto over Military** (domain retinue; the name is the designer's, 2026-12-29, before that "Military" stood first) covers laws on retinues and calls to arms: mobilizing, fielding units, the share of standing troops. **In time of war** its holders let calls to arms pass more easily (designer, 2026-12-29): the better they think of the Government, the more so (**proposed**). Those who think badly of it may still refuse. On a call to arms a holder speaks **only for itself and for the cells that owe it Corvee** (designer, 2026-12-30; replaces Region by Region of 2026-12-29). Where such a Veto, strong or weak, is enforced, the holder and its serfs stay at home, also those who would go in its place, and everybody else answers the call, in the same Region too. Where a serf has several suzerains, one that refuses keeps back **only its own share** of the serf's men; the shares of the state and of suzerains who agree answer the call (**proposed**, 2026-12-30). A serf with a Veto of its own can refuse for itself. A weak Veto that the Council or Assembly overrides is not enforced. Force through takes those who refuse along at the usual price. The same holds for fielding one cell's units and for the share of standing troops: those who refuse, and their serfs, keep the share they had (a serf of several suzerains gets the old and the new share, mixed in that proportion).
- **Assemblies** exist by law, for the Country and for each Region. They take the Government's laws into consideration (`administration__kb.md`, Assemblies and laws under consideration).
- **Claim to an Assembly**: cells with an Assembly seat in a Region without an Assembly raise one Request per Country, attitude **Claim**, to establish it. Until then they miss a little of Identity/Autonomy (**proposed**), so the grievance can grow into a Question. A Council seat without a Council claims nothing.
- **A Council or an Assembly nobody sits in** (designer, 2026-12-29): founding or closing it changes nobody's Opinion. Instead the people it is for, the whole Country or that Region, raise a Request for seats in it. Refusing it costs nothing.
- Older games: the former Council seat stays a Council seat on its domains, and the Council exists.

### Effects of Rights and Duties (designer, 2026-12-28)
What nine entries do besides Prestige. Silence keeps the ordinary state. All numbers are starting values.

| Entry | Effect | Price |
|---|---|---|
| Foreign trade access | without it their goods stay in the Country, they get no share of the gain from exports, and they share only home-made goods of a kind that is also imported | with it goods can leave during a shortage |
| Tariff exemption | names the goods (all, or a chosen list) on which they pay no State tariff as buyers, neither on imports nor between Regions (internal tariff, 2026-12-28) | the Government loses that income: it is not moved to the others. Those who pay feel it through Fairness (standing) |
| Marriage autonomy | without it one unit of Control goes further on them (they need a quarter less), they are unhappier (Identity/Autonomy), and half as many change Estate | |
| Legal immunity | Taxes and Duties reach 30% less of them, however much Control is spent; they feel more autonomous and safer | the others in the Region feel less safe, in proportion to the immune share of its people; unfairness follows the existing Fairness formula only |
| Skilled Labor permissions | names the trades they may work in. A closed trade gets no work from them; its people learn another trade at the ordinary speed | less output; the others in the trade earn more through the price |
| Skilled-labour duty (0-100%, of the goods the law names) | that share of the named goods their skilled trades make goes into the Government's stock, unpaid, before anything is sold | they lose the income |
| Corvée ("Corvee" on the screens; 0-100%, of the labour pools the law names) | that share of their labour in the named pools works unpaid: it pays for roads, depots and restored fortresses of the Region; where the law names a suzerain estate, that estate earns the money instead (Corvée pairs) | they earn nothing for that share, and Fairness grievance rises. No good is missing from the market because of it: they still pay for their own food, so they go hungry only when they run out of money (designer, 2026-12-28) |
| Road building (0-100%, 2026-12-28) | that share of their work, except soldiers', builds roads in their Region, unpaid, whether or not they have a suzerain. Forced labour comes first: both never take more than all their work | they earn nothing for that share, and Fairness grievance rises as with the Corvée |
| Hospitality (0-100%) | they feed an army of their own Country that stands in their Region: up to 30% of its needs, on the spot | they pay for it from their Wealth and resent it like a requisition |
| Loyalty oath (on or off; designer, 2026-12-28) | 15 points more voluntary compliance | every new grievance is 5% larger |

- **Fear and ambition (2026-12-28, proposed)**: a scenario may let the Levy and Hospitality make people feel less safe, and closed trades hurt their Excellence, each in proportion to its size. Off unless a scenario switches it on.
- Every Duty is delivered by `involuntary_compliance` and what is withheld in defiance (Duty compliance). Farming can not be closed, and soldiers belong to the Levy.
- Law entries may carry a list: `goods` on a Tariff exemption (absent = all goods), the open trades as the value of Skilled Labor permissions, `goods` on a Skilled-labour duty (absent = all that skilled trades make) and `pools` on a Corvée (absent = every pool but the army's). A longer or shorter list is a gain or a loss in proportion. The Prestige a Duty costs follows its size alone, not its list. A Corvée angers people by the part of their labour it names.

### Corvée pairs: suzerain and serfs (designer, 2026-12-30)
A Corvée law names the **suzerains**: the estates these people owe it to (peasants to the nobility, slaves to the overlords), one or several, and the state may be one of them (designer, 2026-12-30). It replaces the older rule by which every holder of a local court in the Region shared the gain.
- **Several suzerains share the work by their relative political Weight** (designer, 2026-12-30): each estate counts with the Weight of its suzerains in that Region, so more important estates get more. The state counts with the Weight of all people of the Region × how firmly its Control holds them (involuntary compliance) (**proposed**). Shares follow the Weights from turn to turn. An estate that is not in the Region is passed over; the others share its part (**proposed**).
- The state's share builds roads and depots and restores fortresses, as Corvée without a suzerain does. Each estate earns from its own share, and can pass Duties on only up to it: limit = its share × Corvée × that Duty.
- Suzerains of a cell = the cells of the named estates in the same Region; if some are of the cell's own Nation, only those (estate by estate). Inside an estate they share by population. No local court is needed, and a court alone brings nothing from Corvée; courts keep their other effects (tolls).
- Only the suzerains earn from this work and can pass Duties on to these people. A cell of the suzerain's own estate is nobody's serf.
- No suzerain named, only the state, or none of the named estates in the Region: they work for the Country (roads, depots, ruined fortresses).
- A law that does not name a suzerain keeps the one in force (**proposed**).
- Suzerains resent a law by the worth of the work it takes from them and welcome one that gives them more, on the scale of a tax (**proposed**).
- Cells of the same Nation and Region that owe Corvée to different suzerains do not converge.
- Older laws: the estate that held the local courts. A law for the whole Country looks at courts held in all of it first; where several estates hold courts, slaves go to the overlords, others to the nobility, then the clergy (**proposed**). Without courts nobody.

### Duties passed on (designer, 2026-12-28)
Suzerains ("nobles with Corvée") make their serfs fulfil their own Duties for them.
```
who:    a suzerain, and those of its serfs that have no serfs of their own (Corvée pairs, 2026-12-30)
which:  Skilled-labour duty, Corvée, Levy, Requisition, Road building; only if the other cells carry the same Duty
limit:  Corvée × the other cells' size of that Duty, of what they have
        (Corvée 50%, roads 60% for peasants, 100% for nobles: up to 30% of the peasants' labour builds the nobles' roads)
```
- The suzerain always uses it as far as it goes and does the rest himself. The Government gets the same amount; only who gives it changes. Several suzerains and several serf cells share in proportion.
- **Work** (Corvée, Road building) comes out of the forced labour these people owe the suzerain anyway: they work no more, and the suzerain earns nothing for that part. With 50% Corvée and 60% roads all their labour is already taken, so it could not come on top (**proposed**). Corvée passed on serves the public works.
- **Goods** (Skilled-labour duty, by worth; Requisition, the same good) come on top of the others' own share, never above all they have (**proposed**). They feel the requisition of what they really gave.
- **Levy**: one man for one man, on top of the others' own levy, from their own trained men (Army pools), so a Region never sends more than its levy (**proposed**). They fight as the troops they are, usually infantry in place of cavalry. They count toward the suzerain's levy while they serve, die as their own people, and go home when either is sent home.
- Without a suzerain or a common Duty nothing is passed on.

### Estate Mobility (bottom-up, gradual, individual/family-scale)
```
Eligibility: Prestige(destination) − Prestige(origin) ≤ max_coverable_gap
  (Government-set, per Estate-pair per direction)
Scalar (0-100%, per-cell): fraction of eligible population converted/turn
Effect: origin Opinion-toward-Government↑; destination Opinion-toward-
  Government↓ ("upstart" resentment) — both target Government, not each other
Permanence: PERMANENT once executed; revoking the Right blocks further
  conversion only, doesn't revert
```

### Duties checklist (universal, per-cell configurable)
Taxation rate (market + Wealth-stock, independently: a tax law may set one of the two and leave the other exactly as it is for everyone, also where groups pay different rates, designer 2026-12-29) · Levy obligation ·
Skilled-labour duty · Requisition (in-kind goods or labour pool; see below) · Corvée (duty) · Road building · Hospitality/billeting · Loyalty oath
· **Demotion Duty** (scalar, net-position-triggered (Wealth + claims − obligations) downward demotion,
shares Prestige-gap derivation with Estate Mobility but is an independent
checklist entry; coercive, real Control gain for Government, heavy/
permanent-feeling Opinion cost)

### Wealth flow (per Actor, per turn)
```
Skilled Labor → resources → Country market (tariffs/restrictions/privileges)
  → sold → cell buys back unsatisfied necessities → remainder → Wealth stock
```
Minting State-only unless granted. Wealth tax and market tax independent,
both may apply. Blocked goods stock as unsold surplus (no forced purchase).
**No anonymous debts (2026-11-02)**: debt exists only as identified obligation records with a named creditor (Economics, Credit). The Wealth stock itself never goes negative (as with the Ledger; confirmed 2026-11-02); `net_position = Wealth + claims − obligations owed` is derived, and a negative net position is Demotion Duty's trigger.

### Prestige (derived, recomputed/turn)
```
Prestige(Actor) = structural_baseline(Rights/Duties balance) + decaying_modifier_stack
```
Two channels: structural reform (Control-routed) and Character-driven standing action (post-alpha; distinct from Persuasion, which moves Opinion) that moves the modifier stack directly.
Current Prestige also raises the Superiority appetite (Non-material needs: delivery).

### Duty compliance
```
actual_duty_delivered = claimed_duty × involuntary_compliance(cell)
```
`involuntary_compliance` is produced by Administration's Control
Allocation (see `administration__kb.md`) — no fixed "Bureaucrats/Army/
Secret Police trio." Gates Rights-restriction enforcement and all Duty
extraction identically.

### Skilled-labour Duty — make vs. buy
**Built 2026-12-28**: the state's share is taken as goods, before the market (Effects of Rights and Duties).

| Channel | Cost | Control | Effect |
|---|---|---|---|
| Conscript via Duty | cheap/free | consumes | none direct |
| Purchase on market | money | none | tariffs partially claw back as tax |

### Requisition Duty (settled 2026-11-01)
**One Requisition (designer, 2026-12-28)**: one Duty, with **a share (0 to 100%) for each good** (designer, 2026-12-28; before, one share for all chosen goods). It takes goods by force, in war and in peace, into the Government's stock, for any purpose: armies, grants, sale. It is not only for the army.
- It takes from what the cells made this turn, as far as Control reaches. What workshops used up the same turn is gone and can not be taken. A good is counted once: in the stock or on the market.
- Armies eat from their Government's stock before they buy, in war and in peace, whatever way the goods came into it (**proposed**).
- **Requisitions add up** (designer, 2026-12-28), unlike the other Duties: for each good the shares of all laws that cover the cell are summed, up to all of it. 20% of Grain for the Country and 10% for one Region take 30% there. A narrower law can add to a wider one but not spare anybody from it: for that the wider law is changed.
- A law for a scope replaces the one for exactly the same scope only.
- Where one size is needed (Prestige, readouts) it is the largest share of any one good. Corvee x the summed share is what holders of a court may pass on (Duties passed on).
- Its weight for Vetoes is the worth of what it takes, like a tax (**proposed**).
- Older games and scenarios with separate requisitions per good load as this Duty: every good keeps its share, one entry per share.
```
scope ∈ (Nation, Estate, Region) cell | Estate | Nation | Region | Empire
        // coarser scopes = bulk shorthand across all covered cells
```
- **Enforcement**: via `involuntary_compliance` — Control commits additively
  per Control Allocation (`administration__kb.md`), so wide scope scales
  Control cost.
- Resolution: **pre-cascade** claim, ahead of the cell's
  Subsistence→Comfort→Luxury cascade; shortfall produces subsistence
  Grievance through normal channels. Taxation stays post-cascade.
- **Effects**: (a) the subject cell loses the goods for free (economic
  loss); (b) it bypasses the existing Prestige/market structure, disrupting
  structural ties — shortage propagates through the normal cascade and
  prices to the wider society, except where the good is abundant (no
  shortage, no propagation); (c) **two Opinion-toward-Government hits**: (i) a
  *direct* hit on every requisition, abundant goods included — perceived as
  theft; scaled by how essential the good is (subsistence above luxury),
  softened by crisis acceptance but never to zero; it can be offset by
  follow-up benefits (compensation, investment, privileges) that raise
  loyalty — this simulates "we shared in your time of need and expect reward
  later" without any debt stock; (ii) a *structural* hit through the
  alignment channel: requisition is an Extraction act, so Investment-leaning
  (free-capitalism) cells feel it as breaking their expectation of
  government investment, while Extraction-leaning cells comply more easily.
  Hit sizes: numbers pass.
- **Alpha shape of the direct hit (settled 2026-11-15)**: what the cell feels is **what was taken**, so a requisition that delivered nothing (Control too weak to enforce it) is no hit. Size = a coefficient × **burden**, where burden is the share of the cell's own market output (valued at base value) that was taken: `burden = value taken ÷ (value the cell still sells + value taken)`. It lands as a decaying modifier on Opinion-toward-Government, at full strength when it lands, and is offset only by the ordinary decay and by later benefits (no debt stock). The shape reads delivered goods, not the claim: the claim that went unmet shows up as defiance, not as a second hit. **Not yet in the shape (open)**: weighting by how essential the good is (subsistence above luxury) and softening by crisis acceptance. The *structural* hit is not a separate stock (settled 2026-11-16): a requisition is a public act with a direction on the Extraction↔Investment axis — raising the take is Extraction, lowering or lifting it is Investment — so it enters the Government's action record and reaches each cell through the Opinion-alignment channel (Cell Preferences & Propaganda). The coefficient: numbers pass.
- Absent a Requisition Duty the Government competes as an ordinary market
  buyer (Ledger Wealth, tariffs, throughput, prices). Planned-economy and
  exploitation play use this plus Administration's planning-posture dial;
  nothing is special-cased.

### Credit default consequences (settled 2026-11-15)
```
default: an obligation's arrears pass the arrears limit (Economics, Credit) → the record is removed
creditor cell takes two decaying modifiers:
  Opinion-toward-Government hit   = coefficient × loss_share      // the law that should make debts good has failed
  Fairness grievance modifier      = coefficient × loss_share      // feeds the Fairness bucket like an entitlement loss
loss_share = principal ÷ (creditor Wealth + principal)           // share of what the creditor held before the loan, never above 1
```
- The creditor loses its claim with the removed record; the two hits are the cost beyond it ("Opinion/Grievance", Economics, Credit; the same cost as Debt forgiveness has for creditor Estates).
- The debtor takes **no additional Opinion hit** here: its cost is the fall in its net position (Demotion Duty's trigger, Wealth flow).
- Both modifiers decay like the other Opinion modifiers; neither becomes a stored currency. Coefficients: numbers pass.
- A default across Countries has no collection mechanism; the creditor Country's remedy is a Rights-tier CB (Diplomacy) — the cell hits above apply regardless.

### Subinfeudation
Actor A holds Local Jurisdiction over B:
```
A provides Control to enforce B's Duty-compliance — free, no Opinion cost
A receives proportional share of B's labour-duty output (Corvée goes to the suzerain the law names: Corvée pairs, 2026-12-30)
```
A also collects estate-tariffs on trade-zone edges transiting its territory.

### Grouping / Faction computation (Question-time only, never persisted)
```
per (Estate, Question): default all-Nations-merge; fractures into
  Nation-specific sub-factions if Opinion(Estate, NationPair) crosses
  fracture_threshold on this Question's conflict axis
  sub-faction Weight = proportional split of parent Weight (+ external
  bonuses layered after)
per Nation, per Question: Estate-cells of that Nation with sufficiently
  aligned stance form a cross-Estate bloc (e.g. Vantirian Nobility +
  Peasants, Clergy excluded); the bloc counts as the FULL Nation only when
  every Estate-cell of the Nation (four at alpha) shares the same goal
```
A given Estate may be merged on one Question and fractured on another,
same turn. Estate Convergence changes the underlying cell set feeding this
computation, not the computation itself.

**Stance and agency (2026-11-01).** A faction's stance on a Question =
material self-interest × alignment of the cell's Preference vector with the
axes the issue loads on (same stance-times-modifier skeleton as
Administration/Diplomacy/War). Factions are **issue-scoped** — every issue
has its own faction set (nobles of two Nations may ally on serfdom and be
rivals on national autonomy) — and live as long as their Question lives
(`grievance > compliance`), independent of Administration's active slate.
Factions are **active**: while their Question stays unaddressed they
escalate on the existing ladder (petition → Duty-withholding → revolt/
secession-adjacent behavior → Estate-forced Convergence), the cells choosing the rung. Shape stays derived, never persisted.
**Bloc coordination (settled 2026-11-01)**: forming/maintaining a bloc costs
Coordination spent by the relevant Nation×Estate cells themselves, never by
the Government; cheaper for small concentrated groups, costlier for large
diffuse ones. A cell's Coordination capacity must be derived from existing
attributes: awareness inputs, Council/Petition Rights and organizing pools
(settled 2026-11-01; weights in the numbers pass). Faction attention: cells
allocate finite Coordination across live Questions by severity (a mirror of
the Government's active slate), so a bloc absorbed in a severe Question has
little left for a lesser one.
**Faction action set (settled 2026-11-01)**: petition; strike / Duty-withholding;
tax refusal; hoarding; armed retinue / revolt (handed off to War,
`war__kb.md`); appeal to a foreign kin-state
(CB-generating, `countries__kb.md` Rule 8); seek international recognition (any foreign
Country; the rebels' route when the goal is independence or the Government will not
meet requirements — `countries__kb.md`); counter-propaganda (pool-gated).
Availability (settled 2026-11-03): permitted-by-default (no law forbids; Government silence = allowed), granted (needs a Right), or defiance (no Right needed, effect scaled down by involuntary_compliance) — see `actions__kb.md`, Cell actions. A cell with no available action only accumulates grievance and migrates. Rung ordering: numbers pass.
**Settled 2026-11-02**: momentum/hysteresis so factions don't flicker
(see Faction escalation state below). **Open**: the alignment threshold that defines "sufficiently
aligned" for cross-Estate/cross-Nation blocs (partial coalitions settled
2026-11-01, replacing strict unanimity).
**The faction that raised a Question, for debates (settled 2026-11-22)**: the cells of the Country that hold a live Question on the same issue. Its **scope** — one Region, several Regions, or cells from more than half of the Country's Regions — fixes the length and the assembly of the Question's debate (`administration__kb.md`, Assembly Queue).

**The Question belongs to the faction (designer, 2026-12-23).** No Question is ever shown or handled for an individual cell: there is **one Question per (Country, issue)**, raised by the faction of all the Country's cells whose grievance on that issue exceeds their compliance; a faction may have a single member. It is named by the issue and its **top three contributing cells** (+N for the rest); contribution = gap × Weight (× the Petition multiplier). The cell stays the unit of grievance, compliance, escalation momentum and the grievance modifiers.
**Proposed (awaiting OK)**: tier = the most severe member's; priority = Σ member contributions; a petitioning member makes the handling `debated`; a debate that ended (decided or expired) can be **opened again after 5 turns**, because a faction of many cells may never stop being live. Alignment blocs and Nation fracture (above) do not split a Question.

### Faction escalation state (settled 2026-11-02)
```
momentum(cell, need) = decaying accumulation of max(0, grievance − compliance)
rung(cell, need)     = banded function of momentum, with distinct enter/exit
                       thresholds (hysteresis)
```
- Cached and always re-derivable from event history; never spendable (cross-module caching principle). Carried per (cell, need), **not** on a faction — factions stay derived and unpersisted.
- **Asymmetric**: momentum rises fast, decays slowly.
- **Existential shocks can skip rungs** (existential buckets already accumulate fast).
- **Bloc**: acts at the Weight-aggregated momentum of its members; cells below the bloc's rung do not participate (partial participation, consistent with partial coalitions). Joining/leaving a bloc uses the same banded thresholds.
- **Attention**: finite Coordination affects rise, not decay — a bloc absorbed in a severe Question cannot climb on a lesser one, but its lesser momentum persists.
- **Repression does not erase grievance**: Control can lapse a Question while the grievance bucket persists; if Control weakens the faction re-climbs quickly. Momentum decays while the Question is lapsed.
- **Which action at a rung**: the cell chooses among the actions it is able to take, by self-interest.
- Thresholds, band widths, rung ordering, decay rates: numbers pass.
- **A discussed Question does not rise (settled 2026-11-19/20; the slate and the debate are `administration__kb.md`, Question Active Slate and Assembly Queue)**: while the Government discusses the Question (it is debated, or routine and in standing administration, or the debate is extended) the **rise** of its momentum is frozen — the decay is not. A Question on the slate that its assembly gave no slot (it waits) is not discussed and keeps rising. When the debate ends and the Question is still live (nothing solved it in a way the involved actors accept) the rise resumes, and the cells of the faction that raised it take a **minor decaying Fairness modifier** once; the Question is not discussed again until it has stopped being live. A Question that is solved (compliance back above the grievance) or has faded stops being live, with no modifier.

### Compliance (per Actor cell, per need)
```
compliance(cell, need) = voluntary_compliance(cell) + involuntary_compliance(cell)
voluntary_compliance(cell)   = f(Opinion-toward-Government(cell))
involuntary_compliance(cell) = Control allocated to cell (Administration)
```
**Persuasion** raises `voluntary_compliance` (Opinion-toward-Government's
modifier stack) — applied standing/proactive or Question-time. Never
touches `involuntary_compliance`.
**Alpha shape of Question-time Persuasion (2026-11-22; confirmed 2026-11-24)**: the Government Event `persuade {Question, amount}` pays from the Ledger a cost proportional to the amount and to the population of the faction that raised the Question, and adds a decaying positive modifier of that amount to Opinion-toward-Government on every cell of that faction; it needs the Question to be discussed. It is a benefit of the "joy" kind (Government benefits) and counts as a **concession** in the debate (Question handling). It is not an answer to vote on (`administration__kb.md`, Resolution by decision). Standing/proactive Persuasion is not in the shape yet.

**2026-12-26:** only the *administration* share of Control feeds compliance; the *order* share fills internal Security (`administration__kb.md`, Control Allocation).

### Pressure and Question queue
```
Pressure(Country) = Σ over actors [grievance_bucket_severity × Population × Weight]
   // (confirmed 2026-12-23) severity of an actor = sum of its grievance buckets over all needs, covered or not.
   // Readout only; beside it, mean severity = Pressure / Σ (Population × Weight), comparable between Countries
Question raised by a faction, one per (Country, need), once for any member cell:
  grievance_bucket_severity(need) > compliance(cell, need)
queue_priority = f(severity [existential > secondary], Weight) × Petition_multiplier
unaddressed existential Questions escalate → drastic action (Duty-shirking,
  revolt eligibility, secession-adjacent behavior, Estate-forced Convergence)
```
"Covering" a Question means raising `compliance` back above the Grievance
bucket via Question-time Persuasion and/or Control reallocation.

Questions exist whenever the trigger holds, **independent of the
Administration active slate** (the slate is the Government's attention
only — `administration__kb.md`). Off-slate Questions keep accumulating and
their factions may escalate. Observation — the Government's committed awareness of a
Region/cell — governs visibility of off-slate escalation: it is visible
where Observation is committed (settled 2026-11-01).

**Minor issues and slipping acts past attention (2026-11-01).** Aside from
big debates the Government can fix minor (routine-severity) issues on its
own, without a slate slot or coalition debate (routine tier
handled by standing administration; cost open). Because bloc attention is
finite (Bloc coordination, above), a medium-importance act can pass while
the relevant blocs are absorbed in a more severe Question. Where
institutions are developed this is blocked by the Rights checklist: a
Council/Parliament seat or Veto covering the act's domain forces approval
regardless of attention. **Veto strength is not a separate parameter (settled 2026-11-02)**: it is defined by the cell's privileges — the Rights it holds (Veto domain, Council seat, Petition) together with its existing Weight/Control/Pressure state. Nobles holding a Veto can block; a cell with consultation-type rights only, or none (e.g. peasants in a strongly feudal state), can be almost freely ignored, the Government paying only the existing Outcome Asymmetry costs. "Developed institutions" is a Rights
configuration, not a Country type (derived; no new flag).

**Requests — people who comply and want a better life (designer 2026-12-27).** A grievance above compliance raises a Question. A grievance **under** compliance can raise a **Request**: these people do not contest the order of things, they ask for an improvement. (Not the Petition Right, which is a claim to be heard on a Question.)
```
Request, one per (Country, need) without a live Question on that need:
  request.min <= grievance_bucket_severity(need) <= compliance(cell, need)      // request.min = 0.1, placeholder
```
- A Request has no momentum and no rung: it never escalates. Ignored, refused or debated to no result, it leaves **no grievance**.
- When any group's grievance on the need passes its compliance, the need is a Question and the Request is gone; one matter is never both.
- **Name in the game: Petitions** (designer 2026-12-28). The kb and the code keep the word Request, because *Petition* is also a Right: that Right brings its holders' Questions to the agenda sooner, while anybody who complies may petition. The screens write "Petition Right" where both could be meant.
- When it may be debated: `administration__kb.md`, Question Active Slate. An AI Government does not take up Requests yet.
- **Demobilization as a demand (designer 2026-12-27).** The estates may ask to send the **levy** home, in two cases:
  1. **Peace without a threat**: a Request of its own (`country|demobilization|request`), raised by the groups with at least 1% of their people levied and under arms (`demob.min`, **proposed**); its size is that share. A Country is felt as a **threat** when it is at war with ours (rebels included), holds a CB against us, or either side thinks badly of the other (Reputational Leverage at or below `demob.threat` −0.3, **proposed**; the level at which Relations reads *wary*). A partner bound by treaty not to attack is no threat. All estates see the same threats **(proposed)**.
  2. **Unmet needs**: in a debate on a material need, on fairness or on security, also in war, when the army weighs on the raisers: their own men serve, or the levy uses up goods they lack. It is then one of the wanted measures, for their Region if they share one, else for the whole Country.
  - Going home counts as a relief for every group whose men return. Standing units stay. The AI sends its levy home by its own rule (`ai_war__kb.md`, Rule 10).

**Usual demands — what people ask for first (designer 2026-12-28; the lists are proposed).** Each kind of issue has a ranked list of usual demands. They are what "Wanted by the estates" offers in a debate, first the most usual.

| Issue | Usual demands, the most usual first |
|---|---|
| Subsistence | the missing goods for 5 turns; lower taxes; a subsidy on the missing good; lighter Requisition; lighter Corvee; use of the market |
| Comfort | lower taxes; a subsidy on the missing good; no external tariff on it; lighter Requisition; use of the market |
| Luxury | no external tariff on the missing goods; lower taxes; Trade abroad; Freedom from tariffs |
| Identity / Autonomy | respect for their language and customs (a titular Nation: money for its culture); the National autonomy they demanded; Assembly seats, with the Assembly; own local courts; becoming a titular Nation; Freedom to marry |
| Fairness | lower taxes; lighter Corvee; lighter Road building; lighter Requisition; smaller levy; Petition Right |
| Security | less housing of troops; smaller levy; Immunity from courts; a larger Retinue |
| Excellence | access to all skilled trades; less skilled work for the state; easier moving between Estates |
| Purpose / Meaning | the same three as Excellence |
| Solidarity | Freedom to move; Freedom to marry; lighter Corvee; no Oath of loyalty |
| Faith / Cosmology | respect for their customs; Immunity from courts; no Oath of loyalty |
| Superiority | becoming a titular Nation; Immunity from courts; a larger Retinue; Freedom from tariffs |
| Pleasure | no external tariff on the missing goods; Freedom from tariffs; less housing of troops |
| Claim to an Assembly | the Assembly |
| Assembly seats, Council seats (a body nobody sits in) | the seat |
| Demobilization | sending the levy home |

- A demand is made only where it still gives the raisers something: nobody asks for a Right they hold. "Lighter" = half of today's, and never more than anyone else in the same scope bears today.
- Sending the levy home stays the last usual demand of any issue the army weighs on (see Requests above).
- **Free choice only after that**: if all the usual demands together would not settle the issue, the raisers also ask for the two other Rights or lighter Duties that would give them most, for example a Council seat. Never for a Veto. The Claim to an Assembly, the Requests for seats and Demobilization ask for nothing else.
- **Would it settle the issue?** With the demands in force, at least half of the raisers' Weight would come to rest at a grievance their compliance covers (for a Request: at one too small to raise a Request). Laws are judged by what they change in the need; hits that fade by themselves are left out. For material needs the goods the Government holds and the tax they keep count. What the game cannot foresee, such as a subsidy's effect on supply, counts as no help.

### Question handling — consultation and petition (2026-11-09, proposed: modifiers land on the Fairness bucket)
```
handling ∈ ignored | consulted | debated
petition      (cells holding the Petition Right): the Question carries a standing claim to be heard
  refuse to debate                                  -> large Fairness modifier, slow decay
  debate, then refuse without concessions of
  comparable weight                                  -> moderate Fairness modifier, decays
  concede comparable weight (benefit; a Right counts) -> no modifier
consultation  (cells WITHOUT Petition, but an existential need): Government-opened hearing;
  free of refusal penalty; ignoring costs only the existing Outcome Asymmetry
```
Debating spends the Government's slate attention (Administration). Both modifiers decay like entitlement loss and never become a stored currency. "Comparable weight" uses the same size measure as `entitlement_loss_size` (defined 2026-11-24, Entitlement loss). Sizes and decay: numbers pass. **(The heading keeps its 2026-11-09 wording because a heading is an address; the shape below is confirmed.)**

**Alpha shape (2026-11-22; the faction scope rule is the designer's; the rest **confirmed 2026-11-24**)**
- **handling is derived**, never stored: `debated` while the Question is discussed (a debate is open or extended) and its cell holds the Petition Right; `consulted` while it is discussed and the cell does not; `ignored` otherwise (not on the slate, waiting for a slot, or its debate ended).
- **The length of a debate follows the scope of the faction that raised the Question (designer, 2026-11-22)**: the faction = the cells of the Country with a live Question on the same issue. All its cells in one Region → 1 turn, debated in that Region's assembly; cells from several Regions → 3 turns; cells from more than half of the Country's Regions → 5 turns (a country-wide Question); the last two are debated in the Country's assembly (`administration__kb.md`).
- **Petition, refused to be heard**: a Question of a petitioning cell that is live and not discussed for `petition.grace` turns takes a **large, slowly decaying** Fairness modifier on that cell, **once**. Being discussed before the grace runs out clears the clock.
- **Petition, debated and refused**: a debate that ends unresolved leaves the expired-debate modifier (Faction escalation state); on a petitioning cell it is multiplied (`petition.expiryMult`: **moderate** instead of minor), on the others it stays minor.
- **Conceding comparable weight**: Persuasion during the debate counts as a concession; once the concession of a debate reaches `petition.comparable` (Opinion units) its expiry leaves **no** modifier at all, petitioning or not.
- **A Right as a concession (confirmed 2026-11-24)**: a Right granted during a debate also counts. Any Government act executed while the Question is discussed (a `reformRightsDuties` bundle, or an answer adopted by the holders, `administration__kb.md`) adds to the debate's concession `concession.rightK × mean over the cells of the faction of entitlement_gain_size` (Entitlement loss, size measure). **Proposed**: only the gain to the faction's own cells counts; the conversion key `concession.rightK` puts it in the unit of Persuasion's `amount` (Opinion units, numbers pass); a loss the act imposes on the faction is not subtracted.
- **Consultation** carries no refusal penalty: a cell without Petition has no refusal clock.
- **Early resolution of a debate (designer 2026-11-24)** is the decision rule in `administration__kb.md` (Assembly Queue, Resolution by decision): more than half of the voting Weight (two thirds against a weak Veto) in favour of the Government's answer and no refusing holder of a strong Veto. An answer adopted that way ends the debate **resolved**: no expiry modifier, whatever the concession. Persuasion alone does not end a debate (it is applied at once and gives nothing to vote on).

### Government Portrait (Country-level root trait bundle)
```
Portrait(Country) = { axis: {baseline, modifier_stack} }, value ∈ [-1, +1]
```
Baseline: for AI-run Countries derived from the Government's amalgam (settled 2026-11-03); otherwise world-gen assigned; changes only on succession-type triggers
(exact list open, pending Characters). Modifier stack: decaying, fed by
REINFORCEMENT events (policy aligned to a pole + success → nudge toward
that pole; failure → nudge opposite), magnitude scaled by stakes (the Alpha shape below).

| Axis | Pole A | Pole B |
|---|---|---|
| Extraction ↔ Investment | Duty-enforcement/Levy/Demotion default | Builders/Teaching/Incentive default |
| Homogenizing ↔ Pluralist | privilege-widening/suppression | accommodation/Rights-parity |
| Fervor ↔ Secular | Theurgy/Culture spend, religious-Veto assertiveness | low doctrinal weight |
| Ruthlessness ↔ Restraint | CB-overreach/Veto-break tolerance | conservative treaty compliance |
| Conservatism ↔ Reformism | status-quo default | reform/Convergence-seeking default |

Read (not written) by Administration by design — no automatic feedback
loop from sustained Control/Persuasion use (open to revisiting).

**Alpha shape (2026-11-16, settled)**: stored per Country and axis as `{baseline?, modifier_stack}`. A missing baseline reads as the Country's amalgam (so an AI-run Country's Portrait follows its cells; a worldgen-assigned baseline overrides it). Value = clamp(baseline + stack, −1, +1). **Reinforcement trigger = Government actions/behaviour**: every executed Government act, public or covert, pushes a decaying entry of fixed size onto the Portrait stack toward the pole the act acts on (direction as for the action record, Cell Preferences & Propaganda); the fixed step is the immediate push. **Outcome term (2026-12-19, proposed — awaiting OK; numbers are placeholders)**: each Government act is judged `portrait.lag` turns (3) after it was made, by what happened to the people it touched: the change in their population-weighted mean satisfaction (the three need tiers; every cell of the Country when the act names none) since the act was logged. A rise of `portrait.outcomeMin` (0.02) or more is a **success** and nudges the Portrait a second step toward the pole the act acted on; a fall of that size is a **failure** and nudges it the other way; a smaller change does nothing. Size = `portrait.reinforce` × stakes × min(1, |change| / `portrait.outcomeFull` (0.1)), where stakes = `portrait.stakesMin` (0.25) + (1 − `portrait.stakesMin`) × the touched cells' share of the Country's people (an act on one village weighs little, a Country-wide act in full). An act is judged once; acts without a direction on the axes or without cells to read are never judged. The Portrait is still only read, never fed back by Administration. The Portrait is what AI behaviour reads; what subjects see is the action record, never the Portrait itself.

**Revision (2026-11-01):** AI-run Countries — the Portrait drives default
behaviour. Player-run Countries — the Portrait does not constrain; the
Country's action record (Rights/Duties configuration, requisitions,
repression, decisions) is derived and is what subjects see (gated by
awareness) and what other Countries see. The Portrait axes double as the
vocabulary for cell Preference vectors (below). Overlap with the regime
choice (accommodate ↔ exploit) is intentional: Extraction↔Investment and
Homogenizing↔Pluralist are positions on it.

### Cell Preferences & Propaganda (settled shape 2026-11-01; mechanics partly proposed)
```
pref(cell, axis) = { baseline, modifier_stack } ∈ [-1,+1]
// sign (settled 2026-12-11): + = Pole A on every axis, for preferences, Portraits and act loads alike
  over the Government Portrait axes — same baseline + decaying-modifier
  shape as Prestige and Portrait. Baseline generated at worldgen, outside
  player control (generation rule settled: seeded from Estate profile + Nation
  traits plus noise; exact world-view values are set in the numbers pass).

Opinion-toward-Government driver:
  performance (needs met / compliance)
  + alignment = −distance(effective_pref(cell), observed_portrait(cell))
  observed_portrait(cell) = Country's action record filtered by awareness
```
Cells love the Government both when it does a good job and when it acts
according to their ideals.

**Alpha shape of the alignment channel (2026-11-16, settled; the designer confirmed that an aligned cell also gains, and that direction matters)**:
```
record(Country, axis)         = Σ over public Government acts in the Decision Log of
                                load(act, axis) × (1 − opinion.modDecay)^age
load(act, axis) = ±1: the act's realized direction on the axis when its action type declares one
                  (a tax rise or a bigger requisition = Extraction (+1); a tax cut or a smaller or lifted requisition = Investment (−1)),
                  else the action type's static signed load
observed_portrait(cell, axis) = awareness(cell) × record / (1 + |record|)         // in (−1,+1); covert acts are invisible to cells
match(cell, axis)             = 1 − |effective_pref − observed_portrait|          // +1: the Government sits at the cell's ideal; 0: half an axis away; −1: opposite poles
alignment(cell)               = Σ over axes of |observed_portrait| × ( opinion.alignGain × match if match > 0, else match )
Opinion-toward-Government     = performance + opinion.align × alignment + Σ modifier stack
```
- The record is the Country's own Government acts only (cell acts are not the Government's record). The load of an act is derived on read from the Decision Log, never stored as an aggregate.
- Each axis term is weighted by how visible the Government's lean on it is (`|observed_portrait|`), so a silent record has no effect and a cell's strong preferences alone never cost the Government anything.
- **An aligned cell gains, a misaligned cell loses**: the gain is a minor-to-moderate modifier that grows with how well the Government's visible behaviour matches the cell's ideal image of it (`opinion.alignGain` < 1 keeps it smaller than the loss of equal mismatch); the loss grows with how far the match falls below 0.
- A standing law is not renewed: an act counts when taken and fades with age (settled for alpha; the designer accepts the fade).
- The structural requisition hit (Requisition Duty (ii)) is this channel; tax laws and requisitions are public acts with a direction, so Investment-leaning cells lose more than Extraction-leaning ones when the take rises, and gain when it falls.
- **Open**: the coefficients `opinion.align` and `opinion.alignGain` and the record's memory rate (it reuses `opinion.modDecay`): numbers pass.

- **Propaganda** = directing Culture / Printed Goods / Teaching pool output
  to push a target cell's preference (directed use of that output,
  zero-sum with its ordinary use). Non-Government actors (Church, nobles,
  factions, foreign powers) draw only on these pools; the Government's
  propaganda draws on Administration's Coordination pool instead (it
  competes with the active slate and other Coordination uses).
  Capability is **gated by those pools,
  not by a tech unlock** — a medieval Church can do it; later tech eras are
  intended to amplify it greatly (post-alpha, not designed). Preferences
  can be changed and even reversed.
- Propaganda is fast and writes the decaying modifier stack
  (needs sustained spend); Education via Teaching is slow and moves the
  baseline (durable). The message pushed is the producer's own ideal point;
  for the Government it is its current observed Portrait (justification).
  Church, nobles, factions and foreign powers each push their own
  positions → competing propaganda. Reversal needs a modifier range able to
  cross the baseline sign; cost ∝ distance moved.
- **Persuasion is separate**: moves Opinion directly (how much they like
  the Government now); propaganda moves preference (what they want from it).
- **Orientation ≠ awareness**: abundant printed goods raise capacity, not
  alignment — what is written decides. Orientation traces to the provenance
  of Culture/Teaching/Print production (which cell produced it, who funded
  or censored it) and lands in existing stocks (Preference vector, Opinion,
  Faith/Cosmology, Identity) — no free-floating "liberalism" value.
  Institutions that cultivate or censor are candidate Rights-checklist
  entries (open-ended per Rule 6).
**Settled**: the five Portrait axes are kept as the preference vocabulary
for alpha (revisit after the pacing pass; Ruthlessness↔Restraint is mostly
foreign-policy and Fervor↔Secular overlaps the open Faith/Cosmology bucket).
**Open**: resistance to propaganda (Faith/Identity, awareness).

## Rules
1. No derived value (Prestige, Weight, Pressure, faction shape, Opinion, Foreign Standing) is stored as a free number — always recomputable.
2. Faction/bloc shape is never persisted; recomputed at Question-time (factions are nonetheless active — Rule 21).
3. Existential/secondary status is a function of actor+need, not a fixed list (but resolves existential-everywhere for Identity/Autonomy/Solidarity).
4. Duty compliance scales with Control; never a unilateral actor choice.
5. Rights/Duties categories are universal; an Estate's identity is its checklist configuration + label, not a hardcoded type ("recostuming" is a legitimate reform).
6. Subsection categories (Veto, etc.) are open-ended.
7. Estate Labor Profile is a target only; actual distribution moves via Teaching at its normal slow rate.
8. Estate Labor Profile and Duties checklist are independent axes.
9. Changing Profile always costs something real (Grievance spike or sustained incentive spend) — never free.
10. Estate Labor Profile is per-cell, never shared across a Nation's same-Estate cells.
11. **Outcome Asymmetry**: ruler-initiated vs. actor-forced escalation must differ only via existing timing/Weight/Control/Pressure state — never a bespoke penalty/bonus.
12. Estate Mobility and Demotion Duty share the Prestige-gap derivation but are independent checklist entries: for Demotion, net position is the trigger and the Prestige gap decides the destination cell.
13. Government Portrait axes are root causal traits (feed policy defaults); outcomes feed back via the same decaying-modifier channel as Prestige/Sympathy — both directions must trace to real events.
14. A Question spawns per (Country, need), raised by the faction of the cells whose Grievance severity exceeds `compliance(cell, need)`; it is never a single cell's in its own name (2026-12-23).
15. The Ledger is a stock, never negative, not an Actor — it has no will, spawns no Questions, and holds no Grievance/Opinion/Prestige of its own.
16. Debt forgiveness via the Ledger costs the creditor Estate(s) Opinion/Grievance, not Ledger Wealth — nothing is actually paid out.
17. An action only draws on the Ledger when it spends no other Actor's resources; any action touching another Actor's Wealth/Labor/goods is an ordinary Control/Duty/Rights interaction, not a Ledger action.
18. **Fairness** is a Grievance bucket fed by the derived gap `contribution_share − entitlement_share` (normalized shares, never stored).
19. Entitlement loss is a decaying modifier on Fairness; acceptance is judged from the faction's own exposure — Government framing alone never raises it. The size of a loss (and of a gain) is the impact of the act on the cell, one measure for both (2026-11-24).
20. Awareness is derived and gates attribution only; discontent follows causal provenance × awareness; intent is never modeled.
21. Factions are issue-scoped, derived, never persisted, and active (they escalate on their own); lifetime = their Question's.
22. Questions exist independent of Administration's active slate; the slate is the Government's attention only.
23. The Government has material needs only; unmet upkeep degrades C/C/O proportionally (cut order set by the player's standing spending priority) and never spawns Questions.
24. A Requisition Duty may be scoped to a cell, Estate, Nation, Region or Empire; absent it the Government competes under ordinary market rules. Requisition resolves pre-cascade, in war and in peace, into the Government's stock; a share for each good, and the shares of several laws add up to at most all of a good.
25. Cell preference = baseline + decaying modifier over the Portrait axes; propaganda capability is pool-gated (Culture/Print/Teaching for Estates and other actors; Administration's Coordination for the Government); preferences can be reversed.
26. Portrait drives AI behaviour; for a player Country only the observable action record exists.
27. Bloc formation costs Coordination spent by the relevant Nation×Estate cells, never by the Government; cheaper for small concentrated groups.
28. Spending beyond the Ledger balance is possible only via Borrowing; spending priority is a standing dial re-resolved every turn, with a reserve floor protecting the balance from discretionary spending.
29. Faction escalation is cached momentum per (cell, need) with banded hysteresis — never stored on a faction; repression lapses the Question but does not erase grievance.
30. Rights/Duties, Requisition and Control share one scope filter; Control and Requisition stack additively, Rights and the other Duties resolve by the scope ladder (narrowest first; a Precedence flag may reverse it per entry).
31. Convergence, Mobility and Demotion resolve per (Nation, Region) cell pair; Convergence rarity must emerge from the cost of closing the Rights/Duties gap, never from a flag.
32. No anonymous debts: every debt is an obligation record with a named creditor; lending is a permission (default allowed), not an action.
33. Cells are actors; a faction is a derived grouping, never an actor (2026-11-03).
34. The Government is not a will: an AI Government's values are the amalgam of the most powerful cells' preferences; Government-to-Government standing is derived from the same weights.
35. Laws are set per administrative Region; the scope ladder fixes precedence; a Precedence flag may reverse it per entry (2026-11-09).
36. Estate-wide and Empire-wide laws exist only when technology enables them (2026-11-09).
37. Refusing a petition to be heard is penalized; refusing after a debate without comparable concessions is penalized less; consultation carries no refusal penalty (2026-11-09; alpha shape confirmed 2026-11-24).
38. A Question's momentum does not rise while it is discussed (debated, in standing administration, or extended), and does rise while it waits or is ignored; an unresolved debate leaves a minor decaying Fairness modifier once on the faction that raised it (2026-11-19/20).
39. The length and the assembly of a debate follow the scope of the faction that raised the Question: one Region 1 turn, several Regions 3, more than half of the Country's Regions 5 (2026-11-22).
40. Question-time Persuasion is a Ledger-paid decaying Opinion benefit to the faction, and a concession in the debate; a Right granted during the debate is a concession too, sized by `entitlement_gain_size` (2026-11-22, confirmed 2026-11-24).
41. A need is the topic; Shortage, Defence and Claim are derived attitudes; severity is the largest, never the sum (2026-12-26).
42. War, tariffs and autonomy are measures or ordinary debates, never needs of their own (2026-12-26).
43. Security takes the worse of internal order and external safety (2026-12-26).
44. Excellence is the mastery and strength of the country; Superiority is standing above others, inward and outward (2026-12-26).
45. Superiority appetite follows current Prestige; no Prestige is remembered and no "humiliate" action exists (2026-12-26).
46. Control is split by the player between order (fills Security) and administration (compliance) (2026-12-26).

**Government actions on cells — alpha forms (2026-12-14, numbers delegated; placeholders)**
- **Direct intervention** (grant): Ledger to the cells of a scope (shared scope syntax; one cell or a Region included) by population; Opinion up to +0.2, scaled by the gift against income.
- **Debt forgiveness**: voids the obligations owed by the cells of a scope; each creditor cell loses up to 0.3 Opinion, scaled by what it lost.
- **Structural reform**: moves a share of the Labor Profile of a Nation's cells (optionally one Estate) to a pool at once; the fairness Grievance rises by 0.5 × the share moved. `administration` Veto.
- **Incentive** (also the Restructuring route): Ledger spent among those cells moves their Profile by amount / population, at most 0.1 per order, without Grievance.
- **Awareness**: Printed Goods consumption adds up to 0.1, read from the luxury tier's satisfaction.

**Further alpha forms (2026-12-14, numbers delegated; placeholders)**
- **Strike / Duty-withholding**: a defiance commitment for a cell that owes a Levy or Requisition; the withheld share is not delivered and half of it idles the cell's labour.
- **Standing Persuasion**: a Government dial spending a fixed Ledger amount each turn for a small, decaying rise in Opinion, on one Estate or everyone.

## Cross-references
- **World Map** — Region (administrative Region, stored partition, 2026-11-09) is the geographic-clustering source for Actor-cell resolution; fracture/merger/reorganization triggers proportional stock-split and sum (Rule above); Nations' population data is the divisor. `urbanization_rate` is an awareness input (2026-11-01).
- **Economics** — Skilled Labor pool/Duty vocabulary; Estate Labor Profile reads it as ground truth; land ownership is a per-cell Land Right (Economics, 2026-11-01); Local Jurisdiction enables estate-tariffs. Supplies the contribution valuation (Fairness), pre-cascade Requisition resolution, and the Culture/Print/Teaching pools propaganda draws on. Ledger inflows read Economics' Taxation, State tariffs and minting (2026-11-02).
- **Administration** — produces and targets Control/Coordination/Observation (Control Allocation lives there); gates Rights-enforcement and Duty-compliance. Active slate = Government attention only; Control Allocation enforces Requisition scope; unmet Government upkeep degrades C/C/O proportionally; leaderless defection rule (2026-11-02); debating a petitioned Question spends slate attention (2026-11-09). **The slate, the assembly queue, the debate and its extension (`extendDebates`) are `administration__kb.md` (2026-11-19/22)**; so is the decision rule that ends a debate early (2026-11-24); this file owns what they do to momentum, to the faction's Fairness bucket and to Opinion.
- **Nations** — Nation tag on every actor; per-Country Sympathy feeds Foreign Standing; titular status survives dependency unless the culture/language axis is ceded. The Preference vector over Portrait axes is the first instance of the open political trait/mentality vocabulary; Reaction Temperament stays magnitude-only.
- **Countries** — "Empire"="Country"; the Government Triangle is retired (an analogy, not a game rule) and Institutional↔Personalistic is a derived readout, not an input. Supporting another Country's Nation secession bid is CB-generating (bridges to War's escalation pathway).
- **Diplomacy** — Foreign Standing is a direct input; Questions feed Diplomacy's execution layer. Foreign propaganda writes into cell Preference modifier stacks (Covert Faction Influence re-verified 2026-11-01); Observation vs. the sender's Espionage projection decides detection (2026-11-02).
- **Characters** — Character-driven standing actions (post-alpha) move Prestige's modifier stack; the alpha Persuasion Event moves Opinion; Character-leaders attach to fractured sub-factions (deferred); acting factions plausibly need leaders (beyond alpha).
- **War** — Occupation's Actor-cell consequences are recorded in `war__kb.md`, not here. Internal armed conflict (a faction's armed rung) is resolved by War.
- **Actions** — every executed action writes the Decision Log through the Actions write path (`actions__kb.md`); Borrow/Default Events and the spending Allocation Dial (reserve floor) live there. The `impact` hook of an action type (`cost`, `relief` on a covering cell) is the source of the entitlement size measure (2026-11-24).
- **UI** — Laws tab columns follow the scope ladder (Estate/Empire columns hidden unless the technology flag enables them); the Value control is generated from ruleset-declared choices (`ui__kb.md`, 2026-11-09).
- **Events** — causal provenance for attribution (beyond alpha; the Decision Log is the alpha mechanism).
- **Economics (2026-11-15)** — Economics hands this file the requisition (what was taken, from which cell) and the credit default (creditor, principal) at step 3; the Opinion and Fairness hits are written here, in step 5 (Requisition Duty; Credit default consequences; `economics__kb.md`, Credit).
- **Actions (2026-11-16)** — the Government's action record is read from the Decision Log through each action's signed load on the Portrait axes: the realized direction of the act where its action type declares one (tax law and requisition), else the type's static `axisLoads` (`actions__kb.md`, action types); an act with no load on an axis is silent there (Cell Preferences & Propaganda, alignment channel). The same loads reinforce the Portrait (Government Portrait).

## Status
- Actor model, Rights/Duties, Prestige/Weight, Wealth flow, Opinion (both channels), Foreign Standing, subinfeudation, grouping/fracture, Pressure/Question shape, Estate Labor Profile, Estate Convergence, Estate Mobility, Demotion Duty, Outcome Asymmetry, compliance model, Government Portrait: **settled**.
- Grievance-bucket accumulation/decay formulas, Opinion fracture-threshold values, exact Prestige weighting, Profile weight normalization, Estate Convergence/Mobility/Demotion numeric thresholds, Portrait reinforcement magnitude/decay functions, full event→axis mapping: **open, deferred pending pacing pass**.
- Land-ownership Economics integration: **settled** (per-cell ownership share, Economics 2026-11-02).
- Medieval→modern class-transition system: **flagged for post-Alpha**.
- Actor resolution at `(Nation, Estate, Region)`: **settled**; Estate Convergence/Mobility/Demotion Duty's multi-Region scope: **settled 2026-11-02** (see Scope syntax section).
- **Government and Ledger: settled 2026-11-02** (Ledger never negative, Borrowing the only way past balance, per-turn spending priority, inflow list). Tax-inflow formula, enterprise shape, spend costs, Direct-vs-Restructuring payoff curve: open (numbers pass).
- **2026-11-01 overhaul — settled**: Fairness bucket (contribution vs. entitlement), entitlement loss as decaying Fairness modifier (context-dependent acceptance from the faction's own exposure), Awareness + attributed discontent (existing attributes only; blunders trigger discontent), issue-scoped acting Factions, Questions independent of the active slate, Government as material-needs-only resource-holder, Requisition Duty scope and market fallback, Portrait = AI behaviour / player-observed record, per-cell Preference vector with pool-gated propaganda (reversible).
- **2026-11-01 — open**: bloc alignment threshold; faction action set + hysteresis; minor-issue handling cost; Fairness accumulation/decay rates (pacing); Requisition hit sizes and faction rung ordering (numbers pass); initial Estate world-view values (numbers pass); causal provenance (Events is beyond alpha; decision-log proxy in alpha).
- **2026-11-01 (later) — settled**: partial cross-Estate coalitions replace strict unanimity (a bloc is the full Nation only when all Estate-cells share the goal); Government propaganda draws on Administration's Coordination pool, other actors' on Culture/Print/Teaching only.
- **2026-11-01 (confirmed) — settled**: Triangle has no Fairness role; pre-cascade Requisition with its three effects; Fairness secondary by default; non-market contribution = need satisfaction delivered; low-awareness blame displacement; acceptance inputs + decay asymmetry; propaganda fast/slow split; Preference baselines seeded from Estate profile + Nation traits + noise; five Portrait axes kept for alpha; Observation governs off-slate visibility; bloc coordination spent by cells; repressive-pool defection deferred to a dedicated Administration session.
- **2026-11-01 (second confirmation) — settled**: Government Triangle retired; routine-tier minor-issue handling, faction attention as a slate mirror on cell Coordination, and institutional blocking via Veto/Council Rights; cell Coordination capacity from awareness inputs + Council/Petition Rights + organizing pools; Observation = the Government's committed awareness of a Region/cell; Requisition's two Opinion hits (direct/offsettable, structural via Extraction↔Investment alignment); faction action set (petition, strike/Duty-withholding, tax refusal, hoarding, armed retinue, kin-state appeal, counter-propaganda).
- **2026-11-01 (third confirmation) — settled**: Institutional↔Personalistic is a derived readout (not stored, not an input); benefits = pain-alleviating or joy-giving, Rights grants included; armed faction rung handed to War; Events and Characters beyond alpha (decision-log proxy for provenance, leaderless factions in alpha).
- **2026-11-01 (fourth confirmation) — settled**: war harm attributed to the enemy by default; Decision Log schema and ownership; war/diplomacy overhaul hooks (see `war__kb.md`, `diplomacy__kb.md`).
- **2026-11-02 — settled**: Government and Ledger merged and promoted (inflow channels; Ledger never negative; Borrowing only; per-turn priority over upkeep and discretionary actions); faction escalation momentum/hysteresis (supersedes the open "momentum/hysteresis" item); scope syntax and Region-level Convergence/Mobility/Demotion rules; Convergence rarity must emerge from cost.
- **2026-11-02 (later) — settled**: no anonymous debts; any cell may lend unless forbidden (Lending Right); Government borrows from permitted cells; Emergency Powers cost derived from the entitlement-loss acceptance function (no duration term).
- **2026-11-02 — open**: band widths and rung ordering (numbers pass). (Wealth never negative with derived net position: confirmed.)
- **2026-11-02 (War pass) — settled**: Retinue is a scalar Right; Veto strength is defined by cell privileges, not a separate parameter.
- **2026-11-03 (dial pass) — settled**: spending priority is a standing Allocation Dial (floors by priority, optional surplus share for discretionary entries, sink = keep) with a reserve floor protecting the balance from discretionary spending; the reserve counts as visible unspent Wealth for `visible_alternatives`.
- **2026-11-03 — settled**: Foreign Standing is Nation Sympathy + cell terms (no reverse aggregation); cells are actors with permitted/granted/defiance action classes; Government values as a Weight-weighted amalgam (AI value source, player readout); Government-to-Government standing (= `RelationState.opinion`); deniability per observer.
- **2026-11-04 — settled**: the eight psychological needs; scale of grievance severity, compliance and need satisfaction is a shared per-cell 0..1; covert-action concealment tier lives on a `CovertOp` record referenced from the Decision Log entry (log schema unchanged); scope ties (Region broader than Estate/Nation; Estate vs Nation latest-declared-wins) — **tie line superseded 2026-11-09 by the scope ladder** (same-rung ties: latest declared wins).
- **2026-11-09 — designer input**: scope ladder (Cell < Nation < Regional-Estate < Region < Estate < Empire), Precedence flag (Autonomy ↔ Unitarism), administrative-Region laws, Region reorganization gating, consultation/petition handling, Rules 35-37. Tagged **(proposed)** in the text and awaiting the designer's OK: Nation-rung reading, Precedence shape, Country-wide gating reading of "empire-wide question", modifiers landing on the Fairness bucket. **Open**: whether the tech gate also applies to tax law and Requisition scopes (assumed it applies to Rights/Duties states only; tax is a Duty, so tax law would also be Region-level in alpha).
- **2026-11-13 — designer decisions (cross-module)**: unmet upkeep reaches Administration per pool — the Ledger step writes `unmet(pool)` from the Government's mandatory upkeep rows (`economics__kb.md`, Resolution order); this file's Unmet-upkeep rule is unchanged.
- **2026-11-15 — settled (designer-confirmed implementation choices)**: the alpha shape of Requisition's direct Opinion hit (what was taken, as a share of the cell's own output; no hit when nothing was delivered) — Requisition Duty rev 2; the credit-default consequences for the creditor (Opinion-toward-Government hit and Fairness grievance by loss share; no extra debtor hit) — new section Credit default consequences rev 1. **Open**: essentialness weighting and crisis-acceptance softening of the direct hit; coefficients (numbers pass). (The structural hit, open on this date, is settled 2026-11-16 below.)
- **2026-11-16 — settled (designer decisions and confirmed implementation proposals)**: the alignment channel — observed portrait from the public Government action record (awareness-scaled, saturating), salience-weighted match per axis; **an aligned cell also gains** (a minor-to-moderate modifier growing with how well the Government's behaviour matches the cell's ideal image; the loss grows with the mismatch) — Cell Preferences & Propaganda rev 3; **direction matters** (tax rise or bigger requisition = Extraction, tax cut or smaller/lifted requisition = Investment); **a standing law may fade** from the record; the stored Portrait (a missing baseline reads as the amalgam, decaying stack) with **reinforcement triggered by Government actions/behaviour** — Government Portrait rev 3; the structural requisition hit is this channel, not a separate stock — Requisition Duty rev 4. **Open**: the coefficients `opinion.align`, `opinion.alignGain`, `portrait.reinforce` and the record's memory rate (numbers pass); success/failure and stakes scaling of Portrait reinforcement; stance of Veto holders toward an act with a realized direction (gating still reads the static load).
- **2026-11-19/20 — settled (designer; Administration kb is the owner of the slate and the debate)**: a discussed Question does not rise, a waiting or ignored one does; an unresolved debate leaves a minor decaying Fairness modifier once on the faction that raised it (Faction escalation state rev 2; Rule 38).
- **2026-11-22 — designer input (settled as answered)**: the length (1 / 3 / 5 turns) and the assembly of a debate follow the scope of the faction that raised the Question — one Region; cells from several Regions; cells from more than half of the Country's Regions (Grouping / Faction computation rev 2, Question handling rev 2, Rule 39); Question handling is the next slice. The alpha shape of Question handling and Persuasion proposed that day (handling derived as debated / consulted / ignored; the petition refusal clock and its large slow modifier; the moderate expiry modifier for petitioners; Persuasion as a Ledger-paid concession; no modifier when the concession reaches the comparable size) (Rule 40, Compliance rev 2) was **confirmed 2026-11-24** (below).
- **2026-11-24 — designer input (settled as answered)**: **confirmed** the alpha shape of Question handling and Persuasion above (Question handling rev 3, Compliance rev 3, Rules 37 and 40); **confirmed** that a Right granted during a debate counts as a concession and that `entitlement_loss_size` gets defined (Entitlement loss rev 2); **decided** — early resolution of a debate: any turn, two thirds of the voting Weight in favour, no refusing Veto holder (owner: `administration__kb.md`, Assembly Queue rev 5). **Proposed (awaiting OK)**: the definition of the size measure as the act's `impact` on the cell (`cost` = loss, `relief` = gain, one scale), the concession of a Right = `concession.rightK × mean gain` over the faction's cells with no subtraction of loss; a debate resolved by an adopted answer leaves no expiry modifier. **Open**: sizes and decays (numbers pass), including `concession.rightK`; standing Persuasion.
- **2026-12-27 — designer input**: no linked-issue packages (replaces the 2026-12-26 proposal).
- **2026-12-27 — designer input**: consultative petitions for grievances under compliance, no penalty if ignored or refused. Built as **Requests**. **Proposed**: the name, the limit of 0.1, one Request per Country and need.
- **2026-12-26 — designer input**: settled, not built: attitudes over needs, comparison groups, service table, Worship pool, Security, Excellence, Superiority (appetite from current Prestige), Control split (Needs, attitudes and debate topics; Non-material needs: delivery; Rules 41-46). **Confirmed 2026-12-27** (proposed the day before): linked-issue packages, carry-weapons Right, service roles of Retinue and Local Jurisdiction, buildings, no new pool for order, the appetite cap on Superiority attitudes, services used the same turn. **Open**: sizes, caps, decay and memory rates (numbers pass).
- **Rev:** (tracked = every `###` under Data Structures; `Rules` as one section while it has no `###`; bootstrap 2026-11-13)
  - Data Structures > Actor (base unit) = 1
  - Data Structures > Government and Ledger (resource-holder, not a will — settled 2026-11-02) = 2
  - Data Structures > Government values and Government-to-Government standing (settled 2026-11-03) = 1
  - Data Structures > Estate Labor Profile (per (Nation, Estate, Region) cell) = 2
  - Data Structures > Estate Convergence (structural, top-down; per (Nation, Region) cell pair — 2026-11-02) = 1
  - Data Structures > Scope syntax and Region-level Convergence/Mobility/Demotion (settled 2026-11-02; ladder 2026-11-09) = 2
  - Data Structures > Existential vs. Secondary needs = 1
  - Data Structures > Needs, attitudes and debate topics (2026-12-26) = 1
  - Data Structures > Non-material needs: delivery (2026-12-26) = 1
  - Data Structures > Fairness bucket (contribution vs. entitlement — settled 2026-11-01) = 2
  - Data Structures > Entitlement loss (decaying modifier on Fairness — settled shape) = 2
  - Data Structures > Government benefits (settled shape 2026-11-01) = 1
  - Data Structures > Awareness and attributed discontent (settled shape 2026-11-01) = 2
  - Data Structures > Decision Log (alpha causal-provenance mechanism — settled shape 2026-11-01) = 1
  - Data Structures > Rights checklist (universal, per-cell configurable) = 4
  - Data Structures > Council seats, Vetoes and assemblies (designer, 2026-12-28) = 8
  - Data Structures > Effects of Rights and Duties (designer, 2026-12-28) = 6
  - Data Structures > Estate Mobility (bottom-up, gradual, individual/family-scale) = 1
  - Data Structures > Duties checklist (universal, per-cell configurable) = 2
  - Data Structures > Wealth flow (per Actor, per turn) = 1
  - Data Structures > Prestige (derived, recomputed/turn) = 2
  - Data Structures > Duty compliance = 1
  - Data Structures > Skilled-labour Duty — make vs. buy = 2
  - Data Structures > Requisition Duty (settled 2026-11-01) = 7
  - Data Structures > Credit default consequences (settled 2026-11-15) = 1
  - Data Structures > Duties passed on (designer, 2026-12-28) = 5
  - Data Structures > Subinfeudation = 2
  - Data Structures > Grouping / Faction computation (Question-time only, never persisted) = 3
  - Data Structures > Faction escalation state (settled 2026-11-02) = 2
  - Data Structures > Compliance (per Actor cell, per need) = 4
  - Data Structures > Pressure and Question queue = 7
  - Data Structures > Question handling — consultation and petition (2026-11-09, proposed: modifiers land on the Fairness bucket) = 4
  - Data Structures > Government Portrait (Country-level root trait bundle) = 4
  - Data Structures > Cell Preferences & Propaganda (settled shape 2026-11-01; mechanics partly proposed) = 4
  - Data Structures > Corvée pairs: suzerain and serfs (designer, 2026-12-30) = 1
  - Rules = 7
