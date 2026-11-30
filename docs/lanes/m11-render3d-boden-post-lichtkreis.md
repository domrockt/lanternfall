# Lane m11-render3d-boden-post-lichtkreis

**Ziel** (Fix-Urteil der Lane m11-render3d-bodenlicht-pool, Falsifikation 2026-11-29, Belege
`~/tmp/m11-bodenlicht-sweep/` + requests.md): die Struktur-Kompression der Bodentextur im
Lantern-Lichtkreis passiert NICHT im Bodenlicht-Term (worldfield.ts, dort laufende Lane —
ANFASSungsverbot), sondern in der Post-Kette `src/render3d/post.ts`. Kennzahlen der
Falsifikation (deren Branch, multiplikative Weltseite): dbg=albedo inside 18,58 / outside
15,77; final inside 4,74 / outside 5,68; R p50 = p95 = 217 (Grade-Klemme nahe sRGB 0,9,
217 = 1,0 × Nacht-Exposure 0,85); 90,4 % der inside-Pixel B ≤ 2 (Chroma-Crush). ZIELBILD
zeigt volle Bodentextur-Struktur IM Lichtkreis.

**Claim (Disponent):** `src/render3d/post.ts`, `scripts/m11-boden-post-lichtkreis-probe.mjs`,
`tests/render3d-boden-post-lichtkreis.test.ts`, diese Doku, `shots/abnahme/m11-boden-post-*.png`.

## Messbasis (K1) — Grenzen VOR der Messung fixiert

- Probe: `scripts/m11-boden-post-lichtkreis-probe.mjs` — Wiederverwendung der frozen
  bodenlicht-pool-Probe (gleiche Szene, Kamera, Regionen) + neue Post-Metriken. Keine
  FPS-/Zeit-Messung → ohne flock. Belege nach `~/games/.evidence/m11-render3d-boden-post-lichtkreis/`.
- Entry: `render3d/index.html?mock=1` (deterministisch, Seed 1337, Lichtkreis R = 2,45 m
  gegnerfrei, innerer Gegner-Ring ≥ 5 m), nativ 1280×720, iGPU (Renderer-String im JSON,
  SwiftShader = ungültig).
- **Frozen Regionen** (Anker aus `bodenlicht-pool-before.json` der Messbasis-Lane, game-Kamera,
  deterministisch): Kreis-Mittelpunkt (639, 378) px, inside = Disk r ≤ 85 px ∩ Bodenband
  (y 58–85 % Bildhöhe), outside = Ring 207–338 px, dieselbe Bodenband-Maske. Highpass:
  Luma-Std nach 24-px-Box-Tiefpass, Luma-Band-Maske 55–200 (nur Bodenpixel) — Definition
  identisch zu `scripts/m11-boden-detail-probe.mjs`.
- **Neue Post-Metriken** (inside-Region, final-Render): Kanal-Percentiles p2/p50/p95 je R/G/B;
  `clampRShare` = Anteil R ≥ 216 (Grade-Klemme: 1,0 × 0,85 × 255 = 216,75); `crushBShare` =
  Anteil B ≤ 2; `nearWhiteShare` = Anteil Bildpixel mit min(R,G,B) ≥ 245 (Erhalt-Pflicht
  night-exposure: ≤ 4,16 %); `albedoMode` = gleiche Messung bei `?dbg=albedo` (Referenz,
  Post-Lane darf die Welt nicht ändern).
- **Akzeptanzgrenzen (verbindlich, VOR dem After-Lauf festgelegt):**
  1. K2 Struktur: inside-Std (final) **≥ 10** (von 4,74 Richtung albedo-Referenz ~18);
  2. K2 Erhalt: outside-Std Δ ≤ 5 % vs. vorher; albedo-Mode inside/outside-Std Δ ≤ 2 %
     vs. vorher (Post ändert die Welt nicht); near-white ≤ 4,16 %; unlit/lit-Luma bleibt
     im Torf-Gate-Band (lit 33–55 %); jsErrors = 0;
  3. K3 Chroma: crushBShare inside **< 30 %** (von 90,4 %), clampRShare inside **< 30 %**,
     Laternen-Kern-Ton erkennbar (lit R−B ≥ 30 bleibt, lit-Luma im Band 33–55 % — kein
     Grauschleier);
  4. Messung auf eigenem Branch (main-Weltseite, additiver Bodenlicht-Term mit RT-Clip):
     die entscheidende Nachmessung gegen die endgültige (multiplikative) Weltseite
     der worldfield-Lane passiert im Merge-Job — Probe ist mit `--dist` wiederverwendbar.

## K1 Vorher-Probe — laufend
