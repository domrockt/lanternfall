# Lane m11-render3d-gegner-hoehe-zellkompensation — Höhen-Kompensation 96er-Zelle (21 Forge-Typen)

Worktree `/home/ai/games/lf-lanes/m11-render3d-gegner-hoehe-zellkompensation`,
Branch `m11-render3d-gegner-hoehe-zellkompensation`.
Ausgangspunkt: `~/games/.dispatch/requests.md` (2026-12-01 ~02:5xZ / ~04:2xZ, m11-assets-zellframing-rest-a/-b)
und Job `m11-render3d-gegner-hoehe-zellkompensation`.

## K0 KERNBEFUND (VERIFY-FIRST): Bedarf ist auf main bereits geschlossen

**21/21 Forge-Typen liegen im Zielband.** Kein `src`-Eingriff nötig, kein Rebake, keine
`public/v2/**`-Änderung. Messung (read-only, zwei unabhängige Quellen):

- Zellinhalt aus `public/v2/enemies/<typ>/atlas.png` (384²/4×4/96, Alpha-BBox je Zelle, th 127 = Shader-Alpha-Test),
- gerenderte Bildhöhe als Masken-Silhouette (`scripts/m11-gegner-klassenband-probe.mjs`, gepinnte Instanz
  bei REF 25 m, game-Kamera, 4 Frames × 4 Richtungen, **Maximum = Hüllkurve**).
- Band (vor der Messung fixiert, ACCEPTANCE/Claude 2026-11-29 12:15Z): **6–8 % bei 1,1 m,
  proportional ×heightM/1,1, ±0,3 pp**.

| Typ | heightM | InhaltsH/96 px (th127) | Füll max/med | Bake-Fill (127) | Ist-Bildhöhe (nach K4c) | Soll-Band | ΔMitte | im Band |
|---|---|---|---|---|---|---|---|---|
| ghoul | 1.10 | 84 | 0.875/0.781 | 0.875 | 7.08 % | 5.70–8.30 % | +0.08 | ja |
| cultist | 1.10 | 82 | 0.854/0.844 | 0.854 | 7.08 % | 5.70–8.30 % | +0.08 | ja |
| knight | 1.25 | 76 | 0.792/0.760 | 0.792 | 7.92 % | 6.52–9.39 % | −0.04 | ja |
| imp | 0.85 | 80 | 0.833/0.813 | 0.833 | 5.42 % | 4.34–6.48 % | +0.01 | ja |
| skeleton | 1.10 | 81 | 0.844/0.802 | 0.844 | 6.94 % | 5.70–8.30 % | −0.06 | ja |
| bogzombie | 1.05 | 83 | 0.865/0.813 | 0.865 | 6.67 % | 5.43–7.94 % | −0.01 | ja |
| witchling | 0.90 | 84 | 0.875/0.844 | 0.875 | 5.69 % | 4.61–6.85 % | −0.04 | ja |
| scarecrow | 1.30 | 83 | 0.865/0.844 | 0.865 | 8.33 % | 6.79–9.75 % | +0.06 | ja |
| banshee | 1.20 | 84 | 0.875/0.818 | 0.875 | 7.78 % | 6.25–9.03 % | +0.14 | ja |
| golem | 1.60 | 83 | 0.865/0.844 | 0.865 | 10.42 % | 8.43–11.94 % | +0.24 | ja |
| harpy | 1.10 | 79 | 0.823/0.698 | 0.823 | 7.08 % | 5.70–8.30 % | +0.08 | ja |
| lich | 1.40 | 84 | 0.875/0.823 | 0.875 | 9.03 % | 7.34–10.48 % | +0.12 | ja |
| wraith | 1.20 | 87 | 0.906/0.792 | 0.906 | 7.78 % | 6.25–9.03 % | +0.14 | ja |
| gargoyle | 1.30 | 83 | 0.865/0.818 | 0.865 | 8.33 % | 6.79–9.75 % | +0.06 | ja |
| abom | 1.50 | 85 | 0.885/0.844 | 0.885 | 9.72 % | 7.88–11.21 % | +0.17 | ja |
| voidcaller | 1.35 | 84 | 0.875/0.813 | 0.875 | 8.75 % | 7.06–10.12 % | +0.16 | ja |
| bat | 1.00 | 82 | 0.854/0.797 | 0.854 | 6.39 % | 5.15–7.57 % | +0.03 | ja |
| bog_rat | 0.72 | 87 | 0.906/0.870 | 0.906 | 4.44 % | 3.63–5.54 % | −0.14 | ja |
| crow | 0.85 | 85 | 0.885/0.656 | 0.885 | 5.42 % | 4.34–6.48 % | +0.01 | ja |
| reaper_bat | 1.15 | 87 | 0.906/0.802 | 0.906 | 7.36 % | 5.97–8.66 % | +0.04 | ja |
| spider | 0.59 | 81 | 0.844/0.833 | 0.844 | 3.75 % | 2.92–4.59 % | +0.00 | ja |

**Summe: 21/21 im Band**, max |ΔMitte| = **0,24 pp**, Mittel **0,08 pp** (Tor K3: Streuung ≤ 0,5 pp).
Gegenüber der Vorher-Messung (`zellinhalt-vorher.md`) ändert der Fußlinien-Fix die Bildhöhe um ≤ 0,16 pp
(die Skalierung selbst bleibt unverändert; nur der Y-Offset je Pose).
Max |Bake-Fill − Atlas-Fill| = **0,000** → die Kompensation rechnet exakt mit der gezeichneten
Silhouette (Alpha-Test 127), nicht mit der Zellfüllung bei Schwelle 8.
Wisp (`hover`, nicht Teil der 21er-Normalklasse): 5,97 % im Band 4,88–7,21 %.
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader), **0 JS-Fehler**.

### Warum der Bedarf im requests.md-Eintrag trotzdem stand (Beleg-Abgleich)

Der Eintrag nennt Abweichungen „5–26 % zu klein“ (abom 7,1 % vs. Band 8,2–10,9 %) aus den
Sicht-Belegen der Zellframing-Lanes. Diese Shots entstanden **vor** den beiden Merges, die die
Kompensation auf main brachten (Belege: `git log --format='%h %ad' --date=iso -- src/render3d/billboards.ts`):

| Merge/Fix | Commit | Datum | Wirkung |
|---|---|---|---|
| klassenband K2 (Silhouetten-Hüllkurve) | `8b2e52c2c` (Merge `45434062d`) | 2026-12-01 03:04–04:14 | Quad-Höhe = `heightM · 1,06 / Zellfüllung` |
| kante-und-groesse (Sampler + Fill-Schwelle 127) | `ab0eb17bb`, `ecaa8d583` | 2026-12-01 05:58–08:15 | harte Kante, Fill mit gezeichneter Alpha-Schwelle |
| klassen-bind-rest (6 Forge-Sheets gebunden) | `e8565065a` | 2026-12-01 12:39 | bat/bog_rat/crow/reaper_bat/spider/wisp echt im Atlas |

Vorher/Nachher derselben Probe (klassenband-Lane, gleiche Methode/Band):
`~/games/.evidence/m11-render3d-gegner-klassenband/vorher.json` → **19/30 im Band**
(crow 1,53 %, bat 0,97 %, reaper_bat 2,78 %, spider 2,36 %, bog_rat 2,22 %, abom 9,03 %),
`nachher.json` → **30/30**. Die Zellframing-Lanes haben die Figuren in der Zelle verkleinert
(74–90 %), die Kompensation normalisiert die **sichtbare** Höhe wieder auf `heightM`.
Genau der im Job verlangte zentrale Hebel (Faktor ZellPx/InhaltsH) ist also seit 04:14 auf main aktiv.

## Hebel (Ist-Zustand, EINE Stelle: `src/render3d/billboards.ts`)

- `measureCellContent(...)` + `computeContentFill()` (Zeilen ~665–1218): Alpha-BBox je Atlas-Zelle,
  Maximum über Frames × Richtungen = sichtbare Hüllkurve, Schwelle `BILLBOARD_ALPHA_TEST_BYTE = 127`.
- `enemyBillboardHeightM(classHeightM, fill)` (~628): `classHeightM · ENEMY_ENVELOPE_TARGET_FACTOR / fill`,
  `ENEMY_ENVELOPE_TARGET_FACTOR = 1.06` (Ziel 7 % bei 1,1 m).
- `billboardHeightFor()` (~1290) wendet das je Instanz an; `billboardShadowHeightM` rechnet die
  Schattenhöhe auf die FIGUR zurück (kein Schwebeschatten).
- **K4c (Fußlinie, diese Lane):** `measureCellContent` liefert den Bodenrand je Zelle;
  `computeContentFill` speichert ihn als `bottomPadByCell[block][dir*4+frame]`;
  `contentBottomPadForCell(type, frame, facing)` + `groundOffsetFor(..., frame, facing)` setzen die
  Plane der GEZEICHNETEN Pose auf den Boden (Flieger: Hüllkurven-Offset bleibt).
- Keine Tabelle mit Magic-Numbers je Typ: die Füllung und der Bodenrand kommen aus dem Atlas,
  den die Klasse ohnehin rendert.

## K4 AD-Runde 1 → FAIL 3/5 (Fußlinie) → Fix K4c

`art-director` (skill `scene-review-vs-target`) auf Kontaktbogen + Ingame-Shot:
Note **3/5 FAIL**. Größe **4/5** (Envelope im Band, Δ ≤ 0,24 pp), Silhouette **4/5** (unverzerrt,
`TYPE_ASPECT = 1.0` + uniformes `scale.set(h,h,h)`), Schärfe **4/5** (harte 1-px-Kanten, Nearest),
**Fußlinie 2/5 FAIL**: Der Bogen zeigte die Hüllkurven-Pose (`fuss −0,4 px`), die übrigen Anim-Posen
schwebten (ghoul F0 +9,2 px, golem +11,5 px, abom +8,5 px, crow +6,9 px) oder sanken ein
(gargoyle/scarecrow/cultist −3,1…−3,6 px). Im Ingame-Shot war die crow über ihrem Schatten sichtbar.

**Fix K4c (diese Lane, nur `src/render3d/billboards.ts`):**
- `computeContentFill()` misst den Bodenrand jetzt **je Zelle** (`bottomPadByCell[block][dir*4+frame]`,
  Alpha-Test 127) — vorher gab es nur den Bodenrand der Hüllkurven-Pose pro Block.
- `contentBottomPadForCell(type, frame, facing)` (+ `groundOffsetFor(..., frame, facing)`) setzen den
  Y-Offset der **gezeichneten** Pose; `update()` und der Override-Pfad übergeben `frame`/`facing`.
- Flieger (`hover`, z. B. wisp/horror) behalten bewusst den Hüllkurven-Offset — ihre eingebackene
  Schwebehöhe soll nicht pulsieren. Mock/Fallback unverändert (`isRealType`-Gate).
- Kein neuer Draw-Call, keine Shader-/Sampler-/Helligkeitsänderung, keine Änderung an `bosses.ts`/`hero.ts`.

Fußlinie über alle 16 Zellen (dir × frame; Masken-BBox vs. Bodenzeile, REF 25 m, px):

| Typ | Fuß vorher (min/max) | Fuß nachher (min/max) | Bildhöhe nachher |
|---|---|---|---|
| ghoul | −0,1 / +9,2 | −0,5 / +0,5 | 7,08 % |
| golem | −0,5 / +11,5 | −0,4 / +0,4 | 10,42 % |
| abom | −0,6 / +8,5 | −0,4 / +0,5 | 9,72 % |
| harpy | +0,4 / +8,2 | −0,3 / +0,4 | 7,08 % |
| crow | −1,2 / +6,9 | −0,4 / +0,9 | 5,42 % |
| skeleton | +0,2 / +6,2 | −0,4 / +0,5 | 6,94 % |
| reaper_bat | +0,6 / +6,3 | −0,4 / +0,4 | 7,36 % |
| wraith | −0,4 / +6,0 | −0,4 / +0,4 | 7,78 % |
| voidcaller | −1,0 / +5,3 | −0,5 / +0,3 | 8,75 % |
| banshee | −0,2 / +5,0 | −0,5 / +0,5 | 7,78 % |
| lich | +0,4 / +6,7 | −0,4 / +0,5 | 9,03 % |
| gargoyle | −3,6 / +2,4 | −0,4 / +0,5 | 8,33 % |
| scarecrow | −3,6 / +0,8 | −0,5 / +0,5 | 8,33 % |
| cultist | −3,1 / +0,0 | −0,4 / +0,4 | 7,08 % |
| wisp (hover) | +2,0 / +7,2 | +1,5 / +7,6 | 5,97 % |
| horror (hover) | +4,1 / +8,3 | +4,0 / +8,4 | 8,89 % |

**Ergebnis: alle 20 Bodenklassen |Fuß| ≤ 0,9 px** (vorher bis +11,5 / −3,6 px); Flieger unverändert
schwebend (gewollt, Rezept-Animation). Größenband bleibt 21/21 (Tabelle oben, Änderung ≤ 0,16 pp).

## K1–K3 — nicht benötigt (Größen-Hebel war schon auf main)

K1 (Höhen-Hebel), K2 (Erhalt) und K3 (Vorher/Nachher des Größen-Fixes) sind gegenstandslos, weil K0
den Größen-Bedarf als bereits geschlossen belegt (Merges 03:04–08:15Z). Die K3-Tore sind erfüllt:
alle 21 im Band, Streuung 0,24 pp ≤ 0,5 pp, Draw-Calls unverändert (HUD `calls 32` in beiden Shots),
0 JS-Fehler, Renderer gültig. Karten #33223–#33225 stehen mit diesem Befund im backlog.
Die einzige `src`-Änderung dieser Lane ist der aus K4 folgende Fußlinien-Fix K4c.

## K4 AD-Runde 2 — PASS 4/5

`art-director` R2 auf den neuen Belegen (18:30Z): **PASS, Note 4/5**.
- Größe **4/5**: 21/21 Hüllkurven-Posen im Band, max |ΔMitte| 0,24 pp, Änderung zu R1 ≤ 0,16 pp.
- Unverzerrt **4,5/5**: quadratische Zelle + uniformes `scale.set(h,h,h)`, nur Y-Position geändert.
- Fußlinie **5/5**: alle 20 Bodenklassen |Fuß| ≤ 0,9 px (R1: bis +11,5 / −3,6 px); crow steht im
  Ingame-Shot sichtbar auf ihrer Schatten-Ellipse.
- Schärfe **4/5**: unverändert harte 1-px-Kanten/Nearest.

AD-Restpunkte (nicht diese Lane, als Folge dokumentiert):
1. **(d) Bake-Framing je Richtung** (ghoul front 5,42 % vs. Seite 7,08 % ≈ 30 % Streuung; auch crow,
   reaper_bat, wraith) → Karte für die Schmiede/`asset-smith` (Zellinhalt je Richtung gleich hoch framen).
   Der Bandvertrag bleibt bewusst auf der Hüllkurve (kein Per-Frame-Zoom — Pulsieren wäre schlimmer).
2. horror-Kachel (Rezept-Typ, nicht Teil der 21) ist ein Platzhalter-Kasten → `art-producer`.
3. Lesbarkeit im Ingame (spider/crow/voidcaller dark-on-dark, unruhiger Boden, hartkantiges oranges
   Licht-Decal) ist Bestand und außerhalb dieser Lane.

## Abnahme

- `npx tsc --noEmit` rc=0.
- `npm test`: **546 Dateien / 5875 Tests grün** (rc=0, Log `~/tmp/m11-render3d-gegner-hoehe-zellkompensation/test-build2.log`).
- `npm run build` rc=0.
- Branch-Stand: `src`-Fix K4c liegt im Supervisor-Snapshot `8aa698647`, Belege/Doku in `d1de5ed7e`;
  beim Merge den **kompletten Branch** nehmen (beide Commits sind Ancestor von HEAD).


## Belege

- `~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/probe-vorher.json` /
  `probe-nachher.json` (Masken-Silhouette 30 Klassen × 4 Frames × 4 Richtungen inkl. `feetOffPx`,
  Renderer-String, 0 Fehler; vorher = vor K4c, nachher = nach K4c)
- `~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/zellinhalt-vorher.json` / `.md`
  und `zellinhalt-nachher.json` / `.md` (Atlas-Zellinhalt 21+1 Typen, th 8 und th 127, Band-Urteil)
- `~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/ingame.json`
  (echter Renderpfad, 8 Typen, Renderer gültig, 8/8 im Frustum, 0 JS-Fehler; nach K4c neu aufgenommen)
- `shots/abnahme/m11-gegner-hoehe-zellkompensation-kontaktbogen.png` (30 Typen, 1:1-Pixel,
  Bandlinien + %-Werte + Fußzeile; 21 Forge-Typen darin; Stand nach K4c)
- `shots/abnahme/m11-gegner-hoehe-zellkompensation-ingame.png` (beleuchteter Frame, 8 Typen; nach K4c)
- Werkzeug: `scripts/m11-gegner-hoehe-zellkompensation-probe.mjs` (Zellinhalt + Band-Urteil; `--ingame`)
- Vertragstest: `tests/render3d-gegner-hoehe-zellkompensation.test.ts` (8 Tests) — pinnt die 21er-Tabelle
  (heightM, Alpha-BBox-Füllung th127, gerenderte Bildhöhe), die Kette `Quad = heightM·1,06/fill`,
  die Bandgrenzen 6–8 %·h/1,1 ±0,3 pp, Alpha-Test 0,5/Byte 127 und die Streuung ≤ 0,5 pp.

## Pins (SSOT, nicht nachträglich ändern)

- `ENEMY_ENVELOPE_TARGET_FACTOR = 1.06` (7 % bei 1,1 m), `BILLBOARD_ALPHA_TEST = 0.5` (Byte 127).
- Band: 6–8 % bei 1,1 m, proportional, ±0,3 pp; REF-Distanz 25 m.
- Fußlinie (K4c): Boden-Offset aus dem Bodenrand der GEZEICHNETEN Zelle (`bottomPadByCell`,
  `dir*4+frame`); Bodenklassen |Fuß| ≤ 0,9 px über alle 16 Zellen, Flieger behalten Hüllkurven-Offset.
- Probe-Tabelle (`zellinhalt-vorher.json` / `-nachher.json`) pinnt heightM + Ist-Füllung je Typ.
