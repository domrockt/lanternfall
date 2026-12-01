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

> **art-director-Urteil (02.12.): FAIL — S 3/5, N 3/5, „harter Strich: Ja"**
> Belege `shots/abnahme/m11-water-rim-kante-{vorher,nachher}-{S,N}.png`.
>
> - **S 3/5:** „Die 7-px-Platte ist echt weg (jetzt 2–3 px, im Bild eindeutig
>   dünner), Richtung stimmt. Aber der Rest ist noch **kein Übergang, sondern ein
>   gezeichneter Strich**: eine einzige, knallig helle, über die ganze Länge
>   gleichfarbige Linie mit harter Ober- und Unterkante … +96 Luma in einem Pixel."
>   Konkrete Hebel: (1) RIM_MIX 0,85 → 0,45–0,65 entlang `macro`/`edgeDist`
>   modulieren; (2) 1-px-Teil-Stufe unter der Linie; (3) 1-px-Notch glätten.
> - **N 3/5:** „Im Bild ist keine Änderung nachweisbar (2 px vorher, 2 px
>   nachher) – der geforderte 7 px → 2–3 px ist hier gar nicht passiert, sondern
>   war schon vorher im Korridor." Die Treppenkante selbst wäre ein anderer
>   Hebel (Kanten-AA an der Maskenkante), nicht die Breite.
> - Unverändert/gut: Wasserfarbe, Mondpfad-Spiegelung, Tiefen-Rampe; Renderer
>   Mesa Intel RPL-S (kein SwiftShader).
>
> **Zielkonflikt:** Der Brief pinnt `RIM_MIX`/`RIM_LINE_*` als unverändert
> („RIM_MIX/RIM_LINE_* bleiben", K3-Test pinnt RIM_MIX 0.85). Genau diese
> Konstanten nennt der art-director als Hebel gegen den „gezeichneten Strich".
> Mit dem freigegebenen Hebel ist die Breiten-Abnahme erfüllt, die
> AD-Note ≥ 4/5 aber strukturell nicht erreichbar (Details Runde 2 unten).

## K4 Runde 2 — Teil-Stufe versucht und verworfen (Bremse: 2 Iterationen)

Einziger brief-konformer Versuch gegen den harten Strich: den Rim-Mix zur
Wasserseite abfallen lassen (`rimMix = RIM_MIX · (0.45 + 0.55 · edgeDist/0.017)`,
RIM_MIX-Wert und RIM_LINE_*/WET unverändert). Ergebnis (Probe `--tag=nachher2`,
Beleg `~/games/.evidence/m11-render3d-water-rim-kante/runde2-taper-verworfen.json`):

- S-Profil an der Linie: nur **1 px** ändert sich (s=−4: Luma 0,678 → 0,611),
  s=−2/0 bleiben 0,446/0,462. Bei 2,6 px Bandbreite ist keine glaubwürdige
  Gradation möglich — der Effekt ist ein einzelner Pixel.
- Die Messung kippt dadurch: RIM-Peak 0,659 liegt jetzt **unter** dem
  Ufer-Rauschen (0,691–0,842), der Kontur-Lauf springt 3 → 16 px
  (`korridorOk: false`). Das ist ein Proben-Artefakt (Peak-Suche ±12 px), aber
  es zeigt: der Taper nimmt dem Saum die Signalstärke, ohne den Strich zu lösen.
- **Verworfen, Quelltext zurück auf den gemessenen Stand** (kein Taper im Baum).
  Iterationsbudget des Briefings damit ausgeschöpft.

**Konsequenz:** K4 (AD ≥ 4/5) und K5 (`.lane-done`) sind **blocked** bis zur
Entscheidung: (A) Breiten-Fix abnehmen und „organischer Saum" als Folge-Karte
mit `RIM_MIX`-Modulation freigeben, oder (B) `RIM_MIX`-Modulation in dieser Lane
erlauben (dann K3-Pin anpassen). Beides braucht Lead/AD-Freigabe, nicht noch
eine Messrunde.

## K5 — Doku, Gates, Abschluss (Commit siehe `git log`, #30700)

Gates auf dem Lane-Stand (nach K1–K4):

| Gate | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npm run build` | rc=0 (inkl. Prop-GLB-Copy, nur Chunk-Size-Hinweis) |
| `npm test` | **515 Dateien / 5422 Tests grün**, rc=0 |
| `git status --ignored` | nur `.opencode/board.json` (Kartenbuchung), keine Reste im Worktree |

**`.lane-done` ist NICHT gesetzt:** K4 (art-director ≥ 4/5) ist FAIL 3/5 und
braucht die Freigabe-Entscheidung aus K4 Runde 2 (Zielkonflikt RIM_MIX).
Der gemessene Lieferstand (K1–K3, Breite S 7→3 px, Korridor grün, Suite grün)
liegt vollständig committet; ohne Entscheidung keine weitere Messrunde.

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
- **Folgekarte:** `m11-render3d-water-saum-organisch` (RIM_MIX-Modulation /
  Kanten-AA gegen den „gezeichneten Strich", AD-Rest 3/5) — eigener Scope.

## Merge auf main (2026-12-01, Lead-Entscheidung Argus, Option A)

- **Entscheidung:** Der Breiten-Fix wird **abgenommen** (S-Saum 7 → 3 px,
  Korridor grün, K1–K3 done, Branch-Commit `d67fd1cd`). Die RIM_MIX-Modulation
  („organischer Saum") ist in dieser Lane **TABU** (Runde-2-Versuch kostete den
  einzigen messbaren Pixel und kippte die Probe 3 → 16 px).
- **Rebase auf main** (`git rebase -X ours main`): Konflikte nur
  `.opencode/board.json` → main-Fassung behalten, Karten danach per `board_add`
  neu angelegt. `src/render3d/water.ts` unverändert übernommen:
  `rim = myWater > 0.5 && edgeDist <= 0.017 ? 1.0 : 0.0`; `RIM_MIX` 0.85,
  `RIM_LINE_*`, `RIM_WET_*` unangetastet.
- **Probe auf dem Rebase-Stand** (1 Lauf, `--tag=rebase`, 960×540 = Messpunktmaß
  des Vorgänger-Scans, fixer Seed/Kamera, T = 7,25 s):
  | Ufer | px | Korridor |
  |---|---|---|
  | S | **3** | 2–3 ✅ |
  | N | **2** | 1–2 ✅ |
  | mp | **1** | 1–2 ✅ |
  | W / rng | **null** | 0 ✅ |
  `korridorOk: true`, `pass: true`, `errors: []`,
  Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.
  Alle drei Ufer = Endstand des Lane-Branches → der Rebase hat keine Zahl verändert.
- **Merge-Commit `429b165c`** (`git merge-base --is-ancestor … main` rc=0),
  `npx tsc --noEmit` rc=0, `tests/render3d-water-rim-kante.test.ts` 10/10 grün,
  `npm run build` rc=0, volle Suite auf main **528 Dateien / 5582 Tests grün**
  (`npx vitest run`, EXIT=0).
- **Kontroll-Shots** (`--wait 4000`, Lehre 2026-12-01T12:49: Default 700 ms zeigt
  schwarze Chunk-Bake-Flächen, die kein Regress sind):
  `shots/merge-m11-render3d-water-rim-kante-check-960.png` (960×540) und
  `…-check-1280.png` (1280×720) — 0 JS-Fehler, keine schwarzen Flächen
  (Messung: Anteil Pixel mit RGB-Summe < 24 = 0,000 in beiden Shots).
- **`.lane-done` bewusst NICHT gesetzt** und nicht nach main übernommen.
- Board: Lane-Karten als #32453–#32457 übernommen (lane #30696–#30700);
  K1/K2/K3/K5 done, K4 `blocked` mit Grund (AD-Rest = RIM_MIX-Scope, Folgekarte).
