# Lane m11-render3d-fels-wiring

Ziel (Briefing, Dom 2026-11-30T00:00Z „Kartenrand: Felsoberfläche statt grauer
Quader", Punkte 1b–5): Die Felsmauer/Klippe in `src/render3d/worldfield.ts` liest
sich heute als graue Quader-Treppe (Terrain-Material + Vertexfarbe). Umstellung
auf die Fels-Kacheln aus `src/worldgen/rocktex.ts` / `assets/world/rock-set.ts`
(Vorgänger-Lane m11-worldgen-fels-tex-generator, Merge e22f1327 in main):
eigenes Fels-Material (Projektion nach Wandnormale, Schichten horizontal), Krone
(Moos-/Graskante), Fuß (Geröll-Band + dunkler AO-Kontakt), leicht gebrochene
Geometrie (Jitter/Facetten, Low-Poly bleibt), Licht (Flanken heller als
Kronen-Schatten, nicht schwarz absaufen).

**Karten:** #23703 K1 Vorher-Baseline · #23704 K2 Fels-Material · #23705 K3
Krone + Fuß + AO · #23706 K4 Jitter + Licht · #23707 K5 Abnahme + lane-done.

## Merge-Status (REBASE-PFLICHT geprüft, vor dem ersten worldfield-Edit)

- `merge-m11-render3d-boden-flatgreen`: **243f3d3f ist Vorfahre von main/HEAD**
  (`git merge-base --is-ancestor` rc=0) → boden-flatgreen-Kettenstand (K4
  Pool-Wasch-Hebel) ist im Worktree enthalten.
- `merge-m11-worldgen-fels-tex-generator`: **e22f1327 ist Vorfahre** → rocktex/
  rock-set-Exporte verfügbar. Der AD-Zusatz bestätigt Merge e22f1327 seit 03:50.
- Damit ist der `after` entriegelt; kein Rebase nötig. (Worktree-Branch
  `m11-render3d-fels-wiring`, Head 626706ce-Basis; kein merge/rebase/push
  gemäß Parallel-Lane-Regeln.)

## K1 — Vorher-Baseline (#23703)

Probe `scripts/m11-fels-wiring-probe.mjs` (echte Dev-Page
`render3d/index.html?res=host&mock=1&probe=1`, Spiel-Kamera-Replik nach main.ts
`CAM_SETUP.game` — Muster kulisse-kante-sued-Probe; KEIN FPS → ohne flock).
Messungen als Welt-Grid AUF der Wandebene (kein Screen-BBox-Leak):
- `wallRect` y ∈ [hMax+0.5, 3.0] (hMax = max. Bodenhöhe am Wandstreifen via
  `fieldProbe`-Scan), `footRect` y ∈ [hMax+0.25, hMax+0.75] (knapp über der
  Terrain-Verdeckungszone), `crownRect` je Segment [h−0.7, h−0.1] via 1:1-
  Replikation der exportierten `barrierTopM`/`hashR` (Drift-Risiko dokumentiert).
- Bekannter Rahmen: `crownRect` ist an O-/W-Kante in der Spiel-Kamera
  GEOMETRISCH außerhalb des Frames (Wand oben > 37,5°-Blickwinkel, wie in
  kulisse-kante-sued dokumentiert) → Info `crownOutOfFrame`, kein FAIL.

Baseline (JSON/PNGs: `~/games/.evidence/m11-render3d-fels-wiring/vorher-*`):
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0
JS-Fehler, pass=true.

| Sicht | wallRect med / pixelStd / rowStd | footRect med | crownRect med (nur N) |
|---|---|---|---|
| fels-nord | 0.125 / 0.020 / 0.003 | 0.125 | 0.100 |
| fels-ost | 0.115 / 0.028 / 0.027 | 0.182 | (out of frame) |
| fels-west | 0.134 / 0.026 / 0.023 | 0.096 | (out of frame) |
| fels-sued (faceRect −5.5…0.3) | 0.062 / 0.033 / 0.029 | — | — |

Befund: flache Quader (pixelStd ≤ 0.033, rowStd ≤ 0.029 = nur Segment-Tint-
Stufen), Fuß-Band an O-Kante HELLER als Wandkörper (0.182 vs 0.115 — kein
Kontakt-Schatten), Kronen-/Fuß-Bänder fehlen.

## Nachher-Gates (VOR dem ersten Edit fixiert, Probe `/tmp`-frei, tag=nachher)

- **G1_textur:** `pixelStd` ≥ 0.040 je wallRect (N/O/W) UND ≥ 0.040 faceRect (S)
  — Baseline ≤ 0.033; Schichten/Risse/Bänder müssen messbar sichtbar sein.
- **G2_krone:** `crownRect(N).lumaMedian` ≤ `wallRect(N).lumaMedian` − 0.015 UND
  `crownRect(N).bMinusR` ≥ 0 (Mooskante dunkler + kühl-grünlich lesbar).
- **G3_fussAO:** `footRect.lumaMedian` ≤ `wallRect.lumaMedian` − 0.02 je N/O/W
  (Baseline O: +0.067 FALSCH herum → Kontakt-Schatten muss greifen).
- **G4_nichtSchwarz:** `wallRect.lumaMedian` ≥ 0.09 je N/O/W UND
  `faceRect(S).lumaMedian` ≥ 0.05 (Baseline 0.115–0.134 / 0.062 — Fels darf
  dunkler, nicht schwarz).
- **G5_flankenHeller:** `wallRect(N).lumaMedian` ≥ `crownRect(N).lumaMedian` + 0.01
  (Flanken heller als Kronen-Schatten).
- 0 JS-Fehler, Renderer gültig (kein SwiftShader), 4 Shots.

Zusatz Argus 2026-11-30T04:04Z: (a) AD-Re-Abnahme der KACHELN
(`shots/abnahme/m11-fels-tex-kontaktbogen.png`, Ziel ≥ 4/5) läuft in derselben
art-director-Runde wie die Wand-Abnahme (K5) — keine eigene Mess-Lane.
(b) Krone-Median-Luminanz 0.188 liegt nah am oberen G2-Bandrand (0.16–0.34):
hellere Wand-Tints werden nur mit Grenz-Check gegen G2 gesetzt (K3: Median der
effektiven Kronen-Kachel (Kachel × Wand-Tint) ≤ 0.34 als Test-Pin).
(c) Fuß-Geröll-Cluster (AD 3b, `buildStones` in `src/worldgen/rocktex.ts`) läuft
als eigener Job m11-worldgen-fels-fuss-cluster — hier NICHT doppelt.

## Offene Punkte / an Doku-Grenzen

- **Geröll-GLB-Props am Wandfuß:** die Lane m11-render3d-geroell-bindung
  (PROP_GLB_BINDINGS moor_geroell_steine/-platte) ist NICHT nach main gemergt
  (Branch existiert, kein Merge-Commit). Geröll bleibt daher auf der
  Material-Seite (fels_fuss-Kachel mit Geröll-Band). 3D-Geröll-Props am Fuß
  = offener Punkt, wird nach Merge der Bindungs-Lane nachgezogen — Material-
  Seite reicht für diese Abnahme laut Briefing.
- `crownRect` O/W out-of-frame (s. o.) — Kronen-Messung nur an N-Karte; O/W
  Krone per Sichtprüfung im Abnahme-Shot.

## Karten-Protokoll

| Karte | Stand |
|---|---|
| #23703 K1 | Probe gebaut (7 Edit-Iterationen bis Messdefinition sauber, dann Freeze), Vorher-Baseline grün, Gates fixiert — Commit |
