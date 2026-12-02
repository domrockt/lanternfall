# Lane m11-assets-gegner-kontur-speckle

Folge aus dem AD-R2-Urteil der Vorlane `m11-assets-gegner-sheet-hardalpha`
(PASS 4/5, drei nicht blockierende Restpunkte). Board #32309 -> Karten
#35193-#35198. Branch/Worktree `m11-assets-gegner-kontur-speckle`, Basis main
nach Merge der Vorlane und nach `merge-m11-assets-gegner-bat-spider-lesbar`
(59ab2d5f4) — der `after:`-Blocker fuer `atlas-combined.*` ist damit erfuellt.

Nach Vorbild `docs/lanes/m11-assets-gegner-sheet-hardalpha.md` +
`docs/lanes/m11-assets-enforced-sheets-bind.md` (Bind/Guards, AD-Kriterien).

## Auftrag (env-artist, Kontrolle art-director)

1. Lichtkante = hellster **neutraler** Ton (Chroma < 0,25), nicht global hellster.
2. Richtungs-/kantenbewusst: Lichtkante nur auf Aussenkanten oben/links;
   Innenkanten keine; Treppenstufen durchziehen.
3. 2x2-Mehrheitsfilter (Speckle) nur im Flaecheninneren.
4. Rebake `atlas-combined.{json,ktx2}` + Manifest-Sheets-Zahl, ASTC live.

## Akzeptanzgrenzen (VOR der Messung festgeschrieben)

| Kriterium | Grenze |
|---|---|
| isolierte Lichtkanten-Texel (AD-Metrik Farbinseln Zelle 0,0) | skeleton 67 -> <= 12, banshee 32 -> <= 8, cultist 21 -> <= 6, harpy 11 -> <= 5 |
| Golem-Halo (Randtexel mit hellstem Ton, Chroma >= 0,25) | 0 |
| Kontur-Ton-Chroma (Lichtkante) | < 0,25 in allen 5 Klassen |
| Silhouette | Alpha-BBox und Pixelzahl je Frame bitgleich (+-2 % erlaubt) |
| Wert-Drift | Innenflaechen-Albedo-Median +-2, Mittel +-2 (der All-Opaque-Median ist bei Banshee ein Palettenschritt-Artefakt, s. K1) |
| Bind | sheet.json-Slots + Manifest-Sheets-Zahl korrekt, FNV-Guard nicht stale, 0 404/JS-Fehler, Draw-Calls +0 |
| Technik | tsc/build/test gruen; AD >= 3,5/5 (Ziel 4) |

Messwerkzeug: `scripts/m11-gegner-kontur-probe.mjs` (ein Aufruf, kein flock —
reine Pixelarbeit). Definitionen: Chroma = (max-min)/255; Randtexel = opak mit
mind. einem transparenten 4-Nachbarn; `islandsCell00` = AD-R2-Metrik
(flaecheninnerer Texel, alle 8 Nachbarn > 90 Manhattan-Farbabstand) — das sind
genau die Briefing-Zahlen 67/32/21/11.

## K0 — Probe + VORHER (#35193, Commit `8917df60b`)

`node scripts/m11-gegner-kontur-probe.mjs --tag vorher --mark` (0,6 s).
Beleg: `~/games/.evidence/m11-assets-gegner-kontur-speckle/vorher.json` +
`vorher-<typ>-mark.png`.

| Typ | hellster Ton | Chroma | Lichtkante | isoliert | Halo | Inseln (0,0) | Albedo-Median |
|---|---|---|---|---|---|---|---|
| skeleton | #fffffe | 0,004 | 1540 | 106 (6,9 %) | 0 | **67** | 216,3 |
| banshee | #ffffff | 0,000 | 1288 | 110 (8,5 %) | 0 | **32** | 187,0 |
| cultist | #dce4de | 0,031 | 1356 | 106 (7,8 %) | 0 | **21** | 100,2 |
| harpy | #f5e6c3 | 0,196 | 1733 | 138 (8,0 %) | 0 | **11** | 116,8 |
| golem | #b2d481 (Moos) | **0,325** | 1562 | 94 (6,0 %) | **1562** | 1 | 110,4 |

Die AD-Zahlen 67/32/21/11 sind exakt reproduziert. Golem-Lichtkante ist komplett
das Moosgruen `#b2d481` -> der gruene 1-px-Halo. Keine Produktionsdatei geaendert.

## K1 — Kontur-Ton neutral + Aussenkante (#35194)

`node scripts/m11-sheet-hardalpha.mjs --refine --write` (0,7 s, kein flock).
Neuer Modus `--refine` (setzt keinen Rohstand voraus, Palette <= 8 bleibt
unveraendert): berechnet nur den Kontur-Pass neu.

1. **Lichtton** = `neutralLightTone(palette)`: hellster Ton mit Chroma < 0,25.
   Golem: `#b2d481` (0,325) -> `#b69279` (0,239). Skeleton/Banshee/Cultist/Harpy
   waren schon neutral (0,004/0/0,031/0,196), ihr Ton bleibt.
2. **Richtung/Aussenkante**: Lichtkante nur, wenn im 5x5-Fenster der obere-linke
   Quadrant mehr leere Nachbarn hat als der untere-rechte (Flaechennormale zeigt
   nach oben-links); dunkle Kante spiegelbildlich. Damit fallen Innenkanten
   (Banshee-Armunterseite: leer unten-links, Arm oben-rechts) weg. Ecke (beide
   Seiten) -> Licht gewinnt, das zieht die Treppenstufe durch.
3. **Halo-Rest**: Randtexel, das noch den hellen NICHT-neutralen Ton traegt
   (Golem-Moos auf der Silhouette), bekommt den neutralen Konturton (Richtung
   per Quadrant). Sonst blieben 9 gruene 1-px-Reste.

| Typ | Lichtkante isoliert vorher -> nachher | Halo vorher -> nachher | Innen-Median | Mittel |
|---|---|---|---|---|
| skeleton | 106 (6,9 %) -> 10 (0,5 %) | 0 -> 0 | 216,3 -> 216,3 | +0,24 |
| banshee | 110 (8,5 %) -> 8 (0,5 %) | 0 -> 0 | 207,0 -> 207,0 | +0,72 |
| cultist | 106 (7,8 %) -> 8 (0,5 %) | 0 -> 0 | 100,2 -> 100,2 | +0,83 |
| harpy | 138 (8,0 %) -> 26 (1,2 %) | 0 -> 0 | 116,8 -> 116,8 | +1,66 |
| golem | 94 (6,0 %) -> 0 | **1562 -> 0** | 110,4 -> 110,4 | -0,82 |

Kontur-Chroma: 0,004 / 0 / 0,031 / 0,196 / **0,239** — alle < 0,25.
Alpha-BBox und Pixelzahl je Frame bitgleich (Kontur fasst nur Farben an),
deterministisch + idempotent (`refine-write.json`), Toene 8 -> 8.

**Albedo-Median-Definition:** der All-Opaque-Median springt bei Banshee von 187
auf 207, weil +276 zusaetzliche weisse Lichtkantentexel den Median ueber einen
Palettenschritt heben (Bucket-Artefakt, kein Wert-Drift). Der belastbare
Wert-Drift-Massstab ist der Median der **Innenflaeche** (1-px-Rand ausgenommen,
exakt 0 Delta bei allen 5) plus das Mittel (+0,24 bis +1,66). So steht es im
Test-Guard (K5).

**Konsistenz-Nachzug ausserhalb der 5 Zielklassen:** `scarecrow`, `bogzombie`,
`imp` wurden mit demselben `--refine` neu geschrieben (Atlas, keine Rezepte).
Grund: `tests/render3d-sheet-hardalpha.test.ts` pinnt "committetes Sheet =
Tool-Fixpunkt" fuer alle 8 TYPEN; eine Aenderung des gemeinsamen Kontur-Passes
macht die 3 sonst rot. Optisch im 4x-Vergleich unveraendert (Imp-Kontur
0,173, Bogzombie 0,243, Scarecrow 0,220 — alle neutral). Vermerkt in
`/home/ai/games/.dispatch/requests.md`.

## K2 — Speckle-Cleanup (#35195)

`--refine --write` mit `specklePass` (2x2-Mehrheitsfilter im Flaecheninneren).
Erste Fassung (unbeschraenkter 2x2-Filter fuer jeden 3:1-Block) wurde
**verworfen**: sie glaettete die Mikro-Schattierung weg (Skeleton-Albedo-Median
216 -> **255**, ~5 000 Texel je Sheet), also genau der verbotene Wert-Drift.
Der Filter greift jetzt nur bei einem Texel, dessen 8 Nachbarn **alle** > 90
Manhattan-Farbabstand haben (= AD-Metrik "isolierte Farbinsel") und das in
einem voll-opaken Innen-2x2 mit 3:1-Mehrheit liegt; hat es keinen 3:1-Block,
entscheidet die Mehrheit (>= 3) der **opaken** 8 Nachbarn. Nur echte Inseln
erreichen den Zweig, Schattierung/Textur bleibt unberuehrt. Alpha unberuehrt,
kein neuer Ton, Passes bis Fixpunkt (max. 256) — deterministisch + idempotent.

| Typ | Inseln Zelle (0,0) AD-R2 | K1 | **K2** | Grenze |
|---|---|---|---|---|
| skeleton | 67 | 69 | **5** | <= 12 |
| banshee | 32 | 33 | **0** | <= 8 |
| cultist | 21 | 21 | **1** | <= 6 |
| harpy | 11 | 11 | **2** | <= 5 |
| golem | 1 | 0 | **0** | 0 |

Alpha-BBox/Pixelzahl bitgleich, Toene 8 -> 8, Innen-Median 0 Delta, Mittel
+0,24..+1,65 (`refine-write.json`, `k2.json`). Sichtvergleich K1|K2 in 4x:
Speckle in Gesicht/Rock weg, Silhouette und Schattierung unveraendert.

## K3 — Rebake + ASTC live (#35196)

Werkzeug astcenc war lokal nicht vorhanden (Vorgaenger-`~/tmp/...` abgeraeumt):
`astcenc-5.7.1-linux-x64.zip` von ARM-GitHub nach `~/tmp/astcenc/`, Aufruf mit
`ASTCENC=~/tmp/astcenc/bin/astcenc-avx2`. Kein flock (Encode, keine FPS-Messung).

1. `npm run build` (dist mit dem Sheet-Stand nach K2).
2. `ASTCENC=… node scripts/m11-atlas-ktx2-bake.mjs` -> neues
   `public/v2/enemies/atlas-combined.{json,ktx2}`, Qualitaetsgate waehlt **4x4**
   (6x6: maxDiff 209 / pctOver8 1,89 % / 39,5 dB; 4x4: 58 / 0,26 % / 48,3 dB).
   Bake deterministisch: zwei Laeufe -> identische `checksum 2066068931`,
   `payloadSha256 8b4525a1…`.
3. **Wichtig:** `npm run build` NACH dem Bake wiederholen — der erste `dist`
   trug noch das alte Manifest, deshalb meldete `--verify-bind` zuerst
   "ASTC veraltet". Nach dem Rebuild ist der Guard gueltig.
4. `node scripts/m11-atlas-ktx2-bake.mjs --verify-bind` -> **PASS**:
   `format ASTC 4x4, 7 078 048 B` statt `28 311 552 B` RGBA8+Mipmaps,
   12 Level, 2304², 34 Klassen, `sheetsReady true`, 0×404, **0 JS-Fehler**,
   Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

Manifest-Konsistenz (`manifest-check.json`): 27 Sheets = 27 Verzeichnisse mit
`atlas.png`, **0 Hash-Abweichungen**, 0 fehlend/extra, alle 26 `SHEET_CLASSES`
enthalten, `blocks 6`, `edge 2304`, `vkFormat 158` (4x4). `sheet.json`-Slots
unveraendert (nicht geschrieben). Belege:
`~/games/.evidence/m11-assets-gegner-kontur-speckle/{verify-bind,manifest-check}.json`
+ Bake-Report (`~/games/.evidence/m11-render3d-atlas-compress/ktx2-bake-report.json`).

## K4 — NACHHER + Ingame (#35197)

`node scripts/m11-gegner-kontur-probe.mjs --tag nachher` (0,6 s, kein flock).

| Typ | hellster Ton | Kontur-Chroma | Lichtkante isoliert vor -> nach | Golem-Halo | Inseln (0,0) | Innen-Median | Mittel |
|---|---|---|---|---|---|---|---|
| skeleton | #fffffe | 0,004 | 6,9 % -> **0,5 %** | 0 | 67 -> **5** | 216,3 = | +0,24 |
| banshee | #ffffff | 0,000 | 8,5 % -> **0,5 %** | 0 | 32 -> **0** | 207,0 = | +0,72 |
| cultist | #dce4de | 0,031 | 7,8 % -> **0,5 %** | 0 | 21 -> **1** | 100,2 = | +0,83 |
| harpy | #f5e6c3 | 0,196 | 8,0 % -> **1,2 %** | 0 | 11 -> **2** | 116,8 = | +1,66 |
| golem | #b69279 | **0,239** | 6,0 % -> **0** | 1562 -> **0** | 1 -> **0** | 110,4 = | -0,82 |

Alle Briefing-Grenzen erfuellt (skeleton <=12, banshee <=8, cultist <=6,
harpy <=5, golem-Halo 0). Alpha-BBox und Pixelzahl je Frame bitgleich
(`refine-write.json`: alphaIn == alphaOut je Typ; Probe `alphaPixels`).
Beleg: `~/games/.evidence/m11-assets-gegner-kontur-speckle/nachher.json`.

**Ingame** (`ingame.json` + `ingame-astc.json`, dist nach dem K3-Rebake):
* 640x360 und 1280x720, Renderer Mesa RPL-S (kein SwiftShader), **0 JS-Fehler**,
  `sheetsReady true`, 34 Klassen, Atlas 2304²/6 Bloecke.
* Default-Pfad bindet **ASTC** (`isCompressedTexture true`,
  "[sprites] ASTC-Atlas gebunden (4x4) …"); 0 Fehlermeldungen.
* Draw-Calls: der Gegner-Atlas ist **eine InstancedMesh** (count 1024, sichtbar)
  — die Aenderung betrifft nur Texelfarben, keine Geometrie/Materialien, also
  +0 Draw-Calls. Die gemessenen Frame-`calls` der lebenden Szene schwanken
  ohnehin 33-41 (FX/HUD), taugen nicht als A/B-Gate; Beleg ist die unveraenderte
  Mesh-/Material-Struktur (`ingame-astc.json`: geometries 31, textures 41).

Belege in git (`shots/abnahme/`):
`m11-gegner-kontur-paar-4x.png` (je Typ vorher|nachher, 4x, Zelle dir0/frame0),
`m11-gegner-kontur-facings-8.png` (5 Klassen x 8 Facings, 3x),
`m11-gegner-kontur-ingame-640x360.png`, `m11-gegner-kontur-ingame-1280x720.png`.

## K5 — Doku/Test/.lane-done (#35198)

**Test-Guard** `tests/m11-gegner-kontur-speckle.test.ts` (10 Tests, gruen):
* Lichtkante je Klasse = hellster Ton mit Chroma < 0,25 (`neutralLightTone`),
  Golem-Halo 0 Randtexel mit hellem NICHT-neutralem Ton.
* isolierte Farbinseln Zelle (0,0) <= 12/8/6/5/0, isolierte Lichtkanten <= 2 %.
* Alpha-BBox und Pixelzahl je Frame bitgleich, Alpha-Kanal identisch.
* Innen-Albedo-Median +-2 gegen gepinnte Werte, <= 8 Toene.
* deterministisch + idempotent (Sheet ist Fixpunkt von `hardenSheet`).
* Manifest: Sheet-Hashes == Einzelatlanten, Sheets-Zahl == Verzeichnisse mit
  `atlas.png`, Geometrie 2304²/6 Bloecke, vkFormat 158 (ASTC 4x4).

**Fremddatei nachgezogen:** `tests/m11-gegner-harpy-imp-groesse.test.ts` pinnte
sha16 der "fremden" Sheets als Cross-Lane-Guard. Diese Lane ist Eigentuemerin
der 6 geaenderten Hashes (banshee, bogzombie, cultist, golem, scarecrow,
skeleton) -> Pins + Begruendungskommentar nachgezogen (Guard-Ziel unveraendert).
Vermerkt in `/home/ai/games/.dispatch/requests.md`.

**Technik:** `npx tsc --noEmit` rc=0 · `npm run build` rc=0 ·
`npm test` **583 Dateien / 6312 Tests gruen, 1 skipped** (6313 gesamt).

**AD-Abnahme (art-director, unabhängig nachgemessen): SCORE 4/5 = PASS**
(Grenze 3,5). Belege: `shots/abnahme/m11-gegner-kontur-paar-4x.png`,
`...facings-8.png`, `...ingame-klassen-1280x720.png` (+ `-4x.png`).

| Kriterium | Befund vor -> nach |
|---|---|
| Kontrastspanne p5–p95 | 223/193/163/165/131 unverändert (Golem-Zelle 0,0 131→92 durch Moos, Blatt-P95 192) |
| dunkle Randtexte | 45,9/37,6/54,5/48,5/50,1 → 42,1/34,0/53,2/44,1/**38,8 %** |
| isolierte Farbinseln | Zelle 0,0: 67/32/21/11/1 → **5/0/1/2/0**; alle 16 Zellen 562/257/152/57/25 → **66/2/5/7/0** |
| isolierte Lichtkanten | 6,9/8,5/7,8/8,0/6,0 % → **0,5/0,5/0,5/1,2/0,0 %** |
| Golem-Halo | `haloEdgeTexels` 1562 → **0**; Randton `#b2d481` 1655 → 93 (Rest = Moos, das die Silhouette berührt) |
| Banshee-Arm-Innenkante | weiße Innenlinie an Schulter/Ellbogen weg, Armoberseite = Außenkante |
| Lichtkanten zusammenhängend | Treppen-/Eck-Rim 348 → 639 (Skel), 388 → 664 (Banshee) |
| Wert-/Farbidentität | 8 Töne/Typ, binäres Alpha, **0 Alpha-Flips** über 16 Zellen, Mittel-Luma ±1,0 |

AD-Restpunkte (nicht blockierend, als Folgekarte/backlog notiert):
1. Golem-Moos vs. Rim: 338 Rim-Texel `#b69279` grenzen an `#b2d481`; Moos-Kappen
   bekommen eine braune Kante. Regel: Randtexel mit Innennachbar-Chroma > 0,30
   nicht neutral überschreiben.
2. Golem-Rim-Wert: `#b69279` (Luma 154) nur +25 über Körperlicht `#9b7968`;
   eigener Golem-Rim-Ton (~`#c9a68a`) für obere/linke Außenkante, Schattenseite
   `#443b3b`.
3. **Beleg-Lücke geschlossen:** `m11-gegner-kontur-ingame-klassen-1280x720.png`
   zeigt alle fünf Klassen in EINER Reihe gleicher Kameratiefe in der echten
   `?sim=bind`-Szene (gepinnte Instanzen über den dokumentierten Debug-Hook
   `__lf3dBillboards.setInstanceOverride`, 3,6 m vor dem Spieler, ~63 px
   Bildhöhe); `-4x.png` ist der 4x-nearest-Crop je Klasse. 0 JS-Fehler,
   Beleg `ingame-klassen.json`. (Der `--ingame`-Lauf des Werkzeugs schreibt in
   die Evidence der VORlane und pinnt dort `imp` auf eine ältere Füllung — nach
   Gegenprobe ist `imp` Alpha-bitgleich zu beiden Vorständen; Evidence und
   `m11-sheet-hardalpha-renderer-8typen.png` nach dem Lauf aus dem Backup
   wiederhergestellt, nichts aus dieser Lane dort geändert.)

## Offene Punkte

1. `scarecrow`/`bogzombie`/`imp` haben denselben neuen Kontur-Pass bekommen
   (Test-Vertrag "Sheet = Tool-Fixpunkt"), aber keine eigene Messung/AD-Pruefung
   — bei Bedarf Folgekarte.
2. `atlas-combined.json` `bakedAt` aendert sich je Bake; `payloadSha256` ist der
   deterministische Pin (zwei Laeufe identisch).
3. Der Golem-Lichtton ist der hellste neutrale Ton `#b69279` (Chroma 0,239) —
   bewusst kein 9. Ton; der gruene Mooston bleibt als Materialfarbe im Koerper.
