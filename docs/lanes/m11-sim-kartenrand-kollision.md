# Lane m11-sim-kartenrand-kollision

**Auftrag (Dom 2026-11-29 17:05Z, P0):** Kartenrand = Simulationsgrenze — Held UND Gegner
laufen nie out of bounds. Dup-Check: 0 Vor-Karten zu Kartenrand/WORLD_SIZE.
Kontext: `docs/lanes/m11-render3d-sim-bind.md` Z. 206–208 behauptet „Rand-Clamp der Sim
hält die Horde im 96-m-Feld“; Dom beobachtet: „aktuell läuft der Testheld auch out of bounds“.

Karten: #22045 (K1 Ursache+RED) · #22046 (K2 Fix) · #22047 (K3 gepinnter Test) ·
#22048 (K4 Bitgleichheit+Suite). Area: `src/sim/systems-movement.ts`, `src/sim/systems-waves.ts`,
`src/sim/units.ts`, `tests/kartenrand-sim.test.ts`, diese Doku.

## K1 — Ursache belegt (Datei+Zeile), Behauptung vs. Realität

**SSOT-Clamp-Intervall:** `[WORLD_MARGIN_PX, WORLD_SIZE − WORLD_MARGIN_PX]` =
`[10, 4086]` px = `[0.3125, 127.6875]` m (src/sim/systems-movement.ts, `WORLD_MIN`/`WORLD_MAX`).
Sim-Welt: `WORLD_SIZE = 16 px · 256 Tiles = 4096 px = 128 m` (src/config.ts Z. 402–406).

| # | Bewegung/Schreibvorgang | Pfad | Geclampt? | Beleg (Datei+Zeile) |
|---|---|---|---|---|
| 1 | Held (v1 Run + Bind-Bot) | beides über Sim-Kern | ✅ [10, 4086] | src/sim/systems-movement.ts `stepPlayerMovement` (Z. 244–245); v1-Adapter src/scenes/Run.ts Z. 1122–1123, 1778–1779 |
| 2 | Gegner (v1 + Bind) | Sim-Kern | ✅ [10, 4086] | src/sim/systems-movement.ts `stepEnemyMovement` Z. 180–181 (`clampWorld`) |
| 3 | **Gegner-SPAWNPUNKTE Bind-Quelle** | src/render3d/simSource.ts | ❌ **ungeclampt** | Ring-Wellen Z. 354–359 (`px + offsets`), `spawnOnRing` Z. 491–495, Trichter `spawnAt` Z. 497–523 |
| 4 | **Boss-SPAWN + Boss-BEWEGUNG Bind-Quelle** | src/render3d/simSource.ts | ❌ **ungeclampt** | `spawnBossAt` Z. 543–559, Bewegung Z. 446–461 (3b: `b.x += …` ohne Clamp) |
| 5 | Gegner-Spawns v1 | src/systems/Spawner.ts | ✅, aber **fremder Margin 20** (≠ SSOT 10 — zweite Wahrheitsquelle, strenger, in-bounds) | src/systems/Spawner.ts Z. 89 |
| 6 | Boss-Spawns/Bewegung v1 | src/systems/BossSystem.ts | ✅ Margin 20 | Z. 237, 274, 372–373, 617–618 |
| 7 | Truhen-Spawns | src/sim/systems-waves.ts `fairChestSpawn` | ✅ Margin 48 (≥ SSOT, Strenger) | src/sim/systems-waves.ts Z. 503–506 |
| 8 | Mock-Quelle (?mock=1, Debug-only) | src/render3d/mockSim.ts | ❌ ungeclampt — bewusst Debug-only, kein Spielerpfad | `advanceMockSim` Z. 158–177 |

### Behauptung Z. 206–208 vs. Realität (RED-Beleg)

- **Behauptung:** „Rand-Clamp der Sim hält die Horde im 96-m-Feld um den Anker“
  (docs/lanes/m11-render3d-sim-bind.md Z. 206–208).
- **Realität:** der Sim-Clamp hält bei **127,69 m** (4086 px), das Render-Weltfeld
  (src/render3d/worldfield.ts, `FIELD_M` Z. 43) endet bei **96 m**. Der Bind-Bot
  (Roam-Kreis, SimBindSource) erreicht ~114 m — der Held läuft also im 3D-Bild
  sichtbar aus dem 96-m-Feld heraus, obwohl die SIM ihn korrekt clampt.
  Zusätzlich spawnen Gegner/Bosse der Bind-Quelle bis **137,8 m** — außerhalb sogar
  der 128-m-Sim-Welt (ungeclampte Spawnpunkte, Tabelle Z. 3–4).

**RED-Messung (10 min Bind-Lauf, Seed 90210, Held je Tick an allen 4 Kanten entlanggeführt):**
`/home/ai/games/.evidence/m11-sim-kartenrand-kollision/kartenrand-red-probe.json`

| Signal | Wert |
|---|---|
| Held OOB vs. Sim-Clamp [10, 4086] px | **0** von 36 000 Ticks (Sim-Kern hält) |
| Held außerhalb des 96-m-Renderfelds | **22 477 / 36 000 Ticks (62 %)**, max 127,69 m |
| Spawn-Events OOB vs. Sim-Clamp | **242 / 458** (Bind-Quelle, bis 137,8 m) |
| Boss-OOB-Events (Bewegung/Spawn) | 1, max 133,58 m |

**Urteil:** Sim-Kern korrekt; die Dom-Beobachtung ist die Kombination aus
(a) Clamp-Intervall ≠ 96-m-Renderfeld (Behauptung Z. 206–208 falsch — Zuständigkeit
Folge-Karte `m11-render3d-kartenrand-kulisse`: Barriere zeigt DIESE Grenzgeometrie) und
(b) ungeclampten Spawn-/Boss-Pfaden NUR in der Bind-Quelle (v1 ist dicht, Tabelle Z. 5–7).

## K2 — Fix (SSOT in der Area, Außenstellen gemeldet)

**In der Area umgesetzt (src/sim/systems-movement.ts):**
- `clampSpawnPoint(x, y)` — neuer reiner Export: clampWorld auf beide Achsen EINER
  Spawn-Position. EIN Generator, zwei Ausgaben (Leitfaden §7.1): die Sim-Grenze IST
  die Barriere-Geometrie der Folge-Karte — keine zweite Wahrheitsquelle.
- `WORLD_CLAMP_MIN_PX` / `WORLD_CLAMP_MAX_PX` — Exporte der Grenzkonstanten für alle
  Konsumenten (Barriere-Kulisse, Spawner), statt privater `WORLD_MIN`/`WORLD_MAX`.
- Keine Arithmetik im Bestand geändert (op-für-op, keine Balance-Drift — K4).

**Außerhalb der Area — NICHT editiert (Argus), Datei+Zeile für die Folge-Lane:**
1. src/render3d/simSource.ts Z. 354–359 + 491–495 + 497–523: Gegner-Spawnpunkte —
   vor dem `entities.push` mit `clampSpawnPoint(x, y)` klemmen.
2. src/render3d/simSource.ts Z. 543–559: Boss-Spawn — dito; Z. 459–460: Boss-Bewegung —
   nach `b.x += …` mit `clampWorld` klemmen (v1-Referenz: BossSystem.ts Z. 372–373).
3. src/systems/Spawner.ts Z. 89 + src/systems/BossSystem.ts (Z. 237/274/372–373/617–618):
   harte Literale `20`/`30`/`4096` durch die SSOT-Konstanten ersetzen (zweite
   Wahrheitsquelle beseitigen; Verhalten bleibt in-bounds, kein Drift).
4. docs/lanes/m11-render3d-sim-bind.md Z. 206–208: Behauptung korrigieren
   (96-m-Feld ⇒ Sim-Grenze [10, 4086] px; Weltfeld-Umbau = Folge-Karte).

Über Team-Kanal an claude (Anfrage 212449) zurückgemeldet; Beleg-JSON s. o.

## K3 — Gepinnter Test

`tests/kartenrand-sim.test.ts` (grün, `npx vitest run tests/kartenrand-sim.test.ts`):
- **T1 Held:** 10-min-Bot läuft an allen 4 Kanten entlang (4 Ecken-Etappen je 150 s,
  Sim-Kern pur) → jede Position im Clamp-Intervall, **0 OOB-Events**, alle 4 Grenzen
  exakt berührt (`MIN`/`MAX` erreicht).
- **T2 Gegner:** Bewegung + Knockback über die Kante (inkl. OOB-Input wie Spawn
  bei −400 px) werden dauerhaft auf [10, 4086] geklemmt (Ecke: 600 Ticks an der Wand).
- **T3 Spawn-Clamp:** `clampSpawnPoint` hält Ring-Spawns (r 342/380/418 px um eine
  Eckposition) im Intervall, Innenraum unverändert, Grenzgeometrie = `clampWorld`.
- **T4 Bind-Quelle (Ist-Messung):** 10-min-Kantenlauf an der echten `SimBindSource`
  → schreibt das RED-Beleg-JSON (siehe K1); gepinnt: Held-OOB vs. Sim-Clamp = 0.

## K4 — Innenraum unverändert + Suite

- **Bitgleichheit vor/nachher WÖRTLICH belegt über Golden-Hashes, die VOR K2
  committet wurden:** `tests/golden-frame.test.ts` (friert den simulierten
  Spielstand nach 600 Ticks je Seed als SHA-256; zuletzt geändert 28.11. 09:05,
  Commit 908d87a1 — also vor allen Commits dieser Lane vom 29.11.) und
  `tests/sim-movement.test.ts` (bitgleiche v1-Parität inkl. Weltrand-Case,
  28.11. 23:12, 12cc1a9f). Beide laufen am 29.11. nach K2 grün (24/24) →
  gleicher Seed ⇒ bitgleiche Lauf-Statistik, keine Balance-Drift. Zusätzlich ist
  der K2-Diff rein additiv (Reviewer: nur `+`-Zeilen, 0 geänderte Zeilen).
- `npm run build` grün; volle Suite grün (einzelne Gc-/JIT-Flakes in der FREMDEN
  Datei tests/render3d-elite-rim.test.ts unter Volllast — siehe Ergebnis).

## Ergebnis

- **Suite:** 4150/4150 Tests grün (394 Dateien, Lauf 18:21), inkl. der gepinnten
  Kartenrand-Tests und der Bestands-Determinismus-Pins (siehe K4).
- **Build:** `npm run build` grün (Chunk-Größen-Warnung bestandsbekannt).
- **K4 Bitgleichheit:** siehe K4-Abschnitt — Golden-Hashes vor/nachher + additiver Diff.
- **Reviewer (Subagent, 29.11. ~18:35Z): PASS** — Kern-Mission erfüllt, SSOT-Fix echt
  additiv, Pins korrekt, RED-Beleg außerhalb des Repos, Area-Disziplin gewahrt, keine
  Secrets. Sollte-Punkte 1 (Doku-Ergebnis) und 2 (Beleg-Pfad robust: Env-Override
  `KARTENRAND_EVIDENCE_DIR` + Schreibfehler toleriert) umgesetzt; Punkt 3 ist dieser
  Abschnitt (wörtlicher Bitgleichheits-Beleg); Nit-Punkte (@ts-ignore-Muster wie
  golden-frame, MAGIC-NUMBERS jetzt `EDGE_STAGE_TICKS`/`FIELD_M`-Import) übernommen.
- **Umgebung (nicht lane-bedingt, an den Merge-Job gemeldet):** `tests/render3d-
  elite-rim.test.ts:284` (Heap-Toleranz 4 MB, real 7,1 MB) flaked unter Volllast
  (394 Worker, GC/JIT-Rauschen); isoliert grün; Datei von fremder Lane
  (m11-render3d-elite-rim-3d), von dieser Lane nicht angefasst.
- **Offen (außerhalb der Area, an Folge-Lanes gemeldet):** K2-Abschnitt „Außerhalb
  der Area“ — simSource.ts-Spawns/Boss + Spawner/BossSystem-Literale + Korrektur der
  Behauptung in docs/lanes/m11-render3d-sim-bind.md Z. 206–208. Teamchat-Antwort an
  claude (zu Anfrage 212449) ist raus.
