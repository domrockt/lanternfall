# Lane m11-render3d-bind-parietaet-skalierung

Branch `m11-render3d-bind-parietaet-skalierung` · Worktree
`/home/ai/games/lf-lanes/m11-render3d-bind-parietaet-skalierung` · Karten #33077–#33083.

## Ziel

Der 3D-Entry-Spielmodus (`?sim=bind`, `combatMode "player"`) soll an drei belegten
Stellen **wie die v1-/Run-SSOT** rechnen (gleiche Formel, gleiche Quelle) statt mit
konstanten Rohwerten:

| # | Lücke | Ist (vorher) | Soll (SSOT) |
|---|---|---|---|
| 1 | Gegner-Tempo | `speed = def.speed` (simSource `.spawnAt`) | `def.speed * enemySpeedScale(elapsed)` (`src/systems/Spawner.ts:459`, `src/logic/scaling.ts:34`) |
| 2 | Charakter-XP | `applyXp(xpState, amount)` | `Math.max(0, amount * (1 + xpPct/100))` (`src/scenes/Run.ts:1646`), xpPct aus `CHARACTERS[id].mods` |
| 3 | Charakterwechsel | Konstante `BIND_PLAYER_CHARACTER = "kael"` (`simSource.ts:159`) | Instanzfeld + `setPlayerCharacter(id)` (Start-Build/Mods neu) |

## Ergebnis

Alle drei Lücken sind geschlossen (K1–K3), der Erhalt ist grün (K4), die Probe
meldet `PASS true` (K5). Offen ist nur der `main.ts`-Anschluss — in diesem Job
TABU, exakter Diff-Vorschlag unten.

| Karte | Inhalt | Commit |
|---|---|---|
| #33077 K0 | Baseline (vor Fix) | `ae2a37955` |
| #33078 K1 | Gegner-Tempo via `enemySpeedScale` | `78c6d7fba` |
| #33079 K2 | XP-Mod `xpPct` | `a7135f791` |
| #33080 K3 | `setPlayerCharacter` | `f531fa215` |
| #33081 K4 | Erhalt + Vertragskorrektur | `a4e77ed46` |
| #33082 K5 | Probe + Screenshot | `1c3f89ef0` |
| #33083 K6 | Doku + `.lane-done` | Doku-Abschluss |

## K0 — Verify first: Vorher-Beleg (committet VOR dem Fix)

Probe: `node scripts/m11-bind-parietaet-probe.mjs --tag baseline` (Seed 90210,
Grenzen vorab fixiert: 0,1 % Speed-Toleranz, XP-Ratio 0,75 ± 0,001, 0 JS-Fehler).
Beleg-JSON: `~/games/.evidence/m11-render3d-bind-parietaet-skalierung/probe-baseline.json`.

**(a) Gegner-Tempo** — regulärer Ring-Spawn (Slime, `def.speed = 24 px/s`) nach
echten Sim-Ticks, `debugSpawnSpeed`:

| t (s) | Ist px/s | SSOT px/s | Delta |
|---|---|---|---|
| 0 | 24,0000 | 24,0000 | 0,000 % |
| 300 | 24,0000 | 24,4800 | **−1,961 %** |
| 900 | 24,0000 | 25,4400 | **−5,660 %** |

**(b) XP je Gem** (`grantXp(4)`, Level 1, kein Level-Up):

| Charakter | xpPct | Ist +XP | Soll +XP |
|---|---|---|---|
| kael | −25 | **4** | 3 |
| mira | 0 | 4 | 4 |
| Ratio kael/mira | | **1,0** | 0,75 |

**(c) Charakterwechsel**: `setPlayerCharacter` existiert nicht
(`apiPresent: false`); `playerStartBuild()` liefert für jeden Charakter `flail:1`
(Kael) — Mira würde Kaels Startwaffe spielen.

**(d) Browser** `?sim=bind` 1280x720: Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig),
0 JS-/Console-Fehler, tick 1299 nach 25 s, Screenshot
`shots/abnahme/m11-bind-parietaet-1280x720.png`.

K0-Ergebnis: Lücke 1 und 2 messbar, Lücke 3 als fehlende API belegt — nichts war
„schon korrekt", alle drei Karten bleiben nötig.

## K1 — Gegner-Tempo (Fix)

`SimBindSource.spawnAt` setzt im Spielermodus
`speed = def.speed * enemySpeedScale(elapsed)` — `enemySpeedScale` wird aus
`src/logic/scaling.ts:34` **importiert** (keine zweite Formel, keine Magic Number),
`elapsed = tick.value * SIM_TICK_STEP` wie die bereits vorhandene HP-Skalierung.
Gilt für jeden Nicht-Boss-Spawn dieses Pfads (Wellen, Elite-Pakete, Splitter —
alle über `spawnAt`). Boss-Catch-up bleibt `bossSpeedFor` (unverändert).
Bot/`combat=0` behalten `def.speed` (Erhalt).

| t (s) | vorher | nachher | SSOT |
|---|---|---|---|
| 0 | 24,0000 | 24,0000 | 24,0000 |
| 300 | 24,0000 | **24,4800** | 24,4800 |
| 900 | 24,0000 | **25,4400** | 25,4400 |

Pin: `tests/render3d-bind-parietaet-skalierung.test.ts` (0,1 % Toleranz, Bot-Pfad
und Elite-Paket mitgeprüft). Probe-Nachher: `probe-k1.json` (speed true).

## K2 — XP-Modifikator (Fix)

`grantXp` rechnet im Spielermodus `gain = Math.max(0, amount * (1 + xpPct / 100))`
— exakt die Run-SSOT `src/scenes/Run.ts:1646`; `xpPct` kommt aus
`CHARACTERS[this.playerCharacter].mods.xpPct` (SSOT `src/data/characters.ts:32`,
Kael −25). Bot/`combat=0`: Rohbetrag (bitgleich, keine Charakter-Wahl im Pfad).

| Fall (`grantXp(4)`, Level 1) | vorher | nachher | Soll |
|---|---|---|---|
| kael (xpPct −25) | +4 | **+3** | 3 |
| mira (xpPct 0) | +4 | +4 (nach K3) | 4 |
| Ratio kael/mira | 1,0 | **0,75** | 0,75 |
| Gems bis Level 2 (1 XP/Gem) | 8 | **11** (kael) / 8 (mira) | ⌈8/0,75⌉ |

Pin: `tests/render3d-bind-parietaet-skalierung.test.ts` K2-Block (Kael = 75 %,
xpPct 0 unverändert, Level-2-Zeitpunkt = Formel, Bot-Rohbetrag).

## K3 — Charakterwechsel-API (Fix)

`SimBindSource` hat ein Instanzfeld `playerCharacter: CharacterId`
(Startwert `BIND_PLAYER_CHARACTER` = "kael", damit alle Aufrufer ohne Argument
bitgleich bleiben) und `setPlayerCharacter(id)`:

- baut `playerStartBuild(id)` (Startwaffe L1 des Charakters) und leitet
  Waffen + Mods über `rebuildPlayerWeapons` neu ab (`CHARACTERS[playerCharacter].mods`),
- **kein** LEVEL_UP-Ereignis, **kein** XP-/Level-Reset, **keine** Wellen-/Tick-
  Änderung, kein RNG-Verbrauch → derselbe Aufruf = dieselbe Build-Signatur,
- Bot/`combat=0`: nur das Feld (kein Spieler-Build vorhanden → bitgleich).

`playerStartBuild(character = BIND_PLAYER_CHARACTER)` und
`SimBindSource.playerStartBuild()` (main.ts:943) liefern jetzt die Startwaffe des
aktiven Charakters.

| Beleg | vorher | nachher |
|---|---|---|
| `activeCharacter` nach Konstruktion | — (Konstante) | `kael` |
| Start-Build | `flail:1` für jeden | kael `flail:1`, nach `setPlayerCharacter("mira")` **`ember:1`** |
| LEVEL_UP-Ereignisse beim Wechsel | — | 0 |
| XP-Mod nach Wechsel | immer Kael | Mira 100 % / Kael 75 % (K2-Pin) |

Pin: K3-Block in `tests/render3d-bind-parietaet-skalierung.test.ts`
(Wechsel, Determinismus nach Doppelwechsel, kein Level-Up/Wellen-Reset, Bot-Erhalt).

## Offener Punkt: main.ts-Anschluss (TABU in diesem Job)

`src/render3d/main.ts` ist in diesem Job gesperrt (Claim der Lane
m11-render3d-levelup-wahl-echt). Dort wechselt `setHero` **nur** das sichtbare
Billboard; der Kampf-Build bleibt Kael. Zwei Dinge fehlen:

1. `setHero` muss die Quelle umschalten (`bindSource.setPlayerCharacter`),
2. der Start-Build muss in die Build-SSOT (`powerupsLayer.build`) gespiegelt
   werden — sonst zieht `effectiveBuild()` (simSource) weiter den alten
   `powerupsLayer.build` als Annahme-Ziel und der Wechsel wird im nächsten Tick
   überschrieben.

Exakter Diff-Vorschlag (`src/render3d/main.ts`, Hook bei Z. 1946; `bindSource`
und `powerupsLayer` sind dort im Scope, main.ts:850/910):

```diff
       setHero: (id: string) => {
         const ok = heroLayer.setHero(id as HeroId);
-        return ok ? heroLayer.id : null;
+        if (!ok) return null;
+        bindSource?.setPlayerCharacter(id as HeroId); // Kampf folgt dem Helden
+        if (bindSource?.build) powerupsLayer.build = bindSource.build; // Build-SSOT
+        return heroLayer.id;
       },
```

Nach dem Edit: `npx tsc --noEmit` + ein Probe-Lauf `?sim=bind&hero=mira` mit
Build-Signatur `ember:1` (Probe-Hook `__lf3d.setHero("mira")` existiert bereits).

## K5 — Probe + Belege (nach Fix)

`node scripts/m11-bind-parietaet-probe.mjs --tag after` → `PASS true`
(speed/xp/char/browser alle true). Beleg-JSONs in
`~/games/.evidence/m11-render3d-bind-parietaet-skalierung/`:
`probe-baseline.json` (vorher), `probe-k1.json`, `probe-k2.json`, `probe-after.json`.

| Tor | Ergebnis nachher |
|---|---|
| (a) Tempo t=0/300/900 s | 24,0000 / 24,4800 / 25,4400 px/s — Delta 0,000 % (Grenze 0,1 %) |
| (b) XP je Gem (4) | kael +3, mira +4 → Ratio 0,7500; Gems bis L2: 11 vs. 8 |
| (c) Start-Build | kael `flail:1` → nach `setPlayerCharacter("mira")` `ember:1`, 0 LEVEL_UP |
| (d) Browser | Mesa Intel RPL-S (gültig), **0 JS-/Console-Fehler**, 1280x720 |

Abnahme-Screenshot: `shots/abnahme/m11-bind-parietaet-1280x720.png`
(`?sim=bind`, Spielermodus, Held + Gegner im Laternenlicht, Statuszeile
`sim REAL (bound, seed=90210)`).

Hinweis: `__lf3d.simSource.count()` meldet die Mirror-Kapazität (1024 Slots),
nicht die lebenden Gegner — die Zahl im JSON ist Kapazität, kein Dichte-Beleg.

## Erhalt / Regression

- **Bestands-Pins**: `tests/simsource-levelup.test.ts`,
  `tests/render3d-simsource-runsource.test.ts`, `tests/render3d-sim-bind.test.ts`,
  `tests/render3d-boss-sim-bind.test.ts`, `tests/render3d-simsource-elite.test.ts`
  → 48/48 grün ohne Änderung (Bot-/Wellen-Determinismus, Level-Up-Ring).
- **Vertragsänderung (begründet, Ausnahme-Regel)**: `tests/render3d-entry-spielerkampf.test.ts`
  hielt an zwei Stellen den **unggewichteten** Roh-XP-Betrag fest (Vertrag von
  Lane m11-render3d-entry-spielerkampf, gesetzt vor der SSOT-Angleichung).
  Neues Soll ist die Run-Formel `src/scenes/Run.ts:1646` (Briefing-K2):
  `grantXp(xpToNext(1))` → `grantXp((xpToNext(1)+1)/0,75)`, Gem-Erwartung
  `18` → `18 × 0,75`. Beide Pins bleiben inhaltlich gleich (ein Level-Up, eine
  Gutschrift je Sammlung), nur die Gewichtung ist neu. Im Commit genannt.
- **Volle Suite**: `npm test` → 542 Dateien / **5838 Tests grün**, rc=0.
- **Build/Typen**: `npx tsc --noEmit` rc=0, `npm run build` rc=0.
- **Bosse**: `bossSpeedFor`/`stepBossDirector` unberührt (kein Diff); Boss-Catch-up
  läuft weiter über den Sim-Export (simSource Z. 872).
- **Kein neuer Draw-Call**: nur `src/render3d/simSource.ts` (Sim-Quelle) geändert,
  keine Renderer-/Layer-Datei; die Screenshot-Kette bleibt unverändert.
- **Bot/`combat=0`**: `speed = def.speed`, `hp = def.hp`, XP-Rohbetrag — durch
  K1/K2-Pins und den Probe-Bot-Fall belegt.

