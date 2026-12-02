# Lane m11-render3d-ufer-wasserseite-r2 — S-Ufer: weiche 1–2-px-Kontur statt hellem Band

**Auftrag:** Das Süd-Ufer zeigt im Spielerblick ein helles, **treppiges Band von 2–3 px
auf der Wasserseite** (Wasser-Mesh aus → Band weg) und darunter ein flaches, zu dunkles
Terrain-Shelf. Die Vorlane `m11-render3d-ufer-plateau-kontur` hat das als K0 belegt
(Karten #36615–#36617 blocked, Commit `fb089b095`); `water.ts` ist seit Merge `b0a9b8b69`
frei. Jetzt: Uferkante als **1–2-px-Kontur mit ruhigem Helligkeitsverlauf**, kein Plateau.
Kein Lookwechsel (Palette, Wasserfarbe, Mondpfad bleiben).

**Dateien (Disponent):** `src/render3d/water.ts`, `src/worldgen/groundtex.ts`,
`tests/m11-ufer-wasserseite-r2.test.ts`, `scripts/m11-ufer-wasserseite-r2-probe.mjs`,
diese Doku, `shots/abnahme/m11-ufer-wasserseite-r2-*`, `.lane-done`.

## Gates — VOR der Messung fixiert

| Gate | Definition | Grenze |
|---|---|---|
| Bandbreite | `stufenHoehePx` = Lauf um den Luma-Peak mit `lum ≥ Wasserbase + 50 % Peak-Hub` (Peak-Methode der Vorlanen) | **≤ 2 px** |
| Treppe | `harteStufen8px` = max. Anzahl Nachbar-Pixel-Sprünge `|ΔLum| ≥ 0,04` in einem 8-px-Fenster wasserseits `[cross−8, cross+2]`; alte Definition (flache Läufe ≥ 2 px) steht informativ als `stufenAnzahl8px`, ist laut Vorlane kein Treppen-Indikator | **≤ 1** |
| Helligkeit | `lumaExcess` = `rimPeakLum − Wasserbase`; **1 Helligkeitsstufe = 0,0806 Luma** = Abstand `fogBlue → fog` (`src/palette.ts:20-21`, kleinster Nachbar-Schritt der Wasser-/Neutralrampe) | **≤ 1 Stufe (0,081)** |
| Terrain-Shelf | `landBase` je Punkt gegen Vorher | **ΔLum ≥ 0** (nicht dunkler) |
| Geometrie | FNV-Hash über 64×64 `terrainHeight` (1,5-m-Raster) + Maske (`water`/`shoreDistance`) + `WATER_LEVEL_M` | **vorher = nachher** |
| Render | Draw-Calls, Renderer-String, Determinismus (2× `frameAt` bitgleich), `npm test` | **Draw +0, kein SwiftShader, bitgleich, grün** |
| Abnahme | art-director-Urteil auf 640er **und** 1280er-Crop | **≥ 4,0/5** |

Eine Messung ohne Render-Pfad ist ungültig: alle Zahlen hier gelten für den
**Default-Pfad `?r=three`** (kein `?sim=`, kein LUT-Flag) — die Probe baut den Ring direkt
aus `render3d/terrain.ts` + `water.ts`, Seed 1234, Nacht `T = 7,25 s`, Kamera je Punkt aus
der Ufer-Normalen (identisch zur Vorlane).

## K0 — Repro + Vorher-Baseline (640 + 1280)

Probe aus der Vorlane übernommen (`git show fb089b095:scripts/m11-ufer-plateau-probe.mjs`)
und auf zwei Auflösungen + die zwei neuen Metriken erweitert. Kein FPS-Lauf → **ohne flock**:

```
node scripts/m11-ufer-wasserseite-r2-probe.mjs --tag=vorher --w=640  --h=360
node scripts/m11-ufer-wasserseite-r2-probe.mjs --tag=vorher --w=1280 --h=720
```

Renderer beider Läufe: **`ANGLE (Intel, Mesa Intel® Graphics (RPL-S), OpenGL ES 3.2)`**
(iGPU, kein SwiftShader), `errors: []`, Determinismus 2× bitgleich, Draw-Calls **5**,
Höhen-/Masken-Hash **`f2379a9c` / `5a05995d`** (beide Auflösungen identisch).

| Punkt | stufenHoehePx 640 / 1280 | harteStufen8px 640 / 1280 | lumaExcess 640 / 1280 | Peak-Luma | Wasserbase | Landbase | Shelf |
|---|---|---|---|---|---|---|---|
| S1 | **2 / 3** | 2 / 2 | **0,381 / 0,381** | 0,677 | 0,296 | 0,063 | 3,45 m |
| S2 | **2 / 4** | 2 / 2 | **0,348 / 0,348** | 0,681 | 0,333 | 0,105 | 3,65 m |
| S3 | **2 / 4** | 2 / 2 | **0,371 / 0,371** | 0,677 | 0,306 | 0,108 | 3,55 m |
| S4 | **2 / 4** | 2 / 2 | **0,393 / 0,393** | 0,677 | 0,284 | 0,080 | 2,95 m |
| S5 | **2 / 3** | 2 / 2 | **0,378 / 0,378** | 0,681 | 0,303 | 0,237 | 2,65 m |
| S6 | – (kein Band) | 1 / 1 | 0,003 / 0,003 | 0,344 | 0,341 | 0,099 | 2,60 m |
| S7 | – / 3 | – / 1 | – / 0,032 | 0,202 | 0,170 | – | 2,60 m |
| S8 | nicht sichtbar | – | – | – | – | – | – |

**Ist-Stand reproduziert den Vorlane-Befund:** 5/5 messbare S-Punkte tragen ein
**2-px-Band (640) bzw. 3–4-px-Band (1280)**, Peak-Luma **0,677–0,681** gegen
Wasserbase 0,284–0,333 ⇒ **Luma-Exzess 0,348–0,393 = 4,3–4,9 Helligkeitsstufen**
(Gate: ≤ 1 Stufe) und **2 harte Nachbar-Sprünge** je 8-px-Fenster (Gate: ≤ 1).
Wasser-Mesh aus (`wasserAus`) drückt den Peak auf 0,064–0,276 ⇒ das Band liegt
**wasserseitig**, wie in der Vorlane belegt.

**Einordnung:** die Breite ist bei 640 schon im Korridor (2 px), der Verstoß ist die
**Härte** — das Band ist ein flaches 2-px-Plateau mit Kantensprung 0,38 in einem Pixel
(0,298 → 0,677 → 0,056 im S1-Profil), genau der „gezeichnete Strich" aus dem
art-director-FAIL der Rim-Breiten-Lane.

**Vorher-Belege:**
`~/games/.evidence/m11-render3d-ufer-wasserseite-r2/vorher-640x360.json`,
`…/vorher-1280x720.json` + `vorher-<auflösung>-S<n>{,-zoom4x,-wasseraus,-toonflach,-maske}.png`;
Abnahme-Kontaktbögen `shots/abnahme/m11-ufer-wasserseite-r2-vorher-{640x360,1280x720}-kontaktbogen.png`.

## K1 — Ursache: binäres RIM-Plateau im Wasser-Fragment-Shader

**Fundstelle (Ist-Stand `src/render3d/water.ts`):**

| Zeile | Term | Rolle |
|---|---|---|
| 1713–1717 | `float edgeDist = 1e3; … edgeDist = min(…)` | Achsenparalleler Abstand des Fragments zur landwärtigen **Zellkante** (nur 4-Nachbarschaft der Maske). |
| **1754** | `float rim = myWater > 0.5 && edgeDist <= 0.017 ? 1.0 : 0.0;` | **Harter 1/0-Schalter**: alles im letzten 1,7 cm der Wasserzelle bekommt volle Kontur — ein Plateau ohne Verlauf; auf der Diagonale entstehen so die 1-px-Treppen (2 harte Sprünge im 8-px-Fenster). |
| **1759** | `col = mix(col, uFoamCol, rim * 0.85);` | **Peak**: 85 % `paleMist` in **einem** Pixel. Messwert 0,677 Luma gegen Wasser 0,298 ⇒ Sprung **0,38 in 1 px** (der „gezeichnete Strich" des art-director). |
| 1757–1758 | `wet` + `mix 0.25` | Schwaches feuchtes Vorband; im S1-Profil nicht als eigener Sprung sichtbar (Wasserbase = Nahbase ≈ 0,30). **Nicht** der Hebel. |
| 1690–1723 | `foamDyn/edge/gaps/arc/foamBand` | Schaum-Sprenkel, an `edgeDist` gebunden und räumlich/dynamisch gated; im Profil nur sporadisch — **nicht** der 2-px-Plateau-Term. |

**Beleg, dass es der Wasser-Term ist:** `wasserAus` (Wasser-Mesh versteckt) drückt den
Peak an S1–S5 von 0,677–0,681 auf **0,064–0,276** (640) bzw. 0,075–0,379 (1280);
`unlitWeiss`/`toonFlach` lässt den Peak **unverändert** (0,677 bei S1/S3). Also
`water.ts`, nicht Terrain/Textur — deckungsgleich mit der Vorlane.

**Warum „Plateau":** `rim` ist binär und wird mit dem konstanten Gain 0,85 gemischt —
die Kontur hat keine Amplitude-Funktion der Uferdistanz. Der einzige Weg zu einem
„ruhigen Helligkeitsverlauf" ist, **den Gain als stetige Funktion von `edgeDist`**
zu führen (Peak an der Landkante, 0 an der Wasser-Kante), nicht die Gate-Breite erneut
zu drehen (die ist bei 640 mit 2 px schon im Korridor).

### Werkzeug-Defekte der übernommenen Probe (fixiert, kein Tuning)

Die Vorlage aus `fb089b095` maß nur 960×540 und hatte zwei Auflösungsabhängigkeiten; beide
mit 2-Satz-Repro, danach keine weiteren Probe-Änderungen:

1. **`WATER_LEVEL_M`-Import** aus `render3d/terrain.ts` (dort nicht exportiert) →
   `ReferenceError`/leere Seite, 0 Punkte. Fix: Import aus `worldgen/terrain.ts`.
2. **Pixel-Suchfenster nicht skalierend** → in 1280×720 wurden nur **2/8** Punkten
   gemessen („Wasser erst 120 px entfernt", Abbruch bei 80 px). Fix: `PXS = VW/640`
   skaliert Suchradien und Basis-Fenster (weltgleich); Band-/Treppenmetriken bleiben in
   nativen Bildpixeln.
3. Vite-Client-WS-Rauschen (parallele Dev-Server auf Port 24678) wird als `warnings`
   getrennt gezählt, nicht als Messfehler.
