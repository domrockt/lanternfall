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

## K3 — Variation rot/scale deterministisch (#18194)

Neu: `tests/render3d-ruinen-props.test.ts` (4 Tests, grün):
1. Jitter innerhalb der Set-Platzierung (scaleJitter/rotJitterDeg je Ruinen-Typ).
2. Variation über das Set belegt (≥ 4 verschiedene Rotationen/Scales). **Befund:**
   rotDeg/scale sind in `worldgen/props.ts` an die Gitterzelle gebunden — gleiche
   Zellkoordinate über Chunks ⇒ gleicher Wert (z. B. ruin_wall: 15 Instanzen aus
   2 überlebenden Zellen, Rot-Spread ~21°). Deterministisch gewollt; eine Änderung
   (z. B. Chunk-Koordinate in den Hash) wäre ein Eingriff in fremde Datei → nur notiert.
3. Gleicher Seed (1234) ⇒ byteidentische Ruinen-Instanzen.
4. Instanz-Matrizen tragen den Jitter: Position/Rotation/Scale der Fallback-Meshes
   == placeProps (Float32-Rundung über Toleranzen abgedeckt).

`npm test`: 3309/3310 grün; 3 Flakes unter 20-Kernen-Parallel-Last in fremden Dateien
(render3d-fx-layer heap, separation-crowd Timing, sim-parity-guard) — alle 3 einzeln
gelaufen: 33/33 grün. fx-layer-heap ist eigene Lane (m11-render3d-fx-layer-heap-flake).

## K4 — Dreiecksbudget + Tests (#18195)

- `tests/render3d-ruinen-props.test.ts` +2 Tests (6/6 grün):
  1. Gemessene Tris verankert: `ruin_grave` 1500, `ruin_wall`/mauer-fragment **1453**
     (K1-Messung per GLB-Accessors), `ruin_fence` ungebunden.
  2. Reale Moor+Ruinen-Kandidaten (placeProps, Seed 1234) durch
     `selectInstancesWithinBudget`: Σ Tris je Chunk ≤ 5000 (geteilt über Typen),
     Überslauf > 0 (statische Dichte-Cap), `ruin_wall` und `ruin_grave` kommen durch.
- `npm run build` grün (666 ms). Budget-Beleg: geteiltes Chunk-Budget respektiert
  die neue 1453-Tris-Bindung; Extras (obelisk 3×1238 + torbogen 2×1500 = ~6.7k Tris
  über das Feld) liegen außerhalb des Chunk-Budgets wie Baum/Laternenpfahl —
  Szene-Gesamtzahl misst K5 (Gate ≤ 206 060 Tris, Stand props-after: 181 796).

## K5 — Probe + Shots + art-director (#18196)

- `scripts/m11-render3d-ruinen-probe.mjs` (NEU, Muster m11-render3d-props-probe):
  vite dev + Route-Interception der GLBs aus `.assetforge/done` (inkl. mauer-fragment
  c7e7 + obelisk 2bc4), Kamera game/fern/nah + Nahaufnahmen an den Sample-Positionen
  der Ruinen-Rezepte. PASS-Kriterien im Skript: Renderer gültig (kein SwiftShader),
  ≥ 3 Ruinen-GLB-Typen geladen, Tris ≤ 206 060, keine Ladefehler/JS-Fehler.
- **Ergebnis (ruinen-after.json in `~/games/.evidence/m11-render3d-propsgltf-ruinen/`):**
  - Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — iGPU, gültig.
  - **4/4 Ruinen-GLB-Typen geladen**: ruinen-grab 7×, ruinen-mauer-fragment 1×,
    ruinen-obelisk 3×, ruinen-torbogen 2× → Abnahme „≥ 3 Ruinen-Typen sichtbar“ erfüllt.
  - Dreiecke: **195 819 ≤ 206 060 Gate** (26 Draw-Calls) — Budget gehalten.
  - 0 JS-Fehler, 0 GLB-Ladefehler; budgetSkipped 293 (statische Dichte-Cap).
  - Belege: `ruinen-after-*.png` (game/fern 960x540, nah + 4 Rezept-Nahaufnahmen).
- Befund (nur notiert, keine Karte): ruinen-mauer-fragment wird an nur 1 Position
  durch das geteilte Chunk-Budget gewählt (1453 Tris konkurrieren mit 3× 1500er
  Moors) — deterministisch, dokumentiert; mehr Mauern würden Budget-Erhöhung
  (fremde Karte, K3-Tor „≤ Baseline + 25 %“) brauchen.
- art-director-Abnahme: läuft (Urteil wird hier ergänzt).




