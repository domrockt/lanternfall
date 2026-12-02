# Lane m11-render3d-bodenband-bruch-r2 — Boden-Lichtbänder am Ring

**Auftrag:** Letzter dokumentierter Resthebel der Lane `m11-look-toon-lichtbaender-rest` (AD 4/5,
Merge `72dd85bd7`): „die Boden-Lichtbänder brechen am Ring". Laut Vorgänger-Doku
(`docs/lanes/m11-look-toon-lichtbaender.md` Z. 178-186) kommt der Bruch „aus Weltraum-Noise, nicht aus
Per-Vertex-Relief"; nächster Hebel „Detail-Normalmap im Boden oder Band-Schwelle". Diese Lane sollte den
Hebel deshalb **direkt in `worldfield.ts`** bauen (statt im Patch).

**Claims (Disponent):** `src/render3d/worldfield.ts`, `tests/render3d-worldfield-water.test.ts`,
`tests/render3d-worldfield-nan-halt.test.ts`, `tests/m11-bodenband-bruch.test.ts`,
`scripts/m11-bodenband-bruch-probe.mjs`, diese Doku, `shots/abnahme/m11-bodenband-bruch-*`, `.lane-done`.

**Karten:** #35472 (K0) · #35473 (K1) · #35474 (K2) · #35475 (K3) · #35476 (K4).

**Belege (nicht in git):** `~/games/.evidence/m11-render3d-bodenband-bruch-r2/`.

---

## K0 — Vorher messen (#35472)

**Probe:** `scripts/m11-bodenband-bruch-probe.mjs` — deterministischer Einzelframe über die
Produktionsmodule (Vite-Dev-Page: `WorldField` = echter Boden-Shader **inkl. `lights.ts`-Band-Patch**,
`LightsRig`), feste Zeit T = 7,25 s, Laterne bei Welt-Sentinel (48|48), 3 Azimut-Posen (0°/120°/240°,
Kamera 11 m horizontal / 9 m hoch), 1280×720, 2× Render → **Determinismus bitgleich**, 0 JS-Fehler.
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader).
Draw-Calls 6 / 51 870 Tris (Det-Szene ohne Post — kein Spiel-Perf-Wert).

**Metrik `band_break_share` (vor der Messung fixiert, so im eingefrorenen Werkzeug):**
ROI = Kreis r ≤ 0,42·H um die Bildmitte; Luma = 0,2126R+0,7152G+0,0722B; lokaler Range = max−min im
3×3-Fenster; Band-Grenzpixel = Range > 10 Luma (halbe Stufe); **Bruch** = Range > 30 Luma (> 1 Stufe auf
3 px); `band_break_share = 100·Brüche/Grenzen`. Plateau-Level aus dem Annulus-Median-Profil.

| Pose | band_break_share | Grenz-Px | Bruch-Px | lumaMean | Plateau-Level (Luma) | Gaps |
|---|---|---|---|---|---|---|
| p0 (0°) | **21,8 %** | 96 461 | 21 024 | 11,63 | 32,6 / 25,3 / 14,8 / 9,0 / 5,0 | 7,3 / 10,5 / 5,8 / 4,0 |
| p1 (120°) | **21,2 %** | 97 931 | 20 781 | 11,64 | 39,3 / 31,8 / 27,2 / 13,6 / 4,8 | 7,5 / 4,6 / 13,6 / 8,8 |
| p2 (240°) | **22,2 %** | 94 931 | 21 062 | 12,41 | 34,7 / 29,8 / 21,9 / 13,6 / 7,1 | 4,9 / 7,9 / 8,3 / 6,5 |

Baseline-Mittel **21,1 %** (`k0-baseline.json`, `k0-baseline-p{0,1,2}.png`, `k0-baseline-crop-2x.png`).

**Ehrliche Messgrenze (noch in K0 aufgefallen):** die 96 461 „Grenz-Pixel" sind 34 % der ROI — die
32-Texel/m-Bodenkachel springt lokal selbst > 10 Luma. Der Wert misst also überwiegend **Kachelkorn**,
nicht die Band-Schwelle. Die absoluten Plateau-Level (7–13 Luma Abstand) liegen unter den 20–25 der
Vorgänger-Abnahme, weil die Det-Szene **ohne Post-Grade** rendert (die AD-Zahlen 95/70/50/26 stammen aus
dem geposteten Spielbild). Die Stufenreihenfolge und -zahl (4 Level = 3 Band-Kanten + Außenring) ist
reproduziert.
