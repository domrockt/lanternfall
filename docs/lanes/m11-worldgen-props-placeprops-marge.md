# Lane m11-worldgen-props-placeprops-marge

**Ziel:** Die 1,5-m-Feldrand-Marge (fix gegen Barrier-Wand-Clipping, bislang nur in
`placeInstances` → `src/render3d/propsGltf.ts`, `PROP_FELDRAND_MARGE_M = 1.5`) gilt auch für
die Worldgen-Platzierung `placeProps` (`src/worldgen/props.ts`). Empirischer Clipper am
Ost-Beleg: `ruin_chapel_wall` — gerendert bei (128.61, 9.03), ragt über die Wandflucht
x = 128 hinaus (Beleg Kulisse-Lane:
`~/games/.evidence/m11-render3d-kulisse-fix-sued/nachher3-kante-ost.png`, G5-ost −0.05,
pass:false). Bedarfsmeldung: `docs/lanes/m11-render3d-props-feldrand-abstand.md`,
letzter Abschnitt (30.11).

**Karten:** #24905 (K1 Vorher-Probe), #24906 (K2 Fix), #24907 (K3 Test), #24908 (K4 Nachher-Probe/Kontaktbogen).

---

## K1 — Vorher-Probe placeProps-Randband (#24905) — done

Methode: Einmal-Probe (Temp-Vitest-Dump, Werkzeug, nach Ausführung entfernt — der dauerhafte
Check ist der K3-Test): `generateChunks(0, 0, 4, 4, 1234)` (= FIELD aus
`src/render3d/worldfield.ts`, 4×4 Chunks = 128 m) + `placeProps(field, 1234, SET)` für
MOOR_SET und RUINS_SET; Band = `x/z < 1.5` bzw. `> 128 − 1.5`.

**Beleg:** `~/games/.evidence/m11-worldgen-props-placeprops-marge/vorher-placeprops-randband.json`

- MOOR_SET: 657 Instanzen gesamt, **16 im Randband** (12 × moor_mushroom, 4 × moor_stone).
- RUINS_SET: 360 Instanzen gesamt, **9 im Randband** (1 × ruin_chapel_wall, 8 × ruin_fence).

**Kapellenwand-Kette bewiesen (Empirie-Beleg reproduziert):**

| Stufe | x | z |
|---|---|---|
| placeProps-Basis (`ruin_chapel_wall`, Scale 0.924) | 126.727 | 6.965 |
| `bindingOffsetPosition` (Jitter 2–4 m, propsGltf.ts) | **128.614** | **9.027** |
| Empirie Kulisse-Lane (`__lf3dProps.status.instances`) | 128.61 | 9.03 |

Die Worldgen-Basis liegt im Randband (x > 126.5); der Bindungs-Jitter verschiebt sie über
die Wandflucht x = 128. Genau deshalb greift die Marge in `placeProps` (K2) am richtigen Ende
der Kette.

## K2 — Fix placeProps Feldrand-Marge (#24906)

## K3 — Test tests/worldgen-props-randmarge.test.ts (#24907)

## K4 — Nachher-Probe G5-ost + Kontaktbogen (#24908)
