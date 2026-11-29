# Lane m11-render3d-chest-stage — Truhe im HD-2D-Proto: Spawn, Öffnungs-Inszenierung, Despawn

Stand: 2026-11-29. Ziel: die Truhe (Kernmoment A6, art-director 4/5 im 2D-Spiel) als Objekt im
3D-Proto inszenieren — Billboard aus `assets/recipes/pickups/chest.json` (gemergt mit
m11-pickups-recipes), Öffnung gekoppelt an die bestehende `FX_CHEST_RAMP`-Ebene (fx.ts),
Despawn deterministisch.

Karten: #17583 K1 Befund · #17584 K2 chest.ts · #17585 K3 Öffnungs-Inszenierung ·
#17586 K4 Despawn · #17587 K5 Probe/Test/Abnahme.
Dateien (Disponent): src/render3d/chest.ts, scripts/m11-render3d-cheststage-probe.mjs,
tests/render3d-chest-stage.test.ts, diese Doku, shots/m11-render3d-chest-stage-*, .lane-done.

## K1 (#17583) — Befund: Sim-Bindungsfläche für die Truhe

**Es ist NICHTS für die Truhe exponiert.** Belegt:

| Fläche | Befund |
|---|---|
| `src/sim/view.ts` (SimView) | Vertrag kennt NUR Gegner: `EnemyCoreArrays` (Pick aus `EnemySoA`), `view`-Rechteck, `tick`/`alpha`, `enemyCount`/`enemyVisible`. Kein Spawn-Zelle-, open-Flag- oder `chestAtSecond`-Feld; `chestAtSecond` existiert im gesamten Bestand NICHT (grep-Leerlauf) — im 2D-Spiel erscheint die Truhe beim Boss-Tod (`CHESTS_PER_BOSS_DEATH = 1`), ein Zeitstempel wird nicht geführt. |
| `src/render3d/simSource.ts` (SimBindSource) | spiegelt Spieler + Gegner-SoA; KEIN Boss-Director, KEIN ChestSystem, KEINE SimEvent-Produktion für CHEST (die Brücke `simEventsBridge.ts` leitet nur SPAWN/DEATH-Deltas aus der SoA ab). Die `FX_CHEST_RAMP`-Ebene (fx.ts) bekommt ein CHEST-Glow also nur, wenn ein CHEST-Ereignis in den `SimEventRing` gepusht wird. |
| Bestehende Exporte (Konsum, unverändert) | `src/sim/systems-chest.ts`: `stepChestOpenings(openings, dtMs, out)` — SSOT-Zustandsmaschine Alter/Deckel/Burst/TTL inkl. Entfernung (TTL `CHEST_OPENING_TTL_MS` = 1600, LID 280, BURST 420); `chestGlowPhase(ageMs)`; `CHESTS_PER_BOSS_DEATH`; `spawnBossChest` (braucht `ChestDirectorSoA` + Phaser-nahe `FairChestSpawnOptions` — für die Proto-Bühne nicht nötig). `src/sim/events.ts`: `SimEventRing.pushChest(tick, x, y)` → fx.ts CHEST-Glow (`FX_CHEST_RAMP`, LID-Phasen-Hebel). `src/logic/chest-reveal.ts`: Timeline-Konstanten. |

**Entscheidung (Mirror-Muster, bosses.ts-Präzedenz):** `src/render3d/chest.ts` ist eine isolierte
Bühne (eigenes Mesh/Material, Probe-Entry statt main.ts-Edit — main.ts-Verkabelung folgt als
Follow-up nach den render3d-Bind-Lanes). Die Öffnungs-Zustandsmaschine ist **bitgleich zur
Sim-Referenz, weil sie die Sim-SSOT direkt konsumiert**: je Tick läuft `stepChestOpenings`
(dtMs = Tick-Festwert), die Übergänge `lid|burst|finish` treiben Textur (closed→open),
Glow-Puls und Despawn. Spawn-Zelle/-Takt liefert der Host (Probe/Test: feste Ticks; später:
Run-Adapter). Kein Claim-Zugriff auf `src/sim/**` oder `simSource.ts`, keine Bedarfsmeldung
nötig — alles über bestehende Exporte lösbar.
