# Lane m11-render3d-kleindeko-bind — Grafik-Todo 1.16 (Knochen/Totholzäste/Wurzeln als Kleindeko)

Ziel: die geschmiedeten Kleindeko-GLBs als `PROP_GLB_EXTRAS`-Platzierung binden (Muster
moor-baum-totholz: deterministischer Ring rMin/rMax um Spieler/Anker, eigener seed),
damit das Spiel weniger karg wirkt (ZIELBILD: verstreute Kleindeko, keine Felder).

Karten: #26307 K1 Bestand · #26308 K2 Wiring · #26309 K3 Nachweis · #26310 K4 Tests/Abschluss.

Hinweis: `~/lf-runs/lanes/common.md` ist im Sandbox-Dateisystem nicht auffindbar
(`find /home/ai -name common.md` → leer). Die Lane folgt stattdessen den Regeln aus dem
Lane-Brief (Parallel-Lane-Regeln) + AGENTS.md; der Pfad wird beim Merge-Brief gemeldet.

## K1 Bestand (#26307)

### Tris-Zahlen (GLB-Accessor, Zählbasis countGlbTris / m11-geroell-probe.mjs)

| GLB | Tris | sizeY | Quelle |
|---|---|---|---|
| moor-totholzast.glb | 1498 | 0.54 m | public/v2/props/ (committed, dist via public/-Copy) |
| moor-wurzel.glb | 1500 | 0.51 m | public/v2/props/ (committed, dist via public/-Copy) |
| moor-knochen.glb | 1500 | 0.30 m | .assetforge/done/20261129-012946-moor-knochen-62b0 (NICHT committed) |

Beleg-Skript: `~/tmp/m11-render3d-kleindeko-bind/k1-tris.mjs`; Probe-JSON mit
Renderer-String: `~/games/.evidence/m11-render3d-kleindeko-bind/`.

### Entscheidung moor-knochen: RAUS (kein AD-PASS vorhanden)

Keine art-director-PASS-Fassung. AD-Historie (docs/lanes):
- `m11-props-moor-recover.md`: moor-knochen **FAIL 2/5 R3** — „2/4 Ansichten senkrecht
  statt flach liegend; Fläche fast schattierungslos“; 4 Forge-Jobs (885e/835d/17af/62b0),
  letzter (62b0, 20261129-012946) ebenfalls 2 FAIL.
- `m11-props-import-pipeline.md`: moor-knochen „FAIL, Versuche erschöpft“ (2/5 R3).
- Grafik-Todo 1.16 listet die drei Rezepte nur als „geschmiedet, nicht im Build“ —
  kein Abnahme-Vermerk.

Konsequenz: moor-knochen wird in dieser Lane **nicht** gebunden (Bremse aus dem Brief:
kein Re-Forge). Bedarf für Schmiede-Nachlauf (liegend-orientierte Fassung mit
Schattierungs-Lesbarkeit) wird im Merge-Brief erwähnt; totholzast + wurzel binden.

### Import-/Dist-Status

- Beide GLBs liegen committed in `public/v2/props/` → `vite build` kopiert `public/`
  automatisch nach dist; **kein Eintrag in `PROP_GLB_RECIPES` (vite.config.ts) nötig**
  (die Liste ist nur für GLBs, die nur in der Schmiede liegen — glbJobDir-Mechanismus).
  vite.config.ts bleibt unberührt (fremder Claim).
- `propGlbPreloadUrls(PROP_GLB_BINDINGS, PROP_GLB_EXTRAS)` (main.ts) leitet aus den
  EXTRAS ab → Preload-Vertrag wächst automatisch um die neuen Rezepte (kein main.ts-Edit).
- Bindung im Renderer vorher: **0 Treffer** — `moor-totholzast`/`moor-wurzel` in
  propsGltf.ts nur als Datei, nicht als EXTRAS-Eintrag (Probe-Beleg vorher:
  feldweit 0 Instanzen je Rezept).

### Vorher-Baseline (Probe --label vorher)

- Overview-Shot (Kargheit): `shots/abnahme/m11-kleindeko-vorher-overview.png`
  (+ Kopie in ~/games/.evidence/m11-render3d-kleindeko-bind/)
- Mess-JSON: `~/games/.evidence/m11-render3d-kleindeko-bind/kleindeko-vorher.json`
- **Ergebnis (PASS):** feldweit 0 Instanzen je Rezept (Lücke belegt), kein EXTRAS-Eintrag,
  moor-knochen ungebunden, 0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
  (RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader).
- Budget-Baseline: glbInstances 161, fallbackInstances 98, binding-budgetSkipped 807
  (5000er-Cap, Bindungs-Pfad — bleibt von dieser Lane unberührt), feldweite
  Kleindeko-Tris 0. Frame-Status im Overview: calls 29, tris 621722.

## K2 Wiring (#26308) — UMGESETZT

EXTRAS-Einträge (propsGltf.ts, Muster moor-baum-totholz, Ring um Spieler/Anker):

| name | count | rMin/rMax | seed | targetHeight | shadow |
|---|---|---|---|---|---|
| moor-totholzast | 20 | 4 / 52 | 907 | 0.5 | false |
| moor-wurzel | 18 | 5 / 50 | 908 | 0.45 | false |

- Werte-Plausibilität: verstreute Kleindeko (ZIELBILD), keine Felder — Dichte ≤ Baum-Ring
  (14 in 6–40 m) × ~1.4, Ring weiter gestreut (bis 50–52 m, walkableAt+Marge filtern).
  Kleinteile nicht im Nahband konzentriert: rMin ≥ 4 m hält die Anker-Frames frei.
- shadow=false: flache Bodenteile, Kontakt-Schatten-Argument der Wandfuß-Geröll-Lane
  gilt nicht; spart Shadow-Split-/Atlas-Drift (Erhalt Dreiecks-/Draw-Budget).
- Kein Ziel-Typ (PROP_ZIEL_TYP in props.ts, fremder Claim): typ=null → NIGHT-TINT-
  Multiplikator auf die Albedo (Verhalten wie moor_bush „ohne Ziel-Typ“). Nachfolge-Bedarf
  (Farb-Feintuning „holz“) nur nach AD-Urteil, als separate Karte.

### Bake-Plan-/Pin-Anhebungen (fremde Test-Dateien, minimal — Präzedenz geroell-wandfuss K3)

- 5. Atlas nötig: beide GLBs haben Albedo-Texturen → echte Tiles. shadow=false hält die
  gepinnte Shadow-Gruppen-Ordnung (geroell-Boost-Fail-safe) unangetastet; die 2 neuen
  Tiles wandern als Atlas-4-Solid-Gruppe dazu (+1 Draw, 6 Gruppen, 18 Tiles).
- `tests/render3d-propsgltf-instancing.test.ts`: 5→6 Gruppen, 16→18 Tiles, letzter Tile
  Atlas 3→4 (Owner-Note im Test).
- `tests/ladezeit-v2.test.ts` + `tests/render3d-glb-parallel-load.test.ts` +
  `tests/render3d-props-bind.test.ts`: GLB-Zähler-Pins 17→19 (Preload/Lade-Pfad/Fehl-
  verhalten), Owner-Notes im Test.
- Gezielt grün: propsgltf-instancing 21/21 (3 Dateien), props-bind 8/8, geroell-wandfuss,
  ruinen-bind, pilz-tris-budget, mond-rim-*, distanz-cull, feldrand, farben, jitter,
  wisp-anker, props-wiring, props-always-visible — alle PASS.
- `npm run build` rc=0; dist/v2/props enthält moor-totholzast.glb + moor-wurzel.glb
  (22 GLBs gesamt, public-Copy).

## K3 Nachweis (#26309) — UMGESETZT

Probe `scripts/m11-kleindeko-probe.mjs` (Muster m11-geroell-bind-probe.mjs, 3 Läufe:
1× vorher, 2× nachher — Iteration 1 Closeup-Instanzwahl, Iteration 2 Diag; Gate vor
dem Lauf fixiert). Ergebnisse (~/games/.evidence/m11-render3d-kleindeko-bind/):

| Messgröße | vorher | nachher | Gate |
|---|---|---|---|
| moor-totholzast feldweit | 0 | 20 | > 0 ✓ |
| moor-wurzel feldweit | 0 | 18 | > 0 ✓ |
| Kleindeko-Tris feldweit | 0 | 56 960 | ≤ 60 000 ✓ (exakt Soll) |
| binding-budgetSkipped | 807 | 807 | unverändert ✓ (5000er-Cap unberührt — Extras laufen außerhalb) |
| glbInstances | 161 | 199 | +38 = 20+18 ✓ |
| JS-Fehler | 0 | 0 | 0 ✓ |
| Renderer | Mesa Intel RPL-S | Mesa Intel RPL-S | gültig ✓ |

Diag (harter Beleg, aus der laufenden Szene): `propbake:atlas4:solid` mit exakt
56 960 Tris, sichtbar, im Draw-Bestand; Registry-Meshes `propextra:moor-totholzast`
(20 Instanzen) / `propextra:moor-wurzel` (18). Gesamt-Atlas-Tris vorher 193 178 →
nachher 250 138. Frame-Status: tris 621 722 → 684 612 (+62 890 inkl. Sil-Rim),
calls 29 → 28–30.

Shots (git: shots/abnahme/, Kopien im Evidence-Verzeichnis):
- m11-kleindeko-vorher-overview.png / m11-kleindeko-nachher-overview.png
- m11-kleindeko-nachher-moor-totholzast.png / m11-kleindeko-nachher-moor-wurzel.png

Befund Sichtprüfung (einmalig, nach Argus-Regel): die flach liegenden Ast-/Wurzel-
Teile lesen im Top-Down-Overview und Nah-Shot bodennah und ähneln den flachen
Boden-Decals (Details-Layer) — die Prominenz ist geringer als im ZIELBILD erwartet;
das AD-Urteil dazu steht unter K4. Die technische Render-Bindung ist durch das
Diag-JSON belegt.

## K4 Tests/Abschluss (#26310)

`tests/render3d-kleindeko-bind.test.ts`: EXTRAS-Einträge gepinnt (Rezept/seed/ring),
seed-Determinismus (gleicher Seed ⇒ gleiche Ring-Positionen), Budget-Erhalt
(selectInstancesWithinBudget-Cap 5000 unverändert, Extras pflichtig gezählt).
Build rc=0, Suite grün, AD-Urteil hier, `.lane-done`.

## Belege (Renderer-String je Beleg im JSON)

- `~/games/.evidence/m11-render3d-kleindeko-bind/kleindeko-vorher.json`
- `~/games/.evidence/m11-render3d-kleindeko-bind/kleindeko-nachher.json`
- `shots/abnahme/m11-kleindeko-*.png` (Kontaktbogen, git)
