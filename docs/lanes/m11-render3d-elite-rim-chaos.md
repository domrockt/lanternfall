# Lane m11-render3d-elite-rim-chaos — Chaos-Rim-Light für Elites unter Massenbedingungen

Worktree `/home/ai/games/lf-lanes/m11-render3d-elite-rim-chaos`, Branch `m11-render3d-elite-rim-chaos`.
Ziel: A10-Linie „Chaos-Rim-Light für Elites“ weiterziehen. Die Mechanik (`src/render3d/eliteRim.ts`,
`ELITE_RIM_*`) ist gebunden (Vorgänger-Lane `m11-render3d-elite-rim-3d`, art-director 3/5) — diese
Lane stimmt sie unter MASSENBEDINGUNGEN ab: 300–500 Gegner, mehrere Elites im Bild, Rim bleibt dem
Elite zugeordnet, kein Glow-Verschmieren benachbarter Elites.

Bereich (Disponent): `src/render3d/eliteRim.ts`, `tests/render3d-elite-rim-chaos.test.ts`,
`scripts/m11-elite-rim-chaos-probe.mjs`, diese Doku, `shots/m11-elite-rim-chaos-*`,
`shots/abnahme/m11-elite-rim-chaos-*`, `.lane-done`.

Karten: #19139 K1 Ist-Messung · #19140 K2 Dichte-Skalierung · #19141 K3 Nachher-Messung ·
#19142 K4 Shots + Tests + art-director.

Belege (außerhalb des Repos, Dom-Wunsch): `~/games/.evidence/m11-render3d-elite-rim-chaos/`
(`elite-rim-chaos.json`, `elite-rim-chaos-{vor,nach}.png`, `elite-rim-chaos-helper.png`,
`elite-rim-chaos-crop-{vor,nach}.png`).

## #19139 K1 — Chaos-Ist-Messung (458 Gegner, 18 Elites)

**Probe** (`scripts/m11-elite-rim-chaos-probe.mjs`, eingefroren nach 2 Edit-Iterationen):
- Echte Sim-Kette: `SimBindSource` Seed 90210, Schritt bis **458 Gegnern** erreicht sind
  (Tick 36 000 = Minute 10, Korridor 300–500). iGPU-Render (`--use-angle=gles-egl`),
  Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.
- **18 Elites im Bild:** 13 synthetisch (Distanz-Ränge 30–42, dokumentiertes Muster der
  Vorgänger-Lane) **plus 5 von der Sim selbst markierte Elite-Pakete** — die K1-Lücke der
  Vorgänger-Lane (`simSource.ts:335 elite:false` hart) ist durch die Lane
  `m11-render3d-simsource-elite` geschlossen; der Probe nutzt jetzt die echten SoA-Flags PLUS
  die synthetische Mittelring-Markierung.
- **ZUORDNUNGSMETRIK (Kern der Lane):** Diff-Maske (Orange im WITH-Frame UND NICHT im
  WITHOUT-Frame → isoliert exakt den Rim-Beitrag; Feuer-Gegner/Props sind orange in beiden
  Frames) → jedem Orange-Pixel wird die nächstgelegene Elite-Mitte zugeordnet (Voronoi). **Verschmieren** = zwei
  benachbarte Rim-Pixel mit verschiedenen Owners, beide innerhalb ihres Rim-Radius
  (R = 0.8 · Sprite-Höhe), ≥ 5 Adjazenzen je Paar. **Waise** = Connected Component ≥ 40 px,
  deren Pixel außerhalb jedes Rim-Radius (×1.2) liegen. Fehlzuordnungen = Verschmier-Paare + Waisen.
- Metrik-Historie (2 Edits, belegt): Lauf 1 nutzte Orange-Vollbildmaske → 115 000 Orange-px
  (Umgebungs-Feuer) verschluckten die Metrik; Lauf 2 nutzte überlappende Elite-Fenster →
  292 Schein-Merges durch Fenster-Überlappung; Lauf 3 (final) = Diff-Maske + Voronoi.

**Ist-Baseline (Phase VOR = Legacy-Konstanten 0.7 / 1.15 / 0.15 / 0.85, Dichte-Kurve aus):**

| Metrik | Wert | Tor (fixiert vor Messung) |
|---|---|---|
| Fehlzuordnungen | **9** (3 Verschmier-Paare, 6 Waisen 158–849 px) | 0 → **FAIL** |
| Rim-Kontrast (Mittel, Orange vs. Fenster-Hintergrund) | 55.9 (min 26.7) | ≥ 20 ✅ |
| Near-White (r,g,b ≥ 240) | 0 % | ≤ 4.16 % ✅ |
| Clip-Delta ggü. ohne Rim (≥ 252) | 0 | ≤ 1 % ✅ |
| Elite-Zentrum-Luma | 60.1 | ≤ 245 ✅ |
| Draw-Call-Delta | +1 | ≤ 1 ✅ |
| rim-JS / Frame-JS | 0.1 ms / 0.4 ms | ≤ 0.5 / ≤ 5 ms ✅ |
| Freisichtige Elites (≥ 25 Rim-px im Radius) | 13/18 | Beobachtung |

Probe rc=1 — **einziger roter Tor: Zuordnung (9 ≠ 0)**. Das ist der Ist-Befund, den K2 behebt.
JSON: `~/games/.evidence/m11-render3d-elite-rim-chaos/elite-rim-chaos.json`.

**SWEEP (8 Varianten, hartes Limit, Dichte-Kurve aus → Basis isoliert):**

| intensity / gain / alphaMin | Fehlzuordnungen | Kontrast | Orange-px |
|---|---|---|---|
| **0.7 / 1.15 / 0.15 (Legacy)** | **9** | 55.5 | 18 188 |
| 0.7 / 1.15 / 0.35 | 10 | 55.6 | 18 220 |
| 0.9 / 1.15 / 0.35 | 13 | 62.4 | 22 876 |
| 0.9 / 1.3 / 0.35 | 14 | 63.7 | 28 581 |
| 1.1 / 1.15 / 0.35 | 13 | 67.6 | 24 443 |
| 1.1 / 1.3 / 0.35 | 14 | 69.4 | 28 872 |
| 0.9 / 1.0 / 0.35 | 11 | 62.3 | 18 781 |
| 1.1 / 1.0 / 0.35 | 11 | 67.2 | 21 883 |

**Lesart (zählt, kein Hand-Tuning):** (a) Die Legacy-Basis ist auf Zuordnung bereits die beste
der Varianten — höhere Intensität hebelt die `isOrange`-Schwelle auf (mehr Band+Bloom-Pixel
lesen als Rim) und ERZEUGT Waisen/Verschmier-Ereignisse; die Intensität ist also NICHT der
Hebel für die Erkennbarkeit unter Dichte, die Basis 0.7 bleibt. (b) Die 3 Verschmier-Paare
(adj 20–55) und Waisen sind GEOMETRIE: Bandbreite (gain) + Versatz. Hebel für K2: Band unter
Dichte schmaler + Puls dämpfen — per Dichte-Kurve in `eliteRim.ts`, nicht per globaler Anhebung.

**Bekannte Grenzen der Messung (dokumentiert, nicht wegdiskutiert):**
1. Playwright-`page.screenshot()` ist farblich verschoben ggü. dem Framebuffer
   (meanR 55.3 vs. 123.2 im gleichen Crop; Orange-Diff 97 873 vs. 450 912 px im Crop) —
   Compositor/Color-Management. Die METRIK liest den Framebuffer (`readPixels`, Quelle der
   Wahrheit); für K4-Abnahme-Shots deshalb die in-page-Crops (readPixels-Pfad) verwenden
   oder den Shift in der Doku halten.
2. 6 Waisen (158–849 px) sind noch nicht einzeln verifiziert (rand-/verdeckungskritisch?).
   K3 prüft nach dem Fix, ob sie verschwinden oder als Metrik-Grenze dokumentiert werden.
3. Kein FPS-Tor (feste Substeps, JS-Zeiten in-page) — FPS nur beobachten, kein flock nötig.
