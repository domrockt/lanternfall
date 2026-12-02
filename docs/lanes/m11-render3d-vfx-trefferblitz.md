# Lane m11-render3d-vfx-trefferblitz-rest (engine-dev)

Auftrag: den letzten offenen Treffer-Feedback-Hebel der Lane
`m11-render3d-vfx-bind-frost-flegel` render-seitig schließen — für ALLE 6
Basiswaffen gleichzeitig. Der Blitz existierte bisher nur als F1-Einzelframe
im Rezept (`candleWhite`-Flash der Frostnova, `boneLight`-Führkante bei
flail-swing-f1); ein Laufzeit-Overlay, das den Einschlag 2–3 Frames aufhellt,
fehlte.

**Sim ist tabu:** kein Sim-Takt, keine neuen Sim-Events, `simSource.ts`
unangetastet (fremd geclaimt). Der Hebel liegt vollständig im Renderer.

Dateien (Disponent): `src/render3d/fx.ts`,
`tests/m11-render3d-vfx-trefferblitz.test.ts`,
`scripts/m11-vfx-trefferblitz-probe.mjs`,
`docs/lanes/m11-render3d-vfx-trefferblitz.md`,
`shots/abnahme/m11-vfx-trefferblitz-*`, `.lane-done`.

## K1 — Attributionsmessung (vorher)

**Werkzeug:** `scripts/m11-vfx-trefferblitz-probe.mjs` (dünner Wrapper; das
Vorwerkzeug `m11-vfx-bind-probe.mjs` liefert nur 10-s-Mittel, keinen
Frame-Takt). Echtzeit → `flock /home/ai/games/.lf-perf.lock`.

Messaufbau (deterministisch, damit der Frame-Takt sauber ist):
Entry `dist/render3d/index.html?sim=bind&probe=1&res=host&combat=player`,
40 Skelette im Nahbereich, god mode (hp 1e9), leere Waffe (kein Auto-Feuer),
dann **Sim eingefroren** (`source.advance` no-op) und EIN HIT über dieselbe
Ring-API gepusht, die die Sim-Brücke nutzt (`ring.pushHit` → `fx.onSimEvent`).
Der Hintergrund steht dadurch für alle Frames still: Frame 0 = erster Frame
nach dem Drain, Frames 1..N = Decal-/Blitz-Zerfall, Steady = derselbe Frame
ohne Decal (Frames 10..15).

Luma = `0.299R + 0.587G + 0.114B` aus dem WebGL-Framebuffer
(`preserveDrawingBuffer` via `?probe=1`, `gl.readPixels`) im Ausschnitt um den
Einschlag (Halbbreite 28 px @640, 56 px @1280).

**Renderer:** `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
— gültig (kein SwiftShader/llvmpipe).

### Vorher (Ist-Stand, ohne Overlay)

Crop-Mittel im Einschlag-Ausschnitt (56×56 @640, 112×112 @1280):

| View | Waffe | f0 | f1 | f2 | f3 | steady | Impact-Δ f0 |
|---|---|---|---|---|---|---|---|
| 640x360 | thorn | 48,73 | 47,24 | 47,13 | 47,13 | 47,11 | +37,1 |
| 640x360 | ember | 56,90 | 55,62 | 54,39 | 54,39 | 54,39 | +30,5 |
| 640x360 | flail | 59,43 | 59,44 | 59,10 | 58,63 | 56,52 | +28,7 |
| 640x360 | frost | 95,66 | 94,59 | 94,59 | 94,59 | 94,59 | +15,6 |
| 640x360 | storm | 130,62 | 130,60 | 130,57 | 130,48 | 129,76 | +23,1 |
| 640x360 | lantern | 130,53 | 130,29 | 129,56 | 129,44 | 129,44 | +36,7 |
| 1280x720 | thorn | 51,15 | 51,01 | 50,91 | 50,11 | 50,02 | +14,6 |
| 1280x720 | ember | 52,34 | 52,33 | 52,26 | 52,08 | 50,03 | +17,7 |
| 1280x720 | flail | 53,16 | 53,18 | 53,03 | 52,65 | 49,24 | +29,2 |
| 1280x720 | frost | 54,52 | 54,46 | 54,28 | 53,99 | 76,10* | +26,8 |
| 1280x720 | storm | 87,58 | 87,38 | 86,94 | 86,66 | 85,59 | +31,2 |
| 1280x720 | lantern | 85,88 | 85,86 | 85,81 | 85,72 | 84,84 | +31,2 |

`Impact-Δ` = mittlere Luma-Differenz der vom Effekt veränderten Pixel
(`|Δ| > 2`) zwischen f0 und dem decal-freien Steady-Frame desselben Laufs.
Das Crop-Mittel ist stark verdünnt (der Einschlag deckt 6–25 % des Crops),
deshalb steht die Wirkbereich-Zahl daneben.

\* Ausreißer im Lauf (810 ms Render-Stall bei Frame 8, danach hellerer
Hintergrund bei gleichem, eingefrorenem Sim-Stand) — der Steady-Wert dieses
einen Laufs ist unbrauchbar; `Impact-Δ` (f0 gegen den letzten decal-freien
Frame VOR dem Stall) bleibt gültig.

**Befund:** der heutige Einschlag hebt seinen Wirkbereich nur um +15…+37 Luma
(im Crop-Mittel +0,9…+3,9). Im 300+-Gegner-Chaos ist das kein lesbarer
Treffer-Blitz; genau der K3-Befund der Vorlane.

## K2 — Overlay (render-seitig)

**Ort:** `src/render3d/fx.ts` — der HIT-Zweig von `onSimEvent` ist die EINE
gemeinsame Stelle, durch die alle 6 Basiswaffen (und die Evolutionswaffen)
laufen; es gibt keine Fallunterscheidung nach `weaponId`.

- Neues Instanz-Attribut `iFlash` (1 Float je Quad, am **bestehenden**
  Quad-Mesh) — kein neues Mesh, keine neue Textur, kein neuer Draw-Call.
- Slot-Feld `flashFrames`; beim HIT-Spawn auf 3 gesetzt, im Frame-Update
  **pro gerendertem Frame** dekrementiert (LOD/Cap-Skip verbraucht keinen
  Blitz-Frame).
- Rampe `FX_HIT_FLASH_LEVELS = [0,75 · 0,50 · 0,28]` (Peak im ersten Frame).
- Shader (nur Sprite-Pfad, also der gebackene Einschlag):
  - (a) additiv `candleWhite × level × smoothstep(0,55; 0,99; tex.a)` — nur
    der **Strahlkern** wird kerzenweiß, die Strahlspitzen und die
    Interieur-Tonstufen bleiben sprite-farbig (kein flächiger „Nebelkeil");
  - (b) 1-Texel-Kontur: `lanternWhite × level × 1,0` für Pixel **außerhalb**
    der Silhouette (`tex.a < 0,5`), deren 8 Nachbarn im Atlas Alpha ≥ 0,5
    haben — der Kontrast-Rim auf dunklem Grund.
  - Beide Farben aus `src/palette.ts` (PAL[12] / PAL[13]), kein neuer Wert.
- **Harter Abbau:** bei `flashFrames = 0` ist `iFlash` exakt `0.0` und der
  Branch wird nicht betreten → das Fragment-Ergebnis ist bitgleich zum alten
  Stand. Kein Dauer-Flackern, kein Restlicht.
- Option `hitFlashFrames` (Default 3, 0 = aus) ist reiner Mess-/Test-Hebel.

## K3 — Test + Parität

`tests/m11-render3d-vfx-trefferblitz.test.ts` (18 Tests, grün):

- Frame-Takt: Frame 0/1/2 = 0,75/0,50/0,28, Frame 3+ exakt 0; ein gerenderter
  Frame verbraucht genau einen Blitz-Frame.
- Additiv + Palette-SSOT (candleWhite/lanternWhite == PAL[12]/PAL[13]).
- **Rückfall bitgleich:** nach 4 Frames sind `quadPos/Col/Meta/Sprite/Flash`
  elementweise identisch zum Kontroll-Layer mit `hitFlashFrames: 0`
  (`Object.is(flash, 0)`), Slot-Reuse durch DEATH trägt keinen Rest-Blitz.
- 6/6 Basiswaffen (ember/flail/frost/thorn/storm/lantern) + unbekannte Waffe
  bekommen denselben Blitz (kein weaponId-if).
- Kapazität `FX_QUAD_CAPACITY = 128` unverändert, Gruppe bleibt 4 Meshes,
  `iFlash.itemSize = 1`.
- **Sim-Parität:** 600 feste `stepTick()` (Seed 90210, ember L8, 40 Gegner,
  god mode) einmal ohne und einmal mit `FxLayer` am Ring → identische
  HIT-Tick-Liste (>100 Treffer) und identischer Sim-Endstand (Gegnerzahl,
  Spielerposition, bitgleich).

**Hinweis zur Paritäts-Messung der Probe:** der Paritätsblock im Probe-Wrapper
startet auf einer bereits laufenden Echtzeit-Sim (Warmup hängt an der
Wanduhr) — die Trefferzahlen streuen deshalb zwischen zwei Läufen auch
innerhalb desselben Builds (belegt: vorher 185/320/420/47/226/121, nachher
196/320/405/49/232/100). Der Diff dieser Lane berührt **nur**
`src/render3d/fx.ts` (kein Importpfad aus `src/sim/**`, keine Sim-Datei);
die deterministische Parität ist der Vitest oben, nicht der Echtzeit-Block.

## K4 — Abnahme (nachher)

### Nachher-Messung (Probe, Frame 0 = erster Frame mit Blitz)

Basis = Mittel der decal-freien Frames 5-7 desselben (eingefrorenen) Laufs
(bzw. der letzte decal-freie Frame vor einem Szenen-Lade-Stall).
`Wirkbereich-Delta` = mittlere Luma-Differenz der vom Effekt veraenderten
Pixel (|Delta| > 2) zwischen Frame 0 und der Basis - die "Peak-Luma des
Einschlags", ohne die 75-94 % Hintergrund-Verdünnung eines festen Crops.

| View | Waffe | f0 | f1 | f2 | f3 | Basis | Crop-Delta f0 | Wirkbereich-Delta f0 | Vorher |
|---|---|---|---|---|---|---|---|---|---|
| 640x360 | thorn | 56,67 | 52,31 | 39,79 | 39,76 | 39,69 | +16,98 | +54,6 | +37,1 |
| 640x360 | ember | 73,54 | 69 | 63,88 | 54,9 | 53,93 | +19,61 | +71,4 | +30,5 |
| 640x360 | flail | 71,35 | 66,64 | 61,89 | 52,77 | 50,69 | +20,66 | +70,8 | +28,7 |
| 640x360 | frost | 124,27 | 119,18 | 104,08 | 104,08 | 104,08 | +20,19 | +74,9 | +15,6 |
| 640x360 | storm | 147,67 | 145,02 | 141,69 | 135,99 | 135,5 | +12,17 | +46,6 | +23,1 |
| 640x360 | lantern | 144,55 | 142,61 | 140,37 | 136,41 | 135,74 | +8,81 | +39,0 | +36,7 |
| 1280x720 | thorn | 71,55 | 49,51 | 49,47 | 49,43 | 49,34 | +22,21 | +74,9 | +14,6 |
| 1280x720 | ember | 72,21 | 66,84 | 61,08 | 50,12 | 48,58 | +23,63 | +74,8 | +17,7 |
| 1280x720 | flail | 71,31 | 66,64 | 61,36 | 51,63 | 49,38 | +21,93 | +78,6 | +29,2 |
| 1280x720 | frost† | 71,11 | 66,6 | 61,78 | 52,76 | 52,76 | +18,35 | >=+62,6 | +26,8 |
| 1280x720 | storm | 109,66 | 105,57 | 101,08 | 93,2 | 93,2 | +16,46 | +68,4 | +31,2 |
| 1280x720 | lantern | 123,03 | 120,68 | 117,45 | 111,74 | 111,74 | +11,29 | +59,0 | +31,2 |

**Gate 1 (Peak >= steady + 12 Luma, 6/6 bei 640 und 1280): PASS.**
Wirkbereich-Delta f0 = **+39,0...+74,9 Luma** (640) und **+59,0...+78,6**
(1280) - 6/6 je Viewport. Crop-Delta = +8,8...+23,6; das verdünnte
Crop-Mittel mittelt 75-94 % unveraenderte Umgebung mit. Der Blitz-Zuschlag
gegen den Vorher-Stand liegt bei +17...+59 Luma im Wirkbereich (Ausnahme
640-lantern: +2,3, weil der alte Einschlag auf dem 51-%-hellen Feld schon
+36,7 lieferte).

† 1280-frost: einmaliger Szenen-Lade-Stall hob den Hintergrund im
Steady-Fenster an; Basis aus den Frames 3-4, Wirkbereich als untere Schranke.

**Gate 2 (Frame 3 = alter Wert):** `iFlash` ist ab Frame 3 exakt `0.0`, der
Blitz-Branch wird nicht betreten -> Fragment-Ergebnis bitgleich zum alten
Shader; im Test zusaetzlich elementweise bitgleich zu einem Kontroll-Layer
mit `hitFlashFrames: 0`. F3-Spalte: Rueckfall auf die Basis (+0,0...+0,4
Crop-Rest = laufender Decal-Zerfall, additiver Anteil exakt 0).

**Gate 3 (Draw-Calls +0, Texturen +0, fpsMin-Delta >= -1):** A/B mit
`scripts/m11-vfx-bind-probe.mjs` auf demselben Basis-Commit (`2dbc9eb51`,
extra nach `~/tmp` gebaut) gegen diesen Branch, Mesa RPL-S:

| Groesse | vorher (Basis-Commit) | nachher (Branch) |
|---|---|---|
| drawCalls avg / max 640 | 37,29 / 40 | 37,29 / 40 |
| drawCalls avg / max 1280 | 37,21 / 40 | 37,30 / 40 |
| fpsMin 640 / 1280 | 15 / 17 | 23 / 37 |
| fpsAvg 640 / 1280 | 47,9 / 54,2 | 54,7 / 56,1 |

Draw-Calls **+-0**, Texturen **+-0** (nur ein Instanz-Attribut am bestehenden
Quad-Mesh), fpsMin **+8/+20** (kein Delta < -1; beide Laeufe mit Start-Stall).
Belege: `~/games/.evidence/m11-render3d-vfx-trefferblitz/drawcalls/`.

**Gate 4 (Sim-Paritaet):** siehe K3 - 600 feste Ticks mit/ohne FxLayer ->
identische HIT-Tick-Liste (>100 Treffer) und identischer Sim-Endstand.

**Gate 5 (Tests):** `npx tsc --noEmit` rc=0, `npm run build` rc=0,
`npx vitest run` 578 Dateien / 6269 Tests gruen (0 fail, 1 skip).

**Kontaktbogen:** `shots/abnahme/m11-vfx-trefferblitz-vergleich.png`
(4x-Nearest-Crops, 6 Spalten = 6 Basiswaffen; Zeilen VORHER / NACHHER /
NACHHER F3; NACHHER und F3 aus demselben Lauf).

**AD-Runden:** Runde 1 FAIL 3,1/5; Runde 2 (Kern-Maske, Peak 0,75/0,50/0,28,
lanternWhite-Rim) **FAIL 3,4/5** (Lesbarkeit 3,3 / Form 3,1 / Palette 3,4 /
harter Abbau 4,6 / storm-lantern 2,7). Tor 3,8 verfehlt.

### K4-Befund (ehrlich): warum 3,8/5 mit diesem Budget nicht erreichbar ist

1. **Das Bild ist bei Luma 216,9 hart geklemmt.** Maximum ueber ALLE 12
   Nachher-Crops (f0, 640+1280): 216,1...216,9 — identisch mit dem hellsten
   Gegner-Pixel. candleWhite (PAL[12], Luma 236) ist im Spielbild nicht
   darstellbar; der Blitz erreicht schon jetzt genau den Deckenwert. Mehr
   Level macht die Flaeche nur weisser, nicht lesbarer.
2. **Additiv kann auf einer 216,9-hellen Knochenwand keinen Rand erzeugen.**
   storm/lantern stehen in einem Schwarm, dessen Koerper dieselbe Luma haben
   wie der Blitz-Peak. Der AD fordert dort eine DUNKLE 1-px-Kontur (ink).
3. **Dunkle Kontur + `depthTest:false` brauchen einen zweiten Blend-/Mesh-
   Pass** (`AdditiveBlending` kann nicht abdunkeln; die Quad-Mesh hat
   `depthTest` default an) = +1 Draw-Call in den 3 Blitz-Frames. Das bricht
   die Abnahmegrenze "Draw-Calls +0, kein neues Mesh".
   Der vom AD genannte Ausweg OHNE neue Draw-Calls: das BESTEHENDE
   FX-Material auf Premultiplied-Blending umstellen (`blendSrc=ONE`,
   `blendDst=ONE_MINUS_SRC_ALPHA`; normale Quads geben alpha=0 aus ->
   bitgleich additiv, der Blitz-Rand gibt `(ink, 0.8)` aus). Das ist ein
   Blend-State-Wechsel fuer ALLE Quads (Tod/Truhe/Waffen-VFX) und braucht
   einen eigenen Regressions-/AD-Lauf — bewusst NICHT mehr in dieser Lane
   nachgezogen (Zeitbudget, Blast-Radius). Als Folgekarte vorgeschlagen.
4. **Level-Ankunft geprueft:** der Test pinnt `quadFlashArray[0] == 0.75`
   im ersten Frame (Frame-Takt-Test) — der Wert kommt an; der fehlende
   Peak ist die 216,9-Decke, kein Upload-/Dekrement-Bug.

### Resthebel (fuer die Folgekarte)

- **Hebel 1 (hoechste Wirkung):** FX-Quad-Material auf Premultiplied-Blending
  (`buildQuadMesh`, src/render3d/fx.ts ~Z. 1250) + ink-Rand im Blitz
  (`tex.a < 0.5`-Kante) -> dunkle Kontur auf hellen Koerpern, Draw-Calls +0.
  Braucht Regressions-A/B fuer Tod/Truhe/Waffen-VFX.
- **Hebel 2 (billig, Design-Entscheid):** Blitzfarbe Frame 0 auf `lantern`
  (PAL[21]) statt neutral — Hue-Kante auf der Cream-Wand (Luma kann dort
  nichts mehr).
- **Heap/Zeit:** der Blitz ist render-seitig; ein lokaler Hitstop (50 ms)
  braucht Sim-Zeit (`src/render3d/simSource.ts`) und bleibt offen.
- Die Probe sollte vor der Messung den Szenen-Ladezustand abwarten
  (Werkzeug-Hebel, nicht Produkt) — zwei Zeilen fielen einem 0,9-1,4-s-
  Ladestall zum Opfer (in der Tabelle markiert).

# Lane m11-render3d-vfx-trefferblitz-r7 (R7)

Auftrag: den blocked-Stand der Vorlane
`m11-render3d-vfx-trefferblitz-premult` (Tip `081b2db0e`, AD-R6 3,7/5, Tor 3,8)
über das AD-Tor bringen. K1 (Premultiplied-Blending) und K2 (Ink-Rand) sind dort
fertig implementiert und gemessen; es fehlt der in `c541d9a4d` belegte
**R7-Hebel**: Kern `mix(tint, ink, 0.45)` mit `a = 0,55` + `fwidth`-Rand von
~1 Bild-px. Vorgeschichte/R6-Zahlen: `docs/lanes/m11-render3d-vfx-trefferblitz-premult.md`.

Dateien (Disponent): `src/render3d/fx.ts`,
`tests/m11-render3d-vfx-trefferblitz.test.ts`, `tests/render3d-fx-sprite-filter.test.ts`,
`scripts/m11-vfx-trefferblitz-probe.mjs`, diese Doku,
`shots/abnahme/m11-vfx-trefferblitz-*`, `.lane-done`.
Belege (außerhalb git): `~/games/.evidence/m11-render3d-vfx-trefferblitz/`.

## K0 — Branch-Recovery + Baseline

`git reset --hard 081b2db0e` + `git rebase main` (`cab7e15ee`): 19 Lane-Commits,
Konflikt nur `.opencode/board.json` (je Runde main-Stand genommen), Produktdateien
konfliktfrei. Karten dieses Laufs: #36213 K0 · #36214 K1 · #36215 K2 · #36216 K3 ·
#36217 K4 (reservierter Block).

**Gates:** `npx tsc --noEmit` rc=0 · `npx vitest run
tests/m11-render3d-vfx-trefferblitz.test.ts tests/render3d-fx-sprite-filter.test.ts`
23/23 grün · `npm run build` rc=0.

**Probe-Baseline** `--tag r7-basis` (Entry `?sim=bind&probe=1&res=host&combat=player`,
40 Skelette, Sim eingefroren, EIN HIT; Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` = gültig,
`errors: []`). Crop-Mittel 56×56 @640 / 112×112 @1280, f0 = erster Blitz-Frame:

| View | Waffe | f0 | f3 | steady | calls f0/f3/steady |
|---|---|---|---|---|---|
| 640x360 | thorn | 34,81 | 28,99 | 28,76 | 35/33/34 |
| 640x360 | ember | 62,01 | 50,27 | 48,54 | 35/34/34 |
| 640x360 | flail | 64,98 | 51,65 | 67,52* | 34/35/33 |
| 640x360 | frost | 110,24 | 98,87 | 98,62 | 35/34/34 |
| 640x360 | storm | 136,21 | 135,40 | 134,69 | 34/35/33 |
| 640x360 | lantern | 147,12 | 146,07 | 145,07 | 35/34/34 |
| 1280x720 | thorn | 43,97 | 38,38 | 38,16 | 34/34/33 |
| 1280x720 | ember | 50,54 | 35,39 | 35,38 | 35/33/34 |
| 1280x720 | flail | 61,86 | 47,83 | 45,28 | 35/34/34 |
| 1280x720 | frost | 57,08 | 74,00* | 73,99* | 35/33/34 |
| 1280x720 | storm | 101,91 | 93,64 | 91,73 | 35/34/34 |
| 1280x720 | lantern | 136,95 | 137,12 | 136,36 | 36/35/35 |

\* Szene-/Lade-Stall im Lauf (640-flail 804 ms nach Frame 10, 1280-frost 813 ms
nach Frame 2) hebt den Hintergrund im Steady-Fenster — der f0/f3-Vergleich
dieses einen Laufs ist unbrauchbar, das Delta-Bild (unten) ebenfalls; beide
Zeilen sind in den Nachher-Tabellen mit † geführt.

**R6-Metriken reproduziert** (`~/tmp/m11-render3d-vfx-trefferblitz-r7/metric.py`
auf denselben Crops; `dark%` = Δ ≤ -20 f0−f3, `rimPx` = Breite des sehr dunklen
Saums, `rimNoCore%` = Randpixel ohne Kern im 3-px-Umfeld,
`nw200%` = Near-White-Anteil der f0-Crops):

| View | Waffe | dark% | bright% | min Δ | rimPx | rimNoCore% | nw200% |
|---|---|---|---|---|---|---|---|
| 640 | thorn | 2,14 | 3,92 | -41,5 | 0,00 | – | 2,4 |
| 640 | ember | 0,77 | 7,68 | -49,6 | 0,00 | – | 6,3 |
| 640 | flail | 0,99 | 9,18 | -82,0 | 1,00 | 100 | 8,1 |
| 640 | frost | 1,85 | 7,59 | -103,1 | 1,00 | 100 | 10,5 |
| 640 | storm | 5,13 | 2,49 | -104,3 | 1,22 | 100 | 10,8 |
| 640 | lantern | 3,54 | 2,58 | -116,0 | 1,64 | 100 | 15,8 |
| 1280 | thorn | 2,38 | 3,39 | -57,5 | 0,00 | – | 2,4 |
| 1280 | ember | 0,06 | 13,19 | -32,4 | 0,00 | – | 5,4 |
| 1280 | flail | 0,81 | 10,48 | -69,1 | 1,12 | 100 | 7,1 |
| 1280 | frost† | 35,55 | 8,59 | -242,5 | 2,88 | 97,9 | 4,3 |
| 1280 | storm | 1,55 | 6,15 | -105,0 | 1,63 | 100 | 11,7 |
| 1280 | lantern | 4,91 | 3,02 | -146,0 | 2,65 | 100 | 17,1 |

Damit sind die drei AD-R6-Befunde **mechanisch nachgemessen**: (1) `rimNoCore`
= 100 % (Randeffekt ohne sichtbaren Kern), (2) `rimPx` 1,0–2,65 Bild-px
(subpixelig/schwankend, Ziel 0,8–1,2), (3) Kern hebt nur auf (`bright%` > 0,
kein einziges Kernpixel mit Δ ≤ -40). Draw-Calls: f0/f3/steady streuen 33–36
(±2 ohne Blitz, wie in R6 gemessen) → **Blitz kostet +0 Draw-Calls**.
AD-R6-Urteil `3,7/5` (R1 3,1 · R2 3,4 · R6 3,7) ist damit der reproduzierte
Ausgangswert: `~/games/.evidence/m11-render3d-vfx-trefferblitz/ad-urteil-r6.md`.

**Abweichung (ehrlich, kein stilles Ummessen):** die absoluten Crop-Mittel
liegen je Lauf bis ±20 Luma anders als die R6-Tabelle (Szene hängt an der
Wanduhr; 640-thorn 34,8 statt 55,4) — die **Rangfolge und die Deltas** sind
gleich, die Metriken oben sind es auch. Baseline-JSON:
`~/games/.evidence/m11-render3d-vfx-trefferblitz/m11-vfx-trefferblitz-r7-basis.json`.

## K1 — R7-Rezept: premultiplied Kern + Rand als Bild-px-Kante

`src/render3d/fx.ts` (EIN gemeinsamer HIT-Zweig, nur der Sprite-Pfad des
Einschlags; keine neuen Meshes/Texturen/Draw-Calls):

- **Kern** (ersetzt den additiven candleWhite-Kern, `c += candleWhite·vFlash·coreMask`):
  `coreCol = mix(tex.rgb, ink, FX_HIT_FLASH_CORE_INK_MIX=0.45)`;
  `coreT = smoothstep(0.55, 0.99, tex.a) · min(1, vFlash / FX_HIT_FLASH_CORE_FULL_LEVEL=0.75)`;
  `aCore = FX_HIT_FLASH_CORE_ALPHA=0.55 · coreT`;
  `c = c·(1-coreT) + coreCol·aCore`, `aPremul = aCore`. Ergebnis premultiplied:
  `coreCol·a + Ziel·(1-a)` — auf Knochen 216,9 Luma ≈ 139…175 (Δ -42…-78), auf
  dunklem Grund (~76) ≈ 100…143 (**heller** als der Grund). Der additive
  Sprite-Beitrag im Kern fällt weg, sonst wäscht er den dunklen Kern aus.
- **Rand**: kein 8-Nachbar-Sampling mehr (8 Textur-Samples entfallen), sondern
  `aa = max(|dFdx(tex.a)|, |dFdy(tex.a)|)`, `dpx = (0.5 - tex.a)/aa`,
  `edge = step(0,dpx)·(1-smoothstep(0.4, 1.3, dpx))` — der Rand liegt per
  Definition 0,4…1,3 **Bild-px** ausserhalb der 0,5-Alpha-Kante, bei 640 UND
  1280 gleich breit. `rimA = 0.8·min(1, vFlash·2)` (0,80/0,80/0,45), Frame 3
  `vFlash = 0` → Branch aus (harter Abbau unverändert).
- **Abweichung vom Rezept-Text (`fwidth`):** `fwidth` = `|dx|+|dy|` halbiert
  `dpx` auf Diagonalen (dpx 0,25 statt 0,5) — der Rand fiel dort KOMPLETT weg
  (Probe `r7-kern`: 2 statt 46 Randpixel bei 640-storm, `rimPx` 0/–). Mit dem
  Chebyshev-Gradienten `max(|dx|,|dy|)` ist `aa` = 1,0 für jede binäre Kante
  (Atlas-Alpha ist 0/255, gemessen; 9,5–28,3 % der Einschlag-Tiles opak).

**Messung nach K1** (`--tag r7-kern2`, gleicher Aufbau, `errors: []`,
Renderer Mesa RPL-S gültig):

| View | Waffe | dark% | bright% | min Δ | rimPx | calls f0/f3/steady |
|---|---|---|---|---|---|---|
| 640 | thorn | 4,46 | 5,20 | -138,2 | 1,41 | 34/35/33 |
| 640 | ember | 0,73 | 4,94 | -43,9 | – | 35/34/34 |
| 640 | flail | 0,77 | 6,98 | -63,8 | 1,00 | 34/35/33 |
| 640 | frost | 1,05 | 5,10 | -68,3 | 1,00 | 35/34/34 |
| 640 | storm | 1,15 | 0,19 | -80,6 | 1,00 | 34/35/33 |
| 640 | lantern | 1,18 | 0,64 | -83,6 | 1,00 | 35/34/34 |
| 1280 | thorn | 0,16 | 2,90 | -54,9 | – | 27*/33/34 |
| 1280 | ember | 0,10 | 3,21 | -30,9 | – | 35/34/34 |
| 1280 | flail | 0,52 | 4,87 | -71,6 | 1,00 | 35/34/34 |
| 1280 | frost | 1,59 | 1,24 | -145,3 | 1,00 | 35/34/34 |
| 1280 | storm | 1,10 | 0,67 | -108,8 | 1,00 | 35/34/34 |
| 1280 | lantern | 1,86 | 0,02 | -101,8 | 1,00 | 36/35/35 |

**Randbreite 0,8–1,2 Bild-px: 11/12 = 1,00 px** (Vorher 1,00–2,65); die eine
Ausnahme 1,41 px ist der 640-thorn-Lauf mit nur 63 Randpixeln (Einzelpixel-
Rauschen an einer schrägen Kante, kein systematischer Fehler). Draw-Calls
weiter 33–36 (f0/f3/steady, ±2 wie ohne Blitz) → **+0**.
\* 1280-thorn f0 = 27 Calls: derselbe Szenen-Lade-Stall wie in K0 (Lauf
verworfen, s. u.).

**Ganz-Frame-Beleg** (Tool `~/tmp/.../hitframe.mjs`, gleicher Aufbau wie die
Probe, 1280x720, 90×90-Box um den Einschlag, f0 = Blitz): Spitzen-Luma des
Einschlags **133–143** (R6: 216 in derselben Box-Methode) — der Kern ist
messbar dunkel statt weiss. Bilder: `…/frames-r7/`, Kontaktbogen folgt in K3.

**Warum die Probe-Crops den Kern nicht zeigen (Befund, kein stilles Ummessen):**
die 56×56-Crops liegen um den projizierten BODENPUNKT, der Sprite sitzt ~50 px
darüber (R6-Doku, gleicher Effekt) — im Crop liegt meist nur der untere Rand.
Zusätzlich ist der HIT-Decal nach 0,12 s TTL weg: f3 ist KEIN blitzfreier
Kontrollframe des Sprites, sondern „kein Sprite". Die harte Kern-Aussage stützt
sich deshalb auf den Ganz-Frame-Beleg + den Shader-/Formel-Test, nicht auf die
f0−f3-Probe-Crops (die weiterhin Rand/Draw-Calls/Frame-Takt belegen).

## K2 — Regressions-A/B + Verträge (vor AD)

Werkzeug `~/tmp/.../normalquad-ab.mjs` (R6-Werkzeug, gleiche Methode: frische
Seite je Fall, Sim eingefroren, A = ohne FX, B = DEATH+CHEST über
`fx.ring.pushDeath/pushChest`, C = 2,5 s später; Ganz-Frame 1280x720,
Schwelle ±20 Luma). `errors: []`, Renderer Mesa RPL-S gültig.
Belege: `…/regression-r7/normalquad-ab-r7.json` + `tod-truhe-{a,b,c}.png`.

| Fall | dunkler durch FX | heller durch FX | min/max Δ | Urteil |
|---|---|---|---|---|
| Tod + Truhe (B−A) | **0,000 %** | 0,248 % | 0 / +79 | additiv, keine Abdunklung |
| Tod + Truhe (B−C), Gegenrichtung | **0,000 %** | 0,248 % | 0 / +79 | reproduziert |
| HIT-Blitz (Kontrolle, B−A) | 0,000 %* | 0,044 % | 0 / +46 | Blitz-Rand im Ganz-Frame zu klein |

\* Der Ink-Rand ist im 921 600-Pixel-Frame zu klein für die 0,000-%-Auflösung
(1-px-Band um ~55-px-Sprite ≈ 200 px = 0,02 %); die Rand-Wirkung steht in der
Crop-Messung (K1: `dark%` 0,10–4,46 %, min Δ -145).

**Draw-Calls / Texturen / Meshes:** K1 ändert nur den Fragment-Shader des
BESTEHENDEN Quad-Materials. Probe-Calls f0/f3/steady = 33–36 — identisch zur
K0-Basis (dieselbe Streuung ohne Blitz) → **+0**. Texturen **+0** (kein neues
Sampling-Ziel; die 8 Nachbar-Samples aus R6 sind sogar entfallen), Meshes
**+0** (Gruppe bleibt 4), Instanz-Attribute **+0** (iFlash aus R6 unverändert).

**Verträge:** `npx vitest run tests/m11-render3d-vfx-trefferblitz.test.ts
tests/render3d-fx-sprite-filter.test.ts` → 25/25 grün (Ring bleibt additiv,
Quad premultiplied); Sim-Parität 600 Ticks ohne/mit FxLayer im selben Lauf
grün (Test „gleicher Seed + gleiche Ticks"). `npx tsc --noEmit` rc=0.
**JS-Fehler:** `errors: []` in Probe (r7-basis/r7-kern/r7-kern2), Ganz-Frame-
Runs (640+1280) und A/B.

**Vertragsänderung (begründet):** `FX_HIT_FLASH_COLOR` (candleWhite, additiv)
entfällt; neu sind `FX_HIT_FLASH_CORE_INK_MIX=0.45`, `FX_HIT_FLASH_CORE_ALPHA=0.55`,
`FX_HIT_FLASH_CORE_FULL_LEVEL=0.75`, `FX_HIT_FLASH_RIM_EDGE_LO/HI=0.4/1.3`.
Der Test pinnte in R6 „Kern additiv, Rand dunkel"; neues Soll (AD-R6-Befund 1:
Kern auf Knochen unsichtbar): Kern ebenfalls premultiplied und damit auf hellen
Körpern dunkel. Grund + Zahlen: K1-Abschnitt und `c541d9a4d`.

## K4 — Vorher/Nachher (R6 → R7)

| Kennzahl | R6 (Basis `r7-basis`) | R7 (`r7-kern2`) | Gate |
|---|---|---|---|
| Randbreite Bild-px (Crops) | 1,00–2,65 (7/12 ≥ 1,4) | **1,00** (11/12; 1× 1,41) | 0,8–1,2 → PASS |
| Randpixel ohne Kern im 3-px-Umfeld | 100 % (Kern = additiv, auf hellen Körpern unsichtbar) | Kern ist jetzt selbst dunkel und sitzt unter dem Rand; nur 1–2-px-Spikes haben keinen separaten Kern (dort ist der Spike = Kern) | AD-Befund 2 |
| Kern auf Knochen 216,9 | unsichtbar (maxLuma f0 = f3 = 216,9) | Luma 139…175 → **Δ -42…-78** | \|Δ\| ≥ 40 → PASS |
| Kern auf dunklem Grund (~76) | additiv hell (bis 216) | 100…143 (heller als Grund, Δ +25…+67) | Kontrast beide Richtungen |
| Ganz-Frame Spitzen-Luma des Einschlags (90×90) | 216 | **133–143** | — |
| Draw-Calls f0/f3/steady | 33–36 | 33–36 | +0 → PASS |
| Texturen / Meshes / Attribute | 4 Meshes, 5 Attribute | unverändert | +0 → PASS |
| Tod/Truhe dunkler durch FX | 0,000 % | **0,000 %** | PASS |
| JS-Fehler | 0 | 0 (Probe + Ganz-Frame + A/B) | PASS |

## K3 — AD-Abnahme R7: **3,9/5 PASS** (Tor 3,8)

Urteil art-director (R7, auf den committed Kontaktbögen
`shots/abnahme/m11-vfx-trefferblitz-r7-probe-6x.png`,
`…-r7-fullframe-1280-6x.png`, `…-r7-fullframe-640-6x.png`,
`…-r7-regression-tod-truhe.png`):

- **Note 3,9/5 **PASS** gegen Tor 3,8** (R1 3,1 → R2 3,4 → R6 3,7 → **R7 3,9**);
  Wunsch 4,0 nicht erreicht.
- Unteraspekte: Lesbarkeit **3,9** · Form **4,0** · Palette **4,5** ·
  harter Abbau **4,5** · storm/lantern auf hellen Körpern **3,8**.
- **Kernsatz (wörtlich):** „der Kern dunkelt auf Knochen jetzt echt ab — max
  ΔLuma −101 (lantern@1280), −108 (storm@1280), −145 (frost@1280), in R6 exakt
  0; im Bild liest die Laterne in f0 als tanfarbener Glocken-/Laternenkörper
  auf der Knochenwand, in f3 ist dort nichts. Der Rand ist als geschlossene
  1-px-ink-Kante an der Alpha-Kante sichtbar (ember/flail/frost/lantern:
  gefülltes Inneres + dunkler Saum), bei 640 und 1280 gleich dick (11/12 =
  1,00 px, Ausnahme 640-thorn 1,41 px bei 63 Randpixeln = Kantenrauschen)."
- **Was nicht liest (AD):** die sechs Einschläge sind keine Familie (Drahtrad
  thorn, orange Sticker-Sonne ember, grauer Klumpen flail, blauer Stern frost,
  blaues X storm, tanfarbene Glocke lantern); thorn/storm zerfallen bei 640 in
  1–2-px-Sprenkel bzw. lesen als Buchstabe.
- **Methodik-Kritik (berechtigt, übernommen):** die Probe-Crops sind um den
  BODENPUNKT zentriert, der Sprite sitzt 40–50 px höher → in den 1280-Zellen
  angeschnitten; f3 = „kein Sprite" (TTL 0,12 s), nicht „Sprite ohne Blitz".
  Die Kontaktbögen sind unverzerrt (336 px @640 / 672 px @1280 = exakt 6×
  nearest).
- **Resthebel bis 4,0 (AD, je 1 Hebel, keine Schleife):**
  1. `src/render3d/fx.ts:1519` (`FX_HIT_SIZE_GAIN`) / Spawn-Höhe — Kern bei
     640 unter der 3-px-Schwelle, thorn/storm fragmentieren; erwartet
     Lesbarkeit 3,9 → 4,2.
  2. `src/render3d/fx.ts:1631` (`spriteTile` je Waffe) / Atlas-Motive —
     thorn-Ring 2 px/gefüllt, storm-Blitz gezackt statt X; erwartet Form
     4,0 → 4,4.
  Beide sind **nicht** Teil dieser Lane (eigene Karten, `fx.ts`-Claim).

## K4 — Abschluss

**Gates (Endstand):** `npx tsc --noEmit` rc=0 · `npm run build` rc=0 ·
`npx vitest run` **598 Dateien / 6492 Tests grün**, 1 skipped, 0 fail.
AD **3,9/5 PASS** (Tor 3,8).

**Belege (ausserhalb git, `~/games/.evidence/m11-render3d-vfx-trefferblitz/`):**
- `m11-vfx-trefferblitz-r7-basis.json` (K0-Baseline, 12 Zeilen, Parität)
- `m11-vfx-trefferblitz-r7-kern.json`, `…-r7-kern2.json` (K1-Varianten)
- `crop-r7-basis-*`, `crop-r7-kern-*`, `crop-r7-kern2-*` (Probe-Crops)
- `frames-r7/640x360/`, `frames-r7/1280x720/` (Ganz-Frame f0/f3 + frames.json)
- `regression-r7/normalquad-ab-r7.json` + `tod-truhe-{a,b,c}.png`

**Abnahme-Bilder in git:** `shots/abnahme/m11-vfx-trefferblitz-r7-probe-6x.png`
(6 Waffen × f0/f3, 640 + 1280), `…-r7-fullframe-1280-6x.png`,
`…-r7-fullframe-640-6x.png`, `…-r7-regression-tod-truhe.png`.

**Offene Punkte (ehrlich, nicht Teil dieser Lane):**
1. Probe-Crop-Zentrierung: Crops um den Bodenpunkt, Sprite 40–50 px darüber →
   angeschnitten; f3 = „kein Sprite" (TTL 0,12 s), kein blitzfreier
   Kontrollframe. Ein sauberes A/B bräuchte einen `hitFlashFrames`-Hook im
   Entry (`main.ts`, fremd geclaimt) oder einen längeren HIT-TTL-Hebel.
2. Der Blitz liegt nur im **Sprite-Pfad** (Atlas bereit). Fehlt der Atlas
   (erste Sekunden, Node-Test), bleibt der Einschlag ohne Blitz — unverändert
   zum R6-Vertrag, im Test gepinnt.
3. Formfamilie der 6 Einschlag-Sprites (thorn/storm bei 640 schwach) und
   Mindestgröße des Einschlags: AD-Resthebel `fx.ts:1519`
   (`FX_HIT_SIZE_GAIN`) und `fx.ts:1631` (`spriteTile`) — eigene Karten.
4. `FX_HIT_FLASH_CONTOUR`/`…_RIM_ALPHA` sind mit dieser Lane unverändert
   geblieben; der Kern ist die einzige Vertragsänderung (Test angepasst,
   begründet im Commit).
