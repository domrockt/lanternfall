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
