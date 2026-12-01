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
