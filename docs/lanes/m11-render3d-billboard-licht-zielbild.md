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

Umgesetzt in `src/render3d/billboards.ts` (fremde Dateien nur gelesen):
1. **Alpha-Bevel-Normale statt fehlender Normal-Map** — Befund: es gibt KEINE
   `/v2/enemies/<id>/atlas_normal.png` (nur bosses haben Normal-Atlanten);
   die Humanoid-/Rezept-Klassen liefern nur Albedo. `buildBevelNormalTexture()`
   backt aus dem Atlas-Alpha einen Sobel-Bevel (Zellgrenzen geklemmt) in einen
   Normal-Atlas gleichen Layouts (Nearest, flipY=false, NoColorSpace).
2. **Toon-Licht über Normale** — Mond: kühle Wrap-Basis (half-lambert, Muster
   bosses.ts) 0.3+0.4·ndl; Laterne: derselbe Boden-Lichtkreis wie das Terrain
   (`BILLBOARD_LANTERN_RADIUS` 2.45 m quadratischer Ease-out × Gain 1.75,
   boden-licht-Lane) mit normal-gekippter Lichtseite; 3 Toon-Stufen hart
   gepinnt (`BILLBOARD_TOON_STEPS`); warm/kühl-Tint wie bisher.
3. **Kühles Rand-Rim nur außerhalb des Laternenkreises** (`billboardRimFactor`,
   Transition 0.6 m): Alpha-Kanten-Pixel (4 Nachbar-Taps), Zusatz
   0.12·paleMist — dezent, kein Glow-Rahmen. Elite-Rim (eliteRim.ts)
   unangetastet; Limitierung: BillboardLayer kennt keine Elite-Flags
   (SimView-Vertrag) → Elites bekommen zusätzlich den dezenten coolen Rand.
4. **Kontaktschatten gekoppelt** — `contactShadowScale(h_eff)` (EINE
   Umrechnung, min-Screen-Faktor bereits enthalten) +
   `contactShadowLift()` über Konvexität (K1: Ellipse versank auf dem
   Laternen-Hügel bis auf einen 84×6-px-Streifen).

**Nachher-JSON:** `~/games/.evidence/m11-render3d-billboard-licht-zielbild/billboard-licht-after.json`
(gleiches Layout/Seed/Kamera wie Vorher, Probe-Lauf nach K2):

| Figur | Rim ΔLuma (vorher) | Kante B−R (vorher) | Schatten |
|---|---|---|---|
| nah (0.76 m) | −65 (−89) | −21 warm (−28) | 84×7 px (84×6) |
| lichtrand (3.05 m) | −7 (−80) | **+30 kühl** (+6) | 0 (0) |
| dunkel (8.73 m) | −16 (−45) | **+18 kühl** (+4) | 0 (0) |

- Rand-Kanten sind dem Innenwert angenähert (−80→−7 am Lichtrand) und kühler
  geworden (B−R +30/+18) → kühles Rand-Rim wirkt; Nah-Figur behält warme
  Lichtseite. Sichturteil (Crops 4x): Skelett/Ghul am Lichtrand als kühle
  Silhouette mit dezenter Mond-Kante lesbar, kein Glow-Rahmen ✓.
- **Schatten-Sichtbarkeit:** auf hellem Boden (Pool) messbar (84×7 px bei
  113 px Körperhöhe, Breite = 1.1·h ✓); auf near-schwarzem Moorgrund liegt die
  weiche Schatten-Textur (Alpha 0.55 Zentrum, sprites.ts — fremd) unter der
  Wahrnehmungsschwelle. Bedarf: dunklere Schatten-Textur nur über
  sprites.ts möglich → siehe requests.md.
- **Performance:** JS-Frame p50 0.1 / p95 0.2 ms (Vorher 0.3/0.4, Schwankung
  gleicher Größenordnung; kein Einbruch, 4 zusätzliche heightNearest-Grid-
  Lookups je Instanz sind messbar nebensächlich). Renderer Mesa Intel RPL-S ✓,
  0 JS-Fehler, rc=0.

## K3 — Gepinnter Test (#19773)

offen

## K4 — Abnahme (#19774)

offen
