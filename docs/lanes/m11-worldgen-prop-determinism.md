# Lane m11-worldgen-prop-determinism (W1-Fortsetzung)

Ziel: deterministische Requisiten-Platzierung härten — gleicher Seed → byte-identische
Prop-Listen (Positionen/Tier/Variante), Dichte-Obergrenzen pro Chunk, keine Props auf
Wasser (begehbar-Maske respektieren). Karten: #16106 (K1 noise), #16107 (K2 props),
#16108 (K3 Tests). Dateien (Disponent): src/worldgen/props.ts, src/worldgen/noise.ts,
src/worldgen/props.test.ts (+ neu src/worldgen/noise.test.ts, unclaimed), docs/lanes/…, .lane-done.

## K1 — noise.ts Grenzfälle deterministisch (#16106)

- Befund (Probe, einmalig): `fbm(x, y, seed, 0)` und `fbm(..., -3)` lieferten **NaN**
  (norm = 0 → 0/0). Fix: `octaves` wird deterministisch auf `max(1, octaves|0)` geklemmt;
  bestehendes Verhalten für octaves ≥ 1 unverändert (terrain-Output bleibt bytegleich).
- Negativ-Koordinaten: hash2/valueNoise sind bereits deterministisch (Math.imul/floor),
  kein Sprung an x=0/y=0; jetzt per Tests gepinnt.
- Chunk-Grenzen: geteilte Kanten von generateChunk(-1,0)/(0,0)/(0,-1) sind bitidentisch
  (Höhenpuffer-Spalten/Zeilen), fbm stetig über die Kante y=32 — per Tests belegt.
- Neu: `src/worldgen/noise.test.ts` (4 Fälle: hash2 negativ/Int32-Grenzen, valueNoise
  Stetigkeit an der Null-Linie, fbm-NaN-Grenzfall, Kanten-Nahtlosigkeit).
- Beleg: `npx vitest run src/worldgen/noise.test.ts src/worldgen/terrain.test.ts` → 13 passed.

## K2 — props.ts Dichte-Cap + stabile Sortierung (#16107)

- Begehbar-Maske: unverändert respektiert (terrain.ts nur lesen — `CELL_WALKABLE`,
  `CHUNK_SIZE`, `ChunkTerrain` als Types; kein neuer Import, keine Schreibzugriffe).
- Dichte-Caps (neu, exportiert): `PROP_DENSITY_CAP_FAKTOR = 1.5` (je Rezept/Chunk,
  `max(1, ceil(density × FAKTOR))`) und `MAX_PROPS_PER_CHUNK = 128` (Gesamt-Performance-
  Budget pro Chunk). Echte Sets: Dichten 6–22 je Rezept → liegt typisch ~40–60/Chunk,
  Caps greifen nur bei pathologischen Sets (deterministisch: Scan-Reihenfolge gewinnt).
- Stabile Sortierung: `comparePropInstances` (totale Ordnung x → y → typeId → scale →
  rotDeg); `placePropsForChunk` und `placeProps` sortieren — Prop-Listen sind damit
  byte-identisch bei gleichem Seed, unabhängig von Scan-/Rezept-/Chunk-Reihenfolge.

## K3 — props.test.ts erweitern (#16108)

- 5 neue Assertions-Fälle in `src/worldgen/props.test.ts`:
  1. Same-Seed-Byte-Identität über zwei **unabhängige** `generateChunks`-Aufrufe (beide Sets).
  2. Stabile Sortierung (keine Abwärts-Kante im Komparator) + jeder Prop liegt in genau
     einem Chunk (lokale Koordinaten 0..31, Chunk einmalig im Feld).
  3. Wasser-Ausschluss mit synthetischen Chunks (kein terrain nötig): nur-Wasser-Maske →
     leere Liste; nur-begehbar → alle Instanzen auf CELL_WALKABLE.
  4. Dichte-Caps: pathologisches Set (Dichte 4000, 16 384 Kandidaten) → exakt
     `MAX_PROPS_PER_CHUNK`; echte Sets: Rezept-Cap und Gesamt-Cap nie überschritten.
  5. Negativer Chunkbereich (-3,-3): deterministisch, begehbar, im Chunk.
- Fix während K3: `placeProps` sortiert jetzt auch feldweit (Chunk-Grenzen).
- Beleg: worldgen-Tests 31/31 grün; `npm run build` grün; Full-`npm test` 2872/2873 —
  der eine Fail (sim-parity-guard) ist **ENVOENT/Flaky** (Playwright-Live-Lauf unter
  269 Parallel-Workern) und läuft isoliert MIT diesen Änderungen grün (2× belegt:
  stash-Run und Rerun). Kein Determinismus-Bezug (Skript importiert kein worldgen).

## Abnahme (Kontrolleure)

- **test-auditor: PASS** — worldgen 31/31 grün, `tsc --noEmit` rc=0, keine skip/only;
  alle Abnahmekriterien per Test belegt (Same-Seed-Byte-Identität über unabhängige
  generateChunks-Aufrufe, Prop in genau einem Chunk, Wasser-Ausschluss, hartes
  MAX_PROPS_PER_CHUNK=128 bei pathologischem Set, Rezept-Cap nie überschritten).
- **reviewer: PASS** — fbm-Clamp lässt octaves ≥ 1 unverändert; Komparator total/
  antisymmetrisch/transitiv, NaN/−0 nicht erreichbar; Caps schneiden nur späte
  Gitterzellen, Mindestabstand konstruktiv erhalten; terrain.ts diff leer (nur lesen);
  kein three/phaser in src/worldgen; reine Funktionen.
- Nit (nicht blockierend, dokumentiert): `octaves | 0` ändert Verhalten für *fraktionale*
  octaves (2.5 → 2 statt 3 Iterationen). Kein Aufrufer nutzt fraktionale Werte
  (terrain.ts: 2 und 3); Entscheidung: Verhalten so belassen, API-Fall dokumentiert.

## Ergebnis

- Gleicher Seed ⇒ byte-identische Prop-Listen (Positionen/Scale/Rotation, stabile
  Sortierung), Dichte-Caps pro Chunk hart begrenzt, kein Prop auf Wasser/nicht-begehbar.
- 3 Commits: cf8cd188 (#16106), 9617f3f3 (#16107), 28b86178 (#16108). Lane abgeschlossen.


