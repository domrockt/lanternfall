# Lane m11-proc-anim-blobs — Blob-/Splitter-Klasse: slime + mudling als Prop-Rezepte mit prozeduraler Squash/Stretch-Animation

**Auftrag:** erste Klasse nach dem gemergten Wolf-Pilot (6081a0b6, art-director-Freigabe
des Prop-Rezept-Wegs für die 13 Nicht-Humanoide). Die Blob-/Splitter-Typen slime
(Moorschleim, fogBlue, tier 1) und mudling (Schlammling, marsh, tier 0) werden ohne
Rig als Prop-Rezepte gefertigt und prozedural per Squash/Stretch animiert
(`procSquashStretch`) — der einfachste Fall aus der Empfehlungstabelle des Pilot
(docs/lanes/m11-wolf-proc-pilot.md, Zeile Blob/Splitter).

**Board-Karten:** #15957 K1 (Rezept slime) · #15958 K2 (Rezept mudling) ·
#15959 K3 (Probe-Skript) · #15960 K4 (Tests) · #15961 K5 (Abnahme + Doku).

## Ergebnisse je Karte

### K1 — Rezept `assets/recipes/enemies/slime-prop.json` (Commits 258e7204, 8016f78c)
- Muster: `assets/recipes/enemies/wolf-prop.json` (nur als Template gelesen).
- 5 Parts (3 gestufte Kuppel-Stufen fogBlue + Kuppe blueGrey, 2 Glow-Augen).
  Zuerst 4 Teile als Kiste — Korrektur nach der eigenen Probe-Sichtprüfung:
  gestufte, breitere-als-hohe Kuppel liest sich als Schleim.
- `triangleBudget 60` (5 Boxen × 12) ≤ `MAX_PROP_TRIANGLES` 1500.
- `heightM 0.74` → `castsShadow: true` (> `SHADOW_HEIGHT_M` 0.7), `texelDensity 32`.
- Farbrollen nur aus `src/palette.ts`: fogBlue/blueGrey/glow.
- **Animationsspec** `procSquashStretch` (vollständig im Rezept, kein Renderer-
  Sonderwissen): 4 Frames, `scalePivotM [0,0,0]` (Bodenkontakt-Basis), prop-weite
  `scalePulse` je Frame {x,y} mit Volumen-Invariante x·y ≈ 1 — Kontakt squash
  (1.18/0.85) → Absprung stretch (0.88/1.14) → Scheitel neutral (1/1) → Landung
  (1.05/0.95); `bodyBobM [0, 0.07, 0.10, 0.02]` (Scheitel am höchsten), fps 8.

### K2 — Rezept `assets/recipes/enemies/mudling-prop.json` (Commits a755b096, 8016f78c)
- Gleiche Spec-Klasse, aber erkennbar unterschiedlich: 6 Parts, `heightM 0.94`
  (+27 %), Sockel/Mitte marsh, Kuppe mossDark, **sichtbarer Steinkern** (nightSlate,
  tritt aus der Front — hat der Slime nicht), Glow-Augen an der Kuppe.
- `triangleBudget 72` (6 Boxen × 12) ≤ 1500, castsShadow, texelDensity 32.
- Anim: fps 6 (träger), kleinere Bob-Amplitude (0.07 max. vs 0.10), kürzerer
  Squash — Masse liest sich erdiger. Volumen-Invariante wie Slime.

### K3 — Probe-Skript `scripts/m11-proc-anim-blob-probe.mjs` (Commit 8016f78c)
- Muster: `scripts/m11-wolf-proc-probe.mjs` (eingefroren, nur gelesen); kein Griff
  in `src/render3d/**`. Beide Typen aus den Rezept-Parts direkt als rohes WebGL2
  gebaut (Box-Meshes), Anim-Frames aus der Rezept-Spec: prop-weite Skalierung um
  `scalePivotM` + `bodyBobM` auf allen Parts.
- Headless-Chrome `--use-angle=gles-egl` → **iGPU belegt**: `ANGLE (Intel, Mesa
  Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader/llvmpipe.
  0 JS-Fehler. Keine FPS-Messung → kein `flock`.
- **Pilot-Offenpunkte übernommen** (Re-Review des Wolf): Schatten-Ellipse ~15 %
  kleiner/mittiger (rx 0.29/rz 0.52 vs 0.34/0.62, Zentrum cx 0/cz 0.02) + weicher
  Außenring (nightDeep zwischen ink und night); GIFs als **Vollframes** (640×480,
  kein Crop/Zoom), Tempo aus der Spec (8 bzw. 6 fps). Der Schattenradius folgt dem
  Squash (sx je Frame) — Daten aus der Spec, kein Sonderwissen.
- Korrekturrunde in der Probe (1 von max. 2 Iterationen): Augen traten nicht aus
  dem Körper (z-fighting/verdeckt) → Augen liegen jetzt aus der Front heraus;
  Toon-Licht mehr von vorn (`L = (-0.3, 1.0, 0.75)`), damit die Gesichts-Front die
  mittlere Stufe bekommt (Wolf-Licht ließ Fronten im dunklen Step versinken).
- Belege:
  - Abnahme (im Commit): `shots/abnahme/m11-proc-anim-blobs-{slime,mudling}-frame-{0..3}.png`
    + `...-{slime,mudling}.gif` (Palette-Snap, Vollframes).
  - Evidence (außerhalb des Repos): `~/games/.evidence/m11-proc-anim-blobs/`
    (PNGs, GIFs, `m11-proc-anim-blobs-probe-evidence.json` mit Renderer-String +
    Tri-Schätzung + Volumen-Invarianten, `kontaktbogen-{slime,mudling}.png`).

### K4 — `tests/slime-mudling-proc.test.ts` (Commit 23cc4f08, 10 Tests)
- Rezepte laden: blob/rig=none, Part-Zahl im Blob-Rahmen, genau 2 Glow-Augen.
- Tri-Budget beider Rezepte ≤ `MAX_PROP_TRIANGLES`/`MAX_TREE_TRIANGLES` und
  Part-Schätzung (slime exakt 60, mudling exakt 72) ≤ Budget.
- prop-set-Regeln: Schatten ab Höhe, 32 Texel/m, jede Farbrolle in `src/palette.ts`.
- slime ≠ mudling: Höhe, fps, Farbrollen (fogBlue vs marsh), Steinkern nur Mudling.
- Squash/Stretch-Semantik: Kontakt y<1/x>1, Absprung y>1/x<1, Scheitel neutral,
  Volumen x·y ≈ 1, Bob: Frame 0 = 0, Scheitel (Frame 2) am höchsten, ≥ 3
  verschiedene Posen je Typ.
- Ergebnis: 10/10 grün; `tsc --noEmit` grün; `npm run build` grün.
  Full-Suite 2833/2834: der 1 Fail (`tests/sim-parity-guard.test.ts`) ist eine
  **belegte Parallel-Lane-Race** — die zeitgleich laufende Lane
  m11-sim-feedback-adapter nutzt denselben geteilten Dump-Pfad
  `~/tmp/m11-sim-parity-guard/` (test-seitig `rmSync` + Neuanlage), ENOENT auf
  `r0`. Direkter Skript-Lauf im eigenen Stand: `Urteil: DETERMINISTISCH
  (0 Abweichung)`. Keine meiner Änderungen (Rezept-JSONs, 1 Probe-Skript,
  1 Test) kann Sim-Parität beeinflussen.

### K5 — Abnahme
- **art-director-Urteil (1. Runde, 2026-11-29): PASS — slime 4/5, mudling 4/5**
  (Ziel ≥ 4 je Typ erreicht, "muss neu": nichts, Korrekturrunde nicht nötig).
  - slime: Silhouette 4 (gestufte Kuppel liest sich als Blob), Animation 4 (alle 4
    Frames unterscheidbar, Squash/Stretch klar lesbar, Luftraum unter dem Körper
    sichtbar), Palette/Licht 4 (Toon 3 Stufen, Glow-Augen deutlich, Schatten
    kleiner/mittig mit weichem Außenring — Pilot-Rollout umgesetzt).
  - mudling: Silhouette 4 ("klar von slime unterscheidbar" über Farbe/Größe/Kern),
    Animation 4 (sichtbar schwerer: kleinere Amplitude, kürzerer Squash), Palette/Licht 4.
  - Technische Vorprüfung: Renderer gültig (RPL-S-iGPU), 0 JS-Fehler, Palette-Snap
    0 Off-Palette-Farben (slime 11, mudling 14 Farben, alle exakt Palettenwerte),
    Tri 60/72 ≤ 1500.
- **Anmerkungen an die zukünftige Asset-Karte (nicht blocking, 3 Stück):**
  1. Glow-Augen zeigen im 4×-Zoom Anti-Alias-Randpixel (hellblaue Interpolations-
     stufen) — bei Nearest-Integer-Skalierung im Spiel bewusst entscheiden
     (entschärfen oder als Glow-Bleed dokumentieren).
  2. mudling: mossDark-Kopf-Front und nightSlate-Steinkern liegen farblich nah —
     beim Texturieren differenzieren.
  3. Steinkern liest sich eher als "Maul/Fenster" als als eingelassener Stein —
     Platzhalter-tolerabel, Detail-Karte.
- Kontaktbögen: `~/games/.evidence/m11-proc-anim-blobs/kontaktbogen-{slime,mudling}.png`
  (Frames 0-3, 2× nearest, Palette-Snap).

## Offene Punkte
- ~~Glow-AA-Rand~~ **GELÖST (Lane m11-proc-anim-palette-snap-fix, 2026-11-29):** Der
  grünlich-olive AA-Rand an den Glow-Augen (an mudlings mossDark-Kuppe deutlich) war ein
  Palette-Snap-Defekt — emissive-adjazente Blends snappten ins Moor-Grün. Fix: Grün-
  gesnappte Glow-Nachbarn mit warm-dominantem Vor-Snap-Wert (g−r ≤ 12) werden in den
  Probe-Skripten auf die Warm-Rampe umgebettet; mudling 28–78 → 0 Grün-Pixel an Glow,
  art-director PASS 4/5 (mudling) / 5/5 (slime unverändert bitgleich). Details + Belege:
  docs/lanes/m11-proc-anim-palette-snap-fix.md, ~/games/.evidence/m11-proc-anim-palette-snap-fix/.
- Platzhalter-Primitive (Boxen) wie beim Wolf-Pilot: Texturierung/Detail
  (32 Texel/m, Halbtransparenz des Schleims) ist eine spätere Asset-Karte.
- Der Schatten-"Softness" ist als weicher Außenring (nightDeep) gelöst, nicht als
  Alpha-Gradient — opak bleibt Bedingung des Screenshot-Pfads (Pilot-Lehre).
