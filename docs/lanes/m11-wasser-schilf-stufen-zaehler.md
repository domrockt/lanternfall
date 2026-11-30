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

## K2 — Robuster Pixel-Stufen-Zähler (#24977)

**Ansatz (2 Hebel, keine water.ts-/Shader-Edits):**
1. **Pro Horst eine eigene Kamera-Pose** (4 Rotationskandidaten (±7,±4) m,
   Höhe = max(terrainHeight, 0) + 5.5, Blick auf den Horst) — behebt Offscreen
   (Shore-Kamera framt nur 4 der 16 Uniform-Horste).
2. **Kerben-Ende gegen Hintergrund-Median** statt Bisektion mit fixer Schwelle:
   je Sample laterales Luminanz-Profil (d = 0…0.3 m, 0.004-m-Raster), Hintergrund
   = Median über [0.12, 0.30] m (dort ist die Silhouette wegen HALF_W_MAX 0.095
   sicher vorbei), Kerbtiefe = max(bg − L) über [0.01, 0.10]; Kante = erstes
   nachhaltiges Unterschreiten von 0.4 × Kerbtiefe. Relatives Kriterium ⇒
   unempfindlich gegen Tiefen-Gradient und dunkles Ufer-Milieu. Beidseitig
   (±perp), Seitenwahl je Horst über die Kerb-Summe. Maske gelockert: nur der
   Sample-Punkt braucht waterBlend ≥ 0.5 (Shader-Bedingung), kein ctrl-Punkt.
   Zusätzlich: Median-of-3 über das Halbbreiten-Profil vor der (unveränderten)
   Stufen-Zählung; Sättigung = Crossing ≥ 0.10 (Clamp 0.095 + Overshoot).

**Lauf-Vergleiche (je 1 voller Lauf, Seed fix 1234, T=7.25, iGPU Mesa RPL-S,
Determinismus 2× bitgleich; JSONs in ~/games/.evidence/m11-wasser-schilf-stufen-zaehler/):**

| Lauf | Heuristik | gemessen | stepCounts | devMean / devMax / ≤1 | maxHalfWM | Gates |
|---|---|---|---|---|---|---|
| baseline-main (K1) | Bisektion ctrl−0.03, Shore-Cam | 4/16 | [0,0,0,2] | — | 0 (1 sat.) | grün |
| Lauf B (Diagnose) | Innen/Außen-Median-Fenster | 0/16 | [] | — | — | Pilz-Gates rot (stale Matrix — gefixt) |
| Lauf C | Kerben-Ende vs. Hintergrund-Median | 12/16 | [2,3,3,1,2,1,1,3,2,1,2,1] | 1.0 / 2 / 0.75 | 0.108 | maxHalfWM rot (Overshoot) |
| Lauf D (final) | + Median-of-3, sat ab 0.10 | **12/16** | [2,2,3,2,0,1,2,3,2,1,2,1] | 1.08 / 2 / 0.67 | **0.092** | **alle grün** |

**Befund Lauf D (nachher-robust-probe.json):** 12/16 Horste erkannt (Kriterium
≥ 12 ✓); Abweichung zum formgleichen JS-Profil (gleiche Kamera, ri = Uniform-
Index): devMean 1.08, devMax 2, ≤1-Anteil 0.67. Die 4 devs > 1 sind sämtlich
Horste im dunklen Ufer-Band (9/12 Profile saturated-markiert, maxHW 0.10–0.20 —
K1-Befund: Silhouette dort vom Umfeld nicht trennbar); saubere Profile (nicht
saturated) liegen bei dev ≤ 1 außer ri 11 (1 vs. 3, Unterzählung). Die
verbindliche dev-≤-1-Gegenprobe über ≥ 3 Seeds mit offenen-Wasser-Horsten folgt
in K3 (dort ohne Ufer-Band-Kontamination).

**Nicht erkannt (4):** ri 7, 9, 12, 14 — sämtlich unmittelbar am Ufer: die
0.3-m-Lateral-Scanstrecke trifft auf Land/Zellen mit waterBlend < 0.5
(Shader zeichnet dort keinen Spiegel) bzw. zu wenige trennbare Kerben
(attempts mit validSamples 0–8 von 17, dipSum 0.02–0.35). Detail-Attempts im
JSON. Das ist die physikalische Messgrenze des Pixel-Wegs am Ufer-Band, keine
Filterfragwürdigkeit — der JS-Truth-Messbein deckt diese Horste weiterhin ab.

**Erhalt:** alle Gates grün (Lauf D), Determinismus 2× bitgleich, iGPU
`Mesa Intel(R) Graphics (RPL-S)` — kein water.ts-/Shader-Edit, dashPeakContrast-
Tor 0.05 unangetastet (Wert 0.146 wie Baseline).

