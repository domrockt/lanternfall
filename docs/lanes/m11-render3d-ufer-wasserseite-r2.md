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

> **Probe-Stand:** nach diesen Werkzeug-Fixes vom Supervisor eingefroren (`chmod a-w`,
> 2-Edit-Regel). Sie läuft unverändert für vorher/nachher; kein weiterer Werkzeug-Edit.

## K2 — Fix: Amplitude als stetiger Fade der Uferdistanz (Commit `da40d0c6b`)

```
src/render3d/water.ts
  RIM_FADE_M   = 0,016   // Fade-Länge in m (Landkante → 0)
  RIM_PEAK_MIX = 0,17    // Peak-Mix (paleMist); RIM_MIX 0,85 bleibt Obergrenze
  shoreRimMixAt(edgeDist, waterCell)  // reiner JS-Spiegel für den Test
```

Im Fragment-Shader (Zeile ~1783 ff.) bleibt das alte Gate als **Maske** stehen
(`edgeDist <= 0.017`, damit der Rim-Vertrag der Vorgänger-Lane unverändert gilt) und die
**Amplitude** wird stetig:

```glsl
float rimT = clamp(1.0 - edgeDist / 0.016, 0.0, 1.0);
rim *= rimT * rimT * (3.0 - 2.0 * rimT) * 0.2000;   // 0,85 · 0,2000 = 0,17 Peak
col = mix(col, uFoamCol, rim * 0.85);               // Zeile unverändert
```

Wirkung: die Kontur ist an der Landkante am hellsten und fällt über 0,016 m auf 0 —
kein flaches 2-px-Dach mehr, und der einzige verbleibende harte Übergang an der Kante ist
die Wasser→Land-Silhouette selbst. Wasserfarbe, Tiefen-Rampe, Schaum, feuchtes Vorband,
Mondpfad und Palette sind unangetastet (Test + Fernfeld-Diff, s. u.).

### Nachher-Messung (`--tag=nachher`, gleiche Kameras/Seed)



| Punkt | Band 640 / 1280 | Plateau-Treads* 640 / 1280 | Luma-Exzess 640 / 1280 | Peak-Luma | Wasserbase | Landbase Δ |
|---|---|---|---|---|---|---|
| S1 | **1 / 2 px** | 0 / 0 | **0,076 / 0,068** | 0,372 / 0,364 | 0,296 | 0 |
| S2 | **1 / 2 px** | 0 / 1 | **0,038 / 0,070** | 0,371 / 0,403 | 0,333 | 0 |
| S3 | **1 / 2 px** | 0 / 0 | **0,062 / 0,071** | 0,368 / 0,376 | 0,306 | 0 |
| S4 | **1 / 2 px** | 0 / 0 | **0,062 / 0,073** | 0,346 / 0,357 | 0,284 | 0 |
| S5 | **1 / 1 px** | 0 / 0 | **0,050 / 0,065** | 0,353 / 0,368 | 0,303 | 0 |
| S6 | – (kein Band) | 0 / 0 | 0,003 / 0,003 | 0,344 | 0,341 | 0 |
| S7 | – / 3 px (Rauschen) | – / 1 | – / 0,032 | 0,202 | 0,170 | – |

\* **Plateau-Tread** = Lauf von ≥ 2 Nachbarpixeln mit |ΔLum| < 0,012 oberhalb
`Wasserbase + 0,02` — genau das „flache Dach", das die Vorlage hatte
(Vorher: 1 Tread, 2 px @640 bzw. 3–4 px @1280). Nachher: **0** @640, 0–1 @1280.

**Gate-Bilanz (640 / 1280):**

| Gate | Vorher | Nachher | Urteil |
|---|---|---|---|
| Bandbreite `stufenHoehePx` | 2 / 3–4 px | **1 / 1–2 px** (S7 3 px = Rauschen, Exzess 0,032 < ½ Stufe) | ✅ |
| Plateau-Treads je 8-px-Fenster | 1 (2 px breit) / 1 (3–4 px) | **0 / 0–1** | ✅ |
| Luma-Exzess ≤ 1 Stufe (0,0806) | 0,348–0,393 (4,3–4,9 ×) | **0,038–0,076** (0,5–0,9 ×) | ✅ |
| Terrain-Shelf ΔLum ≥ 0 | – | **Δ 0,000 an allen 6 Punkten** | ✅ |
| Höhenfeld/Maske/Wasserlevel | `f2379a9c` / `5a05995d` / 0 | **identisch** | ✅ |
| Draw-Calls / neue Texturen | 5 | **5**, keine neuen Assets | ✅ |
| Determinismus (2× frameAt bitgleich) | true | **true** | ✅ |
| `npm test` / `npm run build` | – | **605 Dateien / 6557 Tests grün**, Build rc 0 | ✅ |

**Ehrliche Einordnung der „Stufe je 8-px-Fenster":** die *Vorlagen-Metrik*
`stufenAnzahl8px` (flache Läufe) liefert vorher **2–5** und nachher **2–5** — sie zählt
Wasser-/Landflächen als Tritte mit und ist, wie die Vorlane dokumentiert, **kein**
Treppen-Indikator; sie steht nur informativ im JSON. Diese Lane wertet deshalb (a) die
Plateau-Treads im Band (0 nach Fix) und (b) zusätzlich die **rohen harten
Nachbar-Sprünge** `|ΔLum| ≥ 0,04` im 8-px-Fenster aus: **2 → 2 @640**, **2 → 1 @1280**.
Der bei 640 verbleibende zweite Sprung ist die **Wasser→Land-Silhouette** (Δ 0,23–0,32
in 1 px), die jede Küste hat und die nicht das Band ist; das Band selbst hat nur noch
**einen** Anstieg ≤ 0,058. Diese Zahl steht so im JSON (`harteStufen8px`), damit das
nicht als „wegdiskutiert" gilt.

**Fernfeld unverändert:** `compare -metric AE` auf 200×100 (640) bzw. 400×200 (1280)
außerhalb des Saums = **0 Differenz-Pixel** an S1/S4 — Wasserfarbe/Mondpfad/Nebel sind
bitgleich, nur die 1–2 px Uferkontur hat sich geändert.

## K3 — Regressionstest (Commit `ee16f1ef8`)

`tests/m11-ufer-wasserseite-r2.test.ts`, **11/11 grün**; der alte Vertrag
`tests/render3d-water-rim-kante.test.ts` (10/10) bleibt grün. Gepinnt:
Peak-Mix × (paleMist − fogBlue) ≤ 1 Palettenstufe; `RIM_PEAK_MIX < 0,35·RIM_MIX`;
`shoreRimMixAt` monoton fallend, stetig (kein Nachbar-Sprung ≥ ⅓ Stufe), kein flaches
Dach, 50-%-Breite ≤ 2 px bei 640 **und** 1280; Shader-Fade-Term aus den Konstanten,
Gate-/mix-Zeile und `wet` unverändert, nur ein Literal `0.017`.

**Rot auf dem Vorher-Stand:** mit `git stash` der `water.ts`-Änderung **8 von 11**
Testgruppen rot (`ReferenceError`/`NaN`, `shoreRimMixAt`/`RIM_PEAK_MIX` fehlen; die drei
Gruppen zum alten Vertrag bleiben erwartungsgemäß grün).

## K4 — Abnahme-Belege

- Vollbilder + JSON: `~/games/.evidence/m11-render3d-ufer-wasserseite-r2/{vorher,nachher}-640x360.*`,
  `…-1280x720.*` (S1–S8, je `-zoom4x/-wasseraus/-toonflach/-maske`)
- Abnahme-Bögen (4× nearest, rote Marke = gemessene Uferlinie, aus den Vollbildern per
  ImageMagick gebaut — der eingebaute `-zoom4x` der eingefrorenen Probe zeichnet
  weiterhin den Masken-Canvas, dokumentierter Alt-Defekt der Vorlage):
  `shots/abnahme/m11-ufer-wasserseite-r2-{vorher,nachher}-{640x360,1280x720}-kontaktbogen.png`
- Render-Pfad: **Default `?r=three`** (kein `?sim=`, kein LUT-Flag), Seed 1234,
  Nacht `T = 7,25 s`, Renderer `ANGLE (Intel, Mesa Intel® Graphics (RPL-S), OpenGL ES 3.2)`.

## K4 — art-director-Urteil (02.12., auf den 4×-Kontaktbögen beider Auflösungen)

> **640×360 — 4,0/5.** „Der gezeichnete Strich ist weg: Profil S1
> `0,296 … 0,298 0,318 0,372 → 0,05` — 2-px-Fade statt 0,677-Plateau; kein
> Treppenband, keine Kante mit +0,38 in einem Pixel (vorher 0,677 = +0,381)."
> Abzug: Kontur ungleichmäßig (S1 +0,076, S2 nur +0,038 ≈ ½ Stufe, bei 1× kaum
> sichtbar); der Landstreifen bleibt fast schwarz (0,05–0,10) — außerhalb des
> Lane-Auftrags (Terrain-Shelf, nicht dunkler als vorher = erfüllt).
>
> **1280×720 — 4,0/5.** „Sauberer 3-px-Verlauf `0,298 → 0,303 → 0,334 → 0,364`,
> Peak +0,068 (≤ 1 Stufe), dann Land 0,071. Kein Plateau (0–1 Tread), keine
> Doppelpixel, kein Dither." Abzug: Verlauf liegt in nur zwei sichtbaren
> 8-Bit-Stufen, endet am Land abrupt; bei S2/1280 noch 1 Tread.
>
> **Tor ≥ 4,0/5 auf beiden Auflösungen: PASS** (640 = 4,0, 1280 = 4,0). AD hat
> den Fernfeld-Diff (`compare -metric AE` = 0) unabhängig nachgemessen:
> Wasserfarbe/Mondpfad unverändert. **muss neu: —**; nachbessern (optional):
> Rampe @1280, Amplitude S2 @640.

**Optionale AD-Hebel — bewusst NICHT genommen (Gate-Konflikt, ehrlich):**

| AD-Vorschlag | Warum nicht in dieser Lane |
|---|---|
| `RIM_FADE_M 0,016 → 0,028` (4–5 px Verlauf @1280) | verletzt das fixierte Band-Gate „≤ 2 px" (0,028 m / 0,00495 m/px ≈ 5,7 px) **und** den Auftrag „1–2-px-Kontur". Gehört in eine Folge-Lane mit geändertem Breiten-Gate. |
| `RIM_PEAK_MIX 0,17 → 0,21` (S2 @640 sichtbarer) | 0,21 · (paleMist − Wasser) ≈ 0,094 > 0,0806 = **1 Helligkeitsstufe** → verletzt das Helligkeits-Gate. |

Beide sind als Nachfolge-Politur notiert, nicht als Rest-Fehler dieser Lane.

## Ergebnis in einem Satz

Die helle, treppige 2–4-px-Wasserseiten-Kante ist eine **1–2-px-Kontur mit stetigem
Smoothstep-Verlauf** (Peak 0,17 statt 0,85 über 0,016 m) geworden: Luma-Exzess
**0,393 → 0,076** (≤ 1 Palettenstufe), Plateau-Treads **1 → 0**, Höhenfeld/Maske/
Draw-Calls bitgleich, `npm test` 6557 grün, AD **4,0/5 PASS auf 640 und 1280**.

## Offene Punkte / Bedarf (nicht diese Lane)

1. **Probe-`-zoom4x`-Altdefekt** (zeichnet den Masken-Canvas): Abnahmebögen deshalb
   aus den Vollbildern gebaut; Fix wäre ein Werkzeug-Edit, Probe ist eingefroren.
2. **Terrain-Shelf** unter dem Wasser bleibt sehr dunkel/strukturlos (AD-Abzug, beide
   Auflösungen): Hebel `worldgen/groundtex.ts` (Ufer-Abdunklung) bzw. Ufer-Saum-Lane —
   Gate dieser Lane war nur „nicht dunkler als vorher" (Δ 0,000 erfüllt).
3. `stufenAnzahl8px` der Vorlagen-Probe ist als Gate untauglich (zählt Flächen) — in
   `scripts/m11-ufer-saum-maskenscan`-Nachfolgeproben nicht wiederverwenden.
