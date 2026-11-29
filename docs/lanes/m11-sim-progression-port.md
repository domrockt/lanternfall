# Lane m11-sim-progression-port (M11 S5-Fortsetzung, Plan v2) — Spieler-Progression nach src/sim/

Ziel: Spieler-Progression als deterministische Sim-Module nach `src/sim/` portieren
(Muster m11-split-systems-1..3): XP-Sammeln/Level-Up-Kurve, Auswahl der 6 Waffen-Slots,
Anwenden der 6 Powerups, Freischalten der 6 Evolutionen. Phaser-/three-frei, 60-Hz-Takt
(`src/sim/clock.ts`), px<->meter nur ueber `src/sim/units.ts` (Progression ist
wert-/zaehllogisch ohne Positions-Arithmetik — es gibt hier keine `/32`-Umrechnung).

Karten: #16267 K1 Quellen-Inventar · #16268 K2 systems-progression.ts ·
#16269 K3 Determinismus-Tests · #16270 K4 Paritaet + Abschluss.
Owner: gameplay-dev, Kontrolleure: test-auditor + reviewer. Belege nach
`~/games/.evidence/m11-sim-progression-port/`.

---

## K1 (#16267) — Quellen-Inventar (NUR LESEN, nichts geaendert)

### 1. XP-Sammeln / Level-Up-Kurve — bereits SSOT in src/sim (S5, Lane m11-split-systems-3)

| Was | Wo (m10/v1-Referenz) | Sim-SSOT |
|---|---|---|
| XP-Kurve `xpToNext` (8 + 1.1n², late n>24: 10(n-24)², Endgame n>26: +40(n-26)²) | `src/logic/xp.ts` ( historical) | **`src/sim/systems-waves.ts:306-314`** |
| `totalXpForLevel` / `levelForXp` | `src/logic/xp.ts` | `src/sim/systems-waves.ts:317-333` |
| `applyXp` (Mehrfach-Level-Up, pendingLevelUps) / `xpProgress` | `src/logic/xp.ts` | `src/sim/systems-waves.ts:346-367` |
| Gem-Werte/-Farben (small/medium/large, Merge-Stufen) | `src/logic/xp.ts` | `src/sim/systems-waves.ts:248-280` |
| Re-Export-Shim fuer Verbraucher | — | `src/logic/xp.ts` (re-exportiert 1:1 aus systems-waves) |

**Konsequenz fuer K2:** die XP-Kurve NICHT duplizieren — `systems-progression.ts`
importiert die SSOT aus `./systems-waves` und stellt die Progression (Angebote,
Slots, Powerups, Evolutionen) darueber auf. Korridor-Bezug: Baseline
`docs/baselines/m11-v1-balance-corridor.json` → `corridor.endLevel = [25,40]`,
Ist-Endlevels der 6 Baseline-Laeufe `[33,34,34,32,35,35]` (Kurve kommentiert
God-XP ~55k → ≤40, No-God 6,3k–10,2k → ≥25).

### 2. Waffen-Slot-Auswahl (6 Slots) — Angebotslogik

- **`src/logic/levelup.ts:62-153 generateOffers(weapons, passives, rng, count=3, includeEvolutions=true)`**
  — rein, phaser-frei. Gewichte: Waffen-Upgrade 20, Powerup-Upgrade 3 (heart 4),
  neue Waffe 1 (nur wenn `weapons.length < MAX_WEAPON_SLOTS`), neues Powerup 2
  (nur wenn `passives.length < MAX_PASSIVE_SLOTS`). Maxed Items (Waffe 8, Powerup 5)
  werden nie angeboten. Gewichtetes Ziehen ohne Wiederholung, Stream-Konsum:
  genau ein `rng.next()` je gezogenem Kandidat.
- Evolutions-Vorrang: `eligibleEvolutions` (levelup.ts:35-51) pickt `[0]` aus
  `EVOLUTIONS`-Tabellenreihenfolge und legt sie als `kind:"weapon"` mit
  Evolutions-ID in die Angebote.
- Slot-Kapseln: `src/config.ts:408-409` `MAX_WEAPON_SLOTS = 6`, `MAX_PASSIVE_SLOTS = 6`.
- Evolvierte Waffe blockiert ihre Basiswaffe im Angebot (levelup.ts:71-75).
- Verbraucher: `src/systems/LevelUpSystem.ts:56-58` (`offers(rng)` → count 3),
  `src/logic/evolution.ts:129` (Truhe, includeEvolutions=false).

### 3. Powerup-Anwendung (6 Slots) + Slot-Erwerb

- **`src/systems/LevelUpSystem.ts:25-66`** — `addWeapon` (unbekannt/nicht
  implementiert → throw; Evolution ersetzt Basiswaffe IM SELBEN Slot via
  `EVOLUTIONS.find(e => e.id === id).baseWeapon`, level = clamp(1..maxLevel);
  Slot-Voll → stiller Return), `addPassive` (clamp 1..maxLevel, Slot-Voll → stiller
  Return), `applyOffer` (Dispatch kind weapon/passive).
- Effektivwerden der Powerups: `LevelUpSystem.mods` (LevelUpSystem.ts:101-105)
  via `aggregateMods` aus `src/logic/stats.ts` ueber `PASSIVES[id].levels[level-1].mods`
  (`src/data/passives.ts`). Fuer die Sim (K2) portiert wird die **Zustands-/Anwendungs-
  Logik** (Slots, Level, Clamps, Evolution-Ersetzung); `aggregateMods` bleibt in
  `src/logic/stats.ts` (phaser-frei, kein Phaser-Import — kein Port nötig).
- Level-Up-Ausloesung im Run: `XP`-Aufnahme → `pendingLevelUps` (applyXp) →
  Run-Adapter pusht `SIM_EVENT.LEVEL_UP` (`src/sim/events.ts:65,194`).

### 4. Evolutions-Freischaltung (6 Evolutionen)

- **`src/logic/evolution.ts`** — `canEvolve`/`evolvableList` (Zeilen 30-58): Regeln
  pro `EVOLUTIONS`-Eintrag: `evo.implemented`, Basiswaffe nicht schon evolviert
  (`weapons.some(w => w.id === evo.id)` → skip), **Basiswaffe Stufe ≥ 8**,
  passendes Powerup ≥ 1, `weaponDef(evo.id)?.implemented` (M10-reachability).
  `evolutionReadyList` = deduplizierte Liste in Tabellenreihenfolge.
- `LevelUpSystem.evolve` (LevelUpSystem.ts:69-83): gleiche Gates, ersetzt die
  Basiswaffe im Slot, `level = def.maxLevel` (= 8 laut
  **`src/data/evolution-weapons.ts`**, alle 6 Evo-Waffen maxLevel 8),
  `timer = 0`, `true`/`false`.
- Truhen-Pfad: `chestUpgradeCount` (evolution.ts:85-93, p5 = 0.05+0.45t,
  p3 = 0.15+0.25t, t = clamp(elapsed/1800)) und `chestRewards` (evolution.ts:100-142,
  Evolution hat Vorrang im ersten Slot, Basiswaffe aus Angebotslogik entfernt).
- Datenbasis-Paare (Basis → Powerup → Evolution), `src/data/evolutions.ts`:
  ember+tome→phoenix, flail+heart→wrath_pendulum, frost+hourglass→eternal_winter,
  thorn+boots→thorn_storm, storm+whetstone→thunder_seal, lantern+charm→soul_beacon.

### 5. RNG

`src/logic/rng.ts` — `Rng`-Interface + `SeededRng` (mulberry32), phaser-frei und
bereits von der Sim-Kette konsumiert (systems-waves Muster). Sim-Progression konsumiert
dasselbe Interface — kein eigener RNG.

## K2 (#16268) — `src/sim/systems-progression.ts` (NEU)

Siehe Commit. Op-für-op-Porte der reinen Kerne (phaser-/three-frei, keine
Verhaltensänderung): Angebote (Slot-Auswahl), Build-Anwendung (Waffen-/Powerup-Slots),
Evolutions-Gates + Slot-Ersetzung, Truhen-Belohnungen; XP-Kurve per Re-Export aus
`./systems-waves` (SSOT, kein Duplikat — Begründung K1-Abschnitt 1).

## K3 (#16269) — `tests/sim-progression.test.ts` (NEU)

Determinismus (gleicher Seed + Tick-Folge → identische Level-/Slot-/Evolutions-Ereignisse),
Import-Guard (kein phaser/three in src/sim/systems-progression.ts), Korridor-Tor gegen
`docs/baselines/m11-v1-balance-corridor.json` (endLevel 25-40).

## K4 (#16270) — Paritaet je Schnitt + Abschluss

Paritaet sim vs. v1-Referenz je Schnitt (Angebote, Truhen, Build/Evolution) —
Belege nach `~/games/.evidence/m11-sim-progression-port/`.
