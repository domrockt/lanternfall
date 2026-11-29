# Lane m11-render3d-water-anim — Wasser im 3D-Proto lebendig (Zeit-Animation)

Ziel: Die Wasseroberfläche im HD-2D-Proto ist **zeitanimiert** (2D-Referenz A8
„Wasser bei 1x lebendig/animiert“). Karten K1–K5, je ein Commit
(`M11-m11-render3d-water-anim:`-Präfix, Board-Präfix `m11-render3d-water-anim`).

## K1 — Bestandsaufnahme (Karte #18318)

**Befund: Der Fragment-Shader von `src/render3d/water.ts` ist bereits
zeitanimiert** — alles läuft über `uTime`:

| Effekt | Zeitterm (WATER_FRAG) |
|---|---|
| Wellen-Bänder | `sin(s1 + uTime*1.4)`, `w2 +uTime*1.0`, `w3 −uTime*0.6` → 3 Toon-Stufen |
| Schaum-Lücken | `floor(uTime*1.5) * 7.31 / 13.7` (zellenweise umschaltend) |
| Schaum-Arcs | `fract(depth*6.0 − uTime*0.15)` (laufende Böen) |
| Mond-Glint-Normale | `sin(x*0.9 + uTime*0.7)`, `cos(z*0.8 − uTime*0.6)` |
| Bodennebel-Patches | `sin(x*0.21 + uTime*0.23) * sin(z*0.17 − uTime*0.19)` |

JS-Spiegel `waveBand(wx, wz, t)` ist zeitsynchron (gleiche Terme).

**Zeit fließt aber nur, wenn der Aufrufer `WaterSurface.update(t, …)` mit
wachsendem `t` aufruft:**
- `scripts/m11-render3d-water-probe.mjs`: `frameAt(t)` ruft `water.update(t, …)`
  pro Frame → Probe animiert. ✅
- `src/render3d/main.ts`: konsumiert `TerrainRing.water` **nicht** — das
  sichtbare Spiel rendert den WorldField-Wasser-Shader (`worldfield.ts`,
  fremder Claim). WaterSurface bleibt Proto/Probe-Seite (bekannt aus
  m11-render3d-water-look.md, Punkt „Merge-Notiz“). → **Offener Punkt** unten.

**NICHT zeitanimiert (Arbeitsflächen dieser Lane):**
1. **Geometrie statisch flach** — kein Vertex-Ripple; Quads liegen fix auf
   `WATER_LEVEL_M + WATER_Y_OFFSET`.
2. **Keine langsame Grundwelle (Swell)** — die drei Lagen pulsieren (Toon-Stufen
   knipsen), aber die Bänder wandern kaum sichtbar über die Fläche.
3. **Schaum-Band am Ufer „atmet“ nicht** — `foamBase` kommt konstant aus der
   gebackenen Maske (Kanal B); die Band-Kante steht fix am Ufer, nur Lücken/
   Arcs laufen. K3: Band-Kante/Breite mit Wellenphase wandern lassen.

## Übernommene offene Punkte aus docs/lanes/m11-render3d-water-look.md

| # | Punkt | Umgang in dieser Lane |
|---|---|---|
| 1 | Mondpfad streak-artig strecken; Laternen-Fleck warm abheben | außerhalb des Auftrags (Glanz, nicht Anim) → bleibt offen, hier dokumentiert |
| 2 | Foam-Platten unregelmäßigere Kanten/Risse | **K3 übernimmt**: wandernde Kante + Wellenphase bricht die Platten zusätzlich auf |
| 3 | Requisiten/Details fehlen in der Probe-Szene | World-/Props-Lane, nicht water.ts → bleibt offen |
| 4 | waterBlend (R-Kanal) gebacken, im Shader ungenutzt | prüfe in K3, ob die wandernde Kante den R-Kanal nutzen kann; sonst offen |
| 5 | `reedTex`-Feld-Typ-Lüge (`DataTexture` statt `null`-fähig) | **K2/K4 übernimmt** (Type-Fix in water.ts, mein Claim) |
| 6 | waveBand-Frequenzen nicht gepinnt (JS/GLSL-Drift-Risiko) | **K4 übernimmt**: Test pinnt Frequenzen beider Seiten |
| 7 | `TerrainRing.water` in src/ nirgends konsumiert | bleibt offen — Übernahme in WorldField gehört in eine Lane mit Claim auf worldfield.ts |

## Mess-/Abnahmevertrag (vor K2 festgelegt)

- **Anim-Beweis:** GIF ≥ 8 Frames über ≥ 2 s; Pixel-Diff > 0 zwischen Frames
  (Kamera fix) — Probe misst Diff je Framepaar, JSON nach `~/games/.evidence/m11-render3d-water-anim/`.
- **art-director:** ≥ 4/5 an GIF/Screenshots (lebendige, langsame Wellen; Ufer
  atmet; kein Flimmern/Strobo).
- **Perf:** Burst-FPS (Probe, `flock /home/ai/games/.lf-perf.lock`) relativ zur
  Vorher-Baseline nicht schlechter (> −5 % Toleranz).
- **Near-White-Korridor:** Anteil Near-White-Pixel in den Probe-Frames nicht
  schlechter als Vorher (gleiche Szene, gleiche Kamera).
- Eine Vorher-Messung (Baseline) wird **vor** K2 committet.
