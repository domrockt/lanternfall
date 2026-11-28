# Lane m11-world-ground-mood — Boden, Wasser, Stimmung (M11-world)

Stand: 2026-11-28 · Worktree `/home/ai/games/lf-lanes/m11-world-ground-mood` (Branch `m11-world-ground-mood`)
Owner: env-artist (Theo) · Kontrolle: art-director + perf-check
Auftrag: Dom 21:50Z Punkte 3–5 — die Welt darf nicht mehr wie Klötze aussehen.
Board-Karten: #15002 (K1 Boden), #15003 (K2 Wasser), #15004 (K3 Stimmung), #15005 (K4 Abnahme).
Basis: m11-world-prep (Merge 99c075ba), Dombefund „nur Blöcke, nichts erkennbar".

Belege: `~/games/.evidence/m11-world-ground-mood/` (außerhalb des Repos), Abnahme-Shots in `shots/abnahme/`.
Vorher-Belege (Ist-Stand vor dieser Lane): `~/games/.evidence/m11-world-prep/worldgen-{overview,close,shore}.png`.

## K1 Boden (#15002) — DONE

**Vorher:** einfarbige Grün-Fläche (m11-world-prep-Shots; Dombefund „nur Blöcke").

**Umsetzung:**
- `src/worldgen/preview/textures.ts` — prozedurale, deterministische, kachelbare Pixel-Kacheln
  (128 px = 1 m → **128 Texel/m**, Dom 21:45Z) für 6 Untergründe: Seegrund, Schlamm, Moos, Gras,
  Stein, Torf/Wurzeln. Jedes Kachel-Pixel ist exakt eine Palette-Farbe (`src/palette.ts`).
  Dazu Detail-Sprite-Atlas (Grasbüschel, Kiesel, Laub, Schilf), Nearest, Alpha-Test.
- Splat-Gewichte **im Vertex** (Leitfaden §7.1): Untergrund aus Höhe + Zellklasse + deterministischem
  fBm-Fleckenrauschen (Pfützen-Senken, Gras-Flecken, Torf-Senken), Groß-Tönung gegen Kachel-Wiederholung.
  TEXTURE_2D_ARRAY mit Mipmaps nur auf Gelände (Flimmer-Schutz), Wrap REPEAT.
- Ufer-Nässe im Fragment (dunkler direkt über der Wasserlinie).
- Detail-Streuung: `assets/world/detail-set.ts` (Büschel 420/Chunk aufrecht, Kiesel 260, Laub 150 flach,
  ohne Schatten, §7.2) + deterministische Jitter-Gitter-Platzierung (`placeDetails`).
- Preview: kontinuierlicher Renderloop mit `uTime` (Grundlage K2/K3-Animation), FPS-Exposition für
  die Messung, Kamera `ground` (Spielnähe), `?res=native` für native Auflösung (K4).
- `shoot.mjs`: Evidence-Ordner der Lane + Bodenkamera.

**Nachher:** `~/games/.evidence/m11-world-ground-mood/worldgen-{overview,close,shore,ground}.png`
(+ Kopien in `shots/abnahme/`): Boden mit Untergrund-Flecken, Büscheln, Ufernässe — keine einfarbige
Fläche mehr. Requisiten sind weiterhin Platzhalter-Quader (Texturierung/Form: K3).

**Tests:** `npx vitest run src/worldgen/` → 22/22 grün (neu: `src/worldgen/detail.test.ts`, 5 Tests:
Determinismus, nur begehbar, Mindestabstand, Dichte-Sanity, upright/flat).

## K2 Wasser (#15003)

geplant: animierte Pixel-Wellen (Zeit + Weltposition), Uferkante mit Schaum/Schilf,
Glanz auf mittel/hoch, dunkle Tiefe. Shore-Shot als eigenes Abnahme-Bild.

## K3 Stimmung (#15004)

geplant: Nebelschwaden in Senken, Emissive (Pilze/Irrlichter), Wind, Glühwürmchen,
DoF-Rand soweit machbar; Budgettreu (Draw Calls ≤ 120, Dreiecke ≤ 250k, GPU ≤ 11 ms).

## K4 Abnahme (#15005)

geplant: 3 native Screenshots + 10-s-Video, art-director-Note ≥ 4, iGPU-Messung vorher/nachher
unter `flock /home/ai/games/.lf-perf.lock` mit WebGL-Renderer-String, Tests grün, `.lane-done`.
