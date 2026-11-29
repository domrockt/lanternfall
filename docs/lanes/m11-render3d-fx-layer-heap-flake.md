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

## K2 Robuste Messung (min-of-N=5, Grenze unverändert 4 MB)

**Änderung:** nur `tests/render3d-fx-layer.test.ts` (Messmethodik, Z. ~283–320). Das Einzeldelta wurde durch 5 unabhängige Messläufe über je 5000 updates ersetzt; der kleinste der Betrags-Deltas zählt gegen die unveränderte 4-MB-Grenze. Produktionsdateien unberührt (`git diff src/` leer).

**Ursachenbild präzisiert (Befunde der Gegenproben):**
- `globalThis.gc` ist im Vitest-Worker **nicht verfügbar** — das `runGc()` im Test wirkt als No-op; die Messung ist reines GC-/JIT-Timing-Rauschen.
- `heapUsed` zählt nur den JS-Heap: TypedArray-Backings (external memory) und lazy-materialisierte V8-Strings erscheinen NICHT im Delta (Beleg: `~/tmp/m11-render3d-fx-layer-heap-flake/heap-probe*.mjs`, 40 MB Float64Array → Delta 0,9 MB).
- Das Rauschen schwankt um 0 (Deltas von −2,2 MB bis +5,4 MB beobachtet); ein echter Leak addiert einen konstanten positiven Anteil auf **jedes** Delta — min-of-N ist daher nicht entschärfend.

**Gegenprobe (Empfindlichkeit, im Lane-Branch, danach reverted):**
temporär in `src/render3d/fx.ts` `update()` ein retained Leak ohne `new`-Keyword eingebaut (`Array(1024).fill(...)` je update, ~40 MB über 5000 Frames):

- Ergebnis: alle 5 Deltas 40.294.192 – 41.564.504 B, `minDelta` 40,3 MB → **Guard FAILet** (`AssertionError: expected 40294192 to be less than 4194304`), Suite 1 failed. Danach `git checkout -- src/render3d/fx.ts` (revertet, `git status src/` sauber).
- Zwei Vorproben waren (erwartbar) unsichtbar für die Messung und werden als Erkenntnis dokumentiert: Garbage-Allokation `{dt}` (wird vom GC-Rauschen absorbiert — der Guard misst retained Wachstum, kein Churn) und `"x".repeat()`-Strings (lazy Materialisierung).

**Schnellverifikation:** `npx tsc --noEmit` rc=0, 5× Einzellauf 19/19 grün.

## K3 Stabilität + Abschluss

*(folgt)*

