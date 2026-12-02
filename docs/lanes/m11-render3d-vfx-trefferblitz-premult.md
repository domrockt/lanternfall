# Lane m11-render3d-vfx-trefferblitz-premult (engine-dev)

Auftrag: den blocked-Zwischenstand der Vorlane
`m11-render3d-vfx-trefferblitz-rest` (Branch-Tip `1b3729019`, AD 3,4/5 FAIL)
über die AD-Grenze 4,0/5 bringen. Struktureller Hebel (dort Abschnitt
„Resthebel", Hebel 1): FX-Quad-Material auf **Premultiplied-Blending**
(`blendSrc=ONE`, `blendDst=ONE_MINUS_SRC_ALPHA`) umstellen und den Blitz-Rand
über die `tex.a < 0.5`-Kante als **ink** ausgeben — dunkle Kontur auf hellen
Körpern bei **Draw-Calls +0**.

Vorher-Stand (Messwerte, Befunde, Resthebel): `docs/lanes/m11-render3d-vfx-trefferblitz.md`
(Lane -rest). Diese Lane baut darauf auf und ersetzt den dort vorgeschlagenen
Folgeschritt.

Dateien (Disponent): `src/render3d/fx.ts`,
`tests/m11-render3d-vfx-trefferblitz.test.ts`,
`scripts/m11-vfx-trefferblitz-probe.mjs`,
`docs/lanes/m11-render3d-vfx-trefferblitz-premult.md`,
`shots/abnahme/m11-vfx-trefferblitz-*`, `.lane-done`.

Belege (außerhalb git): `~/games/.evidence/m11-render3d-vfx-trefferblitz/`
(`crop-premult-*.png`, `m11-vfx-trefferblitz-premult-*.json`, `drawcalls/`).

## K0 — Rebase + Baseline

**Rebase:** `git reset --hard 1b3729019` + `git rebase main` (8 Lane-Commits
auf `fe8d37e1c`). Konflikt nur in `.opencode/board.json` (jeder Lane-Commit
fasst das Board an) → je Runde main-Stand (`git checkout --ours`) genommen,
Produktdateien (fx.ts, Tests, Probe, Doku, Abnahme-Shot) kamen konfliktfrei
aus dem Branch. Ergebnis: `git log` = 8 Lane-Commits auf main, kein Konflikt.

**Gates:** `npx tsc --noEmit` rc=0; `npx vitest run
tests/m11-render3d-vfx-trefferblitz.test.ts` 18/18 grün (nach K1 21/21);
`npm run build` rc=0.

**Probe-Baseline** (`--tag premult-basis`, Entry
`?sim=bind&probe=1&res=host&combat=player`, 40 Skelette, Sim eingefroren,
ein HIT; Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
gültig):

| View | Waffe | f0 | f3 | steady |
|---|---|---|---|---|
| 640x360 | thorn | 55,37 | 39,77 | 38,57 |
| 640x360 | ember | 70,51 | 52,85 | 51,14 |
| 640x360 | flail | 70,63 | 52,41 | 53,19 |
| 640x360 | frost | 126,60 | 109,03 | 107,03 |
| 640x360 | storm | 140,58 | 133,40 | 132,79 |
| 640x360 | lantern | 139,03 | 132,20 | 131,15 |
| 1280x720 | thorn | 58,11 | 37,73 | 37,52 |
| 1280x720 | ember | 61,95 | 38,48 | 36,77 |
| 1280x720 | flail | 68,28 | 47,33 | 44,70 |
| 1280x720 | frost | 67,69 | 51,73 | 70,83 |
| 1280x720 | storm | 107,10 | 91,21 | 90,92 |
| 1280x720 | lantern | 131,26 | 122,92 | 122,02 |

Reproduziert den R5-Stand der Vorlane (dort f0 56,7…147,7 @640 bzw.
71,1…123,0 @1280; Szene ist wanduhr-abhängig, Bandbreite ±10 %). `errors: []`.

**Near-White-Kennzahl (eigene Definition, weil die Probe sie nicht liefert):**
Anteil Pixel mit Luma ≥ 200 im Einschlag-Crop (56×56 @640 / 112×112 @1280),
`convert -colorspace Rec709Luma -threshold 78.4%`.

| Crop | nw ≥ 200 | nw ≥ 210 | max Luma |
|---|---|---|---|
| 640 thorn / ember / flail | 8,6 / 11,4 / 11,9 % | 7,3 / 9,4 / 10,7 % | 217 |
| 640 frost / storm / lantern | 18,3 / 18,4 / 13,5 % | 13,8 / 13,2 / 10,4 % | 217 |
| 1280 thorn / ember / flail | 11,9 / 11,0 / 12,5 % | 4,7 / 7,1 / 11,3 % | 216–217 |
| 1280 frost / storm / lantern | 11,0 / 16,9 / 21,0 % | 8,8 / 10,5 / 15,4 % | 217 |

**Befund/Abweichung (ehrlich):** das im Briefing genannte „Near-White A7
4,14 %" ist in Probe, Doku und Evidence der Vorlane nicht auffindbar (kein
Skript berechnet es, `grep A7` leer) — die Zahl stammt aus der AD-Sicht und
ist mit keiner Datei belegt. Ersatz: die Tabelle oben mit offengelegter
Schwelle; sie ist die Vergleichsbasis für R6. **Max-Luma 216–217** bestätigt
den Befund der Vorlane („Display-Luma 216,9 geklemmt") unabhängig.

**Draw-Calls Basis** (`scripts/m11-vfx-bind-probe.mjs --tag premult-basis`,
10-s-Fenster, Mesa RPL-S): 640x360 avg **37,29** / max **40**;
1280x720 avg **37,21** / max **40** — identisch zu den Werten der Vorlane
(Determinismus belegt). Beleg: `…/drawcalls/m11-vfx-bind-premult-basis.json`.

**Werkzeug-Hebel (1 Edit, dokumentiert):** `page.goto` mit `waitUntil:"load"`
lief unter Last in einen 30-s-Timeout und riss den 1280-View mit ab
(erster Lauf: nur 1 View, `rc=1`). Jetzt `domcontentloaded` + 90 s Timeout auf
`page.goto`/`waitForFunction`; Messaufbau unverändert.

## K1 — Premultiplied-Blending im FX-Quad-Material

`buildQuadMesh` (`src/render3d/fx.ts`):

- `blending: THREE.CustomBlending`, `blendEquation: AddEquation`,
  `blendSrc: OneFactor`, `blendDst: OneMinusSrcAlphaFactor`
  (alpha-Kanal analog). Kein `AdditiveBlending` mehr für die Quad-Gruppe.
- `QUAD_FRAG` schreibt `gl_FragColor = vec4(c, 0.0)`: Ausgabe =
  `c·1 + Ziel·(1-0)` = `c + Ziel` — **exakt** der alte additive Beitrag.
  (Vorher: `AdditiveBlending` = `SRC_ALPHA·c + Ziel` mit alpha = 1 → `c + Ziel`.)
- Die Bodenringe (`buildRingMesh`) bleiben additiv und unverändert.

**Nachweis bitgleich:** Blend-Gleichung ist mit a=0 identisch
(`src + dst*1` vs. `src*1 + dst*1`); beide Faktoren sind in IEEE-754 exakt
(1 und 1-0). Unit-Tests: Blend-Faktoren des Materials, `alpha = 0` im Shader,
Gleichung a=0 == additiv / a=0.8 dunkler. Kein neues Mesh, kein Draw-Call
(gleiche Instanz-Geometrie, nur Material-State).

**Probe nach K1** (`--tag premult-k1`, gleicher Aufbau): dieselbe Luma-Band-
breite wie die Basis (f0 63,3 / 72,0 / 69,5 / 68,8 / 143,3 / 150,0 @640),
`errors: []` — der Premult-Pfad rendert, kein schwarzes Bild, kein
Level-Verlust.
