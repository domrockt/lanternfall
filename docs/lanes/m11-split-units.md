# Lane m11-split-units (M11 Karte 2, KP S1) — `src/sim/`: units.ts + SoA-Kern + 60-Hz-Takt

Gebunden an Plan v2.md Karte 2 (m11-split-units, KP, S1); Kette: S0 m11-split (abgeschlossen, Commit 89e34f5f) →
**S1 diese Lane** → S2 m11-split-events. Tor: Determinismus bitgleich je Schnitt (Baseline aus m11-split K1),
KEIN Verhaltens-/Balance-Change, kein Three.js. Worktree `/home/ai/games/lf-lanes/m11-split-units`, Branch
`m11-split-units` (Basis 7167b999 = m11-0-Ende; die S0-Commits aus m11-split liegen auf dem Nachbar-Branch und
werden vom Merge-Job zusammengeführt — diese Lane hat absichtlich keine Dateien berührt, die S0 geändert hat:
Run.ts-Änderungen betreffen nur `updateEnemies`/`simulate`-Zeilen, die S0 nicht anfasst).

Karten: #14923 K1 units.ts · #14924 K2 SoA-Kern · #14925 K3 Tore · #14926 K4 Doku.

---

## K1 (#14923): `src/sim/units.ts` — EINZIGE Umrechnungsstelle px↔m

- `PX_PER_METER = 32`, `pxToM`/`mToPx` (`m = px / 32`, Leitfaden §5.1/§6.1), `pxAsMeters` für Konsumstellen.
- **Grep-Beleg:** `px / 32`-Arithmetik existiert nur in `src/sim/units.ts` (Rest des Baums: nur `Math.PI / 32`
  als Winkelkonstante in `src/input/Gamepad.ts`/`TouchControls.ts` — keine Pixel-Skalierung).
- `src/data` bleibt vollständig in v1-Pixeln.
- Schlüssel-Eigenschaft für die Migration: 32 ist Zweierpotenz → px→m→px-Roundtrip **bit-exakt** (nur der
  Exponent verschiebt sich, Mantisse unberührt). Tests 5/5 (`tests/sim-units.test.ts`), tsc rc=0.
- Commit 4604c320.

## K2 (#14924): SoA-Kern + 60-Hz-Akkumulator + Migration Bewegung/Separation

**`src/sim/state.ts`** — flache typisierte Arrays (`x, y, vx, vy, hp` als Float64, `type`/`frame` als Int32,
`facing` Int8, `flags` Uint8-Bitfeld `ENEMY_FLAGS`) für Gegner (Kapazität 1024, Pool-Deckel v1 liegt darunter)
plus `PlayerSoA` (Spieler-Kernfelder). Slot = Position in `enemies.active` während des Bewegungs-Stages;
`syncFrom` spiegelt, `mx()/my()` liefern Meter-Sichten **ausschließlich über units.ts**. Pools wie v1: der
v1-`EnemyPool` bleibt Eigentümer der Entity-Objekte (Adapter hält beide Sichten zusammen — S3–S5 migrieren die
Rest-Systeme, dann wird der Pool zum Array-Recycling).

**`src/sim/clock.ts`** — fester 60-Hz-Akkumulator (`SIM_TICK_HZ=60`, `advance(dt)` → ganze Ticks, Carry,
Spiral-of-death-Cap 5 Ticks/Frame, `alpha` für die spätere Renderer-Interpolation). **Bewusst ungedrahtet:**
der Live-Tick ist v1 `SIM_MAX_STEP = 1/20` (m10-run-determinism-fix); eine Umstellung wäre eine
Verhaltensänderung und würde das Tor dieser Lane (bitgleiche Baseline) brechen. Verdrahtung passiert in S2
(SimView/Events), wo Interpolation den Taktwechsel sichtbar machen kann.

**`src/sim/systems/enemyMovement.ts`** — erstes migriertes System (Bewegung/Separation):
`stepEnemyMovement()` läuft Separation (SpatialHash-Query + `separationPush`), Knockback-Decay/-Clamp,
Integration und Welt-Clamp **auf den SoA-Arrays** aus — Op-für-Op die v1-Arithmetik aus `Run.updateEnemies`
(Reihenfolge, Assoziativität, Konstanten unverändert; `Phaser.Math.Clamp`-Semantik als ternäres `clampWorld`
nachgebaut). KI, Swarm-Wobble, Timer und Terrain-Cache bleiben bis S3 in Run.ts.

**Adapter (`Run.updateEnemies`):** SoA-Spiegel auffrischen → indexed Loop (Slot = Listenposition) → je Gegner
Terrain-Faktor + Move-Params (wiederverwendetes Objekt, keine Allokation) → `stepEnemyMovement` → die vier
Kernwerte (x, y, vx, vy) werden **sofort** in die Entity zurückgeschrieben. Das ist wesentlich: der
SpatialHash hält Entity-Referenzen und liest Positionen live — die v1-Separation ist reihenfolgeabhängig
(Nachbarn mit kleinerem Index haben ihren Schritt schon hinter sich); der Rückschrieb erhält genau das.
Spieler-Kernfelder werden je Sim-Schritt in `playerSoa` gespiegelt (nur lesend, keine Rückwirkung).

**Bit-Identitäts-Test** (`tests/sim-enemy-movement.test.ts`): unveränderte Kopie der v1-Loop-Arithmetik als
Referenz, beide Pfade bekommen dieselben LCG-gewürfelten Eingaben (vereinzelt / dichter Klumpen / Freeze /
Weltrand) und liefern **bitgleiche** x/y/vx/vy (`toBe`). Plus `tests/sim-state.test.ts` (Spiegel, Flags,
Meter-Sichten) und `tests/sim-clock.test.ts` (Tick-Schrittfolge FP-exakt auf Zweierpotenz-Takt, 60 Hz ±1
durch das 1/60-Add-Raster, Spiral-Schutz). tsc rc=0. Commit a63e71cc.

## K3 (#14925): Tore

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npm test` | **256 Dateien / 2727 Tests, 0 fail** (rc=0) | `~/tmp/m11-split-units-k3-test.log` |
| Determinismus-Harness (Seeds 101/202/404, je 2 Runs, 120 s @30x) | **DETERMINISTISCH — alle Marken bitgleich**; Finals exakt wie Baseline (101: kills 57/level 6 · 202: 67/7 · 404: 73/8) | Verdict `/home/ai/games/.evidence/m11-split-units/m10-run-det-verdict.json`, Marken `m10-run-det-<seed>-r<rep>.json` (dito) |
| Bitgleichheit zur m11-split-K1-Baseline | **Ja** — Verdict-JSONs normalisiert (ohne volatile `generatedAt`) identisch; alle Vertragsfelder (character/deterministic/maxSeconds/perSeed/reps/scale/seeds) bitgleich | Baseline `/home/ai/games/.evidence/m11-split/m10-run-det-verdict-baseline.json` |
| Golden-Frame-Guard (3 Seeds × 2 Runs, 600 Ticks) | **PASS, matchesBaseline=true**, 0 JS-Fehler, Hashes je Seed bitgleich (9d3f3b2aff8461fc / b4555df0be113816 / a9f247a96b2e34d6), Renderer `Mesa Intel(R) Graphics (RPL-S)` (iGPU, kein SwiftShader) | `/home/ai/games/.evidence/m11-split-units/m10-golden-frame-verdict.json` |
| `npm run build` | rc=0 (380 ms) | `~/tmp/m11-split-units-k3-build.log` |

Hinweis Methodik: erster Harness-Anlauf brach mit `__lf`-Boot-Timeout ab, weil parallel die Vitest-Suite lief
(Last); Probe allein (kein Code-Fehler) → serieller Lauf bestand beide Instrumente. Instrumente unverändert
genutzt (`--tag=m11-split-units`), Tor nicht abgeschwächt.

## K4 (#14926): Was liegt in `src/sim/`, was folgt

**Liegt (S1):** `units.ts` (px↔m, einzige Stelle), `state.ts` (SoA-Kern Gegner + Spieler, Meter-Sichten),
`clock.ts` (60-Hz-Akkumulator, ungedrahtet), `systems/enemyMovement.ts` (Bewegung/Separation auf Arrays).

**Folgt (Plan v2.md S2–S5):**
- **S2 m11-split-events:** `sim/events.ts`-Ringpuffer (Treffer/Tod/Level-up/Bossauftritt/Truhe/Explosion) +
  `SimView` als nur-lesende Sicht auf die Arrays; Phaser-Adapter und Three-Renderer implementieren beide
  `GameRenderer`; hier wird auch der 60-Hz-Takt verdrahtet (Akkumulator aus `clock.ts`, Interpolation über
  `alpha`).
- **S3–S5 m11-split-systems-1..3:** Rest-Systeme einzeln auf die Arrays — KI/Timer/Terrain (Bewegung
  vollständig), Kampf/Projektile, Wellen/Boss/Truhe/XP; danach wird der SoA-Kern Eigentümer des Pools
  (Array-Recycling statt Entity-Objekte) und `src/logic/separation.ts`/`SpatialHash` ziehen in `src/sim` um.
- **Offene Punkte:** `frame`/`facing` im SoA-Spiegel sind Platzhalter (ENEMY_FRAME_NONE/0), bis die Frame-Logik
  migriert (S3); `PlayerSoA.vx/vy` bleibt 0 (v1-Spieler-Movement führt keine Velocity). Elite-Rim-Defs teilen
  sich den Typ-Index ihrer Basis-Def (`<base>_rim` → Basis-Index).
