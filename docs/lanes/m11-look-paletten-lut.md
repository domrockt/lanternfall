# Lane m11-look-paletten-lut — Hebel 3 der HD-2D-Look-Leiter (Paletten-LUT)

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`
(Skills `hd2d-look-ladder`, `vorbild-zuerst`). Ergebnisbilder des Vorbilds:
`~/games/.lookdev/shots/lookdev-leiter.png`, `lookdev-stage3.png`, `lookdev-stage6.png`.
Goldene Szene / Code des Hebels: `~/games/.lookdev/lookdev.js` → `buildLut()` (Z. 33-50),
post `lut()` + `bayer4()` (Z. 361-365, 382).

**Ziel:** Das fertige Spielbild enthält nur noch die 32 Palettenfarben
(`palette_pct` 0 % → ≥ 99 %), Lichtpool/Mond bleiben warm/kalt lesbar, rote
Gegner-Elemente bleiben rot.

---

## K0 — Vorher-Messung, Composite-Pfad, Einbaustelle, Rot-Frage, Gates (2026-12-01)

### Messaufbau (fixiert VOR der Messung)

| Punkt | Festlegung |
|---|---|
| Echter Pfad | `src/render3d/index.html?r=three&sim=bind&combat=bot&res=host&probe=1` |
| Auflösung | 1280×720 (Canvas-Buffer, `setResolution(1280,720)`), gleiche Kamera wie Lookdev |
| Frame | Sim-Zeit ≥ 12 s (`simSource.animTime()`), Bot kämpft → Gegner + rote Elemente im Bild |
| Seeds | 90210 (Default), 90211, 90212 — `simSource.ts` wird **nur im Browser** per Route-Interception gepatcht (Repo unberührt; der Default-Seed meldet `seedPatched:false`) |
| HUD | Gate misst NUR das Welt-Canvas (Statuszeile + HUD-Overlay ausgeblendet) → „HUD/DOM ausgenommen" |
| Metrik | `python3 ~/games/.tools/lookmetrics.py` (eine Definition, unverändert) |
| Belege | `~/games/.evidence/m11-look-paletten-lut/` (PNGs + JSON), nicht in git |
| Probe | `scripts/m11-look-lut-probe.mjs` — Aufruf je Seed: `node scripts/m11-look-lut-probe.mjs --label before-<seed> --seeds <seed> --wait 12` (Mehr-Seed-Lauf in einem Prozess bricht am 2. `page.goto` ab → je Seed ein Prozess) |
| Renderer-Pflicht | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe ✓ |

### Vorher-Zahlen (3 Seeds, 1280×720, Welt ohne HUD)

```json
{"seed":90210,"palette_pct":0.0,"luma_mean":56.2,"focal_ratio":1.19,"warm_pct":5.7,"green_pct":3.9,"value_steps":5,"edge_pct":1.2,"flat_run_pct":0.0}
{"seed":90211,"palette_pct":0.0,"luma_mean":56.2,"focal_ratio":1.19,"warm_pct":5.7,"green_pct":3.9,"value_steps":5,"edge_pct":1.2,"flat_run_pct":0.0}
{"seed":90212,"palette_pct":0.0,"luma_mean":56.2,"focal_ratio":1.19,"warm_pct":5.7,"green_pct":3.9,"value_steps":5,"edge_pct":1.2,"flat_run_pct":0.0}
```

Streuung zwischen den Seeds < 0,1 pp: bei 1024 Gegnern auf dem Feld ist das Bild
statistisch gesättigt (dieselbe Massenfläche, nur andere Einzelpositionen) — der
Seed ändert die Metrik nicht, die Lane-Messung ist damit reproduzierbar.
`drawCalls` 38, `enemyCount` 1024, 0 JS-Fehler, `jsMs.avg` ≈ 1,6–2,9 ms.

**Referenz Lookdev** (dasselbe Werkzeug, dieselbe Auflösung):

| Bild | palette_pct | luma | focal | warm | green | steps | edge | flat_run |
|---|---|---|---|---|---|---|---|---|
| Lookdev Stufe 2 (vor LUT) | 0,0 | 33,6 | 1,38 | 3,3 | 17,3 | 3 | 2,8 | 8,6 |
| **Lookdev Stufe 3 (+ LUT/Dither)** | **100,0** | 32,5 | 1,21 | **7,7** | 38,5 | 3 | 4,2 | 3,2 |
| Lookdev Stufe 6 (Ziel) | 100,0 | 38,9 | 1,23 | 7,0 | 19,3 | 5 | 6,9 | 2,0 |
| Spiel heute (3 Seeds) | **0,0** | 56,2 | 1,19 | 5,7 | 3,9 | 5 | 1,2 | 0,0 |

Wirkung des Hebels im Vorbild (Stufe 2 → 3): Luma −1,1, warm +4,4 pp, green +21 pp,
edge +1,4, flat_run −5,4. Erwartung im Spiel: `palette_pct` → ~100, Luma leicht
runter, warm/edge/flat_run in diese Richtung. Grün (Stufe 5, andere Lane) und
Nebel/Atmosphäre (Stufe 6) sind NICHT Teil dieser Lane.

### Composite-Pfad (`src/render3d/post.ts`) — gelesen, nicht geändert

| Ort | Zeile | Inhalt |
|---|---|---|
| Uniform-Block des Composite-Shaders | 984–1010 | `tScene`, `tBloom`, `tDof`, `uGrade`, `uExposure`, `uTint`, `uVignette`, `uGrain`, Split-Toning, Pool-Maske, Reward-/Closeup-Band |
| `void main()` | 1019 | DoF-Mix → Bloom → Closeup → sRGB-Encode → Chroma-Erhalt → Grade+Knee → Exposure → Tint → Vignette → Split-Toning → Chroma-Floors → Reward-Band → Körnung |
| **letzter Term** | 1201–1206 | Körnung (Dither gegen Banding) |
| Ausgabe | 1207 | `gl_FragColor = vec4(color, 1.0);` |
| Material-Aufbau | 1236 ff. | `FullscreenQuad`-Passes (Bloom A/B, DoF, Composite) |

**Einbaustelle:** direkt nach der Körnung (Z. 1206) und vor `gl_FragColor` (Z. 1207)
— damit sind Grade, Bloom, Vignette, Split-Toning und Körnung VOR der LUT, genau wie
im Vorbild (`lookdev.js:382` ist der letzte Term vor der Ausgabe). Ein **neuer Pass
ist nicht nötig**: alles passiert im bestehenden Composite-Shader (Draw-Calls +0),
die LUT ist eine 1024×32-Textur (Nearest) mit einem zusätzlichen Sampler.

### Rot-Frage (K0-Entscheidung, belegt am Code)

**Befund:** Es gibt genau EINE Szene und EINEN Composite-Pass. Gegner-Billboards,
Telegraphs, Blut-FX und Boss-Farben landen alle in derselben `tScene`, es existiert
weder Stencil- noch ID-Layer in post.ts. Ein Masken-Layer müsste in
billboards.ts/fx.ts/weaponsVfx.ts schreiben — **fremde Claims dieser Lane**, also
nicht der Weg.

**Entscheidung:** Die Rot-Ausnahme wird **beim LUT-Bau in JS** entschieden, nicht per
Pixel-Maske: pro LUT-Zelle wird der nächste Paletten-Eintrag mit Blut-Band (23–27)
und ohne bestimmt. Das Blut-Band wird nur genommen, wenn es dem Quellton
*deutlich* näher liegt als die beste Welt-Farbe (Margin-Regel, K2). Damit:
- Welt-Pixel (warmes Laternenlicht, Moor, Mond) → Welt-LUT, kein „roter Teppich";
- echte rote Gegner-Pixel (crimson/hotRed) → Blut-Band-Farbe, bleiben rot;
- **beide** Ausgänge sind Palettenfarben → `palette_pct` bleibt 100.
Kein zusätzlicher Pass, kein Uniform, deterministisch in JS testbar (K2-Test).
Beleg-Pflicht K2: Shot mit Telegraph/Blut-FX, Rot-Mittelwert vor/nach.

### Gates dieser Lane (fixiert VOR dem Fix)

| Gate | Schwelle | Quelle |
|---|---|---|
| `palette_pct` (Welt, 3 Seeds) | **≥ 99** | Briefing/Ladder Hebels 3 |
| `luma_mean` | nicht unter 45 (Vorher 56,2; Lookdev 32–39) | kein Absaufen |
| `value_steps` | ≥ 4 | Wertstruktur nicht plattgedrückt |
| `warm_pct` (Laternen-Pool) | 4–12 | Lookdev 7,0–7,7 |
| Rot-Beleg | rote Gegner-Elemente im Shot sichtbar rot (Rot-Anteil nicht < Vorher −2 pp) | Briefing |
| AD-Urteil | **≥ 4/5** gegen Lookdev-Stufe 6 (`scene-review-vs-target`) | Briefing |
| `fpsMin` Tablet | ≥ Vorher −2 | Briefing (Probe `m11-perf-endgame-burst-probe.mjs`, flock) |
| Draw-Calls/Frame | ≤ Vorher + 2 | Briefing |
| JS-Fehler | 0 | Briefing |
| build / `tsc` / `npm test` | grün | AGENTS.md |
| Schalter | `?lut=0` liefert das Vorher-Bild (A/B) | Briefing K1 |

Vorher-Baseline (Perf) wird in K3 mit demselben Profil gemessen; K0 misst nur das Bild.
