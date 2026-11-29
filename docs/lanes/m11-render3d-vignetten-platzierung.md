# Lane m11-render3d-vignetten-platzierung (Karte 7, Zielbild-Umsetzung F7)

Ziel: Requisiten in **Vignetten** gruppieren (Ruinen-Ecke, Totholz-Gruppe,
Teich+Pilze, Kapelle selten), freie Mitte um den Spawn (Kampffläche),
Dichte-Gradient nach außen — in der WORLDGEN-Ebene (`src/worldgen/props.ts`).
Vorlage: `Wissen/Zielbild-Umsetzung.md` F7/Teil 2 „Komposition“.
Karten: #19569 (K1), #19570 (K2), #19571 (K3), #19572 (K4).

**Area-Regeln:** Kein Edit an `src/render3d/props.ts` / `propsGltf.ts` (Claim
m11-render3d-props-nacht-tint), `assets/world/*`, `src/worldgen/props.test.ts`,
GAME.md. Belege nach `~/games/.evidence/m11-render3d-vignetten-platzierung/`
(nicht in git, Regel 28.11).

## K1 — Ist-Analyse + Vorher-Feldprobe (#19569)

**Bestehende Platzierung (`src/worldgen/props.ts`, Stand nach m11-worldgen-props-v2):**
- `placePropsForChunk(chunk, seed, set)`: jittertes Gitter je Rezept
  (Zellgröße = max(minSpacing, √(1024/dichte)), Jitter ∈ [0.3,0.7]·Zelle),
  nur `CELL_WALKABLE` (`walkableAt`), deterministisch über `hash3` (Math.imul).
- Caps (hart, deterministisch): `PROP_DENSITY_CAP_FAKTOR = 1.5` je Rezept/Chunk,
  `MAX_PROPS_PER_CHUNK = 128`, `PROP_TRIANGLE_BUDGET_PER_CHUNK = 10 000`.
- SSOT-Reexport aus `assets/world/prop-set.ts`: MAX_PROP_TRIANGLES (1500),
  MAX_TREE_TRIANGLES (3000), SHADOW_HEIGHT_M (0.7), TEXEL_DENSITY (32).
- Ausgabe stabil sortiert (`comparePropInstances`) → gleicher Seed ⇒ byte-identisch.
- Typen-SSOT: Rezept-IDs in `assets/world/moor-set.ts` (moor_stone, moor_mushroom,
  moor_bush) und `ruins-set.ts` (ruin_wall, ruin_fence, ruin_grave, ruin_column,
  ruin_chapel_wall, ruin_statue, ruin_well, ruin_stairs, ruin_fallen_arch) —
  Vignetten referenzieren NUR diese IDs (kein neues Rezept → keine
  GLB-Bindung nötig → kein Edit an render3d).

**Konsum-Datenfluss (bestehend, unverändert):** `src/render3d/propsGltf.ts`
importiert `placeProps` aus `../worldgen/props` und ruft
`placeProps(FIELD, PROP_WORLDGEN_SEED, MOOR_SET|RUINS_SET)` ohne Optionen.
Spawn = `worldfield.findWalkableAnchor()` ≈ Feldmitte (48,48) → Vignetten mit
Default-Spawn „Feldmitte“ fließen automatisch in den Renderer, **kein
Konsum-Edit nötig** (kein Fremd-Claim angerührt).

**Vorher-Feldprobe (Seed 1234, Feld 3×3 Chunks = 96×96 m, `--mode before`):**

| Set | Instanzen | Ø Dichte ring10–20 | ring30–40 | Prop im Radius 0–10 m |
|---|---|---|---|---|
| moor | 247 | s. JSON | s. JSON | ja (Streuung bis an den Spawn) |
| ruins | 171 | s. JSON | s. JSON | ja |

Belege: `~/games/.evidence/m11-render3d-vignetten-platzierung/k1-vorher.json`
+ `k1-planview-before.png` (Planview: Spawn-Kreuz Mitte, orange Streu-Props
gleichmäßig bis in die Kampffläche — genau die Ist-Lücke: keine Rahmung).
Probe: `node scripts/m11-vignetten-probe.mjs --mode before` → rc=0.
(Hinweis: Briefing-K1 sagte „JSON/PNG committen“; gültige Regel 28.11 sagt
Belege nach `.evidence/`, NUR Abnahme-Bilder nach `shots/abnahme/` — Zahlen
stehen hier in der Doku, Artefakte in `.evidence/`.)

## K2 — Vignetten-Rezepte (#19570) — UMGESETZT (Commit 91f14afa)

Umsetzung wie geplant, mit drei umsetzungsbedingten Präzisierungen:
- **Vignetten-Priorität:** Vignetten-Member werden pro Chunk ZUERST platziert
  (visuelle Anker), die Streuung erhält das Rest-Dreiecksbudget und Rezept-Caps
  netto der Vignetten-Member. Grund (Debug seed 1, chunk (2,1)): bei Streuung-
  zuerst war der Chunk-Dreiecksload (18 Instanzen ≈ 10k) am Cap → ALLE
  Kapellen-Member wurden verdrängt, die Kapelle erschien nie. So bleiben die
  Caps hart: MAX_PROPS_PER_CHUNK je Chunk, ceil(density·1.5) je Typ/Chunk
  (Streuung + Vignetten zusammen), PROP_TRIANGLE_BUDGET_PER_CHUNK.
- **Freie Mitte gilt auch für Member:** Site ≥ BAND_INNER (12 m), aber Member-
  Jitter kann ~3,6 m Richtung Spawn gehen → Member-Positionen werden zusätzlich
  gegen `freeRadiusM` geprüft (hart garantierter Sperrkreis).
- **Kapelle zuerst in der Rezeptliste:** eine Vignette pro Site (Scan-Reihen-
  folge); da die Kapelle nur ihre eine globale Site (k0 aus dem Seed) trifft,
  darf die Ruinen-Ecke sie nicht „fressen“.
- Scatter prüft zusätzlich Mindestabstand gegen Vignetten-Member desselben Typs
  (byType); im Legacy-Pfad feuert der Check nie (Gitter garantiert ≥ 0.6·cell ≥
  0.55·minSpacing) → Legacy-Ausgabe bleibt byte-identisch.

Neue Exporte: `VIGNETTE_FREE_M` (10), `VIGNETTE_BAND_INNER_M` (12),
`VIGNETTE_BAND_OUTER_M` (40), `VIGNETTE_SCATTER_INNER` (0.6),
`VIGNETTE_SCATTER_EDGE` (1.6), `VIGNETTE_SITE_GRID_M` (8),
`VignetteRecipe`/`VignetteMember`, `VIGNETTES_BY_SET`, `PlacementOptions`,
`PLACE_PROPS_LEGACY_DEFAULTS`; `PropInstance.vignette?`; `comparePropInstances`
mit Vignette-Tiebreaker (Totalordnung).

Probe (Seed 1234, `--mode both`): **pass:true** — freie Mitte 0 Props < 10 m
(vorher 12+7), Dichte pro begehbarer m² außen(30–40) > innen(10–20) für beide
Sets, Caps hart. Totale: moor 247→342 (+95, davon ~78 Vignetten-Member),
ruins 171→192. Belege: `.evidence/m11-render3d-vignetten-platzierung/k4-both.json`,
`k4-vorher-nachher-1234.png`.

**OFFEN (fremde Datei, angefordert):** `src/worldgen/props.test.ts` Test
„Platzierung pro Chunk und Feld sind konsistent (Summe = Feld)“ vergleicht die
Legacy-Chunk-Summe (234) mit dem Vignetten-Feld (222) — inhärent konfliktbehaftet,
denn der placeProps-Default MUSS Vignetten liefern (sonst sieht propsGltf.ts nie
Vignetten). Bedarf in `~/games/.dispatch/requests.md` (11:29Z) gemeldet;
Vignetten-Konsistenz wird in `tests/worldgen-props-vignetten.test.ts` gepinnt.
Alle übrigen 12 bestehenden worldgen-Props-Tests grün.

## K3 — Gepinnter Test (#19571) — UMGESETZT

`tests/worldgen-props-vignetten.test.ts` (9 Tests, alle grün):
1. gleicher Seed → byte-identische Platzierung (zwei unabhängige generateChunks)
2. freie Mitte: 0 Props < VIGNETTE_FREE_M um Spawn (Streuung UND Vignette)
3. Dichte-Gradient mit konkreter Zahl: Props pro begehbarer m² außen (30–40 m)
   > innen (10–20 m), begehbare Fläche aus der Maske gezählt
4. Vignetten-Band: Member d ≥ freie Mitte, d ≤ BAND_OUTER + Member-Streu-Radius
5. Caps hart: Chunk ≤ 128, Typ/Chunk ≤ ceil(d·1.5) (inkl. Member),
   Dreiecksload/Chunk ≤ 10 000
6. Legacy-Flag `PLACE_PROPS_LEGACY_DEFAULTS` = Streu-Pfad ohne Vignetten/Mitte/
   Gradient; Legacy-Chunk-Summe == Legacy-Feld; Vignetten-Default > Legacy-Count
7. Kapelle: feldweit höchstens eine (≤ 3 Member an einer Site), über 40 Seeds
   vorhanden aber selten
8. Abdeckung: alle 4 Vignetten-Typen über Seeds vorhanden
9. Member auf begehbaren Zellen, Placement-Jitter vorhanden

Ergebnis: `npx vitest run tests/worldgen-props-vignetten.test.ts` → 9/9 grün;
bestehende `src/worldgen/props.test.ts` → 12/13 grün (1 offener Fremd-Edit,
siehe K2 OFFEN).

## K4 — Probe + Nebeneinander (#19572)

`node scripts/m11-vignetten-probe.mjs --mode both` → rc=0, pass:true.
- Overlay je Seed: `~/games/.evidence/m11-render3d-vignetten-platzierung/k4-vorher-nachher-1234.png`
  (links Legacy-Streuung, rechts Vignetten mit türkisen Clustern + freier Mitte
  um das Spawn-Kreuz).
- Konsum-Nachweis (im JSON `consumption`): propsGltf.ts importiert placeProps
  aus ../worldgen/props und ruft `placeProps(FIELD, PROP_WORLDGEN_SEED, …)`
  ohne Optionen → Vignetten fließen über den bestehenden Datenfluss. KEIN Edit
  an src/render3d/props.ts / propsGltf.ts — die Lane kam ohne Konsum-Edit aus
  (Default-Optionen in placeProps), kein Dispatch-Bedarf für render3d-Dateien.
- art-director-Ersturteil zum Nebeneinander-Bild → Abschnitt unten.

### art-director-Ersturteil (K4, 2026-11-29) — PASS, 4/5

Beleg: Overlay 4x nearest (rechts/NACHHER) + Mittelzoom 6x, dazu `k4-both.json`.
1. **Freie Mitte:** ja — leerer Bereich ~10–12 m um das Spawn-Kreuz; nächste Props
   bei ~45–50 px Abstand; JSON `freeMiddle_count0to10 = 0` beider Sets (vorher 12/7).
2. **Rahmung/Cluster:** türkise Vignetten-Member (103 moor + 75 ruins) bilden klar
   abgegrenzte Gruppen von ~5–12 Props (oben links/Mitte/rechts, zwei rechts Mitte,
   drei unten, zwei an der Wasserkante); Gradient belegt (Ring 30–40 m: 0,0675/m²
   vs. Ring 10–20 m: 0,0412/m²). Abzug: Cluster teils noch im Mittelfeld statt
   konsequent randbildend, orange Basistreuung bleibt daneben sichtbar → „nur
   moderat gerahmt“.
3. **Vergleich links/rechts:** deutlich und zielführend (uniforme Streuung bis an
   den Spawn vs. Cluster + freie Mitte).
4. **Brüche:** keine — keine Dots im Wasser, keine Löcher außerhalb der Mitte.

**Urteil: PASS, 4/5** (Ziel ≥3/5 Ersturteil erfüllt). Abzugsgründe: (a) Rahmungs-
wirkung durch weiterhin gleichmäßig verteilte Streu-Props abgeschwächt; (b) Dot-
Planview belegt die Vignetten-Identität (Ruinen-Ecke, Totholz, Teich+Pilze,
Kapelle) nicht — das zeigt die finale Zielbild-Abnahme am 3D-/ZIELBILD-Vergleich.

## K4-Abschluss

- Probe `node scripts/m11-vignetten-probe.mjs --mode both` → rc=0, pass:true.
- Kontrolleure: art-director PASS 4/5 (oben); reviewer PASS (K1–K3, s. Board-Notiz).
- tsc --noEmit rc=0; `tests/worldgen-props-vignetten.test.ts` 9/9 grün.
- Offen bleibt NUR der gemeldete Fremd-Edit `src/worldgen/props.test.ts`
  (requests.md 2026-11-29T11:29:07Z, Legacy-vs-Vignetten-Vergleich) — kein
  Lane-Deliverable, Test-Pin der Vignetten-Konsistenz liegt in K3.

## Lane-Abschluss (2026-11-29)

4 Karten (#19569–#19572) umgesetzt, je ein Commit mit `M6-m11-render3d-vignetten-
platzierung:`-Präfix. Deliverables: Vignetten-Rezepte in `src/worldgen/props.ts`
(4 Typen, freie Mitte 10 m, Band 12–40 m, Gradient 0,6→1,6, Caps hart, Legacy-Pfad
byte-identisch), gepinnter Test `tests/worldgen-props-vignetten.test.ts` (9 Fälle),
Probe `scripts/m11-vignetten-probe.mjs` (Vorher/Nachher, Konsum-Nachweis über
placeProps-Default — kein Edit an render3d). Kennzahlen Seed 1234: freie Mitte
12+7 → 0 Props < 10 m; Dichte außen > innen (0,0675 vs. 0,0412 /m²); Totale moor
247→342, ruins 171→192; Caps MAX_PROPS_PER_CHUNK/Typ-Cap/Tri-Budget unverändert
hart. Belege in `~/games/.evidence/m11-render3d-vignetten-platzierung/`.
Offener Fremd-Bedarf: 2-Zeilen-Edit `src/worldgen/props.test.ts` (requests.md).
