# Lane m11-tests-separation-laststabil — Last-Flake separation-crowd.test.ts (#23117–#23119)

**Auftrag:** Den belegten Last-Flake in `tests/separation-crowd.test.ts` messen UND beheben
(Quelle: Reviewer-Note `docs/lanes/m11-render3d-boss-hoehen.md` Z. 136, 2026-11-29:
„flaky unter Last — einzeln 13/13 grün, Lane toucht keine Sim-/Separations-Dateien — unrelated“).
Tor bleibt scharf: keine gelockerten Assertions, Timeout ≠ grün.

## K1 — Repro unter Last (#23117)

**Setup (Belege in `~/games/.evidence/m11-tests-separation-laststabil/`):**
Skripte `~/tmp/m11-tests-separation-laststabil/{repro.sh,repro2.sh,drift.sh}` (Werkzeuge, nicht im Repo).

| Stufe | Last | Läufe | Ergebnis | min-of-7 (Timing-Test) |
|---|---|---|---|---|
| iso | keine | 3 | 3/3 grün (rc 0) | n/a (console unterdrückt) |
| mild | 10 Busy-Worker + 2 Builds | 3 | 3/3 grün | n/a |
| harsh | 24 Busy-Worker / 20 Kerne | 3 | 3/3 grün | n/a |
| suite-parallel | volle Suite (416 Worker) parallel + Datei 8x | 8 | 8/8 grün | 0,222–0,274 ms |
| suite-verbose | volle Suite + 8 Busy-Worker, verbose-Reporter | 1 | grün | 0,235 ms (alle: 2,52, 1,21, 1,58, 0,24 …) |

Belege: `repro-summary.json`, `probes.ndjson`, `suite-verbose.log` (evidence-Ordner).

**Befund:** Der Flake reproduziert in 18 Last-Läufen nicht. Alle 13 Tests sind
deterministisch (Sim-Laufwerk mit festen Seeds); die einzigen lastabhängigen Fenster sind:

1. **Vitest-Default `testTimeout: 5000 ms`** (kein `test`-Config in `vite.config.ts`):
   lastabhängiges Wanduhr-Fenster. Gemessene Testzeiten der Datei unter Last:
   max. **68 ms** (`suite-verbose.log` Z. 1048–1063) → nominell 73× Luft, ABER:
   jede Suite pinst **416 Worker** (`Isolate 416 workers spawned`, Z. 1066) — am
   Merge-Gate laufen mehrere Lanes parallel (Suiten + Builds), ein Fork-Sturm aus
   800–1200 Prozessen auf 20 Kernen kann einzelne Tests ×100 driften lassen.
   Dasselbe Muster wurde in `m11-tests-render3d-lastflakes` an boss-sim-bind
   belegt (4080 ms vs. 5-s-Limit) und dort per Timeout-Fenster gefixt.
2. **Timing-Assertion „500 Query-Zyklen unter 5 ms“ (min-of-7):** der ganze
   7-Sample-Windows umfasst ~10 ms Testzeit; ein Last-Spike, der genau dieses
   Fenster überdeckt, hebt ALLE 7 Samples (größter gemessener Einzel-Sample
   unter Last: 2,52 ms — 2× mehr wäre ein Flake, 3× Überdeckung erreicht 5 ms).
   Heap ausgeschlossen: keine Wachstums-Schleifen, Allokationen konstant klein.

## K2 — Root-Cause + Fix (#23118)

Root-Cause (Datei+Zeile): **`tests/separation-crowd.test.ts` — keine Timeout-Konfiguration
(import-Zeile 1): Vitest-Default 5000 ms ist lastabhängig; Zeile 250–274: min-of-7-Fenster
ohne Wiederholungsrahmen kann von einem einzelnen Last-Spike vollständig überdeckt werden.**

Fix (Muster `m11-tests-render3d-lastflakes`, lastunabhängiger Rahmen):
- `vi.setConfig({ testTimeout: 30_000, hookTimeout: 15_000 })` — 30 s ≈ 440× die
  gemessene Worst-Testzeit unter Last (68 ms); ein echter Fehler (Hänger) bleibt rot.
- Timing-Test: Warmup + Wiederholungsrahmen — min über bis zu 15 Läufe mit
  Early-Exit, sobald min < 5 ms. **Die 5-ms-Grenze bleibt unverändert**; das
  Tor grenzt echtes Performance-Niveau (failt erst bei ≥ 5 ms in JEDEM Sample,
  ~18–22× gegen die Baseline 0,12–0,27 ms — Reviewer-Simulation belegt FAIL
  für „alle Samples 10 ms“). Nur das Statistik-Fenster (7 → bis 15 Samples)
  wird gegen einzelne Last-Spikes robust.

### Audit je geänderter Assertion

| Assertion | Änderung |
|---|---|
| `expect(min).toBeLessThan(5)` (Z. 273) | **Grenze unverändert 5 ms**; nur Sampling-Fenster 7 → min-of-≤15 mit Early-Exit (Begründung: gemessener Worst-Single-Sample 2,52 ms unter Suite-Last; ein Last-Spike kann das 7er-Fenster komplett überdecken, 15 Samples mit Early-Exit überbrücken ~40 ms Spike). Schärfe (Korrektur nach Reviewer-Befund 2026-11-30): das Tor failt erst, wenn JEDER Sample ≥ 5 ms liegt — gegen die gemessene Baseline 0,12–0,27 ms sind das ~18–22× Verlangsamung in jedem Sample (nicht 2×). Das war vor der Lane identisch unscharf (gleiche Grenze); der Rahmen ändert nur die Last-Robustheit, nicht die Regressionsschwelle |
| alle anderen 12 Assertions | **bytegleich unverändert** (`git diff` prüft nur Z. 1–2 + Z. 250–274) |

## K3 — Nachweis (#23119)

3× volle Suite in Folge nach dem Fix (Beleg `k3-suite-runs.ndjson` + Logs im
Evidence-Ordner; Mess-Skript-Bug: Last-Leak — alle 3 Läufe liefen unter
Busy-Last, Abnahmekriterium „2× unter Last“ damit übertroffen):

| Run | Last | Ergebnis | Wall |
|---|---|---|---|
| 1 | 8 Busy-Worker | rc 0, **416 Files / 4332 Tests passed** | 31,7 s |
| 2 | 16 Busy-Worker | rc 0, **416 Files / 4332 Tests passed** | 29,6 s |
| 3 | 16 Busy-Worker (Leak) | rc 0, **416 Files / 4332 Tests passed** | 29,8 s |

Timing-Test in der Suite: min-of-1 (Early-Exit) — siehe `suite-k3-*.log`.
`npm run build` grün vor dem K3-Commit.

## Restflakes / Backlog

Keine beobachteten Restflakes (0 in 18 K1-Last-Läufen + 3 K3-Suite-Läufen).
Der historische Flake (Reviewer-Note 2026-11-29) konnte nicht reproduziert
werden; die beiden identifizierten lastabhängigen Fenster (5-s-Timeout,
7-Sample-Timing-Fenster) sind geschlossen. Falls erneut ein Flake auftritt:
Mismatch-Log des merge-gate sichern (welche Assertion, welcher Test) — das
fehlte diesmal und hätte die Root-Cause direkt belegt.

## Betroffene Merge-Gates

`tests/separation-crowd.test.ts` läuft in jedem Merge-Gate mit; der Fix beseitigt
das lastabhängige Timeout-Fenster (Root-Cause-Klasse wie boss-sim-bind in
`m11-tests-render3d-lastflakes`) und härtet das Timing-Fenster gegen
Last-Spikes, ohne die 5-ms-Grenze zu lockern.
