# Lane m11-render3d-post-dof-rand-kontur

Fix-Job aus der Übergabe von m11-render3d-nachtsilhouette-dof-rand (30.11,
AD-FAIL Kriterium (a) „Kontur am Rand lesbar"): die DOF-Unschärfe läuft in
post.ts auf einem RT halber Höhe (`DOF_HEIGHT_SCALE = 0.5`, `DOF_BLUR_V = 4.0`
= ±8 Screen-px) und mittelt den 2-px-Rim aus billboards.ts (bereits gemergt,
Basis dieses Jobs) im Randband aus. Ziel: Rand-Kontur der Nachtsilhouetten am
oberen/unteren Bildrand wiederherstellen, ohne den DOF-Look zu ändern.

Karten: #25625 K1 Vorher · #25626 K2 Fix · #25627 K3 Tests · #25628 K4 Nachher/Abnahme.
Dateien (Disponent): src/render3d/post.ts, scripts/m11-nachtsilhouette-dof-probe.mjs,
tests/render3d-post-dof-rand-kontur.test.ts, docs/lanes/…, shots/abnahme/m11-post-dof-rand-kontur-*.png.

## Methode (Probe, unverändert von der Vorgänger-Lane übernommen)

`scripts/m11-nachtsilhouette-dof-probe.mjs` (Instance-Override-Fan 48 Gegner,
Zeit-Freeze 158.0 s, dSep = max(dLuma, dChroma, dLumaEdge) aus der A/B-
Differenzmaske, Rand/Mitte-Klassifikation wie Vorgänger-Lane). KEINE FPS-/Zeit-
Messung → ohne flock. Belege nach `~/games/.evidence/m11-render3d-post-dof-rand-kontur/`.
Gate (VOR dem Fix fixiert): je Stand rand n ≥ 3, mitte n ≥ 3, rand dSep mean
≥ 0.10 UND rand dSep mean ≥ 0.8 × mitte dSep mean.

## K1 — Vorher (#25625)

Belege: `~/games/.evidence/m11-render3d-post-dof-rand-kontur/{vorher,vorher-lauf2}.json`
(+ on/off-PNGs). 2 Läufe bitgleich (stands/enemies-Felder identisch, Node-Check).
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.

| Stand | rand dSep mean (n) | mitte dSep mean (n) | rand/mitte | Gate (≥ 0.10 UND ≥ 0.8 × mitte) |
|---|---|---|---|---|
| brunnenrand | 0.1090 (8) | 0.1649 (6) | **0.661** | **FAIL** (Ratio) |
| statue | 0.1093 (8) | 0.1615 (10) | **0.677** | **FAIL** (Ratio) |
| treppe | 0.1233 (11) | 0.1413 (10) | 0.873 | PASS |

Replikation des K1-Befunds der Vorgänger-Lane: Gate FAIL an 2/3 Ständen
(brunnenrand, statue), rand dSep mean ≥ 0.10 überall erfüllt. Absolutwerte
leicht anders als die Vorgänger-Messung (0.77/0.64) — main hat seit dem
gemergte Lanes (u. a. wisp-glimmer-dither); das Muster (2/3 FAIL, treppe
grenzwertig PASS) ist identisch.

**Verteilungs-Befund (wichtig für K2):** von den 27 Rand-Gegnern liegt
KEINER mit Mittelpunkt jenseits der 0.46-Grenze (brunnenrand/statue/treppe:
0/8/0, 0/8/0, 0/11/0 Gegner > 0.46). Ein multiplikativer Fade NUR im
Streifen |vUv.y−0.5| > 0.46 → 1.0 (Kante) trifft damit keinen der gemessenen
Gegner-Mittelpunkte. Option 1 wird wie gebrieft umgesetzt und gemessen
(Anlauf 1); ein FAIL ist bereits aus der Verteilung ablesbar.
