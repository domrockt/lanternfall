# Lane m11-render3d-entry-spielerkampf

**Ziel (Dom):** Der 3D-Entry ("Lanternfall 3D", APK-Verknüpfung) startet mit dem
Guard-Bot der Bind-Quelle — 6 Evo-Grundwaffen auf L8 + Passiv-Mods L5. Tier-0
stirbt mit einem Treffer, meist bevor es ins Bild kommt: „der Test-Charakter
tötet die Gegner zu schnell, er sieht kaum Gegner".

**Soll:** Der 3D-Entry startet mit einem **Spieler-Build** (Startwaffe des
sichtbaren Helden Kael auf L1, Level-ups über die bestehende Grant-Kette,
v1-HP-Skalierung inkl. Elite ×3). Der Guard-Bot bleibt **bitgleich**, aber nur
noch auf ausdrückliche Anforderung (`?combat=bot` / `{combat:true}` /
`{combat:"bot"}` / `enableBindCombat()` ohne Argument).

**Nicht Ziel:** Phaser-Balance, Helligkeit, Spieler-Input im 3D-Entry,
Touch-Pick im Level-up-Panel, Spieler-Schaden/Tod (existiert im 3D-Pfad nicht).

## Ursache (belegt, nicht neu diagnostiziert)

`src/render3d/main.ts` (Stand main 15397526, Zeile 1958 → nach
sicht-framing-Merge 2027):

```ts
if (simBind && q.get("combat") !== "0") enableBindCombat();
```

Seit Commit `29295821` (Lane m11-render3d-weapon-vfx-live) ist der Bot damit
der **Default** des Entries; Ausstieg nur über `?combat=0`. Der Bot feuert
6 Evolutionswaffen (L8) mit Passiv-Mods auf L5 (`simSource.ts`
`buildWeapons`/`COMBAT_MODS`) gegen Gegner mit **ungeskalierter** Def-HP
(`spawnAt`: `hp: def.hp`).

## K1 — VORHER-Messung (Probe, kein Spielcode)

`scripts/m11-entry-spielerkampf-probe.mjs` — headless **ohne WebGL**
(direkt `createSimBindSource`, Tick für Tick, Seeds 101/202/404, 0:00–2:00).
Beleg: `~/games/.evidence/m11-render3d-entry-spielerkampf/vorher.json`.

Messmethode:

- Zugriff auf `entities`/`px`/`py` per Cast (TS-privat, Muster
  `tests/render3d-simsource-elite.test.ts`).
- Recycling markiert: `removeAt` im Probe per Monkeypatch gewrappt — entfernte
  uids gelten als „recycelt" und zählen **nicht** als Kill.
- Kill = uid verschwindet ohne `removeAt`. `trefferBisTod` = Anzahl beobachteter
  Ticks mit hp-Abnahme **+ 1** (der tödliche Tick ist wegen der Kompaktierung in
  `stepCombat` 3a nicht beobachtbar). Nie beobachtete uids zählen nicht.
- Tier-0 = `ENEMY_LIST[defIndex].tier === 0`.
- `lebendeImBild` = lebende Gegner mit |x−px| ≤ 320 und |y−py| ≤ 180
  (`GAME_WIDTH/2`, `GAME_HEIGHT/2`), 1-s-Samples, Mittel 0:30–2:00.
- Bot-Lauf `V` = `{combat:true}` (heutiger Entry-Default), `0` = `{combat:false}`.

### Vorher (3 Seeds gepoolt)

| Lauf | Waffen | trefferBisTod Tier-0 0:00–1:00 | 1:00–2:00 | TTK Median ab Spawn | lebendeImBild Ø (0:30–2:00) | bei 1:00 | bei 2:00 | Kills/min | Kills außerhalb Bild |
|---|---|---|---|---|---|---|---|---|---|
| **V** `{combat:true}` (Bot) | 6 | **1,00** | **1,00** | **0,89 s** | **0,03** | 0 / 0 / 0 | 0 / 0 / 0 | 22,7 | 78,7 % |
| **0** combat aus | 0 | – | – | – | **19,65** | 19/15/17 | 31/27/38 | 0 | – |

Je Seed (V): trefferBisTod 1,00/1,00/1,00; TTK 0,883/0,900/0,883 s;
lebendeImBild 0,033/0,044/0,022; Kills 45/45/46 (alle Tier-0).

**Lesart:** Der Bot one-shottet jeden Tier-0-Gegner (1,00 Treffer; der
flail-L1-Abgleich läge bei 1,31–1,46). Ein Gegner lebt 0,89 s ab Spawn, und
weil der Spawnring 380 px weit ist, stirbt der Großteil (78,7 %) **außerhalb**
des Bildes. Auf dem Schirm stehen im Schnitt **0,03** Gegner (bei 1:00 und
2:00 exakt 0) — Doms Befund in Zahlen.

## K2 — Spielermodus in der Bind-Quelle (`src/render3d/simSource.ts`)

Commit `24e7c356` (#31063):

- `export type BindCombatMode = "bot" | "player"`; globaler Schalter
  `bindCombatMode: BindCombatMode | null` (Default `null` = aus).
- `enableBindCombat(mode: BindCombatMode = "bot")` — **ohne Argument bleibt der
  Bot** (Guard/Tests/Probes bitgleich). Der Text `export function
  enableBindCombat` bleibt (Pin runsource :40).
- ctor/`createSimBindSource`: `opts.combat: boolean | BindCombatMode`
  (`true` == `"bot"`, `false` == aus, ohne Opts gilt der globale Modus).
- Feld `combatActive: boolean` bleibt (perf-endgame-burst-probe schreibt es per
  JS); neu `readonly combatMode: BindCombatMode | null`.
- `export const BIND_PLAYER_CHARACTER = "kael"` (= `HERO_IDS[0]`, der im Entry
  sichtbare Held; simSource bleibt three-frei, importiert `hero.ts` NICHT).
- `export function playerStartBuild()` +
  `SimBindSource.playerStartBuild()`: `{ weapons: addWeaponSlot([],
  CHARACTERS[BIND_PLAYER_CHARACTER].startWeapon, 1), passives: [] }` — Parität
  `src/systems/LevelUpSystem.ts:21-23`; neue Kopie je Aufruf.
- Effektiver Build = `chestRewardTarget?.getBuild()` (falls ≥ 1 Waffe), sonst
  eigener Build. Waffenliste wird **nur in `"player"`** abgeleitet, sobald sich
  die Build-Referenz ändert (Builds sind immutable): je Slot
  `weaponLevel(weaponDef(id), level)`, Schaden/Abklingzeit/Radius über
  `aggregateMods([CHARACTERS.kael.mods, ...Passiv-Mods])` +
  effectiveDamage/Cooldown/Radius (Parität `src/scenes/Run.ts:1708-1712`).
  `weaponId` des Projektils = `EVOLUTIONS.find(e => e.id === id)?.baseWeapon ??
  id`. Feuertimer je Slot-Id werden übernommen (kein Sofortschuss durch
  Rebuild). `pickupRadiusPx` = `effectivePickupRadius(20, agg)`.
  COMBAT_MODS werden in `"player"` NICHT angewandt.
- Level-ups: `grantXp` bleibt (applyXp, `pendingLevelUps = 0`, ein LEVEL_UP je
  Stufe). NUR in `"player"` UND ohne registriertes `chestRewardTarget` wendet
  die Quelle je Stufe `applyOneLevelUp(build, 1, levelUpRng)` an — mit Ziel
  granted im Entry `powerupsLayer.consumeLevelUp` (kein Doppel-Grant).
  `levelUpRng = new SeededRng((seed ^ BIND_LEVELUP_RNG_SALT) >>> 0)`,
  `BIND_LEVELUP_RNG_SALT = 0x5f3a2c11`, nie `combatRng`/Wellen-RNG.
- K2b Spawn-HP **nur `"player"`**: `elapsed = tick * SIM_TICK_STEP`,
  `tier = min(4, floor(waveForMinute(elapsed/60).minute/5))`,
  `hp = round(def.hp * enemyHpScale(elapsed, tier) * (elite ? 3 : 1))`
  (Parität Spawner.ts:169/481-484/505/512-514 + EnemyPool.ts:189).
  Boss-HP sowie `"bot"`/aus bleiben bitgleich.
- K2c `main.ts`: Entry-Zeile wurde

  ```ts
  if (simBind && q.get("combat") !== "0") enableBindCombat(q.get("combat") === "bot" ? "bot" : "player");
  ```

  (`createRenderer(simBind ? { simSource: createSimBindSource() } : {})` bleibt
  wörtlich). Direkt VOR der `chestRewardTarget`-Registrierung:
  `if (bindSource.combatMode === "player") powerupsLayer.build = bindSource.playerStartBuild();`
  (ohne Seeding startete Panel/Build leer). Neu:
  `liveEvoSignatureIdsFor(mode, accepted)` — `"bot"` → alle sechs Signaturen,
  sonst nur angenommene Evolutionen (Reihenfolge wie
  `LIVE_EVO_SIGNATURE_IDS`); `maybeSpawnLiveEvoSignature` nutzt sie mit
  `bindSource.evolutionsAccepted` (leere Liste → kein Fächer).

### K4-Befund (Spielcode-Fix, im Rahmen dieser Lane)

Die Nachher-Messung deckte einen **XP-Buchhaltungsfehler** in `stepCombat` auf:
der wiederverwendete Sammel-Scratch (`gemCollects`) wird von
`GemDirectorSoA.step` nur bis `n` überschrieben, seine **Länge** bleibt aber der
historische Höchststand. `for (i < res.collects.length)` schrieb deshalb den
letzten Sammelwert **jeden Tick** erneut gut. Messung (Seed 101, `"player"`,
Diagnose-Lauf): 5 echte Sammlungen / 10 XP real gegen **5546 Grants / 11 122 XP**
— der Spieler-Build sprang in 30 s auf Level 9 (flail L3, ember L5, frost L1)
und one-shottete wieder alles (trefferBisTod 1,05; G1 gerissen). Fix:
`this.gemCollects.length = 0;` vor dem Gem-Schritt (+ Regressionstest in
`tests/render3d-entry-spielerkampf.test.ts`). Der Bot bleibt im Kampfverhalten
bitgleich (Waffen/Schaden/Kills unabhängig von XP); nur seine
Level-/LEVEL_UP-Zahlen werden realistisch (vorher ebenfalls inflationiert).

## K2d — Bot-Aufrufer + Pin-Umstellung (Commit `d19a40bf`, #31064)

- `scripts/m11-v2-fullrun-guard.mjs` Z. 225/426 und
  `scripts/m11-weapon-vfx-live-probe.mjs` Z. 106/45/4 hängen `&combat=bot` an
  (sonst würde `main.ts` den Modul-Patch des Guards mit `"player"` überschreiben).
- `tests/render3d-weapon-vfx-live.test.ts:209-212` pinnt die **neue** Zeile.
  Das ist die einzige erlaubte Pin-Änderung: der alte Pin wächterte wörtlich
  `enableBindCombat();` — also genau den Bot-Default, den Dom als Fehler meldet.
  Vertrag gesetzt von Lane m11-render3d-weapon-vfx-live, neues Soll =
  Spieler-Default (Begründung steht im Testkopf).
- Gegenprobe (eigene Belege, alte JSONs unangetastet):
  - `m11-weapon-vfx-live-combat-bot.json`: **13/13 Gates true, pass true**.
  - `guard-combat-bot.json`: bossesDefeated **6**, chestsDropped **6**,
    resultReason **"dawn"**, jsErrors **[]**, **7/7 Gates ok**,
    Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))` (kein SwiftShader),
    heapDelta −2,7 %.

## K3 — Test-Pin (`tests/render3d-entry-spielerkampf.test.ts`, Commit `75ab6261`)

11 Tests: Startbuild (1 Waffe flail 19 / 1,10 s / 56 px, keine COMBAT_MODS,
`playerStartBuild()`-Kopie), `HERO_IDS[0] === BIND_PLAYER_CHARACTER`,
`{combat:true}` ≡ `{combat:"bot"}` nach 600 Ticks (Gegnerzahl, uid-Folge,
aktive Projektile, Boss-Zähler), Spawn-HP == Spawner-Formel bis 6:00 inkl.
Elite ×3 + Tier-Wechsel (Spawn-HP direkt am `spawnAt` abgegriffen, kein
Same-Tick-Treffer-Flake) + Boss-HP unskaliert, Level-up-Grant ohne Ziel
(== `applyOneLevelUp` mit eigenem Salt) bzw. ohne Doppel-Grant mit Ziel,
kein RNG-Zug bei Bot/aus, `liveEvoSignatureIdsFor`, Entry-Rohtext (Zeile +
Seeding **vor** `chestRewardTarget = {`), und als **letzter** Test:
`enableBindCombat()` ohne Argument → `combatMode === "bot"`.

## K4 — NACHHER-Messung + Abnahme

Gates **vor** der Messung festgeschrieben (Briefing), Beleg
`~/games/.evidence/m11-render3d-entry-spielerkampf/nachher.json`
(identische Seeds/Methode wie K1, zusätzlich Lauf `N` = `{combat:"player"}`).

### Nachher (3 Seeds gepoolt)

| Lauf | Waffen (Start) | trefferBisTod 0:00–1:00 | 1:00–2:00 | TTK Median | lebendeImBild Ø | bei 1:00 | bei 2:00 | Kills/min | außerhalb Bild |
|---|---|---|---|---|---|---|---|---|---|
| V Bot | 6 | 1,00 | 1,00 | 0,89 s | 0,03 | 0/0/0 | 0/0/0 | 22,7 | 78,7 % |
| 0 aus | 0 | – | – | – | 19,65 | 19/15/17 | 31/27/38 | 0 | – |
| **N `{combat:"player"}`** | **1** | **1,23** | **1,57** | **1,58 s** | **0,15** | 0/1/0 | 0/0/0 | 23,8 | 70,6 % |

Je Seed (N): trefferBisTod 1,551 / 1,696 / 1,229; TTK 1,283 / 2,192 / 1,275 s;
lebendeImBild 0,132 / 0,165 / 0,143; Kills 49 / 46 / 48.

### Gates

| Gate | Soll | Ist | Urteil |
|---|---|---|---|
| **G1** trefferBisTod Tier-0 `N`, 0:00–1:00 gepoolt | in [1,10; 2,00] | **1,234** (Pooling: 28+27+24 / 64 Kills) | **PASS** |
| **G2** TTK-Median Tier-0 `N` ≥ 1,2 × `V` | ≥ 1,067 s | **1,583 s** (1,78 ×) | **PASS** |
| **G3** lebendeImBild Ø `N` > `V` (strikt) | > 0,033 | **0,147** (4,4 ×) | **PASS** |
| **G4** Bestandstests grün | alle | `npm test`: **519 Dateien / 5468 Tests grün**, tsc rc=0 | **PASS** |

G4 explizit: elite-GOLDEN (Seed 90210, combat aus) bitgleich, runsource
`combat:true`=Bot, levelup-/clamp-/humanoid-spawn-/main-bind-/chest-reward-Pins,
weapon-vfx-live 16/16.

### Echter Entry (dist, 1280×720, iGPU Mesa Intel RPL-S, kein SwiftShader)

Beleg `~/games/.evidence/m11-render3d-entry-spielerkampf/entry-abnahme.json`.

| Variante | combatMode | Waffen | heroId | JS-Fehler |
|---|---|---|---|---|
| `?sim=bind` (Default) | **player** | **1** (`flail:flail`, 19 / 1,10 / 56) | **kael** | 0 |
| `?sim=bind&combat=bot` | bot | 6 (phoenix … soul_beacon) | kael | 0 |
| `?sim=bind&combat=0` | null (`combatActive` false) | 0 | kael | 0 |

- Boot-Waffenliste Default = **1** Eintrag `flail` (nicht 6) — K2c-Seeding wirkt.
- Bei 1:00: Level 1, flail L1 (19 / 1,10 / 56). Bei 3:00: Level 7, flail L3 +
  ember L1 — Level-ups laufen über die echte Grant-Kette (vor dem XP-Fix:
  Level 31 / 3 Waffen in 2 min).
- `__lf3d.heroId` liegt **nicht** unter `__lf3d.heroId`, sondern im
  `kamera`-Objekt: `__lf3d.kamera.heroId()` → **`"kael"`** (Befund zur
  Briefing-Zeile; `main.ts` gruppiert den Hero-Probe-Hook unter `kamera`).
- Shots: `shots/abnahme/m11-entry-spielerkampf-default-1m.png`,
  `-default-3m.png`, `-bot-1m.png` (Vorher-Pose), `-ohne-kills-1m.png`
  (Referenz Spawn-Seite). Aufnahme: Sim per `stepTick` auf 1:00/3:00
  vorspulen, Level-up-Panel über den Debug-Hook `levelup.pick(0)` schließen
  (sonst stand 20 s lang das Panel im Bild), 2 Frames rendern.

### art-director-Abnahme: **2/5 — FAIL**

Kriterien-Urteil des AD gegen `~/games/coding-brain/Wissen/zielbild/ZIELBILD.png`:

| # | Kriterium | Urteil | Beleg |
|---|---|---|---|
| 1 | Gegner erreichen das Bild und stehen sichtbar bis zum Treffer | **FAIL** | default-1m/3m: **0 lesbare Gegner** (Messung 0,15 bzw. 0 im Bild); im Referenz-Shot kommen sie an, sind aber als Platten/Strich-Silhouetten unlesbar |
| 2 | Kein Waffen-Effekt-Teppich | PASS (trivial) | kein Effektteppich — aber auch kein sichtbarer Effekt (Bot zeigt bei 1:00 nichts im Bild) |
| 3 | Keine Evo-Fächer ohne Evolution | PASS | keine Evo-Signatur im Bild |

Der AD nennt als **Hauptursache außerhalb dieser Lane**: Kamera/Sichtfeld
(Held 21 % statt 8–10 % Bildhöhe → Gegner bleiben draußen), Spawn-Ring
(70,6 % Kills offscreen), Licht/Props. Innerhalb der Lane bemängelt er
Nah-Distanz-Gegner-Billboards (Platten/Atlasränder), den 1-px-hellblauen
Rim statt dunkler Kontur und ein Boden-Punktraster im Lichtkreis — alles
Rendering-Themen anderer Claims, hier nicht angefasst.

**Ehrliche Einordnung:** Der Lane-Kern (Spieler-Build statt Bot, Gates
G1–G3/G4) ist erfüllt; das **DOM-Ziel „er sieht Gegner" ist es noch nicht**.
Mit 0,15 Gegnern im Bild statt 0,03 ist der Effekt messbar, aber visuell noch
nicht ausreichend. Die verbleibende Ursache ist strukturell (siehe K5).

## K5 — Offene Punkte / Folgebedarf

1. **Waffenmodell des Bind-Pfads (Hauptursache für „kaum Gegner"):**
   Die Bind-Quelle behandelt JEDE Waffe als Homing-Projektil mit
   `radius` als Trefferradius. Der v1-Kettenflegel ist ein Nahkampf-Halbkreis
   (Radius 56 um den Spieler), im Bind-Pfad wird daraus ein Geschoss mit
   56 px Trefferradius und 440 px Reichweite (2 s × 220 px/s) — es tötet am
   380-px-Spawnring, also **außerhalb** des Bildes. Das erklärt die 70,6 %
   Offscreen-Kills trotz korrektem L1-Build. Fix gehört in eine eigene Lane
   (Waffenverhalten je Waffe im Bind-Pfad: flail/frost als Nahkampf/Puls) —
   **kein** Tuning in dieser Lane.
2. **Spawn-Ring vs. Sichtfeld:** `SPAWN_RING_RADIUS_PX = 380` ist größer als
   die halbe Bilddiagonale (367 px @640×360) — Gegner materialisieren
   grundsätzlich knapp außerhalb. v1 nutzt `spawnRingRadius(cam.width,
   cam.height)+4`, also denselben Rand, aber dort erreichen die Waffen ihn
   nicht. Frage an Dom (requests.md a): Frühphasen-Dichte.
3. **Spieler-Input fehlt** im 3D-Entry (`simSource.ts` Bot-Kreisbahn, kein
   Input) — der Held läuft autonom, Kills/Level-ups laufen automatisch.
4. **Touch-Pick im Level-up-Panel:** ohne Eingabe schließt das Panel erst nach
   `LEVELUP_PANEL_TIMEOUT_S = 20` s (`hud.ts:971`) und verdeckt in dieser Zeit
   das Bild (im 3:00-Shot einmal erwischt). Die Offerte wird derweil schon
   automatisch angewandt (`consumeLevelUp` = offers[0]).
5. **`scripts/m11-perf-endgame-burst-probe.mjs`** braucht `&combat=0`: sie
   setzt `combatActive = true` + `buildWeapons()` per JS; nach dieser Lane
   misst jeder `?sim=bind`-Lauf ohne Flag den Spieler-Build, und ihr
   `__lfEnableCombat`-Pfad braucht `combatMode === null`.
6. **~90 Skripte mit `?sim=bind`** messen ab diesem Merge den **Spieler-Build**;
   vom 2026-12-01 04:46Z bis hierher maßen sie den Bot. Alte Belege/JSONs aus
   diesem Fenster sind entsprechend einzuordnen.
7. **Rest-Parität Bind ↔ v1:** `enemySpeedScale` fehlt im Bind-Spawn,
   `xpPct` des Charakters wirkt nicht auf `grantXp` (Kael hat −25 %),
   `BIND_PLAYER_CHARACTER` folgt nicht `setHero()` (Mira-Wechsel).
8. **AD-Befunde außerhalb der Lane:** Kamera-/Sichtfeld-Zoom, Nah-Distanz-
   Billboard-Platten, Gegner-Rim (hellblau statt dunkle Kontur),
   Boden-Punktraster im Lichtkreis, Riesenpilz-Prop oben rechts.

## Belege (Übersicht)

| Datei | Inhalt |
|---|---|
| `~/games/.evidence/m11-render3d-entry-spielerkampf/vorher.json` | K1: V/0, 3 Seeds, 0:00–2:00 |
| `~/games/.evidence/m11-render3d-entry-spielerkampf/nachher.json` | K4: V/0/N, gleiche Methode |
| `~/games/.evidence/m11-render3d-entry-spielerkampf/entry-abnahme.json` | echter Entry: combatMode/Waffen/heroId/JS-Fehler |
| `~/games/.evidence/m11-render3d-entry-spielerkampf/m11-weapon-vfx-live-combat-bot.json` | K2d-Gegenprobe vfx-live (13/13, pass) |
| `~/games/.evidence/m11-render3d-entry-spielerkampf/guard-combat-bot.json` | K2d-Gegenprobe Guard (6/6, dawn, 7/7) |
| `shots/abnahme/m11-entry-spielerkampf-*.png` | 4 Sicht-Belege (Default 1:00/3:00, Bot 1:00, ohne Kills 1:00) |
