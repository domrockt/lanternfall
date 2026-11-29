# Lane m11-render3d-ground-detail

**Bedarf** (art-director Runde 1, m11-render3d-night-exposure, 2026-11-29T04:00Z, requests.md):
Teil „Boden-Strukturvariation + 2-3 Requisiten-/Detail-Typen im Nahbereich“ — der
game-Nah-Shot wirkt flächig-eintönig; die Detail-Streuung (src/render3d/details.ts,
Instanzen aus assets/world/detail-set.ts, Sprites aus src/worldgen/preview/textures.ts)
soll im Nahbereich sichtbare Boden-Struktur zeigen.

**Karten:** #17180 K1 Probe/Vorher · #17181 K2 neue Typen + Clustering · #17182 K3
details.ts-Verdrahtung · #17183 K4 Test · #17184 K5 Abnahme/Doku.

## K1 — Probe-Skript + Vorher-Belege (#17180, Commit d3d602ec)

- `scripts/m11-render3d-detail-probe.mjs` (NEU, Muster `m11-render3d-terrain-probe.mjs`):
  rendert Stufe A (640×360 @ 32 Texel/m) mit game- (dist 14) und closeup-Kamera (dist 7.5),
  schreibt PNG + JSON. Instanzzahl je Detail-Typ wird **deterministisch in Node** über
  dieselbe Platzierungslogik wie die Szene berechnet (`generateChunks(0,0,3,3,1234)` +
  `placeDetails`, via Rolldown-Bundle aus `src/worldgen/terrain` + `assets/world/detail-set`
  — beide drei-frei, `three` wird nicht gebündelt).
- Lauf unter Mess-Sperre: `flock /home/ai/games/.lf-perf.lock node scripts/m11-render3d-detail-probe.mjs --label before|after`
- **Vorher** (Belege `~/games/.evidence/m11-render3d-ground-detail/`): `detail-before.json`
  (Renderer `Mesa Intel(R) Graphics (RPL-S)`, gültig, pass), `detail-before-{game,nah}.png`
  + 2x-nearest-Vergrößerungen. 4812 Instanzen in 3 Typen: tuft 2569 / pebble 1488 / leaf 755.
  Sichtbefund: hellgrüne Gleichfläche, Büschel/Kiesel kaum ablesbar.

## K2 — Neue Detail-Typen + Cluster-Variation (#17181, Commit e2887ece)

- 3 neue Rezepte in `MOOR_DETAILS` (assets/world/detail-set.ts), Moor-Palette (nur PAL-Farben):
  - `detail_clod` Lehmklumpen — flat, 0.45×0.28 m, Dichte 130/Chunk, emberBrown-Basis +
    emberOrange-Bruchkante + emberShadow-Schattenfuß (Korrektur aus K5-Sicht: emberShadow-Basis
    las auf hellem Grün als „schwarzes Loch“).
  - `detail_mushlight` Pilzlichter — upright, 0.22×0.38 m, Dichte 22/Chunk, crimson-Hut mit
    boneLight-Punkten, Glüh-Spitze (lantern/lanternWhite/glow — Licht-Ausnahme der Palette-Regel).
  - `detail_bone` Knochen-Reste — flat, 0.4×0.13 m, Dichte 48/Chunk, bone/boneLight + nightSlate-Schattenkante.
- **Cluster-/Dichte-Variation** statt Gleichverteilung in `placeDetailsForChunk`: grobes
  Cluster-Zellraster (≈ 3× Gitterzelle) moduliert die Akzeptanz-Wahrscheinlichkeit je
  Gitterzelle — 15 % Kahle Stellen (Gewicht 0), dichte Flecken bis ~1.95×, Mittel ≈ 0.9.
  Deterministisch über `hash3` (Seed ⊕ Rezept-ID); Gitterzellen bleiben disjunkt
  → Mindestabstand-Test bleibt grün.
- Atlas 5 → 8 Sprites (textures.ts: `paintClod`, `paintMushlight`, `paintBone`, SPRITE_COUNT=8).

## K3 — details.ts-Verdrahtung (#17182, Commit 4fd8bbea)

- Neue Typen laufen über `placeDetails(FIELD, 1234, MOOR_DETAILS)` automatisch
  (Rezept→Sprite→sizeM), Wind-Schwanken und Distanz-Ausblendung unverändert.
- Fix: Detail-Shader-UV-Denominator war hardcodiert `/ 5.0` — gekoppelt an
  `SPRITE_COUNT` (sonst falsche Atlas-UVs ab Sprite 5).

## Fremd-Datei-Berührung (Disponent-Bitte beim Merge)

- `src/worldgen/preview/preview.ts` (2 Zeilen, unclaimed): UV-Denominator im 2D-Preview-Shader
  ebenfalls `float(5)` → `float(${SPRITE_COUNT})` — nötig, weil die Atlas-Breite mit
  SPRITE_COUNT wächst; ohne Fix würde nur das Dev-Preview (preview.html) falsch samplen.
  Spielcode nutzt preview.ts nicht (details.ts importiert nur textures.ts).
- „Sichtbare Lichtquelle am Spieler“ bewusst NICHT angefasst (lights.ts, wartender Job
  m11-render3d-scene-abnahme); Prop-Ebene (props.ts) nicht doppelt gebaut.

## K4 — Test (#17183, Commit 9f650c94)

`tests/render3d-ground-detail.test.ts`, 8 Tests grün:
gleicher Seed → identische Listen (auch mit Clustering) · alle Rezept-IDs registriert +
Sprite-Indizes < SPRITE_COUNT · Mindestanzahl je Typ (tuft 2000 / pebble 800 / leaf 400 /
clod 300 / mushlight 80 / bone 150 auf 3×3) · upright/flat-Flags · Cluster-Variation
(max/min belegter 8-m-Zellen > 3, ≥ 10 % kahle Zellen) · anderer Seed → andere Platzierung ·
Mindestabstand > 0.15 m auch im Cluster · nur begehbare Zellen.

## K5 — Abnahme (#17184, Commit d061c497 + Runden)

- **After** (Belege `~/games/.evidence/m11-render3d-ground-detail/`): `detail-after.json`
  (Renderer Mesa Intel RPL-S, pass, keine JS-Fehler), `detail-after-{game,nah}.png` + 2x.
  R2-Stand: 4630 Instanzen in 6 Typen: tuft 2030 / pebble 1170 / leaf 535 / clod 576 /
  mushlight 121 / bone 198.
- tsc grün; `npm run build` grün; Tests 14/14 grün (ground-detail 8, details-filter 3+…, detail.test 6).
- **art-director R1: FAIL 2/5** — game-Nah-Shot weiterhin flächig, neue Typen nicht
  unterscheidbar (Klumpen verschmolzen mit Grün, Knochen nicht hell, Pilzlicht = rosa
  Punkt ohne Lichtlesbarkeit, Cluster im Frustum nicht ablesbar).
- **Umgesetzte Korrekturen (R2, Commit cf5a1248):** Knochen candleWhite/boneLight +
  mist-Schatten (hellstes Objekt nach Pilzlicht); Klumpen 3-Stufen-Braun (emberOrange/
  emberBrown/emberShadow) + 1 px ink-Kontaktschatten; Pilzlicht 3-Stufen-Glüh-Halo
  (lanternWhite/glow/lantern, r 5 px — Alpha-Test erlaubt keine weichen Verläufe);
  Cluster kahl 15→22 %, Spitze 1.95→2.7×, Cluster-Zellen ≤ 8 m; Nah-Ring +35 % für
  r < 9 m im Detail-Shader (game-Distanz-Lesbarkeit).
- **art-director R2: FAIL 3/5** — Pilzlicht jetzt lesbar, aber Klumpen/Knochen im Feld
  nicht identifizierbar (Pixel-Scan: 0 helle Objekte), Cluster nicht ablesbar.
  Root-Cause-Analyse: Cluster-Feld war pro Rezept (eigener Seed) → kahle Büschel-Zellen
  waren mit Kieseln/Klumpen voll → nie lesbare Kahle Stelle.
- **Umgesetzte Korrekturen (R3, Commit 24bfc6eb):** Fokus-Modus im Probe
  (`--focus <recipeId>`: Pose an deterministische Instanz-Koordinate + Nah-Shot —
  Verifikation vor Optik; Knochen rendert klar weiß an (40.19, 52.06)); geteiltes
  Cluster-Feld über alle Rezepte („moor-cluster-field“) → echte Mud-Flecken; Klumpen
  0.55×0.34 m, Dichte 200, breitere emberOrange-Lichtkante; Knochen 0.5 m, Dichte 110.
- **art-director R3: PASS – Note 4** (2026-11-29). Belege: detail-after-{game,nah}-2x.png
  (Klumpen einzeln lesbar an game-Distanz, Knochen als hellstes Objekt nach Pilzlicht,
  kahle Mitte vs. dichte Flecken), Fokus-Shots als Pflichtbeleg, Pixel-Scan: weiße
  Feld-Objekte jetzt vorhanden (vorher 0). „muss neu: nichts“.
- **After-Endstand (Seed 1234, 3×3):** 5223 Instanzen — tuft 1950 / pebble 1207 /
  leaf 541 / clod 895 / mushlight 102 / bone 528 (`detail-after.json`, Renderer
  Mesa Intel RPL-S, gültig).

## Offene Punkte (Follow-ups, nicht blockierend — art-director R3 „nachbessern“)

1. **Mud-Tint für kahle Cluster-Zellen** (dunkler/gelbgrüner Bodentint in worldfield.ts,
   Splat/Farbe): Kahle Stellen lesen sich aktuell nur als Abwesenheit von Details —
   mit Tint würden sie deutlich stärker wirken. Hebel bei Lane m11-render3d-moor-palette;
   dort einfordern (die Lane arbeitet ohnehin an der Moor-Palette statt Tagesgrün).
2. **Klumpen-Farbton nach Moor-Palette-Merge erneut sichten:** emberOrange-Lichtkante ist
   recht gesättigt, liest sich im aktuellen Tagesgrün eher als „Herbstlaub“; mit Moor-Palette
   vermutlich passend — im Merge-Gate nochmal ansehen.
3. **Knochen-Mindest-Screensize an game-Distanz:** liest sich an dist 14 nur als 3-px-Sprenkel;
   Ziel ≥ 4 px heller Kern (z. B. +0.05 m Größe oder Nah-Ring-Faktor) — Folgekarte, kein
   Blocker (art-director: „borderline-klein, aber identifizierbar“).

## Werkzeug

- `scripts/m11-render3d-detail-probe.mjs --focus detail_bone|detail_clod` (Koordinaten-
  Verifikation) wurde laut art-director als Abnahme-Werkzeug gelobt („behalten“).

## Merge-Ergebnis (main, 2026-11-29)

- **Merge-Commit:** c6b215c8 (Branch rebased auf main 27c8ad44; board.json-Konflikte
  pro Commit zugunsten des main-Stands gelöst, Lane-Karten als main-Karten #17807–#17811
  übernommen und auf done geschlossen, `.lane-done` entfernt).
- **Verifikation vor Merge (Lane-Stand nach Rebase):** tsc rc=0, Suite 3229/3229 grün
  (302 Dateien), `npm run build` rc=0.
- **Kontroll-Probe auf main** (`--label merge`, unter flock): pass=true, 0 JS-Fehler,
  Renderer Mesa Intel RPL-S (gültig, kein SwiftShader). Instanzen 5223 / 6 Typen —
  clod 895, mushlight 102, bone 528 (identisch zum After-Endstand der Lane, Seed 1234
  deterministisch). Shots: `~/.evidence/m11-render3d-ground-detail/detail-merge-{game,nah}.png`
  — Details sichtbar, kein Schwarz im Canvas. Bekannt und unverändert: Props-GLB 404en
  im Probe-Dist-Build und laufen auf Fallback-Instanzen (Fallback 105), kein Merge-Thema.
- **Kontroll-Shots 960×540 / 1280×720** (`scripts/shot.mjs`, ?debug=1, Szene run):
  beide sauber geladen, 0 JS-Fehler, kein Schwarz — `shots/merge-m11-render3d-ground-detail-check-{960,1280}.png`.
- **Follow-up 2 (Klumpen-Farbton nach Moor-Palette) gesichtet:** im Merge-Probe
  (main-Stand inkl. Moor-Palette) lesen sich die Klumpen weiterhin leicht „herbstlaub-artig“,
  aber unverändert identifizierbar; Einstufung wie art-director R3: nicht blockierend,
  Follow-up-Karte bleibt offen.
- Abnahmekriterien erfüllt: Merge-Commit in main ✓, tsc+Tests grün ✓, 2 Kontroll-Shots
  ohne Schwarz/Artefakte ✓, board.json ohne offene Lane-Karten ✓, `.lane-done` entfernt ✓.
