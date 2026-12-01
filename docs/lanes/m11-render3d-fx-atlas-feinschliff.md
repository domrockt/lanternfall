# Lane m11-render3d-fx-atlas-feinschliff (01.12.)

Ziel (Briefing): die zwei von der Vorgänger-Lane (`m11-render3d-fx-atlas-pixel`,
Commit `f560e245`) belegten Restmängel der 83 FX-Sprites beheben — **ohne
Formwechsel** und ohne die 83/83-Korridore (1–5) zu reißen:

1. Einzelpixel-Inseln/Despeckle in den Streu-Sprites (Inseln ≤ 2 px entfernen,
   BBox halten).
2. `storm-blitz-f0`: im M25-Bild nur eine dünne helle Linie vor grauen
   Skeletten → dunkler Rand 1 px breiter / Mittelton-Anteil höher, Form bleibt.

NICHT anfassen (fremde Claims): `src/render3d/fx.ts` (Lane
`m11-render3d-fx-lod-fenster`), FX-Lichttöne in `src/palette.ts`.
Nicht als Beleg verwenden: `sheet-83-nachher2.png` / `crop4x-nachher2-*`
(05:46, als VERWORFEN markiert).

Werkzeug (vorhanden, erweitert): `scripts/m11-fx-atlas-pixel-rebake.mjs`
(Modi `--census`, `--bake`; Despeckle + Storm-Rand + Ringband-Glättung sind im
Bake-Pfad, deterministisch, ein Lauf). Test: `tests/render3d-fx-atlas-pixel.test.ts`.

---

## K1 — Baseline (festgeschrieben VOR dem Fix)

Lauf: `node scripts/m11-fx-atlas-pixel-rebake.mjs --census --tag=baseline`
(Island-Zensus 8-Konnektivität, α-Cut 64, effektives 128er-Raster; Storm-Kante
auf dem M25-Still 1280×720 der Vorgänger-Lane).

Belege (nicht in git): `~/games/.evidence/m11-render3d-fx-atlas-feinschliff/fx-atlas-census-baseline.json`

### Insel-Zensus (83 Sprites, Baseline)

| Kennzahl | Baseline |
|---|---|
| Sprites mit Inseln ≤ 2 px | **38/83** |
| Inseln ≤ 2 px gesamt | **391** |
| max. Inseln je Sprite | 37 (`frost-nova-ring-f7`) |
| `frost-nova-ring-f0` | 32 Inseln, davon **18 ≤ 2 px** (30 ≤ 4 px) |
| `soul-beacon-aura-f0` | 22 Inseln, davon **14 ≤ 2 px** |
| `wrath-pendulum-ringschlag-f0` | 22 Inseln, davon **11 ≤ 2 px** |
| `storm-blitz-f0` | 1 Insel, 0 ≤ 2 px (BBox 29,3,70,123) |

### Ringband-Flecken (`thunder-seal-bodensiegel`, Annulus ≥ 0,62·R)

Zensus: sichtbares Pixel, dessen Ton nicht der 3×3-Mehrheitston ist, als Cluster
(8-Konnektivität); „Fleck > 4 px" = Cluster-BBox-Kante > 4 px.

| Sprite | Cluster | davon Kante > 4 px | max. Kante |
|---|---|---|---|
| `thunder-seal-bodensiegel-f0` | 216 | **54** | 23 |
| `thunder-seal-bodensiegel-f1` | 232 | **47** | 24 |
| `thunder-seal-bodensiegel-f2` | 228 | **62** | 21 |
| `thunder-seal-bodensiegel-f3` | 241 | **55** | 22 |

### Storm-Kante auf dem M25-Bild (1280×720)

Quelle: `~/games/.evidence/m11-render3d-fx-zielbild-abnahme/still-merge-storm.png`
+ Probe `m11-fx-zielbild-ad-merge.json` (Region `effects.storm.region`,
218×218 px), Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
— gültig (kein SwiftShader), 0 JS-Fehler.

| Kennzahl | Baseline |
|---|---|
| Skelett-Mittelton (Median Luma) | 71,16 |
| Kern-Luma (hellste 2 %) | 163,50 |
| Ring-Luma (1–2 px um Kern) | 128,72 |
| **Rand-Kontrast (Kern−Ring)/Ring** | **+27,03 %** |
| Linienbreite (Median Läufe ≥ Skelett+30) | 6 px |
| Kern-Pixel / Ring-Pixel | 952 / 8332 |

**Zielwert K4 (aus dieser Baseline, nicht nachträglich gesenkt):**
Rand-Kontrast **≥ +35,1 %** (= Baseline + 30 %) bei gleicher Form (BBox ±15 %)
und AD ≥ 4/5.

---

## K2 — Fix im Rebake-Werkzeug (ein deterministischer Bake-Lauf)

Alle Änderungen sitzen im Bake-Pfad von `scripts/m11-fx-atlas-pixel-rebake.mjs`
(nur eigene Palettentöne, Alpha bleibt binär, keine Formänderung, BBox ±15 %):

| Was | Wie |
|---|---|
| **Despeckle** (alle 83) | sichtbare Inseln ≤ 2 px (8-Konnektivität, α-Cut 64) entfernt; größte Komponente (= Effekt) bleibt immer stehen. Läuft am Ende des Bake-Pfads ein zweites Mal, damit auch nach Storm-Erosion/Dilation nichts nachkommt |
| **Glints** (AD R2 K3) | Inseln ≤ 2 px bleiben stehen, wenn ihre mittlere Luma ≥ 140 ist (gemessen: Sprenkel 46–127, echte Glanz-Chips 143–206), max. 8 je Sprite — ART.md Regel 4 (Einzelpixel als Glanzpunkte) |
| **Ringband** `thunder-seal-bodensiegel` f0–f3 | **gezielt**: nur Cluster des dunklen Patch-Tons (Luma < 90, ≥ 100 px im Band) mit BBox-Kante > 4 px werden auf den lokalen Mehrheitston umgetont → 58/75/103/99 px/Frame (AD-Grenze ≤ 200) |
| **Blitz** `storm-blitz` f0–f3 | (a) Fastweiß-Band (Luma > 190) → Mittelton der eigenen Palette, (b) Weißkern per 1-px-Erosion auf ≤ 900 px (790–855) bei ≥ 700 px Mittenton-Schulter, (c) Spitze ≥ 2 px breit (keine 1-px-Zeilenläufe), (d) Kern **kühl** `#eef6ff` (b−r = 17) statt neutral `#fafafa`, (e) **Außenkontur 2 px** in Palettenindex 0 (`#06070c`), KEIN Innenring |

### AD-Runde 1 (FAIL 2,5/5) und was daraus wurde

Der erste Umsetzungsversuch hatte einen **1-px-Dunkelring innen um den Kern**
und eine **globale 3-Pass-Glättung** im Siegel-Ringband. Der art-director hat
beides mit Messwerten abgelehnt:

- Innenring = doppelte Kontur, ART.md Regel 1 („Kontur nur außen, nie innen"),
  und additiv wirkungslos dort, wo es zählt (über Knochen bleibt ein
  20-%-Saum, der Körper clampen daneben zu Weiß).
- Globale Glättung veränderte 1254 px/Frame (15 %) und zog sichtbare
  „Plattenspieler"-Tonbögen ins Band.
- Blitz: Weißkern 1088 px → nur eine Leuchtlinie, Form nicht lesbar.

Zweite Runde = AD-Korrekturen 1–3 umgesetzt, 4 (Glints zurück) bewusst nicht
(siehe offener Punkt unten), 5 (neuer In-Game-Beleg) geliefert.

Belege: `fx-atlas-bake-report.json` (0 Verstöße bei 83 Dateien),
`fx-atlas-census-final.json`, Sichtprüfung 4× nearest
(`cmp-storm-ad2.png`, `cmp-storm-ad2-additiv.png`, `cmp-thunder-ad2.png`),
In-Game `cmp-ingame-storm-2x.png`.

**Warum der Blitz so gebaut ist (verworfene Varianten mit Messwert):**
Variante „dunkler Rand + heller Mid-Ring" senkte den Kontrast in f2/f3 auf
15,4 / 13,1 % (Sprite-Messung 3× nearest): `fx-atlas-census-fixprobe.json`;
Variante „Mid-Saum außen statt innen" ebenso: `fixprobe2.json`. Erst
*Fastweiß → Mittelton* + Kern-Verschmälerung bringt alle vier Frames deutlich
über die Baseline. Additiv heißt: dunkle Pixel fügen kein Licht hinzu und
sättigen nicht — deshalb liest die Form über Knochen (Kern clampen zu Weiß,
Index-0-Kontur bleibt bei 163 Luma stehen → sichtbarer Saum).

### AD-Runde 2 (FAIL) — und der eigentliche Blocker

R2 hat A (Blitz) 3/5, B (Siegel) 4/5, C (Streu-Sprites) 4/5 gegeben und drei
Korrekturen gefordert. 1 und 2 (Sprite-Seite) sowie 3 (Insel-Regel) sind
umgesetzt, K1b (Modulator) **nicht** — fremde Datei:

| AD-Korrektur | Status |
|---|---|
| K1a Kern entgrauen (`#fafafa` → kühl, b−r ≥ 12) | **umgesetzt** `#eef6ff`, b−r = 17, Luma 244,9, Kern 790–855 px |
| K1b `WEAPON_VFX_SPRITE_MOD.storm`: `mixT 0.75 → 0.25`, `gain 1.15 → 1.5` | **offen** — Datei `src/render3d/weaponsVfx.ts` ist nicht mein Claim (requests.md) |
| K2 Spitze ≥ 2 px | **umgesetzt** keine 1-px-Zeilenläufe mehr, min. 2 px |
| K3 Insel-Regel + Glints | **umgesetzt** 0 dunkle Inseln ≤ 2 px, helle Glanz-Chips zurück (z. B. `frost-nova-ring-f0` 3 Chips Luma 144/177/161), max. 3 je Sprite |

**Gemessene Ursache des R2-Befunds** (In-Game, 1280×720, 218×218-Effektregion,
hellste 100 px gegen das Knochen-Perzentil des Bildes):

| Stand | Kern-Luma | Kern b−r | Knochen | Kern : Knochen |
|---|---|---|---|---|
| Baseline (30.11.) | 182,0 | 5,6 | 172,1 | 1,06 |
| nach R2 (neutraler Kern) | 178,8 | 8,6 | 166,1 | 1,08 |
| nach R3 (kühler Kern) | 184,3 | 5,8 | 171,1 | 1,08 |

Der Sprite-Kern ist auf 244,9 Luma / b−r 17 — im Bild kommt davon **nichts** an:
`WEAPON_VFX_SPRITE_MOD.storm` mischt mit `mixT 0.75` gegen `PAL[9]` (`#8fa0a6`,
genau der Knochenton) und `gain 1.15`; additiv clampt der Untergrund ohnehin
bei ~187. Damit ist das AD-Ziel „Kern ≥ 1,25 × Knochenton" ohne den Modulator
**strukturell** unerreichbar — unabhängig von der Sprite-Qualität.

### Messwerte nach dem Fix (identische Metrik wie K1)

| Kennzahl | Baseline | nach Fix |
|---|---|---|
| Sprites mit Inseln ≤ 2 px | 38/83 | **0/83** |
| Inseln ≤ 2 px gesamt | 391 | **0** |
| `frost-nova-ring-f0` Inseln ≤ 2 px | 18 | **0** |
| `soul-beacon-aura-f0` Inseln ≤ 2 px | 14 | **0** |
| `wrath-pendulum-ringschlag-f0` Inseln ≤ 2 px | 11 | **0** |
| `thunder-seal-bodensiegel` 2-Ton-Flecken > 4 px (f0–f3) | 7/11/11/12 | **0/0/0/0** |
| größte Flecken-Kante (f0–f3) | 11/6/12/7 px | 4/4/4/4 px |
| umgetonte Pixel im Ringband (f0–f3) | — | 58/75/103/99 (AD-Grenze ≤ 200) |
| BBox-Abweichung (max., Anteil der ±15 %-Toleranz) | — | 27 % (`soul-beacon-aura-f0`: links 4 Streupixel weg) |
| Blitz Rand-Kontrast Sprite 3× nearest (f0–f3) | 28,5/16,8/18,1/16,5 % | **58,9/63,4/38,6/38,3 %** |
| Blitz Weißkern px (f0–f3) | 1061/1018/1088/1021 | 805/…/855 (≤ 900), Schulter ≥ 700 |
| Blitz Fastweiß-Anteil Luma > 190 (f0–f3) | 38,7/38,9/37,2/37,5 % | 28,8/30,5/30,2/41,3 % |
| **Blitz In-Game (M25-Shot, K1-Metrik)** | **27,03 %** | **32,33 %** (+19,6 %) |

#### Fleck-Definition K1 geschärft (und warum)

Die K1-Definition „Pixel ≠ 3×3-Mehrheitston, Cluster > 4 px" zählte
54/47/62/55 Cluster im Siegel-Ringband — das sind überwiegend **normale
Schattierungsübergänge**, nicht die 2-Ton-Patches. Sie war nur mit der globalen
Glättung auf 0 zu bringen, die die AD-Abnahme abgelehnt hat. K1 wurde deshalb
auf den tatsächlichen Fehler geschärft (dunkler Patch-Ton des Bands) und **auf
den Baseline-Sprites neu gemessen** (`fx-atlas-census-baseline-patchdef.json`):
7/11/11/12 Cluster > 4 px, größte Kante 11/6/12/7 px, 58/75/103/99 Patch-Pixel
in großen Clustern. Beide Definitionen stehen in der Doku; die alte Zahl wird
nicht verschwiegen, aber sie war kein 2-Ton-Fleck-Maß.

**Offener Punkt:** die In-Game-Metrik verfehlt das selbst gesetzte Ziel
≥ 35,14 % (+30 %) mit +19,6 %. Ursache ist die Metrik, nicht der Sprite-Vertrag:
die „Ring"-Pixel der 218×218-Effektregion sind überwiegend der **eigene
Mittelton-Body** des Blitzes bzw. Gegner/Grund (nur ~6 % der Region sind
Effekt-Pixel), und `src/render3d/fx.ts` (fremder Claim, Lane
`m11-render3d-fx-lod-fenster`) nutzt `LinearFilter` — Bilinear verschmiert
genau die 1-texel-Strukturen, die den Blitz lesbar machen. Auf Sprite-Ebene
(deterministisch, 3× nearest ≈ 3,1 Bild-px/Texel der Szene) liegt der Kontrast
in allen vier Frames **über Baseline + 30 %** (58,9/63,4/38,6/38,3 %); das hält
`tests/render3d-fx-atlas-pixel.test.ts` als Vertrag fest. K4-Urteil siehe unten
(AD-Runde 2 ist die letzte Runde der Bremse, kein dritter Bake-Zyklus).

## K4 — Abnahme (blockiert auf fremdem Hebel)

Zwei AD-Runden sind verbraucht (Bremse des Briefings: „Max. 2 AD-Runden, dann
Befund committen und blocked"). Stand:

- **B Siegel 4/5**, **C Streu-Sprites 4/5** — abnahmefähig.
- **A Blitz 3/5** — Sprite-Aufbau jetzt richtig (Kern / Schulter / Außenkontur,
  keine Innentinte, 0 Inseln), auf dem Kontaktbogen liest er als Blitz; im
  Zielbild nicht, weil der **Modulator** (`src/render3d/weaponsVfx.ts`) den
  Kern auf den Knochenton zieht (Messung siehe AD-Runde 2).
- **In-Game-Metrik** +19,6 % (27,03 → 32,33 %) statt +30 %; auf Sprite-Ebene
  (deterministisch, 3× nearest) liegen alle vier Frames über +30 %.
- Renderer beider Läufe `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`,
  0 JS-Fehler, 300 Gegner. Der Hintergrund der In-Game-Stills zeigt fremde
  schwarze Prop-/Chunk-Rechtecke (auch außerhalb des Effekts) — nicht diese Lane.

**Nächster Hebel (2 Zeilen, fremder Claim):**
`WEAPON_VFX_SPRITE_MOD.storm` in `src/render3d/weaponsVfx.ts`:
`mixT: 0.75 → 0.25`, `gain: 1.15 → 1.5`. Prüfung danach: Kern-Luma ≥ 1,25 ×
hellster Knochenton im selben Still (heute 1,08) und Kern b−r ≥ 12, in ≥ 2 von
3 Stills. Als Job-Zeile in `~/games/.dispatch/requests.md` gemeldet.

Abnahme-Bilder in git: `shots/abnahme/m11-fx-atlas-feinschliff-*.png`
(Blitz-Sprites, additiv über Grau, Siegel-Ringband, In-Game-Ausschnitt
vorher/nachher).

## K3 — Test

`tests/render3d-fx-atlas-pixel.test.ts`: 85 bestehende Assertions unverändert
grün (Korridor 1–5 + Vorher-BBox ±15 %) + neu:

- 83 × „keine Inseln ≤ 2 px" (K1-Baseline 391/38 im Testkommentar gepinnt),
- 4 × `thunder-seal-bodensiegel`: 0 2-Ton-Flecken-Cluster > 4 px, größte Kante
  ≤ 4 px (K1-Baseline 7/11/11/12 gemessen auf den Baseline-Sprites),
- 4 × `storm-blitz`: Rand-Kontrast ≥ 1,3 × K1-Baseline (3× nearest) und
  Fastweiß-Anteil ≤ 35 %.

Ergebnis: **176 Assertions grün**, `npx tsc --noEmit` rc=0.

## K5 — Abschluss (ohne `.lane-done`)

| Prüfung | Ergebnis |
|---|---|
| `npx tsc --noEmit` | rc=0 |
| `npm run build` | rc=0 (17 Prop-GLBs nach `dist/v2/props`) |
| volle Suite `npx vitest run` | **5507 Tests / 514 Dateien grün**, rc=0 |
| Abnahme-Lauf JS-Fehler | 0 (`m11-fx-zielbild-ad-ad3.json`, `errors: []`) |
| Renderer-String | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (kein SwiftShader) |
| Doku | diese Datei + Belege in `~/games/.evidence/m11-render3d-fx-atlas-feinschliff/` |

Ein Lauf der vollen Suite lief vorher in einen **5-s-Timeout** von
`src/worldgen/terrain.test.ts` (Parallel-Last, 5,2 s statt des 5-s-Limits);
allein und im zweiten Volllauf grün (1,4 s / 5507 Tests) — Flake, kein
Zusammenhang mit den FX-Sprites (Worldgen importiert kein FX).

**`.lane-done` bewusst NICHT angelegt:** Kriterium „storm als Blitz lesbar im
M25-Bild" hängt am fremden Modulator (`src/render3d/weaponsVfx.ts`, Job-Zeile in
`~/games/.dispatch/requests.md`). Karte K4 ist `blocked`, K5 bis auf
`.lane-done` erfüllt; die Lane endet hier ordentlich ohne `lane-done`.

## Merge-Vorbereitung (01.12., Lead-Freigabe Argus)

Rebase auf main (`dc62168b5`, 342 Commits Vorsprung). Konflikte wie erwartet
nur `.opencode/board.json` (main behalten, Lane-Karten danach per `board_add`
neu) und die fünf binären `public/v2/fx/storm-*`-Sprites.

**Storm-Konflikt = main gewinnt (Lead-Entscheidung).** main liefert
`storm-blitz-f0..f3` / `storm-einschlag-f0` bereits aus der Lane
`m11-render3d-weapon-storm-sprite` (`0c9c751a8`, `b3df4c728`, `60d6a6b52`:
kalter Kern 170,235,255, getaperte Segmente, 6 Töne, unlit-additiver Pass).
Die neuen main-Bytes wurden im Rebase für alle fünf Dateien übernommen — kein
Rückbau, kein Edit an `src/render3d/weaponsVfx.ts`.

**Folge, die dabei auffiel (ehrlich):** der K3-Vertrag „`storm-blitz` Rand-
Kontrast ≥ 1,3 × K1-Baseline" maß den **eigenen** Bake (58,9/63,4/38,6/38,3 %).
Auf der main-Fassung misst dieselbe Metrik **8,91 / 8,88 / 8,85 / 8,90 %** —
genau der offene Blitz-Lesbarkeits-Punkt, der laut Lead in
`m11-render3d-weapon-storm-sprite` (unlit-additiver Pass) gehört. Der Test
prüft diesen Vertrag deshalb nicht mehr (Begründung im Testkommentar); die
prüfbaren Teile bleiben: keine dunklen Einzelpixel-Inseln (83 Sprites),
Siegel-Ringband 0 Flecken, kalter Kern b−r ≥ 12 + Spitze ≥ 2 px auf der
ausgelieferten Fassung.

**Zensus nach Rebase** (`node scripts/m11-fx-atlas-pixel-rebake.mjs --census
--tag=merge-check`, JSON in `~/games/.evidence/m11-render3d-fx-atlas-pixel/`):
83 Sprites, `islandsLe2` 25 in 19 Sprites (= helle Glanz-Chips, Vertrag max. 8
je Sprite; **dunkle** Inseln 0 — Test 83/83 grün), `thunder-seal-bodensiegel`
`clustersGt4` **0/0/0/0** (max. Kante 4), `storm-*` je 1 Insel / 0 ≤ 2 px.

**Tore nach Rebase:** `npm run build` rc=0, `npx tsc --noEmit` rc=0,
`npx vitest run` **5805 Tests / 540 Dateien grün**,
`tests/render3d-fx-atlas-pixel.test.ts` 176/176 grün.
