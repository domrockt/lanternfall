# Lane m11-render3d-props-gltf-bind — Echte Rezept-GLBs an Worldgen-Prop-Positionen

Ziel: Bindungslücke schließen — das PropField des Prototyps zeigt generische
Low-Poly-Requisiten bzw. nur 4 ring-platzierte GLBs; die echten Schmiede-Rezepte
(`assets/recipes/props/*.json`, GLBs in `.assetforge/done/`) sind gemergt, aber
unkonsumiert. Bindung: `propsGltf.ts` (Loader) × `props.ts` (Low-Poly-Fallback) so
verdrahtet, dass die Welt echte Rezept-GLBs an den **deterministischen
Worldgen-Prop-Positionen** (`placeProps`, `src/worldgen/props.ts` — nur gelesen)
zeigt, mit Fallback auf Low-Poly für fehlende/zu große GLBs.
Muster: m11-render3d-billboard-atlas (gebundene Klassen zuerst, Fallback sonst).
KEIN Schmiede-Submit — nur Konsum vorhandener Assets.

Karten: #16974 (K1 Inventar/Probe/Baseline) · #16975 (K2 Bindung) · #16976 (K3
Robustheit) · #16977 (K4 Test) · #16978 (K5 Abnahme).

## K1 — Inventar + Probe-Skript + Baseline (#16974)

### GLB/Rezept-Inventar (gemergte Rezepte × Schmiede-Jobs, Scan `~/games/.evidence/m11-render3d-props-gltf-bind/k1-inventory.json`)

| Rezept (`/v2/props/<name>.glb`) | Job (.assetforge/done) | Tris | §7.2-Budget | art-director | Bindung |
|---|---|---|---|---|---|
| moor-baum-totholz | 20261128-225442-…-1779 | 2799 | ≤ 3000 (Baum) OK | 4/5 PASS (v2) | Extra (Baum) |
| moor-laternenpfahl | 20261128-223354-…-55c9 | 1499 | ≤ 1500 OK | 4/5 PASS | Extra (Laternenpfahl) |
| ruinen-grab | 20261128-223354-…-2982 | 1500 | OK | 4/5 PASS | ruin_grave |
| ruinen-torbogen | 20261128-231731-…-dd1a | 1500 | OK | 4/5 PASS | Extra (Tor) |
| moor-mooskiesel | 20261129-012946-…-ff44 | 1500 | OK | 2/5 FAIL (R3) | moor_stone |
| moor-leuchtpilz | 20261129-012946-…-c80f | 1500 | OK | 2/5 FAIL (R3) | moor_mushroom |
| moor-mooskissen | 20261128-235430-…-da44 | 1500 | OK | 4/5 PASS | moor_bush |
| ruinen-set-steine | 20261128-231731-…-1261 | 967294 | §7.2 gesprengt | (Set) | **keine Bindung** → Fallback |

Nicht gebunden (fehlende Einzel-GLBs): `ruin_wall` (kein Einzel-GLB im Budget —
ruinen-mauer-fragment ist **nicht** in main gemergt, wird nicht konsumiert),
`ruin_fence` (kein GLB). Beide laufen über den Low-Poly-Fallback.
Produziert, aber art-director-FAIL und ohne Worldgen-Typ: moor-findling,
ruinen-obelisk, moor-knochen, moor-schilf, moor-torfhuegel, moor-wurzel,
moor-totholzast, moor-steinhaufen (Quelle: docs/lanes/m11-props-moor-recover.md
K4). moor-set-deko: nie produziert (Worker-FAILED).

Abgleich mit den Worldgen-Requisiten-Typen (assets/world/moor-set.ts,
ruins-set.ts — nur gelesen): moor_stone → moor-mooskiesel, moor_mushroom →
moor-leuchtpilz, moor_bush → moor-mooskissen, ruin_grave → ruinen-grab,
ruin_wall/ruin_fence → Fallback (kein Einzel-GLB).

### Probe-Skript + Baseline

`scripts/m11-render3d-props-probe.mjs` (NEU, Muster m11-proto-sight-shots +
m11-render3d-details-probe): vite dev + Route-Interception der GLBs aus
`.assetforge/done`, Kameras game/overview/closeup, JSON mit Renderer-String,
propsReady, renderer.info (Draw-Calls/Dreiecke) je Kamera.

**Baseline (`props-before.json`/`-shots`, 03:1xZ):**
- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, gültig.
- Props: 39 Ring-Instanzen (alter Mechanismus: baum 14, laterne 10, grab 12, tor 3) an
  hashR-Ring-Positionen — NICHT an Worldgen-Positionen; Worldgen-Typen fehlen komplett.
- renderer.info je Kamera: 19 Draw-Calls / 164 840 Dreiecke.
- 0 JS-Fehler, pass=true.

## K2 — Bindung (#16975)

(tbd)

## K3 — Robustheit (#16976)

(tbd)

## K4 — Test (#16977)

(tbd)

## K5 — Abnahme (#16978)

(tbd)
