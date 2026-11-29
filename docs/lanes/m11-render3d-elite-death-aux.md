# Lane m11-render3d-elite-death-aux

Ziel: Elite-Bonus (2 grosse Kristalle nach Elite-Tod) braucht ein aux-Kennzeichen am DEATH-Event. Die Sim ist die SSOT; der Renderer konsumiert später in einer eigenen Karte (`src/render3d/pickups.ts` — NICHT Teil dieser Lane).

## K1 — SSOT-Befund (Karte #19482)

- **Vertrag `src/sim/events.ts`:** `SimEvent` hat ein artabhängiges Zusatzfeld `aux`. `SPAWN` trägt heute schon die Elite-Markierung (`pushSpawn(..., elite)` → aux = elite ? 1 : 0). `pushDeath` schreibt `aux` hart auf 0 — hier setzt die Lane an. `DEATH`-Events ohne Elite bleiben dadurch bitgleich (aux = 0 wie bisher).
- **Elite-Kennzeichnung der Sim:** Die Bind-Quelle (`src/render3d/simSource.ts`, `spawnOnRing/spawnAt`) setzt `elite: true` für exakt die `elitePack`-Spawns (Wellen-Vertrag `elitePackCount`), Normal-Budget-Spawns bleiben `elite: false`. Der Flag landet als `ENEMY_FLAGS.elite` (Bit 2, `src/sim/state.ts`) in der SoA.
- **Flag-Lebensdauer:** `EnemySoA.setFrom` baut das Flag-Byte je Refresh neu (`elite`-Bit unabhängig von `alive`). Der Tod löscht `elite` nirgends (`Run.ts` `collectKills` setzt nur `alive = false`; `simSource` entfernt Entities nie aus der Liste). Das Elite-Bit eines toten Slots bleibt also lesbar — die Bridge snapshottet es trotzdem je Slot (gleiche Technik wie `prevX/prevY`), damit der DEATH-Durchleitung nicht vom Stale-Stand des toten Slots abhängt.
- **Bridge `src/render3d/simEventsBridge.ts`:** Delta-Detektor (aktiv→inaktiv = DEATH). Passthrough: Elite-Snapshot je Slot → `pushDeath(..., elite)` → `aux`. Keine Interpretation, keine Gameplay-Zahlen geändert.
- **Determinismus:** optionale Parameter mit Default `false` — alle bestehenden Aufrufer (`Run.ts:350`, Bridge ohne Elite) erzeugen bitgleich dieselben Events wie vorher.

## Umsetzung

- K2 (#19483): `pushDeath(tick, index, x, y, elite = false)` → `aux = elite ? 1 : 0`. Vertrag-Doku im Header aktualisiert.
- K3 (#19484): Bridge führt `prevElite: Uint8Array` (Vorallokation, kein Hot-Path-Alloc), setzt es bei SPAWN und solange aktiv, liest es beim DEATH-Delta. Gepinnter Test `tests/sim-death-aux.test.ts`.
- K4 (#19485): Probe `scripts/m11-death-aux-probe.mjs` — bundelt die echten Klassen mit rolldown (kein esbuild/tsx im Repo), synthetischer SoA-Lauf mit Elite- und Normal-Tod, gibt die rohen DEATH-Events aus, rc=0-Kriterium.

## Abnahme

- [x] `npx tsc --noEmit` grün (je Karte, final nach K3)
- [x] `npx vitest run tests/sim-death-aux.test.ts` grün (rot auf Vorher-Stand belegt: 2 FAILs — Elite-DEATH aux=0 — vor dem Bridge-Fix)
- [x] `npm test` grün (3670/3670, 2026-11-29)
- [x] `node scripts/m11-death-aux-probe.mjs` rc=0: Elite-DEATH (index 0) aux=1, Normal-DEATH (index 1) aux=0
- [x] `npm run build` grün (2026-11-29, vor .lane-done)
- [x] Keine Edits an `src/render3d/pickups.ts` oder pickups-bezogenen Dateien (Konsum folgt in eigener Karte)

## Offene Punkte

- Der v1-Pfad (`src/scenes/Run.ts:350`, `pushDeath(simTick, e.uid, …)`) könnte `e.elite` ebenfalls durchreichen — `Run.ts` liegt außerhalb des Datei-Claims dieser Lane; durch den Default-Parameter bleibt das Verhalten bitgleich, der Aufruf ist eine Ein-Zeilen-Folgekarte (Bedarf ggf. über `~/games/.dispatch/requests.md`).
