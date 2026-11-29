# Lane m11-render3d-propsgltf-ruinen — Ruinen-GLBs im 3D-Proto (propsGltf.ts)

Ziel: Die gemergten Ruinen-Rezepte (`assets/recipes/props/ruinen-*.json`) im 3D-Proto
sichtbar machen — Prop-Bindungen in `src/render3d/propsGltf.ts` um das Ruinen-Set
erweitern (KONSUMIERT die Rezepte, ändert sie nicht — Rezept-Dateien sind nicht im Claim).

## K1 — Bestandsaufnahme Ruinen-GLBs (#18192)

Scan `.assetforge/done` (`$HOME/games/.assetforge/done`) + Tris-Messung per GLB-JSON-Accessors
(Skript `~/tmp/m11-render3d-propsgltf-ruinen/tris.mjs`, Mess-Skript, kein Deliverable).

| Rezept | Forge-Job (neuester) | Tris | art-director | Bindung |
|---|---|---|---|---|
| ruinen-grab | 20261128-223354-…-2982 | 1500 | 4/5 PASS (k1-inventory) | bereits gebunden: `ruin_grave` |
| ruinen-torbogen | 20261128-231731-…-dd1a | 1500 | 4/5 PASS (k1-inventory) | **NEU als Extra** (kein Worldgen-Typ) |
| ruinen-obelisk | 20261129-033630-…-2bc4 | **1238** | **4.5 PASS** (m11-props-obelisk-reforge K1: `clean`, Tilt 33.3° korrigiert) | **NEU als Extra** (kein Worldgen-Typ) |
| ruinen-mauer-fragment | 20261129-022225-…-c7e7 | **1453** | clean (result.json, siehe obelisk-reforge K1) | **NEU: `ruin_wall`** |
| ruinen-set-steine | 20261128-231731-…-1261 | 967 294 | (Set) | **keine Bindung** — §7.2-Budget gesprengt → bleibt Fallback |

`ruin_fence`: kein Einzel-GLB im Bestand → bleibt Low-Poly-Fallback (kein Bedarf-Melden,
Fallback ist dokumentiertes Verhalten).

**Keine fehlenden GLBs** → kein Eintrag in `~/games/.dispatch/requests.md` nötig; Lane
arbeitet K2–K4 mit Bindung + Extras, Abnahmeziel „≥ 3 Ruinen-GLB-Typen sichtbar“ ist
über grab (Worldgen) + mauer-fragment (Worldgen) + obelisk/torbogen (Extras) erreichbar.

Notiz zu Datei-Claims: `tests/render3d-props-bind.test.ts` pinnt `PROP_GLB_BINDINGS` exakt
(4 Einträge) — K2 muss diesen Pin aktualisieren. Die Datei ist nicht fremd beansprucht
(claims.json 2026-11-29), der Griff wird hier begründet; Rezept-JSONs und ruins-set.ts
werden nicht angefasst.
