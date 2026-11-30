# Lane m11-render3d-coven-gruppe (Grafik-Todo v2, Zeile 2.6)

Ziel: Coven-Boss (Priesterin + 2 Akolythen) als **Gruppe** im echten Renderer
messen und belegte Mängel an der Gruppen-/Platzierung in `src/render3d/bosses.ts`
fixen. Kein Re-Forge, keine Rezept-Änderung, keine `main.ts`-Änderung.

Karten: #28178 (K1 Vorher) · #28179 (K2 Fix) · #28180 (K3 Pins) ·
#28181 (K4 Nachher + AD) · #28182 (K5 Doku + .lane-done).

## Messaufbau

`scripts/m11-coven-gruppe-probe.mjs` startet Vite + Chromium (ANGLE/EGL, iGPU),
baut die echte Szene (`WorldField` + `LightsRig`) und `CovenGroupLayer`
(drei Forge-Billboards aus `public/v2/bosses/coven/composition.json`
`forgeParts`). Zwei Kameras:

- `game`: `CAM_SETUP.game` (dist 25, tilt 50°, fov 25, lift 0,6) — Texel-Snap wie
  `bootBossStageProbe`, Werte nur gelesen.
- `closeup`: Sicht-Closeup auf die Priesterin (alle drei im Bild).

Masken = Pixel-Diff des Einzelfiguren-Frames gegen die leere Szene (Schatten aus)
→ echte Alpha-Silhouette. Je Figur: Bildposition, Silhouetten-Breite/-Höhe
(Bildhöhen-%), Weltmaß, Facing, Bodenkontakt (Fußlinie vs. Kontaktschatten).
Je Paar: gemeinsame Pixel (Interpenetration) und minimale sichtbare
Silhouetten-Lücke über alle gemeinsamen Zeilen.

Band (Dom 12:15Z, im Skript als `BAND` fixiert): Weltmaß 2,4–3,0 m,
≥ 15 % Bildhöhe bei Game-Kamera, Silhouetten-Lücke ≥ 8 px @1280, Überdeckung 0.

## K1 Vorher (Baseline, vor jeder Änderung)

Beleg: `~/games/.evidence/m11-render3d-coven-gruppe/vorher.json` +
`gruppe-vorher-game-1280x720.png` / `-closeup-`. Renderer:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (kein
SwiftShader). 0 JS-Fehler, Gruppe 3/3 geladen, keine Fallbacks.

Ist-Werte der Gruppen-Parameter (`COVEN_GROUP` vor Fix, = composition.json-Ziel):
spread 1,6 m · depth 0,3 m · facing alle 0 · Höhen 3,0 / 1,8 / 1,8 m.

Game-Kamera (1280×720):

| Figur | Silhouette h | Bildhöhe | Weltmaß | centerX | Fuß-Y | Fuß↔Schatten |
|---|---|---|---|---|---|---|
| priesterin | 130 px | 18,1 % | 3,0 m | 640,0 | 379 | −5,2 px |
| akolyth1 | 73 px | **10,1 %** | **1,8 m** | 744,0 | 365 | −5,7 px |
| akolyth2 | 70 px | **9,7 %** | **1,8 m** | 529,5 | 364 | −4,3 px |

Paare (Game): priesterin/akolyth1 Lücke 13 px · priesterin/akolyth2 **8 px** ·
akolyth1/akolyth2 137 px · Überdeckung 0 überall. Bodenkontakt: `groundDelta`
= 0,000 bei allen (Fuß auf Gelände), Fußlinie 4–6 px über dem Schattenzentrum
(Schatten liegt perspektivisch hinter den Füßen — erwartet, kein Fehler).

Closeup: 535/287/334 px, Lücken 85/42/369 px, Überdeckung 0.

### Belegte Mängel (K1-Urteil)

1. **Akolythen verletzen das Größenband**: 1,8 m < 2,4 m und 9,7–10,1 % < 15 %
   Bildhöhe (4 von 20 Checks FAIL, `pass=false`). → K2.
2. **Silhouetten-Lücke priesterin/akolyth2 = exakt 8 px**: besteht die
   Mindestgrenze ohne Reserve; jede Verbreiterung der Figuren (Höhen-Fix
   skaliert die Silhouette mit) kippt das Paar unter 8 px bzw. in Überdeckung.
   → K2 muss den seitlichen Abstand mit anheben.
3. Kein Mangel belegt bei Facing (alle 0 = Front zum Spieler, konsistent),
   Bodenkontakt (`groundDelta` 0, Schatten sichtbar) und Interpenetration
   (Überdeckung 0 in beiden Kameras).

Grenzen damit VOR dem Fix fixiert: Akolythen-Weltmaß ≥ 2,4 m **und** ≥ 15 %
Bildhöhe bei Game-Kamera; Lücke jedes Paars ≥ 8 px mit Reserve; Überdeckung 0;
Priesterin bleibt dominant (3,0 m, größte Silhouette); Bodenkontakt unverändert 0.
