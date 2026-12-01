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
