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

## K4 AD-Abnahme (#28671)

### Runde 1 — FAIL 3/5 (art-director, 03:5xZ)

Befunde: Lesbarkeit/Korridor/Twig/Draws **ok**; aber (a) 97,9 %/93,1 % der
Objektpixel in *einem* 10-Luma-Bucket → flächiger Emissive-Glow statt Holz
(„selbstleuchtender brauner Aufkleber"), (b) am liegenden totholzast **kein**
Kontaktbogen (unterste 4 Zeilen Δ ≤ 1,2 Luma), (c) die typ-Shots lagen im
Laternenpool und belegten „lesbar im Schatten" nicht.

### Runde 1 → Fix (Commit 602f014d)

1. **Material-Zeichnung:** Emissive multiplikativ moduliert mit
   Atlas-Albedo (`diffuseColor`-Luma / 0,035 ≈ Kachelmittel, Floor 0,82) und
   Oben-Licht (`normal.y`, Floor 0,62); Intensität 1,15 → 1,55 kompensiert den
   Mittelwert (1,55 × ≈0,74 ≈ 1,15). Messung: p10/p90-Spreizung
   **63,3/92,6 = 29,3 Luma** (totholzast, gültig); die im selben Lauf notierten
   Wurzel-Werte 33,9/100,4 sind laut AD-Runde 2 **ungültig** (Maske defekt,
   Boden statt Wurzel) — Wurzel-Spreizung nur qualitativ aus dem Crop.
   K3 hatte ~6 Luma Spreizung → jetzt 3+ lesbare Stufen.
2. **Kontaktbogen:** `heightM` 0,07 → 0,14, `factor` 0,30 — und der Bogen dämpft
   jetzt zusätzlich die **lit Albedo** (`diffuseFloor` 0,42), weil die gebackene
   Cream-Lichtkante am reinen Emissive-Saum vorbeiging. 8x-Crop: unterste
   4 Zeilen der Wurzel ≈ 55 Luma gegen Mittelband ≈ 69 (Verhältnis 0,80),
   totholzast 4-Zeilen-Band 0,60–0,71 Luma-Verhältnis (2–4 px dunkler Saum).
3. **Schatten-Beleg:** je Extra die Instanz mit dem größten Abstand zu allen
   `moor-laternenpfahl`-Instanzen (> 20 m), Pose dorthin, ein Frame warten
   (Pose → `sim.player`), dann `setLookAt` → nächste Instanz = dieses Exemplar.
   Neue Shots `shots/abnahme/m11-propsgltf-extras-tint-nachher-schatten-*.png`
   (kein Laternenpool im Bild, Bronze bleibt lesbar).
4. **Probe-Härtung:** `p10/p90` + `bow4` (unterste 4 Zeilen ÷ Mittelband) im
   JSON, spread-freie Min/Max (V8-Stack-Limit bei >65k Maskenpixeln),
   Draw-Calls über `__lf3d.info` (K1 hatte `null`).

### Runde 2 — FAIL 3,5/5 (art-director, 05:0xZ), Karte #28671 blockiert

Die drei Kernfragen sind mit **JA** beantwortet (mit eigener, laufstabiler
spaltenweiser Messung, unabhängig von der A/B-Maske):

| Größe | K3 | K4-Runde 2 |
|---|---|---|
| Körper-Spreizung totholzast p10/p50/p90 (typ) | 67/69/73 | **67/78/85** |
| Schatten-Instanz totholzast | – | **67/79/87** (3 Stufen) |
| Saum (unterste 4 Zeilen ÷ Mittelband) | 0,95/0,86 | **0,77/0,71** (Ziel ≤ 0,80) |
| Saum im Schatten-Shot (totholzast) | – | **0,64** |
| Objekt vs. Boden im Schatten-Shot | gleich (schwarz) | Objekt 79 gegen Boden 108, r−b ≈ 50 |

Offen (der Grund für die 4): **Highlight-Clipping**. Die Wurzel-Instanz im
Schatten-Shot hat p10/p50/p90 = 76/100/**217**, 33,4 % der Objektfläche ≥ 150
Luma (elfenbeinweiße Marmorierung ≈ „Marmorstumpf/Cookie", nicht Bronze-Holz).
Ursache: der lineare Albedo-Faktor × 1,55 clippt die gebackenen Cream-Kanten,
während der Mittelwert im Korridor bleibt (mean #6e4933 ✅, aber bimodal).

**Ungültige Zahlen (AD-Befund, nicht verwenden):** die Wurzel-Isolationsmaske
des letzten Laufs ist defekt („object" 427 504 px = 46 % des Bildes, bbox
0..954 × 30..719) — die früher notierten Wurzel-Werte 33,9/100,4 (66 Luma),
bow4 1,37 und mean #6e4933 aus dem Lauf sind **Boden, nicht Wurzel**.
Gültig bleiben: totholzast-Werte, Wurzel-mean aus Runde 2 vor dem
Masken-Ausreißer, Übersicht-Twig-Δ 0,2, sowie die AD-Spaltenmessung oben.

### Offene Restkorrekturen (für Folge-Job, 1 Lauf, kein Re-Forge)

1. **Highlight-Clamp:** Modulationsfaktor deckeln statt linear
   (`clamp(albedo/mean, 0.45, 1.25)` oder Cream via
   `smoothstep(120,200,albedoLuma)` komprimieren), `EXTRA_BRONZE_EMISSIVE_INTENSITY`
   1,55 → ≈ 1,25. Ziel: kein Objektpixel > 150 Luma (aktuell 33 % ≥ 150,
   p90 217), Bronze-p90 ≤ 120, meanHex weiter ±20 % um #7a4a2a. Danach
   derselbe Schatten-Shot + 8x-Crop.
2. **Maske härten:** Isolations-Insel auf Plausibilität prüfen (≤ 4 % Frame,
   bbox-Δ ≤ 2 px über 2 Läufe), sonst Lauf als ungültig markieren; keine Zahl
   in die Karte schreiben.
3. **Typ-Framing Wurzel:** der Typ-Shot zeigt ~60 % der Wurzel hinter dem
   Laternenpfahl — Abnahme-Shot mit unverdeckter Instanz (setHideHero +
   Instanzwahl wie im Schatten-Shot).

Die Änderungen aus Runde 1–2 bleiben im Branch (belegt besser: 3 Stufen,
Saum an beiden Extras, Schatten-Beleg); der Rest ist EIN begrenzter Hebel im
selben Shader, kein Re-Forge, keine neuen Draw-Calls.

### Mess-Streuung (ehrlich, 2 Läufe identischer Build)

Die A/B-Maske ist **nicht** lauf-stabil: Laternen-Flackern verschiebt die
Twig-Region um ±7 Luma, und die „größte Insel" wechselt zwischen Läufen.
Beleg (gleicher Build, 2 Läufe): bow4 0,60/0,86 vs 0,71/1,37; Twig
typ_totholzast 85,1 vs 91,7. Deshalb: Bogen und Twig-Erhalt werden **im
8x-Crop bzw. am Übersichts-Shot** entschieden (Übersicht-Luma 37,0 → 37,2,
Δ0,2), die Zahlen nur als Bereich dokumentiert. Die Extras-Materialien sind
die einzigen geänderten Materialien; die Mesh-Liste (26 Meshes, 6 Bake-Gruppen)
und Atlas-4-Tris (56 960) sind unverändert, Calls 44–48 je Frame je nach
Live-Szene.



## Lane-Stand (Ende Versuch 1)

- **#28668 K1 (Vorher-Probe/Baseline): done** — Commit 2ff58137/852ed729.
- **#28669 K2 (Bronze-Fix + Bogen): done** — Commits bd7854c8/dbe223e4, in
  Runde 2 um die AD-Hebel erweitert (602f014d).
- **#28670 K3 (Nachher): done** — Commit 8f772147.
- **#28671 K4 (AD): BLOCKED** — AD-Runde 1 FAIL 3/5, Runde 2 FAIL 3,5/5.
  Ein offener Hebel: Highlight-Clamp im selben Shader (Restkorrekturen 1–3
  oben). Kein Re-Forge, keine neuen Draw-Calls, Probe/Shots liegen vor.
- **Kein `.lane-done`**: die Abnahme ist nicht ≥ 4/5; ein `.lane-done` würde
  dem Scheduler eine abgenommene Lane melden. Der Branch ist commit-fest und
  mergebar (tsc rc=0, 5050/5050 Tests, 0 JS-Fehler), die fehlende Arbeit ist
  EINE begrenzte Karte (Highlight-Clamp + Maske härten + Wurzel-Framing).
