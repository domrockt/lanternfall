# Lane m11-world-boden-detail — Bodentextur deutlich detaillierter

Briefing: Dom 2026-11-29 17:05Z (P1) — „Die Bodentextur muss viel detaillierter werden."
Maßstab: ZIELBILD-Boden + Latte 21:50Z Punkt 3 („keine einfarbigen Flächen"). Karten #22093–#22096.

## Befund Ist-Stand (K1, Vorher-Baseline)

Vorher-Shots (Spieler-Umkreis, native 1280×720, game-Kamera ZIELSZENE_CAM_GAME dist 14) zeigen
genau Doms Befund: **flache dunkle Fläche + weicher Laternen-Glow, keinerlei Bodenstruktur** —
keine Risse, keine Pfützen, keine Moos-Inseln, keine Makro-Variation. Detail-Streuung existiert
(Büschel/Kiesel/Klumpen/Knochen), aber der BODEN selbst ist einfarbig.

Belege: `~/games/.evidence/m11-world-boden-detail/`
- `boden-detail-probe-vor.json` — Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (gültige iGPU, kein SwiftShader), **Median-Frame-Zeit 16,7 ms (59,9 fps)**, 5332 Detail-Instanzen
  (tuft 1950, pebble 1207, leaf 541, clod 895, mushlight 102, bone 528, reed 109, glow 15, wisp 150).
- `shot-vor-cam0..3.png` — 4 Nah-Shots um den Helden-Anker (48,48).
- Bodenregion-Statistik (untere 45 %, Luma): mean 55–66, std 15–25, meanAbsGradient 0,97–1,41.

### Mess-Instrument-Entscheidung
`scripts/m11-boden-detail-probe.mjs` ist das iGPU-Vorher/Nachher-Instrument dieser Lane (gleicher
iGPU-Renderer-String im JSON, Mediane über 90 Frames, Standbild-Szenen deterministisch).
`npm run perf` misst den v1-Phaser-Pfad (kein render3d-Referenz im Skript) und ist hier das
falsche Instrument — der 3D-Boden wird über die Probe belegt. Keine flock-Sperre: die Probe ist
eine Standbild-Messung ohne Sim-Last (Regel: flock nur für FPS-/Echtzeit-Langläufe).

## Architektur-Befund (KORREKTUR nach K3, belegt)

- **Der echte Spiel-Boden ist `src/render3d/worldfield.ts`** (prozeduraler
  Splat-Shader: moss/grass/roots, Matschpfad, Gloss — main.ts Z. 376
  `new WorldField`), **nicht** `TerrainRing`/`terrain.ts` (CanvasTexture-Pfad
  im Live-Scene ungenutzt). K1-Fehlannahhe früh erkannt (Highpass-Messung:
  Textur-Kontraständerung in terrain.ts hatte 0 Effect im Frame).
- `src/render3d/terrain.ts::makeGroundTexture` (war claim-belegt, Claim
  zwischenzeitlich vom Disponenten geräumt): NEUTRALE Rauschtextur
  128 px / 4 m = 32 Texel/m — auf 128 T/m umgestellt via `groundtex.ts`.
- `assets/world/detail-set.ts` + `src/worldgen/preview/textures.ts` (mein
  Bereich): Detail-Sprites über `placeDetails` — datengesteuert, neue
  Rezepte/Sprites rendern automatisch (details.ts konsumiert generisch).

## Karten-Log

### #22093 K1 Vorher-Baseline — ERLEDIGT
Probe gebaut (2 Edit-Iterationen: Frame-Render nachgeschärft, benign-Console-Filter), Vorher-Lauf
grün (pass=true, 0 JS-Fehler), Belege siehe oben. Baseline VOR erstem Boden-Code-Change.

### #22094 K2 Boden-Decals — ERLEDIGT (Commit d3a264f7 + Maler-Fix)
7 neue flache Sprites + Rezepte (detail_crack/puddle/tritte/rinne/moss_isle/moss_fleck/root),
Flatness-Gate `footprintSlopeM` (nur Groß-Decals), Atlas SPRITE_COUNT 15. Sichtprüfung R1→R2:
Moos gedämpft/integriert (Löcher, dunkler Rand), Pfütze schlammig statt blau-schwarz. Fremd-Test-
Pins minimal angepasst (tests/render3d-ambient-life.test.ts Atlas-Breite, tests/render3d-ground-detail.test.ts
MIN_PER_TYPE-Default — beide claim-frei, Präzedenz boss-atlas-rerender).

### #22095 K3 Texeldichte 128 T/m — ERLEDIGT (dieser Commit)
- Atlas-Zellen 32→128 px (`SPRITE_CELL`): 1-m-Decal = **128 T/m**, 2-m-Decal = 64 T/m (Minimum);
  alle Legacy-Maler u-skaliert (identische Formen, höher aufgelöst); Atlas 1920×128.
- **Basis-Textur 128 T/m**: neuer Generator `src/worldgen/groundtex.ts` (512 px/4 m, kachelbar,
  Makro-Nass-/Trocken-Patches 2 Skalen, Torfriss-Netz, Feinkorn 2-px-Gruppen, spärlicher Mond-
  Schimmer, neutral r=g=b) — Tests: Determinismus, Struktur, Wrap-Naht ≤ Kontrollniveau.
- **Wiring `src/render3d/terrain.ts`**: makeGroundTexture → Import aus groundtex.ts (UV-Skala /4
  unverändert, Biom-Tints/Toon unverändert). Nach Claim-Räumung durch den Disponenten selbst
  umgesetzt (Vorher: requests.md + teamchat an argus, 19:08Z).
- iGPU vor/nach (Probe, Mesa Intel RPL-S, gleicher Harness): **16,7 ms Median (59,9 fps) in
  beiden Läufen** — 5332 → 6934 Detail-Instanzen, KEINE Frame-Zeit-Verschlechterung.
- Highpass-Struktur-Sichtbarkeit (cam0, Luma-Std nach 8-px-Box-Tiefpass): Laternen-Pool-Zone
  1,11 (vor) → 2,41 (nach); Rand 1,55 → 1,63 — Struktur im Lit-Zentrum mehr als verdoppelt.

### #22096 K4 Abnahme — GESTOPPT (Abschlussbudget), art-director FAIL Note 3,5
- Vorher/Nachher-Nah-Shots nativer Auflösung: erledigt (evidence + shots/abnahme/m11-boden-detail-{vor,nach}-cam0..3.png,
  Zoom 2× nearest je ein Paar).
- Suite grün: `npm run build` + `npm test` rc=0 (395 Testdateien, Log ~/tmp/m11-boden-detail-{build,test}.log).
- iGPU vor/nach im Beleg: erledigt (16,7 ms / 16,7 ms, s. o.).
- **art-director-Urteil: FAIL Note 3,5/10 (PASS-Grenze 4)** — Beobachtungen: (a) Wurzeln/Tritte/Pfützen/Moos
  neu und lesbar, gedecktes Moos, keine Leuchtkugel ✓; (b) keine Kachelungsfehler ✓; (c) **im Laternen-Pool
  (hellste Fläche) bleibt der Boden weiter einfarbig** — Basistextur geht im Licht-Multiply unter, Decals
  liegen fast alle außerhalb des Pools; (d) Risse/Rinnen in keiner Kamera erkennbar (zu kontrastarm).
  Korrekturliste (Folge-Karte): Basistextur-Kontrast ±10–15 Luma im Pool erhalten, Decal-Dichte <3 m um
  den Spieler erhöhen, Risse/Rinnen ×2 Albedo-Kontrast, Re-Beleg mit Pool-Zoom-Crop.

## Offene Punkte (NICHT von dieser Lane nachgebaut)

0. **art-director FAIL Note 3,5 (#22096) — Korrekturen als Folge-Karte**: Basistextur-Kontrast
   im angeleuchteten Pool (±10–15 Luma Ziel), Decal-Dichte im <3-m-Radius um den Spieler,
   Risse/Rinnen sichtbar machen (Kontrast ×2), Re-Beleg mit Pool-Zoom-Crop. Haupt-Hebel bleibt
   Punkt 1 (Lantern-Pool-Waschung) — ohne ihn stirbt jede Textur-Kontrast-Erhöhung im Multiply.

1. **Lantern-Pool-Waschung (fremder Hebel `src/render3d/worldfield.ts`)**: die additive
   Laternenfläche komprimiert Bodenstruktur im Zentrum (Highpass: Pool-Rand 2,0–4,5 vs.
   Pool-Zentrum 1,1 vor der Lane). ZIELBILD zeigt im Lichtkreis volle Struktur — Hebel wäre,
   den Bodenlicht-Pool multiplikativ statt additiv-flach wirken zu lassen oder seine Deckkraft
   zu senken. worldfield.ts war zum Lane-Start stale-claimed; jetzt frei → Folge-Karte empfohlen.
2. **Pfützen-Glanz**: aktuell 4–6 helle px im Decal; ein echter Spiegel-Glanz braucht either
   den WorldField-Gloss-Pfad oder eine additive Glanz-Quelle (fremd).
3. **art-director-Urteil** #22096: läuft; FAIL-Korrekturen als Folge-Karte.
4. Probe-Skript frozen (2 Iterationen, Messregel); „einforge Flächen“-Entscheidung ist
   visuell (art-director) — die Highpass-Messung ist nur Begleitmetrik.
