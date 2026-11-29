# Lane m11-sim-view-bind (2026-11-28)

Anschluss-Lane zu m11-split-events (Ausblick-Punkt 1 dort): S1 (m11-split-units) ist in main
(Merge e60e871d), damit konnte S2 die Platzhalter-Bindungen auflösen. **Kein Verhaltens-/
Balance-Change** — der 60-Hz-Live-Takt bleibt unangetastet (Migrations-Tor S3–S5).

Karten: #15792 K1, #15793 K2, #15794 K3, #15795 K4 (je ein Commit).

## K1 (#15792): `src/sim/view.ts` an den S1-Kern binden

- `EnemyCoreArrays` ist keine nachgetippte Strukturform mehr, sondern als
  `Pick<EnemySoA, "capacity"|"x"|"y"|"vx"|"vy"|"hp"|"type"|"frame"|"facing"|"flags"|"count">`
  aus `src/sim/state.ts` ABGELEITET (`import type` — typ-only, kein Runtime-Import,
  Phaser-frei-Guard unberührt). Benennt der S1-Kern ein Feld um oder ändert den Typ,
  bricht der Build in `view.ts` statt zur Merge-Zeit still abzuweichen.
- Die Strukturform bleibt als Export bestehen (tests/sim-events.test.ts nutzt sie für einen
  strukturellen Fake; strukturelle Zuweisbarkeit ist gewollt — der Vertrag kennt nur die
  gelesenen Felder). Typstarke Bindung wird in K3 per `expectTypeOf` bewiesen.
- Veraltete Header-Kommentare korrigiert („S1 liegt in diesem Branch noch nicht vor“).

## K2 (#15793): Tick-Vertrag vereinen

- `SIM_EVENTS_TICK_HZ` in `src/sim/events.ts` ist jetzt `= SIM_TICK_HZ` (Import aus
  `src/sim/clock.ts`) statt Werte-Duplikat `= 60`. EINE Quelle für den Tick-Vertrag.
- **Kleine Anpassung an events.ts, begründet:** Der Export `SIM_EVENTS_TICK_HZ` muss
  bestehen bleiben, weil tests/sim-events.test.ts (fremde Datei, kein Claim) ihn an dieser
  Stelle liest — „ohne Dateiänderung importierbar“ gilt für `view.ts` (nutzt die Konstante
  nie direkt), aber die Duplikat-Konstante selbst lässt sich nur in events.ts auflösen.
  Änderung ist minimal: eine Import-Zeile + Initialisierer/Kommentare; Verhalten bitgleich.
- **KEINE Umstellung des Live-Takts:** Run.ts tickt weiter mit v1-Raster (SIM_MAX_STEP = 1/20).
  Die 60-Hz-Umstellung gehört zum Migrations-Tor S3–S5 und wurde hier nicht angetastet.

## K3 (#15794): Guard `tests/sim-view-bind.test.ts`

- (a) Typstarke Bindung: `expectTypeOf(new EnemySoA()).toExtend<EnemyCoreArrays>()` +
  Gegenrichtung (Vertrag = exakte SoA-Feldmenge); Feld-Assertions am echten `EnemySoA`
  (Array-Typen, Defaults ENEMY_TYPE_NONE/ENEMY_FRAME_NONE); SimView-Konsum am echten Kern
  (AABB, Kapazitäts-Klemme `count > capacity`, Default-Kapazität = ENEMY_SOA_CAPACITY).
- (b) `SIM_TICK_HZ === SIM_EVENTS_TICK_HZ === 60` + Quelltext-Guard: events.ts muss
  `export const SIM_EVENTS_TICK_HZ = SIM_TICK_HZ;` enthalten und darf kein
  `SIM_EVENTS_TICK_HZ = 60`-Duplikat mehr einführen (raw-glob-Muster wie sim-events.test.ts).
- (c) Bestehende events/view-Tests bleiben grün (K4-Suite).
- Erste Version hatte eine falsche Anker-Erwartung (`width` ist immer GAME_WIDTH = 640,
  Anker x = scrollX + cw/2 − GAME_WIDTH/2) — einmal korrigiert, dann grün.

## K4 (#15795): Tore

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npx tsc --noEmit` | rc=0 (je Karte; build läuft tsc mit) | `~/tmp/m11-sim-view-bind-k4-build.log` |
| `npm test` | **265 Dateien / 2825 Tests, 0 fail** (rc=0) | `~/tmp/m11-sim-view-bind-k4-test.log` |
| `npm run build` | rc=0 (382 ms) | `~/tmp/m11-sim-view-bind-k4-build.log` |
| sim-parity-guard Suite-Fixture | **rc=0** — Determinismus bitgleich (1 Seed × 2 Reps, 30 s sim-time @30x, kein flock — sim-exakte Marken) | `~/tmp/m11-sim-view-bind-k4-parity.log`, Dumps `~/tmp/m11-sim-parity-guard/` |
| Phaser-frei (hart) | `tests/sim-render-guard.test.ts` grün in der Suite — src/sim/** erreicht phaser/three nie | Test-Log |

Keine FPS-/Echtzeit-Messung in dieser Lane → kein flock nötig (nur sim-exakte Parity, lastunabhängig).

## Review (reviewer, 2026-11-28/29)

**PASS** (git diff 1ae603b5..HEAD, Commits 935646c8/32bf3290/22bb5a5a/cd94b5c7): keine
Verhaltensänderung (events.ts nur Konstanten-Herkunft, Run.ts unberührt, Parity bitgleich),
Pick-Ableitung exakt die 11 SoA-Felder ohne Typlockerung, Guards nicht tautologisch,
keine Temp-Dateien im Diff; Tore eigenläufig nachgemessen. 2 nicht-blockierende Nits:
(1) `@ts-expect-error` über `import.meta.glob` in tests/sim-view-bind.test.ts ist fragil, falls
die tsconfig später `vite/client`-Typen für tests zieht (heute grün, gleiche Konvention wie
sim-events.test.ts); (2) fester 60er-Wert im Test ist bewusste Vertrag-Verankerung.

## Grenzen / Offene Punkte

1. **Live-Takt weiter v1-Raster:** `view.ts` `tick`/`alpha` und `SIM_EVENTS_TICK_HZ` sind
   vertraglich auf 60 Hz, aber der produktive Adapter schreibt weiter den v1-Substep-Zähler —
   Umstellung erst im S3–S5-Tor (Interpolation macht den Taktwechsel sichtbar).
2. **`SIM_EVENTS_TICK_HZ` als Weiterleitung belassen** (statt löschen): Export wird von
   tests/sim-events.test.ts gelesen; Auflösung/Retoure kann mit der S3-Migration passieren.
3. Strukturelle Fakes (`fakeEnemies` in tests/sim-events.test.ts) bleiben zulässig — der
   Vertrag ist bewusst die Lesesicht, nicht die Klasse; echte Konsum-Nachweise (K3) nutzen
   den echten `EnemySoA`.
