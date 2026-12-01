# Lane m11-render3d-props-rim-fix

**Auftrag (Briefing 2026-12-01, Argus 13:40Z):** Der helle blass-cyane
Rim-Strich im Nahband ist in der Vorlane `m11-render3d-props-rim-nahband`
(K1, Commits 175c1532/e393bdd8/f1b4ccc3, Doku
`docs/lanes/m11-render3d-props-rim-nahband.md` auf dem gleichnamigen Branch)
sauber zerlegt: **100 % `moonRimSilStatic`, 0 % Mesh-Albedo**
(Zerlegung `meshaus`/`silrim`/`alleaus` + Albedo-Negativkontrolle). G1 der
Vorlane war halb erfüllt: „Rim-aus entfernt ≥ 90 %" ja, „genau EIN Rezept
≥ 60 %" im Bake-Pfad nicht belegbar (kein Typ-Ausblenden). Diese Zahlen sind
Briefing-Input und werden hier **übernommen, nicht nachgemessen**.

Damit ist der Fix-Hebel `src/render3d/eliteRim.ts` (Sil-Rim-Shader bzw.
`attachStatic`/`moonRimSilStatic`), NICHT `props.ts`. Zielbild (AD-Befund
entry-spielerkampf): **dunkle Kontur statt hellblauem Streifen.**

**Dateien (Disponent):** `src/render3d/eliteRim.ts`,
`src/render3d/propsGltf.ts`, `tests/render3d-props-rim-fix.test.ts`,
`scripts/m11-props-rim-fix-probe.mjs`, diese Doku,
`shots/abnahme/m11-props-rim-fix-*.png`.
**Tabu:** `src/render3d/props.ts` (nur lesen), `src/render3d/main.ts`,
`src/render3d/worldfield.ts`, `src/render3d/post.ts`, `public/v2/**`, `GAME.md`.

Karten: #32254 K1 Vorher · #32255 K2 Fix · #32256 K3 Test · #32257 K4
Nachher/AD · #32258 K5 Doku/lane-done.

## K1 — Grenzen VOR der Messung (fixiert, vor dem ersten Lauf)

Probe `scripts/m11-props-rim-fix-probe.mjs` (Muster der Vorlane-Probe,
fremde Skripte unangetastet), echter Spiel-Entry `?res=host&mock=1`,
1280×720, eingefrorener Frame (rAF-Queue, konstanter `t` → `dt = 0`), A/B
über die Rim-Layer (`moonRimSil` + `moonRimSilPilz`, `group.visible=false`)
wie in der Vorlane.

Zwei world-fixed Kameras (Distanz ist damit objektiv, nicht pose-abhängig):

| Pose | Kamera | Auge → Ziel | Kameraabstand |
|---|---|---|---|
| **NAH** | `CAM_SETUP.ground` | 40,3/3,2/49,9 → 52,8/0,6/57,6 | ≈ 14,9 m |
| **FERN** | `CAM_SETUP.shore` | 26,9/26/81,6 → 32,6/0/57,6 | ≈ 35,8 m |

Definitionen (in der Probe als `PIN` festgeschrieben):

- **Objekt-Maske** = Pixel, die sich ändern, wenn die Requisiten-Meshes aus
  gehen (Rim aus, Mesh an vs. alles aus).
- **Rim-Maske** = Pixel, die sich ändern, wenn die Rim-Layer aus gehen.
- **heller Rim-Pixel** = Rim-Maske **und** Luma(ref) ≥ 90 (der hellblaue
  Strich; Prop-Mesh/Hintergrund der Vorlane liegen bei 54–98 Luma).
- **Nahband** = Objekt-Komponenten mit Kameraabstand **≤ 24 m**,
  **Fernband** = **≥ 27 m** (Zuordnung per Kameraprojektion der
  `__lf3dProps.status.instances` auf die Komponenten-Zentroide).
- **Rim-Pixel-Anteil** = helle Rim-Pixel am Band-Objekt / Band-Objekt-Pixel.
- **Rim-Breite** = je heller Rim-Komponente `area / max(bboxBreite,bboxHöhe)`,
  flächengewichtet gemittelt (px).
- **Luma-Differenz Objekt/Hintergrund** = meanLuma(Band-Objekt) −
  meanLuma(1–4 px Ring außerhalb des Band-Objekts), gemessen auf ref.

**Gates K4 (verbindlich, relativ):**

| # | Kriterium | Gate |
|---|---|---|
| G1 | Rim-Pixel-Anteil Nahband | **−40 %** relativ |
| G2 | mittlere Rim-Breite Nahband | **−30 %** relativ |
| G3 | Fernband-Rim-Pixel (`far`-Pose) | **±10 %** (Erhalt) |
| G4 | Luma-Differenz Objekt/Hintergrund Nahband | **+15 %** des Vorher-Betrags (`after ≥ before + 0.15·\|before\|`) |
| G5 | 0 JS-Fehler, tsc rc=0, build rc=0, Suite grün, Renderer kein SwiftShader | hart |
| G6 | art-director-Urteil Nahband-Shot | **≥ 3,5/5** (dunkle Kontur, kein hellblauer Saum) |

## K1 — Messung VORHER (Commit `K1` dieser Lane)

`~/games/.evidence/m11-render3d-props-rim-fix/vorher.json`,
Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** —
kein SwiftShader, 0 JS-Fehler, Boot-Gate nur die dokumentierte
Konfig-Meldung („Keine Quelle beim Boot … erforderlich“).
Stabilitäts-Gate (`refStablePx`, zwei Snapshots ohne Zustandswechsel):
**241 px nah / 295 px fern** von 921 600 (0,026 / 0,032 %) — reines
Grain-Rauschen.

| Metrik | NAH (≤24 m) | FERN (≥27 m, `far`-Pose) | FERN im Nah-Frame (≥27 m) |
|---|---|---|---|
| Objekt-Komponenten | 6 | 17 | — |
| Objekt-Pixel | 77 607 | 58 512 | — |
| helle Rim-Pixel | 2 811 | 799 | 355 |
| **Rim-Pixel-Anteil** | **3,622 %** | 1,366 % | 1,231 % |
| **mittlere Rim-Breite** | **4,23 px** | 1,93 px | 1,91 px |
| Objekt-Luma | 38,48 | 28,03 | — |
| Ring-Luma | 65,83 | 56,04 | — |
| **Luma-Differenz** | **−27,35** | −28,77 | −7,52 |
| Kameraabstände | 5,97 / 19,53 / 20,66 / 20,80 / 21,85 / 23,66 | 31,1–41,6 | 29,1–40,9 |
| Rezepte (Projektion) | moor-laternenpfahl, moor-wurzel, ruinen-obelisk | moor-baum-totholz, ruinen-torbogen, moor-laternenpfahl, … | — |

Belege: voller Nah-/Fern-Frame als PNG in
`~/games/.evidence/m11-render3d-props-rim-fix/`, AD-Crop 4× nearest um die
stärkste helle Rim-Komponente:
`shots/abnahme/m11-props-rim-fix-vorher-near-ref.png` (Rim an) und
`…-vorher-near-rimOff.png` (Rim aus).

**Lesart.** Der Strich ist ein reines Nahband-Phänomen: bei ≤24 m steht
3,62 % Rim-Anteil und 4,2 px Breite, jenseits 27 m nur 1,37 % / 1,9 px. Die
Nahband-Objekt-Komponenten sind per Projektion 5,97–23,66 m entfernt — genau
der Bereich, in dem der AD den hellblauen Saum sieht.

**Konsequenz für K2 (Weg-Entscheidung, vor dem Fix festgelegt):** Weg A
(`aRimGain` je Typ als Vertex-Attribut) adressiert einen *Rezept*-Typ, das
Messbild zeigt aber eine *Distanz*-Eigenschaft: dieselben Holz-Typen stehen
auch im Fernband (moor-laternenpfahl/moor-wurzel in der Fern-Pose), eine
Typ-Tabelle würde dort den Rim mitdämpfen und G3 (Fernband ±10 %) für diese
Typen verletzen. Zudem sitzen 5 der 6 Nahband-Komponenten bei 19,5–23,7 m —
nicht bei einer einzelnen Rezept-Silhouette. Deshalb **Weg B** (im Briefing
als Fallback genannt, wenn A am Bake-Pfad die Semantik nicht trägt):
distanzbandweise Dämpfung im Sil-Shader in `eliteRim.ts`, Nahband-Faktor
0,18 bis 24 m, Rampe 24→27 m, Fernband **exakt 1,0**. Damit gilt G3
strukturell (kein Shader-Beitrag > 27 m) und G1/G2/G4 werden am Nahband
gemessen.

## K2 — Fix (eliteRim.ts, Weg B)

(Tabelle Vorher/Nachher folgt in K4/K5.)

## K4 — NACHHER: Gates + AD

(offen)

## K5 — Bilanz / Hebelliste

(offen)
