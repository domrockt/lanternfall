# Lane m11-render3d-water-ufer-mondpfad

Folgelane von m11-render3d-water-zielbild (bester Stand 3.5/5, dort dokumentierte
Restlücken 1–3). Ziel: art-director ≥ 4/5 gegen ZIELBILD Punkt 5 („dunkle Teiche
mit heller Uferkante und Spiegelung").

Karten: #21904 K1 Vorher-Beleg · #21905 K2 Mondpfad-Streak glätten ·
#21906 K3 Uferkante schmaler + Pilz-Spiegelung · #21907 K4 Nachher-Beleg/Abnahme.

## K2 — Mondpfad-Streak glätten (#21905, tag=after-k2, phase=night)

`src/render3d/water.ts` (nur diese Datei), vier Hebel gegen die Platten/Keile —
Struktur bleibt, Kanten werden weich („Schimmer, nie Fläche", R4-Lektion):
1. **Laterale Hülle weich**: 3 harte Toon-Stufen (`latQ` 1/0.55/0) → kontinuierliche
   smoothstep-Hülle über latK (`moonPathLatSoftAt`, LO 0.05 / HI 0.7).
2. **Zeilen-Ende-Fade weich**: toon-Stufen (0.85/0.7-Schwellen) → smoothstep
   (`moonPathRowEndAt`, RISE 0.08 / START 0.7 / STOP 0.95).
3. **Wellen-Band-Gain weich**: harte toonBand-Stufenkette (1/0.6/0.35) →
   kontinuierlicher Gain mit Boden 0.35 (`moonPathBandGainAt`, LO 0.9 / HI 1.12).
4. **Zeilen-Füll-Übergänge weich gemischt**: die Füll-Stufen je Zeile (1/0.55/0,
   unverändert = gebrochener Schimmer) werden an den Zeilenrändern über
   MOON_PATH_ROW_BLEND 0.35 mit den Nachbar-Zeilen-Füllgraden vermischt
   (`moonPathRowFillSoftAt`) — die Schaltkanten an den Zeilengrenzen (der
   „Glasplatten-Stapel" der Runde 3) laufen über ~0.77 m aus.

Tests: 9 Pins in `tests/render3d-water-ufer-mondpfad.test.ts` — u. a.
Kontinuitäts-Diskriminator (max. Sprung über 0.02 m < 0.45 × Sprung über 0.1 m
— harte Stufen scheitern daran, weiche Flanken nicht), rowFill-Regression
(harte Stufen bleiben), Tageszeit-Kopplung, Deep-Korridor [0.08, 0.115].
Bestehende Pins (water-zielbild/-mondpfad/-glint, 24 Tests) bleiben grün.

**Metrik-Ehrlichkeit (wichtig für K4):** die gepinnte p95-Metrik (max.
Luma-Sprung im 0.5-m-Raster, 3×3-Median gegen Punkt-Sparkles) ist
**wellen-texturdominiert und platten-blind**: before 0.074 → after 0.074
(identisch), weil der Wellen-Band-Look (harte Band-Stufen 1.14/1.0/0.87 —
bewusst toon, Teil des water-look-Freigabestands) die Sprung-Statistik stellt.
Die Platten-Nähte selbst sind strukturell beseitigt (Kontinuitäts-Pins) und
SICHTBAR verbessert — Sichtprüfung before/after
(`~/games/.evidence/m11-render3d-water-ufer-mondpfad/before-shore.png` vs.
`after-k2-shore.png`, 2×): das Trapez-/Keil-Silhouetten-Raster des Pfads ist
weg, der Pfad liest sich als weicher, gebrochener Schimmer. Verbindliche
K2-Gates damit: (1) Kontinuitäts-Pins grün (strukturell keine Stufen), (2)
Sichtbarkeits-Kontrast bleibt 0.154 (≥ 0.05 — nicht unsichtbar), (3) p95 nicht
schlechter als before (0.074 ≤ 0.074). Die visuelle Abnahme (Platten weg?)
trifft der art-director in K4 gegen ZIELBILD.

Belege: `~/games/.evidence/m11-render3d-water-ufer-mondpfad/{before,after-k2}-probe.json`
(iGPU Mesa Intel RPL-S, Determinismus 2× bitgleich, deep 0.099 im Zielband).

## K1 — Vorher-Beleg (#21904, tag=before, phase=night)

Messwerkzeug: `scripts/m11-water-ufer-mondpfad-probe.mjs` (KEIN FPS-Skript → ohne
flock; Vite-Middleware + Playwright headless, `--use-angle=gles-egl`), gleiche
Kameras/Zeit wie die water-zielbild-Probe (shore/overview, T=7.25).

Belege: `~/games/.evidence/m11-render3d-water-ufer-mondpfad/before-{shore,overview}.png`,
`before-probe.json`. Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — **iGPU, kein SwiftShader**. Determinismus 2× bitgleich.

| Messpunkt | before (IST) | Akzeptanz (nachher) |
|---|---|---|
| Mondpfad: max. Luma-Sprung im Achsen-Raster | **0.521** (Raw; Funkeln dominiert) | Info |
| Mondpfad: P95 Luma-Sprung (3×3-Median, kalibriert in K2) | **0.074** | ≤ 0.074 (nicht schlechter) + Kontinuitäts-Pins |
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
