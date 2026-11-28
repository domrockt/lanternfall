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
Stand 21:40Z: 4/4 Tests grün, tsc OK — Commit durch claimcheck-Hook geblockt, weil
`tests/**` an m11-split vergeben ist (Bedarf in `.dispatch/requests.md` 21:40Z gemeldet; Datei
liegt fertig im Worktree).

## K4 — Ist-Werte der v1-Referenz (21:35Z, main 4ee5085d, Renderer `Mesa Intel(R) Graphics (RPL-S)`)

| Baseline | Kernwerte |
|---|---|
| `m11-v1-determinism.json` | `deterministic=true`, 3 Seeds (101/202/404) × 2 Reps bitgleich, je 120 Marken, 0 JS-Fehler |
| `m11-v1-balance-corridor.json` | full (6 Runs mira/kael × 101/202/404), `accepted=true`, Endlevel 32/33/34/34/35/35 (Korridor 25–40), 0 unbekannte Violations |
| `m11-v1-fullrun-guard.json` | `passed=true`: 6/6 Bosse im ±2-s-Fenster, 6 Truhen, `resultReason=dawn`, Level 34, 3349 Kills, 30.2 Sim-min, Heap 64.0 → 48.3 MB (−24,5 %), 0 JS-Fehler |
| `m11-v1-golden-frame.json` | Kopie von `shots/m10-golden-frame-baseline.json` (nur gelesen): Hashes 9d3f3b2a…/b4555df0…/a9f247a9… je Seed 101/202/404, 600 Ticks, 30 Sim-s |

## M11-Gate-Nutzung

m11-proto / m11-split / m11-gate vergleichen gegen diese vier JSONs:

1. **Determinismus:** gleiche Instrumente mit gleichen Seeds starten (3 Seeds × 2 Reps);
   v2 muss `deterministic=true` halten — die v1-Welt (Sim-Logik, Spawn, RNG) wird unverändert
   übernommen, also gilt weiterhin: gleicher Seed = bitgleicher Lauf.
2. **Balance:** Dom-Korridor `full` — Endlevel 25–40, Boss-Dauer 20–60 s, kein Tod vor Minute 15.
   v2-Anderungen (Rendering, HD-2D) dürfen KEINE dieser Zahlen verschieben; Delta-Tabelle in der
   jeweiligen Lane-Doku.
3. **Inhalte/Verlauf:** Fullrun-Guard — 6/6 Bosse bei 300/600/…/1800 s ±2 s, 6 Truhen, Sieg
   `dawn`, Heap-Tor ≤ +15 %.
4. **Golden-Frame:** die drei Hashes pinnen das exakte Sim-Verhalten bei 600 Ticks; ein
   geplanter Verhaltens-Änderungsschritt in m11-split muss den Rebaseline-Prozess
   (vgl. docs/lanes/m10-golden-frame-guard.md) nutzen, sonst ist jede Abweichung ein Befund.

Werkzeug: `flock /home/ai/games/.lf-perf.lock node scripts/m11-v1-baseline.mjs` erzeugt alle vier
Dateien neu (NIE stillschweigend — nur mit Begründung im Commit, Baseline-Commit-Meta ändert sich
dann sichtbar).

## Verlauf / Befunde

- Renderer-Probe crashte 2× transient (`Target page ... closed`); Fix: 3 Versuche mit Browser-Neustart. Standalone-Probe zeigte Mesa Intel RPL-S (kein SwiftShader).
- `m10-balance-corridor.mjs full` crashte 21:17Z mit Boot-Timeout (waitForScene 8 s, vermutlich Last durch Parallel-Lanes); Retry um 21:26Z lief sauber durch (exit=0). Frische-Prüfung ins Skript eingebaut: eine stale `shots/m10-balance-corridor-full.json` (13:52Z) wurde NICHT als Baseline übernommen.
- `m10-fullrun-guard.mjs` akzeptiert nur `--out <pfad>` (space-separated), nicht `--out=<pfad>` — Instrument unverändert, Aufruf angepasst.

## Merge auf main (2026-11-28, Merge c826918a)

- #14964 K2: Baseline-Metadaten nach Rebase aktualisiert (mainCommit 459544f7 -> 4ee5085d, Rebase-Äquivalent, Fix-Commit aadd0593); Guard-Test 4/4 grün auf main; Kontroll-Screenshots shots/merge-m11-v1-baseline-check-960.png + -1280.png sauber (Commit 49055338).
- #14966 K4: .lane-done nach Merge aus main entfernt (Merge-Commit c826918a enthält die Entfernung); Lane-Karten #14963-#14966 auf main-Board neu angelegt (lane #14629-#14632).
