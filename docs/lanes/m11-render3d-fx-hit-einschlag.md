# Lane m11-render3d-fx-hit-einschlag

Ziel: Der Treffer-Einschlag (`SIM_EVENT.HIT`) rendert im v2-Renderer statt der
prozeduralen weißen Glow-Kapsel die gebackenen 8-Ton-Einschlag-Sprites
(`public/v2/fx/*-einschlag-f0.png`). Der Glow-Masken-Fallback bleibt Pflicht.

Karten: #32602 (K0), #32603 (K1), #32604 (K2), #32605 (K3), #32606 (K4),
#32607 (K5).

## K0 — VERIFY-FIRST: wie rendert HIT heute? (vor jedem Fix)

Drei Belege, alle auf dem Lane-Startstand (`e18dad502`):

1. **HIT-Zweig schreibt die Glow-Maske, kein Sprite-Frame.**
   `src/render3d/fx.ts:1112` `if (event.kind === SIM_EVENT.HIT) {` …
   `:1124` `this.writeQuad(slot, event.kind, wx, wz, FX_HEIGHT.hit, FX_SIZE.hit + sizeGain, FX_TTL.hit, HIT_COLOR, intensity, seedPhase);`
   → genau 10 Argumente; `spriteTile`/`spriteFrames` bleiben auf den
   Defaults `-1`/`0` (`writeQuad`, `:1242`), damit schreibt `update()`
   `iSprite.w = 0` (`:1493`) → der Shader nimmt den Masken-Zweig
   (`QUAD_FRAG` `:744` `if (vSprite.w > 0.5) { … }` sonst Maske).
   Gegengeprüft: nur EIN Commit hat diese Zeile je angefasst
   (`git log -S "if (event.kind === SIM_EVENT.HIT)"` → `ee9e35ef1`, K1+K2 der
   Layer-Lane). Seither unverändert.

2. **Lane `m11-render3d-fx-lod-fenster` (gemergt 12:41) hat den HIT-Zweig
   NICHT angefasst.** `git log --oneline -12 -- src/render3d/fx.ts` zeigt dort
   6 Commits (#30467-#30471); keiner davon enthält Änderungen an
   `SIM_EVENT.HIT` (`git show cde233250 -- src/render3d/fx.ts | grep -c HIT`
   → 1 Treffer, nur im Kommentar der Atlas-Ladefunktion). Die Lane hat den
   Hebel (b) ausdrücklich **offen dokumentiert**:
   `docs/lanes/m11-render3d-fx-lod-fenster.md:172` „**(b) OFFEN — HIT-Zweig
   auf `*-einschlag`-Tiles binden.** Blocker, konkret: der Runtime-Atlas ist
   8×8 = **64 Tiles** groß und mit den 59 Frames aus `WEAPON_VFX_SPRITES`
   belegt → **5 freie Tiles**".

3. **`tex.magFilter = THREE.NearestFilter` steht** (`src/render3d/fx.ts:341`,
   K5 der lod-fenster-Lane) — gebackene Pixelkante bleibt beim 1:1-/Downsample
   scharf. Kein Vorlauf-Bedarf mehr offen.

**Konsequenz für K1-K4:** Der HIT-Zweig ist heute NICHT sprite-gebunden, der
Briefing-Befund trifft zu — K1-K4 laufen wie geplant. Der in der
lod-fenster-Doku benannte Blocker löst sich exakt auf: von den 9 gebackenen
Einschlag-Tiles haben genau **5** eine Basiswaffe (ember, flail, frost, thorn,
storm; `lantern` hat kein Einschlag-Tile, phoenix/eternal-winter/thorn-storm/
wrath-pendulum sind Evolutionen) → 59 + 5 = **64/64 Tiles**, der 8×8-Atlas
bleibt in Größe und Draw-Calls unverändert (kein 16×16-Atlas, keine zweite
Textur, kein `weaponsVfx.ts`-Edit, Pin `FX_SPRITE_FRAME_COUNT 59` bleibt).

## K1 — VORHER-Probe (`scripts/m11-fx-hit-einschlag-probe.mjs`)

Beleg am echten Entry `dist/render3d/index.html?sim=bind&probe=1&res=host&combat=0`:
der Treffer wird über den **echten** Ring (`__lf3d.fx.ring.pushHit`, derselbe
Ring, den `FxLayer.update` je Frame drainiert) 3 m östlich des Spielers auf
offenem Boden ausgelöst; drei HIT-Quads je Frame halten ihn für die Aufnahme
aktiv. Messbilder sind **Canvas-Readbacks im Seitenkontext** (`?probe=1` setzt
`preserveDrawingBuffer`, `main.ts:744`), keine Playwright-Screenshots: deren
Latenz (0,2-0,5 s) plus Auto-Exposure der Post-Kette erzeugte in den
Vorläufen 14:5x-15:0xZ p95-Rauschen 30-50 und 2 von 3 Frames ohne Signal. Die
Kamera folgt dem laufenden Spieler (~0,4 m/s), deshalb ist die Referenz das
**unmittelbar vor dem Treffer** aufgenommene Aus-Bild (45 ms Abstand).

ROI: Lokalisierung über das größte positive Luma-Delta im Spielbild (HUD-Ränder
48 px ausgeklammert), ROI 200×200 darum; Effekt-Pixel = Delta >
max(20, 1,5× ROI-Rauschen).

**Grenzen (im Skriptkopf VOR der Messung fixiert):**
G1 `hitPixels >= 120` · G2 `lumaMax <= 250` · G3 `shareLuma250 <= 2 %` ·
G4 `distinctColors >= 5` · G5 `semiTexels(gebundenes Tile) == 0` ·
G6 `jsErrors == 0` · G7 Renderer ≠ SwiftShader.

**Vorher-Werte (Lauf 15:2xZ, bester von 3 Frames, JSON
`~/games/.evidence/m11-render3d-fx-hit-einschlag/m11-fx-hit-einschlag-vorher.json`):**

| Metrik | vorher | Gate | erfüllt |
|---|---|---|---|
| hitPixels | 11 367 | ≥ 120 | ja |
| lumaMax | 216,5 | ≤ 250 | ja |
| shareLuma250 | 0 | ≤ 2 % | ja |
| distinctColors | 2 568 | ≥ 5 | ja |
| semiTexels (Tile) | n/a (kein Tile gebunden) | == 0 | n/a |
| jsErrors | 0 | 0 | ja |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | kein SW | ja |
| *informatív:* edgeShare | 0,031 | – | – |
| *informatív:* coreFill | 0,37 | – | – |
| *informatív:* addedLumaLevels | 25 | – | – |
| *informatív:* Rauschen p95 / ROI-Rauschen | 21,2 / 0 | – | – |

**Ehrliche Methoden-Grenze (wichtig für K4):** die vorgeschlagenen
Weiß-Gates G2/G3 fangen den Fehler NICHT — die Post-Kette deckelt die Kapsel
bei Luma ~216-243 statt 255, das Vorher-Bild besteht sie. Auch `edgeShare`
schwankt mit der Überlappung der drei Treffer (0,0155 … 0,056 bei identischem
Vorher-Code). Beide bleiben deshalb **informativ**; die harte Unterscheidung
Kapsel ↔ 8-Ton-Einschlag liefert die AD-Sichtprüfung, die Zahlen belegen
Vorher/Nachher. Das Vorher-Bild zeigt die Kapsel eindeutig:
`shots/abnahme/m11-fx-hit-einschlag-1280x720-vorher-readback.png` (weiß-gelber,
randloser Glow ohne Tonstufen).

## K2 — Fix (`src/render3d/fx.ts`, ein Commit)

- **Atlas exakt aufgefüllt:** `fxHitImpactTiles()` hängt die 5 Basis-Einschlag-
  Tiles (`ember/flail/frost/thorn/storm-einschlag-f0`) hinter die 59
  Waffen-/Evo-Frames → Tile 59…63 = **64/64**, Atlas bleibt 1024²/8×8
  (`FX_SPRITE_ATLAS_TILES` unverändert), **kein** zusätzlicher Draw-Call, keine
  zweite Textur, kein `weaponsVfx.ts`-Edit. Der Pin
  `FX_SPRITE_FRAME_COUNT == WEAPON_VFX_SPRITE_FRAMES_TOTAL` (59) bleibt, weil
  `fxSpriteTiles()` unangetastet ist (Einschlag-Tiles sind eine
  Renderer-Zugabe, keine Waffen-Signatur).
- **HIT-Zweig** ruft `writeQuad(… FX_HIT_IMPACT_TILE_DEFAULT, 1)` — Tile +
  1 Frame, sonst NICHTS geändert (intensity/sizeGain/form/variant/ttl wie
  vorher). `fxHitImpactTileForWeapon(weaponId)` ist der Zuordnungspunkt
  (Waffe → Tile) für den Tag, an dem das Sim-Event eine Waffen-ID mitliefert;
  heute ist die ID unbekannt → neutrales `flail-einschlag` (körperlicher,
  waffen-neutraler Aufprall mit dunkler Kontur).
- **Fallback unverändert:** Tile fehlt (-1) oder Atlas nicht bereit →
  `update()` schreibt `spriteFlag 0` → die bisherige prozedurale Glow-Maske.
  In node (keine DOM/Atlas) ist genau das der Fall (Test K3 b).
- **Vertragsänderung (begründet):** `tests/render3d-fx-sprites-bind.test.ts`
  pinnte „Sim-Events sprite-frei" (`hit.spriteTile === -1`). Dieser Vertrag ist
  durch das Briefing dieser Lane abgelöst („HIT-Zweig bindet statt der
  Glow-Maske das `*-einschlag-f0`-Tile"); die Assertion prüft jetzt die Bindung
  auf das Default-Tile. Die Datei ist von keiner anderen Lane beansprucht
  (`.dispatch/claims.json` geprüft).

## K3 — Test `tests/render3d-fx-hit-einschlag.test.ts` (11 Pins)

(a) Default-Tile ≥ 0, Name→Index-Map, PNG vorhanden; alle 5 Tiles lückenlos
59+i, Dateien vorhanden, 59+5 == 64 == Atlas-Kapazität; HIT-Slot trägt genau
dieses Tile + 1 Frame. (b) Tabelle deckt alle Basiswaffen; `lantern`, leerer
String, `null`, `undefined`, unbekannte ID → Default (kein Crash); ohne Atlas
Flag 0 + 1 gerenderter Quad. (c) gleicher Seed → gleiches Tile, Tabelle stabil.
(d) `FX_TTL.hit 0,12` / `FX_SIZE.hit 1,0` / `FX_HEIGHT.hit 0,9` bitgleich,
Slot übernimmt sie; Schadens-`sizeGain` bleibt.

## K4 — NACHHER-Probe + Gates

Gleiches Skript, `--tag nachher`, gleicher Entry/Ablauf
(`~/games/.evidence/m11-render3d-fx-hit-einschlag/m11-fx-hit-einschlag-nachher.json`):

| Metrik | vorher | nachher | Gate | erfüllt |
|---|---|---|---|---|
| Atlas geladen | 59/59 | **64/64** | – | ja |
| HIT-Slot `spriteTile` | −1 (Maske) | **60 (`flail-einschlag`)** | ≥ 0 | ja |
| semiTexels im Tile | n/a | **0** (16 384 px) | == 0 | ja |
| hitPixels | 11 367 | 12 738 | ≥ 120 | ja |
| lumaMax | 216,5 | 216,5 | ≤ 250 | ja (Halt-Gate, s. o.) |
| shareLuma250 | 0 | 0 | ≤ 2 % | ja (Halt-Gate) |
| distinctColors | 2 568 | 4 099 | ≥ 5 | ja |
| edgeShare (informativ) | 0,031 | **0,246** (×8) | – | harte Kante |
| coreFill (informativ) | 0,37 | 0,38 | – | – |
| jsErrors | 0 | 0 | 0 | ja |
| Renderer | Mesa Intel RPL-S | Mesa Intel RPL-S | kein SW | ja |

`tsc --noEmit` rc=0, `npm run build` rc=0, gezielte Suiten (fx-sprites-bind,
fx-layer, fx-lod-fenster, fx-atlas-pixel) 127/127 grün, neuer Test 11/11 grün.

Shots: `shots/abnahme/m11-fx-hit-einschlag-1280x720-{vorher,nachher}.png`
(In-Game 1280×720, Treffer live) + `…-{vorher,nachher}-readback.png` (exakt der
gemessene Frame) + `m11-fx-hit-einschlag-kontaktbogen.png` (3×-Vergrößerung
Vorher/Nachher).

## AD-Abnahme

**Runde 1 (15:3xZ): FAIL, Note 3/5.** Befund wörtlich verkürzt: „Zacken/Kontur
ja (klar besser als die randlose Kapsel — die ist weg), **Tonstufen nein**: im
gelieferten Bild ein Ton im Kern (30×30-Mitte = 1 Ton)" + Kriterium C („zwei
Waffen unterscheidbar") nicht erfüllt. Fünf Muss-Punkte; davon lagen drei
außerhalb dieser Lane (Tile-Artwork in `public/v2/fx/**` = Tabu, dunkle Kontur
unter additivem Blend physikalisch unsichtbar, Bloom in `post.ts`).

**Runde 2 (Umsetzung in `fx.ts`):**
1. *Muss 1 (Kern-Platte)* → `FX_HIT_SPRITE_GAIN = 0,62` auf dem Sprite-Pfad
   (neues Slot-Feld `spriteGain`, Default 1 — Waffen-/Evo-Sprites und der
   Masken-Fallback bitgleich) + Einzeltreffer-Beleg (`--hits 1`): Kern-Platte
   weg, `coreFill 0,123` statt 0,37, `edgeShare 0,275`.
2. *Muss 4 (Waffen-Varianten)* → `FX_HIT_TINT_BY_WEAPON` + `fxHitTintForWeapon`
   (physisch warm-weiß 19 / Feuer 18 / Kälte 9 / Natur 31 / Blass 11). Ohne
   Waffen-ID im Sim-Event ist das Ergebnis **bitgleich** zu `HIT_COLOR`; die
   Tabelle ist der Ein-Zeilen-Anschluss, sobald die Sim die ID liefert.

**R2-Urteil (AD, 15:4xZ): PASS, Note 4/5** — „Einzeltreffer … **Kein Weiß
mehr** … die Platte ist weg, und auf der Scanlinie durch den Strahl sind jetzt
**Tonbänder mit 2-4-px-Plateaus** sichtbar … also die 8-Ton-Leiter kommt an."
Kriterium A **erfüllt** (4 unterscheidbare Tonstufen, kein Clipping);
Kriterium B auf Torf erfüllt, „Pfütze weiterhin nicht belegt … warm-auf-warm
das schwächste Paar, solange Kontur/Bloom fehlen (Folge-Job)"; Kriterium C
„korrekt vorbereitet", aber ohne Sim-Waffen-ID nicht abnehmbar.

**R2-Messung (Einzeltreffer, `--hits 1`, JSON
`~/games/.evidence/m11-render3d-fx-hit-einschlag/m11-fx-hit-einschlag-nachher-single.json`):**
hitPixels 7 886 · lumaMax 216,2 · shareLuma250 0 · distinctColors 2 834 ·
edgeShare 0,275 · coreFill 0,123 · 0 JS-Fehler · Atlas 64/64 · HIT-Slot Tile 60.
`shot: shots/abnahme/m11-fx-hit-einschlag-1280x720-nachher-single-readback.png`,
Kontaktbogen aktualisiert (VORHER-Kapsel | NACHHER-R2-Einzeltreffer).

**Folgebedarf (aus dem AD-Urteil, nicht in dieser Lane lösbar):**
- **Tile-Artwork** (`public/v2/fx/**`, Tabu): Richtungsachse statt
  Radialsymmetrie (2-3 längere Strahlen entlang der Schlagachse), Dither-Flecken
  reduzieren.
- **Dunkle Kontur sichtbar machen**: der FX-Layer blendet additiv — ein dunkler
  Pixel addiert ~0. Braucht einen zweiten, normal geblendeten Draw für den
  Einschlag (eigener Claim) oder einen Bake-Trick (Kontur als „dunkleres
  Leuchten" ersetzen).
- **Bloom im Trefferbereich dämpfen** (`post.ts`, fremder Claim).
- **Waffen-ID im `SimEvent`** (`src/sim/events.ts` + Treffer-Producer), dann
  greift die Tint-Tabelle ohne weitere Renderer-Änderung.

## Waffen-Zuordnung — Stand und offener Punkt

- Der HIT-Einschlag ist heute **ein** Tile für alle Waffen: `SimEvent` trägt
  nur `kind/tick/index/x/y/aux` (aux = Schaden). Es gibt keine Waffen-ID im
  Event, und `src/sim/**` ist in dieser Lane tabu.
- Die Zuordnung ist dennoch vorbereitet: `FX_HIT_IMPACT_BY_WEAPON`
  (ember/flail/frost/thorn/storm → ihr `*-einschlag-f0`; `lantern` → Default)
  plus `fxHitImpactTileForWeapon(id)`. Sobald die Sim die Waffe mitliefert
  (Feld `aux2`/`weapon` in `SimEvent`, Producer im Waffen-/Trefferpfad), ist
  der Anschluss **ein** Argument im HIT-Zweig — kein Atlas-Umbau, keine
  Neubäke.
- Nicht gebunden bleiben die 4 Evolutions-Einschläge (phoenix,
  eternal-winter, thorn-storm, wrath-pendulum): der 8×8-Atlas ist mit 64/64
  voll. Für sie bräuchte es einen Atlas-Ausbau (z. B. 8×10 = 1280×1280,
  ~6,5 MB VRAM) — eigene Karte, nicht in dieser Lane (Android-Budget).
- `lantern` hat kein gebackenes Einschlag-Tile (`public/v2/fx` enthält keins) →
  neutrales Default, kein Fallback auf die Maske nötig.

## Offene Punkte / Folgebedarf

1. **Waffen-ID im Sim-Event** (Hebel: `src/sim/events.ts` + Treffer-Producer) —
   dann greift `FX_HIT_IMPACT_BY_WEAPON` ohne weitere Renderer-Änderung.
2. **Evolutions-Einschläge** brauchen Atlas-Platz (8×10) oder ein zweites
   Tile-Set — erst sinnvoll, wenn Punkt 1 existiert.
3. **Probe-Methodik:** Canvas-Readback (`?probe=1`) ist Pflicht für
   FX-Pixelmessungen im v2-Entry — Playwright-Screenshots sind zu langsam für
   ttl 0,12 s, und die Post-Kette drückt Spitzenlichter unter 250 Luma
   (Weiß-Gates allein fangen eine Glow-Kapsel deshalb nicht).

