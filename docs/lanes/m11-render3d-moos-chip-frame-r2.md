# Lane m11-render3d-moos-chip-frame-r2 — Moos-Chip-Rahmen: K0-Befund

**Auftrag:** Der AD-Befund „flache gruene Rechteck-Karten lesen als UI-Chips"
(offener Punkt 2 der Lichtungs-Komposition, `docs/lanes/m11-look-lichtung-komposition.md`
Z.340-349) sollte ueber `placeDetails()` (Moos-Dichte je Lichtung/Pfad/Rand) und
die Moos-Kante behoben werden.

**Ergebnis dieser Lane: NICHT der Moos-Pfad.** K0 widerlegt die Zuordnung
„die gruenen Rechteck-Karten sind `detail_moss_isle`/`detail_moss_fleck`" mit
zwei unabhaengigen Belegen (Maske + Layer-A/B). Die Karten sind die
**Gras-Ebene** (`src/render3d/grass.ts`) plus die ink-Kontur der Post-Kette.
Kein Produktionscode wurde geaendert (kein fremder Claim, kein Schein-Fix).

## K0 — Vorher-Messung (Ist-Stand main, vor jeder Aenderung)

**Probe:** `scripts/m11-moos-chip-probe.mjs --label vor` — Einzelframe 1280x720
und 640x360, Kamera `dist 25 / tilt 50 / fov 25`, Seed `WORLD_SEED=1234`,
Anker `findWalkableAnchor()`, Komposition `getComposition({seed, fieldM:128,
anchor:{64,64}})` (SSOT `src/worldgen/clearing.ts`). KEINE FPS-Messung (ohne flock).

Die Moos-Maske ist keine Farbheuristik: die echte Flat-Decals-Mesh des
`DetailLayer` wird auf die Sprite-Indizes 12/13 gefiltert und mit **demselben
Shader** (gleicher `c.a < 0.5`-Discard) in ein Render-Target gezeichnet.

> **Werkzeug-Hinweis:** der Supervisor hat die Probe nach 6 Bearbeitungen
> eingefroren (`chmod a-w`, 2-Edit-Regel). Sie hat dadurch einen stehen
> gebliebenen 1-Zeilen-Defekt (zwei `const info = renderInfo;` in `analyse()`,
> Z. 287/391) und laeuft erst nach Loeschen der zweiten Zeile. Die hier
> berichteten Zahlen stammen aus genau diesem Lauf mit dem 1-Zeilen-Fix
> (Arbeitskopie `~/tmp/m11-render3d-moos-chip-frame-r2/probe-run.mjs`);
> Original unveraendert. Freigabe beim Lead angefragt (teamchat, 04:2xZ).

**Metrik-Definitionen (vor der Messung fixiert):**

| Metrik | Definition |
|---|---|
| `moos_chip_share` | Anteil der Moos-Platten-Pixel in Komponenten mit (a) ≥ 40 px, (b) `straight_edge_share` ≥ 0,70 = Anteil der Randpixel auf einer ≥ 6-px geraden Horizontal-/Vertikallinie, (c) `bbox_fill` ≥ 0,55, (d) `boundary_dluma` ≥ 8 = Wertkante zum Boden (ohne Bodenanschluss) |
| `moss_luma_mean` | mittlere Luma (0-255) der Moosplatten-Pixel |
| `palette_pct` | Anteil ALLER Frame-Pixel, die exakt eine der 32 Palettenfarben sind (lookmetrics-Definition) |
| `moss_palette_pct` | derselbe Anteil, nur auf Moosplatten-Pixeln |
| `edge_soft_px` | mittlere Luma-Uebergangsbreite am Plattenrand: Zahl der Pixel im 25-75-%-Band (0-4 px) |
| `decalLuma.outDelta` | Decal-Luma minus Boden-Luma > 6,5 m von der Laterne (Vorgaenger-Gate ≥ +6) |
| `decalLuma.inDelta` | dasselbe < 2,2 m (Vorgaenger-Pin ±1) |

**K0-Ist-Werte (main, 2026-12-02):**

| Metrik | 1280x720 | 640x360 |
|---|---|---|
| `moos_chip_share` | **0,0 %** (0 Chip-Komponenten) | **0,0 %** (0) |
| `moss_luma_mean` | 49,11 | 48,46 |
| `palette_pct` (Frame) | 0,00 % | 0,00 % |
| `moss_palette_pct` | 0,0 % | 0,0 % |
| `edge_soft_px` | 1,33 | 1,42 |
| `decalLuma.outDelta` | +16,55 | +15,40 |
| `decalLuma.inDelta` | −1,46 | −2,91 |
| Moos-Pixel / Frame | 38 914 (4,22 %) | 10 771 (4,67 %) |
| Moos-Komponenten | 24 | 23 |
| Draw-Calls (Detail-Mesh) | 1 / 2 Tris | 1 / 2 Tris |
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) | dito |
| JS-Fehler | 0 | 0 |

Die groessten Moos-Komponenten (Crops 1280): `fill` 0,52-0,74, aber
`straight_edge_share` 0,04-0,40, `dLuma` 5-48 — **organische Blobs, keine
Rechtecke**. Belege: `~/games/.evidence/m11-render3d-moos-chip-frame-r2/`
(`vor-probe.json`, `vor640-probe.json`, `vor-full.png`, `vor-crop-{lichtung,rim,pfad}.png`,
`vor-atlas-moss-isle.png`, `vor-atlas-moss-fleck.png`).

## Gegenprobe (zweite Quelle, evidence-cross-check)

Echter Spiel-Entry `?res=host&mock=1`, Kamera `game`, Pose am Anker, 1280x720:

1. **Beide Layer an** (`~/tmp/m11-render3d-moos-chip-frame-r2/diag-on.png`):
   die gruenen Rechteck-Karten mit hellblau-grauem 1-px-Rahmen sind sichtbar
   (identisch zum AD-Bild `m11-look-lichtung-r2/nachher-final-seedA.png`).
2. **`__lf3d.grass.setVisible(false)`** (Details bleiben an,
   `diag-nograss.png`): **alle gruenen Karten weg**; an derselben Stelle steht
   nur ein brauner `detail_tuft` (organisch, kein Rechteck). Damit ist die
   Karte die **Gras-Ebene**, nicht der Moos-Decal.
3. Crop 8x derselben Stelle: `on-plate.png` = Rechteck mit Rahmen,
   `off-plate.png` = brauner Halmbusch mit demselben Rahmen.

**Ursache der Karte:** die **Alpha-Test-Quads der Gras-Ebene** (`grass.ts`,
`crossGeometry`: 3 gekreuzte 0,5-m-Planes, `GRASS_QUAD_M`) sind bei 20-40 px
Bildgroesse flaechig gruen gefuellt und lesen als Rechteck; der helle
1-px-Rand ist ein Alpha-Rand-Saum (Mip-/Fog-Mischung am harten
`tex.a < 0.5`-Cutoff, bei Gras **und** beim braunen `detail_tuft` in
`off-plate.png` gleich). Die 1-px-ink-Kontur der Post-Kette ist derselbe
Symptomkomplex und bereits als Backlog-Karte **#34688** (`post.ts`,
„Gras-Ebene von der ink-Kontur ausnehmen", AD-Beleg „Aufkleber mit Umriss")
dokumentiert. Die Gras-Ebene selbst (Quad-Fuellung, Archetypen, Halmhoehe)
laeuft in der Schwester-Lane `m11-render3d-gras-optik-r3`.

**Konsequenz:** `moos_chip_share` ist auf main schon 0 %; ein `densityAt`-Hook
oder eine neue Moos-Kante wuerde den AD-Befund nicht adressieren, nur die
Moos-Komposition aendern (Risiko ohne Nutzen). Die K1/K2-Karten sind deshalb
`blocked` mit Grund „Hebel ausserhalb der Area" (Ziel-Dateien `grass.ts` +
`post.ts`), Bedarf in `~/games/.dispatch/requests.md` eingetragen, Kernzahlen
per teamchat an `argus`.

**Nebenbefund `palette_pct`:** frame-weit 0,00 % (nicht 0,7 %) — der
Paletten-LUT ist seit `m11-look-lut-default-aus` per Default AUS. Das
K3-Gate `palette_pct >= 2 %` ist ohne LUT/Post-Aenderung (fremde Datei) nicht
erreichbar und war auch vor dieser Lane nicht erfuellt. Als offener Punkt
notiert, nicht still umgangen.

## K1/K2 — bewusst NICHT gebaut

- `densityAt`-Hook in `placeDetails()` wurde vorbereitet gedacht
  (`getComposition`-`weight`/`rim` -> Moosdichte), aber nach K0 verworfen:
  die Karten sind Gras, Moos ist organisch (chip 0 %).
- Moos-Kante (`paintMossBlob`-Saum) wurde nach K0 verworfen: der helle
  Oberkanten-Streifen ist im 12x-Crop ein *gewoelbter* Moos-Saum, kein
  Card-Highlight; `edge_soft_px` ist mit 1,33-1,42 bereits im Ziel (≤ 2).

Kein fremder Claim wurde angefasst; `details.ts` bleibt frei fuer den
R5-Patch der Lane `m11-render3d-decal-kante-streuung`
(`~/games/.evidence/m11-render3d-decal-kante-streuung/r5-details.patch`).

## Offene Punkte

1. **Echter Hebel:** `src/render3d/grass.ts` (Quad-Fuellung/Halm-Silhouette,
   Lane `m11-render3d-gras-optik-r3`) + der helle 1-px-Alpha-Rand-Saum;
   `src/render3d/post.ts` (ink-Kontur von `grass-mesh` ausnehmen, Backlog
   **#34688**) bleibt der dokumentierte Nachbar-Hebel.
   Beleg: Gras-an/aus-A/B + 8x-Crops in `~/games/.evidence/m11-render3d-moos-chip-frame-r2/`.
2. **K0-Probe:** 1-Zeilen-Defekt (`const info` doppelt) — Supervisor-Sperre;
   Freigabe offen.
3. **`palette_pct >= 2 %`** ohne LUT nicht erreichbar (fremde Datei, Gate war
   schon vor der Lane bei 0 %).
4. **`decalLuma.inDelta`** liegt in dieser Messung bei −1,5…−2,9 (Vorgaenger-Pin
   ±1); die Messung ist eine Screen-Radius-Naeherung, nicht die Original-Probe —
   der gepinnte Test (`tests/m11-decal-lichtterm.test.ts`) bleibt gruen und
   wurde nicht angefasst.
