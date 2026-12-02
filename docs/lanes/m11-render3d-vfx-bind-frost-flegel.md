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

## K1–K4 Ergebnis (Stand 2026-12-02, Versuch 3)

**Was jetzt im Spiel passiert** (Nachweis: `shots/abnahme/m11-vfx-bind-vergleich.png`,
`…-ingame-frost-L8.png`, `…-ingame-flail-L4.png`, `…-ingame-flail-L8.png`):
- Frostnova liegt als dünner Ring mit Scherben und Punkten AUF DEM BODEN unter den
  Gegnern (`groundFx.ts`, Alpha-Test, 7 Frames à 1 Tick @20 fps = 350 ms), Gegner und
  Held bleiben sichtbar. Deckungsgleich mit `~/games/.vfx/out/frost-nova-ingame.gif`.
- Kettenflegel ist eine Bodensichel in Blickrichtung (4 Frames, hold `[1,3,1,1]`
  = 300 ms, F2 150 ms gehalten). Ab L5 (`count ≥ 2` im SSOT) kommt derselbe Schwung
  gespiegelt +100 ms versetzt dazu; das additive Funkenband (`flail-swing-light`,
  nur F1 trägt Pixel) liegt in einer eigenen additiven Ebene darüber.
- Kick: 1 px entgegen der Blickrichtung, nach 33 ms zurückgenommen (`GROUND_FX_KICK_*`).

**Zwei echte Bugs, die erst die Sichtprüfung/der Vertragstest gefunden hat:**
1. **Decal-Shader sampelte die falsche Atlas-Zeile.** Der Canvas-Atlas wird mit
   `flipY` hochgeladen; der Vertex-Shader addierte die Tile-Zeile ungespiegelt
   (`vUv = (aUv + tile)/rows`) und las damit eine andere Zeile — Flegel/Frost waren
   faktisch UNSICHTBAR, im Bild stand nur die fremde Evo-Signatur (Phönix bzw.
   Eternal-Winter-Aura), die wie ein Effekt aussah. Fix: `rows - 1 - row`
   (`groundFx.ts`, Muster des Quad-Shaders `fx.ts:964`). Beleg: Tile (5,0) aus dem
   Canvas = Sichel, vorher gesampelt (5,9) = leer.
2. **L5-Rückschwung lebte nie.** Ein Slot mit `delayS` (100 ms) hatte `age < 0` und
   wurde im nächsten Frame als „beendet" freigegeben. Fix: `age < 0` → Slot bleibt
   stehen (`groundFx.ts` update). Vertragstest deckt es ab.

**Radius je Stufe (Gate 3): exakt.** `weaponsVfx.weaponVfxGroundLookup` bildet den
SSOT-Radius der Stufe auf `world_radius_px` → `pxToM` ab; Probe-JSON `levels[]`:
frost 38/54/78, flail 56/74/94 — **Diff 0,00 px** auf L1/L4/L8.

**Weg ohne `main.ts`-Edit (dort Claim der Lane m11-render3d-grasebene-einbau):**
der Hitbox-Radius entsteht in der Sim (`BindWeapon.radius`, inkl. Passiv-Fläche).
`simSource.ts:spawnShotVisual` veröffentlicht ihn über die Mini-Registry
`src/render3d/weaponRadiusLive.ts` (ohne three-Import), `fx.spawnGroundWeaponFx`
liest ihn beim Spawn. Unclaimed-Datei, 3 Zeilen, in `.dispatch/requests.md` begründet
(inkl. Alternativ-2-Zeiler für main.ts).

**Nachher-Probe** (`~/games/.evidence/m11-render3d-vfx-bind-frost-flegel/m11-vfx-bind-nachher.json`,
`flock`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`):

| Größe | K0 vorher | K4 nachher | Gate |
|---|---|---|---|
| drawCalls avg / max | 35,08 / 37 | 36,22–36,27 / **39** | max ≤ 39 ✅ (Decal + Lichtband = +2) |
| fpsMin steady (Buckets 3–10) | 60 | 60 (640), 59 (1280) | ≥ 59 ✅ |
| fpsMin roh (1-s-Fenster) | 2 / 28 | 4 / 24 | rot im Werkzeug-Gate (Start-Stall, s. u.) |
| Decal-Radius L1/L4/L8 | – | Diff 0,00 px (beide Waffen) | ±1 px ✅ |
| JS-Fehler | 0 | 0 | ✅ |
| Atlas ready / loaded | 69 | 75 / 75, failed 0 | ✅ |

**Zwei rote Werkzeug-Gates, ehrlich benannt (beide KEIN Produktfehler):**
1. `fps` im Probe-Gate nutzt das ROHE Minimum über alle 1-s-Buckets. Die ersten 1–2 s
   nach dem Debug-Spawn sind Shader-/Textur-Startlast (K0 schon so gemessen: 39/2
   bzw. 43/28 fps) — K0 hat das Gate deshalb auf das steady-Fenster (Buckets 3–10)
   fixiert. Dort stehen 60/59. Die Probe ist seit dem 2. Edit `chmod a-w` (Supervisor),
   der Fenster-Fix ist nicht mehr möglich → Gate bleibt rot, Zahlen stehen im JSON.
2. `groundDecals` liest `metrics.groundLive` in DEM Moment, in dem das 10-s-Fenster
   endet. Decal-TTL 300–350 ms bei Salven-Takt 1,1–2,4 s → in beiden Views zufällig 0.
   Unabhängiger Beleg: Serie-Lauf `peak live 1–2` je Waffe, `groundKind` 1/2,
   `groundRadiusPx` 38–94, plus die Abnahmebilder.

**Treffer-Feedback (K3), Stand ehrlich:**
- Kick: umgesetzt (s. o.).
- Hit-Flash 50 ms: der candleWhite-Blitz ist im Rezept selbst F1 der Frostnova
  („F1 candleWhite-Flash (alpha, deckend)") und die boneLight-Führkante in
  `flail-swing-f1`; das Decal startet in genau diesem Frame → der Blitz ist da.
  Ein zusätzlicher Render-Overlay (Aufhellen/1-px-Umriss des laufenden Decals) ist
  NICHT gebaut.
- Lokaler Hitstop 50 ms: nicht gebaut — er braucht einen Eingriff in die Sim-Zeit
  (`simSource`/Run-Takt), die diese Lane nicht umbaut. **Resthebel** für eine
  Sim-Lane.

**Rest-/Folgehebel:**
- `main.ts`-Wiring (2 Zeilen, s. requests.md): dann kann die Registry entfallen und
  der Radius kommt direkt aus dem Build (gleiches Ergebnis, ein Modul weniger).
- Hit-Flash-Overlay + lokaler Hitstop (s. o.).
- Die Sicht-Shots enthalten die fremde Evo-Signatur (Phönix/Aura-Fächer) im
  Nahbereich — nicht Teil dieser Lane, verfälscht aber Beurteilungen im Chaos.

**Tests:** `tests/render3d-vfx-bind-frost-flegel.test.ts` (22 Tests: hold/Frame-Grenzen,
Radius = SSOT je Stufe, renderOrder/Gruppe, Relief +0,03 m, Kick/Mirror/Delay,
Kapazität, Registry). Vier Fremd-Pins auf den neuen Vertrag angepasst (in
`.dispatch/requests.md` begründet): `render3d-weapon-vfx` (frost/flail routen auf die
Boden-Ebene), `render3d-hit-live-bind` (Einschlag-Tiles über die Atlas-API statt
absoluter 60/61 — der Atlas wuchs auf 75), `render3d-fx-sprite-filter` (4 statt 2
Meshes), `render3d-perf-endgame-burst-budget` (4 Gruppen, Decal-Ebenen im Leerlauf
unsichtbar = 0 Draw-Calls).
**Gates:** `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npx vitest run` 569/569
Dateien, 6168/6168 Tests grün.
