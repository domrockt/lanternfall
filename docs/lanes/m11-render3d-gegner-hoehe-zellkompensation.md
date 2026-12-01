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

| Typ | heightM | InhaltsH/96 px (th127) | Füll max/med | Bake-Fill (127) | Ist-Bildhöhe | Soll-Band | ΔMitte | im Band |
|---|---|---|---|---|---|---|---|---|
| ghoul | 1.10 | 84 | 0.875/0.781 | 0.875 | 7.08 % | 5.70–8.30 % | +0.08 | ja |
| cultist | 1.10 | 82 | 0.854/0.844 | 0.854 | 7.08 % | 5.70–8.30 % | +0.08 | ja |
| knight | 1.25 | 76 | 0.792/0.760 | 0.792 | 8.06 % | 6.52–9.39 % | +0.11 | ja |
| imp | 0.85 | 80 | 0.833/0.813 | 0.833 | 5.42 % | 4.34–6.48 % | +0.01 | ja |
| skeleton | 1.10 | 81 | 0.844/0.802 | 0.844 | 6.94 % | 5.70–8.30 % | −0.06 | ja |
| bogzombie | 1.05 | 83 | 0.865/0.813 | 0.865 | 6.67 % | 5.43–7.94 % | −0.01 | ja |
| witchling | 0.90 | 84 | 0.875/0.844 | 0.875 | 5.69 % | 4.61–6.85 % | −0.04 | ja |
| scarecrow | 1.30 | 83 | 0.865/0.844 | 0.865 | 8.33 % | 6.79–9.75 % | +0.06 | ja |
| banshee | 1.20 | 84 | 0.875/0.818 | 0.875 | 7.78 % | 6.25–9.03 % | +0.14 | ja |
| golem | 1.60 | 83 | 0.865/0.844 | 0.865 | 10.42 % | 8.43–11.94 % | +0.24 | ja |
| harpy | 1.10 | 79 | 0.823/0.698 | 0.823 | 6.94 % | 5.70–8.30 % | −0.06 | ja |
| lich | 1.40 | 84 | 0.875/0.823 | 0.875 | 9.03 % | 7.34–10.48 % | +0.12 | ja |
| wraith | 1.20 | 87 | 0.906/0.792 | 0.906 | 7.64 % | 6.25–9.03 % | +0.00 | ja |
| gargoyle | 1.30 | 83 | 0.865/0.818 | 0.865 | 8.33 % | 6.79–9.75 % | +0.06 | ja |
| abom | 1.50 | 85 | 0.885/0.844 | 0.885 | 9.72 % | 7.88–11.21 % | +0.17 | ja |
| voidcaller | 1.35 | 84 | 0.875/0.813 | 0.875 | 8.61 % | 7.06–10.12 % | +0.02 | ja |
| bat | 1.00 | 82 | 0.854/0.797 | 0.854 | 6.39 % | 5.15–7.57 % | +0.03 | ja |
| bog_rat | 0.72 | 87 | 0.906/0.870 | 0.906 | 4.58 % | 3.63–5.54 % | +0.00 | ja |
| crow | 0.85 | 85 | 0.885/0.656 | 0.885 | 5.42 % | 4.34–6.48 % | +0.01 | ja |
| reaper_bat | 1.15 | 87 | 0.906/0.802 | 0.906 | 7.22 % | 5.97–8.66 % | −0.10 | ja |
| spider | 0.59 | 81 | 0.844/0.833 | 0.844 | 3.75 % | 2.92–4.59 % | +0.00 | ja |

**Summe: 21/21 im Band**, max |ΔMitte| = **0,24 pp**, Mittel **0,07 pp** (Tor K3: Streuung ≤ 0,5 pp).
Max |Bake-Fill − Atlas-Fill| = **0,000** → die Kompensation rechnet exakt mit der gezeichneten
Silhouette (Alpha-Test 127), nicht mit der Zellfüllung bei Schwelle 8.
Wisp (`hover`, nicht Teil der 21er-Normalklasse): 6,11 % im Band 4,88–7,21 %.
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
- `billboardHeightFor()` (~1290) wendet das je Instanz an; `billboardShadowHeightM` und
  `billboardGroundOffsetM` rechnen Schatten/Fußpunkt passend zurück (kein Schwebeschatten).
- Keine Tabelle mit Magic-Numbers je Typ: die Füllung kommt aus dem Atlas, den die Klasse ohnehin rendert.

## K1–K4 — nicht benötigt (kein Fix, keine `src`-Änderung)

K1 (Hebel), K2 (Erhalt), K3 (Vorher/Nachher-Fix) und K4 (AD-Runde für einen Fix) sind gegenstandslos,
weil K0 den Bedarf als bereits geschlossen belegt. Die K3-Tore sind durch die K0-Messung erfüllt:
alle 21 im Band, Streuung 0,24 pp ≤ 0,5 pp, Draw-Calls unverändert (kein Code angefasst), 0 JS-Fehler,
Renderer gültig. Karten #33223–#33225 gehen mit diesem Befund zurück ins backlog;
K4 (AD-Abnahme des Ist-Stands, skill `scene-review-vs-target`) läuft auf den Belegen unten.

## Belege

- `~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/probe-vorher.json`
  (Masken-Silhouette 30 Klassen × 4 Frames × 4 Richtungen, Renderer-String, 0 Fehler)
- `~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/zellinhalt-vorher.json` / `.md`
  (Atlas-Zellinhalt 21+1 Typen, th 8 und th 127, Band-Urteil)
- `~/games/.evidence/m11-render3d-gegner-hoehe-zellkompensation/ingame.json`
  (echter Renderpfad, 8 Typen, Renderer gültig, 8/8 im Frustum, 0 JS-Fehler)
- `shots/abnahme/m11-gegner-hoehe-zellkompensation-kontaktbogen.png` (30 Typen, 1:1-Pixel,
  Bandlinien + %-Werte + Fußzeile; 21 Forge-Typen darin)
- `shots/abnahme/m11-gegner-hoehe-zellkompensation-ingame.png` (beleuchteter Frame, 8 Typen)
- Werkzeug: `scripts/m11-gegner-hoehe-zellkompensation-probe.mjs` (Zellinhalt + Band-Urteil; `--ingame`)
- Vertragstest: `tests/render3d-gegner-hoehe-zellkompensation.test.ts` (8 Tests) — pinnt die 21er-Tabelle
  (heightM, Alpha-BBox-Füllung th127, gerenderte Bildhöhe), die Kette `Quad = heightM·1,06/fill`,
  die Bandgrenzen 6–8 %·h/1,1 ±0,3 pp, Alpha-Test 0,5/Byte 127 und die Streuung ≤ 0,5 pp.

## Pins (SSOT, nicht nachträglich ändern)

- `ENEMY_ENVELOPE_TARGET_FACTOR = 1.06` (7 % bei 1,1 m), `BILLBOARD_ALPHA_TEST = 0.5` (Byte 127).
- Band: 6–8 % bei 1,1 m, proportional, ±0,3 pp; REF-Distanz 25 m.
- Probe-Tabelle (`zellinhalt-vorher.json`) pinnt heightM + Ist-Füllung je Typ.
