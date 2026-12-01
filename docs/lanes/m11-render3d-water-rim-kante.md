# Lane m11-render3d-water-rim-kante

Auftrag: den **S-Ufer-Saum** von 7 px auf 2–3 px bringen — es ist die
**Wasser-RIM-Linie** (`src/render3d/water.ts`, nicht der Boden). Belegt von der
Vorgänger-Lane `m11-render3d-terrain-s-kai-kontur` (A/B: `terrainOnly` max 0,554,
`waterOnly` pixelgleich 159,176,183). Hebel: `edgeDist` in der rim-Zeile.

## K1 — Vorher-Probe (Commit 84aebcf1, #30696)

`scripts/m11-water-rim-kante-probe.mjs` (neu; Messkern = 1-px-Masken-Scan von
`scripts/m11-ufer-saum-maskenscan.mjs`, damit die Zahlen direkt mit dem belegten
7-px-Plateau vergleichbar sind). Kamera/Welt/Seed fix, T = 7,25 s (Nacht),
960×540, 6 Punkte (O/W/S/N + rng + mp). Gemessen: RIM-Band um die Wasserlinie
(Luma ≥ max(landBase, waterBase) + 0,10), plus RIM-Konstanten, Renderer-String,
JS-Fehler, Determinismus.

```
node scripts/m11-water-rim-kante-probe.mjs --tag=vorher
```

| Ufer | Kontur | Ziel dieser Lane |
|---|---|---|
| **S** | **7 px** | 2–3 px |
| N | 2 px | 1–2 px |
| mp | 2 px | 1–2 px |
| W | null (keine messbare Kontur) | 0 |
| rng | null | 0 |
| O | nicht sichtbar (Bank verdeckt) | – |

Renderer **`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`**
(kein SwiftShader), `errors: []`, Determinismus 2× bitgleich, `pass: true`.
RIM-Konstanten im JSON: RIM_MIX 0.85, RIM_LINE_BASE 0.54, RIM_LINE_NOTCH 0.04,
RIM_WET_* 0.58/0.02/0.68/0.04/0.25.

Belege: `~/games/.evidence/m11-render3d-water-rim-kante/vorher-rim-kante.json`
+ `vorher-*.png`, Abnahme-Shots `shots/abnahme/m11-water-rim-kante-vorher-*.png`.

## K2 — Fix `water.ts` (Commit f9bcede4, #30697)

Eine Zeile, ein Hebel:

```diff
-  float rim = myWater > 0.5 && edgeDist <= (0.02 + 0.03 * macro) ? 1.0 : 0.0;
+  float rim = myWater > 0.5 && edgeDist <= 0.017 ? 1.0 : 0.0;
```

Der 2-m-Notch (`0.03·macro`) war die Ursache der 7 px am S-Ufer (0,02–0,05 m).
Die Briefing-Vorgabe „konstant 0.02“ maß im 1-px-Scan am S-Ufer noch **4 px**
(Ufer-Shelf/Projektion, ~0,005 m/px). Deshalb ein begrenzter Sweep auf demselben
Hebel (je ein Probe-Lauf, keine Wiederholung):

| `edgeDist` | S | mp |
|---|---|---|
| 0.020 | 4 | 2 |
| 0.018 | 4 | 1 |
| **0.017** | **3** | **1** |
| 0.016 | 3 | null |
| 0.015 | 3 | null |

**0.017 ist der einzige Wert, der S 2–3 px UND mp 1–2 px gleichzeitig trifft**
(bei ≤0,016 kippt die mp-Linie unter die Messschwelle — der mp-Viewpoint sieht
die 1,5-cm-Linie nur noch als Subpixel). Ripple-Lift (`water.ts:1507`) blieb
unangetastet: er verschiebt die Wasserlinie landwärts, verbreitert aber nicht
das Band — der Korridor war ohne ihn erreichbar. `RIM_MIX`, `RIM_LINE_*`,
`RIM_WET_*`, Mondpfad, Wasserfarbe und Tiefen-Rampe sind nicht geändert.

## K3 — Test (Commit 4580b753, #30698)

`tests/render3d-water-rim-kante.test.ts`, **10/10 grün**:
rim-Gate exakt `edgeDist <= 0.017` und kein `0.03 * macro` mehr; 0,017 m / 0,0066 m/px
∈ [2,3] px; RIM_MIX/RIM_LINE_*/RIM_WET_* gepinnt; Ripple-Konstanten gepinnt;
Schaum-Kante (`foamBand`) und feuchtes Vorband (wet) tragen ihre alten Formeln;
Tiefen-Rampe (`depthAt`/`deepMixAt`/`waterBaseLumAt`) bitgleich an den
dokumentierten Werten; nur **eine** Stelle im Quelltext nutzt 0.017; Mondpfad-
Konstanten + `moonPathWeightAt`-Semantik (Achse/lateral/exp-Fade) und das
Shader-Gate unverändert. Keine Assertion wurde ans Ist angepasst.

## K4 — Nachher-Beleg + art-director

```
node scripts/m11-water-rim-kante-probe.mjs --tag=nachher
```

| Ufer | Vorher | **Nachher** | Korridor | ok |
|---|---|---|---|---|
| **S** | 7 px | **3 px** | 2–3 | ✅ |
| N | 2 px | **2 px** | 1–2 | ✅ |
| mp | 2 px | **1 px** | 1–2 | ✅ |
| W | null | **null** | 0 | ✅ |
| rng | null | **null** | 0 | ✅ |

Renderer iGPU (s. o.), `errors: []`, Determinismus bitgleich, `korridorOk: true`,
`pass: true`. Kein neuer harter Rand: die RIM-Farbe (0,678 Luma am S-Ufer) ist
unverändert, nur der Lauf ist kürzer; Schaum-/Wet-Band und Tiefen-Rampe sind
formelgleich.
Abnahme-Shots: `shots/abnahme/m11-water-rim-kante-nachher-{S,N,W}.png`
(+ `-S-zoom3x.png`, `-N-zoom3x.png`), Vollbelege in
`~/games/.evidence/m11-render3d-water-rim-kante/nachher-*.png`.

> art-director-Urteil: _wird nach dem Review eingetragen_ (S und N je ≥ 4/5
> gefordert, „kein harter Strich“, Übergang glaubwürdig).

## K5 — Doku, Gates, Abschluss (Commit siehe `git log`, #30700)

Gates auf dem Lane-Stand (nach K1–K4):

| Gate | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npm run build` | rc=0 (inkl. Prop-GLB-Copy, nur Chunk-Size-Hinweis) |
| `npm test` | **515 Dateien / 5422 Tests grün**, rc=0 |
| `git status --ignored` | nur `.opencode/board.json` (Kartenbuchung), keine Reste im Worktree |

Geänderte Dateien der Lane: `src/render3d/water.ts` (1 Zeile),
`tests/render3d-water-rim-kante.test.ts` (neu),
`scripts/m11-water-rim-kante-probe.mjs` (neu),
`docs/lanes/m11-render3d-water-rim-kante.md`, `shots/abnahme/m11-water-rim-kante-*.png`.
Nichts außerhalb der Disponent-Zuteilung.

## Offene Punkte

- **mp** liegt mit 1 px an der Messschwelle; 0,016 m würde die Linie dort
  unsichtbar machen. Wenn der mp-Viewpoint künftig mehr Kontur braucht, ist das
  ein eigener Hebel (Ripple/Occlusion am Mondpfad-Ufer), nicht der RIM-Saum.
- **O** ist in diesem Probe-Viewpoint von der Bank verdeckt → keine Messung;
  die drei übrigen Himmelsrichtungen (S/N/W) + mp/rng decken den Korridor ab.
- Die 7-px-Ursache war der macro-Notch; der konstante Wert ist bewusst *ein*
  Zahlenwert für alle Ufer — bei künftigen Ufer-Profilen mit anderem
  Projektionsmaßstab zuerst die Probe laufen lassen, nicht den Wert raten.
