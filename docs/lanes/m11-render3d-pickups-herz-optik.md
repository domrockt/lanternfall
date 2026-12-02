# Lane m11-render3d-pickups-herz-optik (K0–K4)

Anlass: Board #34235 (AD-Befund der gemergten Lane `m11-render3d-pickups-kamerafacing`).
Der Kamerafacing-Fix ist abgenommen (Herz-Seitenhöhe 90° 0 → 75 px), das
art-director-Urteil blieb aber bei 3,0/5 (Herz 2,5/5): die **Herz-Sprite-
Zeichnung selbst** (`drawHeart`, `src/render3d/pickups.ts`) liest bei 3× als
Zwiebel/Laterne. Offen war reine Pixel-Optik, nicht Geometrie/Ausrichtung.

Messumrechnung (Briefing, fixiert): Zellfenster 16 Texel, `HEART_HEIGHT_M = 0.9`
→ 1 Texel = 0,05625 m. Die 3D-Probe rendert dieses Fenster mit 75 px Höhe
(Faktor 75/16 = 4,7 px/Texel), daher `…PxProbe`-Felder im JSON.

## K0 — Ist + Werkzeug (Verify-First, keine Produktionsdatei gepatcht)

Werkzeuge (beide in dieser Lane neu, das fixierte Original
`scripts/m11-pickups-facing-probe.mjs` bleibt unverändert):

- `scripts/m11-pickups-herz-probe.mjs` — Zeilenprofil der Herz-Atlas-Zelle
  (Cell 3, ox=96): ruft `makePickupAtlasTexture()` mit einem Canvas-Stub auf,
  der jeden `fillRect` in ein 160×32-Pixelgitter schreibt (Muster
  `tests/fx-light-pickups-chest.test.ts:190`), klassifiziert Körper
  (crimson/hotRed/emberOrange/blood) vs. FX (glow/flameBright/lanternWhite)
  und leitet daraus Deckel-, Bodenring-, Halo- und Breitenwerte ab.
  Belege: `~/games/.evidence/m11-render3d-pickups-herz-optik/profile-before.{json,png}`
- `scripts/m11-pickups-facing-probe-lane.mjs` — 1:1-Kopie der fixierten
  3D-Probe **nur für G6** (eigener OUT/TMP + rolldown-Plugin für `?raw`/PNG;
  das Original scheitert in diesem Worktree am `?raw`-Import). Gates identisch.
  Belege: `…/m11-render3d-pickups-herz-optik/facing/probe-after.json`

### Ist-Werte (Zahl + Einheit + Quelle, vor jedem Fix)

| Größe | Ist | Quelle |
|---|---|---|
| Deckel `flameBright` über den Lappen | **2 Zeilen, max. 8 Texel breit** (y7 6, y8 8) → 37 px Leiste | `profile-before.json` `metrics.cap` |
| Bodenring `flameBright` unter dem Körper | 1 Zeile, 4 Texel (y18) — aber unterste Silhouetten-Zeile y19 ist **glow 4 px breit** (kein Punkt) | `metrics.bottomRing`, `metrics.tip` |
| Freistehende Halo-Blöcke | **5** Blöcke, max. Abstand Halo→Körper **3 Texel** | `metrics.halo` |
| Körper-BBox | x 2..12, y 6..17 = **11 × 12 Texel** (≈51,6 px Probe) | `metrics.bodyBBox` |
| Silhouetten-BBox (mit Halo) | y 4..19 = **16 Texel hoch**, max. 12 Texel breit | `metrics.silhouetteBBox` |
| Palette | 7 Farben benutzt, **alle in `PAL`**, keine Fremdfarbe | `metrics.palette` |
| 3D-Probe Herz | 75 × 74 px bei 0°/45°/90°, Gem 31 × 32 px | `facing/probe-after.json` |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig | dito |

Damit sind die AD-Befunde 1–4 mechanisch reproduziert (Deckel-Leiste, flache
Unterkante, 5 freie Halo-Blöcke, aufgeblähte BBox). Befund 5 (Palette) ist
laut Briefing **nicht** als Gate brauchbar — hier nur als Ist-Nachweis geführt.

### Gates G1–G8 (fixiert VOR der Messung, aus dem Briefing)

- **G1** Silhouette: zwei Lappen + Kerbe + Spitze (3 Toon-Stufen) — Sicht/AD.
- **G2** Deckel (flameBright im oberen Band) ≤ 2 Texel hoch **und** nicht als
  Leiste über die Breite: max. Span < max(6, Körperbreite − 4).
- **G3** Bodenring ≤ 1 Texel, unterste Silhouetten-Zeile ≤ 4 Texel (Spitze).
- **G4** Körperbreite 11–13 Texel (≈ 52–61 px), Silhouette statt 75 px enger.
- **G5** 0 freistehende FX-Blöcke, Abstand Halo→Körper ≤ 1 Texel.
- **G6** Kamerafacing/Größenkonstanz unverändert: Gem 0°/45°/90° 0 px Diff,
  Herz-Seitenhöhe 90° > 0 (Vorwert 75 px, ±1 px).
- **G7** 0 JS-Fehler, `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npm test` grün.
- **G8** art-director ≥ 3,5/5 auf dem Herz (3 Azimut-Crops); 3,0–3,4 wird als
  Restpunkt dokumentiert, keine Gate-Anpassung.

Ist-Stand gegen die Gates: **G2 FAIL** (Deckel-Leiste 8 Texel), **G5 FAIL**
(5 freie Halo-Blöcke), G3/G4 formal PASS (G3 aber ohne echte Spitze: die
unterste Zeile ist ein 4-px-glow-Band). G1/G8 offen (Sicht).

## K1 — Herz-Körper umzeichnen (`drawHeart`, Commit 4259db433)

Silhouette jetzt als explizite Spans je Reihe statt Breitenleiter: Lappen-
spitzen y0 (`[2,4]` + `[7,9]`, Kerbe 2 Texel), volle Breite y2..y7, Taper
y8..y13 auf einen 2-Texel-Punkt. Deckel-Leiste und Bodenband sind entfernt,
die Flamme sitzt als **1 Zeile × 2 Texel `flameBright` im Kerbengrund**.
Zellgeometrie unverändert (Fenster x 0..15, `ox = 96`, Höhe 0,9 m).

## K2 — Halo anliegend (Commit ee5ea714a)

Der Halo wird nicht mehr als Liste von Hand gesetzt, sondern aus der
**Körpermaske** generiert (4er-Nachbarschaft, Konkavität „Kerbe“ über die
Zeilen-Min/Max-Spanne ausgespart). Ergebnis: 0 freistehende FX-Komponenten,
max. Abstand Halo→Körper 1 Texel (vorher 5 Blöcke / 3 Texel). Rim-Glint
`lanternWhite` 1 Texel auf dem Körper; Schattenseite des Rings zwei
Palettenschritte tiefer (`flame` statt `glow`).

## K3 — Messung + Sichtfix (Commit 659887a74)

### Sichtbefund aus den AD-Crops (0/45/90°), der in keiner Metrik auftauchte

Der **Rim-Glint war ein Loch**: die Pickup-Shader-Regel
`sparkle = step(0.94, c.r) * step(0.8, c.b)` erkennt `lanternWhite`
(1,000/0,973/0,902) als Sparkle und verwirft den Pixel in **~70 % der Frames**
(`blink < 0.5`). Im gerenderten Herz war an der Glint-Position ein
1-Texel-Loch in Hintergrundfarbe zu sehen (alle drei Azimut-Crops, 5×-Zoom).
Fix: `if (cell != 3.0 && sparkle > 0.5 && blink < 0.5) discard;` — die
Gem-Zellen 0..2 und Elite (4) blinken unverändert, das Herz behält seinen
stehenden Glint. Zusätzlich entfernt: die 2 diagonalen Innen-`glow`-Texel
(lasen im 3D-Render als zwei freistehende gelbe Blöcke „Konfetti“) und der
2×2-`emberOrange`-Glasblock (las als brauner Fleck/Fremdkörper) — ersetzt
durch ein 1-Texel-`emberOrange`-Streiflicht auf der unteren linken Flanke.

### Nachher-Profil (`profile-after.json`, Zelle 3, 16er-Fenster)

| Größe | Vorher (K0) | Nachher (K3) | Gate |
|---|---|---|---|
| Deckel `flameBright` | 2 Zeilen, max. 8 Texel (37 px Leiste) | **1 Zeile, 2 Texel** (Flamme im Kerbengrund) | G2 PASS |
| Bodenring | 1 Zeile + 4-px-glow-Band | **0 Zeilen**, Spitze 2 Texel | G3 PASS |
| Körper-BBox | 11 × 12 Texel | **12 × 14 Texel** (56,3 px in Probe) | G4 PASS |
| Silhouetten-BBox | 16 hoch, 12 breit (Halo lose) | 16 hoch, **14 breit**, 0 freie Blöcke | G4/G5 PASS |
| Halo | 5 freie Blöcke, Abstand 3 Texel | **0 Blöcke, max. 1 Texel** | G5 PASS |
| Palette | 7 Farben, 0 fremd | 8 Farben, **0 fremd** (`onlyPalette: true`) | Nachweis |

Zum Vergleich mit dem Briefing-G4 („Körperbreite ~57 px statt 75“): die 12
Texel Körperbreite sind im Probe-Render **56,3 px**. Die alten 75 px waren die
**Halo-BBox des Sprites** (75 × 74 px gerendert, Halo blähte die Messung auf);
nach dem Fix rendert das Herz 75 px hoch × **65 px breit** (Silhouette mit
1-px-Halo), der Körper allein 56,3 px.

### G6 Kamerafacing (eigene Kopie `scripts/m11-pickups-facing-probe-lane.mjs`)

`comparison`: `gem_dH_0 = 0`, `gem_dH_45 = 0`, `heart_dH_0 = 0`,
`heart_dH_45 = 0`, Gem-Seitenhöhe 100 %, Herz-Seitenhöhe 75 px (100 %),
`calls 1→1`, `textures 1→1`, p95 identisch, Fingerprint identisch.
**Ehrliche Grenze:** das mitkopierte Gate `G4_frontalVisible` (Gem **und** Herz
≥ 60 px) ist im *Vorher- und Nachher-Lauf* `false`, weil der kleine Gem nur
31 px hoch rendert — ererbte Schwelle der Vorlane, **keine Regression dieser
Lane** (Werte vorher = nachher). Das Briefing-G6 (Gem 0 px Diff, Herz-Seite
> 0) ist erfüllt.

## K4 — Tests, Doku, Abschluss

`tests/m11-pickups-herz-optik.test.ts` (10 Tests) pinnt die Gates mechanisch
gegen die **gezeichnete** Zelle 3 (Canvas-Stub über `makePickupAtlasTexture`,
Muster `tests/fx-light-pickups-chest.test.ts`), nicht gegen die Render-BBox:

- Zellgeometrie: 32er-Zelle, 5 Zellen, Herz = Zelle 3, Höhe 0,9 m, alle Pixel
  im 16er-Fenster (x 0..15).
- G1: Kerbe ≥ 2 Texel in der obersten Körperzeile, in der zweiten Zeile sitzt
  nur `flameBright`; unterste Silhouetten-Zeile ≤ 4 Texel und monoton schmaler.
- G2: 0 `flameBright` über dem Körper, obere Flamme 1 Zeile × max. 2 Texel.
- G3: 0 `flameBright` unter dem Körper, Spitze ≤ 4 Texel.
- G4: Körper 12 Texel breit, 12–15 hoch, Silhouette mit Halo 14 breit / 16 hoch.
- G5: 0 freistehende FX-Komponenten (4er-Nachbarschaft), max. Chebyshev-Abstand
  Halo→Körper ≤ 1 Texel, Halo vorhanden; genau 1 `lanternWhite`-Glint, von
  Körperpixeln umgeben.
- Palette: alle Pixel in `PAL`, 0 Fremdfarben; 3 Toon-Stufen im Körper.
- Kosten: 5 Zellen im Atlas, Herz ≤ 200 `fillRect` (kein Aufblähen).

Zusätzlich pinnen zwei fremde Testdateien den neuen Shader-Stand
(Vertragsänderung dokumentiert, Farbmenge-Assertion unverändert):
`tests/fx-light-pickups-chest.test.ts` (580 Ops, sha256 `d743d0c0…`) und
`tests/render3d-pickups-sparkle-tor.test.ts` (Sparkle-Discard gilt für alle
Zellen außer der Herz-Zelle 3).

### Belege (`~/games/.evidence/m11-render3d-pickups-herz-optik/`)

- `profile-before.{json,png}` / `profile-after.{json,png}` — Zeilenprofil der
  Zelle 3 vor/nach (`scripts/m11-pickups-herz-probe.mjs`)
- `facing/probe-before.json`, `facing/probe-after.json` — 3D-Probe
  (`scripts/m11-pickups-facing-probe-lane.mjs`), 0 JS-Fehler, Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
- `cell-heart-12x.png`, `cell-heart-3x.png` — Zelle 12×/3× nearest
- `facing/pickups-after-heart-{0,45,90}.png` + Kontaktbogen

Abnahme-Bilder im Repo: `shots/abnahme/m11-pickups-herz-{0,45,90}.png`,
`…-kontaktbogen.png`, `…-cell-12x.png`, `…-facing-after.json`.

## G8 — art-director-Urteil: **3,6 / 5 PASS** (Ziel ≥ 3,5)

Geprüft wurden die 3 Azimut-Crops, der Kontaktbogen und die 12×-Atlas-Zelle
(4×/5× nearest). Teilnoten: Silhouette **4,0** (zwei Lappen, 2-Texel-Kerbe,
2-Texel-Spitze; flache Lappenoberseite, 12:14 wirkt breit), Toon/Licht **3,4**
(3 Stufen, Licht oben links, kein Pillow-Shading; Schattenseite harter
2-Texel-Streifen), Halo/Kontur **3,0** (technisch korrekt: 1 Texel, anliegend,
Kerbe ausgespart, 0 freie Blöcke — optisch dominiert der geschlossene
Creme-Ring), Lesbarkeit 75 px **4,5**, Palette **3,6**.

**Ehrliche Einschränkung (vom AD benannt):** die drei Azimut-Crops 0/45/90
sind byte-identisch (md5 `875e1e4…`) — ein kamerafrontales Billboard zeigt
per Konstruktion immer dieselbe Ansicht. Der Beleg für Kamerafacing ist die
Messung (`heart heightPx 75` bei 0/45/90, gültiger Renderer-String), nicht
drei verschiedene Bilder. G8 gilt damit als erfüllt, ohne dass die Cropfolge
mehr beweist als Invarianz.

### Offene Punkte (AD „Kann“, nicht blockierend → nicht in dieser Lane gebaut)

1. Kerbe/Flamme: die 2×1-`flameBright`-Leiste am Kerbengrund liest bei 3× wie
   ein Apfelstiel — Kerbe 3 Zeilen tief, Flamme 1 Texel schmaler/tiefer.
2. Halo-Schattenrand liegt in `flame` (#CF6B26 → im Render #F73204), also
   warme Kante auf der Schattenseite — auf `blood`/`emberShadow` umstellen.
3. Schattierung: hotRed-Bereich 1–2 Texel größer, rechtes Schattenband in
   1-Texel-Stufe brechen statt gerader 2-Texel-Kante.
4. Proportion 12:14 → 12:15 (klassischer).
5. Probe rendert 16 Texel auf 75 px = 4,69 px/Texel (4/5-px-Mix im Halo);
   für Belege ganzzahlig (4× oder 5×) rendern. Betrifft nur die Probe, nicht
   das Sprite (in-game skaliert die 3D-Welt).

Diese Punkte sind Politur oberhalb der 3,5-Schwelle; der abgenommene Stand
bleibt unverändert, damit das AD-Urteil auf genau dem committeten Artefakt
beruht.

## G7 — Abschlussbelege

- `npx tsc --noEmit` rc=0
- `npm run build` rc=0 (nur die bekannte Chunk-Size-Warnung)
- `npx vitest run` **569 Dateien / 6155 Tests grün**
- 3D-Probe: `G2_errors: []` (0 JS-Fehler), Renderer
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
- Kosten: 1 Draw-Call / 1 Textur unverändert, p95 0,1→0,1 ms,
  Fingerprint identisch (kein Verhaltenseingriff)
