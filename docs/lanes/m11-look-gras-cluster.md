# Lane m11-look-gras-cluster (Hebel 5 der Lookdev-Leiter: Set-Dressing Gras)

**Auftrag:** Gras als VOLUMEN wie in `~/games/.lookdev/lookdev.js` (`buildGrass`/`addClump`):
Kreuz-Quads 0,5 m als `InstancedMesh`, 16×16-Pixelhalm-Textur mit Alpha-Test, Rampe nach `uv.y`
(mossNight → mossDark → marsh → marshLight), Toon-Licht wie der Boden, Wind auf Welt-Texel (1/32 m)
gesnappt. Placement: Cluster 4–16 Büschel (Radius 0,25–0,75 m), dichter Ring um Props/Steine,
nie auf Pfad/Lichtung. Budget ≤ 4000 Instanzen im Sichtfeld, **1 Draw-Call**.

**Nach Vorbild:** `coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`, Hebel 5 aus
`~/games/.lookdev/lookdev.js` (`buildGrass` Z.263, `addClump` Z.445). Zielbild der Abnahme ist
`~/games/.evidence/m11-look-gras-cluster/lookdev/lookdev-stage5.png` (Stufe 5 = Set-Dressing), NICHT
das KI-Zielbild. Messung: `python3 ~/games/.tools/lookmetrics.py`.

**Claims:** `src/render3d/grass.ts`, `tests/m11-look-gras-cluster.test.ts`,
`scripts/m11-look-gras-probe.mjs`, diese Doku, `shots/abnahme/m11-look-gras-*`, `.lane-done`.
`src/render3d/main.ts` ist FREMDBEANSPRUCHT (`m11-render3d-res-stufen-auto`) → Einbau nur über
öffentliche API + Bedarfsmeldung (siehe unten).

---

## K0 — Vorher-Messung und Einbaustelle (#34210)

**Probe:** `scripts/m11-look-gras-probe.mjs` (Werkzeug, kein Deliverable). Echter Spiel-Renderpfad
`src/render3d/index.html?sim=bind` (echte Sim-Kette, `combat=player` Default), Spiel-Kamera
`sight.setCamera("game")`, 1280×720, 3 Posen (Sim-Bind-Seed fest 90210; der Entry liest kein `?seed`,
also 3 Spieler-Posen derselben Lichtung: Anker, +2,6 m x, +2,6 m z).

| Messung (Vorher) | palette | luma_mean | warm_pct | **green_pct** | value_steps | **edge_pct** | focal_ratio | Draw-Calls |
|---|---|---|---|---|---|---|---|---|
| p0 (Anker) | 0,7 | 55,9 | 13,9 | **1,5** | 5 | **2,8** | 1,26 | 34,3 |
| p1 (+2,6 m x) | 0,7 | 56,4 | 13,9 | **2,1** | 4 | **2,4** | 1,20 | 35,0 |
| p2 (+2,6 m z) | 0,7 | 56,9 | 11,8 | **3,2** | 4 | **2,1** | 1,17 | 35,0 |

Vergleich Lookdev **Stufe 5** (`lookdev-stage5.png`, gleiche lookmetrics-Definition):
palette 100 %, warm 7 %, **green 19 %**, edge 6,9 %.

**Befund:** Der Spielboden liest als flacher brauner Teppich mit einzelnen Stickern; `green_pct`
1,5–3,2 % gegen 19 % im Lookdev, `edge_pct` 2,1–2,8 % gegen 6,9 %. Das ist genau der Hebel
„kein Vegetations-Volumen" (Lookdev-Leiter Hebel 5). Vorher-Beleg:
`~/games/.evidence/m11-look-gras-cluster/lookgras-vorher.json` + `lookgras-vorher-p{0,1,2}.png`,
Renderer **Mesa Intel iGPU (RPL-S)**, Draw-Calls 34–35/Frame, 0 JS-Fehler.

**Einbaustelle (belegt, Datei:Zeile):**

| Was | Stelle |
|---|---|
| Ebenen-Aufbau (Muster für eine neue Szene-Ebene) | `src/render3d/main.ts:874-877` (`new DetailLayer()` → `scene.add(details.group)` → `?dbg=nodetails`) |
| Frame-Update je Ebene | `src/render3d/main.ts:1816-1820` (`details.update(camera.position, camRightVector(camRight), tSec)`) |
| Props/Steine als Ring-Anker | `props.status.samples` = `{name,x,z}[]` je gebundener Requisite (`src/render3d/propsGltf.ts:882`, gefüllt Z.1424-1524); `scene.add(props.group)` `main.ts:1258` |
| Höhe der Instanzen | `heightNearest(wx,wz)` (`src/render3d/worldfield.ts:155`), `walkableAt` (Z.180) |
| Pfad-Verbot | `pathWeight(wx,wz,seed,fieldM)` (`src/worldgen/worldfield.ts:197`), Korridore `pathCorridors` (Z.132) |
| Toon-Licht wie Boden | `toonGradientMap()` (`src/render3d/materials.ts:25`), Vorbild `terrain.ts:216-222` |

**Öffentliche API von `grass.ts` (geplant, K1/K2):**
```ts
export class GrassField {
  readonly group: THREE.Group;                    // 1 InstancedMesh (+ Wind-Uniform) -> 1 Draw-Call
  readonly count: number;                         // platziert, <= GRASS_MAX_INSTANCES (4000)
  update(cameraPos: { x: number; z: number }, tSec: number): void;
}
export function createGrassField(opts?: {
  props?: { x: number; z: number; radiusM?: number }[];   // props.status.samples
  seed?: number;                                          // Default WORLD_SEED
  maxInstances?: number;                                  // Default 4000
}): GrassField;
```
Einbau in `main.ts` wäre danach 3 Zeilen (Konstruktion + `scene.add` + `update` im Frame-Block).
**Bedarfsmeldung:** `main.ts` ist fremdgeclaimt → Zeile in `~/.dispatch/requests.md` + teamchat an
`argus`. Bis zur Freigabe weist die Probe das Gras über eine Route-Interception
(`?grassProbe=1` bzw. `attachGrassProbe`) im ECHTEN Renderpfad nach, ohne `main.ts` zu editieren
(Muster `scripts/m11-zielszene-probe.mjs`).

**Abnahme-Grenzen (VOR der ersten Nachher-Messung fixiert):** `green_pct` 12–30, `edge_pct` 5–10,
Draw-Calls/Frame ≤ Vorher + 2 (34–35 → ≤ 37), fpsMin Tablet ≤ 2 unter Vorher, 0 JS-Fehler,
AD ≥ 4/5 gegen `lookdev-stage5.png`.

---

## K1 — Gras-Mesh und Shader (folgt)
## K2 — Cluster-Placement je Chunk (folgt)
## K3 — Nachher, Kontaktbogen und Perf (folgt)
## K4 — Doku und `.lane-done` (folgt)
