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

