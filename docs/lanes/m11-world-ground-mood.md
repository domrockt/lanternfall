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

## K2 Wasser (#15003) — DONE

**Vorher:** flache einfarbige blaue Ebene (m11-world-prep shore-Shot).

**Umsetzung (`preview.ts`, Wasser-Shader):**
- Animierte Pixel-Wellen: dominanter diagonal Wellenzug + Ripple-Anteil, hart in 3 Tonstufen
  gequantelt (Zeit + Weltposition, Leitfaden §7.1) — Zug läuft auf das Ufer zu.
- Uferkante: Höhen-Textur (96×96, LINEAR — Datentextur gegen Höhen-Quantisierungs-Konturen)
  → Tiefe + schmale, gekörnte Schaumkante (flackernde Schaumpixel).
- Dunkle Tiefe (Senkgrund-Abdunklung) + einzelne helle Glanz-Funkelpixel (leichte Spiegelung).
- Schilf: `makeReeds()` — deterministisch auf WATER-Zellen mit begehbarem 8er-Nachbarn,
  ~50 % Belegung, Basis auf der Wasserlinie, Sprite im Atlas, Wind-Schwanken im Vertex.

**Shore-Abnahmekriterien (S1–S5):** S1 schmale gekörnte Schaumkante ✓ · S2 Schilf-Cluster im
flachen Wasser ✓ · S3 harte Wellen-Tonstufen ✓ · S4 Seemitte dunkler als Ufer ✓ ·
S5 Uferschlamm schmal (kein Schwarzring) ✓.
Beleg: `~/games/.evidence/m11-world-ground-mood/worldgen-shore.png` (+ Zooms in `~/tmp/m11-world-ground-mood/`).

**Iterations-Protokoll (Supervisor-Deckel 3, um 1 begründete Iteration überschritten):**
1. Sprite-V-Flip (Büschel/Schilf standen kopf), Schilf skaliert, Schaum geschmält, Schlammring schmaler.
2. Schilf 1,7 m (vorher < 8 px, nicht lesbar), Seicht-Blobs gedämpft, Wellenkontrast +.
3. Höhen-Textur LINEAR (Oval-Konturen = R8-Quantisierungsstufen), Schaum schmaler.
4. (begründet, da S3 klar verletzt) Wellenfeld: 2 überlagerte Sinusfelder erzeugten Zell-Ovale →
   ein dominanter Streifenzug + Ripple. Danach S1–S5 erfüllt; weitere Optik-Feile gestoppt.

## K3 Stimmung (#15004)

geplant: Nebelschwaden in Senken, Emissive (Pilze/Irrlichter), Wind, Glühwürmchen,
DoF-Rand soweit machbar; Budgettreu (Draw Calls ≤ 120, Dreiecke ≤ 250k, GPU ≤ 11 ms).

## K4 Abnahme (#15005)

geplant: 3 native Screenshots + 10-s-Video, art-director-Note ≥ 4, iGPU-Messung vorher/nachher
unter `flock /home/ai/games/.lf-perf.lock` mit WebGL-Renderer-String, Tests grün, `.lane-done`.
