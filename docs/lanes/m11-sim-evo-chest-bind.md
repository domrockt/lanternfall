# Lane m11-sim-evo-chest-bind

**Auftrag:** Evolution-Annahme über die Truhen-Kette an die Bind-Quelle klemmen. Beleg:
docs/lanes/m11-render3d-evo-hint-wiring.md „Offene Punkte" — im Bind-Pfad ist die Annahme
einer Evolution (applyEvolution) über die Truhen-Kette noch NICHT an die Sim gebunden
(SIM_EVENT.CHEST hat keinen Consumer in render3d). Der Reset-Pfad ist über die Build-
Ableitung vertraglich korrekt (dort nichts ändern); nur die Annahme-Seite fehlt.

Karten #25935–#25938. Erhalt-Pflichten: nur simSource.ts + sim-bind-Test + Doku/Shots;
main.ts, fx.ts, weaponsVfx.ts, worldfield.ts, water.ts, pickups.ts unangetastet.

**Vorkommnis (Ehrlichkeit):** Ein früherer Session-Start dieser Lane wurde durch einen
Server-Neustart beendet, BEVOR K1-K3 committed waren — es gab keinen Lane-Commit
(`git log --all --grep="sim-evo-chest-bind"` leer, Worktree sauber). Ein Supervisor-Steer
zu „#25668" (K4 fertig melden) bezog sich auf eine fremde Karte (m11-assets-moorkoenig-
prop-anim) mit der falschen Prämisse „K2/K3 committed"; im Board korrigiert. Die Lane
läuft plan-gemäß K1→K4.

## K1 — Vorher: Truhen-Öffnung im Bind-Pfad ohne Evolution-Annahme (#25935)

### Vertragskette v1 (Referenz, nur gelesen)
- `Run.openChest` (src/scenes/Run.ts:1832): `chestRewards(weapons, passives, elapsed, rng)`
  → Truhen-Panel → Annahme wendet ALLE Rewards an (Run.ts:1874–1887) — kind „evolution"
  → `applyChestRewardToBuild` → **`applyEvolution`** (src/sim/systems-progression.ts:372/482).
- `Run.openChest` pusht `SIM_EVENT.CHEST` tick-stempelt (`simEvents.pushChest(simTick, x, y)`,
  Run.ts:1847) und drainiert SOFORT (m11-sim-feedback-adapter K2).
- Auto-Öffnung durch Annäherung: `chests.near(posX, posY, 200)` (Run.ts:851), Tap-Range 220 px.

### Ist im Bind-Pfad (?sim=bind) — die Lücke
- Truhen-SPAWN existiert: Boss-Tod → `spawnBossChest` in `ChestDirectorSoA` (simSource.ts:963),
  Zähler `chestsDroppedCount`, Beleg-Liste `chestSpawnEvents`.
- Aber: **kein Öffnen** (kein chests.near-Äquivalent, kein pushChest-Aufruf in simSource.ts),
  **kein Consumer** für SIM_EVENT.CHEST (weder simSource.ts noch main.ts; main.ts:775 nennt
  CHEST ausdrücklich als „entsteht erst mit den Sim-Systemen"), **kein chestRewards/
  applyChestRewardToBuild/applyEvolution** im Bind-Pfad → eine bereit Evolution
  („EVOLUTION BEREIT") wird NIE angenommen; der Reset-Pfad über die Build-Ableitung
  (evo-hint-wiring) ist vertraglich korrekt, aber ohne Annahme nie scharf gestellt.
- Probe-Hooks: `__lf3d` enthält keinen Truhen-Zugang (grep main.ts: nur hud/levelup/evoHint/
  fx/post/props …); `__lf3dSimBind` existiert vor K2 nicht.

### Belege (Probe, einmal gelaufen — Mess-Skript = Werkzeug in ~/tmp/)
- `~/games/.evidence/m11-sim-evo-chest-bind/m11-sim-evo-chest-bind-vorher.json` — PASS:
  renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig, kein
  SwiftShader), 0 JS-Fehler; ember L8 + tome L1 über die echte Progressions-API
  (`__lf3d.levelup.applyOffer`) → `evoHint.ready() = ["Phönixschwarm"]` und HUD-Zone
  „EVOLUTION BEREIT" sichtbar; nach 8 s (Tick 417→473): **Build bitgleich unverändert**
  (Glutfunke L8 noch im Slot, keine Annahme), ready-Liste unverändert,
  `hasSimBindHook = false`.
- Vorher-Screenshot: `shots/abnahme/m11-sim-evo-chest-bind-vorher-1280x720.png` (Kopie in
  .evidence) — Zone „EVOLUTION BEREIT / PHÖNIXSCHWARM" sichtbar, keine Annahme.
- Statik-Beleg (grep, Stand vor K2): `pushChest|chestRewards|applyChestRewardToBuild|
  applyEvolution|debugOpenChest` in src/render3d/simSource.ts → **0 Treffer**.

## K2 — Consumer für SIM_EVENT.CHEST in simSource.ts (#25936)

**Commit a802022e.** Design (Muster: bestehende Consumer `PowerupsLayer.onSimEvent` /
`grantXp`→`events.pushLevelUp`):

- **Öffnung im Bot-Pfad** (stepTick „3c-bis"): stationärer Scan über die Chest-
  Director-Records, Öffnung bei Nähe ≤ `CHEST_OPEN_RANGE_PX` = 200 px (v1
  `Run.update` Z. 851, `chests.near(px, py, 200)`). Öffnung = `events.pushChest(tick, x, y)`
  (v1-Vertrag `Run.openChest` Z. 1846: index −1, Position Truhen-Mitte) + Zähler
  `chestsOpenedCount`.
- **Consumer** `consumeChestEvent(event)` — die Annahme-Seite: `chestRewards`
  (echte Angebotslogik, Evolution hat Vorrang) → `applyChestRewardToBuild` je Reward —
  kind „evolution" fließt nach `applyEvolution` (SSOT src/sim/systems-progression,
  „Evolution ersetzt die Basiswaffe im Slot", Stufe = maxLevel). SOFORT-Annahme aller
  Rewards (Bot-Referenzpfad, v1 Run.ts Z. 1874–1887). elapsed = Tick-Stempel /
  SIM_TICK_HZ (tick-stempelt, reproduzierbar; keine Wanduhr). RNG = Kampf-Strom
  (`combatRng`, separat vom Wellen-Strom → Wellen-/Bestands-Pins bitgleich).
- **Direkter Consumer-Aufruf beim Öffnen statt Ring-Drain**: der Quellen-Ring wird in
  main.ts je Frame mit dem LEVEL_UP-Fanout drainiert — ein zweiter Drain würde fremde
  LEVEL_UP-Ereignisse stehlen (Ring-Vertrag: EIN Drain je Frame, Push während Drain
  verboten). CHEST ist selten (≤ 7 je Run) → Event-Snapshot billig.
- **`chestRewardTarget: ChestRewardTarget | null` (Annahme-Ziel)**: die Build-SSOT des
  Bind-Pfads liegt im Spiel-Entry (`PowerupsLayer.build`, main.ts **fremd geclaimt**) —
  die Bind-Quelle erfindet KEINE zweite SSOT. Ohne registriertes Ziel: Öffnung +
  Ereignis + Telemetrie laufen, Annahme ist ein dokumentierter No-op. Registrierung im
  Entry = **Folgebedarf** (main.ts-Lane); Probe/Tests registrieren ihr Ziel deterministisch
  selbst (Probe: `__lf3dSimBind.source.chestRewardTarget = { getBuild: () => layer.build,
  setBuild: (b) => { layer.build = b; } }`).
- **`debugSpawnChestNearPlayer()` / `debugOpenChest()`** (v1-Referenz `Run.debugOpenChest`)
  + **Probe-Hook `__lf3dSimBind`** (Muster `__lf3dPowerups`): source, debugOpenChest,
  chestOpenEvents, evolutionsAccepted. Node-Tests bleiben side-effect-frei
  (`typeof window`-Guard).
- **Demo-Fallback unangetastet** (Erhalt-Pflicht): main.ts nicht angerührt (git diff
  leer), `demoEvolutionReady`/`__lf3d.evoHint.set()/ready()` unberührt, Rohtext-Pin des
  Wächters main-bossmirror-live („Demo-Fallback bleibt getrennt", tests/
  main-bossmirror-live.test.ts Z. 128) unverändert erfüllt.
- Belege: tsc rc=0; Tests 40/40 (render3d-sim-bind, main-bossmirror-live,
  render3d-simsource-elite, simsource-levelup).

## K3 — Bind-Pfad-Pin im sim-bind-Test (#25937)

**Commit 0e014fdc.** tests/render3d-sim-bind.test.ts um 4 Pins erweitert (Bestands-
13 Pins unverändert, 17/17 grün):

1. **CHEST-Event → Evolution angenommen**: CHEST im Quellen-Ring (index −1, tick =
   Quellen-Tick), `evolutionAccepted: "phoenix"` (EVOLUTIONS-SSOT: ember + tome),
   Basiswaffe Glutfunke ersetzt, Phönixschwarm auf `weaponDef("phoenix").maxLevel`,
   Tome bleibt.
2. **Annahme-Zeitpunkt reproduzierbar**: gleicher Seed → gleicher Öffnungs-Tick,
   bitgleiche Rewards + Builds (30 Ticks Vorlauf, dann debugOpenChest).
3. **Bot-Pfad (3c-bis)**: `debugSpawnChestNearPlayer()` + ein `stepTick()` → Bot öffnet
   in Reichweite, Annahme identisch zum Debug-Pfad.
4. **No-op ohne Ziel** (K1-Interim-Pin): Öffnung + Ereignis laufen, `rewards: []`,
   keine Annahme, keine erfundene SSOT.

## K4 — Nachweis + Doku (#25938)

Probe (`~/tmp/m11-sim-evo-chest-bind/probe.mjs nachher`, Werkzeug-Skript; einmal je
Modus gelaufen, 2 Edits am Skript gesamt): dist-Build mit K2-Code, `?sim=bind` iGPU.

- **Nachher-Beleg** `~/games/.evidence/m11-sim-evo-chest-bind/
  m11-sim-evo-chest-bind-nachher.json` — PASS: Renderer `ANGLE (Intel, Mesa Intel(R)
  Graphics (RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader), 0 JS-Fehler.
  Ablauf: ember L8 + tome L1 über die echte Progressions-API → `ready =
  ["Phönixschwarm"]` (t0) → `chestRewardTarget` auf `powerupsLayer.build` registriert →
  `debugOpenChest()` → **Annahme bei Tick 52** (rewards `evolution:phoenix`,
  `evolutionsAccepted = [{id: "phoenix", tick: 52}]`) → Build:
  `[{id: "phoenix", level: 8}]` (Glutfunke ersetzt, maxLevel) → `ready = []` (Reset
  abgeleitet, kein Ghost).
- **Abnahme-Shots** (`shots/abnahme/`, Kopien in .evidence): Vorher
  `m11-sim-evo-chest-bind-vorher-1280x720.png` („EVOLUTION BEREIT / PHÖNIXSCHWARM"
  sichtbar, KEINE Annahme über 8 s, Build unverändert) vs. Nachher
  `m11-sim-evo-chest-bind-nachher-1280x720.png` (Zone nach der Annahme geleert —
  abgeleiteter Reset sichtbar; Sichtprüfung Crop 2× nearest).
- `npm run build` rc=0 (K2-Stand), `npm test` rc=0 (Vol suite, Log im Commit-Bericht).

## Folgebedarf (nicht dieser Lane)

- **main.ts-Anschluss (Entry-Claim):** `chestRewardTarget` dauerhaft auf
  `powerupsLayer.build` registrieren (Muster siehe simSource.ts ChestRewardTarget-
  Kommentar); bis dahin läuft im Live-Spiel die Annahme nur, wenn das Entry das Ziel
  registriert — die Truhen-Öffnung + CHEST-Events laufen bereits. Auch prüfen: HUD-
  evoReady liest `powerupsLayer.build` — nach dem Anschluss identisch.
- Chest-Render-Pfad (chest.ts) ist im main.ts-Entry nicht verkabelt (kein Truhensprite
  im Bind-Pfad) — eigenes Thema, nicht Teil dieser Lane.

