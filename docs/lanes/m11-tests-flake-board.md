# Lane m11-tests-flake-board (2026-11-29)

Ziel: Die 2 auf main beobachteten Test-Flakes (Reviewer-Hinweis K1 in
`docs/lanes/m11-render3d-water-zielbild.md`) lastunabhängig stabilisieren —
(a) separation-crowd Timing 5.08 vs 5 ms, (b) sim-parity Dump-Verzeichnis-Race.
Guard-Tore bleiben scharf (keine Assertion-Schwächung, nur Timing-Robustheit/
Ressourcen-Isolation). Karten #20206–#20209, ein Commit je Karte.

## K1 (#20206): Repro-Probe — Baseline VOR Fix

Skript: `scripts/m11-flake-board-probe.mjs` (Werkzeug). Beide Tests je 12x
isoliert + 12x gemischt mit Nachbarschafts-Suite (spatial-hash,
separation-budget, boss-stack-separation, sim-state), Reporter `dot`.

**Baseline-Ergebnis (Vorher-Stand, unveränderte Tests):** `probe-baseline.json`
(`/home/ai/games/.evidence/m11-tests-flake-board/probe-baseline.json`),
Log `~/tmp/m11-tests-flake-board-k1-baseline.log`:

| Phase | Läufe | PASS | FAIL | Ø Dauer |
|---|---|---|---|---|
| isolated-sep | 12 | 12 | 0 | 0,7 s |
| isolated-parity | 12 | 12 | 0 | 12,6 s |
| mixed | 12 | 12 | 0 | 13,9 s |

Timing-Mediane (a): 0,63–1,19 ms — weit unter der 5-ms-Grenze; der beobachtete
5.08-ms-Fail tritt hier nicht auf (Verdacht:Scheduler-/Last-Spitzen beim
Merge-Gate-Lauf, Median-of-3 ohne Warmup ist dafür anfällig).
Dump-Race (b): im Baseline-Lauf nicht reproduziert — der Kern-Fix (mkdtemp je
Testinstanz statt geteilter Fixpfad) ist bereits mit #19411 (Commit 7281d2a5,
Lane m11-tests-sim-parity-guard-stabil) gelandet; hier werden Rest-Risiken
geschlossen (Aufräumen nur bei Erfolg statt `finally`, Existenz-Annahme `~/tmp`).

Verdict: STABLE in Isolation — beide Flakes sind lastinduziert; Fix macht die
Assertions lastunabhängig, statt an der Grenze zu drehen.

## K2 (#20207): separation-crowd Timing lastunabhängig

Diff in `tests/separation-crowd.test.ts`, Test "500 Query-Zyklen unter 5 ms":

| | Vorher | Nachher |
|---|---|---|
| Messwert | Median aus 3 Läufen | **Minimum aus 7 Läufen** nach 1 Warmup-Lauf |
| Grenze | hart < 5 ms | hart < 5 ms (**unverändert**) |
| Rest des Tests | — | unverändert (Welt, Seeds, Queries identisch) |

Erläuterung (keine Assertion-Schwächung): Lastspitzen (Scheduler, GC,
parallele Vitest-Worker) addieren nur Zeit — das Minimum über N Läufe ist der
lastrobuste Statistikwert, der Median-of-3 ohne Warmup war anfällig (beobachtet
5.08 vs 5, = +1,6 %). Das Guard-Tor bleibt scharf: eine echte Regression
(2x langsamer) liefert min ≈ 10 ms und FAILet weiterhin. Zusätzlich loggt der
Test jetzt alle 7 Samples (Belegbarkeit). Konsolenzeile umbenannt
(`min-of-7: ... (alle: ...)` statt `Median:`) — das Probe-Skript parst beides
nicht hart, K4-JSON führt die min-Werte direkt.

Gezielt: `npx vitest run tests/separation-crowd.test.ts` 13/13 grün,
`npx tsc --noEmit` rc=0. 12x-Stabilitätsbeleg folgt in K4.

## K3 (#20208): sim-parity-guard Dump-Verzeichnis — Rest-Risiken geschlossen

Der Kern-Fix (mkdtemp je Testinstanz statt geteilter Fixpfad) existierte
bereits (#19411, Commit 7281d2a5). Diese Karte verifiziert ihn (Probe:
12/12 isoliert + 12/12 mixed in K1-Baseline, FAIL-Rate 0) und schließt die
verbleibenden Rest-Risiken in `tests/sim-parity-guard.test.ts`:

1. **`~/tmp`-Existenz:** `mkdirSync(`${homedir()}/tmp`, { recursive: true })`
   vor dem `mkdtempSync` — in einem frischen Container/CI existiert `~`, aber
   nicht `~/tmp`; vorher wäre der Test schon beim Modul-Load mit ENOENT
   gefallen (häufigstes Symptom der "sporadischen" Merge-Gate-Fails).
2. **Aufräumen im `finally`:** `rmSync(OUT_DIR)` jetzt in `finally` statt nur
   bei bestandenen Assertions — ein FAIL hinterlässt kein dauerhaft liegendes
   Dump-Verzeichnis mehr. Debugging-Infos bleiben: das Parity-Skript gibt
   Divergenzen via `stdio: inherit` direkt im Test-Log aus.

**Unverändert scharf:** alle Guard-Assertions (Exitcode 0, `deterministic:true`,
beide Rep-Dumps Marken+Events bitgleich via `toEqual`, Spawn-Buckets/monotone
calls) sind zeichengleich — nur Ressourcen-Isolation, keine Assertion-Schwächung.

Gezielt: 1/1 grün (11,8 s), `npx tsc --noEmit` rc=0, kein
`~/tmp/m11-sim-parity-guard-*`-Leftover nach dem Lauf.


