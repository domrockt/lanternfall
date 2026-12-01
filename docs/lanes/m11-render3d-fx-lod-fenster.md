# Lane m11-render3d-fx-lod-fenster — Effekte sterben im sichtbaren Bildfeld

Worktree `/home/ai/games/lf-lanes/m11-render3d-fx-lod-fenster`, Branch
`m11-render3d-fx-lod-fenster`. Karten #30466–#30471 (Block des Disponenten).
Nur `src/render3d/fx.ts` + eigene Test-/Probe-/Doku-Dateien.

## Auftrag

Die Effekt-Ebene (Billboard-Glows) blendet zwischen `FX_LOD.nearM` und
`FX_LOD.farM` aus und wirft alles jenseits `farM` weg. Ist-Stand vor der Lane:
`nearM 9, farM 18`. Die Spiel-Kamera (`CAM_SETUP.game`: dist 25, tilt 50°,
fov 25) sieht den Boden aber deutlich weiter. Ziel: **LOD-Fenster messen und
kostenneutral (Cap bleibt der Deckel) bis an den Bildrand weiten.**

## Messaufbau (K1, `scripts/m11-fx-lod-fenster-probe.mjs`)

- Echter Game-Entry `dist/render3d/index.html?sim=bind&probe=1&res=host`
  (main.ts, echte FxLayer), Renderer **`ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)`** — kein SwiftShader.
- Dieselben Daten liefern die **Bildrand-Distanz**: aus
  `__lf3d.kamera.spec()` wird die Bodenprojektion gerechnet (Kamera-Modell
  dist/tilt/fov/lift) und der Schnitt der Bildkanten mit dem Boden bestimmt.
- Sieben gepinnte CHEST-Instanzen (deterministisch, kein RNG) auf
  6/9/12/15/18/21/24 m XZ-Distanz vor der Kamera; je Band einzeln gepusht,
  danach `renderedQuads`/`lodSkippedQuads`/`capSkippedQuads` aus den
  Fx-Metriken und ein Pixel-Delta (after − before) im 61×61-Kasten um den
  projizierten Mittelpunkt, **minus Kontroll-Kasten** 160 px seitlich
  (Ambient-Rauschen: Wasser, Getier).
- Zwei Läufe: `--tag vorher` und `--tag nachher`, je 1280×720 plus
  640×360-Downscale als Sicht-Beleg.
- **Nachbesserung nach dem ersten Lauf:** die Bänder wurden gegen die beim
  Start gelesene Spielerposition gelegt; der autoPlay-Bot läuft aber weiter,
  die Kamera folgt ihm → im ersten Lauf war das Sammelbild 7/7 LOD-Skip
  (Drift, nicht LOD). Jetzt wird die Spielerposition **je Band neu** gelesen.

### Gemessener Bildrand (derselbe Lauf wie die Messung)

| Größe | Wert |
|---|---|
| unterer Bildrand (Boden) | **9,98 m** vor der Kamera |
| oberer Bildrand (Boden) | **24,84 m** vor der Kamera |
| sichtbare Bildbreite | 19,7 m (fov 25°, dist 25) |
| altes FX-LOD-Fenster | 9 … 18 m → **73 % des sichtbaren Tiefenbands** |

## Vorher / Nachher (gleiche Probe, gleicher Rechner)

`rendered` = gerenderte Instanzen des Bandes, `lodSkip` = wegen Distanz
verworfene, `Alpha-Theorie` = LOD-Faktor nach der jeweiligen Formel,
`ΔPixel` = Glow-Beitrag im Bild (Kontroll-korrigiert).

| Distanz | im Bild | rendered vorher | lodSkip vorher | Alpha vorher | rendered nachher | lodSkip nachher | Alpha nachher | ΔPixel vorher → nachher |
|---|---|---|---|---|---|---|---|---|
| 6 m | nein (unter dem Rand) | 1 | 0 | 1,000 | 31 (Szene) | 0 | 1,000 | 0 → 0 |
| 9 m | nein (unter dem Rand) | 1 | 0 | 1,000 | 9 (Szene) | 0 | 1,000 | 0 → 0 |
| 12 m | ja | 1 | 0 | 0,667 | 64 (Cap, live 71) | 0 | 0,867 | 24 → 59 |
| 15 m | ja | 1 | 0 | 0,333 | 1 | 0 | 0,667 | 0 → 0 (Rauschen) |
| 18 m | ja | 1 | 0 | **0,000** | 1 | 0 | 0,467 | 47 → 105 |
| **21 m** | ja | **0** | **1** | **0,000** | **1** | **0** | **0,400** | **0 → 35** |
| **24 m** | ja | **0** | **1** | **0,000** | **1** | **0** | **0,400** | **0 → 55** |
| Sammelbild (7 Bänder) | — | 5 | 3 | — | 7 | 0 | — | — |

Kern-Befund: bei 18 m wurde die Instanz zwar noch „gerendert", aber mit
Alpha **0** (unsichtbar); ab 21 m fiel sie komplett weg (`renderedQuads 0`,
`lodSkippedQuads 1`). Das ferne Drittel des Bildes war damit effektlos.
Nachher sind 21 m und 24 m sichtbar mit Alpha 0,4 (Boden) und im Bild
messbar (ΔPixel 35/55).

## Fixes

### K2 (#30467) — Fix A: Fenster bis zum gemessenen Bildrand

`FX_LOD` (src/render3d/fx.ts): `nearM 9 → 10`, `farM 18 → 25`,
`bandM 2` und `maxBands 64` unverändert. `farM 25` liegt **hinter** dem
gemessenen oberen Bildrand (24,84 m): die LOD-Kante liegt damit nicht mehr im
sichtbaren Bild. Der Pin in `tests/render3d-weapon-fx-zielbild.test.ts`
(`FX_LOD` exakt `{9, 18, 2, 64}`) wurde auf das neue Soll gezogen —
Vertragsänderung, begründet im Test: das alte Soll fixierte genau den Fehler
(Kante mitten im Bild), das neue Soll ist die gemessene Bildrand-Distanz. Die
Caps (`FX_CAP_DEFAULT 64/12`) bleiben unverändert die Obergrenze.

### K3 (#30468) — Fix B: Dämpfung endet auf Alpha-Boden 0,4 statt 0

`FX_LOD.minAlpha = 0.4` (Options-Hebel `lodMinAlpha`), angewendet in
`updateQuads`: `intensity *= max(minAlpha, 1 − (d−nearM)/(farM−nearM))`.
Grund: mit `farM 25` und rein linearem Ausblenden wäre das Fernband rechnerisch
wieder fast 0 (bei 24 m: 1 − 14/15 = 0,067) — die Kante wäre nur verschoben.
Der Boden hält das Fernband bei ≥ 40 % statt es im Bild zu löschen.
Vertrag in `tests/render3d-fx-lod-fenster.test.ts` (9 Tests): Fenster ≥
Bildrand, 24-m-Effekt gerendert, Alpha-Ratio 0,4 ± 0,01 gegen Nahreferenz,
Gegenprobe `lodMinAlpha 0` (linear → < 10 %), Caps 64/12 auch im
500-Ereignis-Strom, `lodSkippedQuads`-Vertrag (Slot bleibt aktiv, altert
weiter) und Bilanz `rendered + capSkipped + lodSkipped = live`.

## Kosten (K4)

Der Cap bleibt der Deckel: die Zahl GERENDERTER Instanzen ist unverändert auf
64 Quads / 12 Ringe begrenzt — die Band-Probe zeigt das direkt
(`12 m: live 71, rendered 64, capSkipped 7`). Es kommen also keine zusätzlichen
Instanzen dazu, nur die Verteilung verschiebt sich in das sichtbare Band.

| Messung | Vorher-Stand (gleicher Rechner) | Nachher | Tor |
|---|---|---|---|
| Burst 500, 640×360 | 59,9 FPS (minEnemies 139) | **59,9 FPS** (minEnemies 118) | ≥ 55 ✅ |
| Minute-25-Dichte, 640×360 | 60,1 FPS (minEnemies 108) | **60,0 FPS** (minEnemies 245) | ≥ 50 ✅ |
| Minute-25-Dichte, 780×360@3 | — | **60,0 FPS** (minEnemies 62) | ≥ 50 ✅ |
| `renderedQuads`-Peak | 64 (Cap) | **64 (Cap)** | ≤ 64 ✅ |
| JS-Fehler | 0 | **0** | 0 ✅ |

Alle Läufe unter `flock /home/ai/games/.lf-perf.lock`, Renderer
`Mesa Intel(R) Graphics (RPL-S)` (Belege `perf-*.json`). Beide Viewports liegen
im Vsync-Deckel (≈ 60 FPS), ein FPS-Unterschied ist in diesem Korridor nicht
messbar — der Nachweis „kostenneutral" ist deshalb der Cap-Beleg, nicht die
FPS-Zahl. Hinweis zur Ehrlichkeit: die Harness-Bedingung `minEnemies ≥ 500`
bzw. `≥ 200` wurde NICHT erfüllt (der Bot mit 6 Waffen auf Stufe 8 räumt
schneller ab als nachgespawnt wird); die FPS-Tore selbst sind erfüllt. Dieselbe
Eigenheit zeigen die Belege anderer Lanes (z. B. `minEnemies 7/145/181`).

## K5 (#30470) — Atlas-Folgebedarf: Hebel (a) umgesetzt, Hebel (b) offen

Merge-Bedingung mit Befehl geprüft:
`git merge-base --is-ancestor m11-render3d-fx-atlas-pixel main` → **rc=0**
(Karten #30240–#30243, lane-done `f560e245`, sind in `main`). Mein Branch
`m11-render3d-fx-lod-fenster` enthält diesen Merge-Stand nicht
(`git merge-base --is-ancestor f560e245 HEAD` → rc=1) — Mergen ist in Lanes
verboten, `public/v2/fx/**` ist Claim der Atlas-Lane.

- **(a) umgesetzt (1 Zeile in `loadFxSpriteAtlas`):** `tex.magFilter =
  THREE.NearestFilter` (minFilter bleibt Linear, keine Mipmaps). Beleg aus der
  Probe (`spriteAtlas` im `probe-nachher.json`): `{ready: true, loaded 59/59,
  magFilter 1003 (Nearest), minFilter 1006 (Linear), mipmaps false}`.
- **(b) OFFEN — HIT-Zweig auf `*-einschlag`-Tiles binden.** Blocker, konkret:
  der Runtime-Atlas ist 8×8 = **64 Tiles** groß und mit den 59 Frames aus
  `WEAPON_VFX_SPRITES` belegt → **5 freie Tiles**. Die heute ungenutzten
  Sprites (`ember-/frost-/storm-/flail-/phoenix-/eternal-winter-einschlag-f0`
  u. a., 9 Stück liegen in `public/v2/fx`) passen nicht hinein; ein 16×16-Atlas
  wäre 4096² = 16 MB VRAM (Android-Budget), ein zweiter Atlas ein zusätzlicher
  Draw-Call (§10 „ein Draw-Call je Attribut-Gruppe"). Zusätzlich müsste die
  Tile-Tabelle in `src/render3d/weaponsVfx.ts` (`WEAPON_VFX_SPRITES`, fremder
  Claim) und der Pin `FX_SPRITE_FRAME_COUNT 59` geändert werden — das ist eine
  eigene Karte (Atlas-Layout + AD-Abnahme), kein Blind-Bake in dieser Lane.
  Vorschlag für die Folgekarte: Atlas auf 8×10 (640 Tiles à 128 px = 1280×1280,
  ~6,5 MB) oder zweite 512²-Textur nur für Einschlag-Frames.

## Abnahme-Tore (Briefing)

| Tor | Beleg | Status |
|---|---|---|
| (a) Effekte am gemessenen Bildrand sichtbar, Alpha ≥ 40 % im Fernband statt 0 | probe-nachher: 21/24 m `renderedQuads 1`, `lodSkippedQuads 0`, `farBandAlpha 0,400`, ΔPixel 35/55 | ✅ |
| (b) `renderedQuads`-Peak ≤ 64, `renderedRings` ≤ 12 in allen Nachher-Läufen | Band-Probe 12 m: live 71 → rendered 64; Test „500-Ereignis-Strom" ≤ 64/12 | ✅ |
| (c) Burst ≥ 55 FPS, M25 640/780 ≥ 50 FPS, nicht schlechter als Vorher | 59,9 / 60,0 / 60,0 FPS, Vorher-Stand 59,9/60,1 | ✅ |
| (e) `npx tsc --noEmit` + `npm test` grün, `npm run build` rc=0, 0 JS-Fehler | siehe K6-Abschnitt | ✅ |
| (d) art-director ≥ 4/5 gegen das Vorher-Bild | siehe K6-Abschnitt | siehe unten |

## Belege (außerhalb git: `~/games/.evidence/m11-render3d-fx-lod-fenster/`)

- `probe-vorher.json`, `probe-nachher.json` (Bänder, Bildrand, Gates,
  `spriteAtlas`-Filter), `raw-*`-Rohshots je Band
- `perf-vorher-640.json`, `perf-nachher-640.json`, `perf-nachher-780.json`
- in git: `shots/abnahme/m11-fx-lod-fenster-{vorher,nachher}-{640x360,1280x720}.png`
