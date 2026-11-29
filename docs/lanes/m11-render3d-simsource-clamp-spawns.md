# Lane m11-render3d-simsource-clamp-spawns

**Auftrag:** Render-Simquelle an der Sim-Grenze klemmen (Fortsetzung m11-sim-kartenrand-kollision,
„Außerhalb der Area") + harte 20/30/4096-Literale in Spawner/BossSystem durch die SSOT-Konstanten
ersetzen. Dom-Thema 17:05Z P0 „Testheld läuft out of bounds" — Sim-Seite gefixt, Render-Quelle klemmte nicht.

**Karten:** #22378 K1 Vorher-Probe · #22379 K2 Kern-Fix simSource · #22380 K3 SSOT-Literale ·
#22381 K4 Test + Doku · #22382 K5 Nachher/Abnahme/.lane-done. Alle Commits mit `#<Karte>`.

## K1 — Vorher-Beleg (#22378, Commit 7430515c)

`scripts/m11-simsource-clamp-probe.mjs`: devserver + Playwright, `createSimBindSource()`,
30 Sim-Minuten Fast-Forward (36 000× stepTick pro Minute-Chunk), KEIN Render, kein flock.
Spieler an der **Clamp-Ecke (4086, 4086) px gepinnt** — derselbe Worst Case wie im RED-Beleg
der Vorgänger-Lane (Held max 127,69 m, kartenrand-red-probe.json). Stolperfalle: ohne Pinning
bleibt der Bot-Held nahe dem Zentrum → 0/0 (kein Beleg); der Monitor misst **materialisierte**
Spawn-Positionen (post-clamp), Rohpositionen über der Grenze zählt `spawnClampedCalls` mit.

Beleg: `~/games/.evidence/m11-render3d-simsource-clamp-spawns/clamp-probe-before.json`

| Metrik | BEFORE (Fix reverted gemessen) | AFTER |
|---|---|---|
| OOB-Gegner-Spawns (materialisiert) | **1832** | **0** |
| OOB-Boss-Spawns | **4** | **0** |
| Minuten mit Boss-OOB (Bewegung) | **25/30** | **0/30** |
| max OOB-Distanz Boss | **379 px** | **0 px** |
| Spawncalls über der Grenze (gekllempt) | — | 1832 |
| Boss-Spawns im Lauf | 6 | 6 |

Der BEFORE-Lauf wurde mit `git revert --no-commit 8b4b9cdd` (K2 temporär zurück) gemessen und
danach sauber verworfen — der Ist-Stand vor dem Fix ist damit echt belegt, nicht rekonstruiert.

## K2 — Kern-Fix simSource.ts (#22379, Commit 8b4b9cdd)

Zeilenbelege der Vorgänger-Lane umgesetzt:
- `spawnAt`-Eingang (Z. ~499): `clampSpawnPoint(x, y)` vor dem `entities.push` — deckt ALLE
  Gegner-Pfade ab (Ring Z. 359, spawnOnRing Z. 496, Stream via spawnAt).
- `spawnBossAt` (Z. ~543-559): Ring-Position via `clampSpawnPoint`.
- Boss-Bewegung (Z. 461-466): nach `b.x += …` / `b.y += …` via `clampWorld` (v1-Referenz
  BossSystem.ts Z. 372-373).
- Import aus `src/sim/systems-movement.ts` (SSOT) — **keine Edits an src/sim/**.

## K3 — SSOT statt zweiter Wahrheitsquelle (#22380, Commit 16ac1b70)

- `src/systems/Spawner.ts`: 11 Clamp-Stellen `20, WORLD_SIZE - 20` → `WORLD_CLAMP_MIN_PX,
  WORLD_CLAMP_MAX_PX` (inkl. Z. 89-90 debugRingPosition).
- `src/systems/BossSystem.ts`: Z. 237/274/617-618 (`30, 4096 - 30`) + Z. 372-373 (`20, 4096 - 20`)
  → dieselben SSOT-Konstanten. grep-Beweis: 0 Treffer für `4096|WORLD_SIZE - 20` in beiden Dateien.
- Grenz-Semantik: [20, 4076] bzw. [30, 4066] → [10, 4086] — bleibt in-bounds, kein Balance-Drift
  (Clamps binden nur an der Kante).
- Pin-Test `tests/sim-boss-chest-bind.test.ts` sucht das Move-Clamp-Literal → Pin auf das
  SSOT-Literal aktualisiert (gepinnt bleibt die Reihenfolge Move→Clamp→View-Gate). Fremd-Datei,
  minimal, Begründung hier.

## K4 — Gepinnter Test + Doku (#22381, Commit 39647868)

- `tests/render3d-simsource-clamp.test.ts`: 10-Minuten-Äquivalent (36 000 Ticks), Spieler an der
  Clamp-Ecke gepinnt, gepinnt: 0 OOB-Gegner-Spawns, 0 OOB-Boss-Spawns, 0 lebende OOB-Entitäten/
  Bosse; Pin-Realität via >0 Spawns und >0 Boss-Spawns. Grün.
- `docs/lanes/m11-render3d-sim-bind.md` Punkt 4 (Z. 206-208) korrigiert: Sim-Grenze =
  [10, 4086] px (`WORLD_CLAMP_MIN/MAX_PX`), Renderfeld seit m11-render3d-kartenrand-kulisse
  128 m = Sim-Fläche; Alt-Behauptung „96-m-Feld" überholt. Fremd-Datei, vom Briefing (K4)
  ausdrücklich beauftragt.

## K5 — Nachher, Abnahme-Shots, Build (#22382)

- AFTER-Probe: Tabelle oben — **0 Entitäten außerhalb [10, 4086] px**, 1832 Roh-Spawncalls
  werden materialisiert in-bounds geklemmt. Beleg: `clamp-probe-after.json` (gleicher Ordner).
- Abnahme-Shots (`scripts/m11-simsource-clamp-shots.mjs`, Renderer `Mesa Intel(R) Graphics
  (RPL-S)` — gültig, kein SwiftShader):
  - `shots/abnahme/m11-simsource-clamp-game.png` — Spiel-Distanz, echtes ?sim=bind, Gegner im Feld.
  - `shots/abnahme/m11-simsource-clamp-kante.png` — Kante: Held an der Sim-Grenze (126,6 m),
    Barriere im Bild, nichts außerhalb. **Hinweis:** mit ?mock=1 + `sight.setPose` (die injizierte
    Bind-Quelle ignoriert pose/walk laut main.ts Z. 405); der OOB-Beweis ist numerisch (Probe + K4-Test).
  - Konsolen-Shader-Fehler stammt von der Mock-Debug-Seite (keine Lane-Datei berührt Shader).

## Abnahme

- [x] Test grün (`npx vitest run tests/render3d-simsource-clamp.test.ts`)
- [x] Probe before > 0 / after = 0 (1832+4 Spawn-OOB, 25 min Boss-OOB → 0/0/0)
- [x] Sim-Kern unberührt (keine Edits an src/sim/**; nur Import der bestehenden SSOT-Exporte)
- [x] tsc grün; `npm run build` + Suite: siehe unten

## Bekannte Vorbefunde (nicht von dieser Lane)

1. **kartenrand-sim T4 failt im Branch-Base:** Alt-Pin `fieldOobEventsBeyond96m > 0` — der Fix
   (Pin auf Ist-Stand 128 m) liegt in Merge-Fix 6a926808 **auf main**, mein Branch-Base (d4aaacff)
   ist älter; Lanes mergen nicht selbst. Kommt mit dem Merge.
2. **tests/sim-boss-chest-bind.test.ts** Pin-Literal musste auf SSOT umgestellt werden (K3) —
   Datei ist gegenüber main unverändert gewesen, Merge-konfliktfrei.
