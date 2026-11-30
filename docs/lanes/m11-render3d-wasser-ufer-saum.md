# Lane m11-render3d-wasser-ufer-saum — Heller Ufer-Saum schmal und konturiert

**Auftrag:** Übergabe der Lane m11-render3d-ufer-saum-terrain (docs/lanes/m11-render3d-ufer-saum-terrain.md,
„Übergabe an m11-render3d-water-ufer-w2“): der helle Ufer-Saum (~90 px am mondpfad-Viewpoint) liegt
komplett auf Wasserzellen und kommt aus der Tiefen-Rampe in `waterBaseLumAt()` /
`depthAt()` (src/render3d/water.ts). Ziel: Saum beidseitig der Wasserlinie ≤ 25–60 px
(Zielband aus der ufer-saum-terrain-Messung), Kontur 1–3 px.

**Claims (Disponent):** src/render3d/water.ts, scripts/m11-wasser-ufer-saum-probe.mjs,
tests/render3d-wasser-ufer-saum.test.ts, docs/lanes/…, shots/abnahme/m11-wasser-ufer-saum-*.png.
NICHT: terrain.ts/groundtex.ts (kein landseitiger Hebel, siehe ufer-saum-terrain-Befund),
Vorgänger-Testdateien (gepinnte Pins bleiben unangetastet).

## K1 — Vorher-Baseline (#23984) — übernommen, nicht neu gemessen

Die frozen Probe `scripts/m11-ufer-saum-terrain-probe.mjs` (Seed 1234, T = 7.25, Nacht,
960×540, 6 Ufer: O/W/S/N + rng + exakter mondpfad-Viewpoint `mp`) und ihre Vorher-Belege
existieren bereits und gelten als Baseline dieser Lane — **übernommen, nicht als eigener
Nachweis kopiert**:

- Belege: `~/games/.evidence/m11-render3d-ufer-saum-terrain/` (vorher-probe.json,
  vorher-{O,W,S,N,rng,mp}.png + je zoom3x, Kontaktbogen in git:
  shots/abnahme/m11-ufer-saum-terrain-vorher-kontaktbogen.png).
- Kernzahlen (thr 0,5, helle Laufweite ab Wasserlinie): **Wasser mean 105,7 px (σ 32,2,
  n=3 messbar): S 72, rng 149, mp 96** — der mp-Wert deckt die ~90 px der
  art-director-Beschreibung. **Land: n=0 helle Punkte** (Landseite dunkel 0,05–0,25 Luma).
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU,
  kein SwiftShader. Determinismus: 2× frameAt(7.25) bitgleich.
- O/W/N: Band 0,56–0,72 liegt 0,25–1,5 m draußen im Wasser (Profile im JSON), als
  Laufweite ab Übergang nicht messbar — siehe Lane-Doku der Vorgänger-Lane.

**Konstanten-Stand vor dem Fix (grep-Beleg, Zweig m11-render3d-wasser-ufer-saum =
main-Stand, git diff main gegen src/render3d/water.ts leer):**

- `src/render3d/water.ts:36` — `export const DEEP_SCALE_M = 3;`
- `src/render3d/water.ts:113` — `export const WATER_BASE_LUM = 0.78;`
- `src/render3d/water.ts:114` — `export const DEEP_BASE_LUM = 0.42;`
- `depthAt()` (Z. 96–98): linear `clamp01(−shoreDistance / DEEP_SCALE_M)` → bei
  d = −1,5 m Tiefenfaktor 0,5 → `waterBaseLumAt` ≈ 0,60 = die gemessene 0,6-Plattform
  über ~1,5–2 m ≈ 96 px am mp-Viewpoint (~55–60 px/m am Boden).

**Zielkorridor (geführt, Watch 62f058):** heller Saum beidseitig ≤ 25–60 px (thr 0,5,
beide Seiten), Kontur (RIM-Highlight-Linie) 1–3 px. Nachher-Messung mit derselben
Proben-Methode (eigener Wrapper, K4).
