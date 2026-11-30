# Lane m11-wasser-schilf-stufen-zaehler — Robuster Pixel-Stufen-Zähler (Folgeauftrag schilf-stufen)

Folgelane von m11-render3d-wasser-schilf-stufen (offener Punkt 1, siehe dort
„Offene Punkte“): der Pixel-Stufen-Zähler misst auf main nur 4 von 16 Horsten
(Maske/segN-Filter, Offscreen) und saturiert nahe dem Ufer am 0.14-hi-Rand
(Umfeld seit wasser-ufer-saum/wasser-saum-rest dunkler). Erhalt-Truth bleibt das
formgleiche JS-Profil (`reedMirrorSilhouetteAt`); diese Lane macht den Pixel-Zähler
zu einem verlässlichen zweiten Messbein — **ohne** water.ts-/Shader-Edit, ohne
Gate-Lockerung (dashPeakContrast-Tor 0.05 bleibt).

## Regeln (aus Briefing)

- Arbeit nur in `scripts/m11-wasser-schilf-stufen-probe.mjs` +
  `docs/lanes/m11-wasser-schilf-stufen-zaehler.md` + `shots/abnahme/m11-schilf-zaehler-*.png`.
- KEIN FPS-Skript → ohne flock. Determinismus: 2× frameAt(T=7.25) bitgleich.
  iGPU-Pflicht (`rendererValid`, kein SwiftShader).
- Belege (Mess-JSON/PNG) nach `~/games/.evidence/m11-wasser-schilf-stufen-zaehler/`,
  nur Abnahme-Bilder nach `shots/abnahme/`.

## K1 — Repro: 12 nicht erkannte Horste + Ufer-Sättigung (#24976)

Unveränderte Probe (Stand nach Merge der Vorgänger-Lane), tag=baseline-main,
Seed fix (WORLD_SEED 1234), T=7.25, iGPU `Mesa Intel(R) Graphics (RPL-S)`,
rendererValid=true, Determinismus 2× bitgleich, 0 JS-Fehler, Erhalt-Gates alle grün.
Belege: `~/games/.evidence/m11-wasser-schilf-stufen-zaehler/baseline-main-probe.json`
(+ `baseline-main-{shore,overview}.png`).

| Metrik | Ist (baseline-main) |
|---|---|
| Reed-Uniforms im Frame | 16 |
| Pixel-Zähler: gemessene Horste | **4 von 16** |
| Pixel stepCounts | [0, 0, 0, 2] — mean 0.5, 1/4 mit ≥ 1 Stufe |
| davon am 0.14-hi-Rand gesättigt | 1 (`saturatedN`) |
| JS-Truth (formgleich, 12 feste Horst-Seeds) | [1,2,1,1,1,2,0,2,2,1,2,1] — maxHalfW 0.0900 m |
| `reedMeasure`-Nebenbefund | offscreen=46 Sample-Punkte über 16 Horste (Shore-Kamera sieht die meisten Horste nicht), notWater=0 |

**Ursachen (aus dem Code der Probe, unverändert reproduziert):**
1. **Offscreen:** die Shore-Kamera framt nur einen kleinen Wasserausschnitt;
   12 der 16 Horste liegen außerhalb des Frustums bzw. ihre Profile haben
   < 8 gültige Samples → übersprungen.
2. **Bisektions-Sättigung:** festes Schwellwert-Kriterium `lum < ctrl − 0.03`
   (ctrl = 0.5 m quer) kollidiert mit dem dunkleren Ufer-Milieu — nahe dem Ufer
   ist auch das Umfeld dunkler als ctrl − 0.03 → die Bisektion läuft an den
   hi-Rand (0.14) und misst die dunkle Umgebung statt der Silhouette
   (`saturatedN`, Profil wird aus dem Halbbreiten-Gate genommen).
3. **Maske/segN-Filter:** Zentrum UND Kontrollpunkt müssen waterBlend ≥ 0.5
   haben, sonst Sample = null;Profile mit < 8 gültigen Samples fallen ganz raus.

Damit ist K1-Abnahme erfüllt: Repro-JSON mit per-Horst-Status (stepCounts,
saturatedN, measured=4/16) + Screenshots liegen vor.
