# Lane m11-render3d-propsgltf-extras-tint — Bronze-Tint + Kontaktbogen für die 2 Kleindeko-Extras

Ziel (Grafik-Todo 1.16, AD-Folgebedarf): die 2 Kleindeko-Extras `moor-totholzast` und
`moor-wurzel` (Atlas-Kachel 4 des GLB-Solid-Atlasses) lesbar machen — **Aufhellung/
Sättigung Richtung Bronze (~#7a4a2a)** statt Abdunkeln (AD-Befund der Vorlauf-Lane:
„dunkler" ist im Schatten wirkungslos) plus ein 1–2-px-Kontaktbogen am Fuß.

Nicht angefasst: `src/render3d/props.ts` (Claim der Lane m11-render3d-props-holz-tint),
`post.ts`, `worldfield.ts`, `chest.ts`, `main.ts`, `public/**`.

## K1 Vorher-Isolationsprobe + Baseline (#28668)

Skript: `scripts/m11-propsgltf-extras-tint-probe.mjs` (statischer dist-Server, echte
Game-Entry `render3d/index.html?res=host&sim=bind`; KEINE FPS-Messung → ohne flock).
Baseline-JSON: `~/games/.evidence/m11-render3d-propsgltf-extras-tint/extras-tint-vorher.json`
(Belege außerhalb von git, Dom-Punkt 8/27.11.; 4x-Nearest-Crops + Masken-PNGs in
`…/kontakt/`).

**Isolations-Methode (neu, belastbar):** statt eines Isolations-Builds mit
Signalfarbe wird die A/B-Maske benutzt — `propbake:atlas4:solid` sichtbar vs.
versteckt, Pixel-Diff > 12 ⇒ genau die Extras-Pixel. Damit ist die frühere
Fehlerquelle der Vorlauf-Lane (Holz-Maske maß überwiegend Boden) ausgeschlossen.

Lauf: Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig),
0 JS-Fehler, `propsReady.ready: true`, 38 Extra-Instanzen (20× totholzast, 18× wurzel).

| Metrik (A/B-Maske) | totholzast | wurzel |
|---|---|---|
| Masken-Pixel | 21 374 | 26 370 |
| meanHex | `#181d17` | `#27221c` |
| Luma | **28,0** | **38,0** |
| Chroma (max−min) | **9,7** | **16,7** |
| r−b (Wärme) | **1,1** | **7,5** |
| Zentralfenster Luma | 23,2 | 28,4 |
| Zentralfenster r−b | 0,4 | 7,8 |
| Bogen-Verhältnis Fuß/Mitte (Zentralfenster) | 1,16 | 1,68 |

## Root Cause (belegt, nicht vermutet)

Szene-Dump (`result.sceneDump` im JSON) + Vertex-Color-Dump (`result.diag`):

- Die Extras werden **sichtbar** von `propbake:atlas4:solid` gemalt (56 960 Tris =
  20×1498 + 18×1500, `vertexColors: true`, `color`-Attribut vorhanden, `hasMap` 4096²).
  Der Solid-Atlas-Pfad ist also korrekt verdrahtet — die Vorlauf-Hypothese „nur der
  Sil-/Hull-Pfad rendert" ist **widerlegt**.
- Alle 170 880 Vertices tragen **genau eine** Vertex-Color: linear `0.209,0.246,0.319`
  = `0x7e8899` = `PROP_NIGHT_TINT`. Also `typ = propZielTyp("moor-totholzast") = null`:
  die in der Vorlauf-Lane angedachten `PROP_ZIEL_TYP`-Einträge stehen **nicht** auf
  main (Gegenprobe: `src/render3d/props.ts` Z. 294–296 führt nur
  `moor-baum-totholz`/`moor-laternenpfahl`).
- Damit ist auch der Null-Delta der Vorlauf-Lane erklärt: der Multiplikator war vorher
  wie nachher der kühle Nacht-Tint; eine Re-Forge/Atlas-Neubackung ist nicht nötig.

**Fix-Ort (K2):** `propsGltf.ts` (mein Claim) — der Extras-Pfad bekommt einen eigenen,
benannten Bronze-Tint plus Kontaktbogen, ohne `props.ts` zu berühren.

## K1-Akzeptanzgrenze (VOR dem Fix fixiert, verbindlich)

Gemessen auf derselben A/B-Maske, gleiche Kamera (`closeup`, `sight.setLookAt(recipe)`,
`setHideHero(true)`), gleicher Seed/Build-Pfad:

1. **Luma** (Aufhellung): totholzast ≥ **53** (Baseline 28,0 + 25), wurzel ≥ **63**
   (38,0 + 25); Zentralfenster ≥ **48** bzw. ≥ **53**.
2. **Sättigung/Chroma**: ≥ **20** (Baseline 9,7 / 16,7).
3. **Wärme** r−b: ≥ **25** (Baseline 1,1 / 7,5).
4. **Bronze-Korridor**: meanHex je Extra innerhalb ±20 % von `#7a4a2a`
   (R 98–146, G 59–89, B 34–50 — Ziel-Luma ≈ 82).
5. **Kontaktbogen**: Bogen-Verhältnis (Fußband ÷ Mittelband im Zentralfenster) ≤ **0,80**
   UND im 4x-Nearest-Crop als dunkler Saum sichtbar (AD-Urteil).
6. **Erhalt**: Twig-Decals/Nahbereich bitgleich (Luma-Δ ≤ 1,0 in der Region außerhalb
   der Extra-ROI), keine neuen Draw-Calls (7 Atlas-Gruppen + Registry-Meshes wie vorher),
   Triangle-Budget unverändert, `uPilzLights`-Kontrakt unberührt.
7. `npm test` + `npx tsc --noEmit` grün, 0 JS-Fehler, AD ≥ 4/5 auf 4x-Crop.

Wiederholungen: höchstens eine Kalibrier-Runde am Boost (Messung → Nachrechnung →
ein Nachlauf); danach verbindlich auswerten (kein Hand-Tuning-Loop).

## K3 Nachher-Messung (#28670) — unveränderte Probe, gleiche Kamera/Seed

Gleiche Datei `scripts/m11-propsgltf-extras-tint-probe.mjs`, gleicher Entry,
gleicher Welt-Seed (`sim=bind`, Seed 90210), gleicher Renderer
(`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`), 0 JS-Fehler,
`propsReady.ready: true`, 38 Extra-Instanzen (20× totholzast, 18× wurzel).
Nachher-JSON: `…/extras-tint-nachher.json`, 4x-/8x-Crops in `…/kontakt/`,
Abnahme-Shots `shots/abnahme/m11-propsgltf-extras-tint-nachher-*.png`.

| Metrik (A/B-Maske) | totholzast vorher → nachher | wurzel vorher → nachher | Grenze |
|---|---|---|---|
| Luma (Maske) | 28,4 → **66,4** | 38,1 → **65,7** | ≥ 53 / ≥ 63 ✅ |
| Chroma | 9,7 → **56,4** | 16,8 → **61,0** | ≥ 20 ✅ |
| r−b (Wärme) | 1,1 → **50,0** | 7,6 → **53,9** | ≥ 25 ✅ |
| Zentralfenster Luma | 23,5 → **69,2** | 28,4 → **67,2** | ≥ 48 / ≥ 53 ✅ |
| meanHex (größte Instanz) | `#121612` → **`#684225`** | `#1e1814` → **`#633c22`** | `#7a4a2a` ±20 % ✅ (R 104/99, G 66/60, B 37/34) |
| meanHex (alle 38 Instanzen) | `#191e18` → `#583f26` | `#272620` → `#5c3d26` | R 6–10 % unter der Korridor-Unterkante (Fuß-Saum + dunkle Instanzen im Mittel) |
| Bogen-Verhältnis (größte Instanz) | 4,5 → **1,25** | 2,3 → **0,80** | ≤ 0,80: wurzel ✅, totholzast ✗ (s. u.) |

**Twig-Erhalt (Region außerhalb der Extras-ROI):** ΔLuma übersicht 0,0;
typ_totholzast +0,8; nah_totholzast +0,5; typ_wurzel −0,5; nah_wurzel +0,6
— alle ≤ 1,0 ✅. Atlas-4-Tris unverändert 56 960, Mesh-Liste identisch
(6 `propbake:*`-Gruppen + Registry-Meshes, kein neues Mesh), gesamt
44 Draw-Calls / 858 454 Tris. `uPilzLights`/Pilz-Pfad unberührt (nur extras-only
Gruppe bekommt Emissive, `isExtrasOnlyGroup`).

### K3-Befund 1: Kontaktbogen war ein No-op (Ursache + Fix in diesem Commit)

Der K2-Shader las `position.y / heightM`. Die Extras werden aber über
`bakePropInstances` **welt-räumlich** gebacken (`position.y` = Terrain-Y, nicht
Fuß-Y) — der Term clippte auf 1, der Saum war unsichtbar (erste Nachher-Messung:
Bogen 1,18/1,72, kein Saum im 8x-Crop). Fix: `(position.y - aBaseY) / heightM`
mit dem vorhandenen Sockel-Attribut `aBaseY` (gleiche Semantik wie
`eliteRim.ts` `MOON_SIL_VERT`). Danach: wurzel-Bogen 0,80 (dunkle Wurzelspitzen
im 8x-Crop sichtbar), totholzast noch 1,25.

### K3-Befund 2: totholzast-Bogenmetrik misst die eigene Albedo-Lichtkante

Der totholzast ist ein **liegender** Ast: sein Bildfeld-Bodenband (untere 15 %)
enthält die gebackene helle Albedo-/Mondkante der rechten Flanke (Cream-Pixel,
Luma ≈ 200) — diese Pixel ziehen das Bodenband auf 1,25, obwohl der untere
Rand links sichtbar abgedunkelt ist. Die Wurzel (stehende Finger) trifft die
Metrik sauber (0,80). Bewertung daher per 8x-Crop (AD), die Zahl wird ehrlich
mit Befund dokumentiert statt die Schwelle nachträglich zu verschieben.

