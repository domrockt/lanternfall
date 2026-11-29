# Lane m11-render3d-water-look — Wasser-Sicht-Inszenierung (21:50Z-Latte Punkt 4)

Ziel: Das Wasser im HD-2D-Renderer bekommt seine Sicht-Inszenierung — „Uferkante mit
Schaum/Schilf, Wellen, leichte Spiegelung oder Glanz, dunkle Tiefe — nicht nur eine
blaue Fläche". Nach dem worldgen-Bind (#16784–#16788, Merge 64ffb006) sind Höhen +
Wasser-Maske echt; diese Lane inszeniert sie.

Area: `src/render3d/terrain.ts`, `src/render3d/water.ts` (neu),
`scripts/m11-render3d-water-probe.mjs` (neu), `tests/render3d-water-look.test.ts` (neu),
diese Doku, `shots/abnahme/m11-render3d-water-look-*.png`.
`src/render3d/lights.ts` und `src/worldgen/*` wurden NUR gelesen/consumiert.

Board: Karten #16999–#17003 (reservierter Block).

## K1 — Wasser-Surface (#16999, Commit 0d2a5d58)

- `src/render3d/water.ts` neu: `WaterSurface` baut aus der echten Wasser-Maske
  (`computeWaterMaskForChunks`) Geometrie (1×1-m-Quads über den Wasserzellen,
  y = WATER_LEVEL + 0,02 — wie zuvor die flache Fläche, bb-Test bleibt grün) und
  backt die Maske in eine RGBA-DataTexture (R = waterBlend, G = Tiefenfaktor
  `depthAt`, B = Schaum-Basis `foamBaseAt`; LinearFilter gegen Quantisierungs-Konturen).
- Shader: deterministische Wellen-Bänder (2 sin-Wellenzüge, 3 harte Toon-Stufen
  0,87/1,0/1,14, „Textur-Puls“), Schaum-Schale im Flachwasser (|shoreDistance| ≤
  FOAM_BAND_M = 0,75 m) mit hash-Lücken + Böen-Arc, dunkle Tiefe
  (`depthAt` = −shoreDistance / DEEP_SCALE_M = 3 m). Farben nur aus der Palette:
  Wasser fogBlue (6), Tiefe night (2), Schaum paleMist (9), Glanz candleWhite (12).
- `terrain.ts` bindet die Surface ein (flache MeshBasicMaterial-Fläche ersetzt);
  `TerrainRing.water` als Getter für Probe/Verbraucher.

## K2 — Schilf am Ufer (#17000, Commit e8c9bd50)

- `placeShoreReeds(mask)`: Wasserzellen im Flachwasser (shoreDistance ≥ −1,5 m),
  deterministischer Zell-Hash (`reedHash`, gleiche Konstruktion wie worldfield.hashR),
  Dichte 0,55, max. 1 Horst je Zelle — „eine Pixeldichte“.
- `makeReedTexture()`: prozedurale 16×24-px-DataTexture (kein Canvas, kein neues
  Asset, kein document-Stub im Test): 3 Halme mossDark (29), Blätter marsh (30),
  helle Spitzen marshLight (31), Rohrkolben-Kopf emberDark (15) — 1 px = 1 Texel,
  NearestFilter.
- `buildReedMesh`: instanzierte Kamera-Billboards (Alpha-Test 0,5, deterministisches
  Wind-Schwanken via uTime + Phase), Nebel/Mist wie Wasser-Shader.
- **Bug nach Sichtprüfung gefixt (K5-Commit):** reedMesh wurde nie zur Gruppe
  geaddet — Schilf war im ersten Probe-Render unsichtbar.

## K3 — Mond-Glanz + Nebel (#17001, Commit 3544ea13)

- `uLightDir`/`uLanternPos`/`uGlintCol` (candleWhite): Mond-Glanzstreifen aus dem
  Half-Vektor mit Toon-Stufen (spec > 0,98 → 0,5 / > 0,94 → 0,25), Wellen-Normal-
  Perturbation mit uTime = leichte Animation; nur auf offenem Wasser (Tiefen- und
  Schaum-Fokus am Ufer bleibt lesbar).
- `moonDirOf(rig)` liest die Mond-Richtung aus dem LightsRig (position − target);
  `setLights()`/`update()` sind die Konsum-Schnittstelle. `lights.ts` UNVERÄNDERT.
- Nebel/Mist im Shader (uFog/uMist), Kurve an die Probe-Szene gekoppelt.

## K4 — Test (#17002, Commit fb810f33)

`tests/render3d-water-look.test.ts` (9 Tests, braucht kein document):
- Uferband-Breite: synthetische Gerade-Ufer-Maske (heightAt-Override) — Schaum
  genau auf den Zellen mit |shoreDistance| ≤ 0,75 m (≤ 2 Zellreihen), B-Kanal der
  gebackenen Textur deckungsgleich.
- Wellen-Determinismus: `waveBand` bitgleich bei gleichen Eingaben, 3 feste Stufen,
  andere Zeit ⇒ andere Verteilung.
- Palette-Treue: alle Wasser-/Schilf-Farben sind Paletten-Indizes (Semantik-Pin).
- Schilf: deterministische Platzierung, nur Flachwasser-Uferzellen, Dichte ±20 %.
- WaterSurface: Geometrie exakt über den Wasserzellen, Instanzzahl = Platzierung,
  Uniform-Vertrag (update/setLights).
- `moonDirOf` liest LightsRig korrekt (nur Konsum).
- Lehrbuch-Fehler aus dem Lauf: `heightAt`-Override bekommt WELT-Koordinaten
  (Zellmittelpunkte) — originY=200 machte die Test-Maske komplett Land;
  `depthAt(0)` kehrte −0 zurück (Projekt-Konvention: 0 bleibt +0).

## K5 — Probe + Belege (#17003, Commit 8-commits-siehe-git)

`scripts/m11-render3d-water-probe.mjs` (Muster wie worldgen-Probe: Vite-Middleware,
synchroner Einzelframe via renderOnce + toDataURL, KEIN flock — kein FPS-Messskript):
- Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
  iGPU-Pflicht erfüllt, kein SwiftShader.
- Determinismus in-page: 2× `frameAt(7.25)` → toDataURL bitgleich identisch.
- Statistik (96×96): 2652 Wasserzellen, 161 Schaum-Band-Zellen, 2081 Tiefen-Zellen
  (d ≤ −3 m), 368 Schilfgeeignete / 212 platzierte Horste.
- Belege: `~/games/.evidence/m11-render3d-water-look/` (probe.json + PNGs).
- Abnahme-Bilder (git): `shots/abnahme/m11-render3d-water-look-shore.png`,
  `…-overview.png`.

### Sichtprüfungs-Iterationen (Shader-Tuning, belegt)

1. Probe 1: Schaum = dichtes Konturlinien-Kamm-Muster (fract(depth·10) viel zu
   dicht), Ufer-Saum via waterBlend-Band viel zu breit (liest sich als weißer
   Steg), Schilf unsichtbar (Gruppe-Bug), Übersicht im Fog (far 52) versunken.
2. Probe 2: Schilf sichtbar, aber zu groß mit leuchtend orangen Kolben; Schaum
   weiterhin Steg; Wellen zu großfrequenzig (Öl-Linsen).
3. Probe 3 (final): Wellen 4–6 m (x·1,1/z·1,6 + x·1,9/z·1,5), Schaum nur an der
   Kante (smoothstep 0,45–0,95 über foamBase, mix 0,6), Schilf kompakter
   (0,7–1,05 m × 0,22 m, Kopf emberDark 1×3 px), Mist im Wasser gedämpft (0,22 →
   0,12), Probe-Fog 20..200 damit Übersicht + Ufer zusammenlesen.

### art-director-Urteil

**1. Abnahme (#17003, FAIL 2,7/5)** — Schaum 3 (Glow-Rim statt Struktur), Schilf 4
(auslieferungsreif), Wellen 2 (Ellipsen-Stempel-Raster), Glanz 2 (nicht sichtbar),
Tiefe 3 (harte Kanten), Overview 2 (Wasser = graue Platte, >50 % strukturlose
Fläche) + harte Ausschlusskriterien (uniforme Fläche, keine Lichtquelle).

**Nachbesserung (Commit d0fad23f), mit Wurzel-Diagnose statt Werteloopen:**
- Korrektur 2 (Wellen): Domain-Warp (wie worldfield.ts) + 3. Wellenlage →
  Interferenz statt Stempel-Raster.
- Korrektur 1 (Schaum): variable Band-Breite (Makro-Hash), harte Tonstufen
  (foamQ 3 Stufen), hash-Lücken + Einzelpunkt-Blobs.
- Korrektur 3 (Glanz): Wurzel des „nicht sichtbar“ war in Runde 4 der Gegentyp —
  purer Half-Vektor-Spec washete bei hochstehendem Mond den ganzen See. Final:
  echter Mondpfad (Azimut-Align entlang Kamera→Mond, ~3–8°) + schmale Sparkles.
- Korrektur 4 (Overview): Fog-Cap ×0,5 + Mist 0,06 — Wasser bleibt dunkel, Tiefe
  in der Distanz lesbar.
- Korrektur 5/6 (Uferkante/Requisiten): Probe-Ufer ≥18 m vom Props-Cluster;
  DetailLayer/PropFieldGltf bewusst aus der Probe entfernt (Runde-4-Lehrbuch:
  fremde Layer brachten Riesen-Stängel ins Bild; Requisiten/Details sind World-/
  Props-Lane-Deliverables, nicht water.ts) → als offener Punkt an die World-Lanes.
- Laterne: warmer Lichtfleck gedämpft (fleck 2,5 m ×0,2 — Runde-3-Lehrbuch:
  Laterne neben der Kamera washet das Bild).

**2. Re-Abnahme: PASS 4,0/5** (knapp, aber ehrlich erreicht; harte Ausschluss-
kriterien greifen nicht mehr). Schaum 4 (variable Breite/Lücken/Stufen/Blobs),
Schilf 4,5, Wellen 4 (Interferenz statt Stempel), Glanz 3,5 (Mondpfad sichtbar,
diffus-oval statt streak — nicht blockierend), Tiefe 4 (Fog-Cap wirkt, Overview
dunkel statt grau), Gesamteindruck 4. „Das Wasser selbst wäre so in einem
kommerziellen Pixel-Art-Spiel auslieferbar."

**Nicht-blockierende Nachbesserungen (für Merge-Notiz / Folge-Karten):**
1. Mondpfad streak-artig entlang der Mondachse strecken; Laternen-Fleck warm
   abheben (Trennbarkeit der beiden Lichteffekte).
2. Größte Foam-Platten mit unregelmäßigeren Kanten/Rissen brechen.
3. Requisiten/Details fehlen in der TerrainRing-Probe-Szene → Bedarf bei der
   World-/Props-Lane melden (bewusst aus der Wasser-Probe entfernt, Runde-4-
   Lehrbuch: fremde Layer-Artefakte).

## Reviewer-Urteil (letzter Kontrolleur, über git diff main...HEAD)

**PASS** — Build/Tests/tsc grün (287 Files/3092 Tests), Area-Disziplin belegt
(`git diff main...HEAD -- src/render3d/lights.ts src/worldgen/` leer), Lifecycle
sauber (Rebuild disposet Mesh+Reed+Texturen, kein Leak), Mondpfad-Azimut mit
±1e-5-Guard entartet nicht. Nicht-blockierende Befunde = Folge-Karten:
1. water.ts R-Kanal (waterBlend) gebacken, aber im Shader ungenutzt — Header-
   Claim anpassen oder Ufer-Saum als eigene Karte.
2. `reedTex`-Feld-Typ sollte `DataTexture | null` sein (aktuell Typ-Lüge).
3. Testlücken: `dispose()`-Pfad ungetestet; Determinismus-Assert trivial
   (gleicher Aufruf 2×) — Frequenzen nicht gepinnt (Drift-Risiko, bekannt).
4. **Merge-Notiz:** `TerrainRing.water` wird in src/ nirgends konsumiert — im
   sichtbaren Spiel rendert weiterhin der WorldField-Wasser-Shader; die
   WaterSurface ist Proto/Probe-Seite (worldfield.ts = fremder Claim).
5. Nit: Shader-Magic-Numbers unbenannt (in dieser Doku begründet);
   uMaskSize impliziert quadratische Maske (immer 96×96).

## Ergebnisse / offene Punkte

- K1–K5 done, jeweils ein Commit (#16999–#17003). build + test grün (287 Files /
  3092 Tests nach K4).
- Offen: Das sichtbare Spiel rendert über `WorldField` (worldfield.ts, eigenes
  Wasser-Shader) — die WaterSurface ist an den TerrainRing gebunden. Eine
  Übernahme der Wellen-/Schaum-Terme in den WorldField-Wasser-Shader gehört in
  eine Lane mit Claim auf worldfield.ts.
- offener Hinweis (Reviewer): `waveBand` ist JS-Spiegel zum GLSL — Änderungen
  müssen beide Seiten treffen (Test pinnt nur Stufen, nicht die Frequenz).
- WORLD_SEED = 1234 weiterhin zwei Literale (terrain.ts/worldfield.ts, bekannt
  aus worldgen-bind-Lane).
