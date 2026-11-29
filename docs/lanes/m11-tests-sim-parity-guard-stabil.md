# Lane m11-tests-sim-parity-guard-stabil — Flake in tests/sim-parity-guard.test.ts beseitigen

Ziel: `tests/sim-parity-guard.test.ts` ist unter Host-Last flaky (Belege:
`m11-render3d-lighting-mood` Lane-Doc, Fehlerbild "Kettendeterminismus vs. ENOENT des
Dump-Files"; Nit `m11-render3d-boss-sim-bind` 05:02Z). Der Guard muss deterministisch
grün werden, OHNE die Tor-Schärfe zu senken (alle Assertions bleiben harte
Bitgleichheits-Prüfungen). Karten: #19410 K1 Messung · #19411 K2 Fix · #19412 K3
Tor-Schärfe · #19413 K4 Nachweis. Belege: `~/games/.evidence/m11-tests-sim-parity-guard-stabil/`.

Bereich (Disponent): NUR `tests/sim-parity-guard.test.ts`, diese Lane-Doc, `.lane-done`.
`scripts/m11-sim-parity.mjs` und `src/**` sind fremd — Bedarf ggf. in
`/home/ai/games/.dispatch/requests.md` melden.

---

## K1 (#19410): Vorher-Messung — 10 Suite-Läufe unter Host-Last

Methode: 10× `npx vitest run tests/sim-parity-guard.test.ts` auf dem Vorher-Stand
(HEAD c62b3652, dist Stand gleich), direkt hintereinander, OHNE flock (kein
FPS-/Echtzeit-Messziel, gemeinsame Mess-Sperre `/home/ai/games/.lf-perf.lock` wird von
parallel laufenden Perf-Lanes genutzt — Last entsteht natürlich durch die anderen
Lanes, loadavg je Lauf protokolliert). Belege: `k1-run{1..10}.log` +
`k1-summary.json` in `~/games/.evidence/m11-tests-sim-parity-guard-stabil/`.

| Lauf | Start (UTC) | loadavg (1/5/15, 20 Kerne) | rc | Fehlerbild |
|---|---|---|---|---|
| 1 | 10:34:07Z | 7.05 / 7.79 / 9.58 | 0 | – |
| 2 | 10:34:19Z | 7.12 / 7.78 / 9.56 | 0 | – |
| 3 | 10:34:31Z | 6.95 / 7.72 / 9.52 | 0 | – |
| 4 | 10:34:43Z | 7.96 / 7.90 / 9.55 | 0 | – |
| 5 | 10:34:55Z | 7.58 / 7.82 / 9.50 | 0 | – |
| 6 | 10:35:07Z | 7.86 / 7.88 / 9.50 | 0 | – |
| 7 | 10:35:19Z | 9.47 / 8.21 / 9.59 | **1** | **ENOENT** `guard-dump/m11-sim-parity-101-r0.json` (Skript-Exit 0, Test-Lesefehler) |
| 8 | 10:35:35Z | 11.86 / 8.77 / 9.75 | 0 | – |
| 9 | 10:35:52Z | 14.49 / 9.60 / 10.00 | 0 | – |
| 10 | 10:36:05Z | 13.42 / 9.53 / 9.97 | 0 | – |

Vorher-Bilanz: **9/10 grün, 1× FAIL (ENOENT)** — Deckungsgleich mit dem von
`m11-render3d-lighting-mood` dokumentierten Fehlerbild („Kettendeterminismus vs.
ENOENT des Dump-Files"). Beweis des Mechanismus (Kontrollrepro, Belege
`~/games/.evidence/m11-tests-sim-parity-guard-stabil/k1-conc*.log`):

- 2 Suite-Läufe **gleichzeitig** gestartet → beide grün (Kollisionsfenster verfehlt:
  `rmSync` nur am Testanfang, bevor Skript-Dumps geschrieben werden).
- 2 Suite-Läufe mit **8 s Versatz** → Lauf A FAIL mit exakt dem ENOENT-Bild, B grün.

**Ursache (K1-Urteil):** Das Test-Fixture nutzt einen **festen, prozess- und
worktreeübergreifend geteilten Pfad** `~/tmp/m11-sim-parity-guard` (OUT_JSON +
DUMP_DIR) und löscht ihn per `rmSync` am Testanfang. Läuft eine zweite Suite (andere
Lane, anderer Worktree — jede Suite enthält diesen Test), kollidieren die Läufe:

1. `rmSync` des zweiten Laufs trifft die Schreib-/Lesephase des ersten → **ENOENT**
   (Fehlerbild Lauf 7 + Kontrollrepro).
2. Sind die Worktrees auf unterschiedlichen HEADs/Branches, liest Lauf A den r0-Dump
   des fremden Laufs + eigenen r1-Dump → **fälschliche „Divergenz"**
   (das zweite dokumentierte Fehlerbild; Bitgleichheit über differenten Code kann
   nicht erwartet werden).

Nicht die Ursache: Seed (fix 101), Toleranz (harte Bitgleichheit, unverändert),
Wanduhr-/Reihenfolge-Abhängigkeit der Guard-Logik — in allen beobachteten Läufen
war das Skript-Urteil selbst korrekt (Exit 0 = deterministisch).

---

## K2 (#19411): Fix im Test — mkdtemp-Fixture je Testlauf

Änderung (NUR `tests/sim-parity-guard.test.ts`, `git show d41672e9`):

1. `OUT_DIR` jetzt per **`mkdtempSync(~/tmp/m11-sim-parity-guard-…)`** — einzigartiges
   Verzeichnis je Testinstanz (Prozess + Zufallssuffix). Ein paralleler Suite-Lauf
   (andere Lane, anderer Worktree, anderer Branch) kann diese Fixtures nicht mehr
   berühren.
2. **`rmSync` am Testanfang entfernt** (das war der Flake-Vektor); aufgeräumt wird
   erst **nach allen bestandenen Assertions** auf das EIGENE Verzeichnis — bei FAIL
   bleibt der Dump zur Analyse liegen.
3. **Keine Abschwächung:** Alle harten Assertions unverändert — Skript-Exitcode 0,
   `deterministic:true`, `seeds=[101]`, `reps=2`, `limitSeconds=30`,
   `marksPerRep=[30,30]`, `diffs=[]`, beide Rep-Dumps `toEqual` bitgleich (Marken +
   Boss-Events), fortlaufende Sekunden, monotoner Spawn-Zähler, `calls > 0`,
   Spawn-Bucket-Format. Keine Toleranz, keine Retries auf Determinismus-Ebene,
   kein Vitest-Retry. Keine src-Änderung → **keine Bedarfsmeldung** nötig.

Fix-Verifikation: Einzellauf rc=0 (`k2-single.log`); Kollisionsrepro von K1
(2 Läufe, 8 s Versatz) auf dem Fix-Stand wiederholt → **beide rc=0**
(`k2-conc-a.log`, `k2-conc-b.log`). `npx tsc --noEmit` rc=0.

---

## K3 (#19412): Tor-Schärfe belegt — künstliche Regression FAILet weiterhin

Methode: temporär (NICHT committed, nach dem Beleg revertiert) eine gewollt
bit-ungleiche Referenz in den Dump-Vergleich injiziert — `a.marks[5].px += 1`
(1 Einheit, minimal mögliche Divergenz). Beleg: `k3-regression.log`.

- Ergebnis: **rc=1, `AssertionError: expected [ …(30) ] to deeply equal [ …(30) ]`**
  an `expect(a.marks).toEqual(b.marks)` (tests/sim-parity-guard.test.ts:114).
- Danach Injektion revertiert (`git checkout tests/sim-parity-guard.test.ts`),
  Test wieder grün (rc=0, `k3-reverted.log` analog `k4-run*`).

**Urteil:** Die Bitgleichheits-Schärfe des Guards ist vollständig erhalten — schon
eine 1-Tick-Divergenz in einer einzigen Marke FAILet den Guard. Der Flake-Fix hat
nur die Fixture-Isolation geändert, nicht das Tor.

---

## K4 (#19413): Nachher — 10/10 grün unter gleicher Last

10× `npx vitest run tests/sim-parity-guard.test.ts` direkt hintereinander, ohne
flock, Lastkontext je Lauf (andere Lanes aktiv). Belege: `k4-run{1..10}.log`,
`k4-summary.txt`.

| Lauf | Start (UTC) | loadavg (1/5/15, 20 Kerne) | rc | Fehlerbild |
|---|---|---|---|---|
| 1 | 10:42:01Z | 13.08 / 11.80 / 10.71 | 0 | – |
| 2 | 10:42:21Z | 17.01 / 12.79 / 11.07 | 0 | – |
| 3 | 10:42:42Z | 19.61 / 13.67 / 11.40 | 0 | – |
| 4 | 10:42:54Z | 18.30 / 13.58 / 11.39 | 0 | – |
| 5 | 10:43:07Z | 16.54 / 13.42 / 11.38 | 0 | – |
| 6 | 10:43:20Z | 15.30 / 13.26 / 11.34 | 0 | – |
| 7 | 10:43:32Z | 14.40 / 13.17 / 11.34 | 0 | – |
| 8 | 10:43:44Z | 13.26 / 12.96 / 11.30 | 0 | – |
| 9 | 10:43:56Z | 12.38 / 12.78 / 11.26 | 0 | – |
| 10 | 10:44:08Z | 11.81 / 12.63 / 11.23 | 0 | – |

**Nachher-Bilanz: 10/10 grün — bei HÖHERER Last als der Vorher-Lauf** (Spitzen
19.6 vs. 14.5 im Vorher-Fenster, in dem 1/10 FAILte).

## Vorher/Nachher-Gesamttabelle

| | Vorher (HEAD c62b3652) | Nachher (d41672e9) |
|---|---|---|
| Suite-Läufe | 10 | 10 |
| grün | 9 | **10** |
| FAIL-Muster | 1× ENOENT `guard-dump/m11-sim-parity-101-r0.json` (Skript-Exit 0) | – |
| loadavg-Range (1 min) | 6.95–14.49 | 11.81–19.61 |
| Kollisionsrepro (2 Läufe, 8 s Versatz) | FAIL (ENOENT) | grün (2×) |
| künstliche Regression (1 Tick) | n/a | FAIL (Tor scharf, K3) |
| Volle Suite | – | 342 Dateien / **3664 Tests grün** (84 s, `k4-suite.log`) |
| `npx tsc --noEmit` | – | rc=0 |

## Offene Punkte / Bedarf

- Kein src-Bedarf, keine Bedarfsmeldung in `/home/ai/games/.dispatch/requests.md`
  (Fix bleibt bewusst auf den Test beschränkt).
- Hinweis für GAME.md-Übernahme: Der Guard-Test ist nun parallel-Suite-sicher;
  die Boot-Robustheit (30 s Boot-Timeout + `--retries=2`, nur Boot-Phase) aus
  `m11-render3d-sim-parity-stabilize` bleibt unverändert Teil des Skripts.
- Belege: `~/games/.evidence/m11-tests-sim-parity-guard-stabil/` (k1-*, k2-*, k3-*,
  k4-* Logs + Summaries). Keine Screenshots/FPS — Renderer-Pflicht nicht berührt
  (kein Sicht-/FPS-Beleg in dieser Lane; der Guard-Skript-Renderer-String steht
  je Lauf in den Verdict-JSONs).
- Reviewer (K2): **PASS** — Guard-Assertions per `git diff`-Grep unverändert,
  Cleanup-Reihenfolge korrekt. 2 kosmetische Nits (nicht blockierend):
  (a) `mkdtempSync` läuft beim Modul-Import auch bei Test-Skip → leeres
  Verzeichnis; (b) Fail-Dumps sammeln sich in `~/tmp/m11-sim-parity-guard-*`
  (ggf. `-mtime +7 -delete` im Suite-Teardown).
