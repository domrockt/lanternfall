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

## K2 — Vignetten-Rezepte (#19570) — Plan

- 4 Vignetten-Typen je Set (nur bestehende TypeIds):
  - **ruins/ruinen_ecke:** ruin_wall ×2–3 + ruin_column ×1–2 + ruin_grave ×2–4 (chance ~0.3)
  - **ruins/kapelle:** ruin_chapel_wall + ruin_statue + ruin_well (max 1 pro Feld —
    globaler Site-Index k0 aus dem Seed, „seltener Orientierungspunkt“)
  - **moor/totholz:** moor_bush ×3–5 + moor_stone ×1–2 (Totholz-Gruppe aus bestehenden
    Rezepten; ein echtes „Baum-Totholz“-Rezept würde `assets/world/moor-set.ts` +
    GLB-Bindung brauchen = Fremd-Datei, als offener Punkt gemeldet)
  - **moor/teich_pilze:** moor_mushroom ×6–10, nur an Teichufern (Wasser ≤ 2 m)
- Site-Raster 8 m (Zellen teilen nie Chunk-Grenzen → Member je Site liegen in
  genau einem Chunk), Band [12, 40] m um Spawn, Site begehbar.
- Freie Mitte: kein Prop < 10 m um Spawn (`VIGNETTE_FREE_M`).
- Dichte-Gradient: Streu-Akzeptanz ×0.6 innen → ×1.6 außen (`VIGNETTE_SCATTER_EDGE`).
- Caps unangetastet: `MAX_PROPS_PER_CHUNK`, `PROP_DENSITY_CAP_FAKTOR`,
  `PROP_TRIANGLE_BUDGET_PER_CHUNK` gelten weiter hart (inkl. Vignetten-Membern).
- Determinismus: nur `hash3`/`hashStr` + Site-Scan in fester Ordnung +
  `comparePropInstances` am Ende.
- Abstands-Garantie: Member-Radius ≤ min(spreadM, 4 − 0.28·minSpacing) →
  cross-Site/cross-Chunk gleicher Typ nie < 0.55·minSpacing (Rezept-Zellgrößen
  √(1024/d) ≫ minSpacing, Einrückung 0.3·Zelle); plus lokale Prüfung im Chunk.
- `placeProps(field, seed, set, opts?)`: Default = Vignetten AN (Konsum unverändert),
  `opts = { vignettes:false, freeRadiusM:0, scatterGradient:false }` = exakter
  Legacy-Pfad (Vorher-Probe/A/B). `placePropsForChunk` ohne opts = Legacy →
  bestehende Tests bleiben grün.

## K3 — Gepinnter Test (#19571)

`tests/worldgen-props-vignetten.test.ts`: Same-Seed-Identität; Mitte prop-frei;
Dichte außen > innen (Zahl); Caps; Legacy-Flag = identisch zum Verhalten ohne
Vignetten; bestehende Tests grün.

## K4 — Probe + Nebeneinander (#19572)

`--mode both` → Overlay je Seed; Konsum-Nachweis im JSON; art-director-Ersturteil
zum Nebeneinander-Bild (gerahmte Lichtung, freie Mitte) → hier dokumentiert.
