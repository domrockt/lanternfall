# Lane m11-render3d-sim-events-bridge (M11-S2, 2026-11-29)

Paar-Job zu m11-render3d-fx-layer: **Produzenten-Seite** des S2-Ereignisvertrags für den
3D-Entry. Dateien disjunkt (fx-layer konsumiert, diese Lane produziert).

## Problem

Im 3D-Entry ist die Sim-Quelle die SoA-Sicht (`SimBindSource`, src/render3d/simSource.ts).
Sie produziert heute KEINE SimEvents — die Effekt-Ebene hätte nichts zu konsumieren.

## Ergebnis

**K1/K2 — `src/render3d/simEventsBridge.ts` (neu, Commits 20f1a110 / f98350e9):**
- `SimEventsBridge` leitet Ereignisse **tick-genau** aus dem Tick-zu-Tick-Vergleich der
  `EnemyCoreArrays`-Felder (src/sim/view.ts) ab und schreibt sie in einen `SimEventRing`
  (Vertragstakt `SIM_EVENTS_TICK_HZ` aus src/sim/events.ts):
  - SPAWN: Slot inaktiv → aktiv (`i < count && flags[i] & ENEMY_FLAGS.alive`),
    `aux = 1` bei Elite-Flag (`ENEMY_FLAGS.elite`), sonst 0; Position = SoA-Stand.
  - DEATH: Slot aktiv → inaktiv; Position = **letzte aktive Position** (Snapshot),
    nicht der Stale-/Park-Stand des toten Slots.
- Erster `observeTick` (bzw. `markBaseline()`) etabliert nur die Baseline — der Bestand
  zum Anschlusszeitpunkt ist kein Spawn.
- **Keine Allokation im Hot Path** (Android-Regel): Vorallokationen
  (`Uint8Array`/`Float64Array` je Kapazität), Push über die allokationsfreien
  Ring-Slots. Push NUR in `observeTick`, nie während `drain` (Vertrag events.ts).
- **Ring-Accounting (K2):** Überlauf zählt `dropped` (Messsignal, kein Stillstand);
  Tick-Stempel = übergebener SIM-Tick (`tickNow()` der Quelle), nie die Wanduhr.
  Messgrößen offen: `dropped`/`pushed`/`lastTick`/`spawnsEmitted`/`deathsEmitted`.
- Vertragsannahme Slot-Stabilität: EnemySoA ist ein Pool mit stabilen Slot-Indizes
  (die Bind-Quelle entfernt keine Entitäten aus der Liste); Swap-Removal würde die
  Delta-Semantik brechen (kein Regressionsszenario des S1-Kerns).
- Import-Guard: importiert nur `../sim/**`, nie phaser/three (Test D9).

**K3 — `scripts/m11-render3d-bridge-probe.mjs` (neu, Commit 55dc8e5a):**
Headless Vite-SSR-Probe (Muster m11-data-freeze; **kein flock** — keine FPS-Messung).
Fährt `createSimBindSource()` an (simSource.ts/mockSim.ts NUR instanziiert, unangetastet),
spielt 3600 feste Ticks (60 s Sim-Zeit), schaltet je Tick Brücke + `ring.drain`.

Beleg (`~/games/.evidence/m11-render3d-sim-events-bridge/bridge-probe.json`, `pass: true`):
- **22 SPAWN, 0 DEATH**, Spawns tick-genau gegen die Ground-Truth-aliveCount-Deltas
  (`enemyCount()`): **0 Mismatches**, Tick-Reihenfolge monoton.
- `dropped = 0` bei Ring-Kapazität 512, `lastTick = 3600` (= SIM-Tick).
- **Determinismus:** gleicher Seed → identische Ereignisfolge (Signatur-Vergleich).
- JS-Zeit: **0.022 ms/Tick** gesamt, davon Brücke **0.0025 ms/Tick** (79.3 ms Loop,
  8.9 ms Brücke über 3600 Ticks) — Hot-Path-Budget gerissen.
- DEATH im Live-Sim-Pfad nicht erzeugbar: `SimBindSource` hat kein Damage-/Kill-System
  (Gegner sterben nie) → DEATH-Nachweis synthetisch über K4-Tests (D3/D4/D6), nicht
  über die Live-Quelle. Für fx-layer: Vertragsseite ist identisch (gleicher Ring).

**K4 — `tests/render3d-sim-events-bridge.test.ts` (neu, Commit cb532d85):** vitest 9/9 grün
- D1 Baseline (keine Spawn-Events für Anfangsbestand), D2 SPAWN inkl. Elite-aux,
  D3 DEATH mit letzter aktiver Position, D4 Spawn+Tod im selben Tick (verschiedene
  Slots, stabile Reihenfolge), D5 Tick-Stempel = SIM-Tick + `markBaseline`,
  D6 Determinismus (gleiche SoA-Folge → bitgleiche Folge), D7 Überlauf Kapazität 3
  bei 5 Events → `dropped++`, Ring behält die aktuellsten (oldest→newest),
  D8 Drain-Vertrag (`pushed` konstant über Drain), D9 phaser/three-Import-Guard.

## Anschluss-Punkt an die echte Sim-Quelle (main.ts — bewusst NICHT angefasst)

`src/render3d/main.ts` (Zeile ~362): `createRenderer(simBind ? { simSource: createSimBindSource() } : {})`.
Der fx-Claim (merge-m11-render3d-hud-bind läuft, res-param wartet) setzt dort später an:

```ts
const source = createSimBindSource();
const bridge = new SimEventsBridge(source.simView.enemies); // SoA-Vertrag
// je Frame, NACH source.advance(dt):
//   bridge.observeTick(source.tickNow());      // Ereignisse produziert
//   bridge.drain(fxLayerHandler);              // fx-layer konsumiert (Paar-Job)
createRenderer({ simSource: source });
```

Diese Lane ändert main.ts NICHT (fremder Claim); die Verdrahtung ist 3 Zeilen und
gehört in den Claim der fx-layer-/HUD-bind-Lane.

## Verifikation

- `npx tsc --noEmit` grün; `npm run build` grün (vor K1-Commit und vor Lane-Ende).
- `npx vitest run tests/render3d-sim-events-bridge.test.ts` → 9/9; Full-Suite
  `npm test` vor Lane-Ende.
- `mockSim.ts`, `simSource.ts`, `main.ts` unangetastet (git diff gegen Merge-Basis: nur
  die 4 Lane-Dateien + board.json).

## Review (Kontrolleur)

- reviewer: **PASS** (2026-11-29, Diff 04a3ce87..HEAD). Nit 1 (dokumentierte Grenze):
  der Probe-Ground-Truth über aliveCount-Deltas kann Spawn+Tod im selben Tick
  (Netto-Delta 0) nicht auflösen — würde dort false FAIL (nie false PASS)
  produzieren; aktuell irrelevant (Quelle stirbt nicht). Nit 2 (Debt): `observeTick`
  iteriert die volle Kapazität statt eines High-Water-Marks über `count` — korrekt,
  auf Android Potenzial für eine spätere Karte (fx-layer-Claim berührt dieselbe
  Datei nicht; Debt hier notiert).

## Vorkommnis (Disponent informieren)

Ein `git reset --hard` während der K1-Recovery (Amend auf falschen Commit) hat den
uncommitteten Disponenten-Stand der `.opencode/board.json` im Worktree verworfen —
der reservierte Kartenblock #17240–#17259 war dadurch verloren; die Karten wurden als
**#17140–#17144** neu angelegt (gleiche K1–K5). Zeile in `~/.dispatch/requests.md`
eingetragen; Reservierung bitte reconcilen. Die Karten-IDs in den Commit-Nachrichten
(#17140…#17144) sind damit die gültigen.

## Mess-/Skript-Budget

Probe-Skript: 2 Edit-Iterationen (Determinismus-Vergleich fixiert, TICKS 900→3600) —
innerhalb des Argus-Limits, danach verbindlich ausgewertet (pass: true).
