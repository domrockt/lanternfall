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

**Stabilität nach dem Fix** (Skript `~/tmp/m11-render3d-fx-layer-heap-flake/after.sh`, unter realer Last — parallel Lanes aktiv):

| Lauf | Fehl-Fails des Heap-Guards |
|---|---|
| 20× Einzellauf (`vitest run tests/render3d-fx-layer.test.ts`) | **0/20** (Baseline 2/20) |
| 3× volle Suite (`npm test`) | **0/3** Guard-Fails (Baseline 0/3; 2× komplett grün 3306/3306) |

Belege: `~/games/.evidence/m11-render3d-fx-layer-heap-flake/after-single-{1..20}.log`, `after-suite-{1..3}.log`, `after-*.log`.

**Fremd-Fails (klassifiziert, nicht wegerklärt):**
1. `after-suite-3`: `tests/sim-parity-guard.test.ts` — Playwright-Timeout (`waitForScene` 8000 ms in `scripts/harness.mjs:115`). Gegenprobe im **Basis-Worktree** `/home/ai/games/lanternfall` @ b86aa9b7 (ohne meine Änderung): **FAIL auch dort** → nicht durch diese Lane verursacht; Test ist aktuell lastunabhängig am Base rot. Bedarf für den Lead gemeldet.
2. `npm test`-Final-Lauf: `tests/separation-crowd.test.ts` — Timing-Median-Test („500 Query-Zyklen < 5 ms"), lastempfindlich. Isoliert grün in meinem Worktree **und** im Basis-Worktree → Last-induziert unter parallelen Lanes, kein Zusammenhang mit der Testdatei-Änderung dieser Lane (reine Messmethodik in `render3d-fx-layer.test.ts`).

**Abschluss-Checks:** `npx tsc --noEmit` rc=0; `npm run build` rc=0 (125 Module, 395 ms; Chunk-Warnung ist Alt-Bestand, kein Fehler); Suite grün bis auf die zwei klassifizierten Fremd-Fails.

## Bilanz

- Messmethode alt: EIN heapUsed-Delta über 5000 updates, Grenze 4 MB. Neu: min über N=5 unabhängige Deltas, Grenze **unverändert** 4 MB — der Guard ist nicht entschärft, die Empfindlichkeit ist per Gegenprobe belegt (retained Leak ~40 MB → FAIL; Garbage-/String-Allokationen waren auch vorher nicht messbar, da nicht heapUsed-sichtbar bzw. nicht retained).
- Fehl-Fails des Guards: vor 2/20 Einzelläufen, nach 0/20 + 0/3 Suiten.
- Gewählte Variante: (a) min-of-N mit festem N=5 (plus impliziter Siedlungslauf, Kandidat (b)); begründet siehe K1.
- Produktionsdateien: nicht angefasst (`git diff src/` leer); einzige geänderte Datei: `tests/render3d-fx-layer.test.ts`.
- Offener Punkt (Bedarf, nicht diese Lane): `tests/sim-parity-guard.test.ts` rot am Base b86aa9b7; `separation-crowd` lastempfindlich unter Volllast.


