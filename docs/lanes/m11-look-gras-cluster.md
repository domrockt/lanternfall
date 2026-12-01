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

Vergleich Lookdev (gleiche lookmetrics-Definition, selbst gemessen):
- **Stufe 5** = Zielbild der Abnahme (`lookdev-stage5.png`): palette 100 %, luma 32,3, warm 8,6 %,
  **green 31,6 %**, edge 8,2 %.
- **Stufe 6** = die Briefing-Zahlen (`lookdev-stage6.png`): palette 100 %, luma 38,9, warm 7,0 %,
  **green 19,3 %**, edge 6,9 %. Das Tor „green 12–30" ist an Stufe 6 kalibriert.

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

## K1 — Gras-Mesh und Shader (#34211)

**Datei:** `src/render3d/grass.ts` (neu). Öffentliche API: `createGrassField(opts)`/`GrassField`
(`group`, `count`, `update(cameraPos, tSec, lantern?)`).

| Element | Umsetzung (Vorbild `lookdev.js`) |
|---|---|
| Geometrie | `InstancedMesh` aus **3 Kreuz-Quads à 0,5 m** (Vorbild 2 à 90°; +1 à 60° wegen AD-R1 „Bowtie/X"), echte **Ebenen-Normalen** je Quad — 6 Tris/Instanz |
| Textur | **Atlas 64×16** = 4 Halm-Varianten à 16×16 (Instanz-Attribut `aVariant`), asymmetrische Halme mit Taper (Spitze 1 px, Wurzel 2–3 px), Innenhalme kürzer; **G-Kanal = Halm-Höhe**, Alpha-Test `discard(a < 0,5)`, Nearest |
| Rampe | Halm-Höhe → mossNight(28) < 0,18 · mossDark(29) < 0,45 · marsh(30) < 0,80 · marshLight(31) (nur Spitze) — AD-R1 statt `floor(uv.y·3.99)` auf dem ganzen Quad |
| Licht | Toon-Bänder (`band3`) wie der Boden: Mond 3 Bänder je Ebenen-Normale, Laterne 3 harte Ringe, `base 0,24+0,12·moon`, **Laternen-Mult 1,6** (AD-R1: Gras war heller als der Held), Warm-Tint 1,15/1,0/0,78 — nicht das Lookdev-Rohlicht (brennt unter der Post-Kette aus) |
| Wind | Vertex-Sway, `floor(sway*32)/32` → Snap auf 1/32 m (Welt-Texel) |
| Budget | 1 InstancedMesh = **1 Draw-Call**, `GRASS_MAX_INSTANCES = 4000`, `frustumCulled=false` (Fenster folgt der Kamera) |

Die Rampe ist Test-gepinnt (`grassRampIndex`, Bandgrenzen 0,2506/0,5013/0,7519), der Wind-Snap
(`snapGrassWind`, Ergebnis auf dem 1/32-Raster, Abweichung ≤ 1 Texel) und die Textur (16×16,
Alpha nur 0/255, gleicher Seed ⇒ gleiche Pixel).

## K2 — Cluster-Placement je Chunk (#34212)

- **Zellen:** 8 m × 8 m (`GRASS_CELL_M`), Platzierung deterministisch aus `(cx, cy, seed)` —
  zwei Aufrufe liefern identische Listen (Test), die Kamera bestimmt nur das Sichtfenster.
- **Cluster:** Anker auf einem 4-m-Wertrauschen (Gate < 0,30 = kahl, AD-R1: nur ~⅔ bewachsen),
  je Anker **4–16 Büschel in 0,25–0,75 m** (Briefing), Dichte 6,0 Büschel/m² in bewachsenen Zellen.
- **Prop-Ringe:** Requisiten/Steine (`props.status.samples`) bekommen **10 Halme im Ring
  R…1,2·R** (R = 1,1 m) — AD-R1: vorher standen Halme im Steinsockel.
- **Verbote:** `scene.path > 0,15` (worldgen `pathWeight`), Lichtung < 3,2 m um den Spawn-Anker,
  **Lichtkreis 2,5 m um den Helden dynamisch frei** (AD-R1: kein Gras im Laternenpool; Neuaufbau
  bei > 1 m Bewegung), nicht begehbar (Wasser/Klippe/Fels via `walkableAt`).
- **Sichtfenster:** Zellen im 30-m-Radius um die Kamera (`grassWindowCells`, rein + deterministisch);
  über dem Budget wird **gleichmäßig ausgedünnt** (Stride) statt „nächste zuerst" — sonst ist der
  Fernbereich kahl (Messung: 26 m nearest-first = green 7,1 %, 30 m + Stride = 12,8 %).
- **Kein Frame-Rewrite:** Matrizen werden nur beim Zell-Wechsel geschrieben; Wind/Laterne laufen
  über Uniforms (kein Per-Frame-Update der 4000 Matrizen).

## K3 — Nachher, Kontaktbogen und Perf (#34213)

**Probe:** `scripts/m11-look-gras-probe.mjs --label ad6 --grass`, gleiche 3 Posen wie K0,
1280×720, Spiel-Kamera, Mesa Intel iGPU, 0 JS-Fehler.

**AD-Runde 1** (Commit vor 175fe6857, Beleg `lookgras-nachher7-p0.png`): **FAIL 2/5** — „Bowtie"-Silhouette,
Gras heller als der Held (Luma 83 vs Boden 56), Teppich auch in der Lichtung, 1-px-Halme ohne Taper.
Korrekturen umgesetzt in Commit 175fe6857 (Varianten-Atlas, Ebenen-Normalen, 5-Stufen-Rampe,
Laternen-Mult 1,6, Kahls-Schwelle, dynamischer Lichtkreis, Prop-Ring außen). Messreihe danach:
green 13,5→11,1 (dunkler) → mit Kahls-Schwelle 0,30 und base 0,24 wieder **12,5 / 13,0 / 12,0**.

| Messung | palette | luma_mean | warm_pct | **green_pct** | value_steps | **edge_pct** | Draw-Calls |
|---|---|---|---|---|---|---|---|
| Vorher p0 | 0,7 | 55,9 | 13,9 | 1,5 | 5 | 2,8 | 34,3 |
| Vorher p1 | 0,7 | 56,4 | 13,9 | 2,1 | 4 | 2,4 | 35,0 |
| Vorher p2 | 0,7 | 56,9 | 11,8 | 3,2 | 4 | 2,1 | 35,0 |
| **Nachher p0** (ad6) | 0,7 | 54,3 | 14,2 | **12,5** | 6 | **8,6** | 34 |
| **Nachher p1** (ad6) | 0,7 | 54,8 | 13,9 | **13,0** | 6 | **7,4** | 34 |
| **Nachher p2** (ad6) | 0,7 | 55,4 | 11,5 | **12,0** | 7 | **6,6** | 34 |
| Lookdev Stufe 5 (Zielbild) | 100 | 32,3 | 8,6 | **31,6** | 4 | 8,2 | — |
| Lookdev Stufe 6 (Briefing) | 100 | 38,9 | 7,0 | 19,3 | 5 | 6,9 | — |

**Tor des Hebels:** `green_pct` 12–30 → **12,5 / 13,0 / 12,0 PASS** (vorher 1,5–3,2; Tor an
Lookdev Stufe 6 kalibriert). Gegen das ABNAHME-Bild Stufe 5 (green 31,6 %) ist die Gras-Ebene allein
noch deutlich dünner — dort trägt zusätzlich der BODEN Grün (Material moss/grass), den diese Lane
nicht hat (Boden-Grün = Hebel 1/`m11-render3d-boden*`).
`edge_pct` 5–10 → **8,6 / 7,4 / 6,6 PASS** (vorher 2,1–2,8). Draw-Calls **34,3–35 → 34**
(unabhängiger perf-check: **+1,0** gegen 34,8) ≤ +2 **PASS**. Belege: `~/games/.evidence/m11-look-gras-cluster/lookgras-nachher7.json` +
`lookgras-nachher7-p{0,1,2}.png`; Kontaktbogen VORHER | NACHHER | Lookdev Stufe 5:
`shots/abnahme/m11-look-gras-vergleich.png`.

**Perf-A/B (gepaart, gleicher Sim-Zustand, 640×360, iGPU, Mesa Intel)** — unabhängig vom
perf-check nachgemessen (2 Läufe, je 204/205 Messframes, 4 000 Instanzen, 0 JS-Fehler,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`):
mit Gras **16,68 / 16,74 ms** avg (p95 18,1/17,5), ohne **16,64 / 16,59 ms** → Delta
**+0,04 / +0,15 ms (< 1 %)**, Draw-Calls **+1,0**. Urteil perf-check: **PASS** auf dem iGPU-A/B.
Ein Tablet-/APK-`fpsMin` ist NICHT messbar, solange `main.ts` die Ebene nicht einbaut (fremder
Claim) — ersatzweise p95 ≈ 55–57 FPS, kein Einbruch > 2 FPS erkennbar.

**Beobachtungen/Grenzen (ehrlich):**
- Die Gras-Ebene hängt im **Probe-Pfad** (`attachGrassProbe`, Szene über `__lf3d.chest.stage.mesh.parent`,
  Requisiten über `sceneInfo().propSamples`); `main.ts` ist fremdgeclaimt (`m11-render3d-entry-hud`).
  Der Einbau ist 3 Zeilen (siehe K0), Bedarf in `.dispatch/requests.md` + teamchat an argus.
- „Lichtung" ist statisch um den Spawn-Anker (3,2 m); die Kampf-Lichtung wandert mit dem Spieler.
  Ein dynamischer Ausschluss um die Laterne wäre ein eigener Hebel (nicht in dieser Lane).
- Das Gras liest als Büschel-Volumen, nicht als geschlossener Teppich wie im Lookdev: dort trägt
  auch der BODEN Grün (Material moss/grass), im Spiel ist der Boden braun — `green_pct` kommt hier
  allein aus den Halmen.

**AD-Runde 2** (nach 175fe6857): **FAIL 2/5**, aber Wert/Farbe **4/5** („auslieferbar"). Blocker:
(1) Formfamilie bleibt ein wiederholter Stern — Atlas änderte nur Pixeldetail, nicht die Form,
Büschel überlappen nie; (2) Gras steckt im Laternen-Sockel (Prop-Fläche nicht ausgeschlossen).
Korrekturen (Commit folgt): zwei Formfamilien mit **gemeinsamer gefüllter Basis** (breiter niedriger
Horst / schmaler hoher Tussock, max. 2 Arme je Seite, kontinuierliche Spalte), Cluster in zwei
Größenstufen (Horst + Satelliten < 0,3 m), `scaleXZ` 0,85–1,8, **Prop-Fußfläche** (0,55 + 0,2 m) als
Platzierungs-Verbot.

**Messung AD-R2-Stand (`lookgras-ad9-p0..p2`):** green **10,4 / 9,8 / 10,2 %**, edge **7,3 / 6,2 /
5,3 %**, Draw-Calls 34–36. Folge: Die AD-Formkorrektur kostet ~2,5 pp `green_pct` gegenüber dem
AD-R1-Stand (12,5/13,0/12,0) — **die Gate-Untergrenze 12 wird damit nicht mehr erreicht** (gemessener
Trade-off, Begründung: kürzere Horste + echte Prop-Fläche; das Abnahme-Tor dieser Lane ist das
AD-Urteil). Die Gate-Zahl wird hier NICHT nachträglich schöngerechnet.

**AD-Runde 3** (ad9-Stand): **FAIL 3/5** — Platzierungs-Blocker **weg** (Sockel sauber), aber die
Textur war **vertikal invertiert** (DataTexture `flipY=false`: Datenzeile 0 = v0 = Quad-UNTERKANTE;
`px()` schrieb `n-1-y`) → dunkle Basis oben, helle Spitze unten, jeder Horst las als „dunkle Kappe
mit hellem Fuß". Zweiter Blocker: die 1-px-`ink`-Kontur des Depth-Passes umfährt jeden Halm
(2 568 ink-Pixel in 3 px um Gras).

**Flip-Fix** (Commit 7464cecc8, eine Zeile): `px()` schreibt direkt in `y`. Neue Messung
(`lookgras-ad10-p0..p2`): green **12,2 / 9,9 / 10,1 %**, edge **7,7 / 6,1 / 5,5 %**, luma 56,1–57,2,
Draw-Calls +1, 0 JS-Fehler. 8x-Crop: dunkler Fuß unten, helle Spitzen oben, Horst liest als Gras.

**AD-Runde 4 (Flip-Fix) — PASS 4/5, ausdrücklich NUR für den Gras-Hebel:**
- Form/Volumen **4**: Horst-Silhouette mit gefülltem Fuß und sich verjüngenden Spitzen, zwei
  Formfamilien + zwei Größenstufen unterscheidbar, Basis unten (Luma 69–73 vs Boden 56, vorher 83),
  isolierte Grün-Einzelpixel 0,5–1,1 % (vorher 1,5–2,0 % — Sprenkelkranz praktisch weg).
- Wert/Farbe **4**: dunkle Moosfamilie, marshLight nur als Spitze, kein Zitronengrün im Laternenkreis.
- Komposition **3**: Lichtung hält, Cluster gruppieren; ein Rahmen (dichtere Ränder, offene Mitte)
  fehlt — das ist Hebel 1/6 (Terrain/Nebel), nicht Gras.
- Palette/Kanten **3**: einziger Restabzug am Gras — die 1-px-`ink`-Kontur des Depth-Passes umfährt
  jeden Halm (1 231 / 777 / 889 ink-Pixel im 2-px-Umfeld, Lookdev 132). **Nicht in dieser Lane
  behebbar** (`post.ts`, fremder Claim) → Folgekarte **#34516** (engine-dev, backlog) + Meldung in
  `.dispatch/requests.md`.
- Bedingung des AD: dieser PASS gilt für den HEBEL, nicht für die Szene (die bleibt bei
  „Komposition 3", bis Rahmen/Nebel kommen).

## K4 — Doku und `.lane-done` (#34214)

**Was steht (Stand dieses Commits):**
- `src/render3d/grass.ts` (neu, öffentliche API `createGrassField`/`GrassField`/`attachGrassProbe`),
  13 Tests in `tests/m11-look-gras-cluster.test.ts`, Messwerkzeug `scripts/m11-look-gras-probe.mjs`.
- Messwerte: Vorher green 1,5–3,2 % / edge 2,1–2,8 % → Nachher green 9,8–10,4 % / edge 5,3–7,3 %
  (Stand nach AD-R2; Zwischenstand AD-R1 war green 12,0–13,0 %), Draw-Calls +1 (unabhängig
  bestätigt), 0 JS-Fehler, Renderer Mesa Intel iGPU, `npm test` 6113/6113, `npm run build` rc=0.
- Abnahme-Bild: `shots/abnahme/m11-look-gras-vergleich.png` (VORHER | NACHHER | Lookdev Stufe 5).

**Offene Punkte / Bedarf (ehrlich):**
1. **Einbau in den Default-Pfad fehlt** — `src/render3d/main.ts` ist fremdgeclaimt
   (`m11-render3d-entry-hud`). Nötig sind 3 Zeilen (siehe K0); Meldung liegt in
   `.dispatch/requests.md` und als teamchat-Post an `argus`. Ohne Einbau ist (a) das Gras im
   APK-Default NICHT sichtbar und (b) kein Tablet-`fpsMin` messbar (Briefing-Tor offen).
2. **`green_pct`-Tor 12–30 nicht erreicht** (9,8–10,4 % nach AD-R2). Ursache gemessen: die
   AD-Formkorrektur (kürzere Horste, echte Prop-Fläche) kostet ~2,5 pp gegenüber AD-R1
   (12,0–13,0 %). Das Abnahme-Tor dieser Lane ist das AD-Urteil, nicht die Zahl; die Zahl wird
   nicht nachträglich schöngerechnet. Wenn die Zahl Vorrang bekommt: Kahls-Schwelle 0,30 → 0,24
   und Dichte 8,0 → 10,0 heben `green_pct` messbar, kosten aber den AD-Formgewinn.
3. **Lichtung ist statisch** um den Spawn-Anker (3,2 m) plus dynamischer 2,5-m-Kreis um den Helden.
   Eine mitwandernde Kampf-Lichtung (Ausschluss in Bewegungsrichtung) wäre ein eigener Hebel.
4. **Heap nicht gemessen** (perf-check: GC-Läufe verloren den Seitenkontext) — Meldung als
   „nicht gemessen", nicht als grün. Die `chunks`-Map ist durch das 16×16-Zellenfeld begrenzt
   (max. 256 Einträge), also kein Leck.
5. `attachGrassProbe` ist NUR Messpfad (rAF-Tick, Event-Callback); im echten Frame-Block entfällt
   der Tick und es bleibt `update(camera.position, tSec, lantern)` (keine Frame-Allokation).
