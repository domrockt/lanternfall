# Lane m11-sim-feedback-adapter (M11 S3-Reststoff, „Feedback-Migration Phase 1: Audio + FX + Banner“)

Ziel (Reststoff aus m11-split-events, dort „Feedback-Migration (S3–S5)“): Audio/FX/Banner im Run-Pfad
konsumieren die Sim-Ereignisse über den `SimEventRing` (K3-Adapter, Phase 1 läuft: SPAWN/DEATH/HIT/
CHEST/BOSS/LEVEL_UP + `SimEventTelemetry`) statt sie direkt an den Sim-Aufrufstellen zu triggern.
Verhalten bitgleich (Sim-Marken unverändert), Determinismus-Tor, auditiver Doppeltest bleibt grün/erweitert.
Dialoge (Truhen-Panel, Level-Up-Dialog, Chest-Result-Emit) gehören zu S5 und werden NICHT angefasst.

Arbeitsbranch: `m11-sim-feedback-adapter` (Worktree `/home/ai/games/lf-lanes/m11-sim-feedback-adapter`).
Karten: #16012 K1 Befund · #16013 K2 Audio+Banner · #16014 K3 FX · #16015 K4 Tore/Abschluss.
Echte Code-Abhängigkeit: `after: m11-sim-movement-bind` (Run.ts — Bewegungsadapter wird dort neu gebunden;
Run.ts nicht doppelt belegt).

---

## K1 (#16012): Befund — direkte Feedback-Aufrufe im Run-Pfad (Inventur)

Quelle: `src/scenes/Run.ts` (komplett gelesen, grep-abgesichert am Ist-Stand). „Ereignis-Kind“ = das
Ring-Kind, das an derselben Stelle bereits gepusht wird (`m11-split-events K3`).

### 1. Audio (getAudio())

| Call-Site (Run.ts) | Aufruf | Ereignis-Kind an derselben Stelle | Zuordnung/Migration |
|---|---|---|---|
| 330 (`combatCtx.onHit`) | `play(killed ? "kill" : "hit")` | `pushDeath`/`pushHit` (Z. 332–333) | **MIGRIERBAR (K2):** HIT → `play("hit")`, DEATH → `play("kill")` am Renderer |
| 560 (`create`) | `setMusic("run")` | — | **bleibt direkt:** Run-Start, kein Sim-Ereignis (Musik ist Zustand, kein Ereignis) |
| 876–877 (`spawnBossAt`) | `play("bossWarn")`, `setMusic("boss")` | `pushBoss` (Z. 874) | **MIGRIERBAR (K2):** BOSS → Warn-SFX + Boss-Musik + Banner-Trigger am Renderer |
| 1298–1299 (`collectKills`, Boss-Tod) | `play("bossDeath")`, `setMusic("run")` wenn Index ≠ 5 | **kein Push hier** — DEATH kommt aus `onHit` (Z. 332) ohne Boss-Kennzeichnung | **NICHT migrierbar ohne Contract-Änderung:** DEATH trägt `index`=uid, nicht `bossIndex`; `pushDeath` hat kein aux. `src/sim/events.ts` ist fremde Datei (Disponent) → **Bedarfsmeldung** (z. B. `aux` = bossIndex+1 bei Boss-DEATH). Bleibt direkt in collectKills |
| 1394–1395 (`startDawn`) | `play("victory")`, `stopMusic()` | — (Dawn ist kein Ring-Kind) | **bleibt direkt:** Sieg-Sequenz am Run-Ende, Szenen-Übergang; ein EVENT-Kind wäre nur für diesen einen Aufruf nötig und verschiebt den Zeitpunkt hinter den Szenenwechsel |
| 1582 (`giveXpInternal`) | `play("xp")` | — (XP-Aufnahme ist kein Ring-Kind) | **NICHT migrierbar (heißer Pfad):** je XP-Kristall bis Dutzende/Frame; Ring-Kapazität 512 wäre von XP-Events geflutet (`dropped` wäre ein Messsignal-Stand), 1 Ereignis = 1 Aufruf würde Spam-Begrenzung im Mixer umgehen. Kein neues Kind (nicht vertragsstabil im Nutzen) |
| 1611 (`maybeOpenLevelUp`) | `play("levelup")` | `pushLevelUp` (Z. 1610) | **MIGRIERBAR (K2):** LEVEL_UP → `play("levelup")` am Renderer |
| 1626 (`pickLevelUp`, Folge-LevelUps) | `play("levelup")` | **KEIN Push** (bekannte Lücke, split-events Doku „LevelUp-Kette“) | **Producer-Vervollständigung (K2):** `pushLevelUp` an dieser Stelle ergänzen (numerisch stabil, kein Balance-Change, bestehendes Kind), Audio über den Renderer |
| 1776 (`openChest`) | `play("chest")` | `pushChest` (Z. 1774) | **MIGRIERBAR (K2):** CHEST → `play("chest")` am Renderer |
| 2033 (`playEvolutionFx`) | `play("evolution")` | — (Evolution ist kein Ring-Kind) | **bleibt direkt:** `playEvolutionFx` setzt außerdem `timeScale=0.45` (Zeitlupe, **sim-wirksam**) — über den Ring (Drain am Frame-Ende) würde der Slowmo-Start um einen Frame wandern und die Sim-Marken ändern. Determinismus-Tor schlägt Migration aus |
| 2171 (`endRun`) | `play("defeat")` | — | **bleibt direkt:** Szenen-Wechsel (results), Ring wird nicht mehr gedreht |

### 2. Banner / Emit an die UI-Szene

| Call-Site (Run.ts) | Emit | Ereignis-Kind | Zuordnung/Migration |
|---|---|---|---|
| 905 (`showBossBannerWhenVisible`) | `"bossSpawn" { index, name, hp }` (Intro-Banner) | BOSS wird in `spawnBossAt` gepusht (Z. 874) | **MIGRIERBAR (K2):** der *Trigger* des Banner-Guards wandert an den BOSS-Konsum; der Emit selbst bleibt Run-seitig (er trägt Name/maxHp aus der Boss-Runtime — Daten, die der Ring nicht führt; Dialog-/Panel-Inhalt bleibt S5) |
| 1300 (`collectKills`) | `"bossDefeated"` | Boss-Tod (s. o., keine DEATH-Boss-Kennzeichnung) | **bleibt direkt** (gleiche Lücke wie bossDeath-Audio → Bedarfsmeldung) |
| 1612/1627 | `"levelup"` (Dialog öffnen) | LEVEL_UP | **bleibt direkt:** Level-Up-**Dialog** = S5; K2 migriert nur das Audio |
| 1777 (`openChest`) | `"chestOpen" result` | CHEST | **bleibt direkt:** Truhen-**Panel** mit ChestResult = S5 |
| 1396/1636/1674/1681/1818/2034 | dawn/levelupClosed/pauseChanged/chestClosed/evolution | — | **bleibt direkt:** UI-Zustands-/Dialog-Emits, keine Sim-Ereignisse |

### 3. FX (Run-seitige Trigger; FxSystem/CombatSystem out of scope für K3)

| Call-Site (Run.ts) | FX | Ereignis-Kind | Zuordnung/Migration |
|---|---|---|---|
| 875 (`spawnBossAt`) | `playBossIntroFx` | `pushBoss` (Z. 874) | **MIGRIERBAR (K3):** BOSS → Intro-FX am Konsum (Run-seitig, kein FxSystem-Griff) |
| 1775 (`openChest`) | `playChestFx(target.x, target.y)` | `pushChest` (Z. 1774) | **MIGRIERBAR (K3):** CHEST → Truhен-FX am Konsum |
| 1297 (`collectKills`) | `playBossDeathFx` | Boss-Tod ohne DEATH-Kennzeichnung (s. o.) | **bleibt direkt** → Bedarfsmeldung (braucht bossIndex im DEATH-Kind) |
| 336 (`combatCtx.onHit`) | `combat.fx.spawnEvolution(...)` | HIT/DEATH | **Out of scope:** Griff in CombatSystem/FxSystem (bewusst nicht in der Area, laufende Claims main/m11-split-systems-3) → Bedarfsmeldung |
| 344 (`onEnemyShotHit`) | `enemyShotHitFx(...)` (Spielertreffer) | — (Spieler-Hit ist kein Ring-Kind) | **bleibt direkt:** neues Kind PLAYER_HIT wäre Contract-Änderung in src/sim/events.ts (fremde Datei) → Bedarfsmeldung |
| 1635/2021 (`pickLevelUp`/`playEvolutionFx`) | `playLevelUpFx()` | LEVEL_UP wird am Dialog-**Öffnen** gepusht, FX läuft am Dialog-**Schließen** | **bleibt direkt:** Migration würde den FX-Zeitpunkt um die Dialogdauer verschieben |
| 938/944 (`maybeSplash`) | `spawnSplash` | — | **bleibt direkt:** terrain-/Random-Polling-Effekt (Math.random), kein Sim-Ereignis |
| 1333/1335 (`startDawn`), 2156 (`debugTriggerEvent`) | particles.shards/spawnAnim | — | **bleibt direkt:** Sieg-Sequenz/Debug-Inszenierung |

### 4. Lückenliste (Producer-Seite) + Entscheid

1. **`pickLevelUp` Folge-LevelUps ohne Ring-Push** (Run.ts 1626, von split-events als „LevelUp-Kette“
   dokumentiert) → **K2 schließt die Lücke:** `pushLevelUp` mit bestehendem KIND (LEVEL_UP), numerisch
   stabil, kein Balance-Change.
2. **Boss-Tod ohne DEATH-Boss-Kennzeichnung** → braucht Contract-Änderung in `src/sim/events.ts`
   (fremde Datei, z. B. `aux` = bossIndex+1 bei `pushDeath` für Bosse) → **Bedarfsmeldung an Dora**,
   nicht in dieser Lane.
3. **Spieler-Treffer (Projektil/Fläche) ohne Ring-Kind** → neues Kind PLAYER_HIT nur für FX/Audio
   unnötig teuer? Nein — wäre vertragsstabil, aber die Push-Stellen liegen in
   `systems/EnemyProjectiles`/`systems/Hazards` (fremde Dateien) → **Bedarfsmeldung**.
4. **XP-Aufnahme ohne Ring-Kind** → absichtlich NICHT ergänzt (Kapazitäts-/Spam-Argument, Tabelle 1).
5. **Kein NEUES Ring-Kind in dieser Lane** — alle Migrationen nutzen bestehende Kinds
   (SPAWN/DEATH/HIT/CHEST/BOSS/LEVEL_UP); numerische Stabilität bleibt garantiert.

### 5. Konsum-Design (Grundlage für K2/K3)

- `SimFeedbackRenderer implements GameRenderer` in `src/scenes/sim-event-adapter.ts` (phaser-frei):
  übersetzt die Ring-Kinds in schmale Host-Aufrufe (`playSound`, `startBossMusic`,
  `showBossIntroBanner`, `playEventFx`); `Run` implementiert den Host (Audio/Banner/FX-Ausführung).
- Kette `Telemetry → SimFeedbackRenderer` über einen `GameRendererChain` (beide sehen JEDES Ereignis
  in gleicher Reihenfolge — Doppeltest-Tor).
- **Zeitpunkte bitgleich:** die Push-Stellen, die den Frame-Loop anhalten oder UI-Kontexte sind
  (`openChest` Truhen-Tap, Level-Up-Kette), drainen SOFORT nach dem Push; `spawnBossAt` ebenfalls
  (hält den heutigen Ausführungspunkt von Intro-FX/Audio/Banner exakt). Der Frame-Drain in
  `update()` (Z. 720) bleibt als vertraglicher Je-Frame-Konsum (HIT/DEATH/SPAWN + Restsicherung);
  1 Ereignis = genau 1 Renderer-Aufruf bleibt garantiert (Ring leert sich beim ersten Drain).
  Ergebnis: Audio-/FX-/Banner-Aufrufe laufen am selben Ausführungspunkt wie heute — Sim-Marken
  und Feedback-Zeitpunkte unverändert.
- `endRun`-Abbruch (`finished` → `return` in update, Z. 715): ein letzter Drain vor dem Return,
  damit die Treffer-/Kill-Sounds des Todesframes nicht verloren gehen.

### 6. Offene Punkte / Bedarfsmeldungen (→ Dora)

1. DEATH-Boss-Kennzeichnung (aux) in `src/sim/events.ts` + Migration von `bossDeath`-Audio,
   `setMusic("run")` (Boss-Tod), `playBossDeathFx`, `"bossDefeated"`-Emit (Run.ts 1297–1300).
2. FX-Migration `combat.fx.spawnEvolution` (onHit) — braucht FxSystem/CombatSystem-Griff
   (bewusst NICHT in der Area, Claims main/m11-split-systems-3).
3. Spieler-Hit-Feedback (`enemyShotHitFx`, hurt-Shake in `hurtPlayer`) — braucht PLAYER_HIT-Kind +
   Push-Stellen in systems/EnemyProjectiles + systems/Hazards (fremde Dateien).
4. Dialog-Migration (Truhen-Panel, Level-Up-Dialog) = S5 — Emits bleiben bis dahin direkt.

### 7. K2/K3-Umsetzung (Stand #16013/#16014)

- `src/scenes/sim-event-adapter.ts`: `SimFeedbackSound`/`SimFeedbackHost` (Vertrag: `playSound`,
  `startBossMusic`, `showBossIntroBanner`, `playEventFx`), `SimFeedbackRenderer` (Zuordnung 1:1 zur
  Inventur, SPAWN stumm), `GameRendererChain` (feste Zwei-Stufen-Kette, kein Allok je Ereignis).
- `src/scenes/Run.ts` implements `SimFeedbackHost`: Audio via `getAudio().play/setMusic`, Banner-Trigger
  über feste `bossBannerRefs`-Slots (6, kein Allok), Event-FX via bestehende `playChestFx`/
  `playBossIntroFx` (Kamera-/Tween-/suppressEventFx-Pflicht bleibt in der Szene). Direkte Aufrufe an
  HIT/DEATH/CHEST/BOSS/LEVEL_UP-Stellen entfernt; `bossBannerRefs.fill(null)` im create-Reset.
- **Zeitpunkte bitgleich** (Design-Entscheid, Abschnitt 5): SOFORT-Drain nach dem Push an den
  Stellen, die den Frame-Loop anhalten bzw. UI-Kontexte sind (`openChest` inkl. Truhen-Tap,
  `maybeOpenLevelUp`, `pickLevelUp`-Folge-LevelUp) sowie in `spawnBossAt` (heutiger Ausführungspunkt
  von Intro-FX/Audio/Banner exakt). Frame-Drain in `update()` bleibt vertraglicher Je-Frame-Konsum;
  Abschluss-Drain vor dem `finished`-Return rettet die Sounds des Todesframes. 1 Ereignis = genau
  1 Renderer-Aufruf bleibt garantiert (der Ring leert sich beim ersten Drain).
- Producer-Vervollständigung (K1-Lücke 1): `pickLevelUp` pusht Folge-LevelUps jetzt ebenfalls
  (bestehendes KIND LEVEL_UP, numerisch stabil, kein Balance-Change).
- Tests (`tests/sim-feedback-adapter.test.ts`, 11 Tests): Zuordnung 1:1, auditiver Doppeltest gegen
  zwei Fake-Host-Interfaces (Text-Recorder vs. Struct-Datensatz, Muster K3 der split-events-Lane),
  Stabilität nach Ring-Überlauf, Kette 1:1 (Telemetrie + Feedback), Drain-Vertrag (Konsum pusht nie).

### 8. Vorkommnis (Supervisor-Hinweis #16014, ehrlich berichtet)

Während K3 schlug EIN Test in EINEM Full-Suite-Lauf fehl (1/2854, 00:31) — die Fehlerausgabe wurde
nicht gesichert und war nicht reproduzierbar: drei aufeinanderfolgende Full-Suite-Läufe danach
(`~/tmp/m11-sim-feedback-adapter-k3-suite.log`, rc=0) sind 2854/2854 grün, OHNE dass zwischen den
Läufen Code geändert wurde. Der Flop lag nicht in der migrierten Kette (die gezielten
sim-feedback/sim-events-Dateien liefen in jedem Lauf grün); als Ursache bleibt ein Flake eines
anderen Suite-Tests offen — die letzten Test-Editierungen an `sim-feedback-adapter.test.ts` waren
Korrekturen MEINER falschen Soll-Erwartungen (Aufrufzahlen/Reihenfolge), keine Maskierung von
Adapter-Fehlern. Konsequenz: keine weitere Test-Iteration; falls der Flake erneut auftritt, Fehler-
ausgabe 1:1 sichern und als eigene Beobachtung melden.

## K4 (#16015): Tore + Abschluss

| Tor | Ergebnis | Beleg |
|---|---|---|
| `npx tsc --noEmit` | rc=0 (je Karte geprüft) | Konsole |
| `npm test` | **2854 Tests / 267 Dateien, 0 fail** (3 aufeinanderfolgende Läufe) | `~/tmp/m11-sim-feedback-adapter-k3-suite.log` |
| `npm run build` | rc=0 (392 ms) | Konsole |
| **sim-parity-guard-Suite-Fixture** (`tests/sim-parity-guard.test.ts`) | **exit 0**, 1/1 grün (11,6 s) | `~/tmp/m11-sim-feedback-adapter-k4-parity.log` |
| **Determinismus-Harness** (`scripts/m10-run-determinism.mjs --tag=m11-sim-feedback-adapter`, 3 Seeds × 2 Reps, 120 s @30x, OHNE flock) | **DETERMINISTISCH — alle Marken bitgleich**, Finals exakt wie Baseline (101: kills 57/level 6 · 202: 67/7 · 404: 73/8); Verdict-JSON ohne `generatedAt` **identisch** zur m11-split-Baseline (python-Vergleich rc=True) | `~/tmp/m11-sim-feedback-adapter-k4-det.log`, Verdict → `/home/ai/games/.evidence/m11-sim-feedback-adapter/m10-run-det-verdict-m11-sim-feedback-adapter.json` |
| **Auditiver Doppeltest** (Muster K3 der split-events-Lane, erweitert) | grün — derselbe Strom → identische Host-Aufruffolgen gegen zwei Fake-Host-Interfaces (Text-Recorder vs. Struct), stabil nach Ring-Überlauf; Kette 1:1; Drain-Vertrag | `tests/sim-feedback-adapter.test.ts` (11 Tests), `npx vitest run tests/sim-feedback-adapter.test.ts tests/sim-events.test.ts` → 38/38 |

Commits: K1 `fa750a1a` · K2 `0eb2ab12` · K3 `62f6e021` · K4 (dieser Commit).

## Ergebnis (Zusammenfassung)

Phase 1 des Feedbacks (Audio + Banner + Run-seitige Event-FX) konsumiert jetzt den SimEventRing:
`SimEventRing → SimEventAdapter → GameRendererChain(SimEventTelemetry, SimFeedbackRenderer(SimFeedbackHost=Run))`.
Direkte Audio-/Banner-/FX-Aufrufe an HIT/DEATH/CHEST/BOSS/LEVEL_UP entfernt; Producer-Lücke
`pickLevelUp` geschlossen; XP-/Evolution-/Victory-/Defeat-Audio und Dialoge bewusst direkt
(K1-Befund). Sim-Marken bitgleich zur Baseline, Feedback-Zeitpunkte unverändert (Sofort-Drain an
Pausier-/UI-Push-Stellen, Frame-Drain als vertraglicher Je-Frame-Konsum). Kein neues Ring-Kind,
kein Balance-Change, FxSystem/CombatSystem unberührt.

## Belegpfade

- Außerhalb des Repos: `/home/ai/games/.evidence/m11-sim-feedback-adapter/` (Determinismus-Verdict + Det-Log).
- Logs: `~/tmp/m11-sim-feedback-adapter-k3-suite.log`, `~/tmp/m11-sim-feedback-adapter-k4-parity.log`,
  `~/tmp/m11-sim-feedback-adapter-k4-det.log`.
