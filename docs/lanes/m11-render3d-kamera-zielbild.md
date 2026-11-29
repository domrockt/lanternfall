# Lane m11-render3d-kamera-zielbild

Ziel (Dom, verbindlich 2026-11-29 09:45Z — `~/games/coding-brain/Lead/Wünsche von Dom.md` Z.354-373):
Kamera/Bildmaßstäbe gegen ZIELBILD (`~/games/coding-brain/Wissen/zielbild/ZIELBILD.png`) —
**Held 8-10 % der Bildhöhe, normale Gegner 6-8 %, kleine Typen (Fledermaus/Schleim) ≥ 4 %,
Bosse 15-25 %, Sichtfeld ≈ 18-22 m breit**, Neigung ~50°, Texel-Snap (Leitfaden §5.3) erhalten.

Karten: #19290 K1 Baseline · #19291 K2 Hebel · #19292 K3 Verifikation · #19293 K4 Doku.
Dateien (Disponent): src/render3d/main.ts, scripts/m11-kamera-zielbild-probe.mjs,
tests/render3d-kamera-zielbild.test.ts, docs/lanes/…, shots/m11-kamera-zielbild-*, shots/abnahme/m11-kamera-zielbild-*.

---

## K1 Baseline (IST) — #19290

Probe: `scripts/m11-kamera-zielbild-probe.mjs` am echten Game-Entry
(`src/render3d/index.html?sim=bind&res=host&probe=1`), EINE Session, beide Viewports per Resize.
Messung: NDC-Projektion der GERENDERTEN Billboard-Quadrate (`__lf3d.kamera.figures()`, Instanz-Matrizen
= Render-Wahrheit) + Querverweis Pixel-Bounding-Box im Framebuffer (2d-Canvas-Readback).
Belege: `~/games/.evidence/m11-render3d-kamera-zielbild/before.json` + `before-1280x720.png` + `before-960x540.png`.

- WebGL-Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (KEIN SwiftShader).
- 0 JS-Fehler. Probe PASS.

### IST-Werte (dist 14 m, fov 25°, tilt 50°, Kameradistanz-Filter: Gegner < 60 m, Boss < 150 m)

| Figur | Welthöhe | % Bildhöhe (med, 960x540 ≈ 1280x720) | Band (SOLL) | Urteil |
|---|---|---|---|---|
| bog_rat (kleinste gerenderte Klasse) | 0,72 m | **7,82 %** (5,89-7,96) | klein ≥ 4 % | ✓ |
| wisp | 0,95 m | **10,47 %** | klein ≥ 4 % | ✓ |
| „normaler Gegner" (Klasse 1,1 m — s. Bug unten wird aktuell als bog_rat/wisp-Zelle gerendert) | 1,10 m | rechnerisch ~11,9 % | 6-8 % | ✗ zu groß |
| Boss moor_queen | 1,75 m | **20,0 %** | 15-25 % | ✓ |
| Held | — | **nicht gerendert** (hero.rendered = false) | 8-10 % | nicht messbar |
| Sichtfeld Breite | — | **11,0 m** | 18-22 m | ✗ zu schmal |

### SOLL-Referenz aus ZIELBILD (nachgemessen, manuell, Saat-Kästen 4x — ±1 pp)

| Figur | px (y) | % von 1024 |
|---|---|---|
| Held (Kapuze→Füße) | 444→560 | **≈ 11,3 %** |
| Skelett (rechts, zur Kamera gebeugt) | 440→548 | **≈ 10,5 %** |
| Fledermaus (Mitte) | ~555→615 | **≈ 5,5-6,5 %** |
| Schleim (vorn) | 887→985 | **≈ 9,5 %** |

Abweichung Dom-Bänder ↔ ZIELBILD: die Bänder (8-10 / 6-8 / ≥4 / 15-25) sind eine normierte Fassung des
ZIELBILD-Looks (ZIELBILD selbst: Held ≈ Skelett ≈ 10-11 %, kleine Typen 5-10 %). Maßgeblich bleiben die
Bänder; die ZIELBILD-Messung bestätigt Größenordnung und Verhältnis Held > Gegner > klein.

### Befunde (fremde Dateien — nur gemeldet, NICHT geändert)

1. **Klassen-Mapping-Bug** `src/render3d/simSource.ts` (`mirrorRenderView`, ~Z.631): `v.type[i] =
   atlasRowForDef(ENEMY_LIST[defIndex])` spiegelt Mock-Atlas-Zeilen (0/1/2 nach radius) statt `defIndex`
   — Vertrag in billboards.ts Z.40-44 verlangt defIndex. Folge: ALLE Gegner rendern mit bog_rat-/
   wisp-Zelle (Größe+Sprite falsch); Tier-1-Klassen (bat/slime/skeleton) erscheinen nie. → `requests.md`.
   - Auswirkung auf diese Lane: der Kamera-Hebel (K2) ist von der Klassenzuordnung unabhängig
     (frac ≈ Welthöhe·cos(tilt)/Sichthälfte — empirisch kalibriert an bog_rat 0,72 m → 7,82 % @ 14 m).
2. **Held nicht gerendert** im Game-Entry: kein HeroBillboard in main.ts-Szene (offener Punkt
   m11-assets-mira-bind; hero.ts fremd geclaimed). Held-Band erst nach Bindung prüfbar. → `requests.md`.
3. **Parked-Slots im Render-Zähler**: mesh.count = 1024 (Kapazität) statt lebende Slots — dokumentiert
   in simSource.ts Z.611-622 als bewusste Interimslösung (Fix gehört m11-render3d-billboard-atlas).
   Probe filtert camDist > 60 m.

### Hebel-Rechnung (Grundlage K2)

Empirisch: frac(h, dist) ≈ h · 1,45 / dist (h in m, frac als Bruchteil; cos(50°)-Vorverkürzung steckt drin,
kalibriert an bog_rat 0,72 m → 7,82 % @ dist 14). Zieldistanz aus den Bändern:

| Band | nötiges dist |
|---|---|
| Gegner 1,1 m → 6-8 % | 20,9-27,9 m |
| Held 1,4 m → 8-10 % (nach künftiger Bindung) | 21,3-26,6 m |
| klein 0,72 m → ≥ 4 % | ≤ 27,4 m |
| Boss 3 m → 15-25 % | 17,7-29,4 m |
| **Sichtfeld 18-22 m** (width = dist·0,789 @ fov 25, 16:9) | **22,8-27,9 m** |

→ **dist 25** schneidet die Intervalle am besten: Gegner 1,05-1,3 m → 6,4-7,9 %, Held 1,35-1,4 m → 8,2-8,5 %,
klein 0,72 m → 4,4 %, Bosse 2,5-3 m → 15,2-18,2 %, Breite 19,7 m. Ausnahmen (gemeldet, nicht eigenmächtig
entschieden): moor_queen (1,75 m, kleinstes Boss) → 10,7 % statt 15-25 % (Band nur mit dist ≤ 17,7 —
kollidiert mit Sichtfeld 18-22 m ⇒ dist ≥ 22,8 und dem Gegner-Band); Gegner-Klassen > 1,3 m
(voidcaller/lich/abom/golem) → 8,2-9,7 % (Band nur mit dist ≥ 26,6-30,9 → Breite 21-24,4 m).

## K2 Hebel — #19291

Änderung: `CAM_SETUP.game.dist: 14 → 25` (EINE Zeile, src/render3d/main.ts; Verfeinerung 24 → 25 aus
derselben K1-Kalibration — dist 25 deckt mehr Klassen in die Bänder, siehe Hebel-Rechnung). fov 25° bleibt
(Leitfaden §5.3 22-28°), tilt 50° bleibt, lift bleibt, Texel-Raster-Snap unverändert (texel leitet sich
aus dist ab). Kein Umbau anderer Systeme, Atlas-CELL nicht angerührt.

Nachher (`~/games/.evidence/m11-render3d-kamera-zielbild/after.json`, gleiche Probe, tick 20181
≈ Sim-Minute 5,6, aliveCount 199):
- Renderer: Mesa Intel RPL-S (gültig), 0 JS-Fehler, PASS.
- bog_rat 0,72 m → **4,29 %** med (Spanne 3,86-4,39; klein ≥ 4 % ✓ am Median)
- wisp 0,95 m → **5,73 %** (✓)
- Boss moor_queen 1,75 m → **10,72 %** (Band 15-25 % ✗ — erwartungsgemäß, s. Hebel-Rechnung)
- Sichtfeld **19,7 m** breit (18-22 ✓)
- rechnerisch (Klasse durch simSource-Klassen-Bug weiterhin verdeckt, s. requests.md):
  normale Gegner 1,05-1,3 m → **6,38-7,90 %** ✓ (Band 6-8), Held 1,35-1,4 m → **8,20-8,51 %** ✓
  (8-10, Bindung offen), 3-m-Bosse → **18,23 %** ✓, bell_golem 2,5 m → **15,19 %** ✓.

Pixel-Querverweis (qualitativ): sichtbarer Sprite-Inhalt bog_rat ≈ 56 % des Quads (Pixel-Bounding 18 px
von 31 px Quad) — kleine Kriecher-Zellen haben sichtbaren Rand; Humanoid-Sheets füllen die Zelle stärker.
Band-Bewertung erfolgt quad-basiert (definierte Render-Größe), der Unterschied ist im Kontaktbogen
sichtbar geprüft.

## K3 Verifikation — #19292

_(folgt)_

## K4 Doku + Abschluss — #19293

_(folgt)_

