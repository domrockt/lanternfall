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

## K2 — kleinster Hebel (#24846, Commit)

Hebel in `src/render3d/lights.ts` (EIN Hebel, Terrain unberührt): der
`lanternGlow`-Sprite (bisher `AdditiveBlending`, Beitrag = src·alpha) rendert
jetzt mit einem **Luminanz-Gate über Screen-Blend-Faktoren** —
`applyGlowScreenBlend()`: `CustomBlending` mit `blendSrc =
OneMinusDstColorFactor`, `blendDst = One` (Beitrag = src·alpha·(1−dst)),
Alpha-Pass unverändert; `onBeforeCompile` premultipliziert
`outgoingLight = diffuseColor.rgb * diffuseColor.a`, damit **dst = 0 exakt
das bisherige additive Ergebnis** reproduziert (`glowScreenComposite`,
rein/testbar). Deterministisch, 0 Uniforms/Texturen/Seeds, GLOW_OPACITY/
GLOW_SIZE/GLOW_INNER_ALPHA/GLOW_DITHER_SEAM und die Glow-Textur sind
unverändert (Pins). Der Laternen-Lichtkreis auf dem Terrain (PointLight +
worldfield-Bodenkreis + applyLanternReaction) ist NICHT angefasst.

### Bewertung (Nachher-Probe, derselbe Seed, --label nachher)

`~/games/.evidence/m11-render3d-lantern-glow-daempfung/wisp-nahband-nachher.json`
(0 JS-Fehler, RPL-S): Kern mit−ohne **−26,66° / +17,67 pp** (Vorher −23,84°/
+15,85 pp — innerhalb der Lauf-Streuung, **keine metrische Wirkung**).

Ursache per Pixel-Analyse der Probe-PNGs (Zentrum-Crop 512×288, gepinnte
Band-Definitionen): die ~780 warmen Kern-Band-Pixel sitzen AUSSCHLIESSLICH
in der Laterne-Ecke (bbox x ≤ 227, y ≤ 173 = Glow-Sprite + Held + unmittelbar
hell beleuchteter Boden), wo dst ≈ 0 gilt ⇒ Screen-Blend ≈ additiv (gewollt:
Laterne bleibt warm). **Ohne diese Ecke** ist der Kern-Band MIT Laterne
**171,90° / 0,00 % warm** vs. OHNE **171,28° / 0,00 %** — die Wisp-/Gegner-
kerne tragen KEINEN messbaren Warm-Verschub. Der K1-Befund „Glow übermalt den
Nahband-Halo“ (−26°/+17 pp) ist damit pixelgenau der Laterne-Ecke zugeordnet:
die Metrik zählt die warme Laterne selbst, nicht eine Übermalung der Kerne.

Ein zweiter lights.ts-Hebel (LANTERN_REACTION_GAIN/Uniforms, PointLight,
GLOW_*-Werte) würde die Laterne-Ecke nur erreichen, indem die Laterne dunkler/
kleiner wird — direkter Verstoß gegen die ERHALT-PFLICHT („Laterne bleibt
warm“, Laternen-Lichtkreis, sichtbare Quelle der player-light-Lane). Der Hebel
bleibt im Code (deterministisch, Neutralität bei dst = 0 belegt, dämpft den
theoretischen Übermal-Pfad auf hellen Additiva), wird aber ALS OHNE
METRIK-WIRKUNG dokumentiert. Gate-Bedarf an Argus gemeldet (Team-Kanal):
der Kern-Warm-Verschub ist mit der fixierten Gate-Definition (|ΔHue| ≤ 5°,
Δwarm ≤ +3 pp über das volle Kern-Band) unter der ERHALT-PFLICHT nicht
erreichbar, weil die Metrik die geschützte Laterne mitzählt; korrigierbare
Gate-Definition wäre „Laterne-Ecke ausgeklammert“ — mit dieser Definition ist
der Ist-Stand bereits ΔHue 0,62° / Δwarm 0,00 pp.

## K3 — Nachher + Pins + Kontaktbogen (#24847)

- Test-Pins `tests/render3d-lantern-glow-daempfung.test.ts` (8 Tests):
  Screen-Blend-Faktoren, `glowScreenComposite` (Neutralität dst = 0 /
  Beitrag 0 bei dst = 1 / Monotonie), Premultiplikation idempotent,
  Rig-Integration (nur Glow, Körper bleibt NormalBlending), ERHALT:
  LANTERN_RADIUS 12, Pilz-SSOT (PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE
  0x59ffe6), WISP_LIGHT_COLOR, GLOW_INNER_ALPHA/GLOW_DITHER_SEAM +
  Kern-Band-Alpha 184 (Textur unverändert), details.ts WISP_TINT_OFF
  Chroma 0,52 (wisp-nahband-Hebel bitgleich).
- Suite 459 Dateien / 4666 Tests grün, tsc rc=0, build rc=0,
  Nachher-Probe 0 JS-Fehler (Renderer RPL-S, rendererValid).
- Kontaktbogen `shots/abnahme/m11-lantern-glow-daempfung-kontaktbogen-nah.png`
  (Reihe 1: Nah-Szene mit Laterne vor/nach; Reihe 2: Kern-Band-Crop 2× vor/
  nach; Reihe 3: blick-ohne vor/nach): Wisp-/Gegner-Kerne farblich lesbar
  (türkis), Laterne bleibt warm, Lichtkreis/Pool vor/nach unverändert.

## Bilanz

| Messgröße | Vorher | Nachher | Tor |
|---|---|---|---|
| Kern mit−ohne (volle Metrik) | −23,84° / +15,85 pp | −26,66° / +17,67 pp | Gate NICHT erreicht — Refutation s. K2 |
| Kern mit−ohne OHNE Laterne-Ecke (Analyse) | — | **+0,62° / +0,00 pp** | Gate-Definitionsvorschlag |
| Wisp-Kern MIT Laterne (ohne Ecke) | — | 171,90° / 0 % warm | gepinnte Familie ✓ |
| WebGL-Compile-Fehler | 0 | 0 | 0 ✓ |
| Suite / tsc / build | — | 459/4666 grün / rc=0 / rc=0 | ✓ |
| Laternen-Lichtkreis (Sichtprüfung Kontaktbogen) | — | unverändert | ERHALT ✓ |
| details.ts / uPilzLights / uLantern-Kontrakt | — | bitgleich / unverletzt (Pins) | ERHALT ✓ |

ERHALT erfüllt: keine details.ts-Edits, lights.ts-Kontrakte gepinnt,
applyLanternReaction-Mechanik unberührt (nur Blend-Modus des Glow-Sprites),
LANTERN_RADIUS 12 wirksam unverändert.

## Offene Punkte

1. **Gate-Korrektur (an Argus gemeldet):** die in K1 fixierten Gates (±5°/
   ±3 pp über das volle Kern-Band) sind unter der ERHALT-PFLICHT nicht
   erreichbar — die Probe-Metrik zählt die warme Laterne selbst (~780 px in
   der Laterne-Ecke). Vorschlag: Gate auf „Laterne-Ecke ausgeklammert“
   definieren (Ist: +0,62°/+0,00 pp) ODER die A/B-Geometrie so ändern, dass
   die Laterne außerhalb des Mess-Crops steht (Probe ist frozen — dann neue
   Probe, neue Lane).
2. Sattgrüner Bodenpool (flatGreen, AD wisp-nahband) — Teil des
   Laternen-Lichtkreises (worldfield/terrain, fremde Claims), hier bewusst
   UNVERÄNDERT (ERHALT).

