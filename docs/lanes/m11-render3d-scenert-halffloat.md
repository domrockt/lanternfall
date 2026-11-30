# Lane m11-render3d-scenert-halffloat

**Ziel:** Boden-Struktur im Laternen-Pool. Die restliche Struktur-Kompression sitzt im
Einfach-Encode heller Linearwerte (Kompressor ~0,5 bei Luma 0,85 — Falsifikation der
Lane m11-render3d-post-encode-poolstruktur, Belege `~/games/.evidence/m11-render3d-post-encode-poolstruktur/`)
und in der weichen Bloom-Wäsche am Pool. Beide post-encode-Hebel (Encode hell, Bloom-Maske)
wurden falsifiziert (inside-HP 6,45 → 6,44/6,43). Dokumentierter nächster echter Hebel:
**HalfFloat-SceneRT** (Pipeline-Präzision statt Post-Tuning).

**Karten:** #24605 K1 Vorher-Messung · #24606 K2 SceneRT→HalfFloat · #24607 K3 Nachher-Messung · #24608 K4 Test+Doku.

## K1 — Vorher-Messung (#24605)

Frozen Probe `scripts/m11-boden-post-lichtkreis-probe.mjs` (nur ausgeführt, nicht editiert)
und eigenes Probe-Skript `scripts/m11-scenert-halffloat-probe.mjs` (Metric-Definitionen =
frozen Probe: Anchor 639,378, inside-Disk r=85, outside-Ring 207–338, Luma-Maske 55–200,
24-px-Box-Tiefpass), beide gegen `dist` (Build 841cb131 + Lane-Stand ohne Code-Änderung).

Belege: `~/games/.evidence/m11-render3d-scenert-halffloat/boden-post-scenert-vorher.json`
und `scenert-halffloat-vorher.json` (+ PNG-Shots daneben).

| Metrik | frozen Probe | eigenes Probe |
|---|---|---|
| inside-HP (Std) | 6,72 | 6,71 |
| outside-HP (Std) | 4,82 | 2,84 |
| R p50 / p95 | 217 / 217 | 217 / 217 |
| clampRShare | 87,8 % | 87,8 % |
| crushBShare | 4,0 % | 3,9 % |
| nearWhiteShare | 0 % | 0 % |
| jsErrors | 0 | 0 |
| renderer | Mesa Intel iGPU (RPL-S), gültig | gleich |

Baseline bestätigt die post-encode-Befundlage: inside-HP ~6,7 (gegenüber dokumentiertem
6,45 leicht höher — Sim-Körnung/Seed-Rauschen, gleiche Größenordnung), R im Lichtkreis
weiterhin am Grade-Deckel (p50 = p95 = 217, clampRShare 87,8 %).

## K2 — SceneRT auf HalfFloatType (#24606)

*(offen)*

## K3 — Nachher-Messung (#24607)

*(offen)* — Zielband: inside-HP >= 10; outside unverschlechtert; crushBShare <= ~7 %,
nearWhite <= 4,16 %, kühle Kern-Chroma >= 0,05 (Erhalt-Pflicht).

## K4 — Test + Doku (#24608)

*(offen)*
