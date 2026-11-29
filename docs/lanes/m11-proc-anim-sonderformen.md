# Lane m11-proc-anim-sonderformen — Sonderformen: bomber + treant als Prop-Rezepte mit prozeduraler Animation

**Auftrag:** die zwei Sonderformen der 13 Nicht-Humanoide (bomber, treant) als Prop-Rezepte
ohne Rig mit prozeduraler Animation — letzter Klassenblock der proc-anim-Rolle nach
Wolf-Pilot (docs/lanes/m11-wolf-proc-pilot.md, art-director-Freigabe des Prop-Rezept-Wegs)
und Blob-Klasse (docs/lanes/m11-proc-anim-blobs.md). Lead-Entscheid 2026-11-28T23:04Z
Option 1 (Prop-Rezept ohne Rig + prozedurale Animation im Renderer).

**Board-Karten:** #16455 K1 (Rezept bomber) · #16456 K2 (Rezept treant) · #16457 K3
(Probe-Skript) · #16458 K4 (Tests) · #16459 K5 (Abnahme + Doku).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/bomber-prop.json` (Commit eb5c06be)
- Muster: `assets/recipes/enemies/wolf-prop.json` + `slime-prop.json` (nur als Template gelesen).
- 12 Parts: Pilzhut (Kegel flame) + Hut-Rand (emberOrange) + Stiel/Rumpf (Zylinder
  emberBrown), Sporen-Pustel (flameBright), 4 kurze Stummelbeine (emberShadow, ≤ 0.14 m),
  Glow-Augen unter dem Hutrand, **Zünder-Kern** (glow, tritt aus einem night-Spalt im
  Stiel hervor) — kein Humanoid-Rig, keine langen Beine.
- `triangleBudget 156` (1 Zylinder 24 + 2 Kegel 24 + 9 Boxen 108) ≤ `MAX_PROP_TRIANGLES` 1500.
- `heightM 0.72` → `castsShadow: true`, `texelDensity 32`, `shadowM` (rx 0.3 / rz 0.34)
  als Daten im Rezept (Pilot-Rollout: Schatten kleiner/mittig).
- Farbrollen nur aus `src/palette.ts` (flame = C.flame des Typs).
- **Animationsspec** `procWalkStubby` (vollständig im Rezept): hastiger 4-Frame-Schritt,
  Diagonal-Gang (`legPhase`, ±26° voll / ±8° Passing, fps 10 — trippelnd), `bodyBobM`
  auf Stance-Frames + **Zünder-Puls** `pulseM` [1.0, 1.18, 1.0, 0.84] um `pulsePivotM`
  auf der Part-Gruppe `fuseCore` — asynchron zum Schritt (Peak Frame 1, Absenkung
  Frame 3).

### K2 — Rezept `assets/recipes/enemies/treant-prop.json` (Commits cfbafcc7, 3983fad8)
- 13 Parts: Stamm-Basisband (emberShadow, dunkel geerdet) + Stamm unten/oben (Zylinder-
  Stufen emberBrown), Moos-Krone (Kegel mossDark + Unterseite mossNight), je 2 Äste
  (emberBrown-Zylinder + mossDark-Spitzen, Gruppen `branchLeft`/`branchRight`),
  2 Wurzel-Füße (emberDark, Gruppen `rootLeft`/`rootRight`), Glow-Hohlaugen, Moos-Tuft.
- `triangleBudget 228` (5 Zylinder 120 + 1 Kegel 12 + 8 Boxen 96) ≤ 1500.
- `heightM 2.1` (Baum vs. Pilz > 2×), castsShadow, texelDensity 32, shadowM rx 0.55/rz 0.62.
- **Korrektur nach eigener Probe-Sichtprüfung (3983fad8):** Stamm initially emberShadow
  (= Typfarbe) versank im dunklen Toon-Step → las sich als schwarzer Pfeiler; jetzt
  emberBrown mit emberShadow nur als Basisband. Ast-Spitzen nach außen (±0.42) gesetzt,
  damit das Ast-Schwingen lesbar wird; swayM ±9°/±3° → ±14°/±5°.
- **Animationsspec** `procSwayStep` (vollständig im Rezept): schwerer Wank-Schritt —
  Wurzel-Füße langsam/klein (±10°/±4°, fps 5), `bodyRollDeg` [2.5, 0, −2.5, 0] um den
  Boden-Punkt (Wanken) + `bodyBobM`, **Ast-Schwingen** `swayM` ±14°/±5° gegenphasig
  zum Schritt um die Ast-Basis-Pivots (z-Achse).

### K3 — Probe-Skript `scripts/m11-proc-anim-sonder-probe.mjs` (Commit e86a95ac)
- Muster: `scripts/m11-proc-anim-blob-probe.mjs` (nur gelesen); **kein Griff in
  `src/render3d/**`**: beide Typen aus den Rezept-Parts direkt als rohes WebGL2 gebaut
  (Box/Kegel/Zylinder-Meshes), Transform je Frame aus der Spec: Bein-Rotation um
  `legPivotsM` (x-Achse), Ast-Rotation um `swayPivotsM` (z-Achse), Zünder-Skalierung
  um `pulsePivotM`, `bodyRollDeg` um den Boden — alles datengetrieben aus dem Rezept.
- Headless-Chrome `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa Intel(R)
  Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe. **0 JS-Fehler.**
  Keine FPS-Messung → kein `flock`.
- Pilot-Rollout übernommen: Kontaktschatten opak (ink) + weicher Außenring (nightDeep),
  GIFs als Vollframes (640×480, Tempo aus der Spec: 10 bzw. 5 fps), exakter Palette-Snap
  (`convert +dither -remap` auf die 32 Farben aus `src/palette.ts`).
- Licht-Korrektur (1 von max. 2 Probe-Iterationen): Toon-Licht `L = (0.3, 0.75, 0.9)`
  von vorn-rechts — die Kamera sieht die +x/+z-Flächen; beim Blob-Licht (−0.3, 1, 0.75)
  lagen genau diese Flächen im dunklen Step (Treant-Stamm schwarz).
- Kamera-Distanz skaliert mit `heightM` (kleiner Pilz und 2.1-m-Baum füllen beide das Frame).
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-proc-anim-sonder-{bomber,treant}-frame-{0..3}.png`
    + `m11-proc-anim-sonder-{bomber,treant}.gif` (Palette-Snap, Vollframes).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-proc-anim-sonderformen/`
    (PNGs, GIFs, `m11-proc-anim-sonder-probe-evidence.json` mit Renderer-String,
    Tri-Schätzung 156/228, Anim-Specs, jsErrorCount 0).

### K4 — `tests/bomber-treant-proc.test.ts` (Commit 7932a538, 12 Tests)
- Rezepte laden: rig=none, Part-Gruppen (bomber: 4 Stummelbeine ≤ 0.2 m + fuseCore +
  Pilz-Hut/Stiel; treant: Stamm-Zylinder-Stufen, Äste, Wurzel-Füße), genau 2 Glow-Augen.
- Tri-Budget: 156/228 exakt ≤ `MAX_PROP_TRIANGLES`/`MAX_TREE_TRIANGLES`, Part-Schätzung ≤ Budget.
- prop-set-Regeln: Schatten ab Höhe, 32 Texel/m, jede Farbrolle in `src/palette.ts`.
- Unterscheidbarkeit: Höhe > 2×, fps hastig > träge, Farbrollen (flame vs. emberShadow/mossDark).
- 4-Frame-Semantik bomber: Diagonal-Paare gleichphasig/entgegengesetzt (`Object.is` wie
  Wolf-Test), volle Schwinge > Passing-Pose > 0 (keine 2-Pose-Identität), Zünder-Puls
  Peak Frame 1 / Absenkung Frame 3 / neutral 0+2, ≥ 3 verschiedene Posen.
- 4-Frame-Semantik treant: kleinere Winkel + trägere fps als bomber, `bodyRollDeg`
  gegenphasig nur auf Stance-Frames, swayM gegenphasig mit spiegelbildlichen
  Passing-Posen (wie Wolf ±6°), ≥ 3 verschiedene Posen.
- Ergebnis: 12/12 grün; `tsc --noEmit` grün; `npm run build` grün;
  **Full-Suite 278 Dateien / 2994 Tests grün** (keine Parallel-Lane-Race diesmal).

### K5 — Abnahme
- **art-director-Urteil (1. Runde, 2026-11-29): bomber PASS 4,0 — treant FAIL 2,7.**
  - bomber: Silhouette 4 (Pilz-Läufer klar lesbar; Mangel: Sporen-Pustel schwebte mit
    Spalt über der Hutspitze), Animation 4,5 (4 Frames md5/RMSE-verschieden, Zünder-Puls
    messbar: Glow-Pixel 542→670→542→430 spec-konform), Palette/Licht 4 (0 Off-Palette,
    Abzug: Schatten als harte Raute ohne weichen Ring).
  - treant: Silhouette 2 (**schwebender Stamm** in allen Frames — „Tannen-Ballon über
    einem Stumpf"), Animation 3 (sway/Roll sichtbar, aber vom Floating überdeckt),
    Palette/Licht 3 (Snap exakt, aber Fuß-Topflächen kippen per Toon+Snap ins Blutrote).
  - Diagnose: Rezeptdaten konsistent — Fehler im Probe-Renderer: **Zylinder-Meshes sind
    basisverankert (offsetM = Unterkante), Boxen zentriert**; die Stamm-Offsets lagen
    ~0,375 m zu hoch. Bomber traf es nur zufällig nicht (Stiel-Offset passierte zufällig).
- **Korrekturrunde (Commit d2d7923d, alle 5 Punkte der 1. Runde umgesetzt):**
  1. Stamm-Offsets auf Basis-Verankerung umgestellt: Basisband ab y=0 ([0.4, 0.35, 0.4],
     offset [0,0,0]), Stamm unten offset 0.2 / oben offset 0.8 → Stamm reicht bis y=0;
     Zylinder-Hinweis im Rezept-`animation.note` dokumentiert.
  2. Wurzel-Füße emberShadow→emberBrown (Topfläche kippt nicht mehr ins Blutrote).
  3. legPhase der Wurzel-Füße ±10°/±4° → ±14°/±5° (nach Fix 1 gesichtet: Schritt lesbar).
  4. bomber-Pustel offset y 0.6 → 0.55 (Basis schneidet Hut-Apex, kein Schwebe-Spalt).
  5. Kontaktschatten als echte Ellipse (12-Segment-Dreiecksfächer) mit weichem
     nightDeep-Außenring statt rotiertem Quad — Pilot-Nachbesserung umgesetzt (beide Typen).
  - Nach der Korrektur: 12/12 Tests grün, Probe 0 JS-Fehler, iGPU (RPL-S).
- **art-director-Urteil (2. Runde, Re-Review, 2026-11-29): PASS — bomber 4,5, treant 4,3**
  (Ziel ≥ 4 je Typ erreicht; „muss neu": nichts, „nachbessern": nichts Blockierendes).
  - bomber: Silhouette 4,5 (Pustel sitzt, Kern/Augen deutlich), Animation 4,5 (md5/RMSE
    distinkt, f0↔f2 478 = klare Beinposen; Zünder-Puls 542/670/542/430 px = spec-exakt),
    Palette/Licht 4,5 (0 Off-Palette, Ellipsen-Schatten mit weichem Ring).
  - treant: Silhouette 4 (Stamm durchgehend bis y=0 in allen Frames + GIF, „Baum-Wächter
    wieder vollständig verbunden"), Animation 4,5 (Wank-Schritt ±14°/±5° sichtbar,
    Ast-Schwingen gegenphasig, f0↔f2 1730), Palette/Licht 4,5 (Füße ohne Blutrot,
    0 Off-Palette, Schatten mittig mit Ring).
  - Technische Vorprüfung: iGPU-Renderer (RPL-S), 0 JS-Fehler, Palette-Snap 0
    Off-Palette-Farben (19 Unique-Farben/Frame, alle exakt Palettenwerte), Tri 156/228 ≤ 1500.
  - **Freigabe:** Weg „Prop-Rezept ohne Rig + prozedurale Sonderform-Animation
    (procWalkStubby, procSwayStep)" für die Sonderformen bestätigt — Lane abnahmereif.
  - Nicht-blockierende Anmerkungen für den Rollout (3 Stück): ① AA-Randpixel an
    Glow-Parts im 4×-Zoom (bekannt aus blobs), ② 12-Segment-Schattenfächer bei starker
    Vergrößerung leicht facettiert (ggf. 16 Segmente beim nächsten Probe-Touch),
    ③ Kamera-Framing bomber (Fern) vs. treant (Nah) für künftige Beleg-Serien vereinheitlichen.

## Übergabe an die proc-anim-Folge

- Mit bomber + treant sind die Sonderformen abgedeckt; **bleibt danach nur noch
  spider/centipede/reaper_bat (Flieger-Klasse, Muster m11-proc-anim-flieger) als letzte
  proc-anim-Folgelane** (Hinweis an Dora).
- Reusable Muster aus dieser Lane: (a) Part-`group`-Tags + `legPivotsM/legPhase` (x-Achse),
  `swayPivotsM/swayM` (z-Achse), `pulseGroup/pulsePivotM/pulseM` (Skalierung),
  `bodyRollDeg/bodyRollPivotM` (Wanken) — alle im Rezept, Renderer bleibt generisch;
  (b) `shadowM` als Rezept-Daten; (c) Toon-Licht von der Kameraseite
  (`L = (0.3, 0.75, 0.9)` bei Blick von vorn-rechts), sonst versinken Front-Flächen
  im dunklen Step.

## Offene Punkte
- Platzhalter-Primitive (Boxen/Kegel/Zylinder) wie beim Wolf-Pilot und den Blobs:
  Texturierung/Detail (32 Texel/m) ist eine spätere Asset-Karte.
- Nicht-blockierende Anmerkungen aus der Abnahme (2. Runde): AA-Randpixel an Glow-Parts
  im 4×-Zoom; 12-Segment-Schattenfächer bei starker Vergrößerung leicht facettiert;
  Kamera-Framing für Beleg-Serien vereinheitlichen.
- **Stolperfalle dokumentiert:** Zylinder-Meshes im Probe-Renderpfad sind basisverankert
  (offsetM = Unterkante), Boxen zentriert — Offsets müssen das berücksichtigen
  (art-director-FAIL-Runde 1: schwebender Treant-Stamm). Für künftige Rezept-Lanes
  (Flieger-Klasse) einplanen.
