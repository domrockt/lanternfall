# Lane m11-render3d-groundtex-chunkvariant

Ziel: K3-Wiring der Lane m11-worldgen-groundtex-feinschliff auf `src/render3d/terrain.ts`
umsetzen — `groundTileVariant(cx,cz,seed)` + `makeGroundTextureData(seed,debug,variant)`
je Chunk — damit 2+ Boden-Textur-Varianten die sichtbare Kachel-Wiederholung des
128-m-Feldes mindern. Quelle: Bedarfsmeldung requests.md 2026-11-30.

**Echte Code-Abhängigkeit:** Die Exporte `groundTileVariant` /
`makeGroundTextureData(seed, debug?, variant?)` entstehen in der Lane
m11-worldgen-groundtex-feinschliff (Branch komplett, `.lane-done` 191d24fd) und
kommen mit deren Merge auf main. K1 (Vorher-Probe) läuft auf main OHNE die
Exporte (Negativ-Fall = exakt der Vorher-Zustand); K2–K4 nach dem Merge.

**ERHALT-Pflicht** (Muster Wiring b5e701a7): UV-Skala /4 und Biom-Tints
(`BIOME_TINTS`) bytegleich; `src/worldgen/groundtex.ts` wird NICHT angefasst
(Vorgänger-/Kontrast-Pool-Kette). Nur `terrain.ts` wired um.

Board-Karten: #23157 (K1), #23158 (K2), #23159 (K3), #23160 (K4).

## Instrument

`scripts/m11-groundtex-chunkvariant-probe.mjs` — misst Kachel-Wiederholung und
Naht direkt auf den Textur-Daten (keine flock-Sperre, Standbild; Muster
m11-groundtex-feinschliff-probe: groundtex.ts per `transformWithOxc` transpilieren,
rein lesend ausführen). Das Skript erkennt selbst, ob `groundTileVariant`
vorhanden ist (`variantSupport: true/false`) — dadurch liefert derselbe Code die
Vorher-Messung (main, alle Chunks Variante 0) und die Nachher-Messung (post-Merge).

- **Komposit:** 4×4-Chunks (128-m-Feld), je Chunk ein 512-px-Kachelblock
  (16 px/m schematisch, identische Konvention zur feinschliff-Probe).
- **Wiederholung:** mittlerer Paar-Diff über ALLE Chunk-Paare des 4×4-Feldes
  (120 Paare, gleiche lokale Position, mittlere |Luma-Diff|) + mittlere
  Pearson-Korrelation + benachbarte Paare (rechts/unten).
- **Naht:** mittlere |Luma-Diff| über alle internen Chunk-Grenzspalten/-zeilen
  des Komposits gegen Kontroll-Diff im Kachel-Inneren (gleiche Relativlage,
  Muster feinschliff K3).
- **Erhalt-Pins:** Neutralität (maxChannelDev), Makro-Spread (16-px-Blöcke),
  Kachelbarkeit der Basis-Kachel, Determinismus (zwei Läufe gleicher Seed).
- **Variante-0-Bytegleichheit** (nur post-Merge): `makeGroundTextureData(seed,
  undefined, 0)` vs. `makeGroundTextureData(seed)` — Differenz-Pixelanzahl.
- `--shots`: Kontaktbogen weit/nahe (TerrainRing) über vite + Playwright,
  nach `shots/abnahme/m11-groundtex-chunkvariant-*.png`.

## Akzeptanzgrenzen — VOR der ersten Messung fixiert (2026-11-30)

Quelle der Schwellen: gemessene Werte der feinschliff-Lane (Paar-Diff der
Varianten 21,91; Komposit-Naht 23,9 <= 2× Kontrolle 13,72 + 4). Eigene
Messungen laufen erst, NACHDEM diese Tabelle committed ist.

| # | Kriterium | Vorher (main) | Grenze Nachher |
|---|---|---|---|
| G1 | Wiederholung: mittlerer Paar-Diff über alle 120 Chunk-Paare | 0 (exakte Wiederholung, Negativ-Check) | **>= 5** |
| G2 | Naht: seamCol/seamRow <= 2 × Kontroll-Diff + 4 | erfüllt (keine Varianten-Grenze) | **erfüllt** (Naht <= Kontrolle-Regel wie feinschliff K3) |
| G3 | Variante 0 bytegleich zur Basis | — | **Differenz-Pixel = 0** |
| G4 | Varianten im 4×4-Feld | 1 | **>= 2**, Zuteilung deterministisch je Seed (zwei Probe-Läufe identisch) |
| G5 | Korrelation (mittlere Pearson über Chunk-Paare) | 1,0 | **< 1,0** (nur Indikator, Gate bleibt G1) |

Negativ-Check (K3-Test): dieselbe Metrik ohne Varianten (Variante 0 überall)
reproduziert den Vorher-Wert (Paar-Diff 0, Korrelation 1,0).

**Auswertung bindend nach höchstens einer Wiederholung** (kein Grenzen-Schieben
nach der Messung — Tempo-Regeln 27.11.).

## K1 — Vorher-Probe (main, ohne Varianten)

- Beleg: `~/games/.evidence/m11-render3d-groundtex-chunkvariant/vorher.json`
- Ergebnis (2026-11-30, main HEAD 5f927e70, `variantSupport: false` = Negativ-Fall):
  Wiederholung meanPairDiff = **0** über alle 120 Chunk-Paare (exakte Wiederholung),
  Pearson = **1,0**, benachbarte Paare 0/0; Naht 17,05 <= Kontrolle 13,8 → Grenze
  31,61 (ok); Neutralität 0, Kachelbarkeit ok, Determinismus 0 Differenz-Pixel.
  Vorher-Zustand damit reproduziert und als Baseline fixiert.

## K2 — Wiring (post-Merge)

- `terrain.ts`: Boden-Textur je Chunk-Variante (`groundTileVariant(cx,cz,WORLD_SEED)`),
  Variante 0 bytegleich, Makro-Felder bleiben geteilt (Naht-Kontinuität).
- Ergebnis (Commit adb6a3b8): TerrainRing baut `GROUND_TILE_VARIANTS` Materialien
  (Toon-Pipeline unverändert), `buildChunk` wählt die Variante je Chunk-Position
  und pinnt sie an `mesh.userData.groundVariant`; `setDebugBasic` ersetzt je
  Variante. **ERHALT:** UV-Zeile `(...)/4` bytegleich, `BIOME_TINTS` bytegleich
  (Palette-Pins grün), `groundtex.ts` nur 1:1 aus der feinschliff-Lane
  übernommen (Supervisor-Checkpoint 6ce9b817; bytegleich zu ce1c04f9,
  diff-verifiziert — kein eigener Eingriff). Fremd-Pins der wiring-/struktur-
  Tests bleiben OHNE Edit an den Testdateien erhalten: Import-Zeile bewusst
  getrennt + Variante 0 läuft über den gepinnten 1-Arg-Aufruf
  `makeGroundTextureData(WORLD_SEED)`.
- `npx tsc --noEmit`: fehlerfrei. feinschliff-Merge inzwischen auf main
  (`groundTileVariant` 2 Treffer in main:groundtex.ts).

## K3 — Test-Pins (post-Merge)

- `tests/render3d-groundtex-chunkvariant.test.ts`: Varianten-Verteilung
  deterministisch je Seed, Variante-0-Bytegleichheit, Naht im Band, Negativ-Check.
- Ergebnis (Commit adb6a3b8): **10/10 grün**; Fremd-Suiten gegen geleert:
  wiring 6/6, struktur 11/11, boden-detail 9/9 (36/36 gesamt),
  terrain-Suiten (m4b/coverage/filter) 23/23.
  Negativ-Check: alle Chunks Variante 0 → Paar-Diff 0, Pearson 1,0 =
  exakt der Vorher-Wert aus `vorher.json`.

## K4 — Nachher-Probe + Abnahme (post-Merge)

- Beleg: `~/games/.evidence/m11-render3d-groundtex-chunkvariant/nachher.json`,
  Kontaktbogen `shots/abnahme/m11-groundtex-chunkvariant-*.png`.
- Ergebnis (2026-11-30, Probe gegen echten feinschliff-Merge auf main, Seed 1234,
  `variantSupport: true`):

| Metrik | Vorher (main, 1 Variante) | Nachher | Grenze (fixiert) |
|---|---|---|---|
| Wiederholung: meanPairDiff (120 Chunk-Paare) | 0 | **10,04** | >= 5 ✓ |
| … gleiche Variante / verschiedene | 0 | 0 / **21,91** | (Paar-Diff wie feinschliff) |
| Pearson-Korrelation | 1,0 | **0,8413** | < 1,0 ✓ |
| benachbarte Paare rechts/unten | 0/0 | 10,96 / 7,30 | (Indikator) |
| Naht: seamMittel vs. Kontrolle | 17,05 / 13,8 | **18,25 / 14,09** | <= 2×K+4 = 32,17 ✓ |
| Variante 0 bytegleich | — | **0 Differenz-Pixel** | = 0 ✓ |
| Varianten im 4×4-Feld | 1 | **2** (5/11 Verteilung) | >= 2 ✓ |
| Renderer | — | ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S)), 0 JS-Fehler | kein SwiftShader ✓ |

**ABNAHME: Kachel-Wiederholung messbar gesenkt (0 → 10,04 meanPairDiff,
Korrelation 1,0 → 0,84), Naht <= Kontrolle-Grenze, Tests grün.**

- AD-Urteil: **PASS — Note 4** (art-director-Subagent, Kontaktbogen weit/nahe):
  1. Wiederholung gemindert: nahe großflächig unregelmäßiges Makro ohne
     lesbares Kachel-Raster; Varianten-Mikro nur weiche Ton-Unterschiede im
     4x-Zoom, kein Schachbrett im Großbild.
  2. Naht frei: keine geraden Helligkeits-/Struktur-Sprünge an 32-m-Grenzen
     (weit wie nahe); Probe 18,25 <= 32,17 deckt sich mit dem Bild.
  3. Erhalt bestätigt: Makro-Felder/Risse lesbar, Stimmung unverändert.
  4. Beobachtung (nicht blockierend): weit-Zoom zeigt in Nass-Patches schwache
     blockige Ton-Blotches (vermutlich Varianten-Grenzen im feuchten Bereich) —
     beobachten, falls spätere Varianten kontrastreicher werden.
  5. Fremd-Lane-Vermerk: Laternen-Lichtkreis (nahe) wirkt klein/tight vs.
     ZIELBILD → an Licht-Lane gemeldet, hier nicht gewertet.
- Verlaufsnote: bis 01:52 lief ein paralleler Resume-Prozess („Versuch 3“)
  in diesem Worktree (Checkpoint 6ce9b817: feinschliff-Generator 1:1,
  Probe-`--shots`-Modus, erste Kontaktbögen, `nachher-vormerge.json`); seit
  01:56 inaktiv — K4 von dieser Session abgeschlossen (Nachher gegen echten
  Merge-Stand neu gemessen, identische Werte).

## Offene Punkte

- AD-Beobachtungspunkt (nicht blockierend): schwache blockige Ton-Blotches in
  Nass-Patches beim weit-Zoom — bei künftigen Varianten-Erweiterungen beachten.
- Laternen-Lichtkreis klein/tight vs. ZIELBILD → fremde Licht-Lane (gemeldet).
- Die Nachher-Messung nutzt die 4×4-Chunk-Metrik der Probe (Daten-Ebene);
  eine In-Game-Langkamera-Belegung bei Bewegung war nicht Teil des Auftrags.
