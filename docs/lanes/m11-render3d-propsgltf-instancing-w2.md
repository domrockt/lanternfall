# Lane m11-render3d-propsgltf-instancing-w2

Ziel: Der Karten-Kern der Vorgänger-Lane m11-render3d-propsgltf-instancing
(Abschlussbudget 30.11. ~07:12Z, nur verhaltensneutrale Infrastruktur) —
**props.group ≤ 12 Draw-Calls** (Baseline 36). Der geprüfte Entwurf K2
(Schritte 1–5, docs/lanes/m11-render3d-propsgltf-instancing.md) wurde 1:1
gebaut, nicht neu vermessen (Regel Messen→Fixen).

## Ergebnis (K3, verbindliche Nachher-Probe)

`~/games/.evidence/m11-render3d-propsgltf-instancing-w2/probe-nachher.json`
(Gerätestufe A 2560×1600, Host-Chromium `--use-angle=gles-egl`, KEINE
FPS-Messung → ohne flock):

| Messung | Vorher (probe-vorher.json) | Nachher | Kriterium |
|---|---|---|---|
| Szene gesamt | 55 Calls / 378 332 Tris | **27 Calls / 378 332 Tris** | — |
| props.group (versteckt → Delta) | **36 Calls / 304 326 Tris** | **8 Calls / 304 326 Tris** | ≤ 12 ✓, Tris ±2 % ✓ (±0 %) |
| Sil-Layer (Delta) | 18 Calls | **1 Call** | 1 statisches Rim ✓ |
| GLB-Anteil | 16 Typ-Meshes | 5 Atlas-Meshes + 1 Pilz | ~7 ✓ |
| Tris-Erhalt | 304 326 | 304 326 | exakt (±0 %) |
| glbInstances / fallbackInstances / budgetSkipped | 99 / 110 / 847 | 99 / 110 / 847 | unverändert ✓ |
| failedLoads / JS-Fehler | 0 / 0 | 0 / 0 | ✓ |
| moonRimBind (Slab-Registry) | total 785 / bound 785 / props 209 | total 785 / bound 785 / props 209 | unverändert ✓ |
| moonRimSil.metrics | 18 Meshes / 209 Instanzen | **1 Mesh / 209 Instanzen** | ✓ |
| Renderer | Mesa Intel(R) Graphics (RPL-S) | Mesa Intel(R) Graphics (RPL-S) | gültig, kein SwiftShader ✓ |

Kontaktbogen (git): `shots/abnahme/m11-propsgltf-instancing-w2-{vorher,nachher}-nahband.png`.
Der Vorher-Shot ist der K1-Kontaktbogen der Vorgänger-Lane (identischer
Baseline-Stand, gleiche Probe) — kopiert, nicht neu gemessen. Der Held wandert
in der Bind-Sim → Kamera-/Frame-Unterschied zwischen den Shots; AD-Kriterium
ist Prop-Lesbarkeit/Textur-Qualität/Rim-Äquivalenz. AD-Urteil: s. u.

## Implementierung

**K1 — Backing (Commit 1d776d8d + Plan-Fix):** `src/render3d/propsGltf.ts`:
- `propBakePlan(keysWithInstances?)`: deterministische Tile-Zuordnung —
  castende Extras zuerst (2 Shadow-Gruppen begrenzt), dann Nicht-Pilz-Bindungen
  sortiert, dann nicht-castende Extras. Bindungen OHNE Instanzen
  (moor_geroell_*, instanzlos bis fels-wiring) werden gefiltert → **16 Tiles =
  exakt 4 Atlanten** (Plan-Fix nach Lauf 1: sonst 5. Atlas + 1 Call + ~90 MB GPU).
- `bakePropInstances` (rein, Node-testbar): alle Instanzen eines Typs welt-räumlich
  in EINE BufferGeometry (position/normal/uv/color/aBaseY), Tris exakt erhalten,
  UV-Remap in die Tile-Content-Region (`remapUvIntoTile`/neu `remapUvIntoTileV`),
  Vertex-Color = Linear-Wert von `zielMaterialColor` (exakt der material.color-Pfad),
  aBaseY = Sockel-y (Instanz-Translation).
- `bakeAtlasCanvasTexture` (Browser): CanvasTexture 4096², SRGB, flipY=false
  (GLB-Orientierung verifiziert, ImageBitmap ohne Flip), Mipmaps; Gutter 16 px
  mit Kanten-Extension (Bild gestreckt aufs volle Tile unter der Content-Region —
  mip-sicher, kein Tile-Bleeding, da UVs nur die Content-Region sampeln).
- Material je (Atlas, castShadow): MeshToonMaterial(map: Atlas, gradientMap,
  color 0xffffff, vertexColors) + `applyPropsNightAmbient` — Toon-Look/Nacht-
  Tint unverändert. Shadow-Split erhält exakt die 5 heute castenden Extras
  (2 Shadow-Gruppen: atlas0:shadow, atlas1:shadow).
- **Pilz (moor_mushroom) + Fallback bleiben im alten InstancedMesh-Pfad**
  (Emissive bzw. Low-Poly-Vertrag). Unsichtbare Registry-InstancedMeshes je
  gebackenem Typ liefern Geometrie+Matrizen für `fillMoonRimFromGroup`
  (props.ts — fremder Claim, NICHT angefasst) → moonRimBind-Metriken bitgleich.
- `setInstanceMatrices` gibt die Matrizen zurück (Backe-Quelle).

**K2 — Sil-Rim (Commit 30727faa):** `mergeGeometries` über alle gebackenen
Teile (inkl. Pilz + Fallback — dieselben Welt-Geometrien, Sil-Shader ignoriert
uv/color) → `MoonRimSilLayer.attachStatic` (eliteRim.ts, additive Ergänzung der
Vorgänger-Lane): 1 statisches Rim, renderOrder 1.5, frustumCulled=false.
`attach` blieb unverändert; Node-Tests (GLB 404 → Fallback-Pfad, keine
bakeEntries) laufen bitgleich im attach-Pfad — moon-rim-bind 21/21 grün.

**K4 — Tests:** `tests/render3d-propsgltf-instancing.test.ts` (12 Tests):
Draw-Vertrag über die reale Worldgen-Auswahl (≤ 12, 5 Atlas-Gruppen, 16 Tiles),
Shadow-Split-Pin (5 Extras/2 Gruppen), Pilz-Auschluss + instanzlose Filter,
bakePropInstances-Erhalt (Tris/Transform/aBaseY/UV/Color), Atlas-Mathematik,
Erhalt-Pins (PROP_GLB_BINDINGS vollständig, Budget 5000, Kontingente,
Dezimierung 600-Tris-Pilz, geroell-Bindungen).

## Mess-Vertrag der Probe (wichtig für Folgemonitorings)

Der Mond-Schattenpass läuft taktaufgelöst (`MOON_SHADOW_TAKT=2`, lights.ts K2
schatten-budget: `shadow.autoUpdate=false`, `needsUpdate` je 2. Frame). Ein
Ein-Frame-Delta enthält den Pass daher ZUFÄLLIG — Lauf 2 maß propsTrisDelta
371012 statt 304326 (= exakt 2× Shadow-Gruppen-Tris). Die Probe nimmt jetzt
das MINIMUM über 3 Frames (= stabiler Haupt-Pass ohne Schattenpass, identisch
zur Baseline-Konvention). Probe-Edits: 2 (Inventar + baked-Meshes; Min-Messung)
— Limit eingehalten.

## Lauf-Nachweise (~/games/.evidence/m11-render3d-propsgltf-instancing-w2/)

- Lauf 1 (vor Plan-Fix): propsDelta 9 (6 Atlas-Gruppen inkl. 5. Atlas), Tris exakt.
- Lauf 2 (nach Plan-Fix, vor Min-Messvertrag): propsDelta 10, propsTrisDelta
  371012 — Schattenpass-Takt-Artefakt, führte zum Min-Messvertrag.
- **Lauf 3 (verbindlich): propsDelta 8, Tris exakt 304326, alle Kriterien PASS.**

## Abgrenzung / Pins

- `src/worldgen/props.ts`, `src/render3d/props.ts`, main.ts, details.ts,
  billboards.ts: nicht angefasst (fremde Claims).
- Pins grün: tris-budget, dezimierung, geroell-bindung, PROP_GLB_BINDINGS,
  moonRimBind (tests/render3d-mond-rim-bind 21/21), moon-rim-anbindung,
  props-bind, glb-parallel-load, pilz-tris-budget, zaun-fallback, nacht-tint,
  main-attribution, ruinen-bind/-props, dist-assets, lighting-mood, ladezeit-v2.
- Offen: Distanz-Cull/fade bleibt OUTSIDE (props-distanz-cull-Lane); die 8
  Calls sind der statische Floor (5 Atlas + Pilz + Fallback + Sil).

## Reviewer-Urteil (Kontrolleur, 30.11.)

**PASS** (0 kritisch / 3 Sollte / 3 Nit; Belege: Scope-Diff, claims.json, tsc
rc=0, Full-Suite 4585/4585). Umgesetzt:
- Sollte 2 (stummer Totalausfall): `console.error` bei fehlgeschlagenem
  Atlas-/Sil-Merge (v1-Lektion „Requisiten verschwinden nie") — Commit
  „#24217 Review-Fix".
Dokumentiert als Folge-Bedarf (außerhalb Karten-Scope):
- Sollte 1: GPU-Speicher 4×4096²-Atlas (+Mipmaps ≈ 340 MiB) + doppelte
  Vertex-Daten (Solid + Sil teilen dieselben Geometrien, Merges sind Kopien)
  beim nächsten Android-Lauf gegen Telemetrie verifizieren.
- Sollte 3: Änderung an tests/render3d-pilz-emissive.test.ts (claim-frei,
  Quelltext-Pin an Backe-Architektur angepasst) beim Merge nennen.
- Nit: bakeAtlasCanvasTexture ungetestet (Canvas nur Browser); Probe-Inventar
  meldet baked-Meshes als `instances: 1` (dokumentiert, kind „baked").
