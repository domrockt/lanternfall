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

## K2 (#17584) — src/render3d/chest.ts (Commit 12fe7894)

- **Bake** aus `chest.json` (Vite-?raw, Konvention billboards.ts): States closed/open in 2 Zellen
  à 128 px (Ortho-Front, Toon 3 Stufen, `emissive`-Vertrag für glow/lanternWhite-Parts,
  Deckel-Rotation rotDeg/pivotM als Pivot-Knoten). Ohne WebGL (node-Tests): Mock-Zellen +
  Status-Flag `baked:false`, kein Crash.
- **`ChestStageLogic`** (three-frei): Spawn (Slot-Pool, Kapazität 4) → `open()` → je Tick
  `stepChestOpenings` (Sim-SSOT); Übergänge mit Slot-Bezug; `finish` parkt den Slot (Skala 0).
- **`ChestStage`** (three): InstancedMesh + aData(cell, glow), Alpha-Test, Toon-Licht
  (Mond-Basis + Laterne, Konvention billboards.ts), Kontakt-Ellipse via `makeShadowTexture`,
  Boden via `heightNearest`. Glow-Hebel `chestGlowBoost` liest `FX_CHEST_RAMP` (fx.ts-Export).
- **Test** `tests/render3d-chest-stage.test.ts` (9/9): Deckel/Burst/TTL-Ticks bitgleich gegen
  Hand-Referenz der v1-Semantik (Alter ist exakt dieselbe Float-Summe; Referenz stoppt bei TTL
  wie die SSOT-Entfernung), Despawn-Invariante, Slot-Wiederverwendung, Kapazitäts-Abweisung,
  Determinismus (zwei Läufe → identische Ereignislisten).

## K3/K4 (#17585/#17586) — Öffnungs-Inszenierung + Despawn (Probe)

`scripts/m11-render3d-cheststage-probe.mjs` (eigener rolldown-Entry, main.ts unberührt; Mini-
Plugin für Vite-?raw, da rolldown das Suffix nicht kennt). Szenario: Spawn (closed) → open bei
Tick 30 → Deckel-Moment → Despawn nach TTL.

**Kopplung des Licht-Puls:** bei `lid` pusht die Bühne `SimEventRing.pushChest(tick, mToPx(x),
mToPx(z))` → die FxLayer (gleicher Probe-Entry) rendert den CHEST-Glow mit der bestehenden
`FX_CHEST_RAMP`-Rampe (Deckel 280 ms ≈ Tick 17, LID/BURST/TTL aus der 2D-Öffnungs-Sequenz
`src/logic/chest-reveal.ts`, nur Konsum). fx.ts wurde NICHT geändert.

Belege: `~/games/.evidence/m11-render3d-chest-stage/` (cheststage-probe.json + 3 PNG:
closed / open-pulse / despawned). Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — kein SwiftShader (gültig).

| Tor | Ergebnis | Urteil |
|---|---|---|
| WebGL-Bake aus chest.json (kein Mock) | baked = true | PASS |
| Truhe geschlossen gerendert | live = 1 | PASS |
| Deckel-Moment: Textur open nach LID | slot.closed = false bei Tick 50 (ageMs 333 ms) | PASS |
| K4 Despawn nach TTL (1600 ms = 96 Ticks) | live = 0, despawned = 1, Slot geparkt (Skala 0) | PASS |
| Spawn/Öffnung genau einmal | metrics {1,1,1} | PASS |
| Keine JS-Fehler im Probe | errors = [] | PASS |

Probe-Iterationszähler (Regel Mess-Skripte): 2 Korrekturen an der Probe-Verdrahtung —
(1) rolldown-?raw-Plugin (Bake-Quelle außerhalb src/), (2) Self-Scheduling-Bug im Probe-Frame
(Tick-Explosion 14550 → Pulse-Shot war post-despawn; frame() wird jetzt nur von run() getrieben).
Beide sind Harness-Fixes, keine Werte-Tuning-Loops.

## K5 (#17587) — Abnahme

- **Tore:** `npm run build` rc=0 (Log `~/tmp/m11-render3d-chest-stage-build.log`), Suite
  3216/3216 in 300 Dateien grün (`~/tmp/m11-render3d-chest-stage-vitest.log`),
  Probe 6/6 Tore PASS (siehe K3/K4).
- **Abnahme-Shots (git):** `shots/abnahme/m11-render3d-chest-stage-closed.png`,
  `shots/abnahme/m11-render3d-chest-stage-open-pulse.png` (Lauf-Belege außerhalb des Repos in
  `~/games/.evidence/m11-render3d-chest-stage/`).
- **art-director-Sichtnotiz:** **PASS 4/5** (siehe unten; Ziel ≥ 4/5 erreicht).

## art-director-Sichtnotiz

**PASS — 4/5** (Sichtprüfung 2026-11-29, 3 PNG in `~/games/.evidence/m11-render3d-chest-stage/`,
Ziel ≥ 4/5 erreicht). Befund des Kontrolleurs:

- Silhouette/Lesbarkeit: geschlossen wie offen eindeutig als Truhe lesbar (Deckel/Bänder/
  Schloss/Leuchtkante); Moment (Deckel-Kippung + Strahl + Glow-Puls) ohne Erklärung verständlich.
- Keine Rotations-/Clipping-Artefakte, Despawn sauber (keine Leichen-Instanz, keine Rest-Pixel).
- Kann-Anmerkungen (keine Blocker, backlog-polish):
  1. Weißer Glanz-Block auf der geschlossenen Deckelfront: das ist der Rezept-Part
     „lanternWhite (Glanz auf Deckel, emissive)“ aus chest.json (Quelle m11-pickups-recipes,
     Rezept hier nur konsumiert) — wirkt im Solo-Shot wie ein Artefakt; ggf. Rezept-Anpassung
     oder Abstand-Kamera in einer Folge-Lane.
  2. Metallbänder im closed-State auf blaugraue Toon-Stufen heben (dunkelste Stufe kippt auf
     Schwarz; open-State korrekt grau) — Toon-Clamp-Politur.
  3. open-State: Holzfarbe kippt mit lanternWhite-Stufe 3 ins Rosabeige — Palette-Check im
     Toon-Shader; dezentes Band-Detail auf der Deckel-Innenseite.

## Follow-up (backlog, nicht diese Lane)

- main.ts-Verkabelung (ChestStage + FxLayer hinter `?sim=bind`) folgt nach den render3d-Bind-
  Lanes (Claim main.ts liegt fremd) — bosses.ts-Präzedenz.
- Host-Anbindung Spawn-Takt: an Boss-Tod koppeln (`CHESTS_PER_BOSS_DEATH`), sobald der
  Run-Adapter die Truhe im 3D-Entry versorgt.
