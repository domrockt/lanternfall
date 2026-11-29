# Lane m11-worldgen-props-v2 (W1-Fortsetzung)

Ziel: v2-Rezept-Sets `assets/world/moor-set.ts` + `ruins-set.ts` (Typen aus
`assets/world/prop-set.ts`, nur LESEN) an die Prop-Platzierung anbinden — gleicher
Seed → identische Prop-Liste, Dichte-Cap respektiert, Wasser-Ausschluss erhalten.
`assets/recipes/props/**` (Claim m11-props-moor-recover) und `src/worldgen/preview/**`
(Claim m11-proto-sight) werden NICHT angefasst.
Dateien (Disponent): `src/worldgen/props.ts`, `tests/worldgen-props-v2.test.ts`,
`docs/lanes/m11-worldgen-props-v2.md`, `.lane-done`. Karten: #16207 (K1), #16208 (K2), #16209 (K3).

## K1 — Ist-Analyse (#16207)

**Vorhandene Rezept-Anbindung (aus Lane m11-worldgen-prop-determinism, Commit 9617f3f3/28b61a78
und m11-world-prep a21da822):**
- `placePropsForChunk(chunk, seed, set)` iteriert über `set.props` und nutzt bereits
  `recipe.densityPerChunk`, `placement.minSpacingM`, `scaleJitter`, `rotJitterDeg`
  (jittertes Gitter, Zellgröße = max(minSpacing, √(1024/dichte))).
- Wasser-Ausschluss: Instanzen nur auf `CELL_WALKABLE`-Zellen (`walkableAt`) — erhalten.
- Determinismus: `hash3` (Math.imul-basiert) + stabile Totalordnung
  `comparePropInstances` (x → y → typeId → scale → rotDeg); `placeProps` sortiert feldweit
  → gleicher Seed ⇒ byte-identische Liste (31 worldgen-Tests grün).
- Dichte-Caps vorhanden: `PROP_DENSITY_CAP_FAKTOR = 1.5` je Rezept/Chunk und
  `MAX_PROPS_PER_CHUNK = 128` gesamt.

**Ist-Lücke (Auftrag dieser Lane):** `props.ts` nutzt die Rezept-Konstanten aus
`prop-set.ts` NICHT als Werte:
- `SHADOW_HEIGHT_M` (0,7 m): Schattenentscheidung ist nicht an die Platzierung gebunden
  (Rezept-Flag `castsShadow` wird nur in Tests geprüft; je Instanz mit Skalierungs-Jitter
  gibt es bisher gar keine Schatteninfo).
- `triangleBudget` / `MAX_PROP_TRIANGLES` (1500) / `MAX_TREE_TRIANGLES` (3000): Der
  Dreiecks-Load pro Chunk wird nirgends begrenzt — die Dichte-Caps zählen Instanzen,
  nicht Dreiecke.
- `TEXEL_DENSITY` (32): SSOT-Konstante, aus der Platzierungsseite nicht importiert.

**Basis-Messung (Einmal-Skript über generateChunks(-1,-1,3,3,seed), 9 Chunks, je Set separat):**

| Seed | Set | Instanzen/Chunk | max Dreiecks-Load/Chunk | Ist-Dichte je Typ (Rezept) |
|---|---|---|---|---|
| 4242 | moor | 47,0 | 7 520 | stone 15,0 (14), mushroom 25,0 (22), bush 7,0 (10) |
| 4242 | ruins | 19,0 | 4 010 | wall 3,0 (6), fence 7,0 (12), grave 9,0 (9) |
| 9001 | moor | 13,1 | 6 240 | stone 4,7 (14), mushroom 7,3 (22), bush 1,1 (10) |
| 9001 | ruins | 6,9 | 4 630 | wall 1,3 (6), fence 2,8 (12), grave 2,8 (9) |

Seed 9001 hat deutlich weniger begehbare Fläche (Maske-Ausfälle) → niedrigere Ist-Dichte;
Caps greifen bei echten Sets nie (max. Load 7,5k ≪ 128 Instanzen bzw. neuem Triangle-Budget).

**K2-Plan (Zielmetrik + fester Rahmen, kein Hand-Tuning-Loop):**
- `SHADOW_HEIGHT_M` je Instanz: `castsShadow = recipe.heightM · scale > SHADOW_HEIGHT_M`
  (Leitfaden §7.2: Schatten nur > 0,7 m; Skalierungs-Jitter zählt).
- Triangle-Load-Cap je Chunk: neues exportiertes `PROP_TRIANGLE_BUDGET_PER_CHUNK = 10 000`,
  hergeleitet aus Leitfaden §11 (≤ 250 000 sichtbare Dreiecke) ÷ ~12 sichtbare Chunks ÷
  Reserve 2 für den Schattenpass. Deterministische Durchführung wie die Instanz-Caps
  (Scan-Reihenfolge gewinnt). Echte Sets bleiben unberührt (Ist max. 7 520 < 10 000,
  Worst-Case unter Cap-Rezepten ≈ 11 640 → Cap schneidet nur Extremfälle).
- `TEXEL_DENSITY` + Budget-Konstanten aus `prop-set.ts` werden importiert bzw. re-exportiert
  (SSOT für die Render-Seite); `PropInstance` bekommt optionales `castsShadow?`
  (breaking-frei für `src/worldgen/preview/**` — fremder Claim, keine Änderung dort nötig).

## K2 — props.ts an Rezepte anbinden (#16208)

- Import (Werte, nicht nur Typen) aus `assets/world/prop-set.ts`: `MAX_PROP_TRIANGLES`,
  `MAX_TREE_TRIANGLES`, `SHADOW_HEIGHT_M`, `TEXEL_DENSITY`; Re-Export als Platzierungs-SSOT.
- Neu: je Instanz `castsShadow = heightM · scale > SHADOW_HEIGHT_M` (optional im Interface,
  `src/worldgen/preview/**` bleibt unverändert/breaking-frei — fremder Claim respektiert).
- Neu: `PROP_TRIANGLE_BUDGET_PER_CHUNK = 10 000` (Herkunft s. K1) — Instanz wird nur
  akzeptiert, wenn der Chunk-Dreiecksload das Budget nicht überschreitet; deterministisch
  (Scan-Reihenfolge), analog zu `PROP_DENSITY_CAP_FAKTOR`/`MAX_PROPS_PER_CHUNK`.
- Kein Wert wurde von Hand im Loop gedreht: Budget 10 000 ist als feste Herleitung
  (250k ÷ 12 sichtbare Chunks ÷ 2 Schattenpass) dokumentiert; K1-Messung belegt, dass echte
  Sets (max. 7 520) darunter liegen.
- Beleg: `npx tsc --noEmit` rc=0; `npx vitest run src/worldgen/props.test.ts
  src/worldgen/terrain.test.ts` → 22/22 grün (bestehende Dichte-/Cap-Erwartungen erfüllt);
  `git status src/worldgen/preview assets/recipes` → leer (fremde Claims unberührt).
- Review-Fix (reviewer-FAIL Befund 1, berechtigt): `triLoad` lag innerhalb der Rezept-
  Schleife → Budget wirkte je Rezept statt je Chunk. Fix: Zähler über alle Rezepte des
  Chunks (eine Zeile, deterministisch unverändert); Regression in K3-Test ergänzt
  (zwei Baum-Rezepte à MAX_TREE_TRIANGLES → zweites Rezept erhält kein Budget mehr,
  Σ ≤ 10 000).

## K3 — tests/worldgen-props-v2.test.ts (#16209)

Neu (Datei war nicht vorhanden), 7 Fälle:
1. Rezept-Regeln: Dreiecksbudget ≤ MAX_PROP_TRIANGLES/≤ MAX_TREE_TRIANGLES,
   `castsShadow ⇔ heightM > SHADOW_HEIGHT_M`, `texelDensity === TEXEL_DENSITY` (je Typ, beide Sets).
2. gleicher Seed → byteidentische Liste: **2 Seeds (4242, 9001) × je 2 Läufe × beide Sets**
   (zwei unabhängige `generateChunks`-Aufrufe + Wiederholunglauf, JSON.stringify-Vergleich).
3. Dichte-Caps: Rezept-Cap `ceil(density·1.5)` und Gesamt-Cap 128 werden nie überschritten
   (2 Seeds × 9 Chunks × beide Sets).
4. Triangle-Budget: Σ `triangleBudget` je Chunk ≤ PROP_TRIANGLE_BUDGET_PER_CHUNK;
   pathologisches Rezept (Dichte 4000 × 1500 Dreiecke) → Cap bindet hart
   (Akzeptanz bis dicht am Budget, kein Zufalls-Leerlauf); **Regression nach Reviewer-Fix:**
   zwei Baum-Rezepte à MAX_TREE_TRIANGLES im selben Chunk → Chunk-weite Σ bleibt ≤ Cap,
   das zweite Rezept erhält kein Budget mehr (früherer Bug: Budget galt je Rezept).
5. Wasser-Ausschluss: nur-Wasser-Maske → leere Liste; gemischt → nie auf Nicht-begehbar.
6. castsShadow je Instanz: `heightM · scale > SHADOW_HEIGHT_M` exakt reproduziert; beide
   Grenzseiten (true und false) kommen in echten Sets vor.
7. Randkonsistenz: Σ placePropsForChunk == placeProps; jeder Prop in genau einem Chunk
   (lokale Koordinaten 0..31, inkl. negative Chunk-Grenzen −2..0); stabile Totalordnung.

**Determinismus-Beleg (Karte 2, 2 Seeds × je 2 Läufe):** byte-identisch (JSON-Vergleich)
für moor und ruins bei Seed 4242 und Seed 9001 — im Testfall 2 hart gepinnt.

## Abnahme (Lane-Ende)

- `npx vitest run tests/worldgen-props-v2.test.ts` → **7/7 grün**.
- `npx tsc --noEmit` → rc=0; `npm run build` → rc=0 (vite built in 423 ms).
- Gesamtsuite `npx vitest run` → 2903/2904; einziger Fail `sim-parity-guard`
  (Playwright-Live-Lauf, bekannt flaky — Vorgänger-Lane-Doku m11-worldgen-prop-determinism):
  isoliert **1/1 grün**; `scripts/m11-sim-parity.mjs` importiert kein worldgen/props
  (grep-Leerlauf) → kein Determinismus-Bezug.
- `scripts/terrain-coverage.mjs` ist ein Library-Modul (nur Exporte, rc=0); PASS über
  `tests/terrain-coverage.test.ts` in der Gesamtsuite (enthalten, grün).
- Kontrolleure: reviewer + test-auditor.
  - test-auditor: **PASS** (7/7 grün, keine Tautologien/skip/only, tsc rc=0; Hinweis zur
    Totalordnungs-Assertion war kein FAIL, durch Sortierung in props.ts kompensiert).
  - reviewer: zunächst **FAIL** (Befund 1: Triangle-Budget wirkte je Rezept statt je Chunk —
    berechtigt), daneben Belege für Claims/CastsShadow/Determinismus ok; Fix siehe K2
    (e3925550) + Regression im Testfall 4; Redundanz (MAX_TREE_TRIANGLES subsumiert) und
    Nit (`?? 0` → strenge `toBeDefined`-Suche) umgesetzt. Nachfix: 20/20 grün
    (worldgen-props-v2 + props.test.ts), tsc rc=0.
- Ein Commit je Karte: #16207 (86c84c46), #16208 (74e3567d + Review-Fix e3925550),
  #16209 (ef49f75c + dieser Commit).
