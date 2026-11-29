# Lane m11-proc-anim-quadrupede — Quadrupeden-Klasse: bog_rat + toad als Prop-Rezepte ohne Rig mit prozeduralem 4-Bein-Walk

**Auftrag:** 3. und 4. Klasse der 13 Nicht-Humanoide nach dem gemergten Wolf-Pilot
(Lead-Entscheid 2026-11-28T23:04Z, Option 1: Prop-Rezept ohne Rig + prozedurale
Animation im Renderer) und der Blob-Lane (slime + mudling). Die Gegner bog_rat
(Moorratte, swarm, tier 0, emberBrown) und toad (Giftkröte, ranged, tier 0,
mossDark) werden ohne Biped-Rig als Prop-Rezepte gefertigt und prozedural
animiert. Pflichtlektüre: docs/lanes/m11-wolf-proc-pilot.md (K1-Rezept-Spec,
K2-Probe-Muster) + docs/lanes/m11-proc-anim-blobs.md (Rollout-Offenpunkte:
Schatten-Ellipse kleiner/mittiger, GIF-Vollframes).

**Board-Karten:** #16495 K1 (Rezept bog_rat) · #16496 K2 (Rezept toad) ·
#16497 K3 (Probe-Skript) · #16498 K4 (Tests) · #16499 K5 (Abnahme + Doku).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/bog-rat-prop.json` (Commit 660ef203)
- Muster: `assets/recipes/enemies/wolf-prop.json` (nur als Template gelesen).
- 13 Parts (Torso emberBrown, Brust nightSlate, Kopf, Schnauze, 2 Ohr-Kegel,
  dünner Schwanz-Zylinder, **4 Beine**, 2 Glow-Augen).
- `triangleBudget 168` (10 Boxen×12 + 2 Kegel×12 + 1 Zylinder 24) ≤
  `MAX_PROP_TRIANGLES` 1500, ≤ `MAX_TREE_TRIANGLES` 3000.
- `heightM 0.72` → `castsShadow: true` (> `SHADOW_HEIGHT_M` 0.7), `texelDensity 32`.
- Farbrollen nur aus `src/palette.ts`: emberBrown/nightSlate/glow.
- **Animationsspec** `procWalkQuadruped` (vollständig im Rezept): 4 Frames,
  Diagonal-Gang — `frontLeft`+`hindRight` gegenphasig zu `frontRight`+`hindLeft`
  (±24° Schwinge, ±7° Passing-Pose), `bodyBobM [0.02,0,0.02,0]` auf den Stance-
  Frames, `fps 10` (schneller Swarm-Typ), Schwanz 55° nach hinten geneigt +
  Yaw-Phase ±8° je Frame.

### K2 — Rezept `assets/recipes/enemies/toad-prop.json` (Commit 11ed3e1f)
- Gleiche Klasse (quadruped, rig none), aber erkennbar unterschiedlich: 13
  Box-Parts, gedrungen/breit (0.6 m statt 0.26 m Torso-Breite), mossDark-Körper,
  mossNight-Drüsenwarzen, marshLight **Maul-/Bauch-Band an der Kopffront unter
  den Glow-Augen**, dicke marsh-Schenkel + Sprungfüße, **kein Schwanz**.
- `triangleBudget 156` (13 Boxen×12) ≤ 1500, castsShadow (heightM 0.74),
  texelDensity 32.
- **Anim-Spec im Rezept dokumentiert** (erlaubte Variante): Hopp-Bob statt
  Lauf-Rhythmus — `procWalkQuadruped` mit kleiner Bein-Schwinge (12° stummelhaft,
  ±4° Passing-Pose) und größerem trägem `bodyBobM [0.05,0,0.05,0]`, `fps 5`
  (range-Tier-0-Trägheit).

### K3 — Probe-Skript `scripts/m11-proc-anim-quadruped-probe.mjs` (Commit ba3e62c8)
- **NEU** — blob/flyer-Probe nicht angefasst (Claims m11-proc-anim-palette-snap-fix).
  Muster: `scripts/m11-proc-anim-blob-probe.mjs` (Beleg-Pfade, Schatten-Rollout,
  Palette-Snap, Vollframe-GIFs) + Bein-/Schwanz-Transformation wie
  `scripts/m11-wolf-proc-probe.mjs` (eingefroren, nur gelesen). Kein Griff in
  `src/render3d/**`: beide Typen aus den Rezept-Parts (Box/Kegel/Zylinder) direkt
  als rohes WebGL2 gebaut; Beinwinkel + bodyBobM je Frame aus der Rezept-Spec.
- Headless-Chrome `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa
  Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe.
  **0 JS-Fehler.** Keine FPS-Messung → kein `flock`.
- Kontaktschatten: Rollout aus dem Pilot übernommen — Ellipse kleiner/mittiger
  (cx 0/cz 0.02) mit weichem Außenring (nightDeep); rx/rz je Typ aus dem
  Rezept-Footprint abgeleitet (`shadowFootprint`).
- GIFs als **Vollframes** (640×480, kein Crop), Tempo aus der Spec (10 bzw. 5 fps).
- **Korrekturrunde in der Probe (1 von max. 2 Iterationen, Sichtprüfung vor der
  Abnahme):** Ratten-Schwanz stand zu senkrecht (Antennen-Effekt, Wolf-Lehre) →
  `tailRestTiltDeg` 30 → 55. Toad-Maul-Band lag als "Gürtel" auf Körpermitte →
  verschoben an die Kopffront unter die Augen.
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-proc-anim-quadruped-{bog_rat,toad}-frame-{0..3}.png`
    + `...-{bog_rat,toad}.gif` (Palette-Snap, Vollframes, explizit `git add`).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-proc-anim-quadrupede/`
    (PNGs, GIFs, `m11-proc-anim-quadruped-probe-evidence.json` mit Renderer-String,
    Tri-Schätzung 168/156, jsErrorCount 0).

### K4 — `tests/bog-rat-toad-proc.test.ts` (Commits eee723e0, 8060ebdb — 19 Tests)
- Nach Muster `tests/wolf-proc.test.ts`: Rezept lädt (quadruped/rig none, ≥ 10
  Parts, genau 4 Bein-/Schenkel-Parts, 2 Glow-Augen), Tri-Budget ≤ 1500 +
  Part-Schätzung ≤ Budget, prop-set-Regeln (Schatten ab Höhe, 32 Texel/m,
  Palettenrollen in `src/palette.ts`).
- 4-Frame-Beinzyklus-Semantik: Diagonalpaare FL+HR gegen FR+HL gleichphasig und
  gegeneinander entgegengesetzt, volle Schwinge in Frame 0/2, Passing-Pose 1/3
  > 0 und < Schwinge (Pilot-Lehre: keine 2-Pose-Zyklen), Bob auf Stance-Frames,
  Bein-Pivots sitzen auf Bein-Parts (Renderer matcht Beine über Pivot-Versatz).
- bog_rat ≠ toad: Höhe, fps, Schwinge, Tri-Budget, Farbrollen (≤ 1 geteilte
  Rolle: glow), Schwanz nur Ratte, Hopp-Bob-Note nur Toad.
- Ergebnis: 19/19 grün; `tsc --noEmit` grün; `npm run build` grün. Full-Suite:
  3000/3001 beim ersten Lauf — der 1 Fail war der eigene Test (Auge-Filter matchte
  das "Augen"-Wort im Toad-Maul-Band-Label), gefixt in 8060ebdb, Test danach grün.

### K5 — Abnahme
- **art-director-Urteil (1. Runde, 2026-11-29): PASS — bog_rat 4.7/5, toad 4.3/5**
  (Ziel ≥ 4 je Typ erreicht; Beleg-Pfad: dieser Abschnitt + Urteilstext im
  Subagenten-Protokoll; Evidence `~/games/.evidence/m11-proc-anim-quadrupede/`).
  - bog_rat: Silhouette 4 (lang/flach, Schnauze/Ohren/Schwanz ~55° geneigt —
    keine Antenne; Defekt: linkes Glow-Auge in Schnauzen-Box verschnitten),
    Animation 5 (4 Frames echt unterscheidbar, AE-Differenzen f0/f1 10 463,
    f0/f2 8 638 px; Diagonal-Gang + Schwanz-Yaw lesbar), Palette/Licht 5
    (Toon 3 Stufen, 0 Off-Palette-Pixel).
  - toad: Silhouette 4 (gedrungen, Warzen, Maul-Band, kein Schwanz, klar von
    der Ratte unterscheidbar), Animation 4 (Hopp-Bob klar, f0/f1 13 667 px;
    schwächster Punkt: f1/f3 nur 1 192 px — Passing-Posen ±4° fast identisch),
    Palette/Licht 5.
  - Technik: Renderer RPL-S-iGPU, 0 JS-Fehler, Tri 168/156 ≤ 1500, Palette-Snap
    0 Off-Palette-Pixel (18–19 bzw. 15 Farben), GIF-Tempo 10/5 fps korrekt.
- **Harte Auflage umgesetzt (Commit 6b23d76c):** bog_rat Glow-Augen aus der
  Schnauzen-Box — `offsetM` x ±0.05 → ±0.07, z 0.5 → 0.52; alle 4 Frames neu
  gerendert, Kontroll-Zoom
  `~/games/.evidence/m11-proc-anim-quadrupede/kopf-zoom-bog_rat-f0-nach-fix.png`
  (beide Augen als saubere Glow-Quadrate über der Schnauze, kein Glitch-Fragment).
- **Nicht-blockierende Anmerkungen an die Folgelanes (3 Stück):**
  1. toad Passing-Posen ±4° → ±6–7° erhöhen, damit f1 ≠ f3 sichtbar wird
     (4-Frame-Zyklus voll tragbar); bei Gelegenheit im Rezept nachziehen.
  2. toad Schattenseite (#16261e) liegt nah am Bodenton (#0a0e16) — im Spiel-
     Layout mit Rim/Nebel prüfen.
  3. Konsistenz mit dem Wolf-Pilot bestätigt (gleicher Schatten-Stil, gleiche
     Bein-Palettenlogik).
- **Reviewer-Urteil (2026-11-29): PASS** — 6 Commits (660ef203..6b23d76c), 14
  Lane-Dateien: Rezept-JSONs konsistent (Tri 168/156 = Budget, Palettenrollen
  alle in src/palette.ts, Schatten-Regeln korrekt), Probe-Skript schreibt nur in
  eigene Beleg-Pfade (kein src/render3d-Griff, kein flock, JS-Fehler → exit 1),
  Test 19/19 mit echten Aussagen, keine Secrets/Temp-Dateien, Doku plausibel.
  Nits umgesetzt: forgeNotes-Formulierung Ohren geräumt (6b23d76c-Folge), Test-
  Redundanz (≤ MAX_TREE_TRIANGLES) bewusst als Klarheit behalten.

## Offene Punkte
- Platzhalter-Primitive wie beim Wolf-Pilot/Blobs: Texturierung/Detail (32
  Texel/m, Fell/ Warzen-Detail) ist eine spätere Asset-Karte, kein Rezept-Problem.
- Restklassen (spider, centipede, reaper_bat, wisp, horror, bomber, treant) sind
  NICHT Teil dieser Lane — Folgelanes werden separat geschnitten.
