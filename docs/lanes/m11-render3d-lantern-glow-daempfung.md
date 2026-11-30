# Lane m11-render3d-lantern-glow-daempfung (P6, Fix-Job zu K1 wisp-nahband)

Quelle: K1-Befund der Lane `m11-render3d-wisp-nahband` (Teamchat 618b6e,
2026-11-30T08:43Z): WISP-Material statisch sauber (Kern OHNE Laterne Hue
171,8°, 0 % warm; kein vWorld/uLantern → applyLanternReaction kann nicht
patchen; materials.ts-Grenztests grün). Warm-Verschub MIT Laterne: Kern
−26,32° / +17,46 pp warm. Belegte Quelle: additiver Lantern-Glow-Sprite +
warm beleuchtetes Terrain im selben Screen-Space (lights.ts, LANTERN_RADIUS 12).
Diese Lane dämpft DEN Glow-Sprite-Beitrag nahe hellen Additiva; der
details.ts-Gegenhebel (Halo-Chroma 0,52) ist bereits gemergt und bleibt
bitgleich.

Karten: #24845 K1 Vorher/Gates · #24846 K2 kleinster Hebel ·
#24847 K3 Nachher/Pins/Kontaktbogen.

Hinweise:
- `~/lf-runs/lanes/common.md` ist in dieser Sandbox NICHT vorhanden (Datei
  fehlt). Es gelten die im Briefing inline wiederholten Parallel-Lane-Regeln
  (eine Karte = ein Commit, Belege nach `~/games/.evidence/<lane>/`, nur
  Abnahme-Bilder nach `shots/abnahme/`, `.lane-done` am Ende).
- Rebase-Pflicht geprüft VOR erstem Edit: Merge-Commit
  `0d0384b8` (merge m11-render3d-pilz-farb-ssot-aufraeumen, lights.ts-Claim)
  ist ancestor von main UND von meinem HEAD — Pilz-Farb-SSOT-Kontrakte
  (PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE 0x59ffe6) sind in dieser Kette
  bereits enthalten und werden als Erhalt gepinnt.
- Koordination: `m11-render3d-pilz-glow-quelle` (main.ts/post.ts) läuft
  parallel — KEINE Area-Überlappung (meine Claims: lights.ts, Probe/Test/
  Doku, shots/abnahme/m11-lantern-glow-daempfung-*).

## K1 — Vorher-Befund + fixierte Gates (#24845)

**Messwerkzeug UNVERÄNDERT** (Lehre wisp-nahband 09:21Z): die Probe der
wisp-nahband-Lane `scripts/m11-wisp-nahband-probe.mjs` wird 1:1 wiederverwendet
(Seed fix über Welt-Hashes, blickCluster A/B MIT/OHNE Laterne 3 m vs. ≥ 14 m,
gepinnte Band-Definitionen). Keine Edits am Skript.

**Vorher-Basis (bestehender Beleg, unverändert übernommen):**
`~/games/.evidence/m11-render3d-wisp-nahband/wisp-nahband-after.json`
(= Stand NACH dem gemergten details.ts-Halo-Chroma-Hebel 0,52, VOR diesem
lights.ts-Hebel — genau der Zustand, den diese Lane vorfindet):

| Band | OHNE Laterne | MIT Laterne | Δ (mit−ohne) |
|---|---|---|---|
| Kern (V ≥ 200) | Hue 171,79° / Chroma 123,3 / 0 % warm | Hue 145,47° / Chroma 119,16 / 17,46 % warm | **−26,32°, +17,46 pp warm** |
| Mitte (120–200) | 159,71° / 1,58 % warm | 122,18° / 2,45 % warm | −37,53°, +0,87 pp |
| Halo (50–120) | 126,25° / 29,22 % warm | 119,17° / 30,46 % warm | −7,08°, +1,24 pp |

Renderer ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2),
0 JS-Fehler.

**Frische Vorher-Stichprobe (dieselbe Probe UNVERÄNDERT, `--label vorher`,
Seed fix, gegen meinen Worktree = main-Stand):**
`~/games/.evidence/m11-render3d-lantern-glow-daempfung/wisp-nahband-vorher.json`
(+ game/ground/overview/blick-mit/ohne/Zoom + Ruinen-Closeups, Renderer
RPL-S, 0 JS-Fehler):

| Band | OHNE Laterne | MIT Laterne | Δ (mit−ohne) |
|---|---|---|---|
| Kern (V ≥ 200) | 171,90° / 0,00 % warm | 148,06° / 15,85 % warm | **−23,84°, +15,85 pp** |
| Mitte (120–200) | 158,86° / 1,58 % warm | 122,39° / 2,45 % warm | −36,47°, +0,87 pp |
| Halo (50–120) | 126,35° / 29,19 % warm | 119,28° / 30,43 % warm | −7,07°, +1,24 pp |

→ Abgleich bestanden: der gemergte main-Stand (props-feldrand-abstand,
pilz-farb-ssot-aufraeumen) hat den wisp-nahband-Wert nicht verschoben
(−23,84° vs. −26,32°, +15,85 pp vs. +17,46 pp — gleiche Größenordnung, gleiche
Blick-Cluster-Geometrie). Diese frische Messung ist die verbindliche
Vorher-Basis für K3 (--label nachher, Seed fix).

### FIXIERTE GATES (vor dem ersten Edit, verbindlich)

- **Kern-Warm-Verschub** (blickCluster A/B, mit−ohne): |Δ Hue| ≤ **5°** UND
  Δ warm ≤ **+3 pp** (Vorschlag aus dem Briefing übernommen, finaler Wert).
- **ERHALT Laterne-Lichtkreis**: Laternen-Kreis auf dem Terrain unverändert
  (PointLight + Terrain-Bodenkreis worldfield + applyLanternReaction-Reaktion
  bleiben unangetastet; Sichtprüfung gegen ZIELBILD Boden/Licht im
  Kontaktbogen; Laterne bleibt warm).
- **ERHALT Kontrakte**: uLanternPos/uLanternParams-Kontrakt + alle
  applyLanternReaction-Pins unverletzt (0 WebGL-Compile-Fehler — vWorld-
  Familie); uPilzLights/Pilz-Glow-Lesbarkeit unverändert (SSOT
  PROP_PILZ_EMISSIVE 0x59ffe6); details.ts-WISP-Halo-Chroma-Hebel bitgleich
  (keine details.ts-Edits); LANTERN_RADIUS = 12 unverändert.
- **Regression**: komplette Testsuite grün, tsc rc=0, build rc=0, 0 JS-Fehler.
- **AD**: art-director ≥ 4/5 (scene-review-vs-target): Wisp-/Gegner-Kerne
  nahe der Laterne farblich lesbar, Laterne bleibt warm.

## K2 — kleinster Hebel (#24846)

(folgt)

## K3 — Nachher + Pins + Kontaktbogen (#24847)

(folgt)
