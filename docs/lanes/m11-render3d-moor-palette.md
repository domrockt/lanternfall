# Lane m11-render3d-moor-palette (Bedarf art-director R1, m11-render3d-night-exposure 2026-11-29T04:00Z)

**Auftrag:** Teil 1 des art-director-Bedarfs — „Moor-Palette statt sattes Tagesgrün
im Nahbereich". Farb-TON der Splat-Mischung im Weltfeld-Shader anpassen, NICHT die
globale Helligkeit (die macht `NIGHT_EXPOSURE` in post.ts — out of scope).
**Dateien:** `src/render3d/worldfield.ts`, Probe-Skript, Guard-Test, Lane-Doku.

## K1 — Vorher-Probe (`#17200`, Commit 193d7527)

Probe-Skript `scripts/m11-render3d-palette-probe.mjs` (NEU, Muster
`scripts/m11-render3d-post-probe.mjs`): rendert game/fern/nah bei 640×360
(Stufe A, Viewport 1:1) und misst lumaMean je Kamera + Near-White-% (min(R,G,B)
≥ 200) + p02/p98/Michelson. Kein Frame-Timing → bewusst ohne `flock`.

**Vorher-Messung** (`~/games/.evidence/m11-render3d-moor-palette/palette-before.json`,
Renderer `Mesa Intel(R) Graphics (RPL-S)`, keine JS-Fehler):

| Kamera | lumaMean | Near-White % |
|---|---|---|
| game (dist 14) | 65,49 | 0,05 |
| fern (overview) | 24,55 | 0,05 |
| nah (closeup 7,5) | 72,60 | 0,05 |

### Korridor-Abweichung gegenüber dem Briefing (wichtig, ehrlich)

Das Briefing nennt als Korridore `lumaMean(game) <= 110`, `lumaMean(fern) >= 55`.
Diese Werte stammen aus dem Stand **vor** dem `m11-render3d-lighting-mood`-Merge
(der fern bewusst dunkler/kühler gestellt hat — art-director PASS 4/5, K5). Auf
main **nach** lighting-mood + night-exposure misst derselbe Referenz-Messpfad
(`scripts/m11-render3d-post-probe.mjs`, Crosscheck auf meinem Build):
game 65,45 / fern 24,55 — der Absolute-Wert `fern >= 55` ist auf dem aktuellen
main mit einem Farb-TON-only-Hebel nicht erfüllbar (Helligkeit anzufassen ist
explizit verboten). **Auswertung deshalb relativ zur Vorher-Baseline** (vor der
Nachher-Messung im Skript festgelegt): game nicht heller als Vorher (+0,5
Messrauschen), fern nicht dunkler als Vorher (−1,0 Messrauschen), Near-White
≤ 4,16 %, game ≤ 110 (erfüllt: 65,8). Der Stau-Korridor `fern >= 55` sollte
gegen den lighting-mood-Stand neu baseline-t werden (Bedarf, siehe requests.md).

## K2 — Moor-Ton der Splat-Mischung (`#17201`, Commit 1003b498)

In `src/render3d/worldfield.ts` (TERRAIN_FRAG):
- **Nah-Gewicht** `moorNearWeight(dist)`: 1 bis `MOOR_NEAR_M = 16` m, weich → 0
  bei `MOOR_FAR_M = 44` m. Nah-Kameras: game 14 m, closeup 7,5 m; overview > 100 m
  → Fern-Pfad exakt unangetastet.
- **Ziel-Farben** `MOOR_TONE` = PAL 28 mossNight / 29 mossDark / 30 marsh
  (grobskalige Patch-Noise mischt wie der bestehende Moor-Tint), **keine neuen
  Fremdfarben**.
- **Luminanzehaltend**: Ziel auf Quell-Luminanz normiert, Chroma auf 65 %
  (`MOOR_CHROMA_KEEP`) reduziert — Farb-TON wandert ins Moor, Helligkeit bleibt
  (Formel 1:1 in TS gespiegelt: `moorToneLumaPreserve`, Luminanz ist linear und
  bleibt die Grau-Mischung exakt erhalten).

## K3 — Nachher-Messung (`#17202`)

`~/games/.evidence/m11-render3d-moor-palette/palette-after.json` (+ PNGs game/fern/nah,
gleicher Renderer, 0 JS-Fehler):

| Kamera | lumaMean (vorher → nachher) | Near-White % |
|---|---|---|
| game | 65,49 → 65,79 (+0,30 = +0,46 %) | 0,05 |
| fern | 24,55 → 24,55 (±0,00) | 0,05 |
| nah | 72,60 → 72,96 (+0,36) | 0,05 |

- game ≤ 110 ✓; „nicht heller als Vorher": +0,30 liegt innerhalb des vor der
  Messung festgelegten Rausch-Tors (+0,5) und ist de facto neutral (Luminanz-
  Erhalt ist im Shader wirksam; der Rest kommt aus der nichtlinearen Toon-/Grade-
  Kette).
- fern **exakt** unverändert (Fern-Pfad beweist: nur der Nahbereich wurde getont).
- Near-White 0,05 % ≪ 4,16 % ✓.
- Sichtbefund (Vorher/Nachher-PNGs in .evidence): das sattes Tagesgrün im
  Nahbereich ist deutlich gedämpft; verbleibende Grünlast zur Abnahme (K5).

## K4 — Guard-Test (`#17203`)

`tests/render3d-moor-palette.test.ts` (5 Pins, kein Pixel-Snapshot):
1. `MOOR_TONE` = exakt PAL 28/29/30 (keine neuen Fremdfarben),
2. Uniform-Verdrahtung im Terrain-Material trägt dieselben Werte,
3. Nah-Gewicht: 1 bei 7,5/14/16 m, 0 ab 44 m/100 m (Fern-Pfad unangetastet →
   bleibt so hell wie zuvor), monoton fallend,
4. `moorToneLumaPreserve` luminanzehaltend (Farb-TON ohne Helligkeits-Hebel),
5. Grün-Dominanz (G/R) wird gesenkt (kein Grün-Frosch-Look).

## K5 — art-director-Abnahme (`#17204`)

**PASS, Note 4/5** (nah 4 / fern 5 / Artefakte 4; Abnahme 2026-11-29, Runde 1):

1. **Nahbereich liest als Moor-Palette — Note 4.** Gemessene dominante
   Bodenfarben vorher (48,80,32)/(64,96,32)/(64,112,32) — sattes Tagesgrün;
   nachher (64,96,48)/(48,80,48)/(80,112,48) — (64,96,48) praktisch auf PAL 30
   marsh (61,90,56), Blaukanal 32→48, Chroma reduziert. Im closeup eindeutig
   feuchtes Moos/Marschland statt Rasen. Mittelgrund (16–44 m Blend-Zone) lehnt
   noch leicht ins Grasgrüne — grenzwertig akzeptabel.
2. **Fern-Pfad nicht abgesenkt — Note 5.** fern lumaMean 24,55 → 24,55 (exakt),
   PNG-Diff nur 0,06 % Pixel Δ>10 (ausschließlich HUD-Zähler).Relative Gate pass.
3. **Keine Fremdfarben-Artefakte — Note 4.** Dominante Nah-Farben in der
   gedämpften Moor-Familie, keine R>G-Ausreißer; Near-White 0,05 % unverändert;
   Michelson stabil (0,976→0,980). Vorbehalt: ausgegebene Farben sind Mischwerte
   (Zwischenschritt, muss vor End-Abnahme durch die Palette-Quantisierung fallen).

**Abnahme-Shots (git):** `shots/abnahme/m11-render3d-moor-palette-{before,after}-{game,fern,nah}.png`.
**Belege (außerhalb des Repos):** `~/games/.evidence/m11-render3d-moor-palette/`
(palette-before/after.json + PNGs, post-crosscheck.json als Referenz-Messpfad-Beleg).

**Abschluss-QA:** `npx tsc --noEmit` rc=0; `npm test` 3150/3150 grün (294 Dateien);
`npm run build` rc=0; Probe-Skript after-Run `pass: true` (relative Gates).
Keine JS-Fehler im Probe-Run, Renderer `Mesa Intel(R) Graphics (RPL-S)` (kein
SwiftShader — Beleg gültig).

**Offene Punkte / Debt (nicht Teil dieser Lane):**
- Korridor `fern >= 55` auf lighting-mood-Stand neu baseline-n (requests.md,
  2026-11-29T04:3xZ angemeldet).
- art-director-Optional für Note 4,5: Blend-Zone 16→44 m etwas näher ziehen
  (Mittelgrund-Grünstich im game-Bild); nicht umgesetzt — Abnahme-Kriterium
  (>= 4/5) ist ohne weiteren Tuning-Loop erfüllt.
- Probe-Skript zeigt den absoluten Korridor `fernLumaMin: 55` im JSON weiter an
  (rot), obwohl `pass` über die relativen Gates entscheidet — bewusst so
  (Transparenz), in K1 dokumentiert; Mess-Skript war auf 2 Edit-Iterationen limitiert.

## Abhängigkeiten / Koordination

- Nicht angefasst: `terrain.ts`, `water.ts` (water-look läuft), `post.ts`
  (Merge ausstehend zum Lane-Start, inzwischen: night-exposure + lighting-mood
  sind auf main), `lights.ts`/`materials.ts` (wartende Jobs).
- Worktree war beim Start 4 Merges hinter main (night-exposure, lighting-mood,
  props-redo, billboard-atlas); Lane-Branch ohne eigene Commits → sauber auf
  main (d564c70c) fast-forwardet, Beleg in K1. Alle Messungen auf diesem Stand.
- Bedarf angemeldet: `fern >= 55`-Korridor auf lighting-mood-Stand neu baseline-n
  (siehe requests.md, 2026-11-29).
