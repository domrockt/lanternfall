# Lane m11-wolf-proc-pilot — Pilot: Nicht-Humanoid als Prop-Rezept + prozedurale Animation

**Auftrag:** Lead-Entscheid 2026-11-28T23:04Z (Fragen an Dom.md, Option 1): der Schattenwolf
(`src/data/enemies.ts#wolf`, charger, tier 2) wird **ohne Biped-Rig** als Prop-Rezept gefertigt und
prozedural animiert (4-Bein-Walk-Zyklus). Grundlage: `docs/lanes/m11-assets-enemies.md` K4
(14 Nicht-Humanoide an der Rig-Grenze).

**Board-Karten:** #15675 K1 (Rezept) · #15676 K2 (Probe-Skript) · #15677 K3 (Tests) · #15678 K4 (Abnahme + Empfehlung).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/wolf-prop.json` (Commit 1bebf9bb)
- Muster: `assets/world/prop-set.ts` (nur gelesen): Parts als `shape/sizeM/offsetM/colorRole`.
- 13 Parts (Torso, Brust, Kopf, Schnauze, 2 Ohren, Schweif, **4 Beine**, 2 Glow-Augen).
- `triangleBudget: 168` (Schätzung aus Parts: 10 Boxen×12 + 2 Kegel×12 + 1 Zylinder 6-Seg 24)
  ≤ `MAX_PROP_TRIANGLES` 1500, ≤ `MAX_TREE_TRIANGLES` 3000.
- `heightM 0.72` → `castsShadow: true` (> `SHADOW_HEIGHT_M` 0.7), `texelDensity: 32`.
- Farbrollen nur aus `src/palette.ts` (blueGrey/nightSlate/night/glow).
- **Animationsspec** `procWalkQuadruped`: 4 Frames, Diagonal-Gang — `frontLeft`+`hindRight`
  gegenphasig zu `frontRight`+`hindLeft` (±22°), Körper-Bob alternierend (0/0.025 m).

### K2 — Probe-Skript `scripts/m11-wolf-proc-probe.mjs` (Commit 6160d3a0)
- Muster `src/worldgen/preview/shoot.mjs` (nur gelesen); **kein Griff in `src/render3d/**`**:
  der Wolf wird aus den Rezept-Parts direkt als rohes WebGL2 gebaut (Box/Kegel/Zylinder-Meshes),
  Beinwinkel je Frame aus der Animationsspec im Rezept. Kein Vite-Dev-Server nötig.
- Headless-Chrome mit `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa Intel(R)
  Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe, 0 JS-Fehler.
- Keine FPS-Messung → kein `flock`.
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-wolf-proc-frame-{0..3}.png` + `m11-wolf-proc-walk.gif`
    (32 Palettenfarben, 2× nearest, 8 fps).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-wolf-proc-pilot/` (PNGs, GIF,
    `m11-wolf-proc-probe-evidence.json` mit Renderer-String).

### K3 — `tests/wolf-proc.test.ts` (Commit b457eb23, 6 Tests)
- Rezept lädt: id/class/rig=none, ≥8 Parts, genau 4 Beine.
- Tri-Budget: `triangleBudget` ≤ `MAX_PROP_TRIANGLES` und Part-Schätzung ≤ Budget.
- prop-set-Regeln: Schatten ab Höhe, 32 Texel/m, jede Farbrolle in `src/palette.ts`.
- Anim-Spec: 4 Frames, alle 4 Beine mit |Winkel| ≤ `swingDeg`, Diagonalpaare gleichphasig und
  gegeneinander entgegengesetzt (`toBeCloseTo` wegen `+0`/`-0` unter `Object.is`), volle Schwinge
  in Frame 0/2, Bob-Alteration.
- Ergebnis: 6/6 grün; `tsc --noEmit` grün; **Full-Suite 262 Dateien / 2803 Tests grün**;
  `npm run build` grün.

### K4 — Abnahme
- art-director-Urteil (1. Runde, 2026-11-28): **FAIL 3/5** — Silhouette/Kennung erfüllt
  (Vierbeiner, Kopf/Schnauze, Ohren, Schweif, Glow-Augen), aber: Beine im Boden
  unsichtbar + kein Kontaktschatten, Frames 1/3 identisch (effektiv 2-Pose-Zyklus),
  Off-Palette-Näherungen im PNG-Output, Schweif als senkrechte "Antenne".
- **Korrekturrunde** (Commit 9328006d, alle 6 Punkte umgesetzt):
  1. Kontaktschatten: opake `ink`-Ellipse, Verdeckung per Depth-Test (Falle: Canvas-
     Alpha-Kompositing hellt halbtransparente Pixel beim Screenshot über den Seiten-
     hintergrund auf → Blend im Framebuffer verworfen, Schatten opak).
  2. Beine `blueGrey` (≥ 2 Palettenstufen über Boden `night`).
  3. Exakter Palette-Snap: `convert +dither -remap` auf die 32 Farben aus `src/palette.ts`
     (Pixel-Check: `fogBlue #3A4A5C` / `night #101724` exakt).
  4. Frames 1/3 differenzieren: ±6° Passing-Pose, Schweif-Yaw ±9°, Bob auf Stance-Frames.
  5. Schweif 35° nach hinten (`tailRestTiltDeg` im Rezept) + Yaw-Phase je Frame.
  6. Ohr-Kegel in die Kopf-Box versenkt (Basis y 0.68 < Kopf-Top 0.69).
  - Zusätzlich Bugfix im Probe-Skript: `depthMask`-Leak aus dem Schatten-Pass vereitelte
    den `DEPTH`-Clear der Folgerames (Body verschwand in Frames 2/3).
- art-director-Urteil (2. Runde, Re-Review): **PASS 4/5** — alle 6 Korrekturpunkte
  bestätigt (Kontaktschatten verankert am Boden, Beine ≥ 2 Stufen über Boden,
  Histogramm: 12 Farben, **alle exakt Palettenwerte / 0 Off-Palette-Pixel**, Frames 1/3
  md5-verschieden mit sichtbarem Schweif-Yaw, Schweif liest sich als Schweif, Ohren
  sitzen). Kriterien 1–3 (Silhouette, Gangart, Palette/Licht) hart erfüllt.
  Nicht-blockierende Nachbesserungen für den Rollout auf die 13 Nachfolger:
  Schatten-Ellipse ~15 % kleiner und mittiger/weicher; GIF-Crops vereinheitlichen
  (Beleg-Hygiene). "Muss neu": nichts.
- **Freigabe (art-director):** Der Weg "Prop-Rezept ohne Biped-Rig, prozeduraler
  4-Bein-Walk" ist für die übrigen 13 Nicht-Humanoide freigegeben.
- Probe-Skript ist **eingefroren** (Supervisor-Steer 28.11.): finaler Stand = Commit 9328006d.

## Empfehlung für die übrigen 13 Nicht-Humanoide (m11-assets-enemies.md K4)

Der Pilot zeigt: der Weg "Prop-Rezept ohne Rig + prozedurale Animation" funktioniert
für Quadrupede — Rezept-Spec (Parts + Pivots + Winkel je Frame), Renderer baut Parts
als Primitive, Walk entsteht aus Daten, Tri-Budget klein (168 von 1500).
**Art-director-Freigabe (PASS 4/5): Weg für die 13 Nachfolger freigegeben.**
Empfehlung je Klasse:

| Klasse | Typen | Empfehlung |
|---|---|---|
| Quadrupede | bog_rat, wolf, ghoul(?), centipede*(Segment) | **Prop-Rezept + prozeduraler Diagonal-Gang** wie wolf-prop.json (Parts, Pivots, `legAnglesDeg`); Wolf-Rezept als Template kopieren, Proportionen/Farbrollen je Typ ändern. |
| Multi-Bein | spider, centipede | Machbar ohne Rig: Beine als Parts, Phasen-Muster pro Beinpaar in der Anim-Spec (`phase`-Map statt fester 2-Paar-Verteilung); centipede als Segmentkette (Kette aus Prop-Parts, Sine-Welle über Segmente). |
| Blob/Splitter | slime, mudling, abom | Einfachster Fall: kein Rig ohnehin — Squash/Stretch als `bodyBobM`/`scalePulse` pro Frame; Rezept braucht nur 1-3 Parts. |
| Schweber | wisp, banshee, wraith | Hover: kein Bodenkontakt — `bodyBobM` mit größerer Amplitude, keine Bein-Spec nötig; Schatten als abgeschwächte Ellipse (Alpha). |
| Flieger | crow, bat, reaper_bat, harpy, imp | Flügelschlag als 2 gegenphasige Winkel-Specs (Flügel-Parts + Pivots, `wingAnglesDeg` analog `legAnglesDeg`); Körper bobbt. |
| Pflanze | treant | Statisch + Wippen (`bodyBobM`), Wurzelgang optional als langsame Diagonal-Gang-Variante. |

Voraussetzungen aus dem Pilot, die zu übernehmen sind: (a) Anim-Spec vollständig im
Rezept (kein Renderer-Sonderwissen), (b) Part-Meshes als Primitive mit Tri-Schätzung
im Rezept, (c) Kontaktschatten + Palette-Snap im Render-Pfad, (d) Test wie
`tests/wolf-proc.test.ts` je Rezept (Budget, gegenphasige Paare, Palettenrollen).

## Offene Punkte
- Nicht-blockierende Nachbesserungen für den Rollout (aus dem Re-Review): Schatten-
  Ellipse ~15 % kleiner/mittiger/weicher; GIF-Belege als Vollframes.
- Der Pilot rendert bewusst Platzhalter-Primitive — Texturierung/Detail (32 Texel/m)
  ist eine spätere Asset-Karte, kein Rezept-Problem.
