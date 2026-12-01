# Lane m11-render3d-weapon-vfx-live

Ziel (Brief): die gemalten Waffen-/Evolutions-Effekt-Sprites im ECHTEN
Game-Entry (`dist/render3d/index.html?sim=bind`, `src/render3d/main.ts`)
live machen. Vorher waren `spawnWeaponFx(`/`weaponVfxPlan(` nur in
`src/render3d/zielszene.ts` verdrahtet — main.ts instanziierte die FxLayer,
rief aber nie `spawnWeaponFx` (0 Treffer).

Dateien (Disponent): `src/render3d/main.ts`,
`tests/render3d-weapon-vfx-live.test.ts`,
`scripts/m11-weapon-vfx-live-probe.mjs`, diese Doku,
`shots/abnahme/m11-weapon-vfx-live-*.png`.
Tabu (nur lesen): `src/render3d/fx.ts`, `src/render3d/weaponsVfx.ts`,
`src/render3d/zielszene.ts`, `src/sim/**`, `src/render3d/simSource.ts`.

## Karten

| Karte | Titel | Status |
|---|---|---|
| #30036 | K1 Verify/Anschlussplan Waffenfeuer im echten Entry | done |
| #30037 | K2 Fix in main.ts (spawnWeaponFx am Waffen-Pfad) | review |
| #30038 | K3 Test-Pin Live-Waffen-VFX | review |
| #30039 | K4 Beleg + nachher2 + AD-Abnahme | review |
| #30040 | K5 AD-Nachzug R2/R3 (Anker-Fix + live Evo-Signaturen) | review |

## K1 — Befund: welcher Pfad liefert Waffenfeuer? (Karte #30036)

Geprüft am Quelltext (main.ts, simEventsBridge.ts, simSource.ts,
src/sim/events.ts, src/sim/view.ts):

| Frage | Befund | Quelle |
|---|---|---|
| Ruft main.ts `spawnWeaponFx`/`weaponVfxPlan`? | NEIN (0 Treffer) | grep main.ts (Brief, main 264ea9b1) |
| Trägt der SimEventRing eine Waffen-Id? | NEIN — `SimEvent` = kind/tick/index/x/y/aux | src/sim/events.ts:72–84 |
| Emittiert die 3D-Brücke HIT? | NEIN — nur SPAWN/DEATH (Delta-Detektor) | simEventsBridge.ts:116–157 |
| Wo entsteht Waffenfeuer? | `spawnProjectile(w, angle, …)` im privaten Projektilsatz, `weaponId` = Basis-Waffe | simSource.ts:1135–1165 |
| Ist Waffenfeuer im Entry standardmäßig aktiv? | NEIN — `bindCombatEnabled=false`, `enableBindCombat()` ist Opt-in | simSource.ts:106–111 |
| Öffentliche Hooks je Waffe/Evo? | keine Schuss-Hooks; nur `evolutionsAccepted`/Chest-Events | simSource.ts:520–522, 555–561 |

**Ist-Messung (ableitbar, wie im Brief erlaubt):** `?sim=bind` ohne Combat
feuert keine Waffe → Projektilsatz leer, FxLayer ohne Waffen-Quads,
`spawnWeaponFx`-Aufrufe = 0. Zusätzlich bestätigt durch den K1-Hinweis der
Probe `m11-fx-strichel-probe.mjs` („der ECHTE Spiel-Entry spawnt KEINE
Waffen-Shots“). Konsequenz: Es gibt keinen Waffen-Event; die einzige
beobachtbare Feuer-Quelle ist der Projektilsatz der Bind-Quelle
(Delta-Detektor, Muster SimEventsBridge) + der Combat-Opt-in.

## K2 — Fix in main.ts (Karte #30037)

1. **Combat-Opt-in im Boot:** `if (simBind) enableBindCombat();` vor
   `createSimBindSource()` — ohne Combat feuert keine Waffe, dann gäbe es
   kein echtes Waffenfeuer (K1). Kein src-Edit an simSource (Export nur
   aufgerufen). Mock-Pfad unverändert.
2. **`WeaponShotTracker`** (exportiert, pure): Delta-Detektor über den
   Projektilsatz — ein Slot, der inaktiv→aktiv wechselt, ist ein neuer Schuss
   (Projektile leben ~2 s, kein Slot-Reuse je Frame). Erster Sample =
   Baseline (kein Burst beim Bind). Allokationsfrei (prev-Uint8Array,
   vorallokierte out-Objekte).
3. **Frame-Verdrahtung:** `feedLiveWeaponVfx()` VOR `fx.update(dt, camera)`;
   je neuem Schuss `fx.spawnWeaponFx(weaponVfxPlan(weaponId), pxToM(x),
   pxToM(y), slot + 1)` (Muster zielszene.ts:648–650; Seed-Salt
   deterministisch aus dem Projektilslot). `FX_MULTI_QUAD` bleibt der
   Vertrag von fx.ts (nicht dupliziert).
4. **Flag:** `?fx=0` → 0 Spawns (`FX_WEAPON_ENABLED`). Default an.
5. **Beleg-Hook:** `__lf3d.weaponVfx.{enabled,spawns,skipped,projectiles,
   resetCounters}` für die Probe.

Der Zugriff auf den Projektilsatz ist NUR LESEND über eine strukturelle
Teilmenge (`WeaponProjectileView`); fehlt der Pool (Mock), bleibt der Pfad
aus. Begründung: der Sim-Vertrag exponiert kein Waffen-Event, ein Edit an
simSource.ts/SIM ist laut Brief tabu.

## K3 — Test-Pin (Karte #30038)

`tests/render3d-weapon-vfx-live.test.ts`: Delta-Detektor (Baseline/neu/
Reaktivierung/ohne Events), Determinismus zweier Läufe, echter
Combat-Sim-Pfad ≥ 1 Schuss, Verkabelungs-Wächter (main.ts-Quelltext inkl.
`?fx=0` und Combat-Opt-in).

## K4 — Beleg (Karte #30039)

### Mess-Tabelle (echter Entry, `dist/render3d/index.html?sim=bind&probe=1`)

| Messgröße | Wert | Beleg |
|---|---|---|
| `spawnWeaponFx`-Aufrufe Schuss / 1,6 s (nachher) | **78** (0 skipped) | `~/games/.evidence/m11-render3d-weapon-vfx-live/m11-weapon-vfx-live-nachher.json` |
| `spawnWeaponFx`-Aufrufe Evo-Signatur / 1,6 s | **6–7** (max. 2 gleichzeitig, Cursor je Schuss) | ebd. `measure.evoSpawns` |
| Live-Quads in ≤ 8 m um den Spieler | **49** (Kinds 100+101) | ebd. `measure.near` |
| FX-Atlas | 59/59 geladen, ready, 0 failed | ebd. `measure.near.atlas` |
| Baseline vor K2 | **0** (kein Aufruf in main.ts, Combat aus) | K1-Tabelle, grep main 264ea9b1 |
| Beobachtete Projektile (Waffenfeuer-Quelle) | **107** | ebd. `measure.projectiles` |
| Live-Quads Arten | 100 (Schuss) + 101 (Evo-Signatur) je Sample | ebd. `measure.kindsSeen` |
| Lebende Gegner im Beleg | 401 (Debug-Nachspawn, god-HP) | ebd. `maxEnemiesSeen` |
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig | ebd. |
| JS-Fehler | **0** | ebd. `errors` |
| Shots 960/1280 mit WEAPON-Quad (kind 100) live | **2/2** | ebd. `gates.shotWeaponQuads` |
| Probe-Gates | renderer, warmupEnemies, weaponSpawns, weaponQuads, signatureQuads, evoSpawns, shotWeaponQuads, shotSignatureQuads, projectiles, fxNearPlayer, atlasLoaded, jsErrors, shots — **13/13 PASS** | ebd. `gates` |

Shots (Abnahme): `shots/abnahme/m11-weapon-vfx-live-960-nachher.png`,
`shots/abnahme/m11-weapon-vfx-live-1280-nachher.png`.

### nachher2 — Strichel-Attribution (K4a)

`npx tsx scripts/m11-fx-strichel-probe.mjs --tag nachher2 --out
~/games/.evidence/m11-render3d-weapon-vfx-live/strichel`
→ **PASS** (8/8 Gates), 0 JS-Fehler, Renderer A/B iGPU (RPL-S):
V1 99,8 % Strichel ≤ 12 px · V2 Dicke Median 1 px · V3 Duty Median 0,063
(Max 0,813) · V4 Dichte 0,076 % · V5 FX-Ausdehnung 107–328 px ·
V6 TTL ≤ 1,5 s · V7 Kühl-Chroma min 0,28 · V8 iGPU.
Vorher (Lane m11-render3d-fx-strichel-lesbarkeit): V1 99,9 %, V2 1 px,
V3 0,063, V4 0,08 %, V8 iGPU — **keine Verschlechterung**, die Waffen-VFX
laufen im Filter als eigene, längere Signatur (V5) getrennt von den
Blink-Stricheln.

### Anker-Bugfix (Reviewer/AD-Nachzug)

Erste Live-Fassung spawnmte die FX mit `pxToM(sim.playerX)` — `sim.playerX`
ist aber bereits in METERN (`simSource.syncPlayer`: `view.playerX = pxToM(px)`),
also Doppel-Umrechnung → FX lagen ~80 m neben dem Spieler (Probe-Beleg:
`nearCount=0`, Shots ohne Signatur). Fix: `sim.playerX/Z` direkt als Meter.
Neu: `?combat=0` als Ausstieg für Bestands-Probes (Default an, weil ohne
Waffenfeuer kein Waffen-VFX), Mündung = Spieler + 1 m in Flugrichtung,
Slot-Reuse-Erkennung über Lebenszeit-Sprung, Pool-Wachstum statt Abschneiden.

### art-director-Sichtung (K4c)

Runde 1: **FAIL 2/5** — nur weiße Kapseln, Signaturen im Live-Bild nicht
auffindbar (Folge war der Anker-Bugfix + live Evo-Fächer oben).
Runde 2: **3/5 FAIL** — Anker/Sichtbarkeit repariert, aber alle 6 Signaturen
im 2,6-m-Fächer stapelten sich zur Wasch-Schliere; zusätzlich harte
Sprite-Tile-Kanten (Atlas-Rebake, außerhalb dieser Lane). Hebel: nicht alle 6
parallel, sondern zyklisch genau einen Index je Schuss, wenige gleichzeitig.
Runde 3: umgesetzt (Cursor je Schuss, max. 2 gleichzeitig lebend, Probe
fängt den Peak mit Signatur-Alter <0,15 s). **AD-Urteil R3: PASS 4/5** —
1280: Phönix vollständig gezeichnet (Flügel/Kopf/Flammenrand), verdeckt den
Helden nicht; 960: Frost-Signatur mit Eissplittern, farblich vom warmen
Laternenkreis unterscheidbar; höchstens 2 Signaturen im Peak, kein
Signaturen-Soup. Atlas-Rebake (weiche Gradienten/harte Tile-Kanten) bewusst
nicht abgewertet (außerhalb dieser Lane, Folgebedarf). Optionaler Rest
(nicht blockierend): Frost-Wirbel-Alpha +0,15 oder Signatur-Radius 2,6→2,0 m,
damit der Ring nicht in den warmen Laternenrand ragt.

### K3-Nachweis zur Laufzeit (`?fx=0`)

`dist/render3d/index.html?sim=bind&probe=1&fx=0`, 2 400 Sim-Ticks warmgelaufen:
60 Projektile (echtes Waffenfeuer), aber `weaponVfx.enabled=false` und
**spawns = 0** — das Flag hält (`~/games/.evidence/m11-render3d-weapon-vfx-live/fx0-gate.json`).

### Boot-Gate

`dist/render3d/index.html` ohne Query: unverändert der dokumentierte,
gepinnte Verweigerungs-Pfad (`tests/render3d-mocksim-exit.test.ts`:
„Entry verweigert den Start“), kein neuer Throw durch diese Lane
(`~/games/.evidence/m11-render3d-weapon-vfx-live/boot-gate.json`). Der
Brief-Satz „ohne Query wirft nicht“ steht im Widerspruch zum gepinnten
Vertrag der Vorgänger-Lane (Start nur mit `?sim=bind`/`?mock=1`); hier
bewusst NICHT geändert, als offener Punkt notiert.

## Offene Punkte

- Evo-Signaturen sind jetzt live (Fächer rechts des Spielers, TTL-gegatet):
  Attribution = Bot-Build (6 Evolutionswaffen, simSource.buildWeapons), SSOT
  `WEAPON_VFX_IDS` mit `evolution=true`. Der Spieler-Build (powerupsLayer)
  bleibt im Live-Entry leer (HUD ist Demo) — bewusst dokumentiert.
- FX-Atlas-Rebake (AD-Befund „512-px-Kunst auf 128er-Tiles → Mixel, 3-fach
  gröbere Texel"): NICHT in dieser Lane (fx.ts/weaponsVfx.ts tabu) →
  Folgebedarf in `~/lf-runs/.dispatch/requests.md`.
- Combat-Default im Entry ist ab jetzt AN (`?combat=0` als Ausstieg): andere
  `?sim=bind`-Probes (Dichte/Counts) können driften — im Merge/Lead beachten.
