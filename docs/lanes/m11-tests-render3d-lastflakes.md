# Lane m11-tests-render3d-lastflakes — Test-Flakiness unter Last (#22731–#22734)

**Auftrag:** Dokumentierte Test-Flakiness unter Last fixen (Nebenfund in
`docs/lanes/m11-render3d-post-dim-glow.md`, Abschnitt "Offene Punkte":
„render3d-boss-sim-bind / terrain Timeouts bei parallelen GPU-/CPU-lastigen Jobs
(5000-ms-Limit); in Isolation grün"). Tor bleibt scharf: keine gelockerten
Assertions, Timeout ≠ grün.

## Root-Cause (K2, belegt)

Die drei Heavy-Tests in `tests/render3d-boss-sim-bind.test.ts` lassen die Sim
in einem Test 18 000+ Ticks durchlaufen („Spawntick des ersten Bosses" = 300 s
bei 60 Hz; K5-Abnahme „Mirror-Werte bitgleich" = 600 Ticks × 2 Quellen; K5
„6/6 Boss-IDs" = 18 000 Ticks). Vitest hat kein `testTimeout` konfiguriert —
es gilt das Default-Limit **5000 ms je Test**, lastunabhängig fest.

Gemessen am vollständigen `npm test` (4289 Tests, Merge-Gate-Scope) unter
simulierter Lane-Last (10 CPU-Busy-Worker + 3 parallele `npm run build`):

| Test (render3d-boss-sim-bind) | Dauer unter Last |
|---|---|
| „Spawntick des ersten Bosses == bossSpawnSchedule" | 3196–4080 ms |
| K5 „Mirror-Werte bitgleich gegen Sim-Referenz" | 2796–3591 ms |
| K5 „6/6 Boss-IDs über den Mirror sichtbar" | 3311 ms |

→ **< 1 s Toleranz zum 5-s-Limit.** Bei etwas höherer Last (mehr parallele
Lanes, schnellere Maschinen-Konkurrenz) kippt der Test über das Fenster → der
dokumentierte Timeout. In Isolation (2,4 s Wall für alle 3 Dateien) tritt er
nie auf — passend zum Nebenfund.

**Terrain-Dateien:** `tests/terrain-coverage.test.ts` und
`tests/terrain-filter.test.ts` waren unter vollem Suite-Lauf mit Last **max.
≤ 210 ms** (60/60 Tests pro Messung) — sie sind trotz Namensnennung im
Nebenfund **nicht** die Flaky-Quelle und wurden nicht geändert. Die
Nennung im Nebenfund war vermutlich ein Sammelbefund derselben Lane-Familie.

## Fix (K2/K3, Assertions bytegleich)

`tests/render3d-boss-sim-bind.test.ts`: `vi.setConfig({ testTimeout: 30_000,
hookTimeout: 15_000 })` — das Messfenster ist an den deterministischen
Testaufwand gekoppelt (30 s ≈ 7× Worst-Case unter Last) und damit
lastunabhängig. **Keine Assertion geändert** (`git diff` gegen main: 0
geänderte expect/toBe-Zeilen), ein echter Fehler bleibt rot — nur das
lastabhängige Timeout-Fenster ist weg. Kein `src/**`-Change nötig.

## Vorher → Nachher (je 3 × volles npm test unter Last)

| Messung | Läufe | Timeouts | Suite-Exit | Worst boss-sim-bind | Beleg |
|---|---|---|---|---|---|
| Vorher (5-s-Default) | 3 | **0** (0/12 867) | 0/0/0 | 4080 ms (< 0,9 s Toleranz) | `~/games/.evidence/m11-tests-render3d-lastflakes/before.json` |
| Nachher (30-s-Fenster) | 3 | **0** (0/12 867) | 0/0/0 | 4220 ms (7× Toleranz) | `~/games/.evidence/m11-tests-render3d-lastflakes/after.json` |

Ehrliche Einordnung: In den 3 Baseline-Läufen reproduzierte der Timeout nicht
mehr (Lastsimulation = 10 Busy-Worker + 3 Builds ist mild gegenüber dem
Spitzen-Betrieb, in dem der Nebenfund entstand). Der Fix adressiert den
belegten **Risiko-Abstand** (< 0,9 s) statt eines beobachteten Timeouts: das
Fenster kann unter keinem realistischen Lastniveau mehr das kippen, was vorher
bei ~4,1 s an einem 5-s-Limit hing.

## Betroffene Merge-Gates

Merge-Gates, die `npm test` (volle Suite) fahren, trugen das Risiko über den
Tests `render3d-boss-sim-bind.test.ts` (11 Tests). `terrain-coverage` /
`terrain-filter` sind von der Messung her unkritisch.

## Werkzeug

`scripts/m11-render3d-lastflakes-probe.mjs`: läuft die 3 Dateien (Default) oder
das volle `npm test` (`FULL=1`) N× unter Last (L Busy-Worker + 3 parallele
Builds), protokolliert je Test Datei/Dauer/Status/Timeout je Run. Nutzung:

```
FULL=1 node scripts/m11-render3d-lastflakes-probe.mjs 3 10 out.json
```

## Verifikation

- `npx tsc --noEmit` rc=0; `npx vitest run tests/render3d-boss-sim-bind.test.ts` 11/11 grün.
- Volle Suite 3× unter Last nach Fix: 4289 Tests × 3, alle passed (after.json).
- `npm run build` rc=0 (K4).
