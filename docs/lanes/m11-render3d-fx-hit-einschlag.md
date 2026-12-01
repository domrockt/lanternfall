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
