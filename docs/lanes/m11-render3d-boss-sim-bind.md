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
