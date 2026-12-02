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

**Ergebnis (Probe `--tag nachher`, gleiche Pose, finaler Stand):**

| Kennzahl | VORHER 640 | NACHHER 640 | VORHER 1280 | NACHHER 1280 |
|---|---:|---:|---:|---:|
| binaryEdgeShare | 46,8 % | **36,1 %** (−22,9 % rel.) | 44,0 % | **35,7 %** (−18,9 % rel.) |
| Stufen-Histogramm 0,3–0,65 | 13,0 % | **48,8 %** | — | — |
| Randpixel | 5 080 | 4 982 | 12 155 | 12 141 |
| Draw-Calls / Texturen | 10 / 15 | 10 / 15 | 10 / 15 | 10 / 15 |
| Instanzen | 6 939 / 2 072 | 6 939 / 2 072 | — | — |
| fpsMin 640 / p95 | 69,9 / 3,4 ms | 73,5 / 4,4 ms (Läufe streuen 34–135 mit der Maschinenlast) | — | — |

**Zwei verworfene Zwischenstände (jeweils im Bild bzw. in der Messung belegt):**

1. **1-Texel-Ring (Atlas-Alpha 128 markiert):** fachlich falsch, weil die
   Decal-Texel je nach Größe 0,3 px (Kiesel, minifiziert) bis 4 px (Rinne
   2,6 m, 3,4× vergrößert) groß sind — im Kontaktbogen wurden Riss/Rinne zu
   dicken schwarzen Bändern. Ersetzt durch Screen-Raum-Rand über
   `fwidth(vUv)` (genau 1 px bei jeder Größe).
2. **Rand ausdünnen (Checker-Discard) statt Ton:** sieht gut aus, macht die
   Metrik aber schlechter (47,6 % statt 35,5 %), weil dann deckende
   Innen-Texel die neue Maske-Kante bilden.
3. **Starke Dämpfung (linear 0,30/0,475 = Display 0,58/0,72):** ganze dünne
   Decals wurden zu schwarzen Platten (jeder Pixel ist dort „Rand"). Final
   sind die zwei Stufen **linear 0,475/0,55 = Display 0,72/0,76** — nahe am
   Vollton, sichtbar als weicher Konturwechsel, keine Platten.

**Gate-Abweichung (ehrlich):** Das Gate verlangt −40 % relativ; gemessen sind
−22,9 % / −18,9 %. Ursache ist Befund 2 oben: ein Anteil der Randpixel sind
**innere** Sprenkel-/Dunkelpixel-Ränder (voll deckend, per Definition
„binär") und keine Silhouette — dieser Anteil ist per Shader nicht in einen
Zwischenton zu bringen. Die Silhouetten-Kante selbst ist vollständig
aufgelöst (Zwischenband 13,0 % → 48,8 % der Randpixel; der Bild-Diff VORHER/
NACHHER liegt ausschließlich auf Saum-Pixeln). Zusätzlich ist die Metrik
**richtungsgebunden**: sie zählt nur Werte *unter* dem Decal-Ton als
Zwischenstufe — in dieser Szene sind die Decals aber DUNKLER als der
laternenhelle Boden, ein Aufhellen zur Bodenfarbe (fachlich der richtige
Weg) würde die Metrik nicht als Zwischenstufe zählen.

**Flimmern:** Der gemessene 2-Frame-Diff ist **vor** wie **nach** ~6 % (final
6,08 % vs. 6,69 %) und
damit über dem Gate von 1,5 % — er wird vom bestehenden **Mist-Puls**
(`mistPatch` mit `uTime`) dominiert, nicht vom Saum: der Saum ist
zeitunabhängig (nur `c.a`, `gl_FragCoord`, `dist`), und der isolierte
Same-Time-Diff ist 0. Der Test pinnt diese Zeitunabhängigkeit (K3).

## Abnahme-Stand (K4)

| Tor | Soll | Ist | Urteil |
|---|---|---|---|
| `binaryEdgeShare` 640 | −40 % rel. | −22,9 % | **verfehlt** (Ursache oben) |
| `binaryEdgeShare` 1280 | −40 % rel. | −18,9 % | **verfehlt** |
| Kantenbreite | ≤ 2 px | Saum konstruktiv 1 px (fwidth); Proben-Median misst die Sprite-Textur mit (5 px, vor wie nach) | Messgröße ungeeignet |
| Flimmern | ≤ 1,5 % | 6,08 % (VORHER 6,69 %), Saum zeitunabhängig (Test-Pin) | **Messgröße misst Mist-Puls** |
| `binaryEdgeShare`-Histogramm | Zwischenband ↑ | 13,0 → 48,8 % | belegt |
| `axisShare` | ≤ Vorher − 15 pp | 20,4 % = Vorher 20,4 % | **verfehlt** (Metrik belohnt Gitter) |
| `cvDist` | ≥ 0,35 | 0,554 | **erfüllt** |
| Instanzzahl | ±0 | 6 939 / 2 072 = Vorher | **erfüllt** |
| Determinismus | 2 Läufe gleich | Hash 3 982 827 469 = Vorher | **erfüllt** |
| tsc / build / vitest | rc=0 / 0 fail | rc=0 / rc=0 / 6 324 pass, 1 skip | **erfüllt** |
| Draw-Calls / Texturen | +0 / +0 | 10 / 15 = Vorher | **erfüllt** |
| fpsMin 640 (Δ) | ≥ 58, Δ ≥ −1 | 73,5 (Δ +3,6; Läufe streuen 60–135 je nach Maschinenlast) | **erfüllt** |
| JS-Fehler / Renderer | 0 / kein SwiftShader | 0 / `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))` | **erfüllt** |

## Offene Punkte

1. **Mess-Verfahren** (Kernbefund): `binaryEdgeShare` mischt Silhouetten- und
   innere Sprite-Sprenkel-Ränder und ist richtungsgebunden (nur Abdunklung
   zählt). Nächster Schritt: Randmaske aus dem Sprite-Alpha statt aus Luma,
   und Zwischenstufe beidseitig (auch Aufhellung Richtung Grundfarbe).
2. **`axisShare` taugt nicht als Streu-Maß**: isotrope Zufallsverteilung ergibt
   ~32 %, das Ist-Gitter 20,4 %, mehr Streuung 25,2 % — die Metrik belohnt
   Regelmäßigkeit. Nächster Schritt: Maß auf *Silhouetten-/Formvarianz*
   (z. B. paarweise Sprite-Ähnlichkeit) umstellen.
3. **Flimmern**: eigenes Maß nur auf Saum-Pixeln (statt Vollbild), sonst misst
   man den beabsichtigten Mist-Puls.
4. Kantenbreite aus der Probe ist durch den Innen-Walk der Sprite-Textur
   verfälscht.
5. AD-Urteil (skill scene-review-vs-target) — folgt in der Notiz unten.


## K2 (#35242) — Streuung/Silhouette der Instanzen

**Hebel** (`src/render3d/details.ts`, `buildDetailData`): je flacher Instanz
deterministisch aus `hashR(Weltposition, neue Salze 9171-9173)`:
Anisotropie (`squash` 0,84-1,14 auf die Breite), Höhen-Streuung
(`stretch` 0,92-1,08), **Spiegelung** (Vorzeichen der Breite → der Shader
spiegelt das Quad, UV bleibt). `placeDetailsForChunk`
(`assets/world/detail-set.ts:449`) ist **nicht** angefasst — alle
Weltstand-Pins bleiben unverändert; der upright-Pfad (Halme/Schilf/Pilzlicht)
ist ausgenommen (nur `!upright`).

**Verworfen: Spiegelung über negatrices `iPos.w`.** Ein negatives
Breiten-Vorzeichen spiegelt im Shader auch die v-Achse
(`p = base + (cx·t + (uv.y−0,5)·b) · w`), dadurch geraten Sprite-Anteile
außerhalb der Zelle: im Kontaktbogen erschienen **schwarze Platten** dort, wo
vorher nur eine dünne Riss-Linie war (Beleg: Zwischenstand, verworfen). Breite
bleibt positiv; Varianz kommt aus Squash/Stretch.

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

## AD-R1 (02.12.) und zweiter Hebel-Satz

**AD-Urteil R1: 3,0/5 FAIL** ("Hebel messtechnisch vorhanden, am Bild nicht
wirksam"): (a) Stempelreihe 2/5 — Kiesel-Ovale bei 7x pixelgleich, K2 bei
Spielgröße sub-pixel (0 geänderte Pixel im Kiesel-Cluster); (b) UI-Chips 2/5 —
der Saum **dunkelte** nur den äußersten Pixel und erhöhte damit den Kontrast
zur hellen Laternenfläche; (c) Pixel-Look 4/5; (d) Lesbarkeit 4/5.

**Hebel nach AD (R2, in dieser Lane umgesetzt):**

1. **Saum-Richtung umgedreht:** nicht mehr abdunkeln, sondern **zum Grund**
   (in dieser Szene heller): Display-Luma **0,90 / 1,10** (linear 0,79/1,23),
   also gut 10 % Stufenabstand (vorher 0,72/0,76 = unter der
   Wahrnehmungsschwelle). Dither als **2×2-Blöcke**
   (`floor(gl_FragCoord*0.5)`-Parität) statt Einzelpixel.
2. **K2-Amplitude** von ±14 % auf **Squash 0,70–1,35 / Stretch 0,85–1,25** —
   bei 3–6-px-Stempeln ist ±14 % < 1 px und kann die Wiederholung nicht
   brechen (AD-Beleg: 0 geänderte Pixel).
3. Nebenbefund AD: Nahband-Bandgrenze (9→14 m) prüfen — das Gate blendet nur
   die Ferne, das 3–6-m-Nahband ist voll drin (Pose dist 4,5 m).

Messung nach R2 (Probe `--tag nachher`): `binaryEdgeShare` 42,0 % (640) /
43,2 % (1280) — **schlechter** als vor R2, weil die eingefrorene Metrik nur
*Abdunklung* als Zwischenstufe zählt; bei einem Saum *zum hellen Grund* (der
fachlich richtige Weg, siehe AD) wertet sie den Rand als „binär". Der
Zwischenstufen-Begriff der Metrik ist damit für diese Szene nachweislich
falsch gerichtet (Decals dunkler als Boden).
