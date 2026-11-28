# Lane m11-v1-baseline — v1-Referenz-Messwerte pinnen (M11-Vorbereitung)

Ziel (Dom 20:40Z Punkt 1): v2 muss Spielgefühl und Balance von v1 halten. Die v1-Referenz wird als
committete Baseline-JSONs unter `docs/baselines/` pinnen, damit M11-split / m11-proto / m11-gate
jeden Schritt gegen die v1-Welt verifizieren können. Disjunkt zu `docs/v1-reference.md` (liegt bei
merge-m10-v10-release-prep).

## K1 — Instrumente (nur konsumiert, nicht geändert)

| Instrument | Aufruf | flock | Ausgabe-Schema (Kernfelder) |
|---|---|---|---|
| Determinismus `scripts/m10-run-determinism.mjs` | `--seeds=101,202,404 --reps=2 --seconds=120 --json=<pfad>` | nein (sim-exakt) | `{ generatedAt, seeds, reps, maxSeconds, scale, character, deterministic, perSeed:[{seed, identical, divergingMarks, firstDiff}] }` |
| Balance-Korridor `scripts/m10-balance-corridor.mjs` | `full` (6 Runs, 30-min-Referenz) | nein (feste Substeps) | `{ mode, corridor:{endLevel:[25,40], bossDurationSec:[20,60], noDeathBeforeMinute:15}, renderer, runs, endLevels, bossRuns, violations, accepted }` |
| Fullrun-Guard `scripts/m10-fullrun-guard.mjs` | `--out=<pfad>` | JA (Echtzeit-/FPS-relevant) | `{ bossesSpawned:[{index,at}], bossesDefeated, chestsDropped, resultReason, kills, level, heap:{startMB,minute1MB,endMB}, jsErrors, gates:{passed,failures}, passed }` |
| Golden-Frame `shots/m10-golden-frame-baseline.json` | nur LESEN (Datei ist bei m10-golden-frame-rebaseline-r4 geclaimed) | — | `{ seeds, ticks, simSeconds, hashAlgorithm, perSeed:{<seed>:{hash, marks, final, lastMark}} }` |

Keins der vier Skripte wurde angefasst; das Golden-Frame-Baseline-JSON wird nur kopiert (kein
Schreibzugriff auf die Original-Datei).

## K2 — Baseline-Lauf

`scripts/m11-v1-baseline.mjs` (NEU, Disponent-Datei) startet die drei Lauf-Instrumente als
Child-Prozesse und schreibt vier angereicherte Baseline-JSONs nach `docs/baselines/`:

- `m11-v1-determinism.json` (3 Seeds × 2 Reps bitgleich)
- `m11-v1-balance-corridor.json` (Dom-Korridor, full)
- `m11-v1-fullrun-guard.json` (6/6 Bosse, Truhen, Sieg, Heap)
- `m11-v1-golden-frame.json` (Kopie der Golden-Frame-Baseline + Metadaten)

Jede Datei bekommt einen Meta-Block: `{ lane, generatedAt, mainCommit, renderer }`.
Metadaten: main-Commit = HEAD-Kurz-SHA bei Erzeugung, Renderer-String = WebGL
`UNMASKED_RENDERER_WEBGL` (Doms Regel: SwiftShader-Belege sind ungültig).

Lange Läufe laufen unter `flock /home/ai/games/.lf-perf.lock` (ein Aufruf um den gesamten
Baseline-Lauf; genau eine Sperre im System).

## K3 — Guard-Test

`tests/v1-baseline.test.ts`: Existenz, Schema-Vollständigkeit (Bosse/Truhen/Marken/Korridor-Werte,
Renderer-String), Aktualität (Baseline-Commit ist Ancestor von HEAD, nicht nur frisch).

## K4 — M11-Gate-Nutzung

m11-proto/m11-gate vergleichen gegen diese vier JSONs (gleiche Instrumente starten, Felder
gegen Korridor/Golden-Hash vergleichen; Delta-Tabelle in der jeweiligen Lane-Doku).
