# Lane m11-render3d-worldfield-water-anim

Ziel: Das sichtbare Spielwasser (`WorldField`, worldfield.ts) bekommt die geprüften
Wellen-/Schaum-Terme der WaterSurface-Lanes (m11-render3d-water-look / -water-anim).
Offener Punkt water-look „Ergebnisse / offene Punkte" und water-anim Tabelle Punkt 7:
das echte Spielwasser rendert statisch hinter dem Probe-Stand zurück.

Karten: #18970 (K1 Wellen-Terme), #18971 (K2 atmende Schaum-Kante),
#18972 (K3 Tests), #18973 (K4 Probe + Abnahme).

## Baseline (VOR dem Fix, Commit-Stand 288bf062)

Probe: `scripts/m11-worldfield-water-probe.mjs`, In-Page-WorldField-Render
(512×288, fixe Ufer-Kamera, kein Post-Pass — Metrics auf dem rohen Frame-Buffer,
Vorher/Nachher über denselben Pfad vergleichbar). Belege:
`~/games/.evidence/m11-render3d-worldfield-water-anim/baseline/`.

| Metrik | Baseline | Vertrag |
|---|---|---|
| Frame-Diffs (12 Festzeit-Frames, Δt 0.25 s) | > 0 in 11/11 Paaren (Alter Shader war bereits fragment-animiert) | Beweis Anim |
| LumaMean (gamma-korr., Rec.709) | 46.07 | Nachher nicht schlechter |
| Near-White-Korridor (mean) | 0.0 | nicht schlechter |
| Burst-FPS (4 s, 512×288) | 60.56 | nicht schlechter (−5 % Toleranz) |
| Determinismus (2× frameAt(7.25)) | bitgleich | deterministisch |
| Renderer | ANGLE Mesa Intel RPL-S — kein SwiftShader | gültig |

Hinweis ehrlich notiert: Der alte WorldField-Wasser-Shader war bereits
fragment-seitig zeitanimiert (2 sin-Lagen, Puls). Der Zuwachs dieser Lane ist
die **Interferenz-Wellen-Lage** (w1–w3 + Domain-Warp, w4 Swell — wandernde
Toon-Bänder wie im Probe-Stand) und die **atmende Schaum-Kante** (water-anim K3).

## K1 — Wellen-Terme (Karte #18970)

(TBD)

## K2 — Atmende Schaum-Kante (Karte #18971)

(TBD)

## K3 — Tests (Karte #18972)

(TBD)

## K4 — Probe + Abnahme (Karte #18973)

(TBD)

## Ergebnisse / offene Punkte

(TBD)
