# Lane m11-render3d-fx-layer-heap-flake

**Auftrag:** Der heapUsed-Delta-Guard in `tests/render3d-fx-layer.test.ts` (K4 „0 Allokation im update", Grenze 4 MB, Z. ~298) ist unter Volllast flaky — zwei unabhängige Meldungen (m11-render3d-fx-main-anschluss, Commit 8e09ded5; m11-render3d-simsource-elite, Full-Lauf-Delta 5,81 MB). Messung robust machen, **nicht** den Guard entschärfen.

**Dateien (Disponent):** tests/render3d-fx-layer.test.ts, docs/lanes/m11-render3d-fx-layer-heap-flake.md, .lane-done.

## K1 Baseline (2026-11-29, Worktree-Branch `m11-render3d-fx-layer-heap-flake`)

Skript: `~/tmp/m11-render3d-fx-layer-heap-flake/baseline.sh` (20× `npx vitest run tests/render3d-fx-layer.test.ts`, 3× `npm test`; Fail-Klassifikation per Grep auf `4194304|toBeLessThan`).

| Lauf | Fehl-Fails des Guards |
|---|---|
| 20× Einzellauf | **2/20** (single-7: Delta 5.366.856 B; single-12: Delta 5.352.984 B) |
| 3× volle Suite | 0/3 |

Belege: `~/games/.evidence/m11-render3d-fx-layer-heap-flake/single-{1..20}.log`, `suite-{1..3}.log`, `baseline-*.log`.

Beide Fails sind exakt der Guard (AssertionError an Z. 298, Delta ~5,35 MB > 4 MB) — passt zum Melder-Bild: einseitig nach oben verschobenes Einzeldelta durch GC-/JIT-Rauschen.

### Variantenwahl

Kandidaten laut Briefing: (a) min-of-N-Sampling, (b) Siedlungs-/GC-Puffer, (c) Steigung über Iterationen.

**Gewählt: (a) min-of-N mit festem N=5** — kleinste Änderung mit direkter Begründung im Ursachenbild:

- Das Rauschen ist einseitig positiv (GC-/JIT-Tiering-Allokationen können das Einzeldelta nur vergrößern, nie verkleinern). Der **kleinste** von N Deltas ist die belastbarste Schätzung des echten Allokationsverhaltens.
- Eine echte Allokation im update-Pfad bleibt in **jedem** der N Läufe sichtbar (gleiche Allokation pro Iteration) — der Guard wird nicht geschwächt, die Grenze bleibt 4 MB. Gegenprobe (K2) belegt das.
- (b) ist implizit enthalten: der erste der 5 Läufe wirkt als Siedlungs-/Tiering-Lauf; sein Rauschen verwirft `min` automatisch. (c) ist aufwendiger (Regressions-/Steigungslogik) und ändert mehr Teststruktur.
- Festes N=5, kein adaptives Nachwürfeln (Lehre 2026-11-29T03:35: hartes Iterationslimit, verbindliche Auswertung).

## K2 Robuste Messung

*(folgt)*

## K3 Stabilität + Abschluss

*(folgt)*
