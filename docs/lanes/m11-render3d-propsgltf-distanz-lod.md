# Lane m11-render3d-propsgltf-distanz-lod — Distanz-LOD im Prop-Pfad

**Quelle:** Lane m11-v2-endurance-guard, K4 Befund B + Fix-Empfehlung 1
(`docs/lanes/m11-v2-endurance-guard.md` Z. 125-137): `props.group` = 33/57 Draw-Calls
und 290k/364k Dreiecke (80 %), Mond-Schatten-Pass 3 Calls/57 176 Tris (16 %). Hebel:
„Distanz-Cull/fade für ferne Prop-Instanzen", erwarteter Gewinn 40–60 % der Dreiecke.

**Board:** #35545 (K0) · #35546 (K1) · #35547 (K2) · #35548 (K3) · #35549 (K4).
**Dateien (Disponent):** `src/render3d/props.ts`, `src/render3d/propsGltf.ts`,
`tests/m11-propsgltf-distanz-lod.test.ts`, `scripts/m11-propsgltf-lod-probe.mjs`, diese Doku,
`shots/abnahme/m11-propsgltf-lod-*`, `.lane-done`.

## K0 — Baseline (Minute-25-äquivalent, native 1280×720, Pose 64/64, Seed 90210)

Belege: `~/games/.evidence/m11-render3d-propsgltf-distanz-lod/`
(`propsgltf-lod-vorher.json` + PNGs, `surface-anchor.json`).

**Renderer:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig),
0 JS-Fehler, fps p50/p95 = 16,7/16,8 ms (frame-gebunden, fpsMin 59,5), Heap 25,2 MB.

**Wichtiger Befund (Architektur, korrigiert die Annahme der Vorgänger-Lane):** Der
GLB-Pfad zeichnet seit der Atlas-Backe-Lane (`propsGltf.ts` K1-w2) **nicht** mehr
InstancedMesh, sondern je (Atlas, castShadow) ein **gemergtes Mesh**. Nur 2 Props bleiben
InstancedMesh (`propfb:ruin_fence`, `prop:moor_mushroom`) — der bestehende
`onBeforeRender`-Distanz-Cull (`props.ts`, `PROP_CULL_FAR_M = 90`) greift deshalb nur auf
diesen 2 Meshes und kann die gemergte Kulisse gar nicht erreichen.

Reale Zeichenfläche `props.group` (frame info per rAF, `props.group.visible=false` als
A/B; Beleg `surface-anchor.json`):

| Posten | Calls | Tris |
|---|---|---|
| `propbake:atlas0:shadow` (castShadow) | 1 | 61 604 |
| `propbake:atlas1:shadow` (castShadow) | 1 | 69 624 |
| `propbake:atlas1..4:solid` | 4 | 120 270 |
| `prop:moor_mushroom` (InstancedMesh) | 1 | 10 500 |
| `propfb:ruin_fence` (InstancedMesh) | 1 | 3 276 |
| `moonRimSilStatic` (Sil-Rim, 1 Mesh) | 1 | 283 046 |
| **props.group gesamt** | **10** | **679 548** |
| davon Schatten-Pass (Mond-Licht) | 2 | 131 228 |

Frame gesamt 777 444 Tris / 35 Calls (30×-Sim-Fenster), ohne `props.group` 98 150 / 25.
`props.group` = **87 % der Frame-Tris**; der Sil-Rim allein = 36 % der Props-Last.

Instanz-Tris nach Distanz zum Spieler-Anker (Summe 283 046 = Rim-Größe):

| Band | Instanzen | Tris |
|---|---|---|
| ≤ 8 m | 3 | 4 491 |
| 8–15 m | 11 | 16 450 |
| 15–30 m | 55 | 92 466 |
| 30–45 m | 48 | 58 013 |
| 45–60 m | 63 | 27 782 |
| 60–90 m | 91 | 83 844 |

Dominante Ferntypen: `geroell-steine` (48 × 974 Tris, d50 = 77 m) und `geroell-platte`
(24 × 953, d50 = 76 m) = 69 624 Tris — das ist genau `atlas1:shadow`.

## K1 — Distanz-LOD im Prop-Pfad

(Stand: in Arbeit — siehe unten „Umsetzung")

## Messwerkzeug

`scripts/m11-propsgltf-lod-probe.mjs` (Werkzeug, aus der Vorgänger-Lane kopiert):
feste Spieler-Pose, `?sim=bind`, Renderer-Pflicht, Props-Band-Attribution, Nahband-Multiset,
fps/Heap, PNG 1280×720 + 640×360; `--walk` = 30 Posen diagonal mit LOD AN/AUS am selben
Frame (K3). Zwei bekannte Werkzeug-Grenzen (an den Lead gemeldet, Probe eingefroren):
`renderer.info` per `setTimeout` gelesen trifft den Frame mittig (Per-Kind-A/B unbrauchbar),
Distanzbänder am Kamera-Auge statt am Spieler. Die belastbaren K0-Zahlen oben stammen
deshalb aus dem rAF-Beleg `surface-anchor.json`.
