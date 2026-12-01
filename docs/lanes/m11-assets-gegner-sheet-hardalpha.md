# Lane m11-assets-gegner-sheet-hardalpha

Ziel: belegte Wurzel der weichen Gegner-Raender. Der Renderer-Sampler ist hart (Nearest, keine Mipmaps);
weich ist der **Sheet-Quellstand**: `public/v2/enemies/*/atlas.png` trug 3,9-5,1 % halbtransparente Texel
oberhalb der Renderer-Schwelle (banshee 5792, skeleton 6785 von je ~147k), die Kantenfarben liegen bei
0,60 des naechsten opaken Nachbarn (dunkler Saum), und 96-px-Zellen werden mit ~50 Bild-px gezeigt
(Minifikation 1,9x). Harte Pixelkante gibt es nur mit Binaer-Alpha + Palettisierung im Sheet.

Typen (Claim des Disponenten): banshee, skeleton, scarecrow, bogzombie, cultist, harpy, imp, golem.
Nicht angefasst: die 22 anderen Typ-Dirs, `public/v2/enemies/atlas-combined.*`, `src/render3d/**` (nur
gelesen), GAME.md.

## Akzeptanzgrenzen (VOR der Messung festgeschrieben, 01.12.)

| Kriterium | Grenze | Messung |
|---|---|---|
| Halbtransparente Texel (0 < a < 255) je Atlas | **0** in allen 8 Zellrastern | K1 / K2+K4 |
| Distinkte Toene je Zelle | **<= 8** | K2, K4 |
| Zellraster | 96 px, cols/rows wie `sheet.json`, Masse 384x384 | K2, K4 |
| Determinismus | 2. `--apply` bitgleich, zusaetzlich idempotent | K2, K4 |
| Sichtbar-Hoehe (`contentFillForType`) | Delta **<= +-2,2 %** | K3, K4 |
| Renderer-Bindung | 8/8 laden, **0 404**, **0 JS-Fehler** | K3 |
| Art-Director | **>= 4/5** auf Kontaktbogen 2x/4x; cultist + bogzombie 1-px-Kontur | K5: **PASS 4/5** |
| Technik | `tsc` rc=0, `build` rc=0, volle Suite gruen | K5 |

### AD-R2: Grenze vor dem zweiten Messlauf (Supervisor, 01.12. 13:2xZ)

AD-R1 urteilte **3/5 FAIL** (Tonstufe): Golem-Moos/Glut-Augen komplett weg, Luma-Spanne
Bogzombie 134 -> 109 / Golem 97 -> 82, 1-px-Kontur Cultist 53 % -> 9 % / Bogzombie 63 % -> 23 %,
Skeleton 81 isolierte Pixel. Fuer die naechste Fassung gilt dieselbe Grenze (**AD >= 4/5**) auf
`shots/abnahme/m11-sheet-hardalpha-paar-4x.png` + `-nachher-2x.png`, geprueft mit EINEM Messlauf
(`--apply --write` + `--contacts`). Kein Ad-hoc-Skript: alle Messungen laufen ueber
`scripts/m11-sheet-hardalpha.mjs`.

**Ergebnis R2: PASS 4/5** (Details im Abschnitt „AD-R2-Urteil“). R1 hatte 3/5.

## Karten

- #31042 K1 VORHER-Messung · #31043 K2 Umrechnung · #31044 K3 Renderer-Probe ·
  #31045 K4 Vertragstest · #31046 K5 Abnahme · #31047 (backlog) ASTC-Atlas-Rebake

## K1 VORHER-Messung (#31042)

`node scripts/m11-sheet-hardalpha.mjs --measure --tag vorher` (~1,4 s, kein flock — reine Pixelarbeit).
Belege: `~/games/.evidence/m11-assets-gegner-sheet-hardalpha/vorher-messung.json`,
`kontakt-vorher-2x.png`, `vorher-<typ>-2x.png`. (Der Lauf hat einen Ueberschreibschutz: auf schon
gehaerteten Sheets bricht er mit Exit 1 ab.)

Definitionen (so auch im JSON):
- **partial** = Texel mit `0 < a < 255`; **mid ≥128** = `128 <= a < 255` — genau die Texel, die der
  Renderer mit `alphaTest` (a > 127) zeichnet. **Das ist die Briefing-Zahl** (banshee 5792, skeleton 6785 ✔).
- **low <128** = `0 < a < 128` — wird bei der Binarisierung verworfen.
- **premult** = Mittel von `luma(rgb*255/a) / luma(naechster voll opaker Nachbar, r<=4 px)`; 1,0 = RGB ist
  Vollfarbe, < 1 = dunkler Saum.
- **Toene/Zelle** = distinkte RGB unter `a >= 128` je 96-px-Zelle; **fill** = Alpha-BBox-Hoehe/Zelle bei
  Schwelle `>127` (identisch zu `measureCellContent` in `src/render3d/billboards.ts`).

| Typ | Masse | Datei | partial (0<a<255) | mid ≥128 | low <128 | premult | Toene/Zelle max / mean | fill |
|---|---|---|---|---|---|---|---|---|
| banshee | 384x384 | 108.9 KB | 11980 (8.12 %) | 5792 (3.93 %) | 6188 | 0.603 | 1932 / 1430.5 | 0.875 |
| skeleton | 384x384 | 92.8 KB | 13311 (9.03 %) | 6785 (4.60 %) | 6526 | 0.632 | 1215 / 991 | 0.84375 |
| scarecrow | 384x384 | 133.2 KB | 13918 (9.44 %) | 6915 (4.69 %) | 7003 | 0.621 | 2482 / 1748.6 | 0.864583 |
| bogzombie | 384x384 | 126.5 KB | 13640 (9.25 %) | 6682 (4.53 %) | 6958 | 0.632 | 2144 / 1619.4 | 0.864583 |
| cultist | 384x384 | 125.3 KB | 12600 (8.54 %) | 6154 (4.17 %) | 6446 | 0.618 | 2165 / 1595.4 | 0.854167 |
| harpy | 384x384 | 121.0 KB | 13523 (9.17 %) | 6661 (4.52 %) | 6862 | 0.598 | 2014 / 1630.6 | 0.875 |
| imp | 384x384 | 142.2 KB | 14940 (10.13 %) | 7548 (5.12 %) | 7392 | 0.603 | 2357 / 1978.6 | 0.875 |
| golem | 384x384 | 147.4 KB | 13592 (9.22 %) | 6802 (4.61 %) | 6790 | 0.619 | 2535 / 2035.2 | 0.864583 |

Befunde: (1) Raster in Ordnung, kein Zellversatz. (2) 8,1-10,1 % Teil-Alpha, davon 3,9-5,1 % ueber der
Renderer-Schwelle (sichtbarer Saum) und 4,2-5,0 % darunter (wird verworfen). (3) Kein sauberes Premultiply,
aber verdunkelte Kante (0,60; 56 % der Kantentexel > 15 % dunkler) -> dunkle Saeume ohne Ent-Premultiply.
(4) 991-2035 Farben je Zelle (Resampling-Rauschen). (5) Binarisierung bei 128 verliert ~7-10 % der
1-px-Kontur (`contour.cellMinKeep` 0,90-0,93) — genau die Grenze, an der AD die Lesbarkeit prueft.
(6) `fill` 0,844-0,875 ist die Basis der Hoehenmessung.

## K2 Umrechnung (#31043, Fassung nach AD-R1)

`node scripts/m11-sheet-hardalpha.mjs --apply --write`

1. **Ent-Premultiply nur wo noetig**: fuer `0 < a < 255` wird `rgb * 255/a` geklemmt — ABER nur, wenn die
   rohe Farbe nicht schon deutlich dunkler als der naechste opake Nachbar ist (< 0,85x Luma). Sonst ist sie
   eine ECHTE dunkle Kante (K1-Messung) und bleibt dunkel. (R1 hellte alle Kanten auf und loeschte damit die
   1-px-Kontur.)
2. **Binaer-Alpha**: `a >= 128 -> 255`, sonst 0; RGB der verworfenen Texel wird 0 (kein Farb-Bleed).
   Sattelfall: 118 Texel liegen exakt auf `a = 127` (von 54 165 Teil-Alpha-Texeln < 128) -> sie fallen auf 0,
   weil der Shader `a > 127` testet.
3. **Palette je TYP** (max. 8 Toene fuer alle 16 Zellen): Bins 5 bit/Kanal gegen Farb-Fragmentierung,
   Gewicht `sqrt(Texelzahl)`, Init gewichteter Mittelwert + Farthest-Point, 8 Lloyd-Runden; Anker p3/p97
   (reale Farben) fuer die Spanne; **Chroma-Abdeckung**: je Farbton-Gruppe (>= 5 % der opaken Texel,
   Saettigung >= 0,22) muss ein Ton im Sektor (+-25°, >= 80 % Gruppensaettigung) existieren, sonst ersetzt
   der gesaettigtste Ton der Gruppe den am wenigsten benutzten Slot (Anker geschuetzt). Ergebnis Golem:
   Palette enthaelt wieder `#b2d481` (Moos/Glut) und `#7c9562`.
4. **1-px-Kontur-Pass** (GAME.md "1-px-Lichtkante oben-links"): Silhouetten-Texel mit leerem Nachbarn nur
   rechts/unten -> dunkelster Ton, nur oben-links -> hellster; Ecken unveraendert, Alpha unberuehrt,
   kein Zusatzton. Der Pass ist NICHT spiegel-symmetrisch, deshalb wird Zeile 3 des Sheets danach
   explizit als horizontales Spiegelbild von Zeile 1 geschrieben (Spiegel-Vertrag, gepinnt in
   `tests/render3d-zellframing-import.test.ts` + `-rest-a/-rest-b`; ohne das waren 8 Faelle rot).
5. **Invarianten**: Zellraster/Reihenfolge/Posenzahl aus `sheet.json` unveraendert, `sheet.json` nie
   geschrieben, deterministisch und idempotent (bei <= 8 vorhandenen Farben wird die Palette unveraendert
   uebernommen).

Ehrliche Nebenwirkung: 8 Toene glaetten die eingebackene Mikro-Schattierung. Identitaetsfarben
(Golem-Moos, Cultist-Purpur, Imp-Orange, Banshee-Gruen) sind ueber die Chroma-Abdeckung gesichert.

**Off-Palette (Befund, entschieden):** die Toene stammen aus der Vorlage (je Sheet **8** Toene, Union
aller 8 Sheets 64), 0 davon in `src/palette.ts`. `GAME.md` pinnt die 32 Palettenfarben fuer v1-Art; ein Snap auf `PAL` wuerde
die Figurenfarben verschieben. Bleibt so (kein Rueckschritt: vorher 1000-2500 Toene je Zelle).

## Vorher/Nachher

| Typ | Datei | partial (0<a<255) | Toene/Zelle (max) | fill (Schwelle >127) |
|---|---|---|---|---|
| banshee | 108.9 KB -> 11.43 KB | 11980 -> **0** | 1932 -> **8** | 0.875 -> 0.875 |
| skeleton | 92.8 KB -> 14.58 KB | 13311 -> **0** | 1215 -> **8** | 0.84375 -> 0.84375 |
| scarecrow | 133.2 KB -> 16.5 KB | 13918 -> **0** | 2482 -> **8** | 0.864583 -> 0.864583 |
| bogzombie | 126.5 KB -> 16.15 KB | 13640 -> **0** | 2144 -> **8** | 0.864583 -> 0.864583 |
| cultist | 125.3 KB -> 14.45 KB | 12600 -> **0** | 2165 -> **8** | 0.854167 -> 0.854167 |
| harpy | 121.0 KB -> 16.86 KB | 13523 -> **0** | 2014 -> **8** | 0.875 -> 0.875 |
| imp | 142.2 KB -> 18.03 KB | 14940 -> **0** | 2357 -> **8** | 0.875 -> 0.875 |
| golem | 147.4 KB -> 17.46 KB | 13592 -> **0** | 2535 -> **8** | 0.864583 -> 0.864583 |

Gesamt **997 KB -> 125 KB**. Raster 384x384/4x4x96 unveraendert, `sheet.json` unangetastet, Dateinamen gleich.
Belege: `~/games/.evidence/m11-assets-gegner-sheet-hardalpha/{apply-write.json,nachher-messung.json,
kontakt-paar-4x.png,nachher-<typ>-2x.png}`.

## K3 Renderer-Bindung + Sichtbar-Hoehe (#31044, nur lesen)

`node scripts/m11-sheet-hardalpha.mjs --ingame` baut einen Mini-Entry (BillboardLayer + TerrainRing +
LightsRig + PostPipeline), setzt je 1 Figur pro Typ, wartet auf `sheetsReady` und liest die Probe-Hooks.
Belege: `ingame.json`, `ingame-szene.png`, `ingame-atlas.png`, `ingame-default-astc.json` ·
Szene in git: `shots/abnahme/m11-sheet-hardalpha-renderer-8typen.png`.

| Kriterium | Ist |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader |
| `sheetsReady` / `atlas.status.real` | true / **8/8** (fallback leer) |
| Requests `/v2/enemies/<id>/atlas.png` | 16x 200 (alle SHEET_CLASSES), **0x 404** |
| JS-/Console-Fehler | **0** |
| Atlas-Textur (Laufzeit) | 2304², 6 Bloecke, mag/min = 1003 (Nearest), mips false |
| Partial-Alpha / Toene in den 8 Typ-Bloecken der GPU-Textur | **0** / **<= 8** |
| Sichtbar-Hoehe je Typ (`contentFillForType`) | Delta **0,000 %** bei allen 8 -> im +-2,2-%-Band |

Das Delta ist nicht zufaellig klein: `computeContentFill` misst `byte > 127`, die Binarisierung setzt
`a >= 128 -> 255` — die gezaehlte Texelmenge ist bitgleich, die BBox kann sich nicht verschieben.
**Keine Folgekarte fuer die Hoehe**, `src/render3d/**` bleibt unangetastet.

### Befund: ASTC-Atlas faellt auf RGBA8 zurueck (fremder Claim, NICHT gefixt)

`--ingame --astc` (Default-Pfad, ohne `?noastc=1`) belegt in `ingame-default-astc.json`:
`WEBGL_compressed_texture_astc` = true, manifest+ktx2 werden geladen (200) — die gebundene Textur ist
aber **2304² RGBA8** (Nearest, partial 0 / Toene 8 in den 8 Typ-Bloecken). Grund: der Stale-Guard in
`src/render3d/sprites.ts` prueft die Manifest-Checksumme des Runtime-Bakes; die Sheets haben sich
geaendert, also bleibt der RGBA8-Bake aktiv. **Korrektur zu meiner ersten Fassung:** der Spieler sieht
NICHT die weiche Kante — die Kante ist auch im Default-Pfad hart. Der Preis ist Speicher:
2304x2304x4 B = 21,2 MB (~28,3 MB mit Mip-Kette) statt 3,2-7,1 MB ASTC. Folgekarte **#31047** heisst
deshalb: atlas-combined.ktx2 neu backen, damit der Checksummen-Gate wieder greift (VRAM, nicht Optik).

Eigener Fehlversuch (dokumentiert): der erste Probe-Lauf zeigte nur Boden — (a) ohne `PostPipeline` gibt
der Billboard-Shader lineare Farbe aus (fast schwarz), (b) die Quads sind mit `yRot = PI` gedreht, das
Material ist `FrontSide`; eine Kamera auf der +z-Seite sieht die Rueckseite (back-face culled). Fix nur in
der Probe.

## AD-R2-Urteil (#31046): PASS, 4/5 (Grenze 4/5 erfuellt)

Geprueft auf `shots/abnahme/m11-sheet-hardalpha-paar-4x.png`, `-nachher-2x.png`, Vergleichsbasis
`git show 9fd87a95:` (Vorher). Messmethoden des AD (eigene Nachmessung der PNGs):
*Kontrastspanne* = p5–p95 Luma der opaken Texel in Zelle (0,0); *dunkle Randtexte* = opaker Randtexel
(>= 1 transparenter 4-Nachbar) mit Luma < 70 % des hellsten opaken 8-Nachbarn; *isolierte Farbinseln* =
flaecheninnerer Texel, dessen 8 Nachbarn alle > 90 Manhattan-Farbabstand haben; *Lichtkante* = Randtexel
mit exakt dem hellsten Palettenton.

| Kriterium | R1 | R2 | Vorher |
|---|---|---|---|
| Kontrastspanne (7/8 Typen ueber Vorher) | bogzombie 109, golem 82 | bogzombie **152**, golem **131**, skeleton **223**, banshee **193** | 134 / 97 / 185 / 174 |
| dunkle Randtexte | cultist 9 %, bogzombie 23 % | cultist **54 %**, bogzombie **51 %**, golem 54 %, harpy 51 % | 53 % / 63 % / 61 % / 71 % |
| Golem-Gruen (Moos/Glut) | 0 Texel | **343** Texel, Hue 87° | 372 Texel, Hue 92° |
| isolierte Farbinseln | – | skeleton 67 (Vorher 28), banshee 32, cultist 21, harpy 11 | – |
| Silhouettenmaske, Spiegel-Vertrag, 0 Teil-Alpha, 8 Toene/Typ | – | bitgleich / 0 von 36 864 abweichend | – |

Restschwaechen (AD, **nicht blockierend**, je mit 8 Toenen loesbar): (a) Kontur-Pass nimmt den global
hellsten Ton, beim Golem also Moosgruen `#b2d481` -> gruener 1-px-Halo links/Fussunterseite, bei Banshee
eine weisse Linie auf der Arm-Innenseite; (b) Lichtkante ist auf Treppen gepunktet (15-19 % isolierte
Lichtkanten-Texel); (c) Speckle (skeleton 67 Inselfarben im Rock, Gesicht 43 % reines `#fffffe`);
(d) scarecrow ohne Nase / bogzombie Tunika und Haut in derselben Khaki-Familie — das braucht einen
reservierten Gesichts-/Tunika-Ton (Trade-off: 9-10 Toene fuer die gesichtstragenden Zellen) und ist
deshalb nicht in dieser Lane geloest, sondern als Folgekarte #31048 notiert.

AD-Beleg-Luecke war zum Zeitpunkt des Urteils schon geschlossen: `--ingame` lief nach dem Palette-Umbau
neu, `shots/abnahme/m11-sheet-hardalpha-renderer-8typen.png` ist bytegleich zu
`~/games/.evidence/.../ingame-szene.png` aus dem R2-Lauf (Blob `3db3cc1b`).

## K5 Abnahme (#31046)

Kontaktboegen in git (`shots/abnahme/`, nearest-vergroessert, dunkler Grund):
`-vorher-2x.png` (Stand `abeb0088`), `-nachher-2x.png`, `-paar-4x.png` (je Typ vorher|nachher),
`-renderer-8typen.png` (K3). Erzeugt mit `--contacts --base abeb0088` (ein Aufruf, kein Ad-hoc-Skript).

### Nebenwirkung auf `tests/render3d-zellframing-hoehe-top6.test.ts` (Fremddatei, nachgezogen)

Die Suite war rot: dieser Test pinnt `contentH` exakt, gemessen mit `ALPHA_SCHWELLE = 8`
(`scripts/m11-zellframing-hoehe.mjs`) — also INKLUSIVE der Fransen, die die Binarisierung entfernt.
`contentH` sinkt um 0-2 px (Median): banshee 79,5 -> 78,5 · scarecrow 83 -> 81 · cultist 82 -> 81 ·
bogzombie 80 -> 78 · golem 81,5 -> 81 · skeleton 77 -> 77. Der Renderer misst mit
`BILLBOARD_ALPHA_TEST_BYTE = 127`; dort ist alles bitgleich (K3). Deshalb wurden **nur die 6
Baseline-Zahlen** nachgezogen (Begruendung im Testkopf, Assertions unveraendert) plus eine Zeile in
`/home/ai/games/.dispatch/requests.md` (Datei ist nicht in `claims.json`). Fuer den Merge wichtig:
derselbe Commit enthaelt Karte #31046 und diesen Quellstands-Pin einer anderen Lane.

### Technik

- `npx tsc --noEmit` rc=0, `npm run build` rc=0
- volle Suite: **519 Dateien / 5468 Tests gruen** (5465 + 3 neue: Palette-Pfad, Spiegel-Pin, Shortcut)
- Renderer: 0 x 404, 0 JS-Fehler

### Absicherung nach der Reviewer-Runde 2 (alle Punkte umgesetzt)

- **Evidenz-Guards in beide Richtungen** (`scripts/m11-sheet-hardalpha.mjs`): `--apply --write` bricht ab,
  wenn ein Sheet schon gehaertet ist (sonst `before.partial = 0`); `--measure --tag <nicht-vorher>` bricht
  ab, wenn noch Teil-Alpha vorhanden ist. Beides live geprueft (Exit 1 mit Klartext).
- **Palette-Pfad getestet**: `buildTypePalette` (Determinismus, <= 8 Toene, Wertebereich) und
  `ensureChromaCoverage` (11,5-%-Moos-Gruppe holt sich einen Slot, Luma-Anker bleiben; unter 5 % keine
  Aenderung) auf synthetischem Hist — die 130 Zeilen liefen auf den fertigen Sheets nur im Shortcut.
- **Spiegel-Vertrag doppelt gesichert**: eigener Test `Zeile 3 = Spiegel(Zeile 1)` je Zelle **und** eine
  Vorbedingung in `hardenSheet`, die abbricht, wenn der INPUT den Vertrag nicht erfuellt (sonst wuerde der
  Pass fremden Zellinhalt still verwerfen).
- **Zahlen nachgezogen**: Off-Palette 8 statt 83-96 Toene, Dateigroessen exakt (11,43 / 18,03 KB),
  Hoehen-Delta 0,000 % bei allen 8; `ingame-default-astc.json` neu erlaufen (Pfadtext jetzt aus
  `astcMode`, Bindungszahlen unveraendert: 8/8, 2304², partial 0 / 8 Toene).
- Nits: Kommentar zu `FILL_BASELINE`, Docstring der Chroma-Abdeckung (5 % / 0,22), unbenutzter
  PNG-Encoder-Import im Test entfernt.

## Offene Punkte

1. **#31047** ASTC-Atlas neu backen (VRAM-Rueckfall auf RGBA8, s. o.) — fremder Claim.
2. **Off-Palette** der 8 Sheets (je 8 Toene, 0 davon in `src/palette.ts`) — bewusst so, siehe K2.
3. `--ingame`-Port zufaellig aus 5980-6039 (Kollisionsrisiko) und die Blockgeometrie im Probe-Teil
   (feste 4x4/96) duplizieren `ATLAS_COLS/ROWS` aus `src/render3d/sprites.ts` — Werkzeug-Nit, keine
   Auswirkung auf die Artefakte.

## Merge nach main (01.12.2026)

- Rebase auf main `1067f0f0` (81 Commits Rueckstand) vor dem Merge; Konflikte nur in
  `.opencode/board.json` (je Commit main-Fassung behalten, Karten danach per `board_add` neu angelegt).
- `git merge --no-ff` = `179b025c`, Lane ist ancestor von main (rc=0). `.lane-done` per `git rm` entfernt
  (`654356dd`), damit keine neue Lane den Marker erbt.
- Lane-Karten als #32303-#32309 uebernommen (lane #31042-#31048), K1-K5 auf done, #32308/#32309 backlog.
- Kontroll-Screenshots (main, `--wait 4000`, 0 JS-Fehler, keine schwarzen Luecken):
  `shots/merge-m11-assets-gegner-sheet-hardalpha-check-960.png` und `-check-1280.png` (Commit `0e87e08a`).
- main gruen nach Merge: `npm run build` rc=0, `npm test` 525 Dateien / 5549 Tests passed.
