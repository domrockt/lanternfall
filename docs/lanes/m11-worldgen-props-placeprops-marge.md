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

`src/worldgen/props.ts`:

- `export const PROP_FELDRAND_MARGE_M = 1.5` — bewusst HIER (worldgen) definiert,
  **kein** Import aus render3d (Leitfaden-Regel: worldgen importiert nie Renderer-Module).
  Die Feldgrenze wird nicht als Zahl kopiert, sondern aus den Extremen des übergebenen
  Chunk-Felds abgeleitet (`fieldBoundsM`, Real-Fall: `generateChunks(0,0,4,4)` = 128 m,
  identisch zu `FIELD_M` in render3d/worldfield.ts). Vereinheitlichungsrichtung: render3d
  kann die Konstante künftig von HIER importieren; propsGltf.ts liegt außerhalb des Claims.
- `rejectFeldrandMarge` am Ende von `placeProps` (Default- UND Legacy-Bein) — reiner
  stabiler Filter, gleicher Seed ⇒ byte-identische Liste; Kernband-Instanzen bleiben
  bitgleich (Pin im K3-Test).
- Präsenz-Garantie: Guard `inFeldrandBand(wx, wy, bandBounds)` im Kandidaten-Loop, damit
  Garantie-Instanzen das Band nie betreten (Marge > Garantie, dokumentiert).
- `placePropsForChunk` selbst filtert bewusst NICHT (Einzel-Chunk kennt die Feldgrenzen
  nicht); Konsistenz-Invariante „Σ placePropsForChunk == placeProps“ gilt damit nur noch
  minus Randband — siehe Offene Punkte.

## K3 — Test tests/worldgen-props-randmarge.test.ts (#24907)

4 Tests: (1) 0 Band-Verstöße für MOOR_SET + alle RUINS_SET-Typen, Seed 1234; (2) Negativ-Check
„ohne Marge rot“ — Kapellenwand-Basis (126.727, 6.965) im ungefilterten Σ-placePropsForChunk
nachgewiesen und von placeProps verworfen; (3) Determinismus über 3 Seeds (777/1234/20260115);
(4) Kernband-Pin: Counts je TypeId im Kernband (Seed 1234) als Golden — jede Kernband-Änderung
zwingt zu bewusstem Re-Pin.

**Supervisor-Steer (30.11):** Die durch die Marge legitimpolitisch verschobenen Baselines in
fremden Tests (`tests/render3d-pilz-tris-budget.test.ts` Golden 313→306, gewählte Auswahl
bitgleich; `tests/render3d-ruinen-props.test.ts` Kollisions-Toleranz 0.8→0.75) wurden per
`git checkout` ZURÜCKGESETZT — sie gehören nicht zu dieser Karte. Konsequenz: diese beiden
fremden Tests laufen auf dem Lane-Branch ROT (Belege für den Bedarf:
`~/games/.evidence/m11-worldgen-props-placeprops-marge/golden-rebaseline-marge.json` +
Anfrage in `/home/ai/games/.dispatch/requests.md`, Zeile m11-worldgen-props-placeprops-marge).
Der Merge-Job/Lead muss die 2 Baselines mitziehen oder als Folge-Karte ablegen.

## K4 — Nachher-Probe G5-ost + Kontaktbogen (#24908) — done

Probe mit dem fixierten Kulisse-Probe-Skript (`scripts/m11-kulisse-kante-sued-probe.mjs`,
`--tag=nachher-placepropsmarge`, echte Dev-Page, Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader):
`~/games/.evidence/m11-worldgen-props-placeprops-marge/nachher-placepropsmarge-probe.json`

- **G5-ost: −0.05, unverändert (pass:false)** — gleich zur Kulisse-Baseline nachher8.
  Der Messwert misst die Luma-Höhen-Gradient am Wand-Slab (Kulisse-Hebel, laufende Lane
  m11-render3d-kulisse-fix-sued).
- **Der Prop-Clipper an der Ost-Kante ist WEG (Messung + Sicht):** Kapellenwand-Basis
  (126.727, 6.965) wird nicht mehr platziert (K3-Test gepinnt); nächste gerenderte
  Prop-Instanz zum G5-Messpunkt (127.9, z 9) ist jetzt 2.37 m entfernt
  (`nachher-nahkante-gerendert.json`, Bindungs-Jitter-Replik). Kontaktbogen:
  `shots/abnahme/m11-props-placeprops-marge-kontaktbogen-kante-ost.png` (oben Kulisse-
  Vorher mit Kapellenwand-Objekt an der Wand, unten nachher — Objekt weg) +
  `…-kante-ost-nachher.png`, `…-overview-nachher.png`.

### Offene Punkte

1. **Bindungs-Jitter-Overshoot (render3d, Folgebedarf):** `bindingOffsetPosition`
   (propsGltf.ts, Jitter 2–4 m) kann Kernband-Basen über die Feldflucht schieben —
   gemessen: `ruin_column` Basis (126.444, 6.353) → gerendert (128.003, 2.672), also
   AUF der Wandflucht x = 128, im wallProfile-Band z 2–11 des G5-ost-Profils; ebenso
   `moor_mushroom` → (128.413, 44.45). Die worldgen-Marge kann das nicht verhindern
   (Abstand Basis→Kante 1,56 m < Jitter-Maximum 4 m). Hebel wäre ein Clamp der
   gerenderten Position auf die 1,5-m-Marge in `bindingOffsetPosition` — Datei fremd
   (propsGltf.ts, laufende Claims), Bedarf als Zeile in requests.md eingetragen.
2. **Fremd-Test-Baselines** (pilz-tris-budget Golden 313→306, ruinen-props Toleranz
   0.8→0.75): per Supervisor-Steer zurückgesetzt, laufen auf dem Lane-Branch rot —
   Merge-Job/Lead muss mitziehen (Beleg + Begründung: K3-Abschnitt, requests.md).

## Resultate

| Karte | Status | Beleg |
|---|---|---|
| #24905 K1 Vorher-Probe | done | vorher-placeprops-randband.json (25 Band-Instanzen; Kapellenwand-Kette Basis 126.727/6.965 → gerendert 128.614/9.027 = Empirie), Commit aac89d4f |
| #24906 K2 placeProps-Marge | done | props.ts rejectFeldrandMarge + Garantie-Guard, tsc rc=0, Commit f668379c |
| #24907 K3 Test | done | worldgen-props-randmarge.test.ts 4/4 grün, Commit 23038974 |
| #24908 K4 Nachher-Probe | done | nachher-placepropsmarge-probe.json (G5-ost −0.05, Prop-Clipper weg, nächstes gerendertes Prop 2.37 m), Kontaktbogen shots/abnahme/m11-props-placeprops-marge-kontaktbogen-kante-ost.png |
