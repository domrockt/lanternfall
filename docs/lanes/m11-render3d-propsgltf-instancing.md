# Lane m11-render3d-propsgltf-instancing

Ziel (Fix-Empfehlung 1 der Lane m11-v2-endurance-guard K4, Commit 7ffb9c6c): Die GLB-Props
verursachen 33 Draw-Calls (Guard-Messung, Gerätestufe) — Ziel < 12 durch
Instancing/Zusammenfassung der GLB-Draws in `src/render3d/propsGltf.ts`.
Abgrenzung: Distanz-Cull/fade in `src/worldgen/props.ts` ist DRAUSSEN
(wisp-ruinen-anker-Job). Pins: tris-budget, dezimierung, geroell-bindung bleiben grün,
`PROP_GLB_BINDINGS` nicht gelockert.

## K1 — Vorher-Probe (Karte #23858)

Probe: `scripts/m11-propsgltf-instancing-probe.mjs` (Host-Chromium, Mesa Intel iGPU
RPL-S, `--use-angle=gles-egl`, Gerätestufe A = Buffer 2560×1600 wie
`scripts/m11-proto-device.mjs` Stufe A; KEINE FPS-Messung → ohne flock).
GLB-Versorgung wie Dist-Build (vite.config Kopier-Plan): Override gewinnt
(moor-leuchtpilz 600-Tris-Variante), sonst neuester Forge-Job — Route-Interception.

**Baseline (probe-vorher.json, `~/games/.evidence/m11-render3d-propsgltf-instancing/`):**

| Messung | Wert |
|---|---|
| Szene gesamt | **55 Calls / 378 332 Tris** |
| props.group versteckt → Delta | **36 Calls / 304 326 Tris** (80 % der Tris, wie Guard 33/80 %) |
| Sil-Layer versteckt → Delta | **18 Calls** |
| Prop-Meshes (Inventar) | 18 = 1 Fallback (ruin_fence) + 11 GLB-Bindungen + 6 Extras, je 1 Call |
| Sil-Zwillinge | 18 (je Requisit-Mesh 1 BackSide-Hull, `moonRimSil`) |
| Tris der 18 Prop-Meshes | 152 163 → Sil verdoppelt exakt (2 × 152 163 = 304 326) |
| propsStatus | glbInstances 99, fallbackInstances 110, budgetSkipped 847, failedLoads 0 |
| Renderer | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2) — gültig |
| JS-Fehler | 0 |

**Befund:** 36 Calls = 18 Prop-Meshes (je 1 InstancedMesh/Typ, schon instanced)
+ 18 Sil-Rims. Der große Hebel ist therefore ZUSAMMENFASSEN der Typ-Meshes
(verschiedene Texturen verhindern Material-Merging → Textur-Atlas) plus
Zusammenfassen der Sil-Rims (18 → 1).

**Entwurf K2 (in propsGltf.ts; eliteRim.ts nur additive Ergänzung — Datei claim-frei,
Begründung hier dokumentiert):**
1. Textur-Atlas: 16 Nicht-Pilz-GLB-Types (11 Bindungen + 6 Extras − Leuchtpilz)
   → 4 Atlanten 4096×4096 (4 Tiles je 2048², VOLLER Texturauflösung — kein
   Sichtverlust; Speicher neutral: gleiche Texel wie 16 Einzel-2048²-Texturen).
   16px-Gutter mit Kanten-Extension (mip-sicher gegen Tile-Bleeding).
2. Statisches Backen: alle Instanzen eines Typs werden mit ihrer Instanz-Matrix
   in EINE BufferGeometry gebacken (Position/Normal/UV-Remap ins Tile/Vertex-Color
   aus `zielMaterialColor` in Linear/Atributes aBaseY = Sockel-Grundlinie je
   Requisit). Props sind statisch — kein Verhaltensunterschied. Tris unverändert.
3. Draw-Ergebnis: 4 Atlas-Meshes (castShadow=false) + ≤2 Shadow-Gruppen
   (castShadow=true, exakt die 5 Extras, die heute casten) + Pilz-InstancedMesh
   (Emissive, unveränderter Pfad) + Fallback-InstancedMesh + **1 gebackenes
   Sil-Rim** = **10 Calls** in der props.group (GLB-Anteil 7).
4. eliteRim.ts: `MOON_SIL_VERT` bekommt `#ifdef USE_INSTANCING`-Guard
   (statisch: `aBaseY`-Attribut statt `instanceMatrix[3].y` — identische
   Sockel-Ausblendung) und `MoonRimSilLayer.attachStatic(geometry, instances)`
   (1 Mesh, renderOrder 1.5, frustumCulled=false wie `attach`). `attach` bleibt
   unverändert (Pilz/Fallback-Pfad).
5. Slab-Registry (`fillMoonRimFromGroup`, props.ts — fremder Claim, nicht
   angefasst): unsichtbare Registry-InstancedMeshes je gebackenem Typ liefern
   weiterhin Instanz-Matrizen → moonRimBind-Metriken unverändert.

**Kontaktbogen Nahband vorher:** `shots/abnahme/m11-propsgltf-instancing-vorher-nahband.png`
(gleicher Pfad auch in .evidence).

## K3 — Nachher-Probe (Karte #23860)

(gestellt)

## K4 — Tests + Abschluss (Karte #23861)

(gestellt)
