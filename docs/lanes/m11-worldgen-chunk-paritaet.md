# Lane m11-worldgen-chunk-paritaet

Stand: 2026-11-29. Nachzieher-Test der Lane m11-render3d-kartenrand-kulisse
(Lane-Doku „Offen" Punkt 1 — dort nicht mehr gebaut wegen Supervisor-Budget):
der im Test-Docstring zugesagte **Chunk-Paritäts-Test**. Karten #22438–#22440
(reservierter Block). Reiner Vergleichstest — **keine Produkt-Edits**:
`src/worldgen/**` und `src/render3d/worldfield.ts` (fremd-claimed) sind
unangetastet geblieben (nur Commits an `tests/worldgen-chunk-paritaet.test.ts`
und dieser Doku).

## Was gepinnt ist (K1, Commit ee5b3164)

`tests/worldgen-chunk-paritaet.test.ts` pinnt die **Feldgrößen-Unabhängigkeit**
des Welt-Generators auf Bitebene:

- **Signatur:** `generateChunks(minCx, minCy, chunksX, chunksY, seed)`
  (`src/worldgen/terrain.ts` Z. 182, Welt-Seed `WORLD_SEED = 1234` wie in
  `src/render3d/terrain.ts`/`worldfield.ts`).
- **Kernfall:** `generateChunks(0,0,4,4)` vs `generateChunks(0,0,3,3)` — für
  alle **9 Chunks des 3×3-Schnitts** müssen Höhen (33×33 Float32 pro Chunk,
  byteweise über die Roh-Bits verglichen, **kein Epsilon**) und Masken
  (32×32 Uint8) **bitgleich** sein.
- **Verallgemeinerung:** dieselbe Parität für Seeds 0/7/42/20261129 und für
  5×5 vs 3×3, 4×4 vs 2×2, 3×3 vs 1×1. Prinzip: die angefragte Feldgröße darf
  das Bitmuster einer Chunk-Koordinate **nie** ändern — sonst verschiebt ein
  Refactor den Kartenrand unsichtbar (genau das Risiko nach dem
  Kartenrand-Umbau auf 4×4-Felder in m11-render3d-kartenrand-kulisse).

## Wie der Test im Merge-Gate wirkt

Der Test ist eine normale vitest-Datei und läuft mit **`npm test`** — damit in
jedem Merge-Gate und jedem CI-/Verify-Lauf. Bei Verletzung schlägt er mit einer
Diagnosezeile je Chunk fehl, z. B. `chunk (2,0): höhen-byte 0 (gx=0, gy=0):
134 vs 218` — der erste abweichende Byte-Index mit Rasterkoordinate, plus
Masken-Mismatches als `masken-byte …`. Reviewer eines Generator-Refactors
sehen damit sofort, **welche Chunks und welche Rasterpositionen** driften.

## Negativ-Check: der Test fängt echte Drift (K2, Commit 05284235)

Beweis in zwei Stufen, Beleg-Log
`~/games/.evidence/m11-worldgen-chunk-paritaet/negativ-check.log`:

1. **ROT:** Im lokalen Spiel-Clone `generateChunksClone()` im Test (reiner
   Testcode) wurde eine Expectation-Verzerrung „rot gefärbt": **1e-5 m
   Höhenversatz** auf den inneren Chunks des größeren Felds — simuliert die
   feldgrößenabhängige Drift, die ein Ring-Buffer-/Erosion-Refactor stiften
   würde. Echter vitest-Lauf: **rc=1, `1 failed | 4 passed`** — der Komparator
   schlägt auf Bitebene an (`höhen-byte`-Mismatch je betroffenem Chunk).
   1e-5 m = 0,01 mm, unter jeder spielrelevanten und Epsilon-Toleranz — d. h.
   auch subtile Drift wird gefangen. (1e-7 wäre in Float32 bei Höhe 2,6 m in
   der Rundung verschwunden — Float32-Abstand dort ≈ 2,4e-7; deshalb 1e-5.)
2. **ZURÜCKGENOMMEN:** Clone ohne Verzerrung ist bitgleich und bleibt
   dauerhaft mitgetestet (5/5 grün). Der Produktgenerator wurde nie verändert.

## Testergebnisse / Belege

- Zieltest: `npx vitest run tests/worldgen-chunk-paritaet.test.ts` → **5/5 grün**,
  `npx tsc --noEmit` grün.
- Full-Suite (`npm test`): 4190/4198 — **7 Vorab-Fehler** in
  kartenrand-sim/render3d-ambient-life/render3d-glb-parallel-load/
  render3d-props-bind/render3d-ruinen-bind/terrain-Maske sind **ohne meine
  Datei identisch reproduziert** (Baseline-Check,
  `~/tmp/m11-worldgen-chunk-paritaet/baseline-check.log`), 1 weiterer ist
  flaky. Nicht durch diese Lane verursacht, hier nicht behoben (fremde Dateien).
- Roter Negativ-Lauf: `~/games/.evidence/m11-worldgen-chunk-paritaet/
  negativ-check.log`.

## Merge-Hinweis

Vor den drei Lane-Commits liegt Commit `06f7cb5f` („Supervisor-Snapshot WIP",
vom Supervisor gesichert, nicht von dieser Lane): er enthält Änderungen an
`src/worldgen/preview/textures.ts`, `src/worldgen/props.ts`, `src/gfx/*` und
Shot-/Doku-Dateien — **außerhalb meines Claims** (vermutlich Worktree-Reststand
der Vorgänger-Lane beim Snapshot). Die Lane selbst hat nur
`tests/worldgen-chunk-paritaet.test.ts` + diese Doku geändert. Der Merge-Job
sollte den Snapshot beim Merge bewerten (mitnehmen oder auf die ursprüngliche
Lane zurückführen).

## Offen

- Nichts aus dem Auftrag. Die 7 Vorab-Fehler der Full-Suite gehören zu den
  render3d-/kartenrand-Lanes (ggf. flaky-Triage als eigene Karte).
