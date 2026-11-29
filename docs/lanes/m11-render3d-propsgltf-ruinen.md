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

## K2 — Ruinen-Bindungen an Worldgen-Positionen (#18193)

- `PROP_GLB_BINDINGS` + `ruin_wall: { recipe: "ruinen-mauer-fragment", tris: 1453 }` —
  die Ruinen-Mauer steht jetzt an den deterministischen Worldgen-Positionen (Seed 1234).
- `EXTRAS` + `ruinen-obelisk` (h 3.2 m, 3×, seed 903) und `ruinen-torbogen` (h 2.6 m, 2×,
  seed 904): beides Ruinen-Singles ohne Worldgen-Kategorie — deterministische
  Ring-Positionen wie Baum/Laternenpfahl (hashR), kleine Stückzahlen fürs §7.2-Budget
  (K4-Messung).
- `tests/render3d-props-bind.test.ts` (Pin aktualisiert; Datei nicht fremd beansprucht,
  Begründung siehe K1): Bindungs-Map mit ruin_wall (1453 Tris), ruin_fence bleibt Fallback.
  Verhaltensänderung dokumentiert: ruin_wall ist jetzt über die Budget-Auswahl gecappt
  (vorher ungedeckelter Low-Poly-Fallback) — bei fehlgeschlagener Ladung nur die
  auserwählten Positionen auf Fallback, daher `fallbackInstances` 90 statt >100.
- `npx tsc --noEmit` grün; `npx vitest run tests/render3d-props-bind.test.ts` 8/8 grün.

