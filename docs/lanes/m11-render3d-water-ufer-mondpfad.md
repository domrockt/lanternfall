# Lane m11-render3d-water-ufer-mondpfad

Folgelane von m11-render3d-water-zielbild (bester Stand 3.5/5, dort dokumentierte
Restlücken 1–3). Ziel: art-director ≥ 4/5 gegen ZIELBILD Punkt 5 („dunkle Teiche
mit heller Uferkante und Spiegelung").

Karten: #21904 K1 Vorher-Beleg · #21905 K2 Mondpfad-Streak glätten ·
#21906 K3 Uferkante schmaler + Pilz-Spiegelung · #21907 K4 Nachher-Beleg/Abnahme.

## K1 — Vorher-Beleg (#21904, tag=before, phase=night)

Messwerkzeug: `scripts/m11-water-ufer-mondpfad-probe.mjs` (KEIN FPS-Skript → ohne
flock; Vite-Middleware + Playwright headless, `--use-angle=gles-egl`), gleiche
Kameras/Zeit wie die water-zielbild-Probe (shore/overview, T=7.25).

Belege: `~/games/.evidence/m11-render3d-water-ufer-mondpfad/before-{shore,overview}.png`,
`before-probe.json`. Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — **iGPU, kein SwiftShader**. Determinismus 2× bitgleich.

| Messpunkt | before (IST) | Akzeptanz (nachher) |
|---|---|---|
| Mondpfad: max. Luma-Sprung im Achsen-Raster | **0.521** | < 0.30 (Info) |
| Mondpfad: P95 Luma-Sprung | **0.112** | **≤ 0.06** („Platten" weg) |
| Mondpfad: Sichtbarkeits-Kontrast innen↔außen | **0.154** | ≥ 0.05 (nicht unsichtbar, R4-Lektion) |
| Uferband: mittlere Breite (Welt-m, blend 0.5→0.8) | **0.994 m** (158 Uferzellen) | −≥ 30 % (≤ 0.696 m) |
| Uferband: σ der Breite | **0.079 m** | > 0.079 (Variabilität/Notches) |
| Pilz-Spiegel: mirrorLift (Wasser unter Cluster vs. Kontrolle) | **−0.091** (2 Proben, s. Caveat) | ≥ +0.05 und tealFrac ≥ 0.25 |
| Regression: deep meanLum | **0.099** | ≈ 0.09-Zielband [0.08, 0.115] bleibt |

Befund (before-shore.png, 2×): Uferband als breite helle „Beton-Kante“ (~40 px),
Mondpfad mit harten Kachel-/Keil-Stufen, keine Pilz-Spiegelung sichtbar —
deckungsgleich mit den drei Restlücken der water-zielbild-Abnahme.

**Caveat Pilz-Messung (dokumentiert, Supervisor-Stop nach 2 Probe-Iterationen):**
die echten moor_mushroom-Cluster (worldgen-SSOT, 32 Pilze nahe Ufer) stehen
überwiegend > 3 m landeinwärts — bei flacher Probekamera liegen ihre
Spiegelpunkte an der Wasserebene landseitig; nur 2 Proben treffen gerendertes
Wasser (debug.mirrorWaterFail 27). Der before-Wert belegt „keine Spiegelung“
(lift −0.091, tealFrac 0); der after-Vergleich nutzt dieselben Sample-Punkte,
der K3-Tupfer rendert mit Gauß-Falloff um den Spiegelpunkt und überstreicht
die ufernahen Proben. Falls der after-Lift trotzdem nicht nachweisbar ist,
wird der Tupfer-Beleg über einen zusätzlichen ufernahen Probepunkt (deterministisch
per reedHash) geführt — dokumentiert in K4.
