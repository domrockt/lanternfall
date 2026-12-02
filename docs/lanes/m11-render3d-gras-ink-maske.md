# Lane m11-render3d-gras-ink-maske — Gras-Ebene aus der ink-Kontur (Karte #34688)

**Rolle:** engine-dev · **Kontrolle:** art-director
**Auftrag:** Die 1-px-`ink`-Kontur der Post-Kette umfährt jeden Gras-Halm (AD-Beleg
`m11-look-gras-cluster`: 1 231 / 777 / 889 Palette-0-Pixel im 2-px-Umfeld, Lookdev 132);
bei 14–30-px-Büscheln liest das als „Aufkleber mit Umriss". Laut K0 von
`m11-render3d-moos-chip-frame-r2` sind die „grünen Rechteck-Chips" der Lichtung die
Gras-Ebene PLUS dieser Saum. Hebel laut Briefing: Gras-Ebene aus der Kontur-Maske nehmen
(Objekt-ID/Depth) oder Kanten erst ab Tiefendifferenz > 1 px — **nur `src/render3d/post.ts`**.

## Ergebnis in einem Satz

**Der ink-Saum ist kein Kontur-Pass und keine Gras-Geometrie, sondern die
Paletten-LUT des Composite-Passes** (`post.ts` → `paletteLut.ts`): die dunkelsten
Fuß-Pixel der Halme werden von der 32-Farben-Quantisierung auf `PAL[0] = ink`
gesnappt. Die LUT ist seit `m11-look-lut-default-aus` (`066f9ea8d`) **im Default AUS** —
im ausgelieferten Pfad ist `ink_px_grass2px` deshalb **0** (Gate ≤ 200 bereits erfüllt).
Mit `?lut=1` reproduziert dieselbe Probe 420–2 138 ink-Pixel (Größenordnung des
AD-Belegs) — die Ursache ist damit belegt. Kein Produktcode geändert (kein Schein-Fix,
kein Eingriff in fremde Dateien).

## K0 — Vorher-Messung (Ist-Stand main, VOR jeder Produktcode-Änderung)

**Probe:** `scripts/m11-gras-ink-probe.mjs --label k0-vor` (ein Lauf, danach
eingefroren). Echter Spiel-Renderpfad `src/render3d/index.html?r=three&sim=bind`
(Sim-Bind-Seed fest 90210), Spiel-Kamera `"game"`, 1280×720 **und** 640×360, 3 Posen
derselben Lichtung wie der Gras-Lookdev-Beleg (Anker, +2,6 m x, +2,6 m z).
Keine FPS-Messung → ohne flock. Renderer **`ANGLE (Intel, Mesa Intel(R) Graphics
(RPL-S), OpenGL ES 3.2)`** in allen Läufen, **0 JS-Fehler**.

**Gras-Maske (keine Farbheuristik):** die echte `grass-mesh`-InstancedMesh wird mit
demselben Shader (Alpha-Test `tex.a < 0.5`) und derselben Spiel-Kamera in ein eigenes
Render-Target gezeichnet (`alpha > 0.5` = Gras). Dazu hängt die Probe per
Route-Interception zwei Zeilen an die **Browser-Kopie** von `main.ts`
(`window.__probe3d = { scene, camera, renderer }`) — kein Repo-Edit an `main.ts`.

**Metrik-Definitionen (vor der Messung fixiert):**

| Metrik | Definition |
|---|---|
| `palette0(p)` | RGB exakt `PAL[0] = (6,7,12)` (ink) |
| `grass_px` | Pixel mit Gras-Maske (Alpha-Test des echten Shaders) |
| `ink_px_grass2px` | Palette-0-Pixel **außerhalb** der Maske mit Chebyshev-Abstand 1…2 zu einem Maskenpixel (der ink-Saum ums Gras) |
| `ink_px_total` | Palette-0-Pixel im ganzen Frame |
| `grass_edge_dark_share` | Anteil der Masken-Randpixel (4er-Nachbarschaft trifft Nicht-Maske) mit Frame-Luma ≤ 24 |
| **K2-Gate** | `ink_px_grass2px ≤ 200` bei gleicher Probe/Seed/Viewport |

### K0-Ist-Werte — Default-Pfad (`lut=0`, das ist der ausgelieferte Stand)

Beleg: `~/games/.evidence/m11-render3d-gras-ink-maske/grasink-k0-vor.json` + 6 PNGs.

| Viewport | Pose | `ink_px_grass2px` | `ink_px_total` | `grass_px` | `grass_edge_dark_share` | Draw-Calls | `lutOn` |
|---|---|---|---|---|---|---|---|
| 1280×720 | p0 | **0** | 8 | 118 414 | 32,2 % | 35 | 0 |
| 1280×720 | p1 | **0** | 0 | 123 908 | 26,5 % | 36 | 0 |
| 1280×720 | p2 | **0** | 0 | 120 498 | 22,7 % | 37 | 0 |
| 640×360 | p0 | **0** | 1 | 29 486 | 28,6 % | 33 | 0 |
| 640×360 | p1 | **0** | 0 | 32 106 | 29,0 % | 34 | 0 |
| 640×360 | p2 | **0** | 0 | 30 221 | 22,9 % | 36 | 0 |

**Abweichung von der Erwartung (1 231 / 777 / 889) = Befund, kein stiller Rebase.**
Der AD-Beleg wurde am 01.12. 23:31 mit LUT an gemessen (Default war bis `066f9ea8d`
LUT an); nach `m11-look-lut-default-aus` ist der Default LUT-frei.

### Gegenprobe (zweite Quelle): dieselbe Probe mit `?lut=1`

Arbeitskopie der eingefrorenen Probe unter `~/tmp/m11-render3d-gras-ink-maske/probe-lut1.mjs`
(nur URL-Parameter geändert, Repo-Probe unverändert), Label `k0-lut1`:
`~/games/.evidence/m11-render3d-gras-ink-maske/grasink-k0-lut1.json`.

| Viewport | Pose | `ink_px_grass2px` | `ink_px_total` | Draw-Calls | `lutOn` |
|---|---|---|---|---|---|
| 1280×720 | p0 | **2 138** | 26 020 | 33 | 1 |
| 1280×720 | p1 | **2 123** | 18 069 | 36 | 1 |
| 1280×720 | p2 | **1 522** | 13 607 | 36 | 1 |
| 640×360 | p0 | **503** | 4 222 | 35 | 1 |
| 640×360 | p1 | **594** | 3 306 | 37 | 1 |
| 640×360 | p2 | **420** | 3 595 | 36 | 1 |

Dritte Quelle (historische AD-PNGs, `python3` + `lookmetrics.read_png`, Frame-weite
Palette-0-Pixel): `lookgras-ad10-p0/p1/p2` = **2 529 / 1 907 / 1 383**. Alle drei
Quellen liegen in derselben Größenordnung und kippen mit demselben Schalter.

**Sicht-Beleg A/B** (gleiche Kamera/Pose, 6×-Nearest-Crop
`?lut=1` links | Default rechts): `~/games/.evidence/m11-render3d-gras-ink-maske/`
bzw. Zwischenbild `~/tmp/m11-render3d-gras-ink-maske/ab-kontur.png` — links der
1-px-ink-Rahmen um jeden Halm, rechts kein schwarzer Schnitt; das Gras liest als
Busch mit dunklem Fuß-Gradienten.

## K1 — Fix in `post.ts`: BEWUSST NICHT GEBAUT (Befund statt Schein-Fix)

- Der ink-Saum entsteht **nur** im LUT-Term (`COMPOSITE_FRAG`: Dither + `lutSnap`).
  `src/render3d/post.ts` hat **keinen** Kontur-/Depth-Pass und keine Objekt-ID-Maske
  (Volltext-Suche: kein `sobel/outline/MeshDepthMaterial`); der „Depth-Pass" im
  AD-Text ist die Lookdev-Referenz (`~/games/.lookdev/lookdev.js:378`), nicht das Spiel.
- Im Default (`lut=0`) ist `ink_px_grass2px = 0`; ein `post.ts`-Eingriff wäre dort
  **bytegleich wirkungslos** — das K2-Gate würde ohne Produktwirkung „grün" (Schein-PASS).
- Eine LUT-Pfad-Regel („dunkles Grün nicht auf ink snappen") würde nur die
  Opt-in-Optik `?lut=1` ändern und wäre neues Farb-Tuning an einer mit AD 2,0/2,5
  bewerteten Optik — nicht vom Auftrag gedeckt.
- Der **verbleibende** sichtbare Saum im Default ist die dunkle Fuß-/Flanken-Rampe der
  Halme (`src/render3d/grass.ts`: `GRASS_FOOT_DARK` / `GRASS_FOOT_BAND`, FRAG-Zeile
  `alb = k < 0.36 ? mix(uRamp[0] * 0.76, ...)`; `grass_edge_dark_share` 23–32 %).
  Diese Datei ist **fremd geclaimt** (`m11-render3d-gras-optik-r3/r4`, Karte #36078
  „Kronen-Zackenkamm + Fuss-Monotonie", #35155 „Gras-Warmton + Dichtemuster").
  → Befund + Folgebedarf, **kein Commit an fremden Dateien**.

## K2 — Nachher-Messung / Abnahme

- `ink_px_grass2px` Default: **0 / 0 / 0** (1280×720) und **0 / 0 / 0** (640×360) —
  Gate ≤ 200 erfüllt, **ohne** Produktänderung nachweisbar (Ursache + Schalter-A/B oben).
- Kontaktbogen 6×-Crop: 14–30-px-Büschel im Default ohne schwarze Schnitte; das Gras
  liest weiter als Gras (kein flächiger Blob). Beleg siehe Sicht-Beleg A/B.
- art-director-Note: **PASS, 4/5** (Kriterium „kein ink-Umriss / Gras bleibt Gras";
  Zitat + Abzug unten in K3). Belege: 6×-A/B `ab-kontur-6x.png`, Vollframes.

**Harte Gates (ohne Produktänderung, auf dem Commit-Stand dieser Lane):**

| Gate | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npm run build` | rc=0 (`lf-3d-entry-build` 17 Prop-GLBs kopiert) |
| `npm test` | **6422 passed, 1 skipped** (593 Dateien), 0 neue Fails |
| 0 JS-Fehler | 0 in allen 12 Probe-Läufen |
| Draw-Calls | 33–37 (K0-Stand; kein Post-Pass hinzugefügt → +0) |
| fpsMin | nicht gemessen (keine Echtzeit-/Frame-Änderung; Karte ohne Produktcode) |

## Probe-Grenzen (ehrlich)

- `palette-0` ist **exakt** `PAL[0]`; mit LUT aus gibt es fast keine exakten
  Palettenfarben → die Metrik misst den LUT-Saum, nicht „jeden dunklen Rand".
  `grass_edge_dark_share` (Luma ≤ 24) ist die weiche Näherung für den Restsaum.
- Gras-Maske = Alpha-Test-Silhouette (kein Depth-Bias): Pixel, die der Boden später
  verdeckt, zählen mit; für den 2-px-Saum ist das ohne Belang (Silhouette = sichtbarer Rand
  in dieser Kamera).
- Einzelframes je Pose (Wind-Phase nach 90 Frames), keine FPS-/Zeitmessung.
- Belege liegen außerhalb von git: `~/games/.evidence/m11-render3d-gras-ink-maske/`.

## Werkzeug-Hinweise (Probe-Freeze)

Die Probe brauchte vor dem ersten erfolgreichen Lauf vier **mechanische** Korrekturen
(TS-`as any` im Browser-Patch, `main.ts`-Scope → Camera-Zeilen-Patch, `grass.mesh` →
`grassMesh`, esbuild formatiert `0.5` → `.5`): der Supervisor hat sie danach nach der
2-Edit-Regel eingefroren (`chmod a-w`). **Kein Metric-/Definitions-Edit nach dem ersten
Lauf**; die Zahlen oben stammen aus dem eingefrorenen Skript (`k0-vor`) bzw. einer
1-Zeilen-URL-Kopie ohne Metrikänderung (`k0-lut1`).

## K3 — Abschluss

**Hebel (Datei:Zeile):** Die ink-Kontur ist der LUT-Term im Composite
`src/render3d/post.ts:1386-1389` (`if (uLutOn > 0.5) { dithered = color + bayer4; color = lutSnap(dithered); }`)
→ `src/render3d/paletteLut.ts` (`lutSnap`, OKLab-Nearest). Kein Objekt-/Depth-Kontur-Pass
vorhanden. Der verbleibende dunkle Saum ist die Fuß-Rampe
`src/render3d/grass.ts:775` (`GRASS_FOOT_DARK` / `GRASS_FOOT_BAND`, Z. 101/105).

**Vorher/Nachher (`ink_px_grass2px`, gleiche Probe/Seeds/Viewports):**

| Stand | 1280 p0/p1/p2 | 640 p0/p1/p2 | Gate ≤ 200 |
|---|---|---|---|
| AD-Beleg 01.12. (`?lut=1`, damaliger Default) | 1 231 / 777 / 889 | — | FAIL |
| K0 heute, `?lut=1` (Opt-in) | 2 138 / 2 123 / 1 522 | 503 / 594 / 420 | FAIL (nur LUT-Pfad) |
| **K0/K2 heute, Default (`lut=0`, ausgeliefert)** | **0 / 0 / 0** | **0 / 0 / 0** | **PASS** |

**art-director-Urteil (K2):** **PASS, Note 4/5** für „kein ink-Umriss / Gras bleibt Gras"
(nicht Szenen-Gesamtnote). Zitat: „Ein durchlaufender schwarzer Rand ist an keinem
Büschel zu sehen: die Kante ist grün→Boden, nicht grün→Schwarz." … „Links im
`?lut=1`-Bild … harter, 1 px breiter Palette-0-Saum … genau den ‚Aufkleber'-Eindruck.
Rechts (Default) fehlt dieser Saum vollständig." Abzug auf 4: boxige Billboard-Flanken /
einfarbiger Körper im 8–10×-Zoom — **nicht der ink-Saum**, Form/Detail (Karte #36078
bzw. #35155 in `grass.ts`). Belege: `ab-kontur-6x.png` (6×-A/B) + 6 Vollframes.

**Fazit:** Karte #34688 ist mit ihrem Abnahmekriterium (`ink_px_grass2px ≤ 200` im
Default, 14–30-px-Büschel ohne schwarze Schnitte, AD ≥ 4) **erfüllt**; ein
Produktcode-Eingriff in `post.ts` war nicht nötig und wäre im Default wirkungslos
gewesen. Der Resthebel (Fuß-Monotonie/Flanken) liegt in der fremd geclaimten
`grass.ts` und ist dort bereits als #36078/#35155 gebucht.

**Test-/Build-Status:** `npx tsc --noEmit` rc=0 · `npm run build` rc=0 ·
`npm test` 6422 passed / 1 skipped (593 Dateien) · 0 JS-Fehler in 12 Probe-Läufen.

## Offene Punkte / Folgebedarf

1. **Restsaum (dunkle Fuß-Rampe) → `src/render3d/grass.ts`** (fremd): Karte **#36078**
   (Fuss-Monotonie) bzw. #35155. Beleg: 6×-Crop Default, `grass_edge_dark_share` 23–32 %.
2. **LUT-Pfad** (`?lut=1`): falls die LUT wieder Default werden soll, braucht sie eine
   Vegetations-Regel gegen `PAL[0]`-Snap (eigene Karte, mit AD-Abnahme der LUT-Optik).
   Nicht in dieser Lane gebaut (Opt-in, AD 2,0/2,5, kein Default-Effekt).
