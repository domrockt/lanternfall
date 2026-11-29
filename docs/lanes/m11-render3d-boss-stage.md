# Lane m11-render3d-boss-stage — Boss-Inszenierung im 3D-Proto (Spawn im Sichtfenster)

**Supervisor-Steuerung 29.11. (K4):** K4-Zwischenstand committed, danach Anker-Offsets
als Parameter + Sweep (max. 10 Varianten) im vorhandenen Probe; bestes Ergebnis in
bosses.ts. Abbruchkriterium: trifft keine Variante „voll im Bild + 0 Banner-
Überlappung", geht K4 als blocked in die Notiz und K5 weiter.


Ziel (Briefing): art-director-Restpunkt ACCEPTANCE A10 (2D-Äquivalent, siehe
`docs/lanes/m10-boss-spawn-lower.md`) im 3D-Proto nachziehen: Boss-Spawn-Moment
voll im game-Viewport, keine Banner-Überlappung — bevor derselbe Restpunkt dort
wieder fällt.

Board-Karten: #18252 (K1 Analyse) … #18256 (K5 Probe/Abnahme), je 1 Commit
(Präfix `M6-m11-render3d-boss-stage:`). Dateien (Disponent): `src/render3d/bosses.ts`,
`scripts/m11-render3d-bossstage-probe.mjs`, `tests/render3d-boss-stage.test.ts`,
diese Doku, `shots/m11-render3d-boss-stage-*`, `.lane-done`.

---

## K1 (#18252) — Befund: Spawn-/Kamera-Pfad (nur lesen, kein main.ts-Edit)

**Spawn-Pfad (Sim-Bindung, unverändert):**
- `SimBindSource.spawnBossAt(index)` (`src/render3d/simSource.ts`, renderer-seitige
  Interimslösung wie in m11-render3d-boss-sim-bind dokumentiert): Boss spawnt am
  Gegner-Ring `SPAWN_RING_RADIUS_PX = 380` px um den Spieler, Winkel index-fest
  `(i/6)·2π`, kein RNG-Verbrauch. Mirror via `pxToM` (= px/32): Ring = **11,875 m**.
- Konsequenz je Boss-Index: Boss 1 (bone_lord, 60°) spawnt ~10,3 m VOR dem Spieler;
  Bosse 0/3/4/5 (sin < 0) spawnt seitlich/HINTER dem Spieler — im game-Viewport
  unsichtbar, Bosse 2/4 seitlich weit außerhalb.
- `debugSpawnBoss(i)` = deterministischer Spawn-Hook (Test-/Probe-Pfad).
- Konsumstelle: `BossBillboardLayer.syncMirror(mirror, lantern, tick)`
  (`src/render3d/bosses.ts`) → `place()` setzt Mesh-Fußpunkt auf Mirror-Position
  (Meter) auf Geländehöhe, Schatten-Instanz folgt.

**Game-Kamera (main.ts `CAM_SETUP.game`, nur gelesen):**
- `{ dist: 14, tiltDeg: 50, fov: 25, lift: 0.6 }`, Spieler-relativ: Kamera auf
  `(px, groundY + sin50°·14 ≈ +10,7 m, pz − cos50°·14 ≈ −9,0 m)`, lookAt Spieler
  (+0,6 m). Blickrichtung +z, leicht texel-eingerastet.
- Frustum-Geometrie am Boden (aus diesen Werten abgeleitet): obere Bildkante trifft
  den Boden bei ~**1,7 m vor dem Spieler** (Blick 48° unter Horizontal, halber
  FOV 12,5°), untere Kante ~3,4 m HINTER dem Spieler, horizontal ±~21,6°.
- **Ein 3-m-Boss (WORLD_HEIGHT_M der Forge-Bosse) ist im game-Viewport nur
  vollständig im Bild, wenn sein Fußpunkt ≤ ~1,7 m vor dem Spieler steht** — weiter
  hinten rutscht der Kopf über die obere Kante (Horizont liegt über dem Bild).
  Beim Spawn (Ring 11,9 m) ist der Boss damit winzig (vor dem Spieler) oder ganz
  außerhalb (seitlich/hinter) — exakt die 2D-A10-Situation: Spawn-Moment nicht
  lesbar, während das HUD-Banner (`src/render3d/hud.ts`, Announce: Platte y 30–42,
  HP-Leiste 44–56, Countdown 58–65, x 202–438 bei 640 logisch) die Bildmitte-oben
  überdeckt.

**Ansatz für K2/K3 (bosses.ts-intern, Bindung unangetastet):**
- `syncMirror` erhält mit `lantern` bereits die Spielerposition (main.ts:
  `lights.update(sim.playerX, sim.playerZ, …)`, `lantern.position.set(px, 1.7, pz)`)
  — **keine Signatur-/simSource-Änderung nötig**.
- Spawn-Erkennung als 0→1-Übergang je Boss in `syncMirror`; opt-in über
  `layer.spawnIntro` (Default **aus** → Bestandsvertrag „Mesh auf Mirror-Position“
  bleibt bitgleich, Test render3d-boss-sim-bind bleibt grün).
- K2: Spawn-Anker im Sichtfenster vor dem Spieler (Seiten-Vorzeichen folgt der
  Spawn-Richtung), K3: deterministische Rise-Kurve ~60 Ticks (1,0 s) + Glide auf
  die Mirror-Position, sobald die echte Sim-Position wieder in den Sichtkorridor
  läuft.
