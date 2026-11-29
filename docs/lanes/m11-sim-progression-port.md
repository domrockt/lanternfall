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

## K2 (#16268) — `src/sim/systems-progression.ts` (NEU, Commit f718293c)

Op-für-op-Porte, phaser-/three-frei (tsc rc=0), kein Verhaltens-/Balance-Change:

| Sim-Funktion | v1-Vorlage |
|---|---|
| `evolvableList` / `canEvolve` / `evolutionReadyList` | `logic/evolution.ts` (Basis Stufe 8, Powerup ≥ 1, nicht im Slot, implementiert; Tabellenreihenfolge) |
| `eligibleEvolutions` + `generateOffers` | `logic/levelup.ts` (Gewichte 20/3/4/1/2, Evolution ohne RNG-Konsum vorweg, genau ein `rng.next()` je gezogenem Kandidat) |
| `addWeaponSlot` / `addPowerupSlot` / `applyOfferToBuild` | `LevelUpSystem.addWeapon/addPassive/applyOffer` (Clamp 1..maxLevel, Slot-Voll = stiller No-op, Evo ersetzt Basis-Slot, gleiche Fehlermeldungen) |
| `applyEvolution` | `LevelUpSystem.evolve` (Gates, Stufe = maxLevel = 8, timer = 0) |
| `chestUpgradeCount` / `chestRewards` / `applyChestRewardToBuild` | `logic/evolution.ts` + `LevelUpSystem.applyChestReward` |
| XP-Kurve (`applyXp`, `xpToNext`, `levelForXp`, …) | **SSOT-Re-Export aus `./systems-waves`** — bewusst KEIN Duplikat (K1-Abschnitt 1, S5-Präzedenz `logic/xp.ts`) |
| `applyOneLevelUp` | Level-Up-Dispatch über der SSOT: Angebote ziehen (`generateOffers`) und erstes anwenden (autoplay-Referenzpfad) |

Entscheidungen:
1. **XP-Kurve nicht kopiert:** sie ist seit m11-split-systems-3 SSOT in
   `systems-waves.ts`; ein Duplikat wäre eine zweite Wahrheit mit
   Divergenz-Risiko. `systems-progression.ts` re-exportiert und baut die
   Progression (`applyOneLevelUp`) darauf auf.
2. **Reine Funktionen statt Klasse:** der Build ist ein expliziter
   `ProgressionBuild`-Wert (`{ weapons, passives }`); Funktionen geben neue
   Kopien zurück. `timer` wird mitgetragen (Neuerwerb/Evolution = 0, wie v1),
   dekrementiert wird er im Kampf-System. `aggregateMods` bleibt in
   `src/logic/stats.ts` (phaser-frei, kein Port nötig).
3. **Kein px/meter-Bezug:** Progression ist Wert-/Zähllogik — keine
   `/32`-Arithmetik, kein `units`-Import (Guard-Test pinnt das).

## K3 (#16269) — `tests/sim-progression.test.ts` (NEU, Commit 1752da35; 18/18 grün)

- **Determinismus (60-Hz-Tick-Folge):** Harness mit 1800 s × 60 Ticks, festem
  XP-Strom (~10 XP/s, Welt-RNG `seed+1`), Level-Ups via `applyXp` (SSOT) +
  `applyOneLevelUp` (Progressions-RNG `seed`), Truhen an den Baseline-Boss-Tode-
  sekunden [331, 640, 928, 1230, 1530, 1830]. Seeds 101/202/404 × 2 Reps:
  Ereignislisten (level/slot-weapon/slot-powerup/evolution/chest/offer) +
  Endzustand **toEqual bitgleich**; Sensitivität: Seed 101 ≠ 202.
- **Korridor-Tor** gegen `docs/baselines/m11-v1-balance-corridor.json`:
  `corridor.endLevel = [25, 40]`, Baseline-Endlevels [33,34,34,32,35,35]
  gehalten; die 3 Sim-Läufe enden auf Level 33 (Korridor erfüllt); Endgame-
  Dämpfung: `levelForXp(55k) ≤ 40`, `levelForXp(10.2k)/levelForXp(6.3k) ≥ 25`
  (dokumentierte God-/No-God-Grenzen).
- **Import-Guard:** kein phaser/three (auch nicht type-only/dynamisch), kein
  `src/scenes`-Import, keine `*32`/`/32`-Arithmetik im Modul.
- **Parität je Schnitt** (Details K4): XP-Kurve, Angebote, Evolutions-Gates,
  Truhen, Build-Anwendung, Slot-Kapseln 6/6.

## K4 (#16270) — Gesamtsuite, Belege, Abschluss

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npx vitest run tests/sim-progression.test.ts` | **18/18 grün** | Suite |
| `npx vitest run` (Gesamtsuite) | **272 Dateien / 2915 Tests, 0 fail** (2. Lauf; 1. Lauf Flake in tests/sim-parity-guard.test.ts — Live-Browser-Lauf unter 272-Worker-Last, einzeln und im 2. Gesamtlauf grün; Vorher-Nachher-Befund: Test existiert unverändert auf main, die Änderungen dieser Lane sind additiv) | `~/tmp/m11-sim-progression-port-k4-suite.log` |
| `npx tsc --noEmit` / `npm run build` | rc=0 / rc=0 | K4-Konsole |
| Determinismus | 3 Seeds × 2 Reps bitgleich (siehe K3) | `~/games/.evidence/m11-sim-progression-port/sim-progression-parity-verdict.json` |
| Parität je Schnitt | XP-Kurve L1–45 bitgleich; generateOffers 100 Builds × 5 Seeds × {1,3} × Evo an/aus bitgleich; Evolutions-Gates 500 Builds bitgleich; Truhen 50 Builds × 4 Zeitpunkte bitgleich; Build-Anwendung 300 × 30 Schritte ≙ LevelUpSystem; applyEvolution ≙ evolve (6 Paare + Negativ-Gates); Truhen-Anwendung 120 Läufe ≙ applyChestReward; Slots 6/6 hart | dito |
| Import-Guard | phaser/three/scenes/px-Arithmetik: 0 Treffer | tests/sim-progression.test.ts |

Commits: `b861fe87` (K1) → `f718293c` (K2) → `1752da35` (K3) → K4 (diese Doku + `.lane-done`).

## Offene Punkte (für den Merge/Lead)

- Der Paritäts-Test nutzt die v1-Referenzmodule (`logic/levelup`, `logic/evolution`,
  `systems/LevelUpSystem`) als Gegenpart — beim Zusammenziehen der Duplikat-Kerne
  (Ausblick m11-split-systems-2) sollten die Verbraucher auf die Sim-SSOT umstellen
  und die Referenzimporte dann entfallen.
- Anschluss des Runtime-Pfads (Run/LevelUpSystem → Sim-Funktionen, P1-Anbindung)
  ist NICHT Teil dieser Lane (LevelUpSystem.ts/Run.ts nicht im Claim).
