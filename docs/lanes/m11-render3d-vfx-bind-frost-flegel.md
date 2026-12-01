# Lane m11-render3d-vfx-bind-frost-flegel (engine-dev)

Auftrag: Frostnova und Kettenflegel bekommen ihr eigenes Aussehen (Boden-Decals aus den
gebackenen Assets in `~/games/.vfx/out/`), nach Vorbild
`coding-brain/Wissen/Vorbilder/Waffen-VFX Frostnova und Kettenflegel.md` (Skill `weapon-vfx-forge` §4 „Bind").

Dateien (Disponent): `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`, `src/render3d/groundFx.ts`,
`public/v2/fx/frost-nova-*`, `public/v2/fx/flail-swing-*`, `tests/render3d-vfx-bind-frost-flegel.test.ts`,
`scripts/m11-vfx-bind-probe.mjs`, `docs/lanes/m11-render3d-vfx-bind-frost-flegel.md`,
`shots/abnahme/m11-vfx-bind-*`, `.lane-done`.

## K0 VERIFY-FIRST — welcher Pfad zeichnet frost/flail heute?

**Werkzeug:** `scripts/m11-vfx-bind-probe.mjs` (EIN Werkzeug, Vorher/Nachher; Echtzeitmessung
deshalb `flock /home/ai/games/.lf-perf.lock`). Entry: `dist/render3d/index.html?sim=bind&combat=player`,
Build über den dokumentierten Debug-Pfad (`src.playerBuild` + `rebuildPlayerWeapons`, Muster
`scripts/m11-waffenparitaet-frames.mjs`), Gegner im Nahbereich + god mode.

**Ist-Pfad (belegt, `Datei:Zeile`):**
- frost: `WEAPON_VFX_SPRITES.frost = { base: "frost-nova-ring", frames: 8 }`
  (`src/render3d/weaponsVfx.ts:423`) → `spriteTile` im additiven Quad-Atlas
  (`src/render3d/fx.ts:1410` `spawnWeaponFx` → `writeQuad`), Zentrum = Mündung
  (`src/render3d/main.ts:1573`, `sim.playerX + dir * LIVE_SHOT_MUZZLE_OFFSET_M`) und OHNE Rotation.
  Kein Boden-Decal, kein Ring unter den Gegnern: der additive Sticker liegt auf Brusthöhe.
- flail: `WEAPON_VFX_SPRITES.flail = { base: "flail-kugel", frames: 1 }`
  (`src/render3d/weaponsVfx.ts:422`) — ein einzelner Kugel-Glow, keine Sichel, keine Blickrichtung.
- `?combat=bot` ist für diese Waffe der FALSCHE Pfad: der Bot führt die 6 Evolutionen
  (wrath_pendulum/eternal_winter), die Basis-Waffen feuern dort nie
  (`src/render3d/simSource.ts:2119` — Direkt-/Sicht-Schuss nur bei `combatMode === "player"`).
- Altlast: `flail-schwung-f0..5.png` liegt in `public/v2/fx/`, ist aber NIRGENDS gebunden
  (`grep flail-schwung src/` = 0 Treffer, nur `FX_NON_ATLAS_SOURCES`).

**Vorher-Werte** (`~/games/.evidence/m11-render3d-vfx-bind-frost-flegel/m11-vfx-bind-vorher.json`):

| Größe | 640x360 | 1280x720 |
|---|---|---|
| drawCalls avg / max | 35,08 / 37 | 35,08 / 37 |
| fpsMin (10-s-Fenster, roh) | 2 (Start-Stall) | 28 (Start-Stall) |
| fpsMin steady (Buckets 3–10) | 60 | 60 |
| Waffen-Spawns / s | 1 | 2 |
| Quad-Tiles nahe Spieler | 5, 61, −1 | — |
| Atlas ready / loaded | true / 69 | true / 69 |
| JS-Fehler | 0 | 0 |

Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig (kein SwiftShader).
Die ersten 1–2 s nach dem Debug-Spawn sind Shader-/Textur-Startlast (39/2 bzw. 43/28 fps);
das Gate wird deshalb auf dem steady-Fenster (Buckets 3–10) verglichen — für Nachher gilt dieselbe
Auswertung, das Werkzeug bleibt unverändert.

**Gates, fixiert VOR der Änderung:**
1. drawCalls max ≤ 37 + 2 = 39 (beide Auflösungen, 10-s-Fenster).
2. fpsMin steady ≥ 60 − 1 = 59.
3. Sichtbarer Decal-Radius = Hitbox-Radius ±1 px auf L1/L4/L8
   (SSOT `src/data/weapons.ts`: flail 56/74/94, frost 38/54/78; Probe-JSON `levels[]`).
4. 0 JS-Fehler, Renderer gültig, Atlas `ready` ohne `failed`.
5. Shots 640x360 + 1280x720 während der Wirkung mit lebenden Gegnern.

**Vorher-Belege (Bilder):** `shots/abnahme/m11-vfx-bind-vorher-640x360.png`,
`…-1280x720.png`, `…-{frost,flail}-L{1,4,8}.png` — der Effekt ist ein additiver Klecks auf
Brusthöhe, kein Ring/Sichel am Boden.

**Datenlage der neuen Assets** (`~/games/.vfx/out/*.json`): frost-nova 7 Frames, hold [1×7],
fps 20, `world_radius_px` 60, 128 px, pivot 64/64, blend alpha · flail-swing 4 Frames,
hold [1,3,1,1], fps 20, `world_radius_px` 57, blend add+alpha, dazu 4 `flail-swing-light`-Frames.
