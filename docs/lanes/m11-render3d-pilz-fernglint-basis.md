# Lane m11-render3d-pilz-fernglint-basis

AD-Must-fix #25874 (K4-Abnahme der Lane m11-render3d-bodenhoehe-heightnearest): Fern-Glints der
Leuchtpilze haben ab Distanz keine erkennbare Basis — im Game-Shot bleiben 2-px-Cyan-Punkte ohne
Pilz-Basis (Cluster p3), teal im Game-Frame ~0 % statt ZIELBILD ~9.3 %.

**Karten:** #26247 K1 Vorher · #26248 K2 Fix · #26249 K3 Nachher · #26250 K4 Tests/Abschluss
(ID-Block #26247–#26266, Disponent). Commit-Präfix `M6-m11-render3d-pilz-fernglint-basis:`.

**Claims (Disponent):** `src/render3d/lights.ts`, `tests/render3d-fernglint-basis.test.ts`,
`scripts/m11-fernglint-basis-probe.mjs`, `docs/lanes/m11-render3d-pilz-fernglint-basis.md`,
`shots/abnahme/m11-fernglint-basis-*.png`. propsGltf.ts/post.ts bewusst ERHALT.

## K1 — Vorher (#26247)

**Probe:** `scripts/m11-fernglint-basis-probe.mjs` (nach 2 Edit-Iterationen eingefroren, Argus-Regel).
Echtes Entry (`?res=host&sim=bind`, `__lf3d.sight`-Hooks, kein main.ts-Edit), Viewport 1280×720,
Kamera `game`, Pilz-Bindung 120 Frames Settle. Sweep: Pose = (7.222, 18.175 − d), d ∈ [4, 8, 14, 20, 28]
— Spiel-Kamera blickt +z, der Anker-Pilz liegt in Blickrichtung.

**Gepinnte Definitionen (vor dem Fix fixiert):**
- türkis: HSV 165–200°, sat ≥ 0.25, val ≥ 50 (SSOT der Vorgänger-Lanes tuerkis-korridor / pilz-glow-quelle).
- Glint-Komponente: teal-Zusammenhang ≤ 64 px (klein gegen Teichflächen).
- **G1** teal-Anker: teal-Anteil im Game-Frame an der Anker-Pose in **[6, 12] %** (ZIELBILD 9.3 % ± 3 pp).
- **G2** Fern-Basis: d ≥ 14 m — Glint am Anker ≥ 12 px MIT teal-Px im unteren Bbox-Drittel
  (keine freischwebenden 2-px-Punkte).
- **G3** 0 JS-Fehler, Renderer iGPU (RPL-S), kein SwiftShader.

**Vorher-Messung** (`~/games/.evidence/m11-render3d-pilz-fernglint-basis/fernglint-basis-probe-vorher.json`,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler):

| Frame | teal % | maxGlintPx | Glints ≤ 4 px („freischwebend") | Anker-Glint (centerComp) |
|---|---|---|---|---|
| Anker-Pose | **0.031** | 44 | 61 | 1 px, kein Basis-Band |
| d=14 | 0.846 | 35 | 194 | 1 px |
| d=20 | 1.760 | 46 | 338 | 2 px |
| d=28 | 1.604 | 45 | 311 | 1 px |

**Urteil zu den Grenzen (verbindlich, kein Neuwürfeln):**
- **G1 FAIL (0.031 % vs. [6, 12])** — der treibende Befund, Deckung mit AD #25874 (~0 % teal).
- **G2:** die maxGlintPx-Werte (35–46 px) im Fernband stammen von Teichsäumen in der ≤-64-px-Klasse
  (metrische Grenze, hier dokumentiert statt die Probe ein drittes Mal zu editieren). Der eigentliche
  AD-Befund ist in der **Anker-Glint-Metrik** belegt: 1–2 px, kein Basis-Band, bei allen Fern-Distanzen —
  exakt „2-px-Cyan ohne Pilz-Basis". K2-Ziel für G2: der cluster-gebundene Pilz-Glint erreicht im
  Fernband ≥ 12 px MIT Basis (unteres Bbox-Drittel), Sichtprüfung am nachher-Shot zusätzlich.
- **G3 PASS** (0 JS-Fehler, iGPU RPL-S).

Vorher-Game-Shot (git): `shots/abnahme/m11-fernglint-basis-game-vorher.png`; Sweep-Shots im Evidence-Dir.

## K2 — Fix (#26248)

Geplant: in `lights.ts` Distanz-Minimum für den Pilz-Glint (Mindestgröße/Bodenscheibe ab
Schwellen-Distanz) über die existierende pilzLight-Bindung + teal-Zielband. **Befund vorab:**
`PILZ_LIGHT_RADIUS`/`PILZ_LIGHT_INTENSITY` sind in `tests/render3d-pilz-punktlicht.test.ts` (fremd)
auf 4.0 gepinnt — der Radius/-Intensitäts-Hebel wird deshalb über die NEUE Glow-Bindung
(eigene, sauber benannte Werte-Knöpfe) geführt, der uPilzLights-Kontrakt bleibt unangetastet.

## Erhalt-Pflichten

- uPilzLights-Kontrakt unangetastet; SSOT `PROP_PILZ_EMISSIVE` 0x59ffe6 bleibt (Import, keine Kopie).
- tuerkis-korridor (Kern flächig hell, Dither nur an Übergangskanten), lantern-glow-daempfung
  (Glow 0.42 m-Band), shader-wrap-rest — Pins bleiben grün.
- propsGltf.ts / post.ts NICHT im Claim.

## Offene Punkte

- (wird je Karte aktualisiert)
