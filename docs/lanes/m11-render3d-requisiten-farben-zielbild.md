# Lane m11-render3d-requisiten-farben-zielbild

**Auftrag (Dom 2026-11-29T09:45Z, Wünsche von Dom.md Z.367-368 Punkt 4):** Requisiten farbig und plastisch —
Stein grau-beige, Holz braun, Leuchtpilze leuchtend türkis (Effekt-Lichter/Emissive) — nicht entfärbt durch Nebel;
Nebel nur in der Ferne/oben. Verbindlicher Leitfaden: V2-HD2D-Leitfaden §7.2. ZIELBILD:
`~/games/coding-brain/Wissen/zielbild/ZIELBILD.png`.

**Dateien (Disponent):** src/render3d/props.ts, src/render3d/propsGltf.ts, scripts/m11-props-farben-probe.mjs,
tests/render3d-props-farben.test.ts, shots/m11-props-farben-*, shots/abnahme/m11-props-farben-*, diese Doku.

## ZIELBILD-Referenzbänder (K1, eigene Bildmessung)

Messung: `scripts/m11-zielbild-farbband.mjs` (PIL, Mittel + Median je Region) → JSON
`~/games/.evidence/m11-render3d-requisiten-farben-zielbild/zielbild-farbband.json`.
Regionen: Stein = Kapelle (530,55,610,150), Grabstein (575,295,640,375), Mauern (35,440,120,510);
Holz = Stamm rechts (870,240,915,340) + links (108,250,160,340) mit Warmfilter (r ≥ b+10, r > 35 —
ohne Filter dominiert Nebel-Hintergrund); Pilze = 4 Hüte (55,515,105,555 / 255,875,310,930 /
490,845,540,900 / 820,755,870,805).

| Typ | Messung (Median) | Briefing (Argus 09:4xZ) | Finales Zielband (Lane-Entscheid) |
|---|---|---|---|
| Stein | #323a3b (alle Regionen gemittelt), warme Lit-Flächen Grabstein `#8c7159` | #7d7a72 / #8a8f94 | **Stein grau-beige: rgb ≈ 0x6a–0x8a, r ≈ b, leicht warm** (Briefing-Werte = beleuchtete Steinflächen; meine ganzen Regionen enthalten Schattseiten → Schattband entsprechend dunkler) |
| Holz | #483a33 (Warmfilter) | ~#4a4038 | **Holz warm-braun rgb(72,58,50) ±10** — Messung bestätigt Briefing |
| Pilz | Hüte #29a597/#398c87/#208f89 → ~#2a9d88, Highlight Richtung #3fd0c9 | ~#3fd0c9 | **Emissive türkis ~#3fd0c9** (Briefing = Glanzlicht der Hüte; Körperband ~#2a9d88) |

Die Bänder gelten im SRGB-Raum des ZIELBILD (rendern mit Toon-Rampe → getonte Werte, nicht 1:1 das Albedo).

## K1 Baseline (Karte #19641) — 2026-11-29

- Vorher-Shots (1280×720 nativ, Mock-Sim wegen sight-Hooks — bei `sim=bind` gehört der Spieler der Sim,
  `setPose` wird ignoriert; Props/GLB-Bindung ist quellenunabhängig):
  `shots/abnahme/m11-props-farben-vorher-{uebersicht,ufer,typ-stein,typ-stein2,typ-holz,typ-pilz}.png`.
- Probe: `scripts/m11-props-farben-probe.mjs --tag vorher --offset 0.9` (Nah-Shots: Pose 0,9 m nördlich
  der ersten Instanz des Rezepts → Prop zwischen Kamera und Held; Rezept→Typ: moor-mooskiesel +
  ruinen-mauer-fragment = Stein, moor-baum-totholz = Holz, moor-leuchtpilz = Pilz).
- Typ-Region-Messung (Pixel-Mittel/Median je Typ-Region, Rects auf den vorher-Shots per Sichtwahl gelegt,
  identisch für nachher): `~/tmp/m11-render3d-requisiten-farben-zielbild/typ_regionen.py` →
  `~/games/.evidence/m11-render3d-requisiten-farben-zielbild/typ-regionen-vorher.json`:

| Typ-Region | vorher Mittel | vorher Median |
|---|---|---|
| holz (Stamm) | #1b1812 | #020101 |
| pilz (Hut) | #192924 | #1a2f25 |
| stein (Kiesel) | #17140a | #160b03 |
| stein2 (Mauer) | #2d2c21 | #322309 |

  Befund: Stein/Holz lesen sich fast schwarz-braun (keine grau-beige/braune Plastizität), der Pilz-Hut ist
  dunkel blauviolett mit gelben Punkten (GLB-Textur, KEIN Emissive) — weit weg von ZIELBILD.
- Props-Bindung (Regression-Baseline): glbInstances **56**, fallbackInstances 63, failed **[]**, budgetSkipped 328.
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (nicht SwiftShader).
- Zusatz-Skript `scripts/m11-zielbild-farbband.mjs` (über die Disponent-Liste hinaus, Begründung: K1 verlangt
  die Band-Verifikation an der ZIELBILD-Datei; reines Messwerkzeug, ändert kein Spielverhalten).
