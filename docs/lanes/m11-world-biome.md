# Lane m11-world-biome — Biome + Licht-Stimmung im 3D-Proto (M11-world)

Stand: 2026-11-28 · Worktree `/home/ai/games/lf-lanes/m11-world-biome` (Branch `m11-world-biome`)
Owner: env-artist (Theo) · Kontrolle: art-director (+ Budget-Zahlen aus der Probe)
Auftrag: Plan v2 W2 — Biome + Licht-Stimmung über dem Generator aus m11-world-prep. **Kein** Vollumbau
anderer Systeme, Budget §10 gilt (≤ 120 DC, ≤ 250k Tris, JS ≤ 5 ms).
Board-Karten: #15704 (K1 Biome-Splat), #15705 (K2 Licht/Nebel), #15706 (K3 Budget+Belege), #15707 (K4 Doku).

## K0 — Vorab-Prüfung

- `merge-m11-proto-spike` **ist in main** (Merge `e9902437`, Kontroll-Shots `662a4212`); `m11-world-prep`
  ebenfalls (Merge `99c075ba`). `src/worldgen/` + `src/render3d/` vorhanden → Lane-Basis gegeben.
- Abgrenzung nach Briefing: Boden-TEXTUREN/Wasser/Mood-Qualität (Dom 21:50Z Punkte 3–5) liegen bei
  **m11-world-ground-mood** (`src/worldgen/preview/`) — hier nur Farb-Zonen + Biom-Tint auf Licht/Nebel.

## K1 — Biome-Splat (#15704, Commit `749e102d`)

- `src/worldgen/biome.ts` — reine Funktionen von (x, y, seed), kein three/phaser:
  - Kennzahlen: `moistureAt` = fBm über 40 m (Feuchte), `liftAt` = Höhen-Lift über der Grundwelle.
  - 3 Zonen: **0 moor** (nass), **1 heide** (trocken), **2 stein** (felsnah, Lift ≥ 0,9 m).
  - Weiche Gewichte (Summe 1) per Smoothstep: `MOISTURE_SPLIT 0,49`, `MOISTURE_BLEND 0,2`
    (Sweep über 22 801 Proben: p50 = 0,491, IQR-Spread 0,196 — Werte aus Messung, kein Hand-Tuning),
    `STONE_BLEND_M 2,0` (Sprung-Messung: max 0,27 m Lift je 0,5 m → Gewichts-Sprünge ≤ 0,2).
- Renderer (`src/render3d/terrain.ts`) konsumiert jetzt den **worldgen-Generator** statt des Spike-Noise
  (`WORLD_SEED 4242`, gleiche Quelle für Höhen, Maske und Biom — Leitfaden „ein Generator, zwei Ausgaben“):
  Biomfarben als **Vertex-Farb-Splat** (Gewichte → Mischung der Zonen-Tints), Textur auf neutrale
  Helligkeitsrampe umgestellt (Luminanz der Moor-Rampe 28–31), Tint liefert die Biomfarbe.
  Tints nur Palette: marsh / marshLight / fogBlue.
- Tests `src/worldgen/biome.test.ts` (7, grün): **gleicher Seed → bitidentische Gewichte**, anderer Seed →
  andere Feuchte, Gewichte in [0,1] mit Summe 1, Stein nur felsnah (Wasser-Zellen nie Stein), alle 3 Zonen
  als Dominante in einem 8×8-Feld, weiche Übergänge (≤ 0,25 je 0,5 m).
- `npx vitest run src/worldgen/` → 29/29 grün.

## K2 — Biom-Tint + Distanznebel pro Zone (#15705, Commit `244f0b85`)

- `src/render3d/lights.ts`: `setBiome(weights)` mischt **je Zone** Distanznebel-, Hintergrund- und
  Hemisphere-Farben (`BIOME_FOG/SKY/GROUND`, nur Palette-Farben), weiche Lerp nach Spielerposition —
  die Basis-Mood (Senken-Nebel, Effekt-Lichter, Wind) bleibt unangetastet bei m11-world-ground-mood.
- Keine Allokationen im Frame (Scratch-Farben), toon-kompatibel (MeshToonMaterial + Fog), keine neuen
  Auflösungs-/Filterpfade → Pixelgrößen-/Mixel-Regel unverletzt.
- `src/render3d/main.ts`: framt die worldgen-Gewichte an der Spielerposition in `lights.setBiome()`.

## K3 — Budget + Belege (#15706, Commits `70947efd` + `d0934f00`)

- Eigene Probe `scripts/verify-biome-3d.mjs` (`verify-3d.mjs` unangetastet — Merge-Area proto-spike):
  Renderer-String-Pflicht, DC/Tris/JS vs. Budget, Zonen-Shots an 3 reinen Kernen, 0-JS-Fehler-Check.
  Renderer-Entry: `?tp=x,z&hold=1` für Zonen-Probe-Shots (feste Weltposition).
- **Ist vs. Budget §10** (Beleg `~/games/.evidence/m11-world-biome/verify-biome-3d.json`):

| Größe | Budget | Ist |
|---|---|---|
| WebGL-Renderer | Pflicht, kein SwiftShader | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |
| Draw Calls | ≤ 120 | **19** |
| Dreiecke sichtbar | ≤ 250 000 | **19 488** |
| JS pro Frame | ≤ 5 ms | **0,57 ms** (avg) |
| FPS-Median (Host) | Ziel 60 | 59,9 |
| JS-Fehler | 0 | 0 |

- Zonen-Belege (dominante Zone je Position bestätigt): `biome-moor.png` (moor), `biome-heide.png`
  (heide, mit Steinboden-Kante am Fels-Plateau), `biome-stein.png` (stein) —
  `~/games/.evidence/m11-world-biome/` + Abnahme-Shots `shots/abnahme/biome-{moor,heide,stein}.png`.
- Probe-Positionen (Sweep): moor (-800,-800) w=1,0 · heide (-705,-800) w=1,0 · stein (-505,215) w=0,92.

## Kontrolleure

- **art-director:** NOTE 4 = PASS (Karte #15706), Nachbesserung bestätigt: „PASS — Nachbesserung
  erbracht, NOTE bleibt 4, Lane m11-world-biome abnahmebereit": 3 Zonen klar unterscheidbar,
  Übergänge weich (Ausnahme Felskante = echte steile Kante, dort korrekt), Pixelgröße konstant,
  Nebel-Tint konsistent mit der Moor-Zone, Verwaschung nur im Horizontband. Nicht blockierender
  Hinweis: Highlight-Streifen an der Heide-Kante (für die Textur-Lane notiert), Hintergrundstreifen
  im Probe-Shot schmal (Spiel-Tilt 50° macht ihn höher).
- Budget/Renderer-String: Probe rc=0 (Zahlen oben).

## Grenzen / offene Punkte

1. Boden-Texturen pro Untergrund, Wasser-Optik, Senken-Nebel/Wind: **m11-world-ground-mood** — der
   Helligkeitsrampen-Trick hier ist nur die Farb-Zonen-Grundlage; die Textur-Arbeit sollte dort die Rampe
   ersetzen (Schnittstelle: Vertex-Colors bleiben, map wird kachelweise ersetzt).
2. Biom bestimmt aktuell nur Farbe + Licht/Nebel-Tint. Rezept-Zuordnung (Moor-Set vs. Ruinen-Set) pro
   Zone ist **nicht** Teil dieser Lane — natürlicher Anschluss in M11-world (`placeProps` filtern nach
   dominanter Zone).
3. Distanznebel-Weite (16–52 m) ist unverändert vom Spike; pro Zone variieren wäre ein Kandidat für die
   Mood-Lane (klein halten: Fog-Near/Far pro Zone lerp).
4. Offene Frage aus m11-world-prep (Nr. 1, Biome-Zonen vs. Chunk-Zuordnung) ist damit beantwortet:
   Zonen über Feuchte/Lift-Noise in Weltkoordinaten, nahtlos über Chunkgrenzen.

## Merge-Ergebnis (2026-11-29, Merge f4a6c643 nach main)

Lane war lane-done seit 28.11. 23:54Z, Merge aber nie eingereiht (Shutdown-/Pause-Fenster) — am
29.11. orphan nachgereicht. Rebase auf main (water-look/lighting-mood/night-exposure/moor-palette
lagen zwischen), Konflikte in terrain.ts / lights.ts / main.ts inhaltlich gelöst:

- **Seed:** main-Invariante gehalten — `WORLD_SEED = 1234 == worldfield.ts` (Lane-Probe-Seed 4242
  verworfen). biome.ts ist seed-parametrisiert, biome.test.ts pint bereits 1234. Reine Zonen-Kerne
  für 1234 per Sweep: moor (-1024,-732) w=1,0 · heide (-1024,-1024) w=1,0 · stein (-296,168) w=0,93.
- **terrain.ts:** Biome-Splat (Vertex-Colors, scratchWeights, BIOME_TINTS) bleibt im TerrainRing;
  Höhen/Wasser-Carve/Kommentarkopf vom neuen main-Stand (echter Generator, Wasser-Maske).
- **lights.ts:** lighting-mood-Basis bleibt (sceneRef, Akzent-Lichter, Fog-Range 12–44, Hemi 0.55);
  `setBiome()` (BIOME_FOG/SKY/GROUND) überlagert Nebel-/Hintergrund-/Hemisphere-Farben zur Laufzeit.
- **main.ts:** Hauptszene rendert weiter WorldField (Shader-Splat, m11-world-ground-mood) — der
  Vertex-Color-Splat der Lane ist TerrainRing/Probe-Pfad; in der Hauptszene wirken die Zonen über
  `lights.setBiome(biomeWeights(...))` pro Frame (Scratch-Puffer, 0 Allokationen). `__lf3d.probePos()`
  liefert Position + Zonen-Gewichte für Verify-Skripte.
- **verify-biome-3d.mjs** auf den main-Stand angepasst: fährt nicht mehr index.html an (das rendert
  WorldField), sondern eine Inline-Probe-Seite über TerrainRing + LightsRig (Muster
  m11-render3d-water-probe.mjs). Zonen-Kerne per in-page Sweep (Seed 1234), PNG-Capture synchron
  nach render() (preserveDrawingBuffer=0).

Kontroll-Fahrt nach dem Merge (RPL-S iGPU, kein SwiftShader): PASS — 7 DC / 12,3k Tris / JS 0,2 ms
(Budget §10 weit unterschritten), 0 JS-Fehler, dom=moor/heide/stein je Kern. 4 Abnahme-Shots
(`shots/abnahme/biome-{moor,heide,stein,fog-horizon}.png`) gesichtet: Farb-Zonen sichtbar und
unverzatoert (moor ≈ Lane-Stand, heide hellerer marshLight-Kern, stein mit blaugrauer Kante,
Horizont-Tint über der Moor-Zone), kein Schwarz im Canvas. Keine Regression durch den Rebase.

tsc rc=0 · 3213/3213 Tests grün · npm run build rc=0 · Merge f4a6c643 (Korrektur terrainHeight-
Funktion aus dem Konflikt im Merge-Commit), `.lane-done` entfernt, Lane-Karten #15704–#15707 als
main-Karten nach done.
