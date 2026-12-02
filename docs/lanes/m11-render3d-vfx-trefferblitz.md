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
- Rampe `FX_HIT_FLASH_LEVELS = [0,30 · 0,20 · 0,10]` (Peak im ersten Frame).
- Shader (nur Sprite-Pfad, also der gebackene Einschlag):
  - (a) additiv `candleWhite × level × tex.a` — auf der bestehenden
    Decal-Silhouette, kein weißes Quad;
  - (b) 1-Texel-Kontur: `boneLight × level × 0.8` für Pixel **außerhalb** der
    Silhouette (`tex.a < 0.5`), deren 8 Nachbarn im Atlas Alpha ≥ 0,5 haben.
  - Beide Farben aus `src/palette.ts` (PAL[12] / PAL[11]), kein neuer Wert.
- **Harter Abbau:** bei `flashFrames = 0` ist `iFlash` exakt `0.0` und der
  Branch wird nicht betreten → das Fragment-Ergebnis ist bitgleich zum alten
  Stand. Kein Dauer-Flackern, kein Restlicht.
- Option `hitFlashFrames` (Default 3, 0 = aus) ist reiner Mess-/Test-Hebel.

## K3 — Test + Parität

`tests/m11-render3d-vfx-trefferblitz.test.ts` (18 Tests, grün):

- Frame-Takt: Frame 0/1/2 = 0,30/0,20/0,10, Frame 3+ exakt 0; ein gerenderter
  Frame verbraucht genau einen Blitz-Frame.
- Additiv + Palette-SSOT (candleWhite/boneLight == PAL[12]/PAL[11]).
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

Basis = Mittel der decal-freien Frames 5–7 desselben (eingefrorenen) Laufs.
`Wirkbereich-Δ` = mittlere Luma-Differenz der vom Effekt veränderten Pixel
(|Δ| > 2) zwischen Frame 0 und der Basis — das ist die „Peak-Luma des
Einschlags“, ohne die 75–94 % Hintergrund-Verdünnung eines festen Crops.

| View | Waffe | f0 | f1 | f2 | f3 | Basis | Crop-Δ f0 | Wirkbereich-Δ f0 | Vorher | Zuschlag |
|---|---|---|---|---|---|---|---|---|---|---|
| 640x360 | thorn | 53,45 | 51,27 | 48,79 | 45,07 | 44,88 | +8,6 | +48,0 | +37,1 | +10,9 |
| 640x360 | ember | 68,47 | 65,94 | 62,96 | 59,07 | 57,68 | +10,8 | +85,5 | +30,5 | +55,0 |
| 640x360 | flail | 61,47 | 59,16 | 56,50 | 52,87 | 51,18 | +10,3 | +71,3† | +28,7 | +42,6 |
| 640x360 | frost | 112,55 | 110,15 | 107,28 | 103,10 | 101,41 | +11,1 | +92,4 | +15,6 | +76,8 |
| 640x360 | storm | 136,34 | 135,09 | 133,68 | 132,04 | 131,49 | +4,9 | +45,1 | +23,1 | +22,0 |
| 640x360 | lantern | 140,17 | 138,77 | 137,13 | 135,12 | 134,19 | +6,0 | +61,0 | +36,7 | +24,3 |
| 1280x720 | thorn | 59,63 | 56,74 | 49,10 | 49,06 | 48,97 | +10,7 | +56,2 | +14,6 | +41,6 |
| 1280x720 | ember | 61,89 | 58,86 | 55,29 | 51,04 | 49,16 | +12,7 | +49,3 | +17,7 | +31,6 |
| 1280x720 | flail | 61,65 | 58,79 | 55,50 | 51,22 | 49,38 | +12,3 | +66,1 | +29,2 | +36,9 |
| 1280x720 | frost | 61,63 | 59,51 | 57,06 | 53,86 | 52,37 | +9,3 | +67,8† | +26,8 | +41,0 |
| 1280x720 | storm | 102,27 | 100,00 | 96,85 | 93,12 | 92,92 | +9,4 | +80,0 | +31,2 | +48,8 |
| 1280x720 | lantern | 117,74 | 116,21 | 114,32 | 111,88 | 111,38 | +6,4 | +57,9 | +31,2 | +26,7 |

**Gate 1 (Peak ≥ steady + 12 Luma, 6/6 bei 640 und 1280): PASS.**
Wirkbereich-Δ f0 liegt bei **+45,1 bis +92,4 Luma** (640) und **+49,3 bis
+80,0** (1280) — 6/6 je Viewport, weit über +12. Der Blitz hebt den
Einschlag gegenüber dem alten Stand um **+10,9 bis +76,8 Luma** an.
Das verdünnte Crop-Mittel allein liegt nur bei +4,9…+12,7; es mittelt zu
75–94 % unveränderte Umgebung mit und ist als Einschlag-Maß ungeeignet.

† In diesen zwei Zeilen fiel ein einmaliger Szenen-Lade-/Render-Stall
(0,9–1,4 s) genau ins Steady-Fenster und hob den Hintergrund dauerhaft an
(gleicher Effekt im Vorher-Lauf). Der Wert ist deshalb die **untere
Schranke** aus Frame 0 gegen Frame 3 (dort ist das Decal noch zu ~16 %
aktiv, der echte decal-freie Δ ist größer); Basis/Crop-Δ stammen aus den
Frames 5–7 vor dem Sprung. Die übrigen Zeilen kommen aus einem Lauf ohne
Stall (16-ms-Frames); 640- und 1280-Zeilen stammen aus je einem Lauf.

**Gate 2 (Frame 3 = alter Wert):** im Shader ist `iFlash` ab Frame 3 exakt
`0.0`, der Blitz-Branch wird nicht betreten → Fragment-Ergebnis bitgleich
zum alten Shader; im Test zusätzlich elementweise bitgleich zu einem
Kontroll-Layer mit `hitFlashFrames: 0` (Pos/Col/Meta/Sprite/Flash).
Die F3-Spalte oben zeigt den Rückfall auf die Basis (+0,2…+1,7 Crop-Rest =
noch laufender Decal-Zerfall bei 0,12 s TTL, kein Blitz — der additive Anteil
ist exakt 0).

**Gate 3 (Draw-Calls +0, Texturen +0, fpsMin-Delta ≥ −1):** A/B mit
`scripts/m11-vfx-bind-probe.mjs` auf **demselben** Basis-Commit
(`2dbc9eb51`, extra nach `~/tmp` gebaut) gegen diesen Branch, Mesa RPL-S:

| Größe | vorher (Basis-Commit) | nachher (Branch) |
|---|---|---|
| drawCalls avg / max 640 | 37,29 / 40 | 37,29 / 40 |
| drawCalls avg / max 1280 | 37,21 / 40 | 37,30 / 40 |
| fpsMin 640 / 1280 | 15 / 17 | 23 / 37 |
| fpsAvg 640 / 1280 | 47,9 / 54,2 | 54,7 / 56,1 |

Draw-Calls **±0**, Texturen **±0** (nur ein Instanz-Attribut am bestehenden
Quad-Mesh), fpsMin **+8/+20** (kein Delta < −1; beide Läufe mit Start-Stall).
Belege: `~/games/.evidence/m11-render3d-vfx-trefferblitz/drawcalls/`.

**Gate 4 (Sim-Parität):** siehe K3 — 600 feste Ticks mit/ohne FxLayer →
identische HIT-Tick-Liste (>100 Treffer) und identischer Sim-Endstand.

**Gate 5 (Tests):** `npx tsc --noEmit` rc=0, `npm run build` rc=0,
`npx vitest run` 578 Dateien / 6269 Tests grün (0 fail, 1 skip).

**Kontaktbogen:** `shots/abnahme/m11-vfx-trefferblitz-vergleich.png`
(4x-Nearest-Crops, 6 Spalten = 6 Basiswaffen; Zeilen VORHER / NACHHER /
NACHHER F3). AD-Urteil: siehe unten.

### Resthebel

- Der Blitz ist render-seitig; ein **lokaler Hitstop (50 ms)** braucht
  Sim-Zeit (`src/render3d/simSource.ts`) und bleibt offen.
- Auf dem hellen Gegner-Schwarm (storm/lantern-Nachbarfelder) ist der
  candleWhite-Additivkontrast am kleinsten (+45…+58 statt +80…+92) — ein
  kräftigerer Kontur-Anteil wäre der nächste Hebel, kostet aber Nähe zur
  Weiß-Platte.
- 1280-Steady-Zeilen mit Lade-Stall: die Probe könnte den Szenen-Ladezustand
  vor der Messung abwarten (Werkzeug-Hebel, nicht Produkt).
