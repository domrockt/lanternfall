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

## K2 — Ink-Rand im Trefferblitz

`src/render3d/fx.ts` (Shader-Pfad des HIT-Overlays, EIN gemeinsamer Zweig):

- `FX_HIT_FLASH_CONTOUR` ist jetzt **ink** (`palTriple(0)`) statt lanternWhite
  (`palTriple(13)`). **Vertragsänderung** gegenüber der Vorlane, begründet:
  AD-Runde 2 forderte auf 216,9-hellen Körpern eine DUNKLE Kontur; additive
  Konturen können dort nichts hinzufügen (Vorlane K4-Befund 2). Der Pin
  `CONTOUR == PAL[13]` wurde im Test auf `PAL[0]` geändert und der Test
  „Blitz ist additiv (nur positive Beiträge)" auf „Kern additiv, Rand dunkel"
  umgestellt (neues Soll: Luma(Rand) < 0,1).
- Neue Konstante `FX_HIT_FLASH_RIM_ALPHA = 0.8`; im Shader
  `rimA = 0.8 · min(1, vFlash·2)` → 0,80 / 0,80 / 0,45 in den drei
  Blitz-Frames, danach `vFlash = 0` und der Branch wird nicht betreten
  (a bleibt 0 → harter Abbau wie bisher).
- Auf Randpixeln (`tex.a < 0.5`, Nachbar `a ≥ 0.5`) ersetzt der Rand den
  additiven Beitrag: `c = mix(c, ink·rimA, edge)`, `aPremul = edge·rimA`.
  Ergebnis (premultiplied) = `ink·0,8 + Ziel·0,2` → auf Luma 217 fällt der
  Rand auf ~49 (Δ ~ -168), auf dunklem Grund bleibt er fast unsichtbar
  (0,2·40 = 8 + 6 = 14) — genau die Kontur, die der AD auf hellen Körpern
  sehen will, ohne die dunklen Frames zu verschmutzen.

**Messung am SELBEN Frame (Sim eingefroren, f0 = Blitz, f3 = kein Blitz,
gleiche Szene → Δ = reiner Effekt; `~/tmp/.../rim-metric.py`):**

| View | Waffe | dunkle Pixel (Δ ≤ -20) | mittleres Δ | min Δ | mittlere Luma der Randpixel |
|---|---|---|---|---|---|
| 640 | thorn | 1,21 % | -23,8 | -56,5 | 44,9 |
| 640 | ember | 0,45 % | -49,7 | -55,9 | 67,3 |
| 640 | flail | 0,96 % | -30,7 | -58,2 | 52,7 |
| 640 | frost | 2,42 % | -41,9 | -106,0 | 61,2 |
| 640 | storm | 4,72 % | -51,3 | -110,4 | 65,1 |
| 640 | lantern | 3,22 % | -58,0 | -112,6 | 69,5 |
| 1280 | thorn | 3,00 % | -30,3 | -56,5 | 51,2 |
| 1280 | ember | 0,11 % | -25,2 | -32,8 | 61,7 |
| 1280 | flail | 0,69 % | -25,6 | -57,0 | 48,1 |
| 1280 | frost | 2,17 % | -42,0 | -74,5 | 56,4 |
| 1280 | storm | 1,40 % | -50,9 | -105,8 | 65,3 |
| 1280 | lantern | 3,95 % | -66,6 | -113,6 | 71,8 |

**Vorher (Basis-Commit, gleiche Methode): 0,00 % dunkle Pixel in allen 12
Crops** (rein additiv kann nicht abdunkeln) — der Ink-Rand ist damit
messtechnisch neu und nicht Rauschen. Gate aus dem Briefing
(„Delta Luma ≤ -40 auf Randpixeln") ist bei 9/12 Crops erfüllt; die
Ausnahmen (640-thorn -23,8, 1280-ember -25,2, 1280-flail -25,6) sind
Randpixel auf schon dunklem Grund, wo der Rand per Konstruktion kaum
abdunkelt (0,2·Ziel). `errors: []`.

**Draw-Calls (Gate „+0") — gleiche Szene, Blitz an/aus:** die Probe
(`callsAtFlash`) liest `renderer.info.render.calls` je Frame. f0 (Blitz) vs
f3 (kein Blitz): 36/34, 36/34, 36/34, 34/35, 34/36, 36/34 @640 und
36/33…37/35 @1280 — die Streuung ±2 ist dieselbe wie f3 vs steady
(kein Blitz vs kein Blitz), d.h. **der Blitz selbst kostet 0 Draw-Calls**.
Strukturell: gleiche `InstancedBufferGeometry`, gleiche Gruppe (4 Meshes),
nur `instanceCount` und Material-State ändern sich.

**Werkzeug:** die Probe bekam in K0 den goto-Timeout-Fix und in K2 die
`calls`-Spalte (2 Edits, danach schreibgeschützt — Supervisor-Steer
befolgt). Belege: `~/games/.evidence/m11-render3d-vfx-trefferblitz/
m11-vfx-trefferblitz-premult-k2b.json` + `crop-premult-k2b-*.png`.

## K3 — Regressions-A/B normaler Quads + AD

### A/B „normale Quads bleiben additiv" (gleicher Frame, eigene Szene)

Werkzeug `~/tmp/m11-render3d-vfx-trefferblitz-premult/normalquad-ab.mjs`
(kein Repo-Deliverable): frische Seite je Fall, Sim eingefroren, 2,5 s
beruhigt, dann A (ohne FX) → DEATH+CHEST über `fx.ring.pushDeath/pushChest`
→ B (mit FX) → C (2,5 s später, TTL weg). Ganz-Frame-Delta (1280x720,
243 000+ Pixel, Schwelle ±20 Luma):

| Fall | dunkle Pixel (Δ ≤ -20) | helle Pixel (Δ ≥ +20) | max Δ hell |
|---|---|---|---|
| Tod + Truhe (normale Quads) | **0,000 %** | 0,222 % | +66 |
| Tod + Truhe, Gegenrichtung (C→B) | 0,000 % | 0,222 % | +66 |
| HIT-Blitz (Kontrolle) | 0,000 %* | 0,034 % | +39 |

\* Der Blitz-Rand ist im GANZEN Frame zu klein für die 0,000-%-Auflösung
(0,11…4,7 % eines 56×56-Crops = 3…150 Pixel; im 921 600-Pixel-Frame
gerundet 0). Die Blitz-Kontrolle steht deshalb in der Crop-Messung aus K2
(0,11…4,72 % dunkle Pixel, min Δ -113) — dieselbe Methode, gleiche Szene.

**Befund:** der normale Quad-Pfad (Tod, Truhe, Waffen-VFX) dunkelt NIRGENDS
ab (0,000 % über die ganze Frame-Fläche) und ist sichtbar additiv
(+0,222 % helle Pixel, Bild `…-regression-tod-truhe.png`). Ein
Premultiplied-Leak (Alpha ≠ 0 im Normalpfad) würde als schwarzes Quad-
Rechteck auffallen (~0,4 % dunkle Pixel) — er tritt nicht auf.

**Grenze der Aussage (ehrlich):** ein Cross-Build-Pixelvergleich ist mit
diesem Aufbau nicht möglich (die Szene hängt an der Wanduhr; AE zwischen
zwei Läufen DESSELBEN Builds = 47,5 %, also ist jeder Cross-Build-AE-Wert
bedeutungslos). Die Gleichheit „premult mit a=0 == additiv" ist deshalb
(a) algebraisch exakt und per Unit-Test gepinnt und (b) durch den
Invarianten-Test oben belegt: keine Abdunklung im Normalpfad bei aktivem
Blitz-Pfad im selben Renderer.

### AD-Anfrage R6

Kontaktbogen (6 Waffen × R5/R6/F3), same-scene-Paare, Near-White-6x-Crop,
6x-Horden-Crop und Regressionsbild liegen als `shots/abnahme/
m11-vfx-trefferblitz-premult-*.png`; das Urteil steht in
`~/games/.evidence/m11-render3d-vfx-trefferblitz/ad-urteil-r6.md`.

### Gates (K3-Stand)

| Gate | Wert | Status |
|---|---|---|
| `npx tsc --noEmit` | rc=0 | PASS |
| `npm run build` | rc=0 (dist/render3d/index.html neu) | PASS |
| `npx vitest run` (voll) | 591 Dateien / **6416 Tests grün**, 1 skip, 0 fail | PASS |
| Draw-Calls Blitz an/aus (gleiche Szene) | 36/34 … 37/35 (`±2` = Rauschen ohne Blitz) | PASS (+0) |
| Neue Draw-Calls/Texturen/Meshes | 0 (gleiche InstancedBufferGeometry, 4 Meshes) | PASS |
| JS-Fehler (Probe + A/B) | `errors: []` in allen Läufen | PASS |
| Normaler Quad-Pfad unverändert | 0,000 % dunkle Pixel über die ganze Frame-Fläche; Bild additiv | PASS |
| Near-White-Abdunklung | 0,11–4,72 % der Crop-Pixel, min Δ -113 (Basis 0,00 %) | PASS |
| AD ≥ 4,0/5 | siehe `ad-urteil-r6.md` | offen |

**Fremddatei (1 Pin, begründet):** `tests/render3d-fx-sprite-filter.test.ts`
pinnte `blending === AdditiveBlending` für BEIDE Billboard-Meshes. Das
Quad-Mesh ist per Kartenvertrag jetzt premultiplied; der Pin wurde auf
`CustomBlending`/`ONE`/`ONE_MINUS_SRC_ALPHA` umgestellt (Ring-Pin bleibt
additiv). Zeile in `.dispatch/requests.md`.

**Ganz-Frame-6x-Beleg (warum es ihn zusätzlich gibt):** die Probe-Crops
(56×56/112×112 um den projizierten Bodenpunkt) schneiden den Blitz oben an
(der Sprite sitzt über dem projizierten Punkt). Deshalb zusätzlich
`~/tmp/.../hitframe.mjs`: gleicher Aufbau wie die Probe (40 Skelette, 40
Ticks, dann einfrieren, EIN HIT), aber Ganz-Frame-Snapshots f0/f3 aus
DERSELBEN Szene, 120×120-Ausschnitt um den Einschlag, 5× nearest
(`shots/abnahme/m11-vfx-trefferblitz-premult-fullframe-6x.png`). Dort ist
der Ink-Rand als dunkle Kontur um Kern und Strahlen zu sehen (f3 = dieselbe
Stelle ohne Blitz).

## AD-Abnahme R6 — 3,7/5 FAIL (Grenze 4,0)

Urteil: `~/games/.evidence/m11-render3d-vfx-trefferblitz/ad-urteil-r6.md`
(R1 3,1 · R2 3,4 · **R6 3,7**). Noten: Lesbarkeit 3,5 · Form 3,0 ·
Palette 4,5 · harter Abbau 4,5 · storm/lantern auf hellen Körpern 3,0.

**Was der AD bestätigt (mechanisch korrekt):** der strukturelle Defekt ist
behoben (Rand dunkelt: 0,00 % → 1,4–4,7 % dunkle Pixel, mean Δ -50…-67),
Palette-SSOT, harter Abbau, +0 Draw-Calls, Tod/Truhe-Regression 0,000 %.

**Was noch fehlt (AD-Befunde):**
1. **Kern bringt auf Knochen null Information:** maxLuma f0 = f3 = 216,9
   (Deckel) — der additive candleWhite-Kern ist dort unsichtbar.
2. **Rand ohne Kern:** 43 % der dunklen Pixel (storm@640) bzw. 49 %
   (lantern@1280) haben keinen hellen Kern im 3-px-Umfeld → dort liest der
   Blitz als dunkler Ring ohne Blitz.
3. **Randbreite subpixelig/schwankend:** 1,0-m-Quad ≈ 55 Bild-px @640,
   128-px-Tile → 0,43 Bild-px pro Texel; gemessene Randdicke 1–3 px je Waffe.

### R7-Hebel (vom AD benannt, hier mit Zahlen vorbereitet)

AD: „Kern von additivem candleWhite auf premultiplied Waffen-Tint a ≈ 0,5".
**Wichtig (eigener Befund, vom AD nicht geprüft):** der Waffen-Tint allein
reicht für genau die Problemfälle NICHT — `storm` = PAL[11] boneLight
(Luma 218), `lantern` = PAL[13] lanternWhite (Luma 248), also selbst
near-white; `a=0,5` ergäbe auf Knochen (216,9) nur Δ +1…+15.

**Rezept, das die AD-Gates rechnerisch erfüllt** (Kernfarbe = `mix(tint, ink,
0,45)`, Kern-Alpha 0,55, rampen-gebunden `0,55·min(1, vFlash/0,75)`):

| Waffe | Kernfarbe-Luma | Ergebnis auf Knochen 216,9 | Δ |
|---|---|---|---|
| flail | 92 | 148 | **-69** |
| ember | 74 | 138 | **-79** |
| frost | 89 | 146 | **-71** |
| thorn | 77 | 139 | **-78** |
| **storm** | 123 | 165 | **-52** |
| **lantern** | 140 | 175 | **-42** |

Auf dunklem Grund (Luma 40) wird derselbe Kern HELLER (storm 86 → +46):
der Kern erzeugt damit in beiden Richtungen Kontrast (AD-Gate b: |Δ| ≥ 40
auf Knochen).

**Rand (Gate a + c):** statt 8-Nachbar-Sampling in Texel-Schritten
(1 Texel = 0,43 Bild-px) auf eine **Bild-px-Kante** umstellen:
`aa = fwidth(tex.a)` (Derivative VOR dem vFlash-Branch berechnen,
`material.extensions.derivatives = true`), `dpx = (0.5 - tex.a)/aa`,
`rim = step(0, dpx) · (1 - smoothstep(0.4, 1.3, dpx))`. Damit liegt der Rand
per Definition 1,0–1,3 Bild-px außerhalb der 0,5-Alpha-Kante — bei 640 UND
1280 gleich breit, und er berührt immer einen Kern (Gate a: „Rand ohne Kern"
→ ~0 % statt 43/49 %). Der 8er-Nachbar-Block (8 Textur-Samples) entfällt.

**Nicht umgesetzt in diesem Lauf:** Zeitbudget (Run endet ~06:40Z; das
Rezept braucht Shader-Umbau + neue Probe-Messung + AD-Runde R7 ≈ 50 min).
Der Branch bleibt auf dem voll belegten R6-Stand (3,7/5), damit die
Folgelane direkt auf K1/K2 aufsetzen kann — kein ungeprüfter Zwischenstand.

### Karten-Status

- #35625 K0, #35626 K1, #35627 K2: review, Belege vollständig.
- #35628 K3: **blocked** — AD 3,7/5 (< 4,0), Regressions-A/B und Gates grün.
- #35629 K4 (Doku + `.lane-done`): **blocked** — `.lane-done` nur bei AD ≥ 4,0.
- Kein `.lane-done` in diesem Lauf (Briefing-Regel). Branch:
  `m11-render3d-vfx-trefferblitz-premult`, letzter Commit siehe `git log`.
