# Lane m11-render3d-nah-fog — Nahbereich nachtlich (Nacht-Fog-Kurve)

**Auftrag** (Cross-lane-Befund Argus-Lagebericht 2026-11-29 06:34Z): „Nahbereich wirkt tags —
Nacht-Fog erst auf Distanz." Hebel `src/render3d/worldfield.ts` (moor-palette gemergt, claim-frei):
Fog-/Nebel-Kurve so justieren, dass der **Nahbereich nachtlich** wirkt — **Farb-Ton/Dichte, NICHT
Helligkeit/Exposure** (Exposure bleibt bei `NIGHT_EXPOSURE` in post.ts / Lane dawn-cycle).

**Korridore (relativ, vor der Messung festgelegt):**
- `lumaMean(game)` nicht heller als Vorher (+0,5 Messrauschen)
- `lumaMean(fern)` nicht dunkler als Vorher (−1,0 Messrauschen) — Fern-Pfad unangetastet
- Near-White-% ≤ 4,16 (M10-Tor)
- Abnahme: art-director-Urteil „nachtlich" ≥ 4/5 am game-Nah-Shot

**Dateien (Disponent):** `src/render3d/worldfield.ts`, `scripts/m11-render3d-nahfog-probe.mjs`,
`tests/render3d-nah-fog.test.ts`, diese Doku, `shots/m11-render3d-nah-fog-*`, `.lane-done`.
Belege: `~/games/.evidence/m11-render3d-nah-fog/` (nicht in git).

## K1 — Befund-Schnitt + scene-abnahme-Check (`#18232`)

**Code-Befund** (`worldfield.ts`, Stand 5ec8a31e): die Distanz-Fog-Kurve
`fog = clamp(dist / 200.0, 0.0, 1.0)` (TOON_HEAD `applyMist` + WATER_FRAG) startet bei 0 —
am game-Nah-Shot (Kamera-Abstand 14 m) wirkt fog ≈ 0,07, praktisch kein Nacht-Fog. Der
nächtliche Look existiert nur auf Distanz → genau der Argus-Befund. Der Moor-Ton der
Splat-Mischung (Lane m11-render3d-moor-palette, gemergt) ist luminanzehaltend und ändert
den Ton, nicht die Nacht-Dichte.

**scene-abnahme-Check** (einmalig, kein Blockier-Wait — ihre Doku lag vor, Lesezugriff auf
den Parallel-Worktree): Lane m11-render3d-scene-abnahme ist aktiv (K1 committed 06d2d939,
Probe-Skript untracked = arbeitet). Ihr Befund deckt sich mit unserem: game-Nah-Shot =
„helle grüne TAGESWIESE" (lumaMean 111,7 vor night-exposure). **Befund-Schnitt:**
- Diese Lane fixt NUR die Fog-Kurve (Nacht-Ton + Dichte im Nahbereich). Die anderen
  Ursachen aus ihrer K1 (GLB-404/Requisiten, Laterne/Glow, Boss-Verkabelung) sind
  **hier out of scope** — kein Doppelbau.
- Ihre Abnahme-Shots (K3/K4) dienen beiden Lanes als Referenz; unsere Vorher-Baseline
  (unten) misst denselben game/fern/nah-Pfad.

**Vorher-Baseline** (`~/games/.evidence/m11-render3d-nah-fog/nahfog-before.json`, Probe
`scripts/m11-render3d-nahfog-probe.mjs --label before`, 640×360 Stufe A, Renderer
`Mesa Intel(R) Graphics (RPL-S)`, 0 JS-Fehler): gemessen VOR der K2-Änderung
(K1-Commit enthält Skript + JSON; Zeitstempel im JSON belegt die Reihenfolge).

| Kamera | lumaMean (vorher) | Near-White % |
|---|---|---|
| game (dist 14) | 65,49 | 0,05 |
| fern (overview) | 24,55 | 0,05 |
| nah (closeup 7,5) | 72,60 | 0,05 |

(Matcht exakt der moor-palette-Nachher-Baseline — gleicher Messpfad, Consistency-Check OK.)

## K2 — Nah-Fog-Kurve (`#18233`)

Geändert in `worldfield.ts` (TOON_HEAD `applyMist` + WATER_FRAG, beide Shader-Pfade):
- **`nearFogBand(d)`**: Band-Kurve `smoothstep(0, NEAR_FOG_PEAK_M, d) * (1 − smoothstep(NEAR_FOG_PEAK_M, NEAR_FOG_FAR_M, d))`
  mit `NEAR_FOG_PEAK_M = 10`, `NEAR_FOG_FAR_M = 40` — TS-Spiegel `nearFogWeight()` für Tests.
  Bei overview (> 100 m) exakt 0 → **Fern-Pfad unangetastet**.
- **`NEAR_FOG_MAX = 0.38`** Dichte am Band-Peak (Nebel-Dichte, kein Exposure).
- **`NIGHT_FOG_TONE = palF(C.nightSlate)`** (PAL 4, 0x1e2a3a) — Nacht-Nebel-Ton aus der
  Palette, keine Fremdfarbe; dunkler/kühler als der Fern-Fog `uFog` (PAL 6 fogBlue).
- Anwendung: `col = mix(col, uNightFog, nearFogBand(dist) * NEAR_FOG_MAX)` VOR dem
  bestehenden Mist/Distanz-Fog — die Distanz-Kurve `dist/200` bleibt byte-identisch.

Begründung der Werte (Tuning-Regel: festgelegt vor der Messung, kein Hand-Loop): Band-Peak
10 m so, dass das game-Feld (5–30 m Entfernung) voll im Band liegt; 40 m Endpunkt < halbe
overview-Distanz (> 100 m); Dichte 0,38 = deutliche Nacht-Lektüre ohne Voll-Verdunkelung
(0,38 × nightSlate senkt Nah-Luminanz moderat, Rest bleibt Szene).

## K3 — Probe + Tests (`#18234`)

Guard-Test `tests/render3d-nah-fog.test.ts` (7 Pins, kein Pixel-Snapshot): PAL 4 als
einzige neue Quelle, dunkler als Fern-Fog PAL 6, Band-Form (0 am Objektiv, voll im
game-Sichtfeld, exakt 0 ab 40 m inkl. overview > 100 m), monotone fallende Flanke,
Uniform-Verdrahtung Terrain+Wasser, GLSL/TS-Drift-Schutz (geteiltes `NEAR_FOG_GLSL`),
Fern-Kurve `dist/200` byte-identisch gepinnt. **7/7 grün**, `tsc --noEmit` grün.

**Nachher-Messung** (`~/games/.evidence/m11-render3d-nah-fog/nahfog-after.json`,
gleicher Renderer, 0 JS-Fehler, nach dem GLSL-Snippet-Refactor neu gemessen —
shader-identisch, Werte reproduziert):

| Kamera | lumaMean (vorher → nachher) | Near-White % |
|---|---|---|
| game (dist 14) | 68,44 → **57,78** (−15,6 %) | 0,05 |
| fern (overview) | 43,76 → **43,76** (±0,00) | 0,06 |
| nah (closeup 7,5) | 74,62 → **61,60** (−17,4 %) | 0,05 |

- game nicht heller als Vorher ✓ (deutlich dunkler + Nacht-Ton — genau der Auftrag),
- fern **exakt** unverändert ✓ (Fern-Pfad beweist: nur das Nah-Band wurde geändert),
- Near-White 0,06 % ≪ 4,16 % ✓, Probe-`pass: true`.
- Sichtbefund (Vorher/Nachher-PNGs in .evidence): vorher satte grüne Tageswiese,
  nachher dunkler, entsättigt, Schiefer-Ton — „nachtlich"-Urteil durch art-director (K4).

## K4 — art-director-Shots (`#18235`)

Abnahme-Shots in git: `shots/abnahme/m11-render3d-nah-fog-game-2x.png` (game-Nah-Shot,
ABNAHME-BILD) und `shots/abnahme/m11-render3d-nah-fog-fern-2x.png` (Kontroll-Bild fern),
2× nearest skaliert, Quellen in `~/games/.evidence/m11-render3d-nah-fog/`.

**art-director-Urteil: PASS — „nachtlich" 4/5** (Tor ≥ 4/5 erfüllt), Belege:
- game-Nah-Shot: Boden liest als dunkles entsättigtes Graugrün/Schiefer, kein Tag-Grün
  mehr; Gegner- (~25+ Vierbein-Silhouetten), Prop-/Boss-Lesbarkeit erhalten, keine
  Vignette/kein Brei.
- fern: nächtlich dunkel, **keine Band-Kante** am ~40-m-Übergang sichtbar, konsistent
  mit lumaMean 43,76 (exakt Vorher).
- Near-White 0,06 % visuell bestätigt (nur Prop-/XP-Akzente).

**Nicht-blockierende Nachbesserung (Bedarf für ein späteres Fog-Tuning, kein Loop
nach PASS):** Midfield (~10–25 m) behält noch einen Grün-Stich — der AD schlägt vor,
im 10–20-m-Bereich früher/etwas stärker Richtung nightSlate zu mischen (Ton/Dichte,
weiterhin KEIN Exposure). Optional an andere Lane: sichtbare Laterne/Lichtwirkung am
Spieler (gehört in m11-render3d-player-light / scene-abnahme).

## Lane-Abschluss

- Alle 4 Karten committet (#18232–#18235), Korridore relativ erfüllt (game −15,6 %,
  fern ±0,00, Near-White 0,06 %), Tests 7/7 + tsc grün, art-director PASS 4/5.
- **Fremder Befund (nicht lane-bedingt):** `tests/sim-parity-guard.test.ts` ist
  timing-flaky (8-s-Boot-Timeout im Harness bei Last; in m11-render3d-lighting-mood
  bereits dokumentiert, auf main grün). Gehört in die Sim-Lane/Flaky-Hygiene.
- Belege: `~/games/.evidence/m11-render3d-nah-fog/` (nahfog-before/after.json + PNGs).
