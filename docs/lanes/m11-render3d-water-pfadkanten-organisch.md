# Lane m11-render3d-water-pfadkanten-organisch

Briefing: organische Pfadkanten (Wellen-Auslenkung 1–2 px) + Schilf-Rim mondzugewandt,
aus den Offenen Punkten von `docs/lanes/m11-render3d-water-mondpfad.md` (AD R3) und
`docs/lanes/m11-render3d-water-mondpfad-spiegel.md` (AD R1, Note 4). Optional K3 Dash-Jitter.

Karten: K0 #36554, K1 #36555, K2 #36556, K4 #36557, K3 #36558 (backlog).

Werkzeug: `scripts/m11-water-pfadkanten-probe.mjs` (neu, EIN Skript; danach eingefroren —
Messskript ist Werkzeug, kein Deliverable). Harness wie `m11-water-mondpfad-probe.mjs`
(Vite-Middleware + Playwright, echte 3D-Pipeline, LightsRig nur konsumiert), Kamera =
`findShore()` am 3×3-Ring um (48,48), `t = 7.25`, `simSeconds = 300` (Nacht).
Render-Pfad der Messung: **render3d-Wasser direkt** (kein `?r=three`-Gate, WaterSurface-Mesh),
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, kein SwiftShader.

## K0 — Baseline (Werkzeug + Ist-Zahlen)

Messskript: `node scripts/m11-water-pfadkanten-probe.mjs --tag=baseline`

Belege: `~/games/.evidence/m11-render3d-water-pfadkanten-organisch/baseline-probe.json`
+ `baseline-shore-{640,1280}.png` + `baseline-kante-{640,1280}-4x.png`.
Determinismus 2× `frameAt(7.25)` je Größe bitgleich, 0 JS-Fehler (Vite-HMR-WebSocket ist
Harness-Rauschen und wird gefiltert), `pass: true`.

**Messmethode (a) Pfadkante:** Pfad-Maske = `moonPathWeightAt` (JS-Spiegel des Shader-Terms)
pro Pixel ≥ 0.5, je Zeile linke/rechte Kante, Kanten-x auf das Pixelraster gerundet.
- `regularFrac` = Anteil Randpixel, deren Nachbarversatz dem Modus entspricht
  (regelmäßige/„gestanzte“ Kante) — **das ist die Kanten-Geradheit**.
- `straightFrac` = Briefing-Wortlaut (Nachbarversatz ≤ 0), nur Referenz (richtungsabhängig).
- `devP95Px` = p95 |Kante − gleitender Median(±15 Zeilen)| nach Ausreißer-Trim
  (Kante am Bildrand verworfen) — die eigentliche Auslenkung.

**Messmethode (b) Schilf-Rim:** Reeds-only-Maske (alle anderen Ring-Kinder unsichtbar)
gegen leeren Frame; Saum-Pixel = Maskenpixel ohne Masken-Nachbarn in Mondrichtung bzw.
Gegenrichtung (2 px). A/B über `uReedRim`-Gain 0 vs. Default.

| Metrik | 640×360 | 1280×720 |
|---|---|---|
| `regularFrac` links | 0,7172 | 0,7143 |
| `regularFrac` rechts | 0,8411 | 0,8431 |
| `straightFrac` links / rechts | 0,996 / 0,872 | 0,994 / 0,873 |
| `devP95Px` links | 0,121 | 0,054 |
| `devP95Px` rechts | 1,121 | 0,140 |
| Pfadbreite Median | 127,95 px | 255,91 px |
| Pfadmitte Median | 452,38 px | 905,21 px |
| Schilf `rimMoonLuma` | 0,2279 | 0,2304 |
| Schilf `rimShadowLuma` | 0,2248 | 0,2278 |
| Mond − Gegen (Luma) | **+0,0031** | **+0,0026** |
| A/B-Delta Mond / Schatten | 0 / 0 | 0 / 0 |

**Befund:** beide AD-Punkte sind als Zahl belegt — die Pfadkante ist mit `regularFrac`
0,71–0,84 fast durchgehend regelmäßig (devP95 ≈ 0,05–1,1 px, also praktisch gerade), und
der Schilf-Saum hat **keinen** gerichteten Rim (Mondseite nur +0,003 Luma = Rauschen,
A/B-Delta 0; `REED_FRAG` liest `uLightDir` gar nicht).

Ziele (aus dem Briefing, vor der Messung fixiert): `regularFrac ≤ 0,70` bei
`devP95 ≤ 2 px`; Schilf Mondseite **≥ +8 Luma** (0,031 in 0..1) gegen Gegenseite,
Schattenseite ±2 Luma; Pfadbreite/-mitte ±1 px; Draw-Calls +0.

## K1 — Organische Pfadkanten

_(offen)_

## K2 — Schilf-Rim mondzugewandt

_(offen)_

## K4 — Abnahme

_(offen)_
