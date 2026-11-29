# Lane m11-render3d-billboard-licht-zielbild

Ziel: Zielbild-Umsetzung F8-Rest — Billboards nehmen das Laternenlicht über die
Normal-Map an (Toon-Stufen), Figuren am Rand des Lichtkreises bekommen nur
Mondlicht + dezentes kühles Rim (eliteRim.ts nur als Muster, Elite-Rim
unangetastet), Kontaktschatten skaliert mit der Billboard-Größe.
Karten: #19771 K1 Probe · #19772 K2 Hebel · #19773 K3 Tests · #19774 K4 Abnahme.

## K1 — Baseline-Probe (#19771)

Skript: `scripts/m11-billboard-licht-probe.mjs` (eigenes vite-Entry, Muster
`scripts/m11-render3d-eliterim-probe.mjs` — nur gelesen; TerrainRing +
LightsRig + PostPipeline + statische Mini-Sim mit 2× skeleton + 1× ghoul bei
2.0 / 2.88 / 8.73 m zur Laterne). Messung über die Differenz Billboard AN/AUS
(Skelett-Sprites haben Löcher → geometrische Kantensuche unbrauchbar).

**Vorher-JSON:** `~/games/.evidence/m11-render3d-billboard-licht-zielbild/billboard-licht-before.json`
Shots (game + nah/lichtrand/dunkel + 4x-Crops) im selben Verzeichnis.

Vorher-Messung (1280×720, Game-Kamera fov 40 / dist 9 / tilt 25):

| Figur | Distanz | bodyH px | Rim ΔLuma (Kante−Innen) | Kante B−R | Schatten px (w×h) | w/bodyH |
|---|---|---|---|---|---|---|
| nah (skeleton) | 2.00 m | 94 | −155 (Kante dunkler) | −7 | 13×2 | 0.138 |
| lichtrand (ghoul) | 2.88 m | 86 | −81 | 5 | 0 | — |
| dunkel (skeleton) | 8.73 m | 61 | −45 | 4 | 0 | — |

Baseline-Befunde (Ziel für K2):
1. **Kein Rim, keine Lichtrichtung:** Kanten sind ÜBERALL dunkler als die
   Figur-Innenfläche (ΔLuma −45…−155); der B−R-Unterschied Kante−Innen ist ~0
   (−7…+5) — es gibt weder warmes Laternenlicht noch kühles Mond-Rim. Die
   Albedo wirkt flach aufgehellt (Moon-Basis 0.55 + Laterne über Distanz,
   Fake-Normale „Front“, keine Normal-Map).
2. **Kontaktschatten unlesbar:** nur die Nah-Figur hat messbare Schattenpixel
   (13×2 px bei 94 px Körperhöhe, Ratio 0.138 statt erwartet ~1.1); an
   Lichtrand/Dunkel keine Schattenpixel über der 14-Luma-Schwelle. Verdacht:
   Schatten-Ellipse liegt teils unter dem interpolierten Terrain
   (`gy + 0.03` bei `heightNearest` — Grid-Näherung). K2 koppelt Schatten an
   die Instanz-Skalierung und prüft die Bodenhaft-Höhe.
3. **Performance-Baseline (JS-Frame, in-page, 240 Frames, feste Substeps):**
   p50 0.30 ms · p95 0.40 ms · mean 0.28 ms. K4-Gate: p95 nachher ≤ 0.42 ms
   (+5 %) oder Begründung.

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein
SwiftShader ✓. Atlas: humanoid-Sheets gebunden (skeleton/ghoul echte Blöcke,
sheetsReady), 0 JS-Fehler. Probe rc=0 ✓. Sichtprüfung: Figuren einzeln lesbar,
aufrecht, Lichtkreis sichtbar (Sichturteil K1: Szene/Baseline OK).

## K2 — Billboard-Licht-Hebel (#19772)

(in Arbeit)

## K3 — Gepinnter Test (#19773)

offen

## K4 — Abnahme (#19774)

offen
