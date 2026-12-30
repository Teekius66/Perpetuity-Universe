# UI — Knowledge Base

Status: **2026-11-03 design pass** — shell + five workspaces, one global Scope,
one Lens system, action-class controls (Allocation Dial, Threshold Meter,
Event Draft, Orders tray), analysis widgets, visibility stamps. Supersedes the
2026-09-13 screen enum. Fixed from the prior file: the retired Government
Triangle is gone from the Country Dashboard; Control Allocation is reachable
from any cell card; Population, Goods, Unrest and Claims lenses added.
Rendering of terrain/edges/habitability/resources/Debug Mode is carried over
unchanged. Exact wireframes, icon set, palette and numeric thresholds remain
open. The **Allocation Dial** semantics are confirmed (2026-11-03) and written into `administration__kb.md`, `actions__kb.md`, `internal_politics__kb.md` and `economics__kb.md`.
**2026-11-09 designer input** (see Status): Apparatus before Polity, Nations tab, Regions rendering, scope highlight, scope tree below the map, Message Feed and attention badges, Laws tab with predefined values / narrative text / pending lighting, Back/Forward scope history, bar breakdowns, 1–100 run-turns slider, Trade Zones lens.
**2026-11-10 designer input** (see Status): click-army-then-click-province movement, occupation hatch and occupation/siege display, map symbols (fortress triangle, city square, Region-capital circle) and army circle-with-arrow markers, Battle Report message, scoped mobilization controls and standing-share dial, Peace Conference stack editor and negotiation meter, Veto factors panel.
**2026-12-01**: where the Negotiation Session renders is written down (Analysis Widgets: the negotiation meter; Workspace Specs: World > Treaties), after the Diplomacy kb confirmed the session's alpha shape. The meter and the Withdraw warning themselves are the 2026-11-10 design.
**2026-12-03**: the designer **confirmed the Negotiations card and its Peace Conference rows** and asked that a white peace be shown as **White Peace** with an explanation, never as a lack of terms (Analysis Widgets rev 3, Rule 29). Signing off a peace deal is gated by the `war` Veto, so the card shows a refused sign-off with its holders.

## Data Structures

### Interaction Principles (2026-12-27)
Designer. They hold on every screen where the player decides something (debates, negotiations, the Peace Conference, trade, laws, budgets, orders); a screen's own section names only what it adds or where it differs.
1. **Select, check, consequences, send once.** The player first selects a bunch of actions; the game checks each one as it is selected; then it shows what the whole bunch does; then one button sends it. No action is confirmed one by one.
2. **What did not pass the check is blocked, with the reason on it.** It stays visible in red and cannot be sent to the next turn: an impossible action, or one that a Veto holder will refuse (who refuses is named). The send button is off while one is in the bunch, and says which.
   - A refusal that depends on something the player may not know (a foreign Government's answer, a hidden actor) is shown as a likelihood and does not block.
3. **One place per decision.** An action that belongs to a screen is offered only there; elsewhere there is a link that opens the screen, never a second form.
4. **Selectors list only what can be chosen here.** Countries, provinces, goods and people that have no direct or indirect part in the matter are left out. An indirect part counts: an overlord may cede a province of its dependency where that Dependency allows it. A choice can be changed at any time until it is sent, without starting over.
   - A choice that belongs here but is not possible now is greyed, with the reason, not hidden.
5. **Selectors go as deep as the rules allow.** General terms come first (every good at 1%), and a breakdown opens on demand with one control for each good, service, Region, Nation or Estate. A line follows the general value until it is changed; one button returns it.
6. **Only numbers are typed** (and names the player gives, such as a Battle Plan's), and each number also has a slider or arrows. Everything else is chosen from ready options named in human words. Where the name is not enough, a line under it or a tooltip says what it does.
7. **Shares are shown as 0–100%**, never 0–1. Opinion between Countries runs from −100% to 100%. Stored values do not change.
8. **Every action shows a medium-detailed breakdown**: which numbers change, from what to what, and, where it helps, one sentence on what this leads to in the game. A map or mini-map is added when the effect has a place.
   - A number the player has to choose stands beside the numbers that tell how much is enough (price, need, what is held).
   - An effect the game cannot compute is said in words, never invented as a number.
9. **A button that settles a decision has the colour of the decision** (2026-12-27): green accepts, signs or sends; red refuses, cancels, leaves or breaks off; cyan is a third way out, such as saving a draft. Buttons that settle nothing keep the plain colour.
10. **Lines are named by the thing, not by a question** (2026-12-27): "Spending", "Production", "Tariffs received by", never "Who spends" or any other "Who…". It holds for titles, columns, fields and buttons on every screen.

### Shell (persistent across workspaces)
```
Shell = { TopBar, NextProblem, OrdersTray, CommitmentsLedger, MessageFeed, DockedDetailPanel }
TopBar = { turn/phase, pool meters (Control, Coordination, Observation: produced vs committed),
           Ledger balance + net flow, alert counts (live Questions; unobserved-state notice),
           End Turn, RunTurns (slider 1–100 then ∞, default 5) }
// ∞ is the position after 100: turns run until Stop. Only this endless run stops on an urgent message, diplomacy news and a war declared on the player included (2026-12-29).
// Exception (2026-12-27, designer): the ∞ run of a player whose Country is NAMED "observer" (any capitals; never looked up by id) is ended by no message or news. Stop still works.
// The Country chosen in the TopBar is the one the player governs (2026-12-28): the AI takes back the former one, and every Country while "observer" is chosen. Orders not yet carried out are dropped.
// The link can name the Country to start with (designer, 2026-12-29), in every scenario: `index.html?scenario=elental_balance&country=Alatyr`. Its name or its id, capitals do not matter; "observer" works too. Without it, or when the scenario has no such Country (a line in the top bar says so), the scenario's own choice stands.
```
- **No filter panel at the top** (designer, 2026-12-29; replaces the global ScopePicker with its Nation, Estate and Region lists and the Back and Forward arrows). Windows choose their people with their own filters (Target groups). The Scope is still there and is set by clicking: a province or Region on the map, a row of the Region, Nation or Estate ledger, "Scope to Nation", "Scope to this cell". **Back to Empire** stands on top of the Details panel while anything is selected or the Scope is narrower than the Empire; Esc does the same.
- **OrdersTray** collects this turn's queued dial changes, commitments and
  event drafts (planning is simultaneous; Actions pipeline). End Turn submits.
  **It only shows them** (designer, 2026-12-29): nothing can be changed or taken back there. That is done where the order was given, if that screen offers it: talks, unilateral acts, debate packages, battle plans, an overruled decision.
- **Debug and raw shell** stand in the bottom right corner of the screen, over the message box (designer, 2026-12-29).
- **CommitmentsLedger** (drawer) lists every standing commitment with the pool
  it draws on; release or renew in place.
- **MessageFeed** (2026-11-09; replaces the blocking Turn Report popup) is a dockable, **non-modal** panel; controls are never blocked. **Every event is its own message** with a kind tag: random event / shock, order executed (the player's own orders), order rejected or refused (with holders), Question considered (a lasting multi-turn consideration is one message updated each turn), entitlement loss, war/treaty events (a battle is one **Battle Report** message, below), Decision Log entries visible to the player. Messages follow the fixed pipeline order within a turn (shocks → gating → Economics → War → Internal Politics → Administration → Diplomacy → Region pass) and link to their source (province, cell, order).
  - **Only the player's own affairs** (designer, 2026-12-28): the feed shows what directly concerns the player's Country and nothing else: its own orders carried out, impossible or refused; battles it fights in or that are fought on its land; its laws; the losses of its people's Vetoes; diplomacy addressed to it. An order refused in another Country is not shown and does not stop a run of turns. After a change of Country the feed is that Country's.
  - **A law that is debated first** (designer, 2026-12-29) gets a line of its own when the Council or an Assembly takes it up, passes it or lets it lapse: tagged **Council** in blue or **Assembly** in purple. Its button opens the debate on that law itself (designer 2026-12-29); once the debate is over it opens that list in Polity, Council.
  - **Opened and closed by the player alone** (designer, 2026-12-28): new messages never open the feed or a Battle Report, and never close them. While it is closed, its tabs count their unread messages and turn red when one is urgent.
  - **A click opens the map on the source** (designer, 2026-12-28): see Map Focus and Highlight. A button on the row opens the tab the message belongs to. **A message about talks opens the Negotiation screen itself** (designer, 2026-12-29), over the page the player is on: the map stays the main page. Once the talks are over its button opens the Negotiations tab.
  - **Four top-level tabs beside one bold title, "Messages:"** (designer, 2026-12-29): they stand in the bottom bar next to Orders and Commitments; the title is text that names the group, not a button. A click on a tab opens the feed there, a click on the open tab closes it. **Map** (orders about building, claiming and settling land), **Diplomacy** (talks, treaties, wars declared, armed rebellions, acts toward other Countries), **Internal politics** (laws, Council and Assemblies, Vetoes, provinces moved between Regions, all other orders) and **Military** (battles, retreats, orders about armies, levies, battle plans and forts). Each tab counts its unread messages and turns red when one is urgent. The tab stays the one the player chose.
  - **War and rebellion** (designer, 2026-12-29): the Diplomacy tab says when a Country declares war on the player's, when another joins a war against it, when an ally draws it into one, and when an armed rebellion starts, with its people and its aim.
- **Attention badges** (2026-11-09): a red badge with a count on each workspace tab (and sub-tab) for **new issues requiring the player's attention** — e.g. a new Question on Polity → `Polity (1)`; unmet upkeep on Apparatus; Ledger shortfall on Economy; an incoming proposal or war declaration on World. A badge counts items not yet opened; opening the item (or its message) clears it. Read markers are UI-local state; the badge count is derived from live readouts and the feed — nothing is stored in the engine. **The Map tab has no badge** (designer, 2026-12-29).
- **NextProblem** (designer, 2026-12-29): a button in the top bar, named **"Session (n)"** (designer 2026-12-29; before, Next problem), opens the screen of the most urgent problem waiting for a decision; each further click opens the next, and after the last it starts over. What is new comes first. Problems, in this order: Peace Conferences and talks with something on the table from the other side (an empty table is left out), offers made outside the talks, Questions in debate without a saved draft. One package answers every debate with its deadline: when it is saved or accepted they all leave the queue, and a Question that joins the same deadline later shares the package (designer 2026-12-29). Signed talks, talks answered this turn and Questions with a saved draft no longer count. **Looking at a problem does not settle it** (designer 2026-12-29): it stays in the queue until the player has decided, and so does a Question whose saved draft could not be accepted as it is. **The player's own laws before the Council or an Assembly** come last, as long as the vote would fail as it stands now (no majority, or a Veto in the way), and count as new every turn (designer 2026-12-29); a law that is accepted, withdrawn or would pass does not count. It opens over the current page.
- **RunTurns** (2026-11-09): the multi-turn button has a **slider 1–100** (default 5). **A run of 1 to 100 turns is never paused by a message** (designer, 2026-12-29): it goes on to its last turn or to Stop, and the messages wait in the feed. Only the ∞ run ends at the first turn with a message requiring attention (war declared on you, refused order, new terms); for a Country named "observer" not even that.
- **While turns run** (2026-12-25): the screen shows each turn as it is done, with the turn count. The player can look around and switch views, but cannot give orders. A **Stop** button ends the run at the last turn shown.
- **End Turn Preflight**: pressing End Turn first shows advisory warnings from
  `preview` (Actions); they never block. Warnings: **projected Ledger shortfall**
  ("planned spending exceeds the balance by X — these entries are truncated, Y%
  of upkeep unmet, C/C/O output degrades by Z%; Borrow?" — the Ledger itself
  never goes negative); Σ floors above produced output for any Allocation Dial;
  queued events that would be refused at gating; Threshold Meters below
  threshold (no effect, no refund); an empty Orders tray. Price-dependent
  figures are marked as estimates; shocks and unobserved state are excluded.

### Workspace (top-level enum, replaces Screen)
```
Workspace ∈ { Map, Polity, Economy, Military, Diplomacy }       // Apparatus is a tab of Polity (designer, 2026-12-28)
Map       — lens picker; renderings: map | regions | table | detail
Polity    — tabs: Ledgers | Laws | Council | Questions | Estates | Nations | Apparatus | Government
            Apparatus: C/C/O pools, Control/Observation Allocation, Emergency Powers, propaganda draws
Economy   — Pools | Goods & Prices (Balance | Supply & Demand | Trade) | Flow | Ledger & Credit | Money
World     — tabs: Countries | Relations | Treaties | Negotiations | War
```
Every non-Map workspace scrolls vertically; horizontal scroll is exclusive to
the Map canvas.
- **Nations tab** (Polity): per Nation, derived readouts — presence by Region, core strength, Sympathy toward each Country, titular status, Preference baseline vs. current, and a Nation-level Rights/Duties summary; it reads Nations' data, never stores any.

### Scope (one syntax, shared with Rights/Duties/Control/Requisition)
```
Scope = filter ∈ cell (Nation, Estate, Region) | (Nation, Region) | (Estate, Region)
                 | Estate | Nation | Region | Empire
SliceOrder = ordered permutation of {Region, Estate, Nation}   // player-reorderable
ScopeTree(country, SliceOrder) = nested groups of the actor-cell cube
```
(Region = administrative Region, World Map; Estate and Empire scopes exist only when the technology flag enables them — see `internal_politics__kb.md`.)
- **Realm view** (**removed from the Map screen, 2026-12-24**): a **treemap** of the current
  scope, placed **below** the map box (not to its right). Tile area = any extensive readout (population, Wealth, output); tile
  colour = any intensive readout (grievance − compliance, Opinion-toward-
  Government, ...). Click drills down; breadcrumbs go up.
  **Size limit (2026-12-23)**: the tree shows only the **50 biggest cells** (by population) of the Country; a group with none of them is left out, and a group shown still reads the totals of all its cells.
- **Scope highlight on the map**: whatever the global Scope covers is highlighted — a Region scope outlines and brightens its provinces; a Nation / Estate scope shades provinces by that group's presence share; a cell scope highlights its Region. Out-of-scope provinces are dimmed.
- **Scope by clicking the map (2026-12-24)**: one left click on a province sets the scope to **that province**; a double left click (two clicks on it within 400 ms) sets the scope to the **Region** it belongs to; a **Back to Empire** button on top of the Details panel returns to the whole Empire (also Esc). Province scope is a view scope: the province card, the highlight and the province-resolution readouts (goods stock, production, demand) read the province, while Internal Politics readouts and drafts read its Region (a province is never a politics key). On a foreign province the politics filter stays at the Empire.
- **Aggregation**: extensive readouts sum; intensive readouts are
  Weight-weighted unless the readout declares otherwise. Every aggregate tile
  also shows a **hottest-child marker** (worst child), because cells act and an
  average can hide a cell at its armed rung.
- **Geography hierarchy** (Empire → Region → province) is separate from the
  cell cube: province is never an Internal Politics key, so province-level
  lenses aggregate into Regions only by World Map's own rules.
- **Foreign Countries** use the same tree (Empire = Country), filtered by
  visibility stamps. Dependents and Confederation members nest inside; ceded
  axes are marked on the nested node.

### Lens System (Map workspace — togglable, instant, non-destructive)
```
Lens = { domain, metric, parameter? }          // native resolution declared per lens
resolution ∈ province | Region | cell | edge | Country
render(lens, scope) ∈ map | regions | table(child scopes, sortable) | detail card
```
A lens **never invents data**: a Region- or cell-resolution lens is drawn at
that resolution, not smoothed to provinces; aggregation follows Scope rules.
| Domain | Metrics (parameter) | Native resolution |
|---|---|---|
| Terrain (default) | terrain_type (10 types incl. Sea — lakes are Sea-type water provinces), forestation, habitability, resources (threshold-gated icons) | province |
| Political | owning Country, Dependency/Alliance lines, capitals | province / Country |
| Population | population, density vs `max_population_density`, urbanization, sanitation, growth/migration pull | province |
| Cultural | plurality Nation, core strength, titular status, Nation presence share | province |
| Infrastructure | roads (`infrastructure_level`) **or** commerce (`trade_infrastructure_level`) — two separate lenses, distinct stocks | province |
| Economic | warehouse capacity + spoilage risk, pool output | province |
| Trade Zones | zone membership (colour per zone, hub marked), hub `trade_infrastructure_level`, edge `throughput_cap`/`current_flow` (edge weight), tariffs on zone edges; membership derived at read time (Economics Rule 7), never stored | province / edge |
| Goods | metric ∈ production, warehouse stock, price, scarcity, flow; parameter = one of 45 goods | province / zone |
| Military | Supply gradient (0-100%), armies/garrisons, siege progress, interdicted edges, concealment, War Score entries by cell | province / edge / cell |
| Unrest | grievance − compliance per need, escalation rung (where observed), Question count | Region / cell |
| Standing & Claims | claims, CBs held (tier + persistence class), Foreign Standing, Dependency satisfaction readout | Country pair / province |

Lens detail (carried over): Terrain fill + forestation stipple, rivers/passes/
sea-lanes, roads weighted by `infrastructure_level`, fortress icons;
**Borders: Country border bold, Region (administrative region) border thin, always both, in every lens; on the Political (Owner) lens the Region borders inside a Country are bold too, the Country border staying heavier (2026-12-23)**; Political adds capital
markers; Military adds warehouse food/ammo icons within Supply range and a
concealment overlay; Trade Zones weights edges by flow; Cultural uses opacity/
saturation toward core strength. Cataclysm hazard pattern is reserved
(post-alpha).
- **Regions rendering** (map workspace mode `regions`): the Country under the cursor/selection is drawn with its Regions separated and tinted individually; **every other Country is drawn in a pale tint of its own colour with no Region separation**.
- **Occupation hatch** (2026-11-10): a province controlled by a Country other than its owner during a war is drawn with **diagonal cross-hatching in the controller's colour** over the owner's fill. It is a lens-independent overlay, like borders **(proposed: all lenses)**; it reads War's `control_state`.

### Map Symbols and Army Markers (2026-11-10)
Province markers are drawn from readouts, never stored by the UI:
```
settlement class  fortress (fortification_level > 0, War)  -> triangle
                  city without a fortress                  -> square
                  Region capital (World Map capital_province) -> bold circle
army marker       circle in the owner's colour + an arrow pointing in the direction
                  the army moved into during the previous turn
```
- A **fortified Region capital** is drawn as the bold circle with a small triangle inside **(proposed)**. Fortress icons on a chokepoint **edge** keep their edge placement (Edge Rendering, unchanged).
- **A fortress is coloured as its current controller Country (2026-12-24)**: the controller of the fortress's home province (the adjacent province its holder owns, else its first end), which is the occupier while that province is occupied and the owner otherwise. Display only: passage still follows the fortress's holder (War).
- **Region capital** is the Region's stored `capital_province` (World Map, 2026-11-10): an administrative setting chosen by the player or AI when the Region is defined or redefined. The UI only draws it; the Region card and the reorganization draft expose the setting. The Country capital keeps its Political-lens marker.
- The army arrow is the side the army last advanced through (`route_side`); an army that did not move last turn shows the circle with no arrow **(proposed)**. A stack count badge appears when several armies share a province.
- Symbols obey the threshold-gated icon density rule (Rules 15, 22) and are drawn in every lens above that threshold.

### Army Orders (click-to-move — 2026-11-10)
```
left click army marker → army selected (elsewhere in the hex the click scopes the province): Army card opens, reachable provinces highlight
left click target province → a move order is queued to the Orders tray with a route preview
```
This replaces the earlier movement control. An adjacent target is a single move; a non-adjacent target is a multi-turn route planned along the edge graph **(proposed)**. The preview shows each edge's `edge_quality`, blocked edges (non-pass Mountain edges, Sea and lake provinces, fortresses that do not let it pass), the expected progress per turn from `army_speed` and the Supply state along the route. Clicking another province replaces the queued order; clicking empty map or pressing Esc deselects. Army Tactics, stances and the Vanguard/Center/Rearguard depths remain dials on the Army card (War, unchanged).

### Occupation and Siege Display (2026-11-10, confirmed)
Derived from War's `control_state`, `siege_readout` and `occupation_readout` (`war__kb.md`) — no new state; read-only, no occupation rule changes.
- **Map**: the occupation hatch above; a **siege ring** around the fortress triangle and under it the siege bar; the Military lens adds supply-cut marks.
- **Siege bar (designer 2026-12-29)**: siege progress is a bar in the colour of the besieging Country. The filled part is the progress now, the pale part what the next turn adds at today's speed; what the next turn would take away is striped. It stands on the main map under the besieged province, in the tooltips of the province and the army, and on their cards. An army that reduces fortresses has one bar for each.
- **Army in a hostile province** (designer, 2026-12-29): its card and its tooltip on the map show **Siege progress** (0-100% of a capture) and **Siege speed** a turn, of all armies of its Country there, with the turns left. The figures are those of a siege beginning or going on this turn, also when the army is about to march on (War, Siege forecast); the line says so, and it says when enemy armies have to be beaten first or the garrison is cut off.
- **Province card while besieged**: siege progress vs. capture threshold, besieger strength, garrison vs. maximum, both sides' Supply, an Assault action with its expected effect. Each figure links to what drives it.
- **Province card once occupied**: controller, occupation garrison required (derived) vs. present, martial-law Control cost, and per occupied cell Grievance: Occupation or liberator sympathy and the uprising threshold. A **two-ways-to-hold** line shows the garrison requirement met by troops or by Control (interchangeable, War).
- Visibility follows the stamp rule: foreign sieges show only what Observation/Espionage reveals.

### Battle Report message (2026-11-10)
Each battle is **one Message Feed message** rendered from War's `BattleReport` (`war__kb.md`):
- a header (province, turn, sides) and the totals for both sides;
- one row per round: step, the stance/tactic each side used, and casualties for both sides **per round**;
- **colour highlighting with a text/icon label** (never colour alone): **green "proper tactic"** for a stance that countered the enemy's choice, **red "bad counter"** for one the enemy's choice punished, neutral otherwise;
- the enemy side's casualties (total and per round) carry the visibility stamp — **exact in alpha**, `estimated` once fog-of-war exists.

**Battle report screen (2026-12-29, designer)**: "Detailed report" in the message, or a click on the **crossed swords** on the map, opens it.
- For one turn after a battle its province carries crossed swords, at the upper right, clear of the army markers. Pointing at them names the winner and the losses. Several battles of one province share one mark; the screen then lets the player choose.
- The field: each detachment (Vanguard, Center, Rearguard) is a **frame**, and each type of troops in it a **square** of its own in the Country's colour (designer 2026-12-29), attacker left, defender right; the size and figure of a square are its men, the bar under it their cohesion, an arrow points at the enemy troops it hit hardest. A detachment that missed the battle stands aside, dashed.
- A **slider** goes through Deployment, Skirmish, Melee and Rout; the same phases can be clicked. The squares move with it.
- A table under it gives for the chosen phase for each type of troops of each detachment its men, cohesion, strength, damage delivered, men lost, tactic and stance.

### Mobilization and Standing Army controls (2026-11-10)
- **Military › Levy (2026-12-27, designer; the tab was named Mobilization until 2026-12-29)**: Regions are ticked in the table or on a mini-map (any number; Select all, Clear). A Region with nothing to raise and no levy in the field is greyed, with the reason; where no one owes a levy at all, the tab says so and leads to the Levy Duty reform. **Mobilize…** and **Demobilize…** act on the ticked Regions; an order already queued for a Region is shown on its line.
- **Only willing (2026-12-29, designer)**: a tick above the table. The table then lists only Regions where somebody answers the call, those kept at home by a Veto over Military not counted; "can still send" counts only the willing. A line names the Regions left out, each with the reason. Orders given with the tick on call only the willing. The Mobilization window has the same tick: it starts as it stands on the tab, wherever the window is opened from, and a change in the window holds for that window alone (designer 2026-12-29).
- **Armies on the mini-maps (2026-12-29, designer)**: Levy and Armies have a mini-map of the Country on which its armies inside the Country are circles in the Country's colour, drawn over the Regions. Pointing at one names it and its men. On Levy a click goes through them and ticks the Region; on Armies it opens the army. Armies abroad are named under the map.
- **Men in Armies (2026-12-29, designer)**: the column "men/levy/standing" gives all men of the army, then how many of them are levy and how many standing troops, e.g. 300/180/120. It sorts by all men.
- **Disband (2026-12-29, designer)**: a button on each line of Armies and on the army card. A window says how many go home, levy and standing troops, and the upkeep saved; the order waits in the tray until the turn ends.
- **Mobilization window (2026-12-27, designer)**: the one place where a mobilization is confirmed. One line per Region with a **slider for the share of its levy (0–100%)** and beside it the **men it gives in absolute numbers**, updated while the slider moves; also men already in the field, Cold Weapons needed and in stock, and upkeep per turn. With several Regions a general slider comes first and each line follows it until changed; one button returns a line. 0%, or a share too small for one man, leaves a Region out. The total shows the men raised, the army after it and any treaty limit. What cannot be raised is red with the reason and switches the confirm button off. People kept at home by a Veto over Military (those who refuse and those who owe them Corvee, designer 2026-12-30) are not counted in the men, and the line names who refuses; a Region with nobody else to call is **left out**. Confirming calls up the others. Force through veto calls up all of them. Confirming queues one order per Region and replaces the one queued before.
- **Region card**: **Mobilize Region** and **Mobilize Empire** (every Region that can send men) open that window; **Demobilize** opens its counterpart, which lists the men who go home and the upkeep saved.
- **Actor-cell card**: **Mobilize this cell** opens it for a single cell (War, `Mobilize(scope)`).
- **Military tab**: the **standing-share dial** per cell with bulk scope filters. Changing it is a political decision — a Government order goes through an Event Draft with the gating panel; a **cell petition** appears as a Question. The widget shows who pays the upkeep, the Government's compensation (spending dial) and the covered cells' compliance state.

### Veto Factors Panel (2026-11-10)
Part of the Event Draft **gating panel**. For each covering Veto holder it lists, next to the stance estimate (self-interest × Preference alignment), the **factors that could keep it from using the Veto in this vote**: the acceptance factors (crisis severity, its own exposure, burden share, visible alternatives), concessions or benefits the Government could add (compensation, a Right granted, which offset an entitlement loss), its Opinion-toward-Government and the Control cost and entitlement loss it would face if the act is forced through; the factors pushing the other way are listed too. Each factor links to its source (Why? entry or stock); factors the player cannot observe show `unknown` under the visibility stamp, never a guess.

**As bars (2026-12-29, designer)**: the factors are shown as one bar per cell, green for those that keep it from using the Veto and red for what is missing (*Laws*, Reasons of a refusal). Shown for those who refuse. Built: the factors of the cell's own stance. Concessions, Opinion and the price of forcing are not in the bar; forcing has its price in the hint of its button.

**Owner lens (designer, 2026-12-29)**: no list of Countries above the map; the tooltip names the owner.

**Diplomacy lens (2026-12-25)**: native resolution Country. Fill = that Country's opinion (Foreign Standing) of the player. Diagonal stripes = ties with the player: cooperation and alliance (green), sanction or embargo (red), dependency (orange; the direction is named in the tooltip and legend); several ties alternate their colours. The occupation cross-hatch stays distinct.

### Grid (rendering)
Pointy-top, odd-r offset hex, 25×20 at alpha; **every hex is a province** (Sea and lake hexes included, 2026-11-09/10 — 500 provinces), sourced from
World Map's 157×114 @16px/cell raw terrain grid by majority-vote/centroid
sampling. World Map owns the substrate; this is its render.

**Map viewport (2026-12-23)**: the map has its own zoom, independent of the page zoom. The **mouse wheel over the map** zooms toward the cursor, dragging pans. Range: from the **bird view** (the whole map fits the viewport) to a **single hex filling the viewport**. The viewport height is resizable by the player. Zoom, centre and height are UI-local state and survive re-renders.

### Map Tooltips (2026-12-28)
Designer. Pointing at the main map shows a tooltip that depends on what is under the cursor; the nearest symbol goes before the land it stands on.
- **Army marker**: owner and its relations with the player, men, cohesion, supply; the destination of an own army. Armies in one province are listed together, four at most.
- **Fortress**: who holds it and their relations with the player, strength of its garrison against full strength, garrison men, what it blocks, borders reduced; its builder if another Country holds it. Two on one border are listed one after the other and drawn side by side, each on its own side (2026-12-29).
- **Battle mark**: winner, loser and losses of last turn's battle; it goes before all other symbols (2026-12-29).
- **Land**: the Country, its relations with the player (the state of affairs and its opinion of the player, as in Diplomacy), province, Region, terrain, occupier, siege, and the value of the current lens.
- All figures are exact in alpha (Visibility Stamp).

### Map Focus and Highlight (2026-12-28)
Designer.
- **Highlight**: while the cursor is on the box of an object outside the map, the object's borders are outlined on the main map in yellow. Boxes: Countries and Nations listed above the map, the goods listed above it on the Goods lens, a Nation or Region chosen as Scope, the goods, Nations, armies, owner and Region on the province card, and messages.
  - Nation: the provinces where it is the largest. Good: the provinces that store at least 1 of it.
- **Focus**: a click on a message opens the map with its place in the middle, outlined until the next click on the map, and the place's card in Details.
  - Battle: its province. Foreign affairs: the other Country (centred on its land). Law or social matter: the Regions of the Assembly, or of the people concerned. Order: the province, Region or army it names, else the player's Country.
  - **A refusal follows the domain of the Veto**: war and foreign policy point at the other Country, every other domain at the Regions of those who refused.
  - A message whose place no longer exists opens its tab.

### Edge Rendering (structural, identical across lenses)
River/bridge: line on the shared hex edge, bridge marked distinctly · Mountain
pass: line through the edge, distinct from open terrain · Sea lane: route line
over water, distinct from river styling · Fortress: icon ON the chokepoint edge.

### Habitability Visual States / Resource Iconography
Wasteland: desaturated, no settlement iconography · Claimed/Frontier: sparse
marker/flag · Settled: full terrain + population. Dominant resource icon only
above a significance threshold.

### Visibility Stamp (on every political, covert or foreign readout)
```
stamp ∈ live | stale(turn) | estimated | unknown
```
Inside the player's Country the stamp is driven by Observation committed to the
Region/cell (off-slate escalation is `live` only where Observation is
committed; elsewhere `stale(turn)`); abroad it is driven by Espionage/
Observation detection. `preview` output never reveals state the actor cannot
observe, and the UI never fills an `unknown` readout with a guess.

### Allocation Dial (the generic dial widget — settled 2026-11-03)
**Whom an entry covers** (designer, 2026-12-29): entries of the Control and Observation dials and Government propaganda are aimed with the same **Target groups** card as laws and debates. It has ticks for Nations, Estates, Regions and single cells, several of each, and the mini-map, where a click chooses a Region. It opens with the current Scope ticked. An entry can be edited later: its people, floor, priority and surplus weight. Ticks of Nations, Estates and Regions stay a filter: people who appear there later are covered too, while single cells stay exactly those cells. An entry names its people in words, also when they are several groups. An order that covers nobody can not be given.

A dial is an **auto-filling allocation**, not a fixed amount. Entries take what
they need in priority order against a per-entry **floor**, and whatever is left
over flows automatically by **surplus ratio** (rules: `administration__kb.md`
for Control/Observation, `actions__kb.md` for the generic subclass).
```
AllocationDial(pool) = { entries: [ { target, floor, priority, surplus_weight, cap? } ],
                         sink?, reserve? }     // reserve: Ledger spending dial only
resolve(amount)   // derived each turn, pure
  pass 1  entries by priority: grant min(floor, remaining); shortfall truncates the LOWEST priority
  pass 2  remaining -> entries with surplus_weight > 0, pro rata to weight, respecting cap
  leftover -> sink if set, else idle
```
- **Per cell by default** for cell-targeted dials (Control, Observation). An
  **aggregate entry** uses any scope filter (Nation, Estate, Region, Empire,
  (Nation, Region), (Estate, Region)) or a **group** (a player-named list of
  cells, allocation-local). Aggregates and groups are bulk shorthand: the entry
  expands per covered cell, and each row shows **"per cell × N cells = total"**.
  Overlapping entries add; to exempt a cell from an aggregate, split it into groups.
- **Floor** = the player's minimum ("no less than 100 per cell"); 0 means the
  entry only receives surplus. **Surplus auto-fill is free.**
- **Surplus ratio sliders** are **linked**: weights sum to 100%; dragging one
  rescales the rest proportionally; a lock icon pins an entry. A new dial
  defaults to equal weights, no floors.
- **Still a dial**: persists until changed, re-resolved every turn from live
  amounts; changing it costs nothing directly; gating by a covering Right still
  applies.
- **Widget** (priority stack with waterline): entries stack in priority order
  (drag to reorder); each bar shows floor (solid) plus received surplus
  (hatched); the **waterline** marks where pass 1 runs out — entries below it
  are drawn unfunded/truncated. A **headroom meter** shows produced − Σ floors,
  with a warning when production could fall below Σ floors. The expanded row of
  an aggregate lists its covered cells and each cell's actual grant.
- **Spending dial** (Government Ledger): upkeep items take floors by priority;
  discretionary entries take floors and an optional surplus share **only from
  balance above the reserve floor**; the **reserve floor** is a labelled line on
  the stack that discretionary bars cannot cross (upkeep bars may); **sink
  defaults to "keep"** (unspent balance stays in the Ledger). Warnings use the
  End Turn Preflight.
- **Applies to** Control Allocation, Observation Allocation, the Government's
  spending dial, and dual-claim pool splits (floors for administrative/Army
  claims, production as the natural sink). **Scalar dials stay plain sliders**:
  garrison priority (War, [0,1]), stances, planning posture.

### Threshold Meter (fixed-threshold actions)
```
meter = { committed, threshold(type, tier) × target_scale, state ∈ below | met }
```
Used for the Question slate (Coordination vs severity-tier threshold),
Espionage/Diplomacy actions and detection tiers, and Rituals. Below threshold
the action does nothing and is **not refunded**; the UI says so before commit.
Beyond the threshold the bar clamps visually — extra labour buys nothing.
Target scale is shown ("× Region population").

### Event Draft (staged pipeline for events)
```
draft → preview (pure; observation-bounded) → gating panel → commit (irreversible)
gating panel = covering Veto cells, their stance estimate (self-interest ×
               Preference alignment), the Veto factors panel, and the "force through
               Control" option with an entitlement-loss warning on the holder cells
```
Rights/Duties config, tax law, Requisition place/lift, declare war, treaty,
Mint, Borrow/Default, audits, direct resettlement and expulsion, Region
reorganization (naming each resulting Region's capital province), Government sell/grant of goods, and a Government standing-share order are all drafts. A **reform
draft** bundles many Rights/Duties changes and previews gating, entitlement-
loss estimates and Control cost to enforce. Each queued draft shows its default
Decision Log visibility (public / covert).

### Analysis Widgets
- **Bullet bar**: grievance level against compliance (voluntary + involuntary
  stacked), per need, per cell — the Question trigger is grievance > compliance.
- **Bar breakdown dropdown** (2026-11-09): every bar (Opinion, Subsistence, Grievance, Compliance, ...) is a **dropdown** listing the **5 largest positive and 5 largest negative contributions** to the value, each labelled with its **source module** and linking to the Decision Log entry or stock behind it. Extends the Why? decomposition; the full breakdown stays one click deeper.
- **Why? decomposition**: any grievance or Opinion-toward-Government breaks into
  need shortfall (consumption cascade), Fairness gap, decaying entitlement-loss
  modifiers, attributed discontent (linked Decision Log entries × awareness),
  war harm and occupation. Entries link to their source action.
- **Preference radar**: five Portrait axes, cell Preference vs. the Government's
  observed Portrait; the gap is the alignment term.
- **Claimed vs. delivered**: every Duty shows claimed amount against
  `claimed × involuntary_compliance`.
- **Flow view**: the Economics resolution order as a flow diagram (production →
  Land split → Requisition → cascade → taxation → debt service → Ledger →
  upkeep shortfall), for the current scope.
- **Escalation chip**: per (cell, need), the banded rung with momentum and
  enter/exit thresholds; marked "acts next turn" where the one-turn lag applies.
- **Negotiation meter** (2026-11-10): during a diplomatic negotiation or a Peace Conference, a meter shows the **other side's satisfaction** with the current terms and a marker for its **walk-out threshold** (Diplomacy's Negotiation Session). Exact in alpha; stamped `estimated` once fog-of-war exists. A **Withdraw** button carries a tooltip warning that withdrawing ends the negotiation, that a new one must start from scratch, and, when the withdrawing Country is the stronger party, that it leaves a decaying Reputational Leverage mark.
  - **Where it renders (2026-12-01; confirmed 2026-12-03)**: a **Negotiations card** in the Diplomacy workspace's **Negotiations** tab (moved out of Treaties, designer 2026-12-28), one row per Negotiation Session of the Country — the table of terms (each side's, the player's own removable), both sides' sign-offs, the meter, and for a closed session its outcome (installed or struck terms with the reason, who withdrew, the mark). It offers one action, **open** (designer 2026-12-27): putting, removing, accepting and withdrawing are done on the Negotiation Screen. The Withdraw warning above is shown by **Leave the talks** there, before anything is sent. The meter reads 0 to 100%: 0% they leave, 100% they sign.
  - **Peace Conference rows (2026-12-03, confirmed)**: a Peace Conference is a row of a card of its own in the Negotiations tab, also reachable from the War tab through **Peace Conference…** (offered for any active war between two Countries; opening is not gated). Each term shows its **class** (obligatory or optional) and whose it is; the player's own terms are removable. **Sign off** is an explicit choice on the screen (editing the table signs nobody off and clears both sign-offs, shown as such), and it goes through the gating panel because the `war` Veto gates it: a refused sign-off shows the holders that refused (a message of kind "order refused"). A recipient chooses which optional terms to accept when signing off (none ticked = all). The meter shows the other side's satisfaction (its `peace_evaluation` of the obligatory terms) and walk-out threshold as for any session.
  - **White Peace (2026-12-03, designer)**: when the table holds no obligatory term and no accepted optional term, the row is headed **White Peace** instead of an empty list, with the explanation: *"Both sides end the war with no terms: no province changes owner, no treaty is made, and every occupation ends so that occupied provinces return to the control of their owners."* It can be signed off like any other table. A table that holds only optional terms reads **White Peace unless an optional term is accepted**. The label is drawn from War's derived `white_peace` readout; the UI never shows this case as a lack of terms and never explains the shared session mechanic (Rule 13).

### Scope Breakdown (2026-12-27)
Designer: when looking at a cell, a Region or the whole Empire, the player sees what exactly makes up its needs, Opinion and income. Shown in the **right window**, on the Map and in **Polity > Estates**, never above the Estates table (nothing selected: the global Scope, but on the Map with the whole Empire in Scope, as when the game opens, the window only asks the player to select a province; a province: the people of its Region; a Region; a cell).
- **Needs**: a material need lists every good it consumes as *got / required*, which alternative was eaten, and why the rest is missing (sold out, could not afford, no market access). A non-material need lists what raises or eases it. A need that nothing in the game moves yet is named as **not simulated**, never shown as satisfied.
- **Opinion**: the 5 causes that raise it most and the 5 that lower it most; they are parts of the real value, not estimates.
- **Income**: gross income of the last turn by good sold and by other source; **taxes paid as an amount and as a share of income**, against what the law requires, and as a share of the Country's tax revenue; other spending. New loans are not income.
- Amounts are summed over the cells. Levels are averaged by population, as in the ledgers, and the worst cell is linked.
- A foreign covert influence shows as "rumours of unknown origin" **(proposed)**.
- Amounts are those of the last market phase; before the first turn the panel says so.

### Negotiation Screen (2026-12-25)
A modal screen for the talks with one Country, or for the Peace Conference of one war. Opened from the Diplomacy workspace, the Country card, the map menu or a debate; it needs no open session, because sending the first terms opens it. **"Put term" and "Accept" exist nowhere else** (designer 2026-12-27).
- **Estimate the next turn** shows, without and with the table: production, treasury and needs met of both sides, and **what the two trade with each other and the tariffs on it** (2026-12-29). When no figure changes, it says so, and that the two trade nothing if that is why.
- **Sides**: the two sides, each with its participants around it (`diplomacy__kb.md`, Negotiation Session), and their approval: **0% = they leave the talks, 100% = they sign** (an AI Government signs by itself at 100%).
- **Choosing the talks** (2026-12-27): the list holds only Countries with open negotiations, and in a second group the wars. New talks are opened from a separate control beside it, or from the Country itself (its card, the map menu).
- **On the table**: every term, who put it, obligatory or optional (Peace Conference), and how much it moves each side's approval. Your own terms can be taken off or changed; the other side's optional terms can be accepted.
- **Terms you can add**: every kind the rules allow, in groups (trade, security, status, demands; in a Peace Conference also provinces and sanctions; in an internal war the Rights and Duties, better or worse for the rebels than now, secession, and complete surrender). In a Peace Conference each is **Obligatory** or **Optional** (names by the designer, 2026-12-29). **Ticking a term puts it in the draft and opens its details**; there is no button per term. A term that is impossible now is greyed with the reason.
  - Tariffs and embargoes: one value for all goods, then a breakdown with a slider per good. Beside each good stands the tariff in force on both sides and last turn's trade.
  - A third Country (the goal of a coalition, the target of an embargo) is chosen only among those that border a party, are at war with one, or are bound to one by a treaty or a casus belli.
- **Trade terms** say which goods the people at either border lack and the other side sells, and what still stands in the way of a completely open border (2026-12-29).
- **Unilateral actions** (designer 2026-12-29): a box of its own below Terms you can add. Choose who does it and toward whom (the other side, or a third Country that matters to the deal), then tick acts as on the Foreign Action Screen. What is ticked for another pair stays in the draft. Not offered to rebels.
- **Provinces** (Peace Conference only): on a map or by Region, both ways; the land of a dependency is offered where its overlord may cede it. One button takes the whole land of the side, occupied or not, another all that is occupied (2026-12-27).
- **A beaten side** (`war__kb.md`, Rule 46b; 2026-12-27) is named at the top: it must accept any terms and cannot veto them. A beaten player is told the same and has no Leave.
- **Demands of your allies** (Peace Conference; 2026-12-27): for each ally in this war, its obligatory and optional demands, each with a tick that supports it. While an obligatory one is missing, the screen says that this is a separate peace, that the ally fights on, and what it will think of you.
- **Confederation** (2026-12-27): ticks for the joint spheres, and one line per duty for either side, with the amount set beside what the giver has now.
- **A peace that failed** (2026-12-27): when a signed peace did not come about, the message log says why, and the conference shows the same as a warning the first time it is opened after that.
- **What this changes**: for each drafted term, its numbers now and after, and a sentence on where it leads; then for the whole table border openness and the four Leverages of both sides, and on demand a simulated next turn.
- **Leverage**: the four categories, never summed; each expands to its five strongest factors.
- **Terms in plain language**: each kind and axis is written as what it does to whom, never as a kind-and-axis code.
- **Blocked**: a term that cannot be put, or that your own Veto holders refuse, is red with the reason or their names; **Send is off** until it is gone. A Peace Conference your `war` Veto holders refuse to sign can still be discussed, but not signed.
- **At the foot**: **Close** at the far left, before everything else (designer 2026-12-29); it keeps the draft. Then **Discard draft**; **Save draft**, which keeps it and sends nothing; **Send**, which sends the whole bundle with the next turn. Changing a sent bundle makes it a draft again. **Sign the table** is a tick beside Send, in talks and in a Peace Conference: your signature goes with the proposal (designer 2026-12-29). In talks it is set beforehand when you send terms (**proposed**), in a Peace Conference not. **In talks another Country opened and signed, the tick for your signature is set beforehand** (designer 2026-12-29); you may take it off, and nothing is signed before Send. In a Peace Conference it is never set beforehand. **Leave the talks** shows its cost first.

### Foreign Action Screen (2026-12-27)
Its name in the game is **Unilateral act** (designer 2026-12-27). A modal screen for everything your Country does toward another one **without its consent**, opened from the same places. It follows the same steps: tick, set, see the consequences, send once.
- **Trade**: a tariff on their goods and an embargo, each for all goods with a breakdown per good; the embargo also for chosen Regions of theirs.
- **Pressure**: close the border to workers, deny recognition of their causes for war, end treaties you have with them (each names what breaking it costs).
- **Goodwill**: money for better relations, a gift of goods from one of your provinces. The sliders end at what you hold; for money that is the treasury and the balance expected for the next turn (designer 2026-12-29), and beside it stand what their Government takes in a turn and the sum above which more has no effect.
- **Rebels and dependencies**: recognise or guarantee their rebels, impose titular Nations on a dependency. Listed only where it applies.
- **War** (designer 2026-12-29): call them to a war of yours, with what they would answer now and why; intervene in a war of theirs. Listed only for Countries bound by a treaty (`diplomacy__kb.md`, Calls to war).
- **Joint decisions** (2026-12-27): decisions of a confederate waiting in a joint sphere, each with a tick to veto it. Listed only while there are some.
- **Covert**: propaganda and influence in one of their Regions, with the labour needed to have an effect.
- **What this changes**: the treasury, tariffs, border openness, goodwill, Leverage and the causes for war they would hold, now and after, for the whole bundle.
- An act that a Veto holder refuses is red with their names, and Send is off until it is gone.

### Debate Screen (2026-12-26)
A modal screen like Negotiation, opened from Polity > Questions, with a shortcut in Polity > Apparatus.
- **Tabs**: one per deadline, earliest first; a tab holds every open debate ending then (the package, `administration__kb.md`).
- **Your package**: endorsed or added measures in **green**, an AI Government's own in **orange**; at the bottom, dotted, measures proposed for an earlier deadline and not implemented, explained on hover.
  - **Edit** (designer 2026-12-27) opens a measure of the package with its own values: who, how much, how long. The changed measure takes its place, and vetoes, vote and prognosis are worked out again. A measure with nothing to set, or one made on another screen, has no Edit.
- **Persuasion** (designer 2026-12-28, place 2026-12-29): a window of its own below the measures wanted by the estates, between bold lines, one row per issue: Persuade, or the amount with its cost, Edit and remove. (`administration__kb.md`, Package.)
- **Wanted by the estates**: orange until endorsed. Nothing is added by itself. Endorse is a toggle: a second click takes the measure out again.
  - **Usual demands** (designer 2026-12-28; `internal_politics__kb.md`, Usual demands) stand first, with their rank as a number. Demands beyond them stand below without a number and without an explanation (designer 2026-12-29), only when the usual ones together would not settle the issue.
  - **Select all proposed** (designer 2026-12-29) puts every demand of the list into the package; a vetoed one is red there as usual.
  - **One demand per type** (designer 2026-12-29): of demands of the same type (the same law, the same good) only the one with the more general scope is shown, for all the issues it answers. **Taxes are always all shown.** Demands for different people, none of which includes the other, stay both. The player's own package is not thinned out.
  - **Sending the levy home** (designer 2026-12-27; `internal_politics__kb.md`, Requests) stands here with its reasons in numbers: the men under arms and how many come from the raisers, the goods they use up that the raisers lack, and the Countries that threaten yours. It is also in Measures, War and peace.
- **Measures** (designer 2026-12-27): one window with every measure, grouped by field (economy, law and estates, diplomacy, war and peace). Fields and their subgroups are **expandable**. They show names only; picking one opens its details over the screen. No typed text.
  - **Who** (measures with a target): filters by Nation, Estate and Region, or only the raisers; one tick in each row is one cell. A map shows the affected provinces.
  - **Sliders** for taxes, tariffs, requisitions and sized Rights and Duties, starting at the rule in force. An untouched one, or **Don't change**, leaves the rule alone. Subsidies have a slider and an exact field; price limits are number fields beside today's values, empty = don't change.
  - **Numbers to go by** (designer 2026-12-27): every measure with an amount shows what the amount is chosen against, and what the chosen one does. What the game does not compute is said, not guessed.
    - Taxes: a rate that is not touched is left out of the measure and stays as it is (designer 2026-12-29). Shown: what the people sell and own, what the tax brought, the most the new rate brings, how many groups already lack money to survive.
    - Tariffs: two sliders per good, **External tariff** and **Internal tariff** (2026-12-28). External: price, what crossed the border last turn, what the rate brings and how much of it the own people pay. Internal: what passed between the own Regions last turn and what the rate brings. The Trade tab lists the goods that passed between Regions inside a zone, and the ledger books the two tariffs apart.
    - Price limits: price, amount made, the share of the need that is missing and why, the price at which those short of money could buy all of it (half missing = half the price), the treasury share they may use.
    - Subsidies: target groups like taxes (designer 2026-12-29: several Regions, Nations, Estates, cells, with the minimap), the subsidies in force with the people who get them; what people would pay and what the makers would get, how much of the demand these makers cover, the subsidy at which those short of money could buy all they need, cost per turn, the treasury share (`economics__kb.md`, Government levers). Where the market has sold out, the screen says that a lower price does not help.
    - Requisition: what the people made and what the share takes. Levy: the men who can be called up. Duties without an effect beyond Prestige say so.
    - Buying, selling, storage, trade roads, incentives, labour reform, minting, loans, border, mobility, policy toward a Nation, resettlement, expulsion, persuasion: today's value, the result, the cost against the treasury, and the limit that stops it.
  - **Rights and Duties**: separate measures; an entry that is only granted or forbidden offers Add / Don't change / Remove.
  - **Grant goods** shows, for the chosen people and per consumption item, how much is missing each turn, and what the Government holds. **Grant wealth** shows the wealth they need to buy what they could not afford to survive. Both can promise more than the Government holds; the screen names the part that is owed. Nothing missing: a green 0 and "This scope doesn't need help".
    - What was bought last turn counts as covered; what was granted does not, because the grant ends.
    - **How long, and an order** (designer 2026-12-27; `actions__kb.md`, Government spending): the number of turns, 0 = only once; a box **Place government order**, ticked by default (designer 2026-12-29: goods the Government obliges itself to give are ordered by themselves), with "as much as is needed" or a set number, over a number of turns. Per good the screen shows the total, the stock, what is promised and on order, and what must still be bought at what cost. Running grants are listed in Polity > Government, each with Stop.
    - A grant is split by population, so the amount that reaches everyone in need is shown too when it is larger.
    - Goods missing because the market sold out, or because the people may not use it, are listed under Grant wealth as shortages money does not mend.
    - Before the first turn the amounts are unknown, and the screen says so.
  - **Forgive debts** shows the total owed, every creditor and every debtor, with each amount against that party's income last turn.
- Percentages are shown on 0–100 in every form.
- **Collapsed at first** (designer 2026-12-29): the package, the wanted measures, Persuasion, Measures, the prognosis, the issues and the gains and burdens are all closed until the player opens them; a number beside the title tells how much is inside. What the player opened stays open. "What the estates think of it" is not closed, because its map is always visible.
- **Decide** (designer 2026-12-27): **Discard draft**, **Save draft**, **Accept** and, while turns are left, **Accept and speed up** at the foot (`administration__kb.md`, Package). Before speeding up the foot tells how many turns are skipped and who takes which grievance for it. Changing an accepted package makes it a draft again. The foot says when the saved draft will be accepted by itself, and whether there are changes that are not saved (designer 2026-12-29). **Close** leaves the window without saving; the measures are still there when it is opened again.
- **Veto**: a measure that will be vetoed is red, with "veto by" and the cells. Accept is off while one is in the package, or while a weak Veto stands that the vote does not override; **Force through veto** (designer, 2026-12-28) stands beside it, except against another Country. The screen says when the majority is against the package and its decision is obligatory.
- **Warning**: a panel fixed above the scrolling body tells who gains grievance if nothing is decided in time (only while the package is empty and no saved draft can be accepted, designer 2026-12-30), why a saved draft could not be accepted, and which issues the measures do not reach. It also tells how many people are expected not to comply, by form (take up arms, refuse taxes and duties, petition and hoard), with the measures and without them (designer 2026-12-29); the numbers are those of the prognosis.
- **Prognosis** (designer 2026-12-27: short, no tables, one turn only: **the first turn after the debate ends**, whether that is the next one or some turns away): what to expect with the measures in the draft, or with nothing decided when it is empty. Vetoed measures are left out.
  - **Numbers of people only** (designer 2026-12-27), each beside today's and, for a package, beside the number without it: **satisfied** (no grievance as large as a Request), **not satisfied, but they comply**, **not complying**. Everyone is counted once.
  - **What those who do not comply will do**: petitions and hoarding, refuse taxes and duties, take up arms, or nothing yet; each group counted by the worst form it may use. A row opens to the groups by Nation and Estate.
  - One closing line: how many people the package leaves better or worse off than no decision. If nobody, the screen says so and names what people under debate still lack and why.
  - The screen does not tell how the numbers are found and shows no progress; a number that is not ready is dots. (The real turn engine plays the turns with the queued orders, once with the package accepted now and once without a decision.)
  - A measure that would not be carried out is named with the reason.
- **Issues**: gap, people, raisers, assembly; Why by Region.
- **What the estates think** (designer 2026-12-27: first in the right half): the share of the voting Weight in favour, voters, and a **mini-map** of the Country. Greenest = the Region whose people like the measures most, reddest = those most unhappy; pale = it leaves them as they are. The colours are relative to the strongest feeling. The map is **always there** (designer 2026-12-29); without measures to judge it has no colours. Below: gains and burdens, harm to debates outside the package.
- **Gains and burdens are one balance per cell** (designer 2026-12-29), in debates and in the Council and Assemblies: who gains 0.5 and pays 0.3 stands under Gains with 0.2. Nobody stands in both lists; whose balance is nothing stands in neither.
- **Laws under consideration** (designer, 2026-12-28; `administration__kb.md`): on the same screen, each in a tab of its own. The package starts with the law; "Wanted by those against it" offers what would win them. At the foot: **Withdraw the law**, **Leave it to the vote**, **Accept**.
- **Petitions** (`internal_politics__kb.md`, Requests; the name in the game is the designer's, 2026-12-28): debated on the same screen, marked as a petition, with no penalty warning and no extension. Polity > Questions lists them in a card of their own.
- **State** (designer 2026-12-28): the lists of Questions and Petitions have a column *state*: **addressed** (accepted, decided, in debate, or handled as routine) or **unaddressed** (not in debate, or waiting for a free debate; a petition: costs nothing), with the reason beside it.
- **Not yet**: Defence and Claim, goods causes and zones, non-goods Why views, market forecast.

### Workspace Specs
**Polity**
- *Questions*: all live Questions sorted by severity with an **attention line**
  at committed Coordination; above = on the slate (Threshold Meter per Question),
  below = neglected. Routine-tier Questions show as a count with the continuous
  Coordination overhead. A debated Question opens the Debate Screen. Opening a Question shows its derived, Question-scoped
  groupings (blocs) with stance, momentum, rung and available actions — never
  presented as persistent entities.
- *Council* (designer, 2026-12-29): two subtabs, **Council** and **Assembly**, each with a list of the matters before it: Questions, petitions and the player's laws. A row shows its **state** (in debate with the turns left and how the vote would fall now, passed, decided, lapsed, waiting), the **interested groups** (who raised it; for a law who votes on it, for, against or divided) and the **scope**, the Empire or the Region. Open debates come first and open from the row; decisions about to take effect stand above with **Overrule**. **The right window shows a mini-map of the Country (designer, 2026-12-30)**: on *Assembly* the Regions that have an Assembly, on *Council* the whole Country when it has a Council; each province is **coloured by the share of its people who hold seats** (designer, 2026-12-30): red = 0%, light blue (Council) or dark purple (Assembly) = 100%; where the body does not exist nobody sits (proposed), and Regions with an Assembly have a thick border (proposed). The hint tells the share, how many people hold seats and who claims an Assembly. **A click on a Region opens the window "Council and Assemblies" with the opposite of what is there already chosen**: found where there is none, close where there is one. The Council is one for the whole Country, so there a click on any Region turns the Council itself.
- *Estates* (designer, 2026-12-29: each row also shows the **tax income** from that cell, sales and wealth taxes together, as collected last turn; "—" before the first turn; in brackets what the law asks and the government did not get, red when above 0, with the reasons on hover: out of reach of Control, refused, no cash; designer, 2026-12-30): Nation × Estate × Region matrix (Scope-sliceable) of bullet bars
  and a Why? drill; Opinion-toward-Government, Prestige/Weight, awareness,
  Foreign Standing, Preference radar, Rights/Duties, Control Allocation
  affecting the cell.
- *Nations*: see the Workspace block (derived readouts only).
- *Laws* (designer, 2026-12-28: every law window follows the Interaction Principles): the matrix below, and **one window for each law** (designer, 2026-12-28; it replaces the one window for all laws). A cell of the matrix opens its law with these people chosen; the name of a row, every law in the menus and a debate open the same law. "Change laws", below the table (designer, 2026-12-30), lists all laws by group, each opening its own window.
  - *Opened from Polity > Laws* (designer, 2026-12-29): a law that is there or not starts with the **opposite** of what the target groups have now, so that only Enact is left: Take away where all of them have it, else Grant (On / Off for a Duty). It follows the target groups until the player sets something; "Don't change" takes it back. Sizes, rates and prices start unchanged. The Veto window holds all kinds, so nothing is chosen at the start: a click on the name of a kind chooses its opposite (None where somebody has a strong or weak Veto, Weak where nobody has one). The windows with several separate choices (Council and Assemblies, nations, merging) also start unchanged.
  - *Laws with a window*: every Right and every Duty; Veto (all kinds together); the Council and the Assemblies; taxes (both rates, one law); tariffs; subsidies; price limits; open border; central planning; ruling nations; the policy toward each nation; demands for autonomy; limits on moving between estates; merging equal estates.
  - *Left*: the target groups (filters and map; not for a law of the whole Country), then the law. In a debate the Rights and Duties are listed by group under Measures, and each opens the same panel.
  - *An entry* has a name in plain words, one line on what it does, how many of the target groups have it now, and ready choices: **Grant / Don't change / Take away / As the wider law** (the last only where these people have a law of their own). A Duty that is there or not (the Oath of loyalty) says **On / Off**. A size is a slider with a number. Under it stand what it means for these people (men called up, debts, tolls, purchases) and the change of their Prestige; people a wider law does not reach are counted. An entry that only counts for Prestige so far says so. A Right that names a list (goods without tariffs, open trades) shows a tick for each and one **(un)select all**.
  - *Right*: every chosen law with its check. An impossible or vetoed law is red and blocks the button; a veto of one's own cells has the button **Force through veto**, which says how many people will resent it and how much; a foreign one may not be forced. A law that a weak Veto objects to and a body debates is not blocked: the line names the Veto and the two thirds it takes. "Keep these and choose for other people" sets the same law for another group in the same bunch.
  - *Lists* (designer, 2026-12-28): Skilled work for the state names its goods and Corvee its labour pools, each by ticks under the slider with one (Un)select all, as Freedom from tariffs and Access to skilled trades do.
  - *Requisition* (designer, 2026-12-28) has **a slider for each good**, and one for all goods that sets every one of them. Each line shows what other laws take already, what this law takes, both together (requisitions add up), what that brings a turn and what is in stock. The sliders are the law for exactly the chosen people; a good that is not touched stays as it is. A shortcut from Economy opens it with its good on top.
  - *Labour pools*: The Corvee window has ticks for the **Suzerains** (designer, 2026-12-30): every estate that lives beside these people, except their own, and the state, starting with those in force; with no estate ticked the work is the state's. Beneath stands who earns: for one estate how many people, for several the share of each in per cent. Each pool shows the workers you can reach; beneath stand the income these people lose and the reminder that they buy their own food.
  - *Names* (designer, 2026-12-28): the Duty is called **Corvee** on every screen, not "Forced labour", and **Requisition** keeps that name (not "Feeding the army"): goods taken by force for the Government's own purposes, of which feeding the army is one. There is one Requisition: the Duty, with its share for each good. The two tax rates stand in the matrix as two rows, **Tax (Market)** and **Tax (Wealth)**; they are still one law, made in one place.
  - "Lay a Levy Duty" on the Levy tab opens the window of the levy. The map of the target groups takes clicks wherever it stands: a click chooses the Region.
  - *Duties passed on* (designer, 2026-12-28): under each Duty that suzerains can pass on stands how much of it others may have to do in their place, with the sum behind it. The mobilization window says how many men go in the place of their suzerains.
  - *Say in government* (designer, 2026-12-28): the Council seat stands first, the Assembly seat below it, each with ticks for its domains and the choice whether its decisions are consultative or obligatory. "Council and Assemblies" founds and closes the Council and, by Region, the Assemblies (Regions with a claim are marked). **Veto** opens every kind of Veto in one window, one entry per domain with Strong / Weak / None (designer, 2026-12-28; it does not unfold). The matrix has one Veto row, whose button and cells open that window.
  - *Decisions* (2026-12-28): what a vote decided and takes effect when the turn ends stands under Polity, Questions, Debates and in Polity, Council, with the button **Overrule** and what that costs.
  - All of this is listed under **Rights** (designer, 2026-12-28), in the matrix, the list and debates. Founding holds for the Country, whatever the target groups.
  - *A law that the Council or an Assembly takes up* says which one, for how long, and how the vote would fall now. A tick imposes it by Control. The consequences are then those of the turn in which it is in force.
  - **Reasons of a refusal (designer, 2026-12-29)**: a law that can not pass always says why: what makes it impossible, or whose Veto refuses it and which Veto that is. **"Why they refuse"** opens a bar for each cell that refuses, or that votes against in the Council or Assembly. The bar is as long as what stands against the law (its cost to them, a Government rich enough to pay instead); the green parts are what makes them let it pass (the trust all start with, how much of the burden others carry, a crisis or need it answers, what it gives them, a war), and the red rest is **what is missing** for them to agree. Those nearest to agreeing come first. The debate and the order forms show the same.
  - *Consequences next turn*, of the whole bunch and worked out by the real turn: per Estate and in all, burden (taxes and goods taken), grievance, Opinion, output and Wealth, each with the part that comes from these laws, and how many people petition, refuse or are ready to take up arms. One button enacts everything.
- *Laws matrix*: Rights/Duties entries (rows) × scope columns. Each
  entry shows its effective value and whether it is inherited or overridden
  (per the scope ladder and Precedence flag, `internal_politics__kb.md`); silence is shown as "allowed (default)". Edits go
  through a reform draft. Convergence distance between cell pairs is a readout.
  - **Columns** follow the scope ladder: Cell, Nation, Regional-Estate, Region, plus Estate and Empire columns **only when the technology flag enables them** (hidden in alpha). Laws are set per administrative Region by default.
  - **Pending-law lighting**: a Laws cell whose entry has a queued reform lights up for the scope it was drafted against — **green** if the preview says it will apply next turn, **orange** if the preview says a Veto holder would refuse it (it only passes if forced through Control). **(proposed reading of green/orange)**
  - **Predefined value choices**: the Value control is generated from the entry's declared value type in the ruleset — boolean Rights → Granted / Forbidden / Inherit; enumerations → dropdown of the declared options; scalars → slider over the declared range; **Veto** → per domain Strong / Weak / None. No free text; raw JSON only under Debug Mode. The offered choices and the scopes offered are exactly those the entry declares for its scope group. **(proposed reading of "same as the right/duty scope group has")**
  - **Narrative description**: the reform popup shows, for the selected Right/Duty, **one narrative paragraph, without mechanics**, saying what the entry changes in the world. Authored as `narrative` text on each `ruleset.rights[id]` / `ruleset.duties[id]` entry (content still to be written).
- *Orders for goods* (designer, 2026-12-27; on the Government tab): the good, the amount a turn, the number of turns or until cancelled, and where to buy: the Empire, Regions (ticked, or clicked on a mini-map coloured by what each has to sell) or cells. With goods of that kind promised, the amount a turn goes up to **150% of all that is promised** (designer 2026-12-29). Beside it what is in stock and on order, what is promised, for sale there, the price, what one turn would buy and cost, the total and the Ledger. Below it the running orders with what they bought last turn and so far, each with Cancel.
- *Government ledger* (designer, 2026-12-27; on the Government tab): last turn's **income and spending** by cause, each with its share, and, in a card of its own, the **taxes received**: how much of what the law asks was collected and why the rest was not (out of the Government's reach, refused, no cash), by tax, and by Estate, Nation and Region with the share of their income it took. Before a turn is on record (a new game, an old save) both cards show an **estimate for the coming turn**, marked as such, never an empty card. Below them the **obligations**: every line the Government pays (`actions__kb.md`, Government spending), in the order it is paid. The order changes by drag and drop or arrows, the guaranteed amount is a number (empty = all that is due), the share of the rest a slider; when the shares pass 100% the other lines give way in proportion. Moving the slider of a line paid in full turns it into one paid by share. **Every change applies at once; there is no Apply button.** Each line shows what it would get now and what it got last turn; a promise shows what is still owed and since when. This replaces the Spending Dial in Apparatus.
- *Government*: Ledger summary, observed Portrait (action record), amalgam
  readout (whose wishes the record serves), Emergency Powers status.

**Apparatus** (a tab of Polity, before Government) — pool blend producing C/C/O (labour per pool), Allocation Dials
for Control and Observation, Emergency Powers commitment with its derived
per-turn cost, Government propaganda draw on Coordination, audit/investigation
events, border/customs policy, the order/administration split of Control, a shortcut to open debates.

**Economy** — Pools: 20 pools as stacked bars across production/admin/army with
the claim priority stack; Goods & Prices: Balance, Supply & Demand (below); Trade (below; a tab of its own again, designer 2026-12-29; the
Trade Zones tab is removed, its information being in Trade, designer 2026-12-28); Flow: the flow view;
Ledger & Credit: spending Allocation Dial (floors = upkeep, surplus to discretionary, reserve floor, sink = keep), Borrow/Default drafts, obligation records, net position;
Money: `price_level`, fineness per issuer, Mint draft.

**Goods & Prices (2026-12-27)**, two subtabs, all for the last turn:
- *Balance*: per good the stock with the balance in brackets, green for a surplus and red for a shortage; **supply** (designer 2026-12-28: production plus what trade brought in, the parts on hover; replaces production); demand; the balance again as its own column; average price. Demand = what people spent and lacked + what workshops used up + what armies asked for. The balance is supply minus demand and minus what trade took away. Goods passed between Regions that are both shown count as neither. Clicking a good opens it in the other tab. It has the same good filter, Regions and minimap as Supply & Demand, and they share what is picked (2026-12-27, replaces the province or Region picked on the map).
- *Supply & Demand* (reworked by the designer 2026-12-27):
  - The **good filter** picks a group of goods first, by tier (Raw, Semi-processed, Light, Heavy, Transport) or by need (Subsistence, Comfort, Luxury), then a good of it or all of them (designer 2026-12-28); it is the same in both subtabs and in Trade. It and what the details are listed by (cell, Nation, Estate, Region) stay fixed at the top of the page.
  - The **right window** holds, in place of Details, the Regions (any number; none = the whole Empire) and a **minimap** of the Country. Provinces are coloured by output of the selected good, or of all goods by worth: green where more is made than spent, red where less; the deeper, the larger. Ticked Regions are outlined; clicking a Region ticks it. Workshops and spending are recorded by Region and shared over its provinces by population.
  - **Breakdown table**, one row per good: stock (second column), balance (named total until 2026-12-29, designer), produced, spent, internal trade, external trade, wealth generated, wealth taxed. Balance = produced − spent + trade. Trade is a plain number here; its routes are in the Trade tab. Wealth generated = what the makers sold it for. Wealth taxed = the market tax on those sales + tariffs paid on the good; the tax on Wealth itself belongs to no good.
  - **How goods are made** (designer 2026-12-28): every good made from others with what it was made from, what it was used to make, what held it back (an input that ran out, too few workers) and its workshops. With one good selected: the inputs for one unit, used, in stock, their balance and how much of the good was made of each; the goods made from it with what each used, how much was made, stock and balance (designer 2026-12-29); and what its output depends on: need met, workers and what else they make, yield of the land, workshops, Government planning, subsidy, price.
  - **Shortcuts** (designer 2026-12-28), beside the filter here and in Balance: Requisition, Subsidies, Grant goods in kind and Build workshops, each opened with the selected good and, where it has a Scope, the ticked Regions.
  - **Production** and **Spending** by cell, Nation, Estate or Region, always shown: for one good by amount, for all goods by worth with the goods listed; spending is split into the people, workshops and armies.
  - With one good selected, also the people's need for it, what is missing, its cause and a state.
- Trade is recorded per zone, so a ticked Region shows its zones' whole trade.
- State of a need **(limits proposed)**: decent from 95% met, short from 50%, below that starvation (subsistence) or severe shortage (comfort, luxury).
- What the game does not record is said on the screen. One figure is worked out instead and labelled so: trade between Countries inside a zone they share (Economics, Trade-Zone Edges).

**Trade (designer 2026-12-27)**, a tab of Economy (designer 2026-12-29), tables in the left half of the screen and a map in the right half, all for the last turn; the good filter is the one of Supply & Demand:
- *Stock*: a short table per good and nothing more: amount traded within trade zones, between the Country's own zones, export, import, average price. Traded within a zone = what was spent there less what arrived from other zones and Countries.
- *Internal trade*: good, from zone, to zone, amount, worth, price at both ends, local tariff (%), tariffs paid, and the cells that receive them.
- *External trade*: each good once per pair of Countries, from the one that sends more: its export, its import and the balance (green in the player's favour, red in the other's), prices, export, import and local tariff (%), tariffs paid both ways, the Countries and cells that receive them, and the zones it went through.
- Pointing at a row of internal or external trade enlarges its arrows on the map and fades the others.
- Boxes are as wide as the tables in them; the page scrolls sideways.
- The map opens on the player's own land and can be zoomed out to the whole world (wheel, drag, buttons; designer 2026-12-28); it keeps its place until the page is left for another Country.
- *Map*: land coloured by trade zone, Country borders as thick lines over it. An arrow per net flow between zones, and a dashed one between Countries inside one zone; red at the end the goods leave, green at the end they reach, thicker for more.

**Build workshops (designer 2026-12-28)**, a window reached from the shortcuts above and from Economy › Building on the map: a good, a number for each Region, and Regions by tick, table or map. It shows how much of the good is made now and after, its balance now and after, the goods it is made from with stock, supply, demand and balance, and per Region what a workshop would add and why, the workers left for it and how many can be built. The map colours the Regions where it adds most, or saves most raw goods when all that is needed is made already.

**World**
- *Relations* (merged with the Mirror 2026-12-27, designer): one row per Country with the state of affairs, the tie (**Neutral** when there is none, designer 2026-12-28), what you think of them, what they think of you, **Export** and **Import** (designer 2026-12-29, left of the causes for war since 2026-12-30), their causes for war, and their share of world power. Export and Import are the worth of what your people sold to and bought from that Country last turn, with its share of your people's income in brackets. **A row opens in place** on the reasons: the standing reasons for distrust, every remembered act with its turn, the alliance, how its people and its Government see your record, and its causes for war against you (state, structural, event). Below stand, on the left, **Ties**: the ego-centred treaty graph, where a click on a Country marks it and shows its card in Details (four Leverage readouts, never summed, CBs of both sides, treaties); and on the right **Portrait** (both 2026-12-27, designer): the observed Portrait as a **rose**, five axes, each with its two poles facing each other, named by the nouns of Internal Politics: Extraction and Investment, Homogenization and Pluralism, Fervor and Secularism, Ruthlessness and Restraint, Conservatism and Reformism.
- **Opinion between Countries is shown from −100% to 100%** (2026-12-27, designer): 0 is indifferent, a bar from the middle, left and red for bad, right and green for good. It is the one share that does not run from 0.
- *Countries*: the table has a column **Relations** (2026-12-27, designer) with one state per Country: war, overlord, dependency, confederation, alliance, military (benevolent neutrality, 2026-12-28), rivalry, cooperation, wary, or a dash. The first that applies counts. Since 2026-12-28 the opinion includes standing distrust (`diplomacy__kb.md`, Suspicion). Rivalry: a sanction between the two, or either thinks very badly of the other (about −33% or lower). Wary: a cause for war between the two, or either thinks badly of the other (about −10% or lower). Both confirmed by the designer 2026-12-27. Column **Nation** (designer 2026-12-29): the titular Nation in bold **with its share of the people** (designer 2026-12-30), then in brackets every other Nation with over 10% of the people, with its share.
- *Treaties* (reworked 2026-12-27, designer): treaties in force as sentences, each with **End…**, which opens the Foreign Action Screen on it, and one button above them, **Open negotiations…**, the same as in Negotiations (designer 2026-12-29). The **type** of a treaty is named beside it; **benevolent neutrality is of the type Military, not Alliance** (designer 2026-12-28), here, on the Negotiation Screen, in the column Relations and in the Ties graph. A defensive pact, a standing offensive alliance, a coalition and a guarantee stay Alliance.
- *Negotiations* (2026-12-28, designer; moved out of Treaties): offers waiting for an answer, **the Negotiations card** with the talks, a **Peace Conferences** card of the same shape, and offers outside the talks. The War tab keeps its shortcut to the conference of each war. Both cards are read only: who, what is on the table, who signed, how ready the other side is, the outcome, and White Peace. **Open negotiations…** (designer 2026-12-29) opens a window with every Country in columns by its tie with yours (War, Rivalry, Wary, Neutral, Cooperation, Military, Alliance, Confederation, Dependency; empty columns are left out); one is chosen and **Propose negotiations…** opens the talks, or the Peace Conference while at war. The other buttons only lead to a screen: **Peace Conference…** (while at war), **Unilateral act…**, **Open**. Toward a Country you are at war with, **Negotiate…** reads **Propose Peace Conference…** everywhere, and **Open Peace Conference…** once a conference is going on; **Declare war** is not offered against it (2026-12-27). An offer from an AI Country is a row of the card and is answered on the Negotiation Screen. **The hold time is a setting of the interface: after the alpha the player will be able to change it**; there is no settings screen yet. **Leave talks** (designer 2026-12-30) stands beside Accept, is held the same way and for the same time, and leaves the talks next turn; its hint says so, and when the stronger side leaves, that the other will think worse of it. A beaten Country cannot leave. **Your consent is asked** (2026-12-30): a card at the top with every treaty a dependency or confederate of yours cannot sign without you, with Accept and Refuse; it is also in the log and under Session. **Accept** (designer 2026-12-29): every open negotiation, every Peace Conference and every offer outside the talks can be accepted from its row. The button works only when it is held for 0.8 seconds (designer 2026-12-30; before: 1.5), filling up meanwhile; letting go earlier does nothing. It signs the table as it stands, optional demands included, and nothing of an unsent draft. Where it cannot be done (nothing on the table, already signed or sent, your estates veto it) it is off and says why; in a Peace Conference it warns when the ally's obligatory demands are missing, since that makes a separate peace.
- *War* (2026-12-27, designer; replaces the Wars tab of Military): one card per war of yours. It compares the two sides, allies of the same war included: **strength of the armies**, men under arms, and **total potential** (standing army + levies in the field + levies that can still be mobilized), each split into its parts. **Balance of power**: a perceived estimate from −100% (they win) to 100% (you win) with its parts and a plain verdict, from "You are winning" to "You are losing" **(proposed: armies 40%, potential 30%, land 30%)**. **Population conquered**: for each Country apart, the share of its people living in provinces the other side occupies; both sides may hold land of the other, so the numbers do not depend on each other. A button proposes or opens the Peace Conference. Below: Declare war, wars without you, rebels.
  - **Calls to war** (designer 2026-12-29): calls to you wait at the top with Accept and Refuse, also in the log and under Session. Each of your wars has a button for every Country you may call and says how earlier calls ended; a war without you has one to intervene beside a Country you are bound to.
- *Military*: Army roster/fielding queue (units marked levy or standing), Mobilization controls, the standing-share dial, Supply, garrison priority (scalar dial per Region, War), Tactics/stance dials, Show of Force readout (formerly the Troop Training commitment), War Score
  ledger by cell, Exhaustion readout.

**Military strength in the Country and Empire ledgers (2026-12-25)**: headcount of the standing army + levies in the field + levies that can still be mobilized, so mobilizing does not change it by itself. Military Leverage and AI judgements keep fielded men.

**Diplomacy badge (2026-12-25)**: a message and tab badge for a session opened by the other side, a term the other side adds, or an incoming proposal; once each, never again for an unchanged table.

**Military tabs added (2026-12-24)**
- *Plans*: a form (name, objective, target, setting) creating a Battle Plan (War); one card per plan and one for armies under manual command; armies are **dragged onto a plan** (a per-army select does the same without a mouse); **Auto-assign** shares all armies under manual command among the plans by strength; the **title of a plan is its goal filter** (2026-12-27, designer): name, objective, target and setting stand in the title, always open to change, with no separate window; a change applies at once, and while the new goal lacks a target the plan keeps the old one and the title says so; an army on a manual order is marked. Changes are queued orders, and the cards show the queued state.
- *Wars* and *Peace conferences* (designer 2026-12-29): the same content as the War tab and the Peace Conferences card of the Diplomacy workspace, shown inside Military.
- *Forts*: one row per fortress of the Country (held by it or on its land), however many borders it covers: borders, Region, controller, standing/reduced, upkeep (garrison men under arms), garrison strength and full strength. No build button here.

**Ledger columns (2026-12-24)**
- *Region ledger*: a **dominant nations** column (Rule 46).
- *Empire ledger* (Polity): one row per living Country with the Region ledger's figures (population, grievance, compliance, opinion, Wealth, cells) plus Regions, Nations and provinces counts and military strength.

### Docked Detail Panel (live from owning module)
- **Province card** — terrain, population, habitability, owner, garrison, warehouse, both infrastructure stocks, linked cells; controller and siege/occupation display when contested (above).
- **Region card** — administrative Region summary: cells, hottest child, Observation committed, Control received; the Region's capital province (administrative setting); Mobilize Region / Mobilize Empire controls.
- **Army card** — composition, kind (levy or standing), cohesion, supply%, position/depth, stance, last-turn direction.
- **Actor-cell card** — bullet bars, compliance breakdown, **Control/Observation Allocation affecting the cell with each contributing filter**, Rights/Duties, Why? entry points, escalation chips, Mobilize this cell, its standing share.
- **Country card** — own or foreign; foreign data under visibility stamps. A foreign Country has a section **Trade between your countries** (2026-12-28, designer): last turn's export and import good by good, with the amount, the tariff of either side (external, and what local courts take), the Wealth your people got from the sale (export) or paid (import), what your tariffs brought, and the share of the good in your supply (export; made at home and bought abroad) or in your demand (import).

### Debug Mode
```
DebugMode = boolean, global session toggle
```
Adds a **View Raw** control to every panel/card/dashboard element, exposing the
exact live object already rendering it as formatted JSON — never a separate
copy. Visibility-only, no gameplay effect, except the acts marked Debug (declare war at once; **raise grievance**, 2026-12-27: a slider in Polity > Estates that sets the grievance over one need for the global Scope, with the compliance it has to pass). Free-text/raw-JSON value entry in the Laws UI exists only under Debug Mode.

### Localization (2026-12-29)
Designer. The interface can be shown in any language; the game brings the mechanism, the player or designer brings the words.
```
Language = 'English' | <name>            // English is the default and has no file
LanguageFile = localization/<name>.txt   // one line per text: <key>=<localization>; key = the English text
```
- **Selector** in the top bar, left of "Generate localization": English and every language there is a file for. The choice is kept for the next visit (proposed).
- **With Debug on** any language name can be typed there, or an existing one chosen; and the button **"Generate localization"** shows in the top bar (off for English).
- **Generate localization** creates the file of the chosen language or brings it up to date: every text of the interface (titles, buttons, tooltips, messages, reasons why something is not possible, names of goods, kinds of work, needs, land, laws and Estates, and the proper names below). A key that is not localized yet holds the English text. What is localized is never changed; an unlocalized key the game no longer has is taken out.
- **Values in a text** are written `{1}`, `{2}`: one key serves every number and name. They may be put in any order.
- **Names are listed too** (designer, 2026-12-29): Countries, Nations, Regions and scenarios of every scenario of the game and of the one that is open, their ids where a screen shows the id, short labels, and the words of the data (land, water, states). The same name or Region number (`r12`) in two scenarios is one line.
- The game never translates by itself: a text the file does not have is shown in English.
- **Saving**: the game writes the file into its own folder when it is run with `serve.py`, on the same computer. On any other server (GitHub Pages) the browser downloads the file, and it has to be put into `localization/` by hand.
- Only the game screens (`index.html`) are localized; the Editor and the raw shell are not (proposed).

### Actions (UI-level)
Set Scope / SliceOrder · Scope Back / Forward · Toggle Lens (domain, metric, parameter) · Switch render
(map/regions/table/detail) · Click province/Region/army/cell/Country → Docked Detail
Panel · Select army → click target province (queue move order) · Mobilize / Demobilize (cell, Region, Empire) · Edit standing-share dial · Edit Allocation Dial (add per-cell/aggregate/group entry; floor, priority, surplus ratios, cap, sink; reserve floor on the spending dial) ·
Open/stage Event Draft · Queue to Orders tray · Release/renew in Commitments
ledger · Open the Negotiation Screen, the Peace Conference or the Foreign Action Screen; there: tick terms or acts, set them, Send / Save draft / Discard draft, Leave the talks · End Turn · Run N turns (slider 1–100, ∞) · Open Message Feed / message (incl. Battle Report) · Expand a bar's breakdown · Toggle Debug Mode · View Raw.

## Rules
1. Every workspace obeys the global Scope; Scope uses the shared filter syntax.
2. Slice order is player-reorderable; aggregation: extensive sums, intensive Weight-weighted; aggregates always show the hottest child.
3. A Lens is `(domain, metric, parameter)` with a declared native resolution and never invents data below it; switching lenses is a pure rendering toggle that never mutates or re-derives underlying data.
4. All panel/card content is sourced live from the owning module; UI stores no duplicate state (no stored aggregates either).
5. Cell-targeted and spending dials are Allocation Dials: floors by priority, surplus by ratio, leftover to a sink or idle; changing one is free and applies without confirm. The default unit is the cell; aggregate filters and groups expand per covered cell and show per-cell and total.
6a. The Government spending dial has a reserve floor discretionary entries cannot cross; unspent balance is kept by default; scalar dials (garrison priority, stances) stay plain sliders.
6. Surplus ratio sliders are linked and sum to 100%; the waterline always marks where pass 1 runs out.
7. Commitments are managed in the Commitments ledger; events go through an Event Draft with preview and gating before commit. Several events of one matter are one draft, checked and sent together (Interaction Principles 1-2, 2026-12-27).
8. Threshold Meters clamp beyond the threshold and warn that a below-threshold commit does nothing and is not refunded.
9. Every political, covert or foreign readout carries a visibility stamp; `unknown` is never filled with a guess; preview never exposes unobserved state.
10. No global tension meter, no aggregate Leverage number (the four readouts stay separate), no "Government mood" (Opinion-toward-Government is per cell).
11. Factions appear only as Question-scoped derived groupings; the Government is shown as a resource-holder with a record, never as a person.
12. Escalation and the Government's slate lag one turn; the UI telegraphs ("acts next turn").
13. Skin/skeleton modules (Administration, Diplomacy, War's Peace Conference) keep distinct vocabularies; the underlying shared mechanic is never named or explained in UI.
14. Any screen/panel exceeding viewport height scrolls vertically; the Map canvas alone is zoomed and panned inside its own viewport (Grid (rendering), Map viewport).
15. Edges render identically across lenses; icon/overlay density is threshold-gated.
16. Debug Mode is a single global toggle; View Raw shows the exact object already rendering it.
17. End Turn Preflight is advisory and derived from `preview`; it never blocks, marks estimates, and excludes shocks and unobserved state.
18. Borders: Country bold + Region thin, in every lens (Owner lens: Region bold, Country heavier); foreign Countries are pale and un-subdivided in the Regions rendering.
19. The Scope is always visible on the map (highlight); the scope tree sits under the map.
20. Turn results are a non-modal Message Feed; attention is shown as red badges on the owning tabs.
21. The Laws UI offers only ruleset-declared choices; nothing but numbers is typed.
22. Settlement and army markers are readouts: fortress = triangle, city without fortress = square, Region capital (its stored `capital_province`) = bold circle, army = circle with an arrow for the previous turn's direction; density is threshold-gated (2026-11-10).
23. Armies are ordered by left-clicking the army, then left-clicking the target province; the order is queued with a route preview (2026-11-10).
24. A province held by a Country that does not own it is cross-hatched in the controller's colour; occupation and siege state is shown from War's derived readouts, never stored in the UI (2026-11-10).
25. A battle is one Battle Report message; tactic matchups are highlighted green (proper) and red (bad counter) with a text/icon label, and the enemy side follows the visibility stamp (2026-11-10).
26. Mobilization is offered per Region (primary, any number of Regions ticked, each with its share of the levy; 2026-12-27), per Empire and per cell; the standing-share dial changes through a draft with gating or arrives as a petition Question (2026-11-10).
27. The gating panel includes a Veto factors panel; unobservable factors show `unknown` (2026-11-10).
28. Withdrawing from a negotiation always shows the restart-from-scratch warning first (2026-11-10).
29. **A Peace Conference that would conclude with no obligatory and no accepted optional term is shown as White Peace with its explanation — never as an empty list or a lack of terms; signing off a peace deal goes through the gating panel because the `war` Veto gates it (2026-12-03).**
30. **Progressive disclosure (2026-12-23): a level offers about 4-6 objects (exceptions allowed); long lists of objects expand on demand; **the 4-6 limit never applies to ledgers and statistics tables, which show as much as possible, paginated (2026-12-24)**; cards fold; actions are reached as category > topic > action. Every object stays explorable in full depth.**
31. **Nothing is typed except numbers and the names the player gives, such as a Battle Plan's (2026-12-23; names 2026-12-27): every other choice is a button, select or tick box; every button is named plainly or carries a tooltip. A number also has a slider or arrows (2026-12-27).**
32. **Ledgers (2026-12-24): Polity has Region, Nation and Estate ledgers (population, grievance, compliance and other key values); Diplomacy (renamed from World) has a Country ledger (population, military strength, output, all four Leverages).**
33. **Military is its own workspace (2026-12-24): armies, strength per army, detachment and army type, compositions, resource consumption, mobilization potential. A mobilization line shows the current state first and bold (mobilized red, demobilized green), the other state after it; the standing army is always red.**
34. **Economy goods show stock, production and demand; the balance is written in brackets in the stock column, green for a surplus, e.g. 500 (+50), red for a shortage, e.g. 200 (−20) and as its own column after demand (2026-12-27, replaces the brackets in the supply and demand columns). No per-zone prices: one average price for the selected province, Region or Empire. Labour pools show who is working in production, committed to army/administration, or idle (2026-12-24).**
35. **Fortresses are drawn in the Terrain, Owner and Military lenses (and any other) at every zoom (2026-12-24).**
36. **Focus and forts (2026-12-24): one control drops the selection and Scope back to the Empire; a fortress is placed by choosing a border on a six-sided rose; a province card lists its fortresses; "Explore everything" lists every entry (no 4-6 limit).**
    **Building a fortress, since 2026-12-29 (designer; replaces the rose and the choice of a province)**: the form is about the province it was opened on, with no field for it. A mini-map shows that province and all its neighbours: terrain tinted with the owner's colour, rivers along the borders, standing fortresses. Hovering names the owner and the terrain ("Venz, Wetland"), a river on the border, or why a border can not be picked. A click on a neighbour picks or drops the border toward it. **(proposed)** A line over several provinces goes on through "Continue the line in", which offers the neighbouring provinces of one's own.
37. **Goods are shown as stock, production and demand for the selected province, Region or the Empire (replaces the supply column of Rule 34, 2026-12-24).**

38. **One left click on a province scopes that province (2026-12-24)** (Scope).
39. **A double left click scopes the Region of that province (2026-12-24).**
40. **A Back to Empire button stands on top of the Details panel whenever something is selected or the Scope is narrower than the Empire (2026-12-29; before, beside the ScopePicker).**
41. **Fortresses are coloured as their current controller Country (2026-12-24).**
42. **Building a fortress is offered with the other construction actions (Economy › Building), not among the military actions (2026-12-24).**
43. **The Military workspace has a Forts tab: position, upkeep, garrison amount and strength (2026-12-24).**
44. **Battle Plans are made in the Military workspace; armies are added by dragging them onto a plan (2026-12-24).**
45. **The Diplomacy tab shows each Country's absolute Leverage, the mean over all other Countries, never yours over another (2026-12-24).** For Military this is the Country's fielded men less Exhaustion plus Show of Force, the other side's men not subtracted.
46. **Region ledger only: up to 3 dominant nations per Region. The largest is dominant; each next one is dominant while its share of the Region's population is no more than 10 percentage points below the dominant nation ranked above it (2026-12-24).**
47. **Polity has an Empire ledger (2026-12-24): the Region ledger's columns per Empire, plus Regions, Nations and provinces counts, Wealth and military strength; no dominant-nations column.**
48. **Battle Plan objectives offered: defend Regions, defend the whole country (of chosen Countries, own preselected), screen another plan, capture a province, capture Regions, capture whole Countries (ticked from a list, 2026-12-27), eliminate armies of chosen Countries in chosen Regions (2026-12-24). The attacks list only those you are at war with and are greyed in peace; a plan whose war has ended says so (2026-12-27).**
49. **A fortress is drawn as a wall along each border it covers, in its holder's colour, dashed where reduced; the build form picks a continuous line of borders, over one or more provinces (2026-12-24, proposed form).**
50. **A dial applies the moment it is set and counts in the calculation from this turn to the next; only other acts wait in the Orders tray (2026-12-24).**
51. **The Plans tab has the plans on the left and the armies to drag on the right (2026-12-24).**
52. **The Map screen has no scope tree; the map always takes the left 75% of the screen and stays zoomable (2026-12-24). Supersedes "the scope tree sits under the map" (rule 19).**
53. **There is no Actions button: actions are a context menu on right click on the map (2026-12-24).** Your own province offers every group except Foreign; a foreign one offers Foreign and Military. Military actions are the same on both, except the diplomatic ones (declare war, Peace Conference), which show on foreign land only. Foreign holds two entries: Negotiate (Propose Peace Conference while at war) and Unilateral act (2026-12-27).
53a. **Opinion between Countries is always shown from −100% to 100% with 0 as indifferent, and wars are compared in Diplomacy > War (2026-12-27).**
54. **Merge order: pick the meeting province and drag armies into the merge list (2026-12-24).**
55. **Provinces are moved between Regions by painting them on the map (2026-12-24)**; the veto verdict shows before the order is queued.
56. **The Negotiation Session and the Peace Conference have their own modal screen; leaving it keeps the draft, and only a sent draft is applied by the next turn (2026-12-25; sending apart from saving 2026-12-27).**
57. **Diplomacy news raises a badge only for something new (2026-12-25).**
58. **Ledger military strength = standing + levied + still mobilizable men (2026-12-25).**
59. **The run slider ends in ∞ after 100 (2026-12-25).** For a Country named "observer" nothing but Stop ends that run (2026-12-27).
60. **Every deciding screen follows the Interaction Principles (2026-12-27)**; where an older rule or section differs, the principles win.
61. **A table keeps the sorting the player chose (2026-12-29)**, and its page, when a row is clicked, the turn changes or the tab is left and opened again; the default holds only until the first click on a heading. The heading sorted by carries an arrow. Tables with the same columns side by side are sorted each on its own. Every column of Diplomacy > Relations sorts by a click.
62. **Every text of the interface can be localized (2026-12-29)**: code writes English and compares ids or English, never what is on the screen; see Localization.
63. **Every province of the map offers "Colonize this province"** (designer, 2026-12-29) in its right-click menu: its form shows the settlers and the cost to expect next turn; while it runs the menu offers to stop it. Greyed on foreign land and on water. Rules: World Map, Settlement.

## Cross-references
- **World Map** — sole source of terrain/edge/Region/ownership ground truth, administrative Region partition (including each Region's stored capital province) and the grid substrate; both infrastructure stocks are rendered as separate lenses; sea and lake provinces render as water (2026-11-10).
- **Internal Politics** — Questions/Estates/Nations/Laws tabs read grievance, compliance, Rights/Duties, scope ladder and Precedence flag, Foreign Standing, Preference vectors, Decision Log live; Rights/Duties edits are Event Drafts. The Veto factors panel reads the stance function and the acceptance inputs (2026-11-10).
- **Administration** — Allocation Dial semantics (Control/Observation), slate as attention, Emergency Powers, upkeep degradation; the assembly queue (cap, agenda shares, Question durations) is shown on the Questions tab (2026-11-10).
- **Economics** — Economy workspace reads pools, goods, prices, zones, Ledger inputs, credit, money; flow view follows the resolution order; Trade Zones lens follows Economics Rule 7 (derived membership).
- **War** — Military lens, Army card, Military tab, garrison priority dial, Show of Force readout; levy/standing units, Mobilize, standing-share dial, Peace Conference stacks and the White Peace readout, occupation/siege readouts and the Battle Report (2026-11-10; Peace Conference rows 2026-12-03).
- **Diplomacy** — Relations/Treaties/War read Relations, CB, Leverage readouts, axis bundles; Threshold Meters follow its action model; detection/visibility stamps follow Observation + counter-intelligence Espionage; the negotiation meter and withdrawal warning follow the Negotiation Session (2026-11-10); the Negotiations card reads the session's readout (terms, sign-offs, satisfaction, walk-out, result; 2026-12-01; peace-term rows and `white_peace`, 2026-12-03).
- **Nations** — Cultural lens, Nations tab, Nation presence, core strength, titular status.
- **Countries** — Scope tree for dependents/Confederation; Institutional↔Personalistic is a display-only readout.
- **Actions** — class (dial/commitment/event) drives control type; Allocation Dial subclass, spending dial/reserve floor and End Turn Preflight are defined there; Orders tray and Message Feed follow the pipeline; gating panel follows Actions' gating rules.

## Status
- Retained **settled**: Grid rendering, Edge rendering, Habitability states, Resource iconography, Docked Detail Panel principle, Debug Mode/View Raw.
- **2026-11-03 design pass — settled shape**: shell + five workspaces; global Scope with reorderable slice order, treemap and hottest-child marker; Lens system with ten domains (eleven after the 2026-11-09 Trade Zones split) and map/table/detail renderings; Visibility Stamp; Threshold Meter; Event Draft; Orders tray, Commitments ledger and Turn Report (replaced by the Message Feed 2026-11-09); analysis widgets; workspace specs; UI honesty rules (Rules 9-13).
- **Allocation Dial — settled 2026-11-03** (written into `administration__kb.md`, `actions__kb.md`, `internal_politics__kb.md`, `economics__kb.md`): floor + priority + surplus ratio (+ cap, sink); per-cell default with aggregate filters and player-named groups as bulk shorthand; surplus auto-fill free; Government spending dial is standing with a reserve floor and sink = keep; End Turn Preflight with a projected-Ledger-shortfall warning; garrison priority and other scalar dials stay plain dials.
- **2026-11-09 — designer input (settled as worded)**: Apparatus before Polity; Nations tab; Trade Zones lens split from Economic; Borders rule; Regions rendering; Scope highlight; Back/Forward scope history; treemap below the map; Message Feed replacing the Turn Report; attention badges; Laws columns on the scope ladder, predefined value choices, narrative text; bar breakdown dropdowns (5 + 5 contributions); 1–100 run-turns slider; Rules 18-21. **Proposed (awaiting OK)**: green/orange pending-law semantics, early-stop on multi-turn runs, "same as the right/duty scope group has" reading.
- **2026-11-10 — designer input (settled as worded)**: click army then click target province for movement; diagonal cross-hatch in the controller's colour for occupied provinces; fortress = triangle, city without fortress = square, Region capital = bold circle; army = circle with an arrow for the previous turn's direction; Battle Report message with per-round tactics (colour-highlighted proper / bad counters) and casualties for both sides, enemy side behind fog-of-war rules (exact in alpha); mobilization main control per Region plus an Empire button; Veto factors panel; Rules 22-28. **Proposed (awaiting OK)**: hatch in all lenses; fortified-capital drawing; no arrow for a stationary army; multi-turn route planning for a non-adjacent target; the Negotiation meter wording and the Withdraw tooltip. **Open**: army arrow vs. stack-count layout; which lenses draw symbols below the density threshold.
- **2026-11-10 (later) — designer input (settled as worded)**: the Region capital drawn as the bold circle is the Region's **stored** `capital_province`, set by the player or AI in the Region's administrative settings when the Region is defined or redefined (replaces the derived "most populous province" proposal; the Region card and the reorganization draft expose it); the **occupation and siege display model is confirmed** (read-only, no occupation rule change).
- **Open (kb)**: a "total-split" mode for aggregate filters (a fixed total divided across covered cells) is not adopted — per-cell only; shortfall within one entry is pro rata across its cells; group is allocation-local (not part of the shared Rights/Duties scope syntax).
- **Open (UI)**: wireframes/layout, icon set, colour palette, forestation stipple technique, significance threshold values, treemap default measures, table column sets per lens, End Turn confirmation behaviour with empty Orders tray; green/orange semantics; early-stop on multi-turn runs; whether the tech gate hides Estate/Empire columns or greys them; `narrative` content for each Right/Duty still to be written.
- **2026-11-14 — structure only**: the `Actions (UI-level)` section, which sat between Rules and Cross-references as a fifth top-level section, is now the last `###` of Data Structures so it is a tracked section; no meaning changed.
- **2026-12-01 — Negotiation Session placement (Analysis Widgets rev 2, Workspace Specs rev 2)**: the Negotiation meter and Withdraw warning of 2026-11-10 render in a **Negotiations card** in the World workspace's Treaties tab (table of terms with the player's own removable, both sign-offs, the meter, the outcome of closed sessions; actions open / put term / remove term / accept / withdraw).
- **2026-12-03 — Negotiations card and Peace Conference rows, designer-confirmed (Analysis Widgets rev 3, Workspace Specs rev 3, Rule 29)**: the card's placement is **confirmed** and the Peace Conference rows (class of each term, the Open a Peace Conference button also on the Military tab, explicit Sign off through the gating panel) are **confirmed as proposed**, with the designer's change that a white peace is displayed as **White Peace** with an explanation, never as a lack of terms. **Open**: the card's final layout (a card or a dedicated tab); how a refused sign-off lists the `war` Veto holders beyond the "order refused" message; the exact wording of the White Peace explanation (the text above is a working draft).
- **kb gap still open**: the Question slate and debates card, the Emergency Powers card and the Persuade / `proposeAnswer` / Emergency Powers drafts have no UI-kb section of their own (the Administration kb describes the mechanics; the Apparatus workspace line above names Emergency Powers only).
- **2026-12-23 — designer input**: the scope tree shows only the Country's 50 biggest cells; the map is zoomable (mouse wheel over it) from a single hex filling the viewport to a bird view, independently of the page.
- **2026-12-24 — designer input (UI rules 38-47)**: map click scoping, Back to Empire, fortress colours, Forts tab, building moved, absolute Leverage, dominant nations, Empire ledger, Battle Plans (`war__kb.md`). **Open**: right mouse button actions (possible, none assigned).
- **2026-12-26 — designer input**: Debate Screen agreed; order/administration split in Apparatus. Not built.
- **2026-12-27 — designer input (Debate Screen rev 2)**: one Measures window with details on demand, sliders, Don't change, need and debt figures beside a measure, the forecast follows the package. Built. **Proposed**: the forecast runs until 5 turns after the deadline; past grants do not count as covered.
- **2026-12-27 — designer input (Debate Screen rev 3)**: Accept / Save draft / Discard draft, vetoes shown on the measure, short prognosis. Built. Accept needs no majority (confirmed 2026-12-27).
- **2026-12-27 — designer input (Debate Screen rev 4)**: prognosis for the next turn, estates' opinion first and on a mini-map, expandable groups, numbers to go by in every measure, Requests. Built.
- **2026-12-27 — designer input, round 5 (Workspace Specs, Rule 53a)**: Mirror merged into Relations as rows that open, opinion from −100% to 100%, War tab in Diplomacy. Built. Proposed: the weights of the balance of power.
- **2026-12-27 — designer input (Interaction Principles, Negotiation Screen rev 2, Foreign Action Screen, Workspace Specs, Rule 53)**: diplomacy rework: bundles instead of single confirmed acts, "Put term" and "Accept" only in the talks, relevant choices only, detail down to the good, no typed text, 0 to 100%, consequences in numbers. Built.
- **2026-12-29 — designer input (Localization)**: language selector, language files, "Generate localization" under Debug. Built. Names of Countries, Nations and Regions are in the file (same day). Proposed: the choice is kept; the Editor and the raw shell are left out.
- **Rev:** (tracked = every `###` under Data Structures; `Rules` as one section while it has no `###`; bootstrap 2026-11-14)
  - Data Structures > Interaction Principles (2026-12-27) = 3
  - Data Structures > Shell (persistent across workspaces) = 10
  - Data Structures > Workspace (top-level enum, replaces Screen) = 6
  - Data Structures > Scope (one syntax, shared with Rights/Duties/Control/Requisition) = 4
  - Data Structures > Lens System (Map workspace — togglable, instant, non-destructive) = 3
  - Data Structures > Map Symbols and Army Markers (2026-11-10) = 3
  - Data Structures > Army Orders (click-to-move — 2026-11-10) = 3
  - Data Structures > Occupation and Siege Display (2026-11-10, confirmed) = 3
  - Data Structures > Battle Report message (2026-11-10) = 3
  - Data Structures > Mobilization and Standing Army controls (2026-11-10) = 6
  - Data Structures > Veto Factors Panel (2026-11-10) = 3
  - Data Structures > Grid (rendering) = 2
  - Data Structures > Edge Rendering (structural, identical across lenses) = 1
  - Data Structures > Habitability Visual States / Resource Iconography = 1
  - Data Structures > Visibility Stamp (on every political, covert or foreign readout) = 1
  - Data Structures > Allocation Dial (the generic dial widget — settled 2026-11-03) = 2
  - Data Structures > Threshold Meter (fixed-threshold actions) = 1
  - Data Structures > Event Draft (staged pipeline for events) = 1
  - Data Structures > Analysis Widgets = 6
  - Data Structures > Scope Breakdown (2026-12-27) = 3
  - Data Structures > Negotiation Screen (2026-12-25) = 8
  - Data Structures > Foreign Action Screen (2026-12-27) = 3
  - Data Structures > Debate Screen (2026-12-26) = 16
  - Data Structures > Workspace Specs = 25
  - Data Structures > Docked Detail Panel (live from owning module) = 2
  - Data Structures > Debug Mode = 2
  - Data Structures > Localization (2026-12-29) = 3
  - Data Structures > Actions (UI-level) = 4
  - Data Structures > Map Tooltips (2026-12-28) = 2
  - Data Structures > Map Focus and Highlight (2026-12-28) = 1
  - Rules = 22
