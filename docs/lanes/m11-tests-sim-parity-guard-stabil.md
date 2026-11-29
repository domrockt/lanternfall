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

*(K2/K3/K4 folgen)*
