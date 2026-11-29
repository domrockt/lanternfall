# Lane m11-sim-boss-chest-bind (M11-split Fortsetzung) — Boss/Truhe/XP-Sim-Module an Run.ts binden

Anschluss-Lane zu m11-sim-boss-chest-port (seit Merge 8fa2b3b9 in main): die portierten Sim-Module
`src/sim/systems-boss.ts` und `src/sim/systems-chest.ts` sind bisher **gebundene tote SSOT-Module** —
op-für-op gegen die Inline-Logik getestet (tests/sim-boss-chest-port.test.ts, 17/17 bitgleich),
aber im Live-Lauf nicht ausgeführt. Diese Lane bindet sie an die Run-Adapter (Muster
m11-sim-movement-bind / m11-sim-view-bind). **Kein Verhaltens-/Balance-Change — Bitgleichheit zur
v1-Referenz ist das Tor** (Baseline docs/baselines/m11-v1-fullrun-guard.json).

Karten: #16351 K1 Lesebestand · #16352 K2 Boss · #16353 K3 Truhe/XP · #16354 K4 Tore/Abschluss.
Dateien (Disponent): src/scenes/Run.ts, src/systems/BossSystem.ts, src/systems/ChestSystem.ts,
src/systems/PickupSystem.ts, tests/sim-boss-chest-bind.test.ts, diese Doku, .lane-done.
SSOT-Dateien bleiben UNVERÄNDERT: src/sim/systems-boss.ts, src/sim/systems-chest.ts,
src/logic/chest-reveal.ts, src/sim/systems-waves.ts (+ Boss-Primitive darin).

## K1 (#16351) — Lesebestand: Run-Pfade + op-für-op-Schnittmengen je Adapter

### A) Run.trySpawnScheduledBosses → `stepBossDirector` (systems-boss Re-Export)

v1-Inline (Run.ts 883–889): Bosse 0–4 fällig wenn `!bossFlags[i] && elapsed >= bossSpawnSecond(i)`,
Endboss (5) zusätzlich `!dawn && elapsed >= FINAL_BOSS_AT`; Flags werden in `spawnBossAt` gesetzt.
`stepBossDirector(flags, elapsed, dawn, out)` (SSOT src/sim/systems-waves.ts, re-exportiert über
src/sim/systems-boss.ts) ist exakt diese Schleife und schreibt die fälligen Indizes in `out`
(Anzahl = Rückgabe). Äquivalenz: Indizes unabhängig, `elapsed`/Flags ändern sich im Schleifenrumpf
nicht (Flags erst in spawnBossAt je Index). Bindung: Scratch-`number[]` (wiederverwendet,
kein Allokat im Substep) + Schleifenkörper ersetzen; `bossSpawnSecond`/`FINAL_BOSS_AT`-Import in
Run.ts entfällt damit (nur hier benutzt, Run.ts 886/888). `bossSpawnSchedule()` selbst bleibt
Abnahme-/Test-Helfer (Frisches Array je Aufruf, laut Docstring kein Hot-Path) und wird vom
Port-Test gegen die Baseline [300/600/900/1200/1500/1800] gepinnt.

### B) BossSystem.update → `stepBossAgentTiming` + `bossSpeedFor` + `stepPendingTimers`

v1-Inline (BossSystem.ts 272–355), Reihenfolge je Agent:
1. Toter Agent → splice (Adapter, bleibt).
2. `boss.age += dt`; `ratio`; Phase `boss.bossIndex === 5 ? bossPhase(ratio) : 1`; bei Wechsel
   `agent.phase`/`boss.bossPhase` setzen + `bossPhase`-Event.
3. PendingAction-Decay (Rückwärts-Loop, feuert bei `timer <= 0`, hinten zuerst, Splice).
4. Bewegung: dx/dy/`dist` (pre-move), Leash-Steer (unchanged), `accrueBossCatchup(agent, dt, dist)`,
   `bossCatchupSpeed(boss.speed, Endboss&&Phase3 ? 1.25 : 1, dist, farSeconds)`, Move + Clamp.
5. **View-Gate POST-Bewegung** (BossSystem.ts 348, m10-boss-lure-fair):
   `isPointInView(boss.x, boss.y, viewRect(), BOSS_ONSCREEN_MARGIN)` auf der NEUEN Position →
   `stepBossAttackTimer(agent, dt)` → bei Fälligkeit `agent.timer = launch(...)`.

**Schnittmengen-Befund (wichtig):** `stepBossAgentTiming(agent, dt, hpRatio, isFinal, dist, inView)`
komponiert 2→Catch-up→Angriffs-Timer und nimmt `inView` als Eingabewert VOR der Bewegung entgegen;
v1 wertet das Gate aber auf der NACH-Bewegung-Position aus. Ein Binden mit pre-move-`inView` wäre
NICHT bitgleich (Boss betritt/verlässt den Randstreifen → Timer-Decay einen Substep früher/später →
Angriffs-/Kill-Zeiten verschieben sich). **Adapter-Entscheidung (K2):** die komponierte Stufe wird
für age/Phase/Catch-up gebunden (Aufruf mit `inView=false` — kein Decay darin, `attackDue` unbenutzt),
die Angriffs-Timer-Leg läuft nach der Bewegung über denselben SSOT-Primitive
`stepBossAttackTimer` (Re-Export systems-boss) hinter dem POST-move-Gate — bitgleich zur
v1-Reihenfolge. Begründung hier dokumentiert; die Parität der Komposition selbst bleibt im
Port-Test (2000 Fälle, dekontextualisiert) abgedeckt.

- `bossSpeedFor(baseSpeed, farSeconds, dist, isFinalBossPhase3)` ersetzt den
  `bossCatchupSpeed`-Konsum 1:1 (Phase-3-Aufschlag 1.25 als Parameter).
- `stepPendingTimers(timers: number[], dt)` arbeitet auf `number[]`, v1 auf `PendingAction[]`
  (timer + Phaser-nahre Aktion). Adapter (K2): Timer in Scratch-`number[]` extrahieren, Sim-Schritt
  laufen lassen, Überlebende (Sim-Reihenfolge) zurückschreiben, gefeuerte Aktionen in
  v1-Reihenfolge (hinten zuerst) ausführen; Entfernungs-Bedingung identisch (`t - dt <= 0`).
  Beleg: `pending` wird im gesamten Code NIEMALS befüllt (nur `pending: []` in spawn, BossSystem.ts
  266) — der Decay-Pfad ist heute tot, jede treue Spiegelung ist beobachtbar äquivalent.

Zustands-Vertrag: `BossSimAgent` verlangt age/phase/attackCounter/timer/farSeconds am selben
Objekt; age/attackCounter leben in v1 am `EnemyRuntime`, phase/timer/farSeconds am `BossAgent` →
Adapter reicht einen wiederverwendeten Scratch-Agent (kopiert 5 Felder hinein, zurück nach dem
Schritt; kein Allokat).

### C) ChestSystem.spawn → `spawnBossChest`

v1-Inline (ChestSystem.ts 250–306): `fairChestSpawn(x, y, opts)` (opts mit isBlocked/enemyCount aus
der Szene — Phaser-nah, bleibt im Adapter) → `at = registry("lf-elapsed")` →
`director.recordSpawn(x, y, at, fromX, fromY)` → Sprites. `spawnBossChest(director, x, y, at, opts)`
= genau fair + record (Sim, systems-chest). `at`-Lesung davor/danach ist wertgleich (registry wird
pro Substep vor dem Update gesetzt, Run.ts 771; keine Zustandsänderung dazwischen). Bindung (K3):
beide Aufrufe durch `spawnBossChest` ersetzen, Sprites/`spawns[]`-Record im Adapter unverändert.

### D) ChestSystem.updateOpenings → `stepChestOpenings` + `chestGlowPhase`

v1-Inline (ChestSystem.ts 415–443), Reihenfolge rückwärts je Opening:
ageMs += dtMs → Glow-Phase (Alpha/Scale, geklemmt auf CHEST_OPEN_LID_MS) → sprite.setY → Deckel bei
≥ LID (einmalig) → Burst bei ≥ BURST (einmalig, Pool-Pop — Pool-Reihenfolge = Reverse-Loop) →
TTL: destroy + splice → danach updateBurst(dt).
`stepChestOpenings(openings, dtMs, out)` macht Alter/Deckel/Burst/TTL + Entfernen (Reihenfolge der
Verbleibenden erhalten) und schreibt Übergänge (`index` = Stand VOR dem Schritt, `lid|burst|finish`)
in `out` (Anzahl = Rückgabe; `out` vorher leeren). Bindung (K3): Vor-Schritt-Referenz-Snapshot
(wiederverwendetes Array, keine Allokation) für die Ereignis-Indizes; Glow/Bob der Überlebenden
rückwärts via `chestGlowPhase(ageMs)`; Ereignisse in Sim-Reihenfolge ausführen. Nicht-beobachtbare
Differenz dokumentiert: das finale Glow-Update der TTL-zerstörten Openings entfällt (Objekte werden
im selben Frame zerstört, nie gerendert). `ChestOpening` erfüllt `ChestOpeningSim` strukturell
(ageMs/lidDone/burstDone).

### E) PickupSystem → `GemDirectorSoA` (drop/applyCap/step)

v1-Inline: `drop` (Merge-älteste-Semantik bei vollem Cap, RNG vx→vy je neuem Kristall),
`setCap` (Deckel + paarweise Merge, älteste zuerst), `update` (pendingXp-Flush `onCollect(xp,"small")`
VOR dem Loop → Reverse-Loop: age/Ablauf-Nearest-Merge → Magnet/Dämpfung → Sammlung dist<10 mit
Distanz VOR Bewegung; onCollect je Sammlung in Loop-Reihenfolge; View-Cull der Sprites).
`GemDirectorSoA.drop/applyCap/step` sind op-für-op dazu (Port-Test: 40 Runden bitgleich inkl.
gems/stats/pendingXp); `rollGemSize`/`mergeGemValues`/`magnetRadiusFor` als Sim-Counterparts der
statischen Pickup-Funktionen.

**Bindungs-Entscheidung (K3):** GemDirectorSoA wird die Sim-SSOT (Wahrheit für Liste/Stats/pendingXp);
PickupSystem wird Adapter:
- `director = new GemDirectorSoA()` (Feld), `drop/setCap/update` delegieren die Logik-Schritte,
  `update` führt den pendingXp-Flush + Sammlungs-`onCollect` in Sim-Reihenfolge aus
  (collects-Scratch: vor dem Schritt leeren, Länge = Ereigniszahl, keine Allokation).
- `gems: GemRuntime[]` bleibt als VISUELLER Spiegel (Sprite pro Kristall, per Index synchronisiert —
  Reihenfolge im Feld ist sichtbar unerheblich, gerendert wird an gem.x/y mit gem-Textur):
  Längen-Angleich über den free-Pool, je Frame size→Textur (nur bei Wechsel), x/y-Position,
  Alpha (dim), View-Cull. Konsumenten (Run-Bot-Dump Run.ts 1177, Abnahme-Skripte, Tests
  pickup-gems/gem-draw-cap/pickup-moment) bleiben unverändert funktionsfähig.
- Öffentliche API unverändert: `stats` (→ Sim-`GemStats`, feldidentisch zu `PickupStats`),
  `totalXp`, `cap`, `count`, `moments`/`momentStats` (Adapter-only, unberührt),
  statische `rollSize`/`magnetRadiusFor`/`mergeGemValues` delegieren an die Sim-Funktionen
  (Re-Export-Vertrag für Tests/Skripte bleibt).
- `releaseAll` (Run-Shutdown, Run.ts 602): leert Spiegel + `director.gems` — Stats/pendingXp
  BLEIBEN (v1-Verhalten, bitgleich).

### F) Unverändert (nur gelesen)

- src/sim/systems-boss.ts, src/sim/systems-chest.ts, src/sim/systems-waves.ts,
  src/logic/chest-reveal.ts — SSOT, keine Änderung (git diff bleibt leer; Guard in
  tests/sim-boss-chest-bind.test.ts, K3).
- Import-Guard phaser/three für die gebundenen Pfade: Run.ts/BossSystem/ChestSystem/PickupSystem
  dürfen die Sim-Module importieren (Richtung Adapter → Sim ist erlaubt; Sim importiert nie
  phaser/three, Port-Test deckt das ab).
- Run.ts sonst: nur Repoints (Import + trySpawnScheduledBosses-Körper), kein anderer Pfad.

## K2 (#16352) — Bindung Boss-Timing + Spawn-Schedule (Commit 06d2ab5d)

- **Run.ts (Repoints):** Import `stepBossDirector` aus `../sim/systems-boss`; `trySpawnScheduledBosses`
  = Scratch `bossDueScratch: number[]` + `stepBossDirector(bossFlags, elapsed, dawn, due)` +
  Spawn-Loop. `bossSpawnSecond`/`FINAL_BOSS_AT`-Import aus logic/scaling entfällt (nur dort benutzt).
- **BossSystem.ts (Adapter):** Timing-Block über `stepBossAgentTiming` (wiederverwendeter
  Scratch-Sim-Agent, 5 Felder hinein/zurück, kein Allokat), Tempo über `bossSpeedFor`, Pending-Decay
  über `stepPendingTimers` (`decayPending`: Timer-Extraktion → Sim-Schritt → Spiegel der Entfernung
  mit identischer Bedingung `t - dt <= 0`, Aktionen hinten-zuerst wie v1). Imports: `bossPhase`/
  `bossCatchupSpeed`/`accrueBossCatchup` entfernt; Angriffs-Timer über `stepBossAttackTimer`
  (Re-Export systems-boss) **post-Bewegung** (K1-B-Befund, bitgleich-begründet).
- **View-Gate-Entscheidung belegt:** `stepBossAgentTiming(sim, dt, ratio, isFinal, dist, false)`
  (kein Decay in der Stufe), `stepBossAttackTimer(agent, dt)` erst nach Move+Clamp hinter
  `isPointInView(...)` — Quelltext-Guard in tests/sim-boss-chest-bind.test.ts (Reihenfolge Gate <
  Attack < Move-Clamp wird geprüft: Gate NACH Move).
- **tests/sim-boss-chest-bind.test.ts (NEU, 6 Tests):** Quelltext-Guards (Run bindet stepBossDirector,
  keine v1-Inline-Reste; BossSystem ohne Doppel-Kerne), stepBossAgentTiming-Gate-Reihenfolge,
  stepPendingTimers-Vertrag, bossSpeedFor ↔ bossCatchupSpeed, Spawn-Schedule-Vertrag
  (300/1800/dawn/Flags).

### Tore K2

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npx tsc --noEmit` | rc=0 | — |
| gezielte Tests (port/boss-composition/camera-width/banner-layout/sim-waves + bind) | 148/148 grün | `~/tmp/m11-sim-boss-chest-bind-k2-test.log` (Suite) |
| `npm run build` | rc=0 | `~/tmp/m11-sim-boss-chest-bind-k2-build.log` |
| `npm test` | **273 Dateien / 2920 Tests, 0 fail** | `~/tmp/m11-sim-boss-chest-bind-k2-test.log` |
| Parity-Harness `--tag=boss-bind-k2` (3 Seeds × 2 Reps × 700 s, sim-exakt, 0 JS-Fehler) | DETERMINISTISCH (0 Abweichung); **je Seed bitgleich zur eigenen Basis** (Base-Check ohne Bindung, `--tag=base-check-no-bind`) — ausgenommen nur der bekannte volatile NACH-Fenster-Zähler `spawnCallsPerRep` (wanduhrabhängig, siehe m11-sim-movement-bind K3) | `~/games/.evidence/m11-sim-boss-chest-bind/m11-sim-parity-boss-bind-k2.json` + `m11-sim-parity-base-check-no-bind.json` |

**Befund Baseline-Stand:** Die alten Parity-Baselines (`m11-sim-parity.json` @724c6479,
`…-movement-bind.json` @462b8ce1) sind für den Branch-Point 8fa2b3b9 STALE — zwischen ihnen und
8fa2b3b9 liegen Verhaltens-Merges (u. a. src/data/weapons.ts ~106 Zeilen, systems-3 S5,
sim-feedback-adapter). Boss-Dauern/Spieler-Stats durften sich dadurch ändern; der Vergleich
Bindung ↔ eigene Basis (gleicher Commit, nur Bindung revertiert) ist das gültige Bitgleichheits-Tor
und ist für alle 3 Seeds erfüllt. Der K4-Tor gegen `docs/baselines/m11-v1-fullrun-guard.json`
(Boss-Sekunden [300…1800], chestsDropped 6 == bossesDefeated 6) läuft separat über den
Fullrun-Guard-Harness.

## K3 (#16353) — Bindung Truhe + XP-Gems

- **ChestSystem.ts:** `spawn()` ruft `spawnBossChest(director, x, y, at, opts)` (Sim: fairChestSpawn +
  director.recordSpawn mit v1-Rundungen) statt Inline-paar; `at`-Lesung davor (wertgleich, registry
  wird pro Substep gesetzt). `updateOpenings()` = Vor-Schritt-Referenz-Snapshot (wiederverwendetes
  Array) → `stepChestOpenings(openings, dtMs, events)` → Glow/Bob der Überlebenden rückwärts über
  `chestGlowPhase(ageMs)` → Ereignisse (lid/burst/finish) in Sim-Reihenfolge ausführen
  (Burst-Pool-Pop-Reihenfolge bleibt bitgleich). Dokumentiert nicht-beobachtbar: finales Glow-Update
  der TTL-zerstörten Openings entfällt (Objekte im selben Frame zerstört).
- **PickupSystem.ts:** `GemDirectorSoA` ist die Sim-SSOT (Feld `director`); `drop`/`setCap`/`update`
  delegieren an `drop`/`applyCap`/`step` und spiegeln nur Sprites (`syncGems` per Index, Texturen nur
  bei Größenwechsel, View-Cull wie v1, kein Allokat — collects-Scratch wird vor dem Schritt geleert,
  Länge = Ereigniszahl). `onCollect`-Reihenfolge wie v1: pendingXp-Flush EIN Call (`onCollect(xp,
  "small")`) vor den Sammlungen. Öffentliche API unverändert (`stats`→Sim-GemStats feldidentisch,
  `totalXp`/`cap`/`count`-Getter, statische `rollSize`/`magnetRadiusFor`/`mergeGemValues` delegieren,
  `MAX_VISIBLE_GEMS` aus der Sim-SSOT). `releaseAll` leert Spiegel + `director.gems`, Stats/pendingXp
  bleiben (v1-Verhalten). `gems: GemRuntime[]` bleibt Feld (Run-Bot-Dump, Abnahme-Skripte, Tests).
- **tests/sim-boss-chest-bind.test.ts** erweitert (13 Tests): Quelltext-Guards (spawnBossChest/
  stepChestOpenings/GemDirectorSoA gebunden, keine Inline-Reste mehr), Konstanten-Pins
  (MAX_VISIBLE_GEMS/MAGNET_RADIUS_FACTOR), Delegation-Verträge, Spiegel-Vertrag
  (ps.gems[i] ↔ director.gems[i]), Cap-Merge + pendingXp-Flush-Reihenfolge (20 credited → EIN
  onCollect(20,"small"), XP-Erhaltung spawnedXp == grantedXp + totalXp).

### Tore K3

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npx tsc --noEmit` | rc=0 | — |
| gezielte Tests (bind + 11 Pickup-/Chest-/Port-Dateien) | 125/125 grün | Vitest-Lauf |
| `npm run build` | rc=0 | `~/tmp/m11-sim-boss-chest-bind-k3-build.log` |
| `npm test` | **273 Dateien / 2927 Tests, 0 fail** | `~/tmp/m11-sim-boss-chest-bind-k3-test.log` |
| Parity-Harness `--tag=boss-chest-bind-k3` | DETERMINISTISCH (0 Abweichung), 0 JS-Fehler; **je Seed bitgleich zur eigenen Basis** (Base-Check ohne Bindung) — nur volatile `spawnCallsPerRep` ausgenommen | `~/games/.evidence/m11-sim-boss-chest-bind/m11-sim-parity-boss-chest-bind-k3.json` |

## K4 (#16354) — Tore + Belege + Lane-Abschluss

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npx tsc --noEmit` | rc=0 (je Karte) | — |
| `npm run build` | rc=0 (je Karte) | `~/tmp/m11-sim-boss-chest-bind-k{2,3}-build.log` |
| `npm test` | **273 Dateien / 2927 Tests, 0 fail** (K3-Stand; je Karte grün) | `~/tmp/m11-sim-boss-chest-bind-k{2,3}-test.log` |
| `tests/sim-boss-chest-port.test.ts` | **NICHT angefasst** (`git diff 8fa2b3b9 HEAD -- <datei>` = leer) und in der Suite grün | Suite-Log + git |
| Fullrun-Guard `scripts/m10-fullrun-guard.mjs` (flock) | **PASS, rc=0**: Boss-Sekunden **[300, 600, 900, 1200, 1500, 1800]** (bitgleich zur Baseline docs/baselines/m11-v1-fullrun-guard.json @4ee5085d), **chestsDropped 6 == bossesDefeated 6**, Sieg dawn, 0 JS-Fehler, Heap −29,8 % | `~/games/.evidence/m11-sim-boss-chest-bind/m11-sim-boss-chest-bind-k4-fullrun.json` |
| Determinismus `scripts/m11-sim-parity.mjs` (3 Seeds × 2 Reps × 700 s, sim-exakt, kein flock) | **DETERMINISTISCH, 0 Abweichung, 0 JS-Fehler** — je Seed **bitgleich zur eigenen Basis** (Base-Check ohne Bindung, gleicher Branch-Point; nur der bekannte volatile NACH-Fenster-Zähler `spawnCallsPerRep` ausgenommen, siehe m11-sim-movement-bind K3) | `~/games/.evidence/m11-sim-boss-chest-bind/m11-sim-parity-boss-{bind-k2,chest-bind-k3}.json` + `m11-sim-parity-base-check-no-bind.json` |
| Import-Guard phaser/three (gebundene Pfade + Sim) | grün: src/sim/systems-{boss,chest}.ts importieren nie phaser/three (Port-Test-Guard in der Suite); Adapter importieren die Sim-Module nur in Richtung Adapter → Sim | Suite + grep |
| Commit je Karte | #16351 41eac6de · #16352 06d2ab5d · #16353 9c48e749 · #16354 (dieser) | git log |

**Baseline-Stand (wichtig für Nachfolge-Lanes):** die alten Parity-Baselines
(`~/games/.evidence/m11-sim-parity-guard/m11-sim-parity.json` @724c6479 und
`…-movement-bind.json` @462b8ce1) sind für den Branch-Point 8fa2b3b9 STALE — dazwischen liegen
Verhaltens-Merges (u. a. src/data/weapons.ts, systems-3 S5, sim-feedback-adapter). Das gültige
Bitgleichheits-Tor dieser Lane ist Bindung ↔ eigene Basis (Base-Check ohne Bindung am selben
Commit) und ist für alle 3 Seeds erfüllt; das v1-Fullrun-Guard-Baseline-Tor (Boss-Sekunden +
Truhenzahl) ist zusätzlich direkt GLEICH.

**Befund/Zusammenfassung:** Beide portierten Sim-Module sind an den Live-Lauf gebunden und werden
im 60-Hz-Substep-Loop ausgeführt — Run.trySpawnScheduledBosses über `stepBossDirector`, BossSystem
über `stepBossAgentTiming`/`bossSpeedFor`/`stepPendingTimers` (+ `stepBossAttackTimer` post-move,
K1-B), ChestSystem über `spawnBossChest`/`stepChestOpenings`/`chestGlowPhase`, PickupSystem über
`GemDirectorSoA` (drop/applyCap/step) mit Sprite-Spiegel. Kein Verhaltens-/Balance-Change —
belegt durch Fullrun-Guard (bitgleich zur v1-Baseline), Parity-Harness (bitgleich zur eigenen
Basis) und Suite 0 fail. SSOT-Dateien unangetastet.

**Merge-Hinweis (Konfliktflächen):** src/scenes/Run.ts (Import + trySpawnScheduledBosses-Körper +
1 Scratch-Feld), src/systems/BossSystem.ts (Imports + update-Timing-Block + decayPending +
Scratch-Felder), src/systems/ChestSystem.ts (Imports + spawn-Ausschnitt + updateOpenings +
2 Scratch-Felder), src/systems/PickupSystem.ts (Imports, Klasse weitgehend umgebaut auf
Director-Delegation), tests/sim-boss-chest-bind.test.ts (NEU). Bei Konflikt: Sim-Bindung behalten,
v1-Inline-Reste fallen lassen.

## Review (reviewer, 2026-11-29)

**PASS** (git diff 8fa2b3b9..HEAD, Commits 41eac6de/06d2ab5d/9c48e749/069e9ea4): genau die 7
geclaimten Dateien, SSOT-Diff leer, Port-Test 0 Zeilen Diff. Op-für-op verifiziert:
`stepBossAgentTiming(…, false)` ruft `stepBossAttackTimer` darin NIE (short-circuit in
systems-waves.ts:433) → kein Doppel-Decay, einziger Decay post-move hinter `isPointInView`;
`decayPending`-Spiegelbedingung `t - dt > 0` ist das exakte Komplement zur Sim-Bedingung inkl. FP;
`stepBossDirector` = v1-Schleife inkl. dawn/Flags; Chest-Events via Pre-Step-Snapshot korrekt,
Burst-Pool-Reihenfolge bitgleich; Pickup-Spiegel läuft nicht auseinander (alle Mutatoren syncen,
XP-Erhaltung gepinnt). Tests nicht tautologisch. Tore eigenständig nachgeprüft: tsc rc=0,
bind+port 30/30, volle Suite 273 Dateien / 2927 Tests 0 fail. 3 nicht-blockierende Nits:
(1) Inline-Type-Import in PickupSystem (umgesetzt im Abschluss-Commit), (2) syncGems setzt
Sprite-Alpha je Frame (werteidentisch, mikro-kosmetisch), (3) string-basierte Quelltext-Guards
refactor-brittle (bewusste Bind-Guard-Konvention). Merge frei.
