# m11-render3d-props-band-dither — Dither am Band-Rand der Requisiten

**Status: laeuft.** Auftrag: offener Punkt 2 der Lane
`m11-render3d-laternenpool-kontur` — `materials.ts` (`applyToonBands`, Props) hat
dieselbe harte Bandschwelle wie der Pool vor dem Dither-Fix; an nahen Requisiten
liest sie als 4–8-px-Plateau mit 1-px-Sprung. Dieselbe Technik (deterministischer
Bayer-4x4-Dither, weltgekoppelt) soll hier fuer Props greifen, ohne Pool/Terrain
zu veraendern.

Grenzen VOR der Messung fixiert (Briefing): `stairs.share_ge4_pct <= 1,5 %`,
`stairs.median_px <= 2` bei 1280 und 640, Bodenpool-Kontrolle Kern-Luma +-3 /
`warm_pct` +-1 pp, Draw-Calls +0, 0 JS-Fehler, Renderer Mesa/ANGLE.

## Werkzeug-Freigabe (12.12., echter Werkzeug-Defekt, 2-Satz-Repro)

Die Probe (`scripts/m11-props-band-probe.mjs`) war nach dem 4. Arbeitsedit
eingefroren. **Repro:** Die Messgroesse `stairs` zaehlte Luma-Laeufe mit Toleranz
2 entlang von Radialstrahlen — das ist die *Breite* der Bandplateaus, nicht die
Stufe der Band-Isolinie; am Ist gemessen ergab das `median 3 px / p90 7 px /
share_ge4 46,6 %` (1280, `?mock=1`), waehrend die Vorgaenger-Lane fuer dieselbe
Groesse am Pool 2,8 % hatte. **Fix (EIN Edit, keine Gate-/Schwellen-/Crop-
Aenderung):** `stairs` misst jetzt die Isolinie selbst — je Zeile/Spalte wird
innerhalb der NEAR-Prop-Maske der staerkste Luma-Sprung (>= 8) gesucht (der
Band-Rand); bleibt seine Position ueber Folgezeilen/-spalten gleich (|dx| <= 0,5
px), ist das ein 1-px-Sprung mit Plateau-Laenge = Lauf in px. Der alte
Radial-Luma-Wert bleibt als Diagnose `stairs_plateau_ray` erhalten.

## K0 — Repro + Baseline (vorher)

Probe: `scripts/m11-props-band-probe.mjs`, Pfad `?res=host&mock=1`
(deterministische Mock-Welt, Seed 1337), Frame eingefroren (rAF-Queue, dt = 0),
Kamera `game`, Held versteckt, Lichtbaender aktiv (Default-Post/LUT).
Pose-Suche: Position mit den meisten soliden Requisiten <= 4,8 m im Blickfeld;
gewaehlt: `moor-wurzel` + `ruinen-mauer-fragment` + `ruinen-obelisk` +
`ruinen-saeule-geborsten` (4 solide Requisiten <= 4,8 m, 1280-Lauf).

**Repro-Status: Reproduziert, aber schwach.** Zwei Belege:

1. Mechanismus vorhanden: alle 8 Prop-`MeshToonMaterial` tragen nach dem
   Material-Patch-Lauf `userData.lfToonBands = true` (Diagnose-Lauf, 200 rAF nach
   `propsReady`; 18 der 26 Prop-Materialien sind `MeshBasicMaterial`, also
   emissiv und bewusst ohne Band). Die harte Schwelle in `applyToonBands` ist
   damit im ausgelieferten Pfad aktiv — aber erst ab dem naechsten
   `MATERIAL_PATCH_INTERVAL_FRAMES`-Tick (`lights.ts:373`, alle 60 Frames).
2. Messung der Isolinie (Definition oben): 1280 `median 1 px / p90 2 px /
   `share_ge4_pct` 1,9 %`; 640 `median 1 / p90 2 / 2,5 %`. Das liegt in der
   Groessenordnung des Briefing-Ist (~2,8-8 %), ist aber klein — und die
   FERN-Kontrolle (8-16 m, Bandstufe 0) liegt mit 2,4 % (1280) bzw. 3,0 % (640)
   in derselben Groessenordnung. Die Metrik ist also teilweise
   textur-/silhouettendominiert, nicht rein Bandrand. Grenze der Messung, ehrlich
   notiert: der Anteil der Bandrand-Plateaus an `share_ge4_pct` ist nicht
   separierbar; belastbar ist nur die Differenz Vorher/Nachher.

| Metrik | 1280x720 vorher | 640x360 vorher | Gate |
|---|---|---|---|
| stairs.median_px (NEAR <= 5 m) | 1 | 1 | <= 2 |
| stairs.p90_px | 2 | 2 | – |
| **stairs.share_ge4_pct** | **1,9** | **2,5** | <= 1,5 |
| stairs_far.share_ge4_pct (8-16 m, Kontrolle) | 2,4 | 3,0 | unveraendert |
| stairs_plateau_ray.share_ge4_pct (alte Definition, Diagnose) | 35,0 | 17,3 | – |
| Kern-Luma Laternenpunkt | 75,47 | 74,47 | +-3 |
| warm_pct | 1,8 | 1,9 | +-1 pp |
| Ringstufen / value_steps | 6 / 6 | 6 / 6 | >= 3 |
| Draw-Calls | 57 | 57 | +0 |
| Determinismus (SHA-256, 2x Schritt dt=0) | gleich | gleich | pixelgleich |
| JS-Fehler | 0 | 0 | 0 |
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) | dito | kein SwiftShader |

Abbruchkriterium aus dem Briefing („share_ge4 2,8-8 %") ist NICHT erreicht —
deshalb bleibt die Karte in Arbeit: der Fix wird gebaut und die Nachher-Messung
entscheidet ueber PASS/FAIL gegen `<= 1,5 %`. Belege:
`~/games/.evidence/m11-render3d-props-band-dither/propsband-vorher-{1280x720,640x360}-summary.json`
plus `-ref.png`, `-propsaus.png`, `-crop4x.png`.
Abnahme-Bilder (git): `shots/abnahme/m11-props-band-vorher-1280x720-crop4x.png`,
`…-640x360-crop4x.png`.

## K1 — Fix

_(folgt.)_
