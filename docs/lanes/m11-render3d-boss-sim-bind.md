# Lane m11-render3d-boss-sim-bind

Ziel: Die 6 Boss-Billboards (`src/render3d/bosses.ts`, Lane m11-bosses-v2-integrate) an die echte
Sim binden. `SimBindSource` (`src/render3d/simSource.ts`) exponiert die Boss-Zustände als
**BossMirror**, `bosses.ts` rendert sie. Die Verkabelung in `main.ts` bleibt bewusst ausgespart
(wartender Job: m11-render3d-scene-abnahme).

Board-Karten: #17363 (K1) … #17367 (K5), je 1 Commit (Präfix `M6-m11-render3d-boss-sim-bind:`).

---

## K1 (#17363) — Befund: Was exponiert die echte Sim für Bosse?

**Frage:** Liefert der echte `SimView` (`src/sim/view.ts`) Boss-Felder (Spawn-Zeitpunkte, Typ,
Position, HP, Tod)?

**Antwort: NEIN.** `SimView` ist der nur-lesende Vertrag des S1-Gegner-Kerns:
`EnemyCoreArrays = Pick<EnemySoA, "capacity"|"x"|"y"|"vx"|"vy"|"hp"|"type"|"frame"|"facing"|"flags"|"count">`.
Es gibt kein Boss-SoA, keine Boss-Positionen, kein Boss-HP im SimView. `ENEMY_FLAGS.boss`
(`src/sim/state.ts`, Bit 1) markiert lediglich, dass ein *Gegner-Slot* ein Boss ist — das setzt
aber der Phaser-seitige Adapter (`BossSystem.spawn` via `Run.spawnBossAt`), nicht der Sim-Kern.

**Bestehende Exporte, an die die Bindung stattdessen anknüpft (alle phaser-frei, getestet):**

| Export | Ort | Bedeutung |
|---|---|---|
| `stepBossDirector(flags, elapsed, dawn, out)` | `src/sim/systems-waves.ts` | fällige Boss-Indizes je Tick, op-für-op zu `Run.trySpawnScheduledBosses` (Bosse 0–4 ab `bossSpawnSecond(i)`, Endboss 5 ab `FINAL_BOSS_AT` mit dawn-Gate) |
| `bossSpawnSecond(i)`, `FINAL_BOSS_AT = 1800` | `src/logic/scaling.ts`, re-exportiert in `systems-boss.ts` | Spawn-Sekunden 300/600/900/1200/1500/1800 |
| `BOSS_COUNT = 6` | `src/sim/systems-boss.ts` | Slot-Anzahl |
| `BOSSES` (`BossDef`: `hp`, `speed`, `atSecond`, `touchDamage`) | `src/data/bosses.ts` | Boss-Stats (HP-Basis, Grundtempo) |
| `bossSpeedFor(base, farSeconds, dist, phase3)` / `accrueBossCatchup` | `src/sim/systems-boss.ts` | Catch-up-Tempo (M10-boss-lure-fair) |
| `bossPhase(hpRatio)` | `src/logic/bosses.ts` | Endboss-Phasen (nur Info; HP-HUD bleibt separater Job) |

**Kein Claim-Erweiterung auf `src/sim/**`:** Bindung erfolgt ausschließlich *lesend* über die
obigen Exporte. Die Position/HP-Pflege (Bewegung Richtung Spieler, Tod) ist eine dokumentierte
**renderer-seitige Interimslösung in `src/render3d/simSource.ts`** — gleiche Linie wie die
Interims-`frame`/`facing`-Ableitung dort (Lückenliste K1 Nr. 6/7 des Vorgänger-Lanes).

**Interim-Semantik des BossMirror (K2, bewusst und dokumentiert):**
- Spawn: je Tick `stepBossDirector(flags, elapsed, dawn=false, out)`; `dawn=false`, weil die
  Bind-Quelle kein Dämmerungs-Endspiel führt (Endboss spawnt bei 30:00).
- Position: Spawn am Gegner-Ring (380 px, wie die Enemy-Slots der Quelle), danach Annäherung an
  den Spieler-Bot mit `BOSSES[i].speed` px/s inkl. Catch-up über `bossSpeedFor`.
- HP: `BOSSES[i].hp` bei Spawn; die Bind-Quelle führt KEINE Kampfsimulation (auch die Gegner
  sterben dort nicht), daher geschieht Schaden/Tod nur über den dokumentierten deterministischen
  Hook `hurtBoss(i, dmg)` (Test-/Probe-Pfad) — `hp <= 0` → `alive = false`, Slot auf `PARK_M`.
- Facing: 8er-Oktant aus Bewegungsrichtung (identisch zur Enemy-Ableitung).
- v1-Referenzwerte: Spawn-Sekunden 300/600/900/1200/1500/1800
  (docs/baselines/m11-v1-fullrun-guard.json).

---

## K2 (#17364) — BossMirror in SimBindSource (Commit 24c1ba07)

`SimBindSource.bossView` (SoA, 6 Slots, Slot i ≙ `BOSSES[i]` ≙ `BOSS_IDS[i]`):
`x`/`z` (Meter via pxToM), `hpRatio` (0..1), `facing` (0..7), `alive` (0/1), `bossIds`
(`BOSSES[i].id`), `count = BOSS_COUNT`. Tick-genau gepflegt in `stepTick`
(Schritt 2b Director-Spawn, 3b Bewegung, 5 `mirrorBosses()`):
- Spawn je Tick über `stepBossDirector(flags, elapsed, dawn=false, out)` — op-für-op zu
  `Run.trySpawnScheduledBosses`; dawn=false (Bind-Quelle führt kein Endspiel).
- Spawn-Position: Gegner-Ring (380 px) mit INDEX-FESTEM Winkel — **kein Verbrauch des
  Wellen-RNG**, der Enemy-Verlauf bleibt bitgleich (Test belegt es).
- Bewegung: Annäherung an den Spieler-Bot mit `BOSSES[i].speed` px/s, Catch-up über den
  Sim-Export `bossSpeedFor` + `accrueBossCatchup` (Agent-Form, px-Raum wie v1).
- PARK_M (-1000 m) nur für inaktive/verstorbene Slots (kein Geister-Render, wie K1.3 der
  Enemy-Mirrors). Hooks `hurtBoss(i, dmg)` (Tod bei hp ≤ 0) und `debugSpawnBoss(i)`
  (v1-Parallele: `Run.debugSpawnBoss`) sind deterministische Test-/Probe-Pfade, dokumentiert
  als Interim — die Bind-Quelle führt keine Kampfsimulation.

## K3 (#17365) — bosses.ts an BossMirror binden (Commit a520a22c)

`BossBillboardLayer.syncMirror(mirror, lantern, tick)`: Spawn/Update/Despawn je Slot;
8-Richtungs-Auswahl aus `facing` für Forge-Bosse (`framesPerDir > 1`), Brücken-Bosse
(moor_queen/bell_golem/coven) bleiben dir 0/frame 0 (V1-Silhouette ohne Richtungen, wie im
integrate-Probe). Frame-Zyklus tick-gebunden (`BOSS_FRAME_TICKS = 8` → 8 Frames über 64 Ticks).
Boden-Ankerung bleibt über `place()`/`heightNearest`. Neu: `visibleCount` (K4-Zähler).
Struktur-Vertrag `BossMirrorView` ist bewusst in bosses.ts definiert (Layer kennt KEINE
Sim-Quelle). **HP-Anzeige bewusst NICHT hier** — HUD-Thema, separater Job (m11-render3d-hud-bind).
Neuer Probe-Entry `bootBossSimProbe()` in bosses.ts (Muster wie `bootBossesProbe`) — kein main.ts-Edit.

## K4 (#17366) — Despawn/Tod deterministisch (Commit c4803089)

tests/render3d-boss-sim-bind.test.ts (11 Tests, alle grün):
- `hurtBoss` → hpRatio exakt, Tod → alive 0 + PARK_M, KEIN Geister-Respawn (Flag bleibt).
- Layer: nach Tod `visibleCount = 0`, Mesh unsichtbar, Schatten-Instanz Skala 0 (keine Leichen).
- Spawntick des ersten Bosses exakt 18000 = `bossSpawnSchedule()[0] · 60` (echter Director-Pfad).
- Determinismus: advance()-Pfad vs. stepTick()-Kette bitgleich inkl. Boss-Tod; zwei Quellen mit
  gleichem Seed bitgleich; Boss-Spawns ohne RNG-Verbrauch (Enemy-SoA bitgleich zum boss-freien Lauf).

## K5 (#17367) — Probe + Abnahme (Commit: siehe git log)

- `scripts/m11-render3d-bosssim-probe.mjs`: Vite-Devserver + Route-eingespieltes Probe-HTML
  (KEIN main.ts-Edit), rendert die echte Kette `src.advance(dt)` → `syncMirror(...)` auf der
  iGPU. **Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`** —
  gültig, kein SwiftShader. PASS: Boss 0 (moor_queen) nach fastForward 305 s echt getaktet
  gespawnt (Tick 18000, Director), Boss 1 (bone_lord) deterministisch; Layer sichtbar/mirror
  konsistent (sichtbar=1→2, mirrorAlive=1→2). JSON-Beleg:
  `~/games/.evidence/m11-render3d-boss-sim-bind/probe.json`.
- Screenshots (Abnahme, in git): `shots/abnahme/m11-render3d-boss-sim-bind-{moor-queen,bone-lord,overview}-{640x360,1280x720}.png`
  — je 2 Boss-Typen (Übergang moor_queen, Forge bone_lord), bodenverankert.
- **art-director-Sichtprüfung:** siehe Urteil unten (wird nach Rücklauf ergänzt).
- Full-Gate: `npm run build` rc=0, `npm test` 298 Dateien / 3193 Tests grün.

### art-director-Urteil (K5)

**PASS** (Subagent, 2026-11-29; Belege: shots/abnahme/m11-render3d-boss-sim-bind-*):
- Bodenverankerung ok: bone_lord Fuß setzt am Boden auf (+Bodenschatten), moor_queen bündig,
  kein Schweben/Einsinken.
- Pixel-Billboard ok: nearest, hart gestufte Kanten, ganzzahliger Raster, keine Mixel/Verzerrung.
- Sim-Bindung ok: bone_lord (Boss #2) seitlich + moor_queen (Boss #1) im selben Bild (simultane
  Bindung beider Slots), overview zeigt jagenden Boss am Spieler-Zentrum.
- Lesbarkeit bei Nacht ok: Silhouetten über Krone/Augen/Zähne bzw. Bleichkopf/Flammenkrone ablesbar.
- Nicht-blockierende Hinweise (kein Kriterium dieser Lane): Overview ohne Spielerfigur/Laternen-
  Licht (relevant für Licht-Stimmungs-Abnahme); moor_queen-Unterseite grenzwertig lesbar —
  ggf. Rim-Light 1 Stufe heller bei künftiger Gelegenheit.

## Grenzen / offene Punkte

- Bind-Quelle ohne Kampf: Boss-HP/Tod nur über die dokumentierten Hooks — die echte
  Schadens-Kopplung (Waffen → Boss-HP) kommt mit der Combat-Bind-Lane/scene-abnahme.
- `mesh.count`-Kapazitätsoptimierung (Instanz-Puffer + `mesh.count = n`) bleibt beim Claim
  m11-render3d-billboard-atlas; hier sind es 6 Einzel-Meshes, Despawn via visible=false.
- main.ts-Verkabelung: wartende Karte im Job m11-render3d-scene-abnahme (Anschlussdokumentation
  dort); dieses Lane-Briefing schließt sie bewusst aus.
