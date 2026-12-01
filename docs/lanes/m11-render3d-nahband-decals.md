# Lane m11-render3d-nahband-decals — Boden-Detail-Instanzen im Nahband

Doms Bodendetail-Wunsch (2026-11-29 17:05Z, Punkt 3): „Bodentextur deutlich
detaillierter: Risse, nasse Pfützen, Fußrinnen, Moos-Inseln mit Rand, Wurzeln,
Kiesel, Laub/Halme als Decals" — bearbeitet wird hier NUR der Anteil, der NICHT
in der Bodentextur liegt: die Detail-Instanz-Ebene (`DetailLayer` in
`src/render3d/details.ts`) im Nahband (Sichtfeld ≤ 20 m).

**Tabu (Briefing):** `terrain.ts`, `worldfield.ts`, `props.ts`, `propsGltf.ts`,
`water.ts`, `post.ts`, `lights.ts`, `billboards.ts`, `fx.ts`, `main.ts`,
`public/v2/**` — dieser Job arbeitet ausschließlich in `details.ts` und hängt
sich an den bestehenden Atlas (kein Rebake).

**Karten:** #32914 K0 Inventur · #32915 K1 Kachel-Prüfung · #32916 K2 Einbau ·
#32917 K3 Messung · #32918 K4 Sicht-Abnahme · #32919 K5 Doku.

**Werkzeug:** `scripts/m11-nahband-decals-probe.mjs` (vite-Middleware + echte
Module LightsRig + WorldField + DetailLayer, Kamera-Mathe 1:1 aus `main.ts`,
Festzeit-Frames). Renderer-String wird mitgeschrieben; Belege (JSON/PNG) liegen
außerhalb von git in `~/games/.evidence/m11-render3d-nahband-decals/`.

---

## K0 (#32914) — Inventur: alle Wunsch-Arten sind schon da (verify-first)

Probe `--label before`, 2026-12-01T16:23:55Z, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — **gültig**
(kein SwiftShader), 0 JS-Fehler, Determinismus `same: true`.

Beleg: `~/games/.evidence/m11-render3d-nahband-decals/nahband-decals-before.json`
+ `nahband-decals-before-{game,boden}-{640x360,1280x720}.png` + `…-boden-crop4x.png`.

`DetailLayer.countsByKind` (Welt, 96×96 m, Seed 1234) und
`countDetailsByKindNear` (Radius 20 m um den Spieler-Anker 64/64):

| Art (Wunsch) | Sprite | Welt | Nahband r=20 m | vorhanden? |
|---|---|---:|---:|---|
| Halme / Grasbüschel (`tuft`) | 0 | 3927 | 373 | ja |
| Kiesel (`pebble`) | 1 | 2412 | 228 | ja |
| Laub (`leaf`) | 2 | 1103 | 107 | ja |
| Schilf (`reed`) | 3 | 144 | 0\* | ja (nur Ufer) |
| Lehmklumpen (`clod`, nicht in der Wunschliste) | 5 | 1790 | 173 | ja |
| Pilzlicht (`mushlight`) | 6 | 204 | 18 | ja |
| Knochen (`bone`) | 7 | 1060 | 103 | ja |
| **Torfriss** (`crack`) | 8 | 1177 | **113** | **ja** |
| **nasse Pfütze** (`puddle`) | 9 | 487 | **52** | **ja** |
| **Fußspuren** (`tritte`) | 10 | 1145 | **111** | **ja** |
| **Wasser-Rinne/Lehmfahne** (`rinne`) | 11 | 617 | **63** | **ja** |
| **Moos-Insel mit Rand** (`moss_isle`) | 12 | 315 | **34** | **ja** |
| Moos-Fleck (`moss_fleck`, Rand-Füllung) | 13 | 1662 | **155** | **ja** |
| **freiliegende Wurzel** (`root`) | 14 | 856 | **85** | **ja** |
| Glühwürmchen (`glow`, additiv) | 4 | 15 | – | ja |
| Irrlicht (`wisp`, additiv) | 4 | 150 | – | ja |

\* `reed` liegt an Ufer-Wasserzellen; der Anker-Blickpunkt (64/64) hat keine
Wasserzelle im 20-m-Radius. Weltweit 144 Instanzen — Art vorhanden.

Gesamt 16 899 Instanzen. **Befund:** Die sieben Wunsch-Positionen (Kiesel,
Laub/Halme, Wurzel, Riss, nasse Pfütze, Fußrinnen [Spuren + Rinne], Moos-Insel
mit Rand) sind **alle** bereits als Instanzen vorhanden und im Nahband dicht
(≥ 20 Instanzen je Art im 40×40-m-Fenster; die sparsamste ist `moss_isle` mit
34). Ursache: die Lane `m11-world-boden-detail` K2/K3 hat die Decal-Rezepte
(Sprite 8–14) bereits in `assets/world/detail-set.ts` angelegt; `DetailLayer`
platziert die komplette `MOOR_DETAILS`-Liste.

`detailInventory()` scannt das ganze 96×96-m-Feld — nur für Init/Probe gedacht,
nie im Frame-Pfad (der Konstruktor ruft es einmal).

Nur der Probe-Zähler war blind: `KIND_BY_SPRITE` kannte die Indizes 8–14 nicht
und zählte sie als `sprite8`…`sprite14`. Diese Lane ergänzt die Namen
(beobachtend, kein Renderpfad) und exportiert `countDetailsByKindNear` /
`detailInventory` als reine Inventur-Funktionen.

**Auftrag für K1/K2 damit:** keine fehlende Art → kein Einbau. Bereits
vorhandene Arten werden laut Briefing NICHT angefasst.

---

## K1 (#32915) — Kachel-/Material-Prüfung: alle Wunsch-Arten sind gebunden

Kein Rebake, keine Änderung an `public/v2/**` — nur Lesen der Bindung:

- **Atlas:** `src/worldgen/preview/textures.ts` — `SPRITE_CELL = 128` (128
  Texel/m, Z. 217), `SPRITE_COUNT = 15` (Z. 218), Breite `128 × 15` (Z. 228).
- **Kacheln (gezeichnet, je 128² Zelle):**
  `crack` = Sprite 8 (`paintCrack`, Z. 470: ink-Tiefenkern + emberShadow-Flanke
  + 1-px-Kantensaum), `puddle` = 9 (`paintPuddle`, Z. 504: überlagerte
  Ellipsen mit Rauschkante + Mondglanz), `tritte` = 10 (`paintTrails`, Z. 540),
  `rinne` = 11 (`paintRinne`, Z. 560), `moss_isle` = 12 (`paintMossIsle`,
  Z. 635 → `paintMossBlob` mit dunklem Rand), `moss_fleck` = 13 (Z. 640),
  `root` = 14 (`paintRoot`, Z. 647: emberDark-Körper + Seitenwurzeln).
- **UV-Bindung:** `DETAIL_VERT` (`src/render3d/details.ts`, Z. 636)
  `vUv.x = (iMeta.y + cx + 0.5) / 15` — Sprite-Index wählt die Zelle, `iMeta.y`
  kommt aus `DetailInstance.sprite` (`buildDetailData`).
- **Größen/Gates:** `assets/world/detail-set.ts` (nicht in dieser Lane
  geändert) — Riss 1,7×0,6 m, Pfütze 1,1×0,8, Spuren 1,0×0,4, Rinne 1,8×0,5,
  Moos-Insel 1,6×1,4, Moos-Fleck 0,8×0,7, Wurzel 1,3×0,4; flache Groß-Decals
  mit `maxSlopeM`-Gate gegen Clipping auf Hängern.

**Ergebnis:** Für keine Wunsch-Art fehlt eine Kachel — es gibt nichts
nachzubacken und keine Art zurückzustellen. Der Resthebel „Atlas-Kachel nötig"
greift nicht.

---

## K2 (#32916) — Einbau: keine fehlende Art, kein Render-Eingriff

K0 hat gezeigt, dass alle Wunsch-Arten schon als Instanzen laufen; K1, dass
jede ihre Atlas-Kachel hat. Damit ist der Einbau-Teil des Briefings
**gegenstandslos** — es wird keine Art ergänzt und keine bestehende Art
angefasst (Briefing: „bereits vorhandene Arten mit Dichte belegen und NICHT
anfassen").

Was diese Lane stattdessen liefert, ist der **Vertrag** für die Ebene
(`tests/render3d-nahband-decals.test.ts`, 4/4 grün):

1. Dichte-Tabelle je Art im Nahband (Korridor-Minima; Ist-Werte im Testkopf),
2. Arten-Abdeckung: kein `sprite<N>`-Fallback, alle sieben Wunsch-Arten > 0,
3. Seed-Determinismus: `detailInventory()` zweimal ⇒ strukturell identisch
   (Position, Skala, Rotation, Reihenfolge),
4. Nahband-Zähler ist rein/monoton.

**Budget +0 Draw-Calls (strukturell, nicht nur gemessen):** alle flachen
Decals (Sprite 8–14) und die bisherigen flachen Arten (Kiesel, Laub, Klumpen,
Knochen) landen in EINEM instanzierten Mesh — `DetailLayer` baut genau zwei
Detail-Meshes (`buildDetailMesh(flat)` und `(upright)`, `details.ts` Z. 1247 f.),
die Art wird nur über `iMeta.y` (Sprite-Index) im selben Draw gewählt. Eine
zusätzliche flache Art kostet also 0 Draw-Calls; in dieser Lane wurde ohnehin
keine hinzugefügt. Messung: 9 Calls/Frame bei 640×360 **und** 1280×720
(`nahband-decals-{before,after}.json`).

---

## K3 (#32917) — Messung: Render-neutral, Budget-Tore gehalten

Probe-Läufe `--label before` (16:23:55Z) und `--label after` (16:36Z), beide
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
0 JS-Fehler, `pass: true`.

| Größe | before | after | Tor |
|---|---:|---:|---|
| Draw-Calls/Frame 640×360 | 9 | 9 | **+0** ✔ |
| Draw-Calls/Frame 1280×720 | 9 | 9 | **+0** ✔ |
| Dreiecke/Frame | 77 844 | 77 844 | unverändert ✔ |
| JS-Frame-Zeit p95 640×360 | 0,30 ms | 0,30 ms | ≤ +0,3 ms ✔ |
| JS-Frame-Zeit p95 1280×720 | 0,10 ms | 0,20 ms | ≤ +0,3 ms ✔ (Timer-Granularität 0,1 ms) |

Hinweis zur p95-Messung: sie ist host-lastabhängig (`gl.finish()` misst die
GPU-Abarbeitung mit). Ein späterer Einzellauf unter paralleler Fremdlast ergab
2,1 ms (640) / 1,6 ms (1280) bei **bitgleichem** Bild — deshalb gilt das Tor für
das Vorher/Nachher-Paar derselben Sitzung (0,30 → 0,30 / 0,10 → 0,20); die
Aussage „+0" stützt sich auf die Render-Neutralität (5/5 Bilder sha256-gleich,
Dreiecke identisch), nicht auf eine Einzelzahl. Varianten-Beleg:
`nahband-decals-final.json`.
| countsByKind / Nahband | – | identisch | ✔ |
| PNG-Standbilder (5 Dateien) | – | **5/5 sha256-gleich** | Render-neutral ✔ |
| neue Arten im Nahband sichtbar | – | – | entfällt: keine neue Art (K0) |

Die „after"-Läufe dienen als Render-Neutralitäts-Beleg für die K0-Helfer
(`KIND_BY_SPRITE` 8–14, `detailInventory`, `countDetailsByKindNear`): alle
Standbilder sind bitgleich, Zähler und Budget unverändert.

Belege: `~/games/.evidence/m11-render3d-nahband-decals/nahband-decals-{before,after,nachher}.json`
+ PNGs; `realscene/boden-detail-probe-lane.json` (echte Szene inkl. Post,
`frameTimeMsMedian 16,7` / `fpsMedian 59,9`, 4 Kameras, 0 Fehler).

### Zusatzbefund (Attribution „Sprenkel"-Wirkung)

Dieselbe Nahband-Ansicht mit **ausgeblendeter aufrechter Detail-Ebene**
(Büschel/Schilf, `uFlat = 0`) unterscheidet sich nur in **1 380 von 230 400
Pixeln (0,6 %)** — der dunkle Stempel-Teppich im Nahband ist also NICHT das
Gras, sondern die **flache Decal-Ebene selbst**: ~11 000 flache Instanzen
(crack 1177, tritte 1145, moss_fleck 1662, clod 1790, pebble 2412, leaf 1103,
root 856, rinne 617, moss_isle 315) auf 96×96 m ≈ **1,2 Stempel/m²**, alle
dunkel auf dunklem Grund, jede Art mit EINER Atlas-Silhouette. Beleg:
`shots/abnahme/m11-nahband-decals-decal-ohne-tuft.png` +
`~/games/.evidence/…/nahband-decals-nachher-boden-ohne-tuft-640x360.png`
(compare AE = 1380 px).

---

## K4 (#32918) — Sicht-Abnahme: **FAIL 2/5** (art-director, 1 Runde)

Grundlage: 4x-Nahband-Crop, Spiel-Kamera 640×360/1280×720, Realszene mit Post
(`shots/abnahme/m11-nahband-decals-*.png`) + ZIELBILD; Messung mit
`scene-review-vs-target`. Der AD hat den **Ist-Stand** beurteilt (diese Lane
ändert nichts am Rendering).

| Kriterium | Note | Befund des AD |
|---|---:|---|
| mehr Struktur im Nahband | 2 | „Viele Instanzen, aber keine lesbare Form" — weder Riss, Pfütze, Tritt, Moos-Insel mit Rand noch Kiesel/Laub unterscheidbar |
| keine „Sprenkel"-Wirkung | 1 | dichtes, nahezu regelmäßiges Raster identischer schwarzer Haken-Silhouetten (~0,5 m, ~2 m Abstand), „Tapeten-Look"; identisch im Kontrollbild ohne Gras-Ebene |
| keine harten Rechteck-Kanten | 2 | Decals sind flache alpha-getestete Silhouetten mit 1–2-px-Treppstufen (128 T/m gegen 32-T/m-Welt), keine 1-px-Kontur |
| Palette aus dem Bestand | 2 | Füllung ~#0B0A09, bleibt auch im Laternenkreis schwarz (kein Moosgrün PAL[28–30], kein EmberBrown) |
| **Gesamt** | **2/5** | „Detail-Menge ist da, Detail-Lesbarkeit nicht" |

Messwerte des AD: 640er-Shot 58 % aller Pixel = EIN Ton (#100E0A); Realszene
Boden #2C312B/#3A433A = 43 % der Fläche, Decals durchgehend #0B0A09.

**Muss-Fixes des AD (in dieser Lane bewusst nicht umgesetzt):**

1. `src/render3d/details.ts` `DETAIL_FRAG` (Z. 640 ff.): **keine Lichtantwort** —
   der Fragment-Shader mischt nur Atlas-Farbe + Mist + Fog, es gibt keinen
   Laternen-/Mond-Term. Verifiziert (Shader gelesen): Decals bleiben deshalb im
   beleuchteten Laternenkreis schwarze Löcher. Fix braucht einen neuen Uniform
   (Laternen-/Mond-Term) und betrifft ALLE Detail-Sprites (Knochen, Kiesel,
   Gras) → eigene Karte mit eigener AD-Runde.
2. Raster-Ursache: `placeDetails`-Jitter-Gitter (`cellSize = √(1024/density)`):
   clod 200 → 2,26 m, moss_fleck 180 → 2,39 m, pebble 260 → 1,98 m — drei
   Layer auf ~2-m-Raster = sichtbares Gitter. Layer versetzen/Blue-Noise.
3. `assets/world/detail-set.ts`: 1 Silhouette je Typ → 5–6 Varianten je Decal;
   `detail_clod` `scaleJitter` [0,6;1,5] zu eng.
4. `SPRITE_CELL = 128` (128 T/m) gegen 32 T/m Welt: Decal-Pixel 4× feiner als
   der Rest → auf 32-px-Raster quantisieren, 1-px-Kontur statt Vollflächen-Schwarz.

**Konsequenz:** Doms Wunsch ist inhaltlich erfüllt (alle Arten da), visuell
aber **nicht** — der AD-FAIL ist der Beleg dafür, dass hier kein
„fehlende Arten"-Problem vorliegt, sondern ein Dichte-/Licht-/Varianz-Problem
der bestehenden Rezepte in fremden Claims. Karte → `blocked`, Folgekarte
#32920, Bedarf in `.dispatch/requests.md`.

## Resthebel (nicht in dieser Lane lösbar, belegt)

1. **Dichte/Kontrast der flachen Decal-Rezepte** (`assets/world/detail-set.ts`,
   fremder Claim — Bedarf in `/home/ai/games/.dispatch/requests.md` 16:45Z,
   Board #32920): ~11 000 flache Instanzen auf 96×96 m sind ~1,2 Stempel/m².
   Jede Art hat genau EINE Atlas-Silhouette (nur Rotation/Skalierung variieren),
   alle Töne sind dunkel (ink/emberShadow/emberDark/mossDark) und liegen bei
   Nacht auf dunklem Grund. Ergebnis: der Boden liest als Stempel-Teppich, die
   gemeinten Strukturen (Riss, Pfütze, Rinne, Moos-Insel, Wurzel) gehen darin
   unter. Hebel: `densityPerChunk`/`sizeM`/`scaleJitter` je Rezept staffeln
   (z. B. `detail_moss_fleck` 180 → deutlich weniger, `detail_crack` größer),
   und/oder 2–3 Silhouetten-Varianten je Art.
2. **Nacht-Lesbarkeit der Decals** (Licht/Post: `lights.ts`, `post.ts` — beide
   tabu): außerhalb des Laternenkreises bleibt von den Decal-Tönen fast nichts
   übrig (Vergleich ZIELBILD: dort trägt Mondlicht den Boden). Ein
   Minimal-Hemmfaktor aus Mondlicht auf dem Boden würde die vorhandenen
   Silhouetten lesbar machen, ohne neue Assets.
3. **Instanz-Diversität statt neuer Arten:** die Wunschliste ist inhaltlich
   erfüllt; was fehlt, ist Varianz. Prozedurale Varianten (z. B. 2–3
   Hash-Varianten je Kachel-UV) wären ein `details.ts`-Thema für eine eigene
   Karte, wurden hier aber bewusst NICHT gebaut (kein Auftrag, keine
   AD-Freigabe, Risiko Kachel-Muster).

## Belege

- Probe/JSON/PNG: `~/games/.evidence/m11-render3d-nahband-decals/`
  (`nahband-decals-before.json`, `…-after.json`, `…-nachher.json`,
  `nahband-decals-*-{game,boden}-{640,1280}.png`, `…-boden-crop4x.png`,
  `…-boden-ohne-tuft-640x360.png`; Attribution `compare -metric AE` = 1380 px).
- Echte Szene inkl. Post: `~/games/.evidence/m11-render3d-nahband-decals/realscene/`
  (`boden-detail-probe-lane.json`: frameTimeMsMedian 16,7, fpsMedian 59,9,
  4 Kameras, 0 Fehler).
- Abnahme-Bilder in git: `shots/abnahme/m11-nahband-decals-{game-640x360,
  game-1280x720,nahband-crop4x,decal-ohne-tuft,realszene-cam1}.png`.
- Test: `tests/render3d-nahband-decals.test.ts` (4/4), `npx tsc --noEmit` rc=0,
  `npm run build` rc=0, `npm test` 5718/5718 grün.

---

## Abschluss

**Ergebnis:** Doms Punkt 3 (Decal-Teil) ist auf der Instanz-Ebene **inhaltlich
schon erfüllt** — alle sieben Wunsch-Arten laufen als Instanzen, im Nahband
dicht belegt. Diese Lane hat deshalb keine Art eingebaut und keine bestehende
angefasst; sie liefert stattdessen Inventar, Kachel-Nachweis, Mess-Beleg,
Guard-Test und die belegte Ursache, warum der Boden trotzdem nicht „detailliert"
liest: die flache Decal-Ebene ist unbeleuchtet (kein Lichtterm im
`DETAIL_FRAG`) und mit ~1,2 Stempeln/m² auf einem ~2-m-Gitter zu dicht und zu
gleichförmig.

**Geändert (nur `details.ts`, beobachtend):** `KIND_BY_SPRITE` 8–14,
`NEARBAND_R`, `countDetailsByKindNear`, `detailInventory` (+ Konstruktor nutzt
`detailInventory()` als eine Quelle). Render-Neutralität belegt: 5/5 Standbilder
sha256-gleich, Draw-Calls 9 → 9, Dreiecke 77 844 → 77 844.

**Tore:** `npx tsc --noEmit` rc=0 · `npm run build` rc=0 · `npm test`
5718/5718 (541 Dateien) grün · 0 JS-Fehler in allen Probe-Läufen · Renderer
durchgehend `Mesa Intel (RPL-S)` (kein SwiftShader) · Draw-Calls +0 · p95
+0,00/+0,10 ms ≤ +0,3 ms.

**Offen / Folge:** #32920 (Dichte/Varianz/Lichtantwort) — Claim auf
`assets/world/detail-set.ts` nötig, in `.dispatch/requests.md` 16:45Z gemeldet.
