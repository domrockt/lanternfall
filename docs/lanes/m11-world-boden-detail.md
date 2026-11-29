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

## Architektur-Befund (warum der Boden einfarbig ist)

- `src/render3d/terrain.ts::makeGroundTexture` (fremd-claimed, stale): NEUTRALE Rauschtextur
  128 px / 4 m = **32 Texel/m** (Leitfaden §6.1: 128 T/m Ziel, 64 T/m Minimum) — nur Helligkeits-
  rausch, keine Struktur (Risse/Pfützen/Makro).
- `assets/world/detail-set.ts` + `src/worldgen/preview/textures.ts` (mein Bereich): Detail-Sprites
  über `placeDetails` — **datengesteuert**, neue Rezepte/Sprites rendern automatisch
  (details.ts konsumiert MOOR_DETAILS + makeSpriteAtlas generisch).
- Atlas-Zellen sind 32 px (`SPRITE_CELL`) → große flache Decals wären < 64 T/m → K3 hebt die
  Atlas-Auflösung.

## Karten-Log

### #22093 K1 Vorher-Baseline — ERLEDIGT
Probe gebaut (2 Edit-Iterationen: Frame-Render nachgeschärft, benign-Console-Filter), Vorher-Lauf
grün (pass=true, 0 JS-Fehler), Belege siehe oben. Baseline VOR erstem Boden-Code-Change.

## Offene Punkte / Fremd-Dateien

- `src/render3d/terrain.ts` (Basis-Bodentextur 32 T/m + UV-Skala) ist claim-belegt
  (m11-render3d-kartenrand-kulisse; Branch ist laut `git merge-base --is-ancestor` bereits in
  main gemergt = **stale Claim**, aber claimcheck-wirksam). K3-Wiring (Basis-Textur 128 T/m aus
  `src/worldgen/groundtex.ts`) → requests.md-Eintrag; Wiring nur nach Claim-Freigabe.
- `tests/render3d-ambient-life.test.ts` pinnt Atlas-Breite `SPRITE_CELL(32) × SPRITE_COUNT(8) = 256`
  — K3 (Atlas-Auflösung/Erweiterung) erfordert Pin-Update; Datei ist claim-frei, Begründung hier +
  requests.md (Präzedenz: boss-atlas-rerender hat fremde Test-Pins mit Begründung angepasst).
