# Lane m11-sim-events-harden (M11 S3-Reststoff aus m11-split-events) — Vertrags-Schärfung am Sim-Event-Ring

Ziel (requests.md 23:2xZ, reviewer-PASS-Reste der gemergten Lane m11-split-events): alle drei Befundpunkte
schließen oder bewusst als dokumentierter Vertrag — **kein Verhaltens-Change außerhalb** (bitgleiche
Test-Ergebnisse an Sim-Marken). Arbeitsbranch `m11-sim-events-harden`, Worktree `/home/ai/games/lf-lanes/m11-sim-events-harden`.

Karten: #15571 K1 drain-Vertrag · #15572 K2 reset-Semantik · #15573 K3 Doppeltest-Schärfung · #15574 K4 Full-Check/Doku.

## K1 (#15571): Drain-Vertrag am SimEventRing (Commit 131b3589)

**Befund:** `SimEventRing.drain` las `this.size` in der Schleifenbedingung — ein Handler, der während des
Drains pusht, verlängerte die Iteration; schlimmer: der Push überschreibt Slots **vor** dem Drain-Cursor
(Schreibposition `(oldest + size) % capacity`), d. h. der alte Code hätte im Verstoßfall still korrupte
Daten geliefert.

**Entscheidung (bewusst stark dokumentiert statt nur Prosa):** Snapshot-Bound **plus** Vertragswächter.
- Schleifengrenze ist ein Snapshot (`const n = this.size`) — Push während des Drains verlängert das Drehen nicht.
- `drain` erkennt einen Verstoß über den `pushed`-Vergleich und wirft einen `RangeError`, nachdem der Ring
  konsistent geleert wurde — laut statt stiller Korruption. Vertrag im File-Header + drain-Docblock dokumentiert.
- **Zusicherung „Adapter pusht nie“ abgesichert:** (a) Test — Adapter-Drain lässt `ring.pushed` konstant
  (der Wächter wäre sonst angesprungen); (b) Quelltext-Guard — `src/sim/view.ts` kennt keinen Ring-/Push-Pfad
  (kein `SimEventRing`-Bezug, kein `push*`-Aufruf).

## K2 (#15572): reset()-Semantik (Commit 40f8ca33)

**Befund:** `reset()` ließ `dropped`/`pushed` stehen („seit Konstruktion“) — unkommentiert.

**Entscheidung:** dokumentierter Vertrag, kein Code-Change an der Semantik. `reset()` leert nur `count`/
`oldest`; `dropped`/`pushed` zählen die **Lebensdauer des Ring-Objekts** und sind ein kumulatives
Laufzeit-/Überlauf-Signal, kein Run-Zähler. Pro-Run-Buchhaltung gehört dem Consumer:
`SimEventTelemetry.reset()` (src/scenes/sim-event-adapter.ts) setzt Zähler + letzten Tick je Run.
Dokumentiert im `reset()`-Docblock und in beiden getter-Docblocks; neuer Test belegt: nach `reset()` sind
`dropped`/`pushed` unverändert, `Telemetry.reset()` nullt nur die Run-Zähler und ist unabhängig vom Ring.

## K3 (#15573): Adapter-Doppeltest auf exakte Feldgleichheit (Commit 78b77680)

**Befund:** Feldvergleich Recorder↔Struct nutzte `toContain` — Zusatz-/Fehlfelder wären durchgerutscht.

**Entscheidung:** die Soll-Zeile wird ausschließlich aus den Struct-Feldern desselben Ereignisses gebaut
(je Art feste Feldliste, exhaustiver `switch`) und per `toBe` verglichen. Das ist die Vorbereitung für S3
(Bindung des Adapters an den S1-Kern; siehe docs/lanes/m11-split-events.md, Abschnitt „Abhängigkeits-Notiz“ —
dort steht, dass S3 `view.ts` an `EnemySoA`/`clock.ts` bindet; die exakte Feldgleichheit stellt sicher, dass
die Migration keine Feld abwirft oder hinzufügt, ohne dass der Test anspringt).

## K4 (#15574): Full-Check + Doku

- `npx tsc --noEmit` rc=0 (je Karte, plus Final).
- `npm test`: **261 Dateien / 2801 Tests, 0 fail** (Vorher 2796 + 5 neue Tests: K1 ×2-Ring-Test, K1-Adapter-
  Zusicherung, K1-view-Guard, K2-Reset-Semantik → 2801).
- `npm run build`: rc=0 (422 ms, kein Bundle-Bezug — nur Test-/Doku-Änderungen + Ring-Docblock/Wächter).
- **Kein Verhaltens-Change an Sim-Marken:** alle 2796 bestehenden Tests unverändert grün; die
  Verhaltensänderung des Ring-Wächters trifft ausschließlich den verbotenen Fall (Push während des Drains),
  den kein Produktionspfad und kein bestehender Test begeht.

## Offene Punkte / Übergabe an S3

- Der Ring-Wächter (`RangeError` bei Push während des Drains) ist ein Programmierfehler-Signal: S3 sollte
  beim Umbau des Feedback-Pfads (Run.ts → Renderer-Konsum) keine Handler-Schachtelung einführen, die in den
  eigenen Drain pusht (z. B. Telemetrie, die Rück-Events erzeugt).
- `reset()`-Semantik ist bewusst kumulativ — falls S3 pro-Run-Überlauf-Kennzahlen will, gehört das in die
  Telemetry, nicht in den Ring.

Belege: je Karte tsc + gezielte vitest-Läufe (tests/sim-events.test.ts: 30 → 31 → 31 grün), Final full suite
2801/2801; Commit-Kette 131b3589 → 40f8ca33 → 78b77680 → K4. Keine Messwerte (keine FPS-Arbeit, keine
flock-Sperre nötig).
