# Lane m11-render3d-moor-nahband — Luminanz-Kompression im Moor-Ton-Nahband (2026-11-29)

Bedarf: art-director-Neuabnahme der Lane m11-render3d-scene-abnahme FAIL R1
(`~/games/.dispatch/requests.md`, 2026-11-29T07:2xZ): der Game-Entry-Shot liest als
Tageswiese — das Nah-Band der Splat-Mischung (MOOR_NEAR/MOOR_FAR-Kreis,
moorNearWeight) war luminanzehaltend und ergibt helles Grün.
Korrektur laut Bedarf: **Luminanz-Kompression im Moor-Ton-NAHBAND in
`src/render3d/worldfield.ts`** — Farbton bleibt Moor, Nahband-Helligkeit Richtung
Nachtdunkel komprimieren. Fern-Pfad (overview, > 100 m) und alle anderen Dateien
(lights.ts, post.ts, worldground-Daten) unberührt — kein Helligkeits-Hebel außerhalb
worldfield.ts, kein GRADE_CONTRAST-Dreh.

Karten: #18566 (K1) … #18570 (K5), reservierter Block #18566–#18585.
Commit-Präfix: `M6-m11-render3d-moor-nahband:`.

## Ausgangslage (geprüft, 2026-11-29T08:0xZ)

Die Lane-Basis enthält die Korrektur der Ursprungs-Lane m11-render3d-scene-abnahme
(Commit `89d0c6ce`, 07:16Z, Merge `06a0deac`): das Nahband ist dort mit
Kompressionsfaktor **0,75** auf die Moor-Ziel-Luminanz komprimiert (gameentry
80,10 → 63,65 gemessen). **Der Bedarf bleibt trotzdem offen**: der Game-Entry-Shot
liest VISUELL weiterhin als grüne Tageswiese (Beleg
`~/games/.evidence/m11-render3d-moor-nahband/m11-moor-nahband-before-game.png` gegen
`~/games/.evidence/m11-render3d-scene-abnahme/m11-render3d-scene-abnahme-after-gameentry.png`
— gleicher Eindruck, lumaMean allein ist nicht das Problem; der grün-dominante
Mischton bleibt luminanzhoch im Nahkern). Diese Lane vertieft die Kompression im
Nahband — Wert-Historie wird verbindlich weitergeführt (kein Suchlauf).

## K1 — Vorher-Beleg (Lane-Baseline, Ist-Stand der Basis)

Probe `scripts/m11-moor-nahband-probe.mjs` (Muster scene-probe; Game-Entry
`render3d/index.html?res=host&sim=bind`, nativ 1280×720, GLB-Route-Interception,
Shots game/nah/fern). **iGPU-Renderer „Mesa Intel(R) Graphics (RPL-S)“** (kein
SwiftShader).

| Shot | lumaMean | lumaP02 | lumaP98 | Michelson | Near-White % |
|---|---|---|---|---|---|
| game (Game-Entry, Pflicht) | **53,48** | 18,48 | 109,14 | 0,7104 | 0,12 |
| nah (closeup) | **59,73** | 31,40 | 163,95 | 0,6786 | 0,28 |
| fern (overview, Fern-Pfad) | **45,03** | 23,24 | 75,70 | 0,5302 | 0,02 |

Belege: `~/games/.evidence/m11-render3d-moor-nahband/nahband-before.json` +
`m11-moor-nahband-before-{game,nah,fern}.png`.

**Befund:** lumaMean(game) 53,48 liegt zwar unter der dawn-cycle-Nacht-Baseline
(68,08) — aber der Nahkern bleibt grün-dominant und luminanzhoch (lumaP98 109 im
game-Shot; Bodenregion im Shot liest als Wiese). Die 0,75-Kompression komprimiert
nur 75 % der Luminanz-Lücke Richtung Moor-Ziel — der Rest (25 % der Quell-Luminanz
des hellen Gras-Albedos) reicht für den Tageswiesen-Eindruck.

**Akzeptanzgrenzen dieser Lane (vor der Messung festgelegt):**
- lumaMean(game) relativ: **nicht heller als Vorher** (53,48) — deutliche Abdunklung
  des Nahbands erwartet und erwünscht.
- lumaMean(fern): **nicht dunkler als Vorher** (45,03) — Fern-Pfad unangetastet.
- Near-White ≤ 4,16 % (alle Shots).
- Fern-Pfad **bitgleich** (Assertion im Guard-Test K3): overview-Pfad (moorW = 0)
  unverändert.
- art-director: Game-Entry liest als Moor-Nacht (nicht Tageswiese), Note ≥ 4/5;
  gehärtete Kriterien: erst beschreiben, dann benoten; „Tag statt Nacht“ /
  „unerkennbare Szene“ = automatisch FAIL.

## K2 — Umsetzung: volle moorW-gewichtete Kompression + dunkles Tonziel (Commit 44d6ca0e)

Zwei verbindliche Stufen in EINEM Schritt (kein Suchlauf, Begründung aus dem
Vorher-Befund):

1. **Kompressionsgewicht = moorW** (vorher fix 0,75): im Nahkern (moorW = 1) wird
   die Splat-Luminanz **voll** auf die Tonziel-Luminanz komprimiert
   (`lumaK = mix(lumaSrc/lumaTgt, 1.0, moorW)` → lumaOut = lumaTgt) — die 25 %
   Quell-Luminanz-Rest aus der 0,75-Stufe entfallen. Weiches Auslaufen zum
   Bandrand bleibt über moorW erhalten.
2. **Nahband-Tonziel = dunkle Moor-Töne** (PAL 28 mossNight / 29 mossDark,
   Patch-Varianz über patchT): der helle marsh-Ton (PAL 30, „helle Moor-Kissen“,
   Luma 0,319 vs. 0,133/0,197) hob das Tonziel im Nahkern und trägt den
   Grün-Eindruck mit. marsh bleibt als **Bandrand-Tint** erhalten
   (`MOOR_MARSH_BAND = 0.35 * (1 - moorW)`, Template-Injektion in TERRAIN_FRAG,
   TS-Spiegel-Export für den Guard-Test) — Uniform-Pins der moor-palette-Lane
   (uMoorMarsh = PAL 30) und `moorToneLumaPreserve` bleiben unangetastet (5/5 grün).

Chroma-Basis = komprimierte Luminanz lumaOut (Mechanismus 89d0c6ce bleibt),
Chroma-Anteil 0,65, äußere Mischung mit moorW. Fern-Pfad byte-identisch: bei
moorW = 0 wird der Block übersprungen (Guard-Test pinnt Quelle + Formel).

## K3 — Guard-Test (Commit 1bb6e54b)

`tests/render3d-moor-nahband.test.ts` **6/6 grün**: Nahband-Luminanz auf die
mossDark-Kappe gedeckelt (helle Quellen komprimiert, echtes Abdunkeln),
Fern-Pfad byte-identisch (moorW = 0 → Quelle; moorNearWeight(MOOR_FAR_M) = 0),
monotone Kompression über moorW, marsh nur Bandrand-Tint, Shader/TS-Drift-Pins
(Kompressionsformel, 0,75-Stufe entfernt, lumaOut-Chroma-Basis, moorW-Sprungguard),
Uniform- + Palette-Pins. tsc rc=0.

**Full-Suite 3494/3495 — ein VORHERSEHENDER FAIL außerhalb der Lane:**
`tests/render3d-dist-assets.test.ts` (PROP_GLB_BINDINGS `ruin_wall` →
`ruinen-mauer-fragment` fehlt in der vite.config-Kopierliste; propsGltf.ts +
vite.config.ts sind fremd-claimed, entspricht dem wartenden Job
`m11-render3d-ruinen-bind`). Nicht lane-verursacht (Diff der Lane: worldfield.ts,
Probe-Skript, Tests, Doku).

## K4 — Nachher-Messung (Commit 1a7deb2b, iGPU „Mesa Intel(R) Graphics (RPL-S)“)

| Shot | lumaMean vor → nach | lumaP98 nach | Michelson nach | Near-White % | Tor |
|---|---|---|---|---|---|
| game (Game-Entry, Pflicht) | 53,48 → **35,00** | 95,06 | 0,7030 | 0,11 | nicht heller ✓ |
| nah (closeup) | 59,73 → **39,35** | 158,19 | 0,7809 | 0,17 | — |
| fern (overview, Fern-Pfad) | 45,03 → **45,04** | 75,93 | 0,5312 | 0,02 | nicht dunkler ✓ |

- lumaMean(game) **−18,5** ggü. Lane-Baseline (53,48) — Nahband Richtung
  Nachtdunkel komprimiert, unter der dawn-cycle-Nacht-Baseline 68,08.
- fern praktisch unverändert (45,03 → 45,04; Differenz = Frame-Zeitpunkt von
  Wasser/Wellen, der Terrain-Pfad ist konstruktiv bitgleich — K3-Assertion).
- Near-White ≤ 0,28 % überall (≤ 4,16 %).
- Sichtprüfung: Game-Entry liest als Moor-Nacht (dunkler Moor-Boden, warme
  Laterne, Gegner/Requisiten lesbar, keine Tagwiese mehr); closeup ebenso;
  overview unverändert (weiße Baum-Silhouetten = bekannter offener Punkt
  player-light-Lane, nicht diese Lane).

## K5 — art-director-Abnahme (gehärtete Kriterien, 2026-11-29T08:2xZ)

Verfahren wie gefordert: **erst beschreiben, dann benoten**; Auto-FAIL-Kriterien
(„Tag statt Nacht“ / „unerkennbare Szene“) geprüft — beides nicht erfüllt. Shots
2× nearest vergrößert angesehen, Vorher-Shot daneben.

**Urteil: PASS**

| Shot | Note | Befund (AD, gekürzt) |
|---|---|---|
| game (Game-Entry, Pflicht) | **4,0** | Dunkler, stark entsättigter Moor-Boden in Grau-Grün — im direkten Vergleich zum Vorher-Bild (leuchtendes Tagesgrün) eindeutig Nacht/Dämmerung; die große helle Mitte des alten Bildes ist weg. Warme Laterne, rotes Torii, Gegner-Marker/Pickups lesbar. Kritisch R1 „liest als Tageswiese“: **behoben** — keine hellgrünen Flächen mehr. |
| nah (closeup) | **4,0** | Dunkles Boden-Grundniveau hält auch im Nahband — kein Aufhellungs-Zerfall in der Bildmitte mehr (ursprünglicher Mangel). Boden strukturiert, kein Washout. |
| fern (overview) | Randnotiz | Außerhalb des Abnahmekriteriums (Fern-Pfad bewusst unberührt). Weißer Baum-Silhouetten + Fog-Rand = bestätigt delegierter Mangel der player-light-Lane. |

**Muss-Mängel aus dieser Lane (Hebel worldfield.ts Nahband): keine** (PASS).

**Kann-Anmerkungen des AD (nicht umgesetzt, als Bedarf dokumentiert):**
1. Grasbüschel-Hue: Büschel-Akzente bleiben lime-grün (luminanzehaltende
   Details); Hebel wäre, die Büschel in die moorW-gewichtete Kompression
   einzubeziehen oder Ziel-Töne Richtung Olive/Braun zu schieben — betrifft
   Detail-Textur/Pfad außerhalb des Terrain-Nahband-Blocks (details.ts, fremder
   Claim), daher hier nicht angefasst.
2. Licht-Scheibchen-Kanten hart/grob-pixelig (überdeckt Torii-Querbrett im Nah):
   delegiert an player-light/hero-billboard (Scheibenquelle am Spieler).
3. Gegner-Einzellesbarkeit im Nah-Shot (< 10 einzeln erkennbar): delegiert an
   bone-minsize/atlas-humanoid-classes (pending Merges) — Folgeabnahme nach
   Merge gemäß scene-abnahme-Folgekarte #18480.

## Bilanz / Belege / offene Punkte

- **Bedarf (scene-abnahme FAIL R1 „Game-Entry liest als Tageswiese“): behoben
  und abgenommen** — art-director PASS, Game-Entry 4,0 / Nah 4,0 (Ziel ≥ 4/5).
- Korridor-Tabelle (Lane-Baseline → nach K2): game 53,48 → 35,00 (nicht heller ✓),
  nah 59,73 → 39,35, fern 45,03 → 45,04 (nicht dunkler ✓, Terrain-Pfad
  konstruktiv bitgleich — K3-Assertion), Near-White ≤ 0,28 % (≤ 4,16 % ✓).
- Wert-Historie Nahband (verbindlich, kein Suchlauf): luminanzehaltend → FAIL;
  0,55 → 71,26; 0,75 + lumaOut-Mechanismus → 63,65 (scene-abnahme 89d0c6ce);
  **volle moorW-gewichtete Kompression + Tonziel PAL 28/29 (marsh nur
  Bandrand-Tint) → 35,00, AD PASS 4,0**.
- Kontrolleure: art-director **PASS 4,0/4,0** (Urteil oben). tsc rc=0;
  Guard-Test 6/6; moor-palette-Pins 5/5. Full-Suite 3494/3495 — 1 FAIL
  vorherrschend/fremd (`render3d-dist-assets` Kopierliste `ruinen-mauer-fragment`,
  propsGltf.ts/vite.config.ts fremd = wartender Job `m11-render3d-ruinen-bind`).
- Offene Punkte (nicht diese Lane, alle dokumentiert/delegiert): Grasbüschel-Hue
  im Detail-Pfad (Kann-Anmerkung 1), Licht-Scheibchen-Kanten (player-light),
  Gegner-Einzellesbarkeit + weiße Baum-Silhouetten (pending Merges,
  Folgeabnahme #18480).
- Belege: `~/games/.evidence/m11-render3d-moor-nahband/` (nahband-before/after.json,
  je 3 PNG, iGPU „Mesa Intel(R) Graphics (RPL-S)“, kein SwiftShader);
  Abnahme-Shots in git `shots/abnahme/m11-moor-nahband-after-{game,nah,fern}.png`.


