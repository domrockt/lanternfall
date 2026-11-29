# Lane m11-zielszene-harness — Feste Ziel-Szene als Messwerkzeug (2026-11-29)

Briefing: Karte 1 des Zielbild-Umsetzungs-Plans (Wissen/Zielbild-Umsetzung.md Teil 2).
Die Ziel-Szene ist die FESTE, reproduzierbare Testszene, gegen die alle Szenen-Abnahmen
des Zielbild-Kurses ihre Zahlen fahren. **Keine Optik-Arbeit** — sie zeigt bewusst den
Ist-Stand (grüner Boden, winzige Gegner), damit die Folge-Karten (billboard-scale-fix,
boden/licht/wasser) Vorher/Nachher gegen dieselbe Szene messen.

## Karten

| Karte | Inhalt | Stand |
|---|---|---|
| #19549 K1 | `src/render3d/zielszene.ts` — festes Layout + Browser-Entry | review (Commit 4f0bd213) |
| #19550 K2 | `scripts/m11-zielszene-probe.mjs` — iGPU-Render + Zielbild-Zahlen | done |
| #19551 K3 | `tests/render3d-zielszene.test.ts` — gepinnter Test (12 Tests) | review (Commit 28a434bc) |
| #19552 K4 | `npm run zielszene` + Baseline-JSON committet | done |

## Was gebaut ist

- **`src/render3d/zielszene.ts`** (neu): Seed 90211. Held (Laterne via LightsRig) im
  Zentrum auf dem Worldfield-Anker (48, 48); 15 Gegner im Kreis r = 4,5 m ± 0,3 m
  (Klassen zyklisch **skeleton / bat / ghoul**, defIndex = ENEMY_LIST-Order 6/7/8 —
  echte Billboard-Atlas-Typen); Ruinen-Vignette (nächstes ruin_*-Prop zum Feld-Zentrum
  + 3 Mitglieder), Teich (nächste CELL_WATER-Zelle zur Vignette, findShore), Pilzgruppe
  (dichtestes moor_mushroom-Cluster, 5 Instanzen). Alles deterministisch aus dem
  Worldgen-Placement selektiert (gleiche Kette wie propsGltf.ts: placeProps +
  bindingOffsetPosition) — nichts neu platziert, nichts verschoben.
  Browser-Boot nur mit `?zielszene=1`; in node side-effect-frei (Test-import).
  SimSource frozen (advance = no-op, animTime = 0) → bitgleiches Bild je Lauf.
- **Kamera:** `ZIELSZENE_CAM_GAME = { dist 14, tiltDeg 50, fov 25, lift 0.6 }` — 1:1
  aus main.ts CAM_SETUP.game ÜBERNOMMEN (nur gelesen). main.ts exportiert die
  Konstanten nicht und ist fremd geclaimed → Kopie mit Herkunftsnotiz, gepinnt im
  Test (`Kamera-Pin`). Kamera-Zweig (Texel-Snap) unverändert aus main.ts übernommen.
- **`scripts/m11-zielszene-probe.mjs`** (neu, K2): Vite + Playwright auf der iGPU
  (`--use-angle=gles-egl`). Echter Game-Entry-Pfad: `/src/render3d/index.html?zielszene=1`;
  **main.ts wird per Route-Interception durch einen Stub ersetzt**, der nur
  zielszene.ts importiert — kein Edit an main.ts. Schmiede-GLBs per Route-Interception
  aus `~/.assetforge/done` (dynamische Job-Suche, Muster m11-render3d-scene-probe).
  1 Bild je **960×540** und **1280×720** (exakter Canvas-Buffer,
  preserveDrawingBuffer), Zielbild-Zahlen im Browser auf dem Buffer via
  `computeZielszeneMetrics` (eine Definition mit dem gepinnten Test).
- **Zielbild-Zahlen** (Definition in `computeZielszeneMetrics`, Doc dort): Luma
  Rec.709 (0–255), flächiges Grün, warm, türkis, Sättigung — mit den Korridoren aus
  Zielbild-Umsetzung F10 ausgewertet (evaluateZielszeneCorridors).
  **`scripts/scene-vs-target.mjs` existiert im Repo nicht** → eigene kleine Messung
  laut Briefing; Definition dokumentiert (Kommentar + Baseline-JSON), damit
  Folge-Karten vergleichbar messen.
- **`package.json`** (claim-frei geprüft, kein Job claimt es): Script
  `"zielszene": "node scripts/m11-zielszene-probe.mjs"` → **`npm run zielszene`**.

## Baseline (Ist-Stand, 2026-11-29, 960×540)

Vollständig: **`docs/lanes/m11-zielszene-harness-baseline.json`** (committet,
Referenz für die Folge-Karten). Renderer-Pflicht erfüllt:
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.

| Kennzahl | Ist | Korridor | pass |
|---|---|---|---|
| Luma | 44,12 | 50–75 | ✗ |
| flächiges Grün | 53,96 % | < 8 % | ✗ |
| warm | 0,85 % | 3–8 % | ✗ |
| türkis | 79,65 % | 3–12 % | ✗ (Nacht-Nebel ist durchgängig blau-dominant — Definition extrem sensitiv, siehe offene Punkte) |
| Sättigung | 0,419 | ≥ 0,3 | ✓ |

1280×720 liegt im selben Band (Luma 44,13 / Grün 53,93 %). Das Bild zeigt genau die
bekannten Defizite als Messrahmen: grüne Bodenfläche, Gegner ~1/10 Zielgröße (F3),
Laterne ohne sichtbaren Held.

## Belege (außerhalb des Repos)

`~/games/.evidence/m11-zielszene-harness/`:
`zielszene-run1/run2-{960x540,1280x720}.png`, `zielszene-run1/run2.json`.

**Reproduzierbarkeit (2 Läufe, gleicher Seed):** Inventar/Positionen **bit-identisch**;
Metriken identisch innerhalb Körnungs-Jitter ±0,15 pp (max. Differenz greenPct 0,106).
Ursache: `post.ts:422` setzt uTime = performance.now() (animierte Körnung) — alles
andere in der Szene ist eingefroren. Freeze-Option für post.ts ist in
`~games/.dispatch/requests.md` gemeldet (kein Blocker, kein Edit meinerseits).

## Prüfung

- `npx tsc --noEmit` grün; `npx vitest run tests/render3d-zielszene.test.ts`
  12/12 grün (Seed-Festigkeit, Inventar-Pins, 5 Korridor-Werte, Kamera-Pin).
- Probe rc=0 in beiden Läufen (`npm run zielszene`).
- Keine Edits an fremden Claims: main.ts/worldfield/terrain/lights/props/
  propsGltf/water/billboards unangetastet (nur importiert/konfiguriert).
  Einzige Fremd-Datei: `package.json` (claim-frei, Briefing erlaubt es).

## Offene Punkte / Bedarf

1. **Held-Figur nicht im Renderpfad:** Die Laterne (LightsRig: Punktlicht + Glow +
   Körper) sitzt auf der Spielerposition — exakt der heutige Spiel-Pfad. Die
   Held-FIGUR ist im v2-Pfad noch nicht verdrahtet (hero.ts fremd geclaimed,
   Produktionsverdrahtung offener Punkt der mira-bind-Lane). Folge-Karten, die
   „Held 8–10 % Bildhöhe" messen, brauchen zuerst diese Verdrahtung.
2. **scene-vs-target.mjs fehlt:** Falls die Referenz-Messung später einzieht, sollte
   `computeZielszeneMetrics` darauf umgestellt/abgeglichen werden — eine Definition
   (Repo-Sache), sonst vergleichen Karten weiterhin unterschiedliche Messungen.
3. **türkis-Korridor extrem sensitiv:** Die Nacht-Fog-Grundstimmung färbt fast alles
   blau-dominant (79 %) — der Ziel-Korridor 3–12 % impliziert eine engere Definition
   (z. B. Leucht-Pixel via Luma-Schwelle). Erst mit der licht-zielbild-Karte
   scharf schalten; bis dahin ist der Wert als Relativmaß nutzbar.
4. **post.ts-Körnung:** Freeze-Option angefragt (requests.md); bis dahin messen
   alle Karten mit demselben ±0,15 pp-Jitter — korridor-relevant nur knapp an
   Grenzen.
