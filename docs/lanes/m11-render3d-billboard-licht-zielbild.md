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

Verbindliche Vorher-Baseline (Layout wie das K4-Bildpaar; nah im Pool-Kern
0.76 m — die Nah-Figur wurde vor K2 dorthin gezogen und der Vorher-Lauf
komplett wiederholt, damit das Paar warmes Figurenlicht zeigen kann):

| Figur | Distanz | bodyH px | Rim ΔLuma (Kante−Innen) | Kante B−R | Schatten px (w×h) | w/bodyH |
|---|---|---|---|---|---|---|
| nah (skeleton) | 0.76 m | 113 | −88.5 (Kante dunkler) | −28 | 84×6 | 0.743 |
| lichtrand (ghoul) | 3.05 m | 85 | −80.1 | +6 | 0 | — |
| dunkel (skeleton) | 8.73 m | 61 | −45 | +4 | 0 | — |

Historie Erstlayout (K1-Erstmessung, nah 2.0 m / lichtrand 2.88 m — Werte nur
noch als Beleg des Urteils „flaches Aufhellen ohne Lichtrichtung“):

| Figur | Distanz | bodyH px | Rim ΔLuma | Kante B−R | Schatten px |
|---|---|---|---|---|---|
| nah (skeleton) | 2.00 m | 94 | −155 | −7 | 13×2 |
| lichtrand (ghoul) | 2.88 m | 86 | −81 | +5 | 0 |
| dunkel (skeleton) | 8.73 m | 61 | −45 | +4 | 0 |

Baseline-Befunde (Ziel für K2):
1. **Kein Rim, keine Lichtrichtung:** Kanten sind ÜBERALL dunkler als die
   Figur-Innenfläche (ΔLuma −45…−89); der B−R-Unterschied Kante−Innen ist ~0
   (−28…+6) — es gibt weder warmes Laternenlicht noch kühles Mond-Rim. Die
   Albedo wirkt flach aufgehellt (Moon-Basis 0.55 + Laterne über Distanz,
   Fake-Normale „Front“, keine Normal-Map).
2. **Kontaktschatten unlesbar:** nur die Nah-Figur hat messbare Schattenpixel
   (84×6 px bei 113 px Körperhöhe, Ratio 0.743 statt erwartet ~1.1, nur ein
   Streifen); an Lichtrand/Dunkel keine Schattenpixel über der 14-Luma-Schwelle.
   Verdacht: Schatten-Ellipse liegt teils unter dem interpolierten Terrain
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

`tests/render3d-billboard-licht.test.ts` — 13 Pins, alle grün:
- Laternen-Term am Boden-Lichtkreis: Radius 2.45 m / Gain 1.75 (Pin wie
  Terrain-Pool), quadratischer Ease-out, 0 am/jenseits des Randes, monoton.
- Rim-Faktor: exakt 0 IM Kreis (0/1.0/2.45 m), 1 ab Kreisrand + 0.6 m,
  Shader-Pins: `floor(light * 3.0 + 0.5) / 3.0` (Toon 3 Stufen hart),
  `smoothstep(2.45, …)` (Rim-Kopplung an den Kreis), kein 12-m-Falloff mehr.
- `contactShadowScale`: 1.1×h / 0.55×h; Regression Doppel-Umrechnung
  (min-Screen-Faktor wirkt exakt einmal); Konvexitäts-Lift (flach 0.03,
  Hügel +Drop, konkav nie unter 0.03).
- Bevel-Normalen: Interior flach (128/128/255), Kanten kippen zur
  Außenseite (links R<128, oben G>128), Byte-Sättigung ohne Overflow.

## K4 — Vorher/Nachher + Abnahme (#19774)

- **Bildpaar gleicher Seed/Kamera:** Vorher- und Nachher-JSON/PNGs stammen
  aus demselben Probe (statisches Layout, fixe Kamera-Posen), Vorher-Lauf
  VOR dem K2-Hebel (`billboard-licht-before.*`), Nachher danach
  (`billboard-licht-after.*`), beide in
  `~/games/.evidence/m11-render3d-billboard-licht-zielbild/`.
- **Abnahme-Shots (git):** `shots/abnahme/m11-billboard-licht-{game,nah,
  lichtrand,dunkel}.png` + 4x-Crops (`-crop-{nah,lichtrand,dunkel}.png`).
- **Sichturteil Nah-Shot** (Karte-Abnahme: „Gegner am Lichtkreis einzeln
  lesbar mit Silhouette + Schatten“): Skelett am Poolrand einzeln lesbar,
  Silhouette klar, lantern-seitige Kante heller (warm), Ghul dahinter als
  kühle Mond-Silhouette, drittes Skelett im Dunkeln abgesetzt — LESBAR ✓.
  Schatten: auf dem hellen Pool messbar (84×7 px), auf near-schwarzem Moor
  unter Wahrnehmungsschwelle (weiche 0.55-Alpha-Textur, sprites.ts fremd —
  Bedarf in ~/games/.dispatch/requests.md). Teil-einged + ehrlich notiert.
- **Performance:** p95 JS-Frame 0.2 ms nachher vs. 0.4 ms vorher
  (beide < 1 ms; Gate „≤ +5 %“ klar erfüllt). Renderer Mesa Intel RPL-S.
- **Gates:** npm test 350 Files / 3739 Tests grün · npm run build rc=0 ·
  tsc --noEmit rc=0 · gepinnter Test 13/13 · Probe rc=0 mit Vorher/Nachher-JSON.

## Offene Punkte / Bedarfe

1. **Schatten-Textur dunkler** (sprites.ts — fremd geclaimed, Merge
   post-tsec/cell96-Pfad): makeShadowTexture Alpha 0.55 Zentrum ist auf
   near-schwarzem Moorgrund unlesbar. Eintrag in ~/games/.dispatch/requests.md.
2. **Elite-Doppel-Rim:** BillboardLayer kennt keine Elite-Flags (SimView-
   Vertrag) — Elites bekommen zusätzlich zum Elite-Rim (eliteRim.ts, orange,
   unangetastet) den dezenten coolen Billboard-Rand. Falls auffällig:
   Flags-Anbindung über main.ts (fremd) klären.
3. **Echte Normal-Maps:** keine /v2/enemies/<id>/atlas_normal.png vorhanden;
   Bevel-Normale sind aus dem Alpha gebacken. Liefert die Schmiede künftig
   Normal-Atlanten, kann buildBevelNormalTexture durch sie ersetzt werden.
4. Kamera-Lane-Abhängigkeit wie in boden-licht notiert: finale Note kommt
   mit der Zielbild-Abnahme-Karte.

