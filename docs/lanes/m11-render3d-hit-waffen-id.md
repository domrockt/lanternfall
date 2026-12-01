# Lane m11-render3d-hit-waffen-id — Waffen-Kennung im HIT-Event

**Ziel:** Die Sim liefert im `HIT`-Ereignis eine numerisch stabile Waffen-Kennung
mit; der Renderer wählt daraus das vorbereitete Einschlag-Tile + den Tint
(`FX_HIT_IMPACT_BY_WEAPON` / `FX_HIT_TINT_BY_WEAPON`, Lane
`m11-render3d-fx-hit-einschlag`, main `f79110ca7`). Unbekannt/fehlend → bitgleich
heute (Tile 60 `flail-einschlag`, `HIT_COLOR`). Kein Atlas-Umbau, kein Rebake.

Arbeitsstand vor dieser Lane: `SimEvent` = `kind/tick/index/x/y/aux`; die
Tile-/Tint-Tabellen in `src/render3d/fx.ts` sind toter Code, weil das Event
keine Waffe trägt.

---

## K0 VERIFY-FIRST — Belege (kein Probe-Bau)

### Producer-Zeile

- `src/scenes/Run.ts:351` (im `onHit`-Closure des Combat-Kontexts):
  `else this.simEvents.pushHit(this.simTick, enemy.uid, enemy.x, enemy.y, damage);`
  Der Closure-Kopf (`src/scenes/Run.ts:346`) hat `weaponId: string` bereits als
  Parameter: `onHit: (enemy, damage, weaponId, killed) => {…}`.
- `weaponId`-Quelle im Trefferpfad: `src/sim/systems-combat.ts:72`
  (`ProjectileStepParams.weaponId`, v1 `p.weaponId`) — der Wert kommt aus dem
  Projektil-/Direkttreffer-Pfad bis in `onHit`; die Sim hat die Waffe also zur Hand.

### Alle `pushHit`-Aufrufer (grep, Stand Branch-Basis)

| Ort | Art |
|---|---|
| `src/scenes/Run.ts:351` | **einziger Produzent** (v1-Kampf, Ring der Run-Szene) |
| `tests/sim-events.test.ts:50,300` | Vertragstests |
| `tests/render3d-fx-layer.test.ts` (71,87,97,180,192,208,211,216,228,271,306) | FX-Layer-Tests |
| `tests/render3d-fx-cap.test.ts` (62,140,156,157,219) | Cap-Tests |
| `tests/sim-feedback-adapter.test.ts` (53,73) | Adapter-Doppeltest |
| `scripts/m11-render3d-fx-probe.mjs:105`, `m11-fx-strichel-probe.mjs:287`, `m11-fx-cap-probe.mjs:148`, `m11-render3d-fxmain-probe.mjs:158`, `m11-fx-hit-einschlag-probe.mjs:377` | Probe-Skripte (pushen direkt in `__lf3d.fx.ring`) |
| `scripts/m11-sim-nan-quelle-probe.mjs:145` | nur String-Inventar (`"pushHit"`) |

### Bezieht der `?sim=bind`-Pfad HIT aus derselben Quelle?

**Nein — heute gar nicht.** Belege:

- `src/render3d/main.ts:1114-1118`: der FX-Ring der Bind-Quelle hängt an
  `SimEventsBridge`; Kommentar: „Die Brücke emittiert heute nur SPAWN/DEATH —
  HIT/CHEST/BOSS/LEVEL_UP entstehen erst mit den Sim-Systemen".
- `src/render3d/simEventsBridge.ts:149,158`: nur `pushSpawn`/`pushDeath`.
- `src/render3d/simSource.ts`: kein `pushHit` (grep leer) — die Bind-Sim
  (`hitEnemyDirect`, ~Z. 1486) pusht keine HIT-Events.
- `src/scenes/sim-event-adapter.ts:163`: der Run-Ring (mit den echten HITs aus
  `Run.ts:351`) geht in `SimFeedbackRenderer` → `onEnemyHit` spielt nur `"hit"`
  Audio (Z. 92); er erreicht die `FxLayer` des v2-Entry **nicht**.

**Folge für diese Lane:** Der Fix liefert Feld + Producer + Renderer-Auswahl;
der HIT-Zweig der `FxLayer` wird im echten Rendepfad weiterhin über
`__lf3d.fx.ring` (Debug-Hook, dieselbe Ring-Instanz, die `fx.update` drainiert)
belegt. Ein **Live-HIT-Produzent im `?sim=bind`-Pfad** (SimKampf →
`fxRing`) ist ein eigener Anschluss in `simSource.ts`/`simEventsBridge.ts` —
fremde Dateien, hier nur als offener Punkt notiert. Die Karten-Zusage dieser
Lane (Event trägt Waffe, Renderer wählt Tile/Tint, Default bitgleich) ist davon
unabhängig und wird per Ring-Push in der echten Instanz gemessen.

### Probe-Edit-Limit

K0 = 0 Probe-Edits (nur grep/read). Probe-Skript entsteht in K1.

---

## K1 VORHER — Canvas-Readback, 2 Waffen

Skript: `scripts/m11-hit-waffen-id-probe.mjs` (ein Skript für vorher UND nachher,
gleiche Gates). Beleg: `~/games/.evidence/m11-render3d-hit-waffen-id/vorher.json`
(+ Readback-PNGs `off-*`/`hit-*`/`both-vorher.png` daneben),
AD-Bild: `shots/abnahme/m11-hit-waffen-id-1280x720-vorher.png`.

Aufbau: `dist/render3d/index.html?sim=bind&probe=1&res=host&combat=0`, fester Seed
(90210) + 120 feste `stepTick()`-Schritte, Spieler steht (`combat=0`), HITs
werden über `__lf3d.fx.ring.pushHit(..., weaponId)` in DENSELBEN Ring gepusht,
den `FxLayer.update` drainiert; `spriteTile` aus `__lf3d.weaponVfx.quads()`
(kind 2), Pixel aus Canvas-Readback (`?probe=1`, kein Playwright-Screenshot).

| Waffe | Kennung | spriteTiles | erwartet (vorher) | hitPixels (2 Frames) | meanRGB ROI | G1/G2/G3 |
|---|---|---|---|---|---|---|
| flail | 2 | [60] | 60 | 3144 / 4692 | 111.0, 91.7, 47.0 | true/true/true |
| frost | 3 | [60] | 60 | 2393 / 2414 | 135.5, 110.9, 55.2 | true/true/true |

Gemeinschaftsbild (beide gleichzeitig): 4 HIT-Slots, `spriteTiles=[60,60,60,60]`,
0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.
**Vorher-Urteil PASS** (Gate-Definition: beide Waffen dasselbe Default-Tile 60).

Anmerkung Messmethodik: die mittlere ROI-Farbe schwankt zwischen den Läufen
(Post-Exposure reagiert auf die additive Fläche, mehrere Treffer je Frame
überlappen) — **das Tile/der Slot ist die harte Zahl**, die Pixel dienen der
AD-Sicht. Gate für nachher: flail 60, frost 61, beide im Gemeinschaftsframe
verschieden.

---

## K4 NACHHER — gleiche Probe, gleiche Gates

Beleg: `~/games/.evidence/m11-render3d-hit-waffen-id/nachher.json`,
AD-Bild: `shots/abnahme/m11-hit-waffen-id-1280x720-nachher.png`.
Gemeinschaftsbild jetzt mit **2,2 m + 4,6 m** Abstand (die erste Fassung mit
2,7/3,4 m ließ beide Einschläge additiv zu einer Weißfläche verschmelzen — der
Renderer war korrekt, die Bildkomposition nicht; Messaufbau enger, nicht Code).

| Waffe | Kennung | spriteTiles | erwartet (nachher) | hitPixels | Kernfarbe (hellste 25 %, RGB) |
|---|---|---|---|---|---|
| flail | 2 | [60] | 60 | 2425 / 4238 | 199.9, 166.9, 57.3 (warm) |
| frost | 3 | [61] | 61 | 2292 / 2130 | 166.5, 163.4, 96.9 (kühl/blass) |

Gemeinschaftsbild: 4 HIT-Slots, `spriteTiles=[60,61,60,61]` (beide Tiles im
selben Frame), 0 JS-Fehler, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics
(RPL-S), OpenGL ES 3.2)` — **Nachher-Urteil PASS** (G1–G6 alle true).

Vorher/Nachher in einem Satz: `flail+frost` → vorher **beide Tile 60**
(identisch), nachher **60 vs 61** plus eigener Tint; Default-Pfad (HIT ohne
Kennung) pinnt weiter Tile 60.

### AD-Sichturteil (Kriterium C „zwei Waffen im selben Bild unterscheidbar")

**4,0 / 5 — PASS** (art-director, Sichtprüfung beider Frames + Einzel-Readbacks
bei 4–5× nearest):

1. Farbe trennt klar: Flail warmes Amber/Gold, Frost Eisblau/Weiß; beide
   ~110–125 px, vergleichbares Gewicht, keiner verschwindet im anderen.
2. Form trennt sekundär (Frost: wenige lange Kristallklingen; Flail: viele
   kurze Strahlen), die Grundsilhouette bleibt bei beiden radialsymmetrisch —
   die Unterscheidung hängt zu ~80 % am Farbton.
3. Schwäche: Flail-Strahlen sind weichgezeichnet (bilinear) und verlieren auf
   orange ausgeleuchtetem Boden Kontrast; Frost im Laternenpool nicht geprüft.
4. Chaos-Lesbarkeit bejaht (Frost auffälliger, Flail als „warm" erkennbar).

Für 4,5+ wären härtere, gestufte Flail-Strahlen + eine asymmetrische
Flail-Silhouette nötig → offener Politur-Punkt, kein Blocker dieser Lane
(Tile/Tint-Vertrag erfüllt).

---

## Umsetzung (K2) — was genau geändert wurde

| Datei | Änderung |
|---|---|
| `src/sim/events.ts` | `SIM_WEAPON_ID` (Vertragswerte, NONE=-1), `SIM_WEAPON_ID_BY_ID`, `simWeaponIdOf()`; `SimEvent.weaponId`; Slot-Vorbefüllung mit NONE; `write()`/`pushHit()` mit optionalem 6. Argument (Default NONE). Keine Allokation: Record-Lookup + Slot-Schreibzugriff. |
| `src/scenes/Run.ts` | Producer: `pushHit(..., damage, simWeaponIdOf(weaponId))` — die Waffe lag im `onHit`-Closure bereits vor. |
| `src/render3d/fx.ts` | `FX_HIT_IMPACT_TILE_BY_SIM_WEAPON` / `FX_HIT_TINT_BY_SIM_WEAPON` EINMAL im Modul-Init aus der String-SSOT (`SIM_WEAPON_ID_BY_ID` × vorhandene Tabellen) abgeleitet; `fxHitImpactTileForSimWeapon` / `fxHitTintForSimWeapon`; HIT-Zweig nutzt sie mit `?? Default`. |

**Vertragsdetail:** `SimEvent.weaponId` ist im Interface OPTIONAL. Grund: zwei
Fremd-Stellen bauen `SimEvent`-Literale ohne das Feld
(`src/render3d/simSource.ts:1748`, `tests/simsource-levelup.test.ts:207`) — beide
sind per Claim-Grenze tabu. Der Ring befüllt das Feld IMMER (NONE); fehlt es an
einem Literal, lesen die Renderer `?? NONE` — identisches Verhalten zu -1.
Kein Feld-Umbau an fremden Dateien, kein TS-Fehler.

## Tile-Mapping (Ist nach K2)

| Basiswaffe | `SIM_WEAPON_ID` | Einschlag-Tile | Atlas-Basis | Tint |
|---|---|---|---|---|
| ember | 1 | 59 | `ember-einschlag-f0` | Palette 18 (flame) |
| flail | 2 | 60 | `flail-einschlag-f0` | `HIT_COLOR` (19 flameBright) |
| frost | 3 | 61 | `frost-einschlag-f0` | Palette 9 (paleMist) |
| thorn | 4 | 62 | `thorn-einschlag-f0` | Palette 31 (marshLight) |
| storm | 5 | 63 | `storm-einschlag-f0` | Palette 11 (boneLight) |
| lantern | 6 | 60 (Default) | `flail-einschlag-f0` | `HIT_COLOR` |
| Evolutionswaffen (`phoenix`, `eternal_winter`, `thorn_storm`, `wrath_pendulum`) | -1 | 60 (Default) | `flail-einschlag-f0` | `HIT_COLOR` |
| unbekannt/leer/fehlend | -1 | 60 (Default) | `flail-einschlag-f0` | `HIT_COLOR` |

## Abnahme (K5)

| Kriterium | Beleg |
|---|---|
| `npm run build` rc=0 | letzter Lauf vor dem K5-Commit (tsc + vite) |
| gezielte Suiten grün | `tests/sim-events.test.ts` (36), `tests/render3d-fx-hit-einschlag.test.ts`, `tests/render3d-fx-sprites-bind.test.ts` — zusammen 63; zusätzlich `render3d-fx-layer`, `render3d-fx-cap`, `sim-feedback-adapter`, `simsource-levelup` (49) grün |
| volle Suite | `npm test` 539 Dateien / **5707 Tests grün** |
| kein Rückfall des Default-Pfads | bestehende Pins „HIT ohne Kennung → Tile 60“ unverändert grün; neue Tests `(d)`/`(d2)` |
| Vorher/Nachher | `.evidence/.../vorher.json` (beide 60) vs. `nachher.json` (60/61), gemeinsamer Frame `[60,61,60,61]` |
| 0 JS-Fehler, valider Renderer | beide Läufe `jsErrors=0`, `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |
| AD | 4,0/5 PASS (Kriterium C) |

Karten: #32840 K0, #32841 K1, #32842 K2, #32843 K3, #32844 K4, #32845 K5.

## Offene Punkte

1. **Live-HIT im `?sim=bind`-Pfad:** Die Bind-Quelle (`src/render3d/simSource.ts`)
   emittiert weiterhin keine HIT-Events (`SimEventsBridge` nur SPAWN/DEATH) —
   der Waffen-Tile-Pfad ist dort erst sichtbar, wenn der SimKampf HITs mit
   `SIM_WEAPON_ID` in den FX-Ring pusht. Eigene Karte (fremde Dateien).
2. **Evolutions-Einschläge:** 8×8-Atlas ist mit 64/64 voll; ein 8×10-Atlas
   (~6,5 MB VRAM) wäre eine eigene Karte (Android-Budget).
3. **Neue Waffe in `WEAPON_IDS`:** dann `SIM_WEAPON_ID` + `SIM_WEAPON_ID_BY_ID`
   erweitern (Test `(a2)` pinnt die Tabelle, damit die Lücke auffällt).
4. **Producer-Test ist ein Quelltext-Vertrag** (`(b)`): `Run.onHit` ist private
   Phaser-Closure; instanziiert wird die Szene in keinem Unit-Test. Gepinnt ist
   die EINZIGE Produktions-Push-Stelle + das 6. Argument.
