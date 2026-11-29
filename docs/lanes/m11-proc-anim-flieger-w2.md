# Lane m11-proc-anim-flieger-w2 — reaper_bat als Prop-Rezept mit prozeduralem Flügelschlag

**Auftrag:** Abschluss der Flieger-Klasse der Nicht-Humanoide (crow, bat gemergt, Lead-Entscheid
2026-11-28T23:04Z: Prop-Rezept ohne Rig + prozedurale Animation im Renderer): reaper_bat
(„Nachtsense", tier 4, flying) als Prop-Rezept nach Muster bat-prop.json — größer/unheimlicher,
Sensen-/Umhang-Silhouette, dunkle Farbrollen, kleiner Boden-Schattenfleck bei Hover-Flughöhe,
Flügelschlag 4 Frames + Hover-Drift über der Grundlinie.

**Board-Karten:** #16575 K1 (Rezept) · #16576 K2 (Probe + Belege) · #16577 K3 (Tests) ·
#16578 K4 (Abnahme + Doku). Pflichtlektüre `docs/lanes/m11-proc-anim-flieger.md` übernommen
(Offenpunkte: grüner Augen-Rand → siehe unten, Platzhalter-Primitive → spätere Asset-Karte).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/reaper-bat-prop.json` (Commit 381e61a9)
- Muster: `assets/recipes/enemies/bat-prop.json` (nur als Template gelesen).
- 11 Parts (2× Umhang-Panel, Brustfell, Kopf, Kapuze-Kegel, Sensenstiel, Sensenblatt,
  2 Flügel `wingLeft`/`wingRight`, 2 Glow-Augen).
- `triangleBudget: 170`, Schätzung 132 Tri (10 Boxen × 12 + 1 Kegel × 12) ≤ Budget ≤
  `MAX_PROP_TRIANGLES` (1500).
- `heightM 1.15` = **Hover-Flughöhe** (höchster Flieger; `castsShadow` daran gekoppelt →
  kleiner Bodenfleck weit unter dem Körper), `castsShadow: true`, `texelDensity: 32`.
- Farbrollen nur aus `src/palette.ts`: nightDeep (Umhang/Kapuze), nightMid (Kopf/Brust),
  night (Flughaut), nightSlate (Sense), glow (Augen) — Briefing-Anforderung „dunkle
  Farbrollen" erfüllt, glow als bewusste Augen-Ausnahme.
- **Anim-Spec `procFlyFlap`** (gleiche Spec-Klasse wie crow/bat): 4 Frames, `wingAnglesDeg`
  spiegelverkehrt (`wingLeft = -wingRight`, positiv = Aufschlag), volle Schwinge 40° in Frame
  0/2, Passing-Pose ±14° in Frame 1/3; `bodyBobM [-0.055, 0, 0.055, 0]` = Hover-Drift über der
  Grundlinie (kein Part berührt den Boden — per Test gesichert); Pivots an den Schultern
  (`wingLeft [-0.1, 0.86, 0]`, `wingRight [0.1, 0.86, 0]`).
  *Benennung:* die Felder `wingM`/`flapPhase` aus dem Briefing entsprechen im etablierten
  Muster `wingAnglesDeg`/`bodyBobM` — bewusst beim art-director-geprüften Schema geblieben.
- Silhouette vs. bat: Spanne 1.89 m vs. 1.64 m (spitze-zu-spitze), Hover 1.15 vs. 1.0 m,
  Schwinge 40 vs. 34°, Bob ±0.055 vs. ±0.045 m; Kennzeichen Umhang + Kapuze + Sense statt
  Ohren; Sensenblatt ragt seitlich über die Silhouette hinaus.
- Glow-Augen mit 0.02 m Überstand vor der Kopf-Frontfläche (z-Fighting-Lehre aus der
  Flieger-Lane).

### K2 — Probe-Skript `scripts/m11-proc-anim-flieger-w2-probe.mjs` (Commit e6f1a031)
- NEU erstellt (Kopie des eingefrorenen `m11-proc-anim-flyer-probe.mjs`, nur angepasst:
  Lane/Typ/Evidence-Pfade, Kamera etwas zurückgezogen); **keine fremden Probe-Skripte
  angefasst** (Claims der laufenden proc-anim-Lanes).
- Kein Griff in `src/render3d/**`: Parts aus dem Rezept direkt als rohes WebGL2; Flügelwinkel
  je Frame aus der Rezept-Spec, Solver matcht nach `name` (Solver-Kontrakt, Hard-Fail bei
  unbenanntem Pivot).
- Headless-Chrome `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa Intel(R)
  Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe. **0 JS-Fehler.**
  Keine FPS-Messung → kein `flock`.
- **Edit-Iterationen am Probe-Skript: 1/2** (Kamera [1.25, +0.35, 1.75] → [1.8, +0.55, 2.5]:
  Flügel/Sense liefen im Erstschnitt aus dem Bild).
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-proc-anim-flieger-w2-reaper-bat-frame-{0..3}.png`
    + `m11-proc-anim-flieger-w2-reaper-bat.gif` (Palette-Snap `+dither -remap` auf die 32
    Farben, GIF als Vollframes, 2× nearest, 12 cs ≈ 8,3 fps — Delays/Reihenfolge nach den
    korrigierten Lehren der Flieger-Lane).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-proc-anim-flieger-w2/`
    (PNGs, GIF, `m11-proc-anim-flieger-w2-probe-evidence.json` mit Renderer-String,
    Tri-Schätzung 132 ≤ 170, `jsErrorCount: 0`).
- Sichtprüfung (eigen, vor Abnahme): 4 Frames md5-distinct, Flügelschlag als echte Rotation
  (V → horizontal → ∧), Body-Bob sichtbar, Schattenfleck am Boden, keine geclippten Parts.

### K3 — `tests/reaper-bat-proc.test.ts` (Commit 05729915, 13 Tests)
- Rezept lädt (id `reaper_bat`, class `flyer`, rig `none`, 2 Flügel-Parts, 2 Augen,
  0 Bein-Parts, Sensen-/Umhang-/Kapuze-Kennzeichen).
- Tri-Budget: Schätzung 132 ≤ Rezept-Budget 170 ≤ `MAX_PROP_TRIANGLES` (1500).
- prop-set-Regeln: Hover-Flughöhe > `SHADOW_HEIGHT_M`, `castsShadow`, 32 Texel/m,
  Palettenrollen existieren in `src/palette.ts`.
- Zusätzlich: nur dunkle Farbrollen (+ glow), Hover-Semantik (kein Part berührt die
  Grundlinie), 4-Frame-Flap-Semantik (spiegelverkehrt, volle Schwinge in Frame 0/2,
  Auf-/Abschlag-Wechsel), Bob-Physik (`bodyBobM[0] = -bodyBobM[2]`), Solver-Kontrakt
  (benannte Flügel-Parts, Offset ≠ Pivot), Silhouetten-Differenz vs. bat (Spanne/Höhe/
  Schwinge/Bob größer, eigene Kennzeichen, Sensenblatt ragt über, Augen-Überstand ≥ 0.005 m).
- Ergebnis: **13/13 grün**; `tsc --noEmit` grün; **Full-Suite 278 Dateien / 2995 Tests grün**;
  `npm run build` grün.

### K4 — Abnahme + Doku
- art-director-Urteil (Runde 1, 2026-11-29): **PASS — Gesamt 4/5** (Schwellwert ≥ 4 erreicht,
  keine Pflicht-Korrekturen, „muss neu: nichts"). Aspect-Noten: Rezept/Silhouette 4, Flügelschlag 4,
  Palette/Glow-Augen 5, Schatten/Hover 4, Evidence 5, Stil-Konsistenz/GIF 4.
- Belege des Urteils (vollständig in der Karten-Notiz #16578): 4 Frames md5-distinct mit echter
  Rotation um die Schulter-Pivots (Renderer-Code Z. 349–352 geprüft), spiegel-symmetrisch
  (F0 V / F2 Abschlag), Bob per Kapuzenspitze gemessen F0 y=167 → F2 y=141 = exakt
  `bodyBobM [-0.055, 0, +0.055, 0]`, Glow-Augen ohne Fringing (0.02 m Überstand ✓),
  Schatten-Ellipse ~148×58 px klar detabliert, Evidence-Renderer = Intel-iGPU (RPL-S, kein
  SwiftShader), `jsErrorCount: 0`, Tri 132 ≤ 170 ≤ 1500 (Mathematik nachgerechnet: 120+12).
- **Nicht-blockierender Nachbesser-Hinweis** (übernommen, wie von art-director klassenweit
  behandeln): F1/F3 (Passing-Pose ±14°) wirken durch den Kamera-Azimut kurzzeitig leicht
  „lopsided" (ein Flügel kantig-dünn) — perspektivisch korrekt, kein Spec-Fehler; falls je
  angefasst wird, dann klassenweit (crow ±10°/bat ±12° wurden mit identischem Setup
  abgenommen), nicht lane-lokal.
- Lane-Doku (diese Datei) angelegt; `.lane-done` nach grünem Abschluss-Commit.

## Offene Punkte (übernommen + neu)
- **Grüner Augen-Rand** (aus der Flieger-Lane übernommen, nicht-blockierend): Fix gehört in
  den Palette-Snap, nicht ins Rezept — als eigene kleine Karte, nicht dringend.
- Platzhalter-Primitive: Texturierung/Detail (32 Texel/m) ist eine spätere Asset-Karte.
- Damit sind **alle Flieger der Empfehlungstabelle als Prop-Rezepte geliefert** (crow, bat,
  reaper_bat); `harpy`, `imp` waren im Lead-Briefing dieses Auftrags nicht enthalten —
  Bedarf für Nachfolge-Lane(en) dokumentiert.
