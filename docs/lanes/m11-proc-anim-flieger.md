# Lane m11-proc-anim-flieger — Flieger (crow + bat) als Prop-Rezepte mit prozeduralem Flügelschlag

**Auftrag:** Zwei Flieger-Gegner (crow, bat) als Prop-Rezepte mit prozeduralem Flügelschlag —
erste Nicht-Boden-Klasse nach dem wolf-Pilot (gemergt 6081a0b6, art-director-Freigabe des
Prop-Rezept-Wegs). Grundlage: `docs/lanes/m11-wolf-proc-pilot.md`, Abschnitt „Empfehlung für
die übrigen 13 Nicht-Humanoide", Zeile **Flieger** (Flügelschlag als 2 gegenphasige
Winkel-Specs, Körper-Bob, kein Bodenkontakt-Gang). Die Schwebeklasse (wisp/banshee/wraith)
folgt später auf demselben Muster (Zeile „Schweber" — Hover-Bob ohne Flügel-Spec).

**Board-Karten:** #16052 K1 (crow-Rezept) · #16053 K2 (bat-Rezept) · #16054 K3 (Probe-Skript
+ Belege) · #16055 K4 (Tests) · #16056 K5 (Abnahme + Doku).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/crow-prop.json` (Commit f7fbb427)
- Muster: `assets/recipes/enemies/wolf-prop.json` (nur gelesen).
- 9 Parts (Rumpf, Brust, Kopf, Schnabel, Schwanzfedern, **2 Flügel**, 2 Glow-Augen).
- `triangleBudget: 132`, Part-Schätzung 108 Tri ≤ Budget ≤ `MAX_PROP_TRIANGLES` (1500).
- `heightM 0.85` — **Hover-Flughöhe** (bei Fliegern ist heightM die Höhe über Grund, da
  `castsShadow` an `heightM > SHADOW_HEIGHT_M` gekoppelt ist), `castsShadow: true`,
  `texelDensity: 32`.
- Farbrollen nur aus `src/palette.ts`: nightMid / night / ink / glow.
- **Animationsspec `procFlyFlap`**: 4 Frames, `wingAnglesDeg` spiegelverkehrt
  (`wingLeft = -wingRight`; positiv = Aufschlag für beide Seiten), volle Schwinge 28° in
  Frame 0/2, Passing-Pose ±10° in Frame 1/3; `bodyBobM` (Koerper-Bob), Pivots an den
  Schultern; kein Bein-/Bodenkontakt.

### K2 — Rezept `assets/recipes/enemies/bat-prop.json` (Commit 5d732361)
- Gleiche Spec-Klasse (`procFlyFlap`), eigene Silhouette: rundlicher Rumpf (0.22×0.2×0.26),
  **2 Ohren-Kegel** als Kennzeichen statt Schnabel/Schwanzfedern, breitere Flughaut
  (Spanne 0.83 m vs. 0.77 m), größere Schwinge (34° vs. 28°), größerer Bob (±0.045 m),
  Hover-Höhe 1.0 m. Part-Schätzung 108 Tri (7 Boxen + 2 Kegel) ≤ Budget 132.
- Korrektur aus der eigenen Sichtprüfung (in K3-Commit 4571edc9 mitgemergt): Glow-Augen
  von z 0.18 auf 0.195 vor die Kopf-Frontfläche verlegt — vorher z-gefightet, nur 1 Auge sichtbar.

### K3 — Probe-Skript `scripts/m11-proc-anim-flyer-probe.mjs` (Commit 4571edc9)
- Muster: `scripts/m11-wolf-proc-probe.mjs` (eingefroren, nur gelesen). **Kein Griff in
  `src/render3d/**`**: beide Typen werden aus den Rezept-Parts (Box/Kegel) direkt als rohes
  WebGL2 gebaut; Flügelwinkel je Frame aus der Rezept-Spec, neu `rotZ` für den Flügelschlag
  (Flügel rotieren um die Roll-Achse = Flugrichtung). Renderer negiert die Spec-Winkel
  beider Seiten gleich (positiv = Aufschlag) — sonst Doppel-Spiegelung (Bugfix, Iteration 1/2).
- Bugfix-Iterationen (Limit 2 eingehalten): (1) Doppel-Spiegelung der Flügel-Rotation,
  (2) Bob-Leak in Normalen-/Farbkanal (`r[j+1] += bob` für j=0,3,6) → nur Position.
- Headless-Chrome mit `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa Intel(R)
  Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe. **0 JS-Fehler.**
- Keine FPS-Messung → kein `flock`.
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-proc-anim-flieger-{crow,bat}-frame-{0..3}.png`
    + `{crow,bat}.gif` (Palette-Snap `+dither -remap` auf die 32 Farben, GIFs als **Vollframes**,
    2× nearest, 8 fps).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-proc-anim-flieger/`
    (PNGs, GIFs, `m11-proc-anim-flieger-probe-evidence.json` mit Renderer-String,
    Tri-Schätzung je Typ: crow/bat je 108 ≤ 132).
- **Übernommene Pilot-Offenpunkte** (< 1 Karte, beide in K3 umgesetzt):
  1. Schatten-Ellipse ~15 % kleiner/mittiger als beim Wolf (radii = halbe Part-Ausdehnung × 0.85).
  2. GIF-Belege als Vollframes (keine Crops), einheitlich 2× nearest.

### K4 — `tests/crow-bat-proc.test.ts` (Commit f8ab161d, 21 Tests)
- Parametrisiert über beide Rezepte (crow + bat), je 8 Tests: Rezept lädt (class `flyer`,
  rig `none`, 2 Flügel-Parts, 2 Augen, **0 Bein-Parts**), Tri-Budget, prop-set-Regeln
  (Schatten ab Hover-Höhe, 32 Texel/m, Palettenrollen), Anim-Spec (4 Frames, `procFlyFlap`,
  |Winkel| ≤ `swingDeg`, Pivots), gegenphasige/spiegelverkehrte Flügel-Paare
  (`wingLeft = -wingRight`, volle Schwinge in Frame 0/2, Auf-/Abschlag-Wechsel),
  Hover-Bob (Bob[0] = -Bob[2], Abwärtsschlag hebt den Körper).
- Plus 5 Silhouetten-Differenz-Tests: bat-Spanne > crow-Spanne, bat-Rumpf-Volumen >
  crow-Rumpf, Kennzeichen disjoint (Schnabel+Schwanzfedern vs. Ohren), Schwingen und
  Hover-Höhen verschieden.
- **Physik-Korrektur in den Rezepten** (im K4-Commit): `bodyBobM` geflippt — Frame 0
  (Flügel oben) = Körper unten, Frame 2 (Ende Abwärtsschlag) = Körper oben
  (crow [-0.03, 0, 0.03, 0], bat [-0.045, 0, 0.045, 0]); Frames regeneriert.
- Ergebnis: 21/21 grün; `tsc --noEmit` grün; **Full-Suite 267 Dateien / 2862 Tests grün**;
  `npm run build` grün.

### K5 — Abnahme
- art-director-Urteil siehe unten.

## art-director-Abnahme

( wird nach dem Urteil ergänzt )

## Mustererkenntnisse für die Nachfolge-Lanes (Schweber, restliche Flieger)

1. `procFlyFlap` überträgt das Quadruped-Muster 1:1: `wingAnglesDeg` ist das
   `legAnglesDeg`-Analog, nur spiegelverkehrt (`wingLeft = -wingRight`). **Renderer-Regel:
   Spec-Winkel beider Flügel gleichnegieren** (positiv = Aufschlag) — ein Einseitiges
   Negieren erzeugt eine Doppel-Spiegelung (rechter Flügel schlägt entgegen).
2. `heightM` bei Fliegern = **Hover-Höhe über Grund** (castsShadow-Kopplung an
   `SHADOW_HEIGHT_M` 0.7 bleibt unangetastet); in der Rezept-`forgeNotes` dokumentieren.
3. Glow-Augen brauchen ≥ 0.005 m Überstand vor der Kopf-Frontfläche (z-Fighting).
4. Bob-Physik: Abwärtsschlag hebt den Körper — `bodyBobM[0] = -bodyBobM[2]` mit
   Bob[2] > Bob[0]; Test assertiert die Relation, nicht feste Vorzeichen.
5. Probe-Skript: Flieger rendern ohne Bodenkontakt — alle Parts (inkl. Flügel) nehmen
   den Bob mit; Schatten-Ellipse radii = max-Part-Ausdehnung × 0.425 (~15 % kleiner
   als die Grundfläche, mittig).

## Offene Punkte
- Platzhalter-Primitive: Texturierung/Detail (32 Texel/m) ist eine spätere Asset-Karte,
  kein Rezept-Problem (wie beim Pilot).
- `reaper_bat`, `harpy`, `imp` (restliche Flieger aus der Empfehlungstabelle) folgen auf
  diesem Muster; Schwebeklasse (wisp/banshee/wraith) mit Hover-Bob ohne Flügel-Spec.
