# Lane m11-render3d-wasser-w3-nachbesser — Wasser/Mondpfad Feinjustierung (w2-K5-Nachbesserungen)

Folgelane von m11-render3d-water-ufer-w2 (art-director K5: **4/5 PASS**, drei kleine
Nachbesserungen ①②③ als Backlog gemeldet) und m11-render3d-water-mondpfad-spiegel
(K6-Muss-Korrekturen, water.ts-Stand `d6f14ff7` = Ist-Baseline dieser Lane).
Ziel: Wasser/Mondpfad auf art-director **≥ 4/5** feinjustieren:

- ① oberste zwei Mondpfad-Dashes an die Crispness der unteren angleichen (Weichzeichner-Urteil K5).
- ② Spiegel-Silhouette unter dem rechten Schilf-Horst aus dem „Kasten" in eine organische Horst-Form.
- ③ Kap-Ellipse-Glow-Kante um 1 Stufe härten (Kap + Stummel bleiben, keine Rückkehr zum Gauß-Smear).
- ABNAHME (Watch-Item w2, Pflicht): 1–2 s Bewegungs-GIF des Mondpfads bei Kamerabfahrt
  als Flacker-Beleg (Determinismus beweist nur Statik).

## Abnahme-Grenzen (VOR der Messung fixiert, 2026-11-30)

Messwerkzeug: `scripts/m11-wasser-w3-probe.mjs` (Kopie/Erweiterung des frozen
w2-Probe `scripts/m11-water-ufer-w2-probe.mjs` — gleiche Messwege, plus Dash-Crispness-
Metrik; KEIN FPS-Skript → OHNE flock; T=7.25, Determinismus 2× frameAt bitgleich,
iGPU-Pflicht: `rendererValid` true, kein SwiftShader).

**Erhalt-Pflicht (Vorgänger-Lanes, unverändert verletzt-frei):**

| Pin | Gate | Referenz (k6fix3/after3) |
|---|---|---|
| Pilz mirrorLift | ≥ +0.05 | +0.195 |
| Pilz tealFrac | ≥ 0.25 | 0.6 |
| deep meanLum | [0.08, 0.115] | 0.090 |
| Schilf-Spiegel-Pixelanteil accentFracMean | > 0 | 0.337 |
| Schilf silLiftMean | < 0 (dunkle Silhouette) | −0.036 |
| Dash-Form: maxRunPx | ≤ 6.5 px (2–6-px-Fenster) | 4.68 |
| Dash-Kette gebrochen: gapFrac | ≥ 0.9 | 0.98 |
| Dash-Sichtbarkeit dashPeakContrast | ≥ 0.05 (Briefing-Tor) | 0.1423 |
| Determinismus (2× bitgleich) | ✓ | ✓ |

**Zum dashPeakContrast-Gate:** das w2-Pass-Gate 0.154 ist nach dem Fleck-Basis-Anker
(K6, mondpfad-spiegel-Doku „Offene Punkte" 3) strukturell nicht mehr äquivalent zur
reinen Dash-Sichtbarkeit — der Probe-Wert misst dort keinen Schilf-Glint-Beitrag mehr.
Gate dieser Lane ist das absolute Briefing-Tor 0.05 mit Referenz 0.1423; **keine**
Anpassung der Dash-Werte, um 0.154 zu erreichen (kein Evidence-Gaming).

**Neue Feinwerte (K2–K4, werden nach Umsetzung in K5 gepinnt):**

| Feinwert | Gate |
|---|---|
| ① Dash-Plateau-Garantie: Dash-Maske hat bei jeder Entfernung/Kette einen t=1-Kern ≥ dLen/4 | JS-Pin + Shot |
| ② Schilf-Silhouette organisch: Taper (Basis → Spitze) + interpoliertes Zell-Wellenprofil, schmal | JS-Pins (Halfweite < 0.1 m an jeder Stelle) |
| ③ Kap-Kantenprofil: Plateau im Kap-Inneren (smoothstep LO), Ellipsenform/-radius unverändert, Kante < 0.03 am Ellipsenrand | JS-Pins |

Vorher-Beleg: `~/games/.evidence/m11-render3d-wasser-w3-nachbesser/vorher.json`
(tag=vorher-w3, Vorgänger-Probe unverändert).

## Karten

### K1 — Vorher-Probe + Grenzen (#23329)
Grenzen oben fixiert (vor der Messung). Probe-Lauf: siehe Beleg-JSON.

## Offene Punkte
- (noch keine)
