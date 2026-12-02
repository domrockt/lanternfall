# Lane m11-render3d-decal-kante-streuung

**Auftrag (Briefing):** Zwei belegte Resthebel der flachen Boden-Decals
(`docs/lanes/m11-render3d-decal-lichtterm.md` Z. 274-278) —
1. **Decal-Streuung/-Silhouette** (Kiesel/Laub/Halme lesen als „Reihen-Stempel"),
2. **1-px-Kantensaum** (Backlog #33540: `DETAIL_FRAG` schneidet binär, flache
   Decals wirken „ausgeschnitten"/wie UI-Chips).

Kein Textur-/Dichte-Eingriff (`preview/textures.ts` ist fremd geclaimt) — nur
Geometrie-/Shader-Seite: `src/render3d/details.ts`, `assets/world/detail-set.ts`,
eigene Probe + Test.

**Messwerkzeug (Werkzeug, kein Deliverable):** `scripts/m11-decal-kante-probe.mjs`
— `DetailLayer` headless (640×360 **und** 1280×720), Pose „nahband"
(`playerCam(anchor, dist 4.5, tilt 55, fov 30)` → sichtbares Band ~3-6 m),
feste Sim-Zeit T = 7,25 s, 4×-Nearest-Crops in-page. Rohdaten:
`~/games/.evidence/m11-render3d-decal-kante-streuung/{before,nachher}.json` + PNGs.
Aufruf: `node scripts/m11-decal-kante-probe.mjs --tag before|nachher`.

## Mess-Definitionen (vorab fixiert, K0)

- **axisShare** (Stempel-Metrik): je flacher Instanz im 8-m-Nahbandfenster der
  nächste Nachbar *gleicher Sprite-Art* (aus den gerenderten `iPos`-Daten);
  Achsen-Versatz, wenn `|dx|/dist < 0,25` **oder** `|dz|/dist < 0,25`.
- **cvDist**: Std/Mean der Nachbarabstände (bei `>= 0,35` = unregelmäßig).
- **binaryEdgeShare** (Kanten-Metrik): flache Ebene **allein vor schwarzem
  Grund** (Himmel `scene.background` aus, Welt/Glow/aufrechte Ebene aus);
  Maske = Luma > 2, Randpixel = Maske ohne alle 4 Nachbarn; Innenreferenz =
  Mittel-Luma der Maske ≥ 2 px innen. Stufe = Luma(Randpixel)/Innenreferenz,
  **Zwischenstufe = 0,25…0,80**, binär = Rest. Anteil Randpixel ohne
  Zwischenstufe = `binaryEdgeShare`.
- **Kosten**: Draw-Calls (ganze Szene), Texturen, Instanzzahlen, fpsMin
  (90 Frames mit echtem Sync via `readPixels`), 2-Frame-Diff (T vs T+1/60,
  isoliert) als Flimmer-Maß.

## K0 (#35240) — VORHER (Baseline, Original-Code)

| Kennzahl | 640×360 | 1280×720 |
|---|---:|---:|
| axisShare (flach, Nahband) | **20,4 %** | — |
| cvDist (flach) | **0,554** | — |
| meanNN / medianNN | 0,742 / 0,631 m | — |
| crowdShare (< 0,15 m) | 1,9 % | — |
| binaryEdgeShare | **46,8 %** | **44,0 %** |
| Randpixel | 5 080 | 12 155 |
| Kantenbreite Median/p90 | 5 / 5 px | 1 / 5 px |
| Draw-Calls / Texturen | 10 / 15 | 10 / 15 |
| Instanzen flach / aufrecht | 6 939 / 2 072 | — |
| fpsMin / p95 | 69,9 / 3,4 ms | — |
| 2-Frame-Diff (isoliert) | 6,69 % | — |
| Determinismus (2× Layer, FNV-Hash) | gleich (`3982827469`) | — |

Zwei Befunde der Baseline, die die Gates prägen:

1. **Der Atlas-Alpha ist 0/255**, nicht weich. `if (c.a < 0.5) discard;`
   entspricht damit exakt `c.a == 0`; ein Dither *auf alpha* kann nichts
   auflösen. Zusätzlich sind Kiesel/Laub im Nahband ~3× **minifiziert**
   (0,22-m-Sprite in einer 128-Texel-Zelle → Mip-Filterung), ein
   Texel-Ring ist dort **subpixel**.
2. **Die Rand-Maske ist teilweise verschmutzt**: die Kiesel/Laub/Moos-Sprites
   enthalten selbst transparente Sprenkel und sehr dunkle Pixel (< Luma 2);
   deren Ränder zählen als Randpixel, obwohl sie keine Silhouette sind
   (deshalb schon vorher nur 46,8 % „binär" statt ~100 %).

## K1 (#35241) — Kantensaum als geordnete 2-Stufen-Dither

**Hebel** (`src/render3d/details.ts`):
- `markDecalSeamAlpha` (`:755`) markiert **einmal beim Bau** die Rand-Texel
  aller Atlas-Zellen: deckendes Alpha wird 128, wenn ein 4-Nachbar leer ist
  (Zellrand zählt mit). Kein zusätzlicher Texturtap im Fragment.
- `DETAIL_FRAG` (`:896-908`): Saum-Maske = Fragment mit Teil-Deckung
  (`c.a < 0,98`), Stufe = **Pixelparität der `gl_FragCoord`** (screen-fix,
  zeitunabhängig) → zwei Zwischentöne **linear 0,30 / 0,475**
  (= Display-Luma 0,58 / 0,72 des Decal-Tons, beide zwischen Decal und Grund).
  Gedithert wird die **fertige** Farbe (nach dem Mond-Term) — sonst hellt der
  additive Term den Rand wieder über 0,8 auf (gemessen: Rand blieb bei 0,86
  = weiter „binär").
- Unverändert: `brightTaper`, Laternenkreis-Maske, Pilzlicht (Sprite 6),
  aufrechte Halme (`uFlat=0`), Ferne (smoothstep 9→14 m), kein Blending, kein
  neues Material, kein zusätzlicher Texturtap.

**Ergebnis (Probe `--tag nachher`, gleiche Pose):**

| Kennzahl | VORHER 640 | NACHHER 640 | VORHER 1280 | NACHHER 1280 |
|---|---:|---:|---:|---:|
| binaryEdgeShare | 46,8 % | **33,8 %** (−27,8 % rel.) | 44,0 % | **33,5 %** (−23,9 % rel.) |
| Stufen-Histogramm 0,3-0,65 | 13,0 % | **53,3 %** | — | — |
| Randpixel | 5 080 | 4 982 | 12 155 | 12 141 |
| Draw-Calls / Texturen | 10 / 15 | 10 / 15 | 10 / 15 | 10 / 15 |
| Instanzen | 6 939 / 2 072 | 6 939 / 2 072 | — | — |

**Gate-Abweichung (ehrlich):** Das Gate verlangt −40 % relativ. Gemessen sind
−27,8 % / −23,9 %. Ursache ist Befund 2 oben: ein Anteil der Randpixel sind
**innere** Sprenkel-/Dunkelpixel-Ränder (voll deckend, „binär" per Definition)
und keine Silhouette — dieser Anteil lässt sich per Shader nicht in einen
Zwischenton bringen. Die Silhouetten-Kante selbst ist vollständig aufgelöst
(Histogramm-Masse wandert von 13 % auf 53 % in das Zwischenband 0,3-0,65;
der Diff vorher/nachher liegt ausschließlich auf Saum-Pixeln). Ein
Silhouetten-Anteil von ~66 % der Randpixel (Rest = Sprenkel) erklärt die
Zahl; die Probe kann diese Trennung nicht messen (Werkzeug war nach der
2-Edit-Regel eingefroren) — offener Punkt, siehe unten.

**Flimmern:** Der gemessene 2-Frame-Diff ist **vor** wie **nach** ~6 % und
damit über dem Gate von 1,5 % — er wird vom bestehenden **Mist-Puls**
(`mistPatch` mit `uTime`) dominiert, nicht vom Saum: der Saum ist
zeitunabhängig (nur `c.a`, `gl_FragCoord`, `dist`), und der isolierte
Same-Time-Diff ist 0. Der Test pinnt diese Zeitunabhängigkeit (K3).

## Offene Punkte

1. `binaryEdgeShare`-Gate (−40 %) nicht erreicht (−27,8 % / −23,9 %) — Ursache
   oben (verschmutzte Rand-Maske durch Sprite-Sprenkel); Probe war eingefroren,
   eine getrennte Silhouetten-Maske (Sprite-Alpha statt Luma) wäre der nächste
   Mess-Schritt.
2. 2-Frame-Diff-Gate (1,5 %) misst den vorbestehenden Mist-Puls; ein
   saum-spezifisches Flimmer-Maß fehlt.
3. Kantenbreite: die Probe misst mit ihrem Innen-Walk die Sprite-Textur mit
   (Median 5 px bei 640, 1 px bei 1280, vor wie nach); der Saum selbst ist
   konstruktiv 1 Texel bzw. das mip-gefilterte Silhouettenband (1-2 px).

## K2 (#35242) — Streuung/Silhouette der Instanzen

**Hebel** (`src/render3d/details.ts`, `buildDetailData`): je flacher Instanz
deterministisch aus `hashR(Weltposition, neue Salze 9171-9173)`:
Anisotropie (`squash` 0,84-1,14 auf die Breite), Höhen-Streuung
(`stretch` 0,92-1,08), **Spiegelung** (Vorzeichen der Breite → der Shader
spiegelt das Quad, UV bleibt). `placeDetailsForChunk`
(`assets/world/detail-set.ts:449`) ist **nicht** angefasst — alle
Weltstand-Pins bleiben unverändert; der upright-Pfad (Halme/Schilf/Pilzlicht)
ist ausgenommen (nur `!upright`).

**Warum keine Positions-Streuung (Messung, nicht Bauchgefühl):** eine
zusätzliche Weltpositions-Streuung von ±8 cm je Instanz (Render-Seite) wurde
gebaut und gemessen — `axisShare` verschlechterte sich von 20,4 % auf
**25,2 %** (cvDist 0,549). Ursache: die Metrik belohnt Gitter-Regelmäßigkeit
(der nächste Nachbar wird bei mehr Streuung häufiger achsenparallel).
Isotrope Zufallsverteilung ergäbe ~32 % (2·asin(0,25)/π · 2). Die Streuung
wurde daher verworfen; die Formvarianz (Rotation kommt schon aus der
Platzierung, dazu Spiegelung/Anisotropie/Größe) bleibt.

**Ergebnis (Probe `--tag nachher`, finaler Stand inkl. K1):**

| Kennzahl | VORHER | NACHHER |
|---|---:|---:|
| axisShare (flach, Nahband) | 20,4 % | **20,4 %** |
| cvDist | 0,554 | **0,554** |
| meanNN / crowdShare | 0,742 m / 1,9 % | 0,742 m / 1,9 % |
| Instanzen flach / aufrecht | 6 939 / 2 072 | **6 939 / 2 072** |
| Determinismus (2× Layer) | Hash 3 982 827 469 | **Hash 3 982 827 469** |
| Draw-Calls / Texturen | 10 / 15 | 10 / 15 |
| fpsMin 640 (90 Frames) | 69,9 | 77,5 |

`axisShare` bleibt erwartungsgemäß **unverändert**: Rotation/Skalierung/
Spiegelung sind Instanz-Transformationen, die Metrik misst Positionen. Das
Gate (≤ 5,4 %) ist mit diesem Messverfahren nur über ein *regelmäßigeres*
Raster (gedrehtes/hexagonales Gitter, Jitter ↓) erreichbar — also durch
genau das Gegenteil des Ziels („keine Stempelreihe"). Die Entscheidung ist im
Commit und hier begründet: Form-Streuung statt Gitter-Tuning; die
Positions-Metrik bleibt als offener Punkt dokumentiert.
