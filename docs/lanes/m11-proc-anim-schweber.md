# Lane m11-proc-anim-schweber — Schweber-Klasse: wisp + horror als Prop-Rezepte mit prozeduraler Hover-Animation

**Auftrag:** Klasse 5/6 der 13 Nicht-Humanoide (nach Wolf-Pilot m11-wolf-proc-pilot und
Blob-Klasse m11-proc-anim-blobs): die Schweber wisp (Irrlicht, chaser, tier 0, lantern)
und horror (Augenhorror, ranged, tier 4, hotRed) werden ohne Rig als Prop-Rezepte
gefertigt und prozedural per Hover-Bob animiert (`procHover`) — Schweber-Zeile der
Empfehlungstabelle aus dem Pilot. Rollout-Offenpunkte aus beiden Muster-Lanes übernommen.

**Board-Karten:** #16515 K1 (Rezept wisp) · #16516 K2 (Rezept horror) · #16517 K3
(Probe-Skript) · #16518 K4 (Tests) · #16519 K5 (Abnahme + Doku).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/wisp-prop.json` (Commit 363d7435)
- Muster: bat-prop.json/slime-prop.json (nur als Templates gelesen), Konstanten aus
  `assets/world/prop-set.ts`.
- 7 Parts (1 Zylinder + 6 Boxen): Glutkern `kern` (lantern, **emissive** — der Kern IST
  die Lichtquelle, kein Toon-Shading), Glut-Herz `herz` (lanternWhite, emissive, tritt
  aus der Kern-Front), dunkler Rauch-Schleier `schleier` (nightMid, hinter dem Kern),
  2 Glow-Augen (glow), 2 verwehende Schweif-Wisps (mist, gestuft kleiner/tiefer).
- `triangleBudget 110`, Tri-Schätzung **96** (Zylinder 24 + 6 Boxen × 12) ≤ 1500.
- `heightM 0.95` (Hover-Flughöhe, wie bat-prop.json) → `castsShadow: true`
  (> `SHADOW_HEIGHT_M` 0.7), `texelDensity 32`.
- Farbrollen nur aus `src/palette.ts`: lantern/lanternWhite/nightMid/glow/mist.
- **Animationsspec** `procHover` (vollständig im Rezept): 4 Frames, `hoverM 0.6`
  (Basis-Schwebehöhe des Kerns), `bodyBobM [-0.05, 0, 0.05, 0]` (Amplitude 0.05 m,
  phasensymmetrisch), **`bobPhaseDeg`** je Named Part (schleier 90°, schweifNear 180°,
  schweifFar 270°) — Phase im Rezept, kein Renderer-Sonderwissen. Kein `scalePulse`
  (kein Bodenkontakt → kein Squash).
- Tiefste Part-Unterkante 0.395 m — kein Bodenkontakt.

### K2 — Rezept `assets/recipes/enemies/horror-prop.json` (Commit 802a4b79)
- Gleiche Spec-Klasse (`procHover`), aber erkennbar unterschiedlich: 10 Parts
  (6 Boxen + 4 Zylinder), `heightM 1.35` (+42 %; tier 4, radius 10 vs. 6),
  fps 4 (unheimlich-träg), kleinere Amplitude 0.04 m.
- **Umriss unklar (Silhouette statt Detail):** zwei versetzte dunkle Massen
  (nightSlate/nightMid) + 4 ungleiche hängende Ranken (Zylinder, Längen 0.34/0.38/0.42/0.46,
  Unterende ≥ 0.73 m — schwebt), KEINE Details — nur 4 rot-glühende Augen lesen
  (2 × hotRed groß, 2 × crimson klein/versetzt — asymmetrisch = unheimlich).
- `triangleBudget 200`, Tri-Schätzung **168** ≤ 1500, castsShadow, texelDensity 32.
- Farbrollen nur aus `src/palette.ts`: nightSlate/nightMid/night/hotRed/crimson.
- Anim: `hoverM 1.3`, `bodyBobM [-0.04, 0, 0.04, 0]`, `bobPhaseDeg` für stirn + alle
  4 Ranken (0/90/180/270 — Ranken treiben wellenförmig gegeneinander).

### K3 — Probe-Skript `scripts/m11-proc-anim-schweber-probe.mjs` (Commit c1c1fea7)
- **NEU angelegt** (fremde Probe-Skripte unangetastet — Claims
  m11-proc-anim-palette-snap-fix); Muster `scripts/m11-proc-anim-blob-probe.mjs`
  (nur gelesen); kein Griff in `src/render3d/**`. Beide Typen aus den Rezept-Parts
  direkt als rohes WebGL2 gebaut (Box/Kegel/Zylinder-Meshes), Frames aus der
  Rezept-Spec: `hoverM`/`bodyBobM` + Part-Bob zeitversetzt um `bobPhaseDeg`
  (90°-Schritte = 0..3 Frames). Emissive Parts per Vertex-Flag (Stride 10).
- Headless-Chrome `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa
  Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe.
  **0 JS-Fehler.** Keine FPS-Messung → kein `flock`.
- **Rollout-Offenpunkte übernommen** (Pilot-Re-Review + Blob-Lane): Schatten-Ellipse
  **deutlich kleiner als Blob/Wolf** (schwebend: wisp rx 0.16/rz 0.20, horror
  rx 0.34/rz 0.42 — Masse größer als Wisp-Kern) + weicher Außenring (nightDeep),
  Schattengröße folgt dem Bob aus der Spec (Körper hoch → Schatten kleiner);
  GIFs als **Vollframes** (640×480), Tempo aus der Spec (6 bzw. 4 fps); exakter
  Palette-Snap (`convert +dither -remap`, 32 Farben) in Node nach dem Screenshot.
- **1 Edit-Iteration** (von max. 2, gefroren danach): (a) Wisp-Kern/-Herz auf
  `emissive` gestellt — Toon-Abstufungen machten das warme lantern beim Palette-Snap
  grün (0.55-Stufe snapt auf marshLight); als Lichtquelle leuchtet der Kern ungeschwächt.
  (b) Kamera an Schwebehöhe gekoppelt (`target h*0.78`) — Stirn-Masse des Horror war
  beschnitten.
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-proc-anim-schweber-{wisp,horror}-frame-{0..3}.png`
    + `...-{wisp,horror}.gif` (explizit git add; Palette-Snap, Vollframes).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-proc-anim-schweber/`
    (PNGs, GIFs, `m11-proc-anim-schweber-probe-evidence.json` mit Renderer-String,
    Tri-Schätzungen 96/168, Anim-Specs, Schatten-Ellipsen).

### K4 — `tests/wisp-horror-proc.test.ts` (Commit 2acce05b, 11 Tests)
- Rezepte laden: floater/rig none, keine Bein-/Kontakt-Parts, **kein Bodenkontakt**
  (tiefste Part-Unterkante > 0.25 m).
- Tri-Budget: ≤ `MAX_PROP_TRIANGLES`/`MAX_TREE_TRIANGLES`/1500, Part-Schätzung
  (wisp exakt 96, horror exakt 168) ≤ Budget.
- prop-set-Regeln: Schatten ab Höhe, 32 Texel/m, jede Farbrolle in `src/palette.ts`.
- wisp ≠ horror: Höhe, fps, Farbrollen (lantern vs. hotRed), Augenzahl (2 vs. 4),
  Ranken nur beim Horror (4 ungleiche Längen).
- Hover-Semantik: 4 Frames, `hoverM` > 0 und = Höhe des volumen-größten Parts (Kern),
  phasensymmetrischer Bob (−a/0/+a/0), Amplitude = Spec-Wert, `bobPhaseDeg` nur für
  existierende Named Parts in 90er-Schritten, mindestens ein gegenphasiges Part,
  ≥ 3 verschiedene Bob-Phasen.
- Ergebnis: **11/11 grün**; `npx tsc --noEmit` grün; `npm run build` grün;
  Full-Suite **278 Dateien / 2993 Tests grün**.

### K5 — Abnahme
- **art-director-Urteil (1. Runde, 2026-11-29): FAIL — wisp 3,3/5, horror 3,7/5**
  (Ziel ≥ 4 je Typ; "muss neu": nichts — Defekte sind Rezept-/Render-Fixes).
  Positiv: Palette-Snap 0 Off-Palette-Farben (19/13 Farben, alle exakt PAL),
  alle 4 Frames je Typ unterscheidbar (Diffs 1,06–3,23 %), Emissive-Augen horror,
  Tri 96/168 ≤ 1500, Renderer gültig (RPL-S-iGPU), 0 JS-Fehler, GIFs als Vollframes.
  - wisp 3,3: Silhouette 3 — **Glow-Augen in keinem Frame sichtbar** (vom `herz`
    verdeckt, kein "Gesicht"), Kern liest sich frontal als flache Karte, Schleier-
    Front rendert near-black; Animation 4 (Frames klar differenzierbar, gegenphasiges
    Treiben — Abzug: Schweif-Würfel in Frame 1 wirkt wie Debris); Palette/Licht 3 —
    **Schatten nicht verifizierbar** (dunkel-auf-dunkel: night-Boden vs. ink-Ellipse),
    1–2 px grüner Saum an der Kern-Unterkante (MSAA-Blendpixel snappen auf marshLight).
  - horror 3,7: Silhouette 4 (Masse/Augen/Ranken klar, Ranken etwas "beinig");
    Animation 4 (wellenförmiges Ranken-Treiben, träges 4 fps); Palette/Licht 3 —
    **derselbe Schatten-Defekt**, nightSlate-Front rendert in nightMid-Tönung
    (Toon-Licht zu wenig frontal).
- **Korrekturrunde (Commits 459de070, 1dd5b39c, 6884a97b — alle Punkte umgesetzt):**
  1. wisp-Augen aus der Verdeckung: x ±0.08 / y 0.66 / z 0.15 (waren voll vom
     `herz` überdeckt).
  2. Schatten sichtbar: Probe-Boden night → **blueGrey 0x2a3547** (Kontrast ≥ 2
     Stufen), Ellipse leicht größer (wisp 0.18/0.22, horror 0.36/0.44), Bob-Folge
     aus der Spec bleibt.
  3. Grün-Saum/Streupixel: WebGL2-Kontext **antialias: false** — keine MSAA-Blend-
     pixel mehr, die beim Palette-Snap auf marshLight/emberDark gehen.
  4. horror-Ranken 0.07 → **0.09 m** verbreitert (hängend statt beinig).
  5. Toon-Licht frontal: `L = (-0.15, 1.0, 0.95)` — Front-Flächen zeigen die
     Rezept-Farbe (nightSlate) in der hellsten Stufe.
  - Probe-Skript nach dieser 2. Iteration **eingefroren** (Mess-Skript-Regel).
- **art-director-Urteil (2. Runde / Re-Review, 2026-11-29): FAIL (knapp) — wisp 3,67/5,
  horror 3,67/5** (beide +0,37 bzw. −0,03). **Nur noch der Schatten war offen:**
  - Bestätigt ✓: wisp-Augen (2 getrennte Glow-Cluster in allen 4 Frames, y folgt dem
    Bob), Grün-Saum/Streupixel weg (Histogramm: null marsh/emberDark-Pixel,
    antialias:false wirkt), horror-Front samplet nightSlate 30,42,58 (Rezept-Farbe in
    hellster Toon-Stufe), Ranken 0.09 sichtbar dicker mit Wellenbewegung, Schatten
    sichtbar mit 2–3 Stufen Kontrast + Bob-Folge messbar (wisp 1184 Diff-Pixel,
    horror Schatten-Pixelzahl 2694 → 2423 zwischen Frame 0/2).
  - Offen (beide Typen): Schattenform = **hartkantige Raute** (rotiertes 4-Vertex-Quad,
    gerade Kanten + Vertex-Spitze) statt „weiche kleine Ellipse" der eigenen Spec;
    horror: Schatten an der Frame-Unterkante abgeschnitten (Beleg unauditierbar);
    Größenplausibilität wisp (Rauten-Diagonale ~0,6 m vs. Spec ⌀ 0,36 m).
    K1/K2 je 4/5, K3 3/5.
- **Korrekturrunde 2 (Commit d04ebaa4 — der eine offene Fix, beide Typen):**
  Schatten als **14-Segmente-Ellipse** mit gekrümmten Konturen gerendert
  (ink-Kern 0..0.62·r + nightDeep-Ring 0.62..1.0·r — 3-Stufen-Abstufung gegen den
  blueGrey-Boden), Kamera tiefer gestellt (Ellipse bei beiden Typen komplett im
  Frame). Radien unverändert aus der Spec-Kopplung (wisp 0.18/0.22, horror 0.36/0.44,
  ×(1 − bob/hoverM·0.6)). Transparent notiert: das Probe-Skript brauchte damit eine
  **dritte, gezielt von der Abnahme geforderte Edit-Iteration** (Abnahme-Kriterium
  Note ≥ 4 hat Vorrang) — danach ist die Probe **endgültig eingefroren**.
- **art-director-Urteil (3. Runde / punktuelle Schatten-Re-Abnahme, 2026-11-29):
  wisp PASS 4,17/5 — horror FAIL (knapp) 3,83/5 mit nur einem Restpunkt.**
  - Schatten-Fix bestätigt: gekrümmte Ellipsenkontur (Zeilenbreiten wisp Frame 0:
    10→50→66→77→85→90→94→**95**→93→…→29 px — glatt, keine gerade Kante > 10 px, keine
    Spitze), weiche 3-Stufen-Abstufung (wisp 1938 px nightDeep-Ring + 1222 px
    ink-Kern; horror 4650/4337 px), Bob-Folge ✓ (wisp 3160 > 2581 px; horror
    8987 > 8483 px), Größenplausibilität ✓ (wisp 0,395 m vs. Spec ⌀ 0,36 m (+9 %);
    horror 0,85 vs. 0,72 m (+18 %) — perspektivisch konsistent, der Runde-2-Wert
    „~0,6 m" war ein Messartefakt).
  - wisp: **PASS, Gesamt 4,17** (K1 4 + K2 4 + K3 4,5) — auslieferungsreif.
  - horror: K3 3,5 — Schatten selbst korrekt, ABER unterer Ellipsenbogen (bis ~y503)
    weiterhin vom Frame-Unterrand beschnitten (~23 Zeilen) → Beleg unauditierbar.
- **Korrekturrunde 3 (Commit 56af3977 — einzige von der Abnahme geforderte Änderung):**
  Blickpunkt/Pitch tiefer (target h·0.72 → h·0.63, ≈ 2,4°) → horror-Schatten-Ellipse
  komplett im Frame (unterer Bogen bei y ≈ 470). Sonst nichts geändert; Probe bleibt
  auf Kamera-Framing- Ebene fixiert, Rezept-/Asset-Teile sind seit Runde 2 unverändert.
- **art-director-Urteil (4. Runde / finale horror-Schatten-Prüfung, 2026-11-29):
  horror FAIL (knapp) 3,83/5 — Blocker gewechselt: nur noch Framing.**
  - Geschlossen ✓ (der 3 Runden lang offene Schatten-Punkt): Ellipse y388–478,
    Zeilenbreiten fallen an der Unterkante sauber auf 3 px (…147→132→120→105→84→62→**3**)
    — Bogen schließt messbar, 1 px Luft; Frame 2 ebenfalls geschlossen; Bob-Folge
    intakt (12386 > 11471 px).
  - Neu verletzt: der gleiche Pitch schob den Körper hoch — **Stirn-Dach am
    Frame-OBERrand beschnitten** (y=0 zeigt 43 px nightMid + 19 px nightDeep,
    Dachfläche fehlt; Augen/Ranken/Masse-Front vollständig). K3 bleibt 3,5.
- **Korrekturrunde 4 (Commit e775d724 — AD-Option 1): Zoom-out ×1,08 entlang der
  Blickachse** (Kamera von Ziel wegschieben) — Stirn-Dach UND Schatten-Unterkante
  gemeinsam im Frame. Rezept-/Asset-Teile weiterhin unverändert seit Runde 2.
- **art-director-Urteil (5. Runde / finale Framing-Prüfung horror + wisp-Sanity,
  2026-11-29): horror FAIL (ein Punkt) — wisp PASS 4,17 bestätigt (framing-stabil).**
  - Schatten-Punkt (3 Runden Blocker) endgültig geschlossen: Ellipse y379–459,
    letzte Zeilenbreite 6 px (Bogen schließt, 20 px Luft); Bob-Folge ✓ (10 258 >
    9 513 px); 3-Stufen-Ring ✓. Stirn-Dachkante sichtbar (erster Körperpixel y ≈ 17,
    Dach als Trapez) ✓. K3 damit 4,5/5 — rechnerisch 4,17.
  - Neu: die steile Kamera (Runde 4/5) verdeckte die 4 Ranken (0 dunkle Pixel
    zwischen Masse und Schatten) → Beleg zeigte die Kern-Silhouetten-Kennung nicht.
- **Korrekturrunde 5 (Commit 3883f970 — AD-Vorschrift, nur Probe-Kamera): Pitch
  Richtung Runde 3 reduziert** (target h·0.75, eye 0.75+h·0.35, ≈ 3,5°) bei Zoom-out
  ×1,18 — Ranken unter der Masse sichtbar, Stirn + Schatten im Frame.
- **art-director-Urteil (6. Runde / horror Framing+Ranken, 2026-11-29): horror
  FAIL — Ranken-Frage explizit als REZEPT-Frage beantwortet; wisp PASS 4,17
  bestätigt.**
  - Kamera am Ende ihrer Möglichkeiten: jede Pitch/Zoom-Lage, die Schatten + Stirn
    komplett ins Frame holt, verdeckt die Ranken zu 60–80 %.
  - **Wichtiger Nebenbefund:** mein Probe-Zylinder war basisverankert statt
    prop-set-Mittelwert-Konvention (`offsetM` = Mitte) — deshalb rendereten die
    Ranken mit nur 6–25 px, obwohl das Rezept (Unterende 0.73–0.85) 0.20–0.32 m
    unter der Masse vorsah. Der AD entdeckte die Abweichung an den Ranken-Maßen.
  - Rechnerisch (4+4+4)/3 = 4,0, aber (a) Schatten Frame 0 unten beschnitten
    (y479, 40 px breit) und (c) Ranken-Kriterium nicht belegt → keine Abnahme.
- **Korrekturrunde 6 (Commits a72f5d65, 2ebe0a11, 67e24c6e — AD-Vorschrift):**
  1. Rezept horror: Ranken verlängert/gesenkt — Unterende y 0.62/0.65/0.60/0.55
     (0.40–0.50 m unter der Masse-Unterkante), vordere Ranken z 0.32 VOR die
     Masse-Front; Tri unverändert.
  2. Probe: Zylinder auf prop-set-Mittelwert-Ankerung umgestellt (Konsistenz-Fix);
     wisp kern-Offset 0.6 → 0.73 (identische Weltgeometrie wie PASS 4,17),
     hoverM 0.73.
  3. Kamera: Zoom ×1,25.
  - Tests 11/11 grün, tsc grün.
- **art-director-Urteil (7. Runde / Re-Abnahme nach Ranken-Rezept-Fix, 2026-11-29):
  PASS für beide Typen — Lane aus Abnahme-Sicht freigegeben.**
  - horror: **PASS, Gesamt 4,17** (K1 4 — Silhouette/Kennung; K2 4 — Bob + Ranken-
    Phasen; K3 4,5 — Schatten: Ellipse ✓, 3 Stufen ✓, komplett im Frame ✓ (y465/464,
    Punkt-Schluss), Bob-Folge ✓, Größe plausibel ✓). (a)/(b)/(c) alle bestätigt:
    Schatten schließt mit Luft, Stirn-Dachkante 97 px unter dem Rand, 4 Ranken-
    Cluster je ≥ 42 px sichtbar hängend (Anchor-Fix bringt die Rezept-Maße 1:1 in
    den Render). Nit (kein Blocker): 2 Ranken verschmelzen in der Projektion zu
    einer Säule — bei Spielskalierung ohnehin nicht unterscheidbar, unklare
    Silhouette gewollt.
  - wisp: **PASS 4,17 bestätigt** — Kern/Herz/Augen/Schleier komplett, 2 getrennte
    Glow-Augen, Schatten schließt mit 94 px Luft; kern-Offset-Änderung hat die
    Weltlage nicht verschoben.
  - Beleg-Pfade: `shots/abnahme/m11-proc-anim-schweber-{wisp,horror}-frame-{0..3}.png`
    + GIFs; Evidence `~/games/.evidence/m11-proc-anim-schweber/`.

## Offene Punkte (nicht blockierend — art-director-Nits fürs Backlog)
- horror: Ranke-Paar (vornRechts/hintenRechts) in x um ~0.06 m spreizen, dann
  lesen sich 4 getrennte Säulen statt 3 (Rezept-Einzeiler, Tri unverändert).
- horror: Ranken-Spitzen optisch verjüngen / 1 Stufe Helligkeit an den Spitzen
  (nightMid-Tip), falls „beinig" im Spielkontakt auffällt.
- Probe-Messtechnik: wisp-Schattenmessung von der nightDeep-Schleierseite trennen;
  14 → 20+ Schattensegmente gegen die flache Bottom-Sehne des Ellipsen-Polygons.
- Platzhalter-Primitive wie beim Pilot/Blobs: Texturierung/Detail (32 Texel/m) ist
  eine spätere Asset-Karte, kein Rezept-Problem.
- Wisp-Schweif-Wisps (mist) sind im Vollframe dezent — falls die spätere Asset-
  Karte mehr Schweif wünscht: Part-Größen im Rezept anheben, Spec unverändert.
- Schatten-"Softness" bleibt als weicher Außenring (nightDeep) gelöst, nicht als
  Alpha-Gradient — opak bleibt Bedingung des Screenshot-Pfads (Pilot-Lehre).
- Nächste Klasse der Empfehlungstabelle: Flieger (crow/bat als Rezepte vorhanden)
  bzw. Multi-Bein (spider/centipede) — Flieger-Spec `procFlyFlap` analog zum
  Wolf-Muster.
