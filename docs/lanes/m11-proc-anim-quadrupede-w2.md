# Lane m11-proc-anim-quadrupede-w2 — Quadrupeden-Klasse abgeschlossen: spider + centipede als Prop-Rezepte ohne Rig mit prozeduralem Walk

**Auftrag:** Letzte zwei Quadrupeden-Gegner der Nicht-Humanoide nach dem Wolf-Pilot
und bog_rat/toad (Lane m11-proc-anim-quadrupede, Lead-Entscheid 2026-11-28T23:04Z,
Option 1: Prop-Rezept ohne Rig + prozedurale Animation im Renderer):
- **spider** (Grabspinne, swarm, tier 2, nightSlate) — 8-Bein-Silhouette aus
  Prop-Blöcken, hoch/beinig,
- **centipede** (Knochenläufer, charger, tier 4, candleWhite) — Segment-Kette,
  lang/niedrig.

Pflichtlektüre docs/lanes/m11-proc-anim-quadrupede.md gelesen; Rollout-Offenpunkte
übernommen (Kontaktschatten klein/mittig + weicher Außenring, GIF-Vollframes,
Palette-Snap, Frames 1/3 differenzieren, Augen nicht in Schnauzen-/Kiefer-Boxen
verschnitten).

**Board-Karten:** #16620 K1 (Rezept spider) · #16621 K2 (Rezept centipede) ·
#16622 K3 (Probe-Skript) · #16623 K4 (Tests) · #16624 K5 (Abnahme + Doku).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/spider-prop.json` (Commit 644319b9)
- Muster: `assets/recipes/enemies/bog-rat-prop.json` (nur als Template gelesen).
- 15 Box-Parts: Hinterleib (erhöht), Kopf-/Bruststück, Cheliceren (nightMid),
  **4 Glow-Augen in zwei Reihen** (vorne ±0.06 groß, hinten ±0.025 klein — frei
  von der Cheliceren-Box, bog_rat-Lehre: Auge ragt vor die Kopf-Front z 0.25),
  **8 Beine** (4 Beinpaare, duenn 0.045 × 0.36, Huefte y 0.4, Rest-Splay
  `tiltZDeg` ±22 nach außen — neue Part-Eigenschaft der Probe).
- `triangleBudget 180` (15 Boxen × 12) ≤ `MAX_PROP_TRIANGLES` 1500.
- `heightM 0.59` → **`castsShadow: false` passend** (≤ `SHADOW_HEIGHT_M` 0.7,
  Regel `castsShadow == (heightM > 0.7)` wie prop-set.ts; Grabspinne bleibt
  flach genug für swarm/tier 2, radius 6).
- Farbrollen nur aus `src/palette.ts`: nightSlate/nightMid/glow.
- **Animationsspec** `procWalkQuadruped` mit `walkM` + `legPhase` (neu, im
  Rezept): 4 Frames, **Alternierender Tetrupod** — 8 Beine fahren als 4
  Beinpaare (je Segment links+rechts): Beinpaar 1+3 links gemeinsam mit 2+4
  rechts (Phase 0), gespiegelt Phase 1; `legPhase` kodiert die zwei
  Phasengruppen pro Bein. Amplitude `swingDeg 20`, Passing-Pose ±7°, `bodyBobM
  [0.02,0,0.02,0]` auf Stance-Frames, `fps 9` (schneller Swarm-Tier 2).

### K2 — Rezept `assets/recipes/enemies/centipede-prop.json` (Commit a1314399)
- Gleiche Klasse (quadruped, rig none), erkennbar unterschiedlich zur Spinne:
  **lang/niedrig statt hoch/beinig** — Kopf + 6 Segmente (Kette ~1.78 m lang,
  `heightM 0.34`), candleWhite-Knochenpanzer, bone-Beine/Fuehler/Stummelfuesse,
  2 Glow-Augen an der Kopffront (ragen z 0.82..0.86 vor die Kopf-Front).
- `triangleBudget 300` (25 Boxen × 12) ≤ 1500, `castsShadow: false` passend
  (0.34 ≤ 0.7), texelDensity 32.
- **Anim-Spec**: 4 echte Beine (2 Paare kopfnah) im Diagonal-Gang der Klasse
  (`frontLeft`+`hindRight` gegen `frontRight`+`hindLeft`, `swingDeg 24`,
  Passing ±7°), **Segment-Bob gegenphasig zur Kopf-Phase**: `bobScale` je Part
  (Kopf 1, dahinter −0.6/+0.4/−0.3/+0.2/−0.15/+0.1 — alternierend und zur
  Schwanzspitze gedempft), multipliziert mit `bodyBobM [0.015,0,0.015,0]`;
  `fps 11` (charger, speed 64).

### K3 — Probe-Skript `scripts/m11-proc-anim-quadrupede-w2-probe.mjs` (Commit b93a6280)
- **NEU** — fremde Probe-Skripte nicht angefasst (Claims m11-proc-anim-quadrupede,
  -schweber, -sonder). Muster: `scripts/m11-proc-anim-blob-probe.mjs` (Beleg-Pfade,
  Schatten-Rollout, Palette-Snap, Vollframe-GIFs) + Bein-Transformation wie
  `scripts/m11-wolf-proc-probe.mjs` (eingefroren, nur gelesen). Kein Griff in
  `src/render3d/**`: beide Typen aus den Rezept-Parts (Boxen) direkt als rohes
  WebGL2 gebaut; Beinwinkel, Rest-Splay (tiltZDeg), Segment-Bob (bobScale) und
  bodyBobM je Frame aus der Rezept-Spec. Kamera-Fit nach Rezept-Footprint
  (Knochenläufer-Kette ~1.9 m — Pilot-Distanz würde beschneiden).
- Headless-Chrome `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa
  Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe.
  **0 JS-Fehler** (Skript exit 1 bei Fehlern). Keine FPS-Messung → kein `flock`.
- Kontaktschatten: Rollout aus dem Pilot — Ellipse kleiner/mittiger mit weichem
  Außenring; bleibt als Bodenschattierung auch bei `castsShadow false` (das
  Flag steuert nur den Schattenwurf-Pass ab 0.7 m, im Rezept dokumentiert).
- GIFs als **Vollframes** (640×480), Tempo aus der Spec (9 bzw. 11 fps).
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-proc-anim-quadrupede-w2-{spider,centipede}-frame-{0..3}.png`
    + `...-{spider,centipede}.gif` (Palette-Snap, Vollframes, explizit `git add`).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-proc-anim-quadrupede-w2/`
    (PNGs, GIFs, `m11-proc-anim-quadrupede-w2-probe-evidence.json` mit
    Renderer-String, Tri-Schätzung 180/300, jsErrorCount 0).

### K4 — `tests/spider-centipede-proc.test.ts` (Commit 96842d41 — 23 Tests)
- Nach Muster `tests/bog-rat-toad-proc.test.ts`: Rezept lädt (quadruped/rig
  none, ≥ 10 Parts, Glow-Augen + Kopf), Tri-Budget ≤ 1500 + Part-Schätzung ≤
  Budget, prop-set-Regeln (**`castsShadow == (heightM > SHADOW_HEIGHT_M)`**,
  32 Texel/m, Palettenrollen in `src/palette.ts`).
- 4-Frame-Walk-Semantik: volle Schwinge auf Frame 0/2, Passing-Pose (0, Schwinge)
  auf 1/3, Bob auf Stance-Frames, Bein-Pivots sitzen auf Bein-Parts, legPhase
  deckt dieselben Beine ab wie pivotsM.
- Spider-spezifisch: genau 8 Bein-Parts mit Splay nach außen (tiltZDeg ×
  sign(x) > 0), 4 Glow-Augen ohne Schnitt mit der Cheliceren-Box, Tetrupod
  (Beinpaar links/rechts gegenphasig, Segmente 1+3 gegen 2+4 alternierend).
- Centipede-spezifisch: 5-7 Segmente + Kopf, Kette > 4 × heightM (lang/niedrig),
  4 echte Beine im Diagonal-Gang, Segment-Bob gegenphasig (Vorzeichenwechsel
  je Kettenglied) und gedempft (Betrag fällt monoton).
- spider ≠ centipede: Höhe, fps (9 vs 11), Schwinge (20 vs 24), Tri-Budget,
  Farbrollen (nur glow geteilt).
- Ergebnis: **23/23 grün**; `tsc --noEmit` grün; `npm run build` grün (K5).

### K5 — Abnahme
- **art-director-Urteil (1. Runde, 2026-11-29): spider PASS 4/4/4 (Silhouette/
  Animation/Palette), centipede FAIL** — Animation 3/5: Segment-Bob-Welle im
  Render nicht lesbar (bodyBobM 0.015 × bobScale ≤ 0.4 → Kopf ~2–3 px, hinten
  ~1 px, nichts auf Frames 1/3); Beine sauber gegenphasig, Silhouette 4/5,
  Palette 4/5. Weitere Defekte: AA-Fringe (MSAA-Maskenbeleg) an Glow-/Kanten
  beider Typen (#6F9B58/#B8C4C2 bzw. #3D5A38/#22382A, < 300 px/Frame), spider
  hinteres Augenpaar verschmolz mit dem vorderen zu 2 Klumpen.
- **Korrekturrunde (Commit 2a5535ea), alle drei Punkte umgesetzt:**
  1. centipede Welle ×2.5: `walkM.bodyBobM [0.04,-0.012,0.04,-0.012]` (Gegen-Tick
     auf Passing-Frames → Welle läuft in allen 4 Frames), `segmentBobScale
     [1,-0.9,0.7,-0.55,0.4,-0.3,0.22]`, Stummelfuesse tragen die bobScale ihres
     Segments; alle 4 Frames + GIF neu gerendert (Kopf ~5 px Hub, Wellenberg
     wandert sichtbar zum Hinterende).
  2. MSAA aus (`getContext(..., {antialias:false})` im Probe) — Fringe-Pixel
     beseitigt.
  3. spider hintere Augenreihe y 0.5→0.53, z 0.245→0.235, x ±0.025→±0.03 —
     4 Glow-Augen als zwei Reihen lesbar (Kontroll-Zoom
     `~/games/.evidence/m11-proc-anim-quadrupede-w2/s-eye-zoom.png`).
  - Tests nach Wertänderung 23/23 grün (Kriterien: bob[0]==bob[2] ≠ bob[1],
    bob[0] > 0, Skalen alternierend + monoton gedempft — alles weiterhin erfüllt).
- **art-director-Re-Check (2. Runde, 2026-11-29): PASS / PASS — spider 4/4/4,
  centipede 4/4/4 (Silhouette/Animation/Palette)**. Messbelege: Centipede
  Segment-Oberkante Kopf 15–16 px Auf/Ab (Soll ≥ 3 px), Phase gegenläufig auf
  allen 4 Frames, Amplitude gedämpft zum Hinterende (Mitte 9 px, hinten 2–5 px);
  Farbhistogramme: spider 7 Farben (vorher 12), centipede 9 (vorher 14) —
  Fringe-Pixel vollständige beseitigt; 4 Augen als zwei Reihen mit sauberer
  Trennfuge. Beleg-Pfade `shots/abnahme/m11-proc-anim-quadrupede-w2-*`,
  Urteilstext im Subagenten-Protokoll; Evidence
  `~/games/.evidence/m11-proc-anim-quadrupede-w2/`. Ziel ≥ 4 je Typ erreicht,
  keine weitere Korrekturrunde.
- Technik: Renderer RPL-S-iGPU (`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
  OpenGL ES 3.2)`), 0 JS-Fehler, Tri 180/300 ≤ 1500, Palette-Snap 0
  Off-Palette-Pixel, GIF-Tempo 9/11 fps korrekt.
- **Nicht-blockierende Anmerkungen an Folgelanes:** Restklassen (reaper_bat,
  wisp, horror, bomber, treant) sind eigene Folgelanes; Texturierung/Detail
  (32 Texel/m) bleibt Asset-Karte wie beim Wolf-Pilot/Blobs/Quadrupede.

## Offene Punkte
- Platzhalter-Primitive wie beim Wolf-Pilot/Blobs/bog_rat/toad: Texturierung/
  Detail (Fell-/Chitin-Detail, 32 Texel/m) ist eine spätere Asset-Karte, kein
  Rezept-Problem.
- Restklassen (reaper_bat, wisp, horror, bomber, treant) sind NICHT Teil dieser
  Lane — Folgelanes werden separat geschnitten.
- `tiltZDeg` (Rest-Splay) und `bobScale` (Segment-Welle) sind neue optionale
  Part-Eigenschaften der Lane-Probe; das echte render3d-Prop-System übernimmt
  sie erst mit dem Port der Klasse (siehe V2-HD2D-Leitfaden, Port-Phase).
