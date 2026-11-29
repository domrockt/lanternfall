# Lane m11-render3d-bone-minsize

**Bedarf** (docs/lanes/m11-render3d-ground-detail.md, Offener Punkt 3, art-director R3):
Knochen-Detail (`detail_bone`) liest sich an game-Distanz (dist 14) nur als 3-px-Sprenkel;
Ziel ist ≥ 4 px heller Kern („borderline-klein, aber identifizierbar“). Hebel laut Befund:
+0.05 m Größe ODER Nah-Ring-Faktor. Nur `src/render3d/details.ts` (Darstellungsgröße) —
Platzierung/Seed/Verteilung bleiben bitgleich.

**Karten:** K1 Vorher-Beleg (Probe) · K2 Fix in details.ts · K3 Guard-Test ·
K4 art-director-Sichtung + Klumpen-Farbton-Befund · K5 Doku + .lane-done.

## K1 — Vorher-Beleg (#17891)

- `scripts/m11-render3d-boneminsize-probe.mjs` (NEU, Muster `m11-render3d-detail-probe.mjs`
  gelesen, nicht geändert): rendert die Szene (640×360 @ 32 Texel/m) und postet die Kamera
  auf alle 3 deterministischen `detail_bone`-Sample-Instanzen (Seed 1234, 3×3, gleiche
  Platzierungslogik wie details.ts via Rolldown-Bundle). Messung in Node auf den PNGs:
  längster zusammenhängender Lauf heller Pixel (Luminanz ≥ 180) über Zeilen/Spalten im
  zentralen 96×96-Fenster um die gepostete Instanz. Grund fürs Multi-Sample: Fallback-Props
  können eine Pose verdecken (Pose s0 lag unter einem Fallback-Monolith) — gemessen wird
  die beste (max.) Kern-Größe; alle Sample-Shots und -Posen liegen im Beleg.
- Lauf unter Mess-Sperre: `flock /home/ai/games/.lf-perf.lock node
  scripts/m11-render3d-boneminsize-probe.mjs --label before`
- **Vorher** (Belege `~/games/.evidence/m11-render3d-bone-minsize/`): `boneminsize-before.json`
  (pass, Renderer `Mesa Intel(R) Graphics (RPL-S)` — gültig, kein SwiftShader) +
  `boneminsize-before-{game,nah}-s{0,1,2}.png`.
  **Messwert: Kern-Größe an game-Distanz (dist 14) = 3 px** (`corePx: 3, brightCount: 7`,
  bestes Sample s2, Pose 46.36/46.32) — deckungsgleich mit dem art-director-Befund
  „3-px-Sprenkel“. Nah-Shots (s0–s2) waren durch Fallback-Props verdeckt (corePx 0),
  für das Kriterium (game-Distanz) irrelevant; Sample s2 zeigt den Knochen sichtbar.

## K2 — Fix (#TBD)

- `src/render3d/details.ts`: Mindest-Screensize des Knochen-Kerns — nur Darstellungsgröße
  (Größen-Faktor im Instanzdaten-Bau/Shader für `detail_bone`), Instanzenzahl/Positionen
  bitgleich.

## K2 — Fix (#17892)

- `src/render3d/details.ts`: `BONE_MINSCREEN_FACTOR = 1.5` + reine Funktion
  `detailDisplaySize(recipeId, sizeM, scale)` — nur `detail_bone` wird in
  `buildDetailData` mit 1.5 skaliert (Breite + Höhe), Reeds/sizeFallback-Pfad
  und alle anderen Rezepte unverändert. Wahl des Faktors: gemessener Vorher-Kern
  3 px × 1.5 = 4.5 px ≥ 4 px (Ziel) — der alternative Hebel „+0.05 m“ (= ×1.1)
  hätte nur 3.3 px ergeben und das Ziel verfehlt. Platzierung/Seed/Instanzenzahl
  bitgleich (nur die Breite/Höhe-Spalten der Instanzdaten ändern sich); die
  Shader-Nah-Ring-Logik bleibt unangetastet.
- tsc rc=0.

## K3 — Guard-Test (#17893)

- `tests/render3d-bone-minsize.test.ts` (5 Tests, Canvas-Stub-Muster des
  details-filter-Tests): Faktor-Magnitude ≥ 4/3 + Kern-Pin 3 px × 1.5 ≥ 4 px ·
  nur `detail_bone` skaliert (clod/mushlight/tuft/pebble/leaf bitgleich) ·
  Platzierung bitgleich (bone 528 @ Seed 1234/3×3, Positionen identisch, Sprite
  SPRITE_BONE) · Kern-Größe aus Konstanten (fov 25°, Buffer 360 px, dist 14,
  Kern = 11/32 Sprite) über Ziel UND über der Mip/Fog-Baseline ·
  Walkable-Einschränkung unverändert.
- `npx vitest run tests/render3d-bone-minsize.test.ts` 5/5 grün; Full-Suite +
  `npm run build` vor dem Commit grün (Beleg im Commit).

- `tests/render3d-bone-minsize.test.ts`: Kern-Größe ≥ 4 px an game-Distanz (Berechnung aus
  Konstanten, Canvas-Stub-Muster); Nachbar-Details (clod, mushlight) unverändert.

## K4 — art-director-Sichtung (#17894)

- **After-Messung** (gleicher Probe, `--label after`, unter Mess-Sperre): Kern an
  game-Distanz (dist 14) **3 px → 5 px** (brightCount 7 → 17), bestes Sample s2
  (gleiche Pose wie before — direkt vergleichbar). Renderer Mesa Intel RPL-S
  (gültig). Instanzen bitgleich: tuft 1950 / pebble 1207 / leaf 541 / clod 895 /
  mushlight 102 / bone 528 = identisch zum Vorher-Lauf (Seed 1234 deterministisch).
- Belege `~/games/.evidence/m11-render3d-bone-minsize/`: `boneminsize-after.json`,
  `boneminsize-{before,after}-game-s2.png`, 4× nearest Vergleich
  `boneminsize-before-after-4x.png` (links before, rechts after — Kern deutlich
  größer/körperhafter). Abnahme-Bild in git: `shots/abnahme/m11-render3d-bone-minsize-abnahme-4x.png`.
- **art-director-Sichtung: PASS** (2026-11-29):
  - **Kern ≥ 4 px an game-Distanz: PASS** — before 3 px / after 5 px (brightCount 7 → 17);
    in der 4×-Vergößerung elongierte Knochenform mit hellem Kern + Grau-Schattierung,
    klar als „Knochen-artiges Objekt“ identifizierbar. Note 4 = genau die Zielqualität
    („borderline-klein, aber identifizierbar“), auslieferbar. Eigene 8×-Schnitte des
    Kontrolleurs als Zusatzbeleg (`zz-bone-{before,after}-8x.png` im Evidence-Ordner).
  - **Nebeneffekt-Check: PASS** — 528 Bone-Instanzen im Feld als unauffällige weiße
    Striche, kein „Riesen-Knochen“, keine Konkurrenz zu Gegnern/Pilzlicht; Posen im
    before/after-Vergleich bitgleich (48.13/48.29, 49.39/45.87, 45.00/44.95).
  - **Klumpen-Farbton (Offener Punkt 2 ground-detail, nur beurteilt): kein FAIL, keine
    Änderung an worldfield.ts nötig** — emberOrange-Lichtkante liest sich weiterhin
    warm („Herbstlaub-/Glut-Orange“), aber moderat gesättigt und als konsistente warme
    Akzent-Familie mit dem Pilz-Schein stimmig im Bild. Hinweis des Kontrolleurs: beim
    ersten Moor-Nacht-Shot erneut ansehen (neue Beobachtung, kein Befund).
  - Nicht-blockierende Anmerkung: `core.nah` (dist 7.5) misst 0 px, weil die
    Fallback-Props die Nah-Posen verdecken (Sample-Mismatch, s. K1) — das geforderte
    Kriterium „game-Distanz“ ist belegt.

## K5 — Doku + Abschluss (#TBD)

- Lane-Doku final, `.lane-done`.

## Belege

(siehe `~/games/.evidence/m11-render3d-bone-minsize/`, Renderer-String je JSON)
