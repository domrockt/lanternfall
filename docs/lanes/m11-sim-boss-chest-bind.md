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
