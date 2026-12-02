# Lane m11-render3d-grasebene-einbau

**Auftrag:** Die fertige Gras-Ebene (`src/render3d/grass.ts`, Lane
`m11-look-gras-cluster`, Merge 8abb836eb) im **Default-Pfad** verdrahten.
Befund vorher: `grep -c createGrassField src/render3d/main.ts` = 0 — das Gras war
nur über die Probe-Route sichtbar; im APK/Default unsichtbar.

**Nach Vorbild:** `docs/lanes/m11-look-gras-cluster.md` (Hebel 5) +
`coding-brain/Wissen/Vorbilder/Landschaft HD-2D Lookdev-Leiter.md`
(Skill `hd2d-look-ladder`). Einbaumuster = bestehende Szene-Ebene `DetailLayer`.
Nur Verdrahtung — Mesh/Shader/Placement in `grass.ts` bleiben unverändert.

**Karten:** #34786 K0 · #34787 K1 · #34788 K2 · #34789 K3 · #34790 K4 · #34791 K5
(Reserveblock #34721–#34740 war belegt; Board vergab #34786–#34791.)

---

## K0 — Probe-Kopie + VORHER-Messung (#34786)

**Probe:** `scripts/m11-grasebene-einbau-probe.mjs` (Werkzeug). Kopie der
Vorlane-Probe, aber **echter Default-Pfad** (`?sim=bind`, KEINE Probe-Route) —
die Gras-Anbindung kommt aus `main.ts`. `--nograss` hängt `?dbg=nograss` an
(Gegenprobe K2). 3 Posen, 1280×720, Spiel-Kamera `game`, 30-s-Radius.

| Pose | green_pct | edge_pct | luma_mean | value_steps | Draw-Calls |
|---|---|---|---|---|---|
| p0 Anker | **1,5** | 2,5 | 55,8 | 5 | 34,2 |
| p1 +2,6 m x | **2,1** | 2,2 | 56,2 | 4 | 35,0 |
| p2 +2,6 m z | **3,2** | 1,9 | 56,8 | 4 | 35,0 |

`grass-mesh` **nicht** in der Szene (`grassMeshInScene: null`), 0 JS-Fehler,
Renderer **Mesa Intel (RPL-S)**. green_pct reproduziert die Vorlane exakt
(1,5/2,1/3,2); edge_pct 0,1–0,3 pp unter der Vorlane (Frame-Toleranz).
Belege: `~/games/.evidence/m11-render3d-grasebene-einbau/grasebene-vorher.json`
+ `grasebene-vorher-p{0,1,2}.png`.

**Befund luma_mean:** Ist 55,8–56,8 — das Briefing-Band „30–48" war schon VOR
dem Einbau verfehlt (Vorlane misst 55,9–56,9). Kein Effekt dieser Lane; als
Vorher-Nachher-Delta dokumentiert, nicht hochgezogen.

---

## K1 — Einbau + `?dbg=nograss` (#34787)

**Einbaustelle (belegt, `src/render3d/main.ts`):**

| Was | Stelle |
|---|---|
| Konstruktion | nach `scene.add(props.group)` (Z. ~1332-1336) — `props.status.samples` ist vorher leer (GLB-Ladepfad `propsGltf.ts` push ~Z. 1424-1524). Array per Referenz übergeben, wächst weiter. |
| Szene-Ebene | `grass.group.name = "grass"; scene.add(grass.group)` (Muster DetailLayer Z. 948-951) |
| Debug-Flag | `?dbg=nograss` → `grass.group.visible = false` (im selben `dbg`-Block dokumentiert, angewandt am Aufbau) |
| Frame-Update | neben `details.update(...)` (~Z. 1891): `grass.update(camera.position, tSec, grassLamp)`; `grassLamp` EINMAL alloziert (`const grassLamp: GrassLantern`), pro Frame aus `lights.lantern.position` mutiert (kein Literal je Frame). |

`grass.ts` unberührt. Test: `tests/m11-grasebene-einbau.test.ts` (4 Tests:
Reihenfolge Props→Gras, Szene-Ebene + nograss, Frame-Update mit vorab
alloziiertem lamp, Fabrik/Determinismus funktional).

**Sichtprüfung K1 (Default-Pfad):** `grass-mesh visible, count 3752`, Draw-Calls
+1 (34,2/35,0/35,0 → 35,3/36,0/36,0), 0 JS-Fehler. Screenshot-Crops:
`~/games/.evidence/m11-render3d-grasebene-einbau/crop-{vorher,nachher}-p0.png`.

---
