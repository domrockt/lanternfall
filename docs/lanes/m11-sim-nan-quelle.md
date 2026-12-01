# Lane m11-sim-nan-quelle

**Auftrag:** Die QUELLE der nicht-finiten Sim-Position belegen und in `src/sim/`
beheben (Vorgänger-Lane `m11-render3d-worldfield-nan-halt` hat nur den
Frame-Loop an der Render-Eintrittsstelle `finiteAxis` abgesichert; Abschnitt
„Offene Punkte“ dort nennt die Sim-Quelle ausdrücklich offen).

**Bereich (Disponent):** `src/sim/`, `tests/sim-nan-quelle.test.ts`,
`scripts/m11-sim-nan-quelle-probe.mjs`, `docs/lanes/m11-sim-nan-quelle.md`,
`.lane-done`. `src/render3d/*` bleibt **unangetastet** (fremder Guard, fremde
Claims), ebenso `tests/render3d-worldfield-nan-halt.test.ts`.

**Board:** #31186 (K1 Repro/Negativbeleg) · #31187 (K2 Rechenkette) ·
#31188 (K3 Fix+Test) · #31189 (K4 Nachher) · #31190 (K5 Doku).

---

## K1 — Reproduktion der NaN-Sim-Position (vor jedem Fix)

Probe `scripts/m11-sim-nan-quelle-probe.mjs` (kein src-Edit, Messpfad ohne
route-Patch/Shims): echter v2-Entry `src/render3d/index.html?sim=bind`, Bot,
Kampf an (Default), keine Pose-Pins. Im Probe-Browser wird
`SimBindSource.prototype.stepTick` gepatcht und **nach jedem Sim-Tick**
`Number.isFinite` auf `x/y/vx/vy` von Spieler, allen Gegnern und aktiven
Bossen geprüft (Projektile/Gems als Rechenketten-Kontext). Beim ersten NaN
wird der Lauf gestoppt und Entität/Felder/hp/Tick/letzte 20 Sim-Events
gedumpt. Zusätzlich prüft jedes 2-s-Sample `heightNearest(px/32, py/32)`
( Guard-Eingabe-Werte).

Modi: `drift` (Echtzeit, echter Takt) und `replay` (deterministischer
Schnelllauf: `advance` im Probe-Browser neutralisiert, `stepTick()` in Blöcken;
fixer Seed 90210 ⇒ identische Tick-Folge).

| Lauf | Dauer | geprüfte Sim-Ticks | erster NaN | lebende Gegner (min/max) | JS-Fehler | Loop |
|---|---|---|---|---|---|---|
| `drift` 10 min (`k1-drift-10min.json`) | 602 s | 32 013 (End-Tick 32 177) | **keiner** | 0 / 6 | 0 | lebt (+455 Frames/1,5 s) |
| `drift` 20 min (`k1-drift-20min.json`, hartes Limit) | 1 202 s | **62 529** (per Tick) | **keiner** | 0 / 15 | 0 | lebt (+490 Frames/1,5 s) |
| `replay` 10 min (`k1-replay-10min.json`) | 5 s | 35 931 | **keiner** | – | 0 | – |
| `replay` 20 min (`k1-replay-20min.json`) | 6 s | **71 944** | **keiner** | – | 0 | – |

- Renderer beider Drift-Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader).
- `heightNearest`-Eingaben je Sample endlich: **0 nicht-finite** über alle Läufe
  (Guard-Fälle = 0); Höhen 0,123–0,371 m (Marsch-Niederung).
- Spieler bewegt sich (x 1247,7–2847,6 px), Tick-Zähler steigt (32 177 / 62 676).
- Der deterministische Replay deckt 20 Sim-Minuten (72 000 Ticks) ab und
  bestätigt denselben Negativbefund in Sekunden — der Echtzeit-Lauf ist damit
  nicht länger durch Frame-Drops limitiert (Drift erreichte nur 62 676 Ticks
  ≈ 17,4 Sim-Minuten in 20 min Wanduhr).

**Befund K1: In der Bot-Drift-Szene entsteht im harten 20-min-Limit keine
nicht-finite Sim-Position** — weder im Echtzeit-Takt noch deterministisch
rekonstruiert. Damit ist die Briefing-Spur „Bot-Drift → Sim-Entität mit NaN“
**nicht reproduzierbar**; ein Fix auf Verdacht wäre Blind-Fix und ist laut
Abnahmekriterium unzulässig.

### Warum der Drift dünn bleibt (Ursache der fehlenden Last)

Der Bind-Bot hat ab Tick 0 sechs Waffen aktiv und räumt den Schwarm sofort ab:
maximal **15 lebende Gegner** in 20 min. Die Rechenkette „Knockback ×
Separation × dichte Traube“ wird damit nicht ausgelastet. Die dokumentierten
NaN-Höhenaufrufe der Vorgänger-Lane stammen aus dem **Endgame-Burst**
(500 `bog_rat` per Debug-Spawn, 855 232 gezählte NaN-Höhenaufrufe,
`m11-perf-endgame-burst-budget.md`), nicht aus dem dünnen Bot-Drift.

### Kandidaten-Audit (Code, ohne Änderung)

| Datei:Zeile | Kandidat | Befund |
|---|---|---|
| `src/sim/systems-movement.ts:250-263` | `stepPlayerMovement`: `len < 0.001` fängt NaN nicht | Bot liefert `dx/dy = cos/sin·0,6`, `dt = 1/60`, `speed = 64`, `terrainFactor = 1` — endlich; kein NaN-Input im Lauf beobachtet |
| `src/logic/separation.ts:separationPush` | Null-Abstand / `0/0` | `d2 < 1e-8` → `fallbackDir(uid)`; Masse/Radius nicht-finit → Masse 1. NaN-sicher |
| `src/logic/combat.ts:knockbackVector` | `d < 0.0001` fängt NaN nicht | erbt NaN nur aus einer bereits nicht-finiten Position (kein Erst-Erzeuger) |
| `src/sim/systems-movement.ts:stepEnemyMovement` | Normalisierung | `moveX/moveY` kommen aus `hypot(dx,dy) || 1` (NaN → 1); Separation NaN-sicher; `clampKnockbackSpeed` gibt bei nicht-endlicher Geschwindigkeit unverändert zurück (kein Erst-Erzeuger) |
| `src/sim/state.ts:refreshFrom/setFrom` | OOB-Slot | OOB wird verworfen (Kommentar: `clampWorld(NaN) = NaN`) |
| `src/render3d/simSource.ts:spawnAt/spawnOnRing` | Spawn aus Pool/Ring | Positionen über `clampSpawnPoint`; Ringwinkel endlich |

**Erst-Erzeuger-Kandidat bleibt allein `knockbackVector`/`stepPlayerMovement`
für den Fall, dass eine dieser Funktionen je nicht-finite Eingaben bekommt.**
Die Eingaben sind im Bot-Drift nachweislich endlich; deshalb kein Fix.

### Belege

`~/games/.evidence/m11-sim-nan-quelle/`
`k1-drift-10min.json`, `k1-drift-20min.json`, `k1-replay-10min.json`,
`k1-replay-20min.json`, `vorher.json` (Negativ-Digest), Screenshots
`k1-*.png`.

## K2 — Endgame-Burst: der Stressfall der Vorgänger-Lane

Der dokumentierte NaN-Stressfall ist der **Endgame-Burst** (500 Gegner per
Debug-Spawn, 855 232 gezählte NaN-`heightNearest`-Aufrufe,
`m11-perf-endgame-burst-budget.md`). Die Probe hat dafür erzwungene
Randbedingungen (`--burst-count/--burst-after/--burst-ticks`): dichter Ring um
den Bot, danach weiter `stepTick()` mit Per-Tick-Check.

| Lauf | Basis-Tick | Burst | geprüfte Ticks | Entitäten nach Spawn | erster NaN | JS-Fehler |
|---|---|---|---|---|---|---|
| `replay` (`k2-burst-1000.json`) | 55 000 (≈15,3 min) | **1 000 `bog_rat`** am Ring | 62 133 | 1 002 | **keiner** | 0 |

**Auch unter 1000 gleichzeitig lebenden Gegnern + Kampf entsteht keine
nicht-finite Sim-Koordinate** (7200 Ticks = 2 Sim-Minuten nach dem Burst).

### Rechenkette und Erst-Erzeuger (Code, belegt)

Alle Schreibzugriffe auf Sim-Positionen laufen über diese Stellen:

| Stelle | Wert kommt aus | Endlich, solange … |
|---|---|---|
| `src/render3d/simSource.ts:710-713` | `stepEnemyMovement` → `soa.x/y/vx/vy` | Eingaben endlich (unten geprüft) |
| `src/render3d/simSource.ts:733-739` | Boss `b.x += b.dirX·speed·dt`, danach `clampWorld` | `b.x`, `dirX`, `speed`, `dt` endlich; `dirX = ddx/dist` nur bei `dist > 0.0001` |
| `src/render3d/simSource.ts:814-844` | `spawnAt` → `clampSpawnPoint` | Spawn-Position/Ringwinkel endlich |
| `src/sim/systems-movement.ts:stepEnemyMovement` | `x0 + (move·speed + vx + sep·speed·1.2)·dt`, dann `clampWorld` | siehe Kandidaten-Audit: Normalisierung `hypot(...) || 1`, Separation mit `fallbackDir`, `clampKnockbackSpeed` |
| `src/render3d/simSource.ts:1378-1412` (`mirrorRenderView`) | `pxToM(soa.x/y)` bzw. `PARK_M` | SoA endlich; tote/leere Slots = `PARK_M` (‑1000, finit) |

Damit ist die Rechenkette vollständig: **es gibt keinen beobachteten
Erst-Erzeuger**. Die Stellen, die NaN nur *weiterreichen* würden
(`knockbackVector`, `stepPlayerMovement`-Schwelle, `clampWorld`,
`clampKnockbackSpeed`), bekommen im Bind-Pfad nachweislich endliche Eingaben
(Bot: `cos/sin·0,6`, `dt=1/60`, `speed=64`, `terrainFactor=1`; Spawn- und
Boss-Pfade endlich; Separation NaN-sicher). Die Behauptung der Vorgänger-Lane
(„Sim-Entität mit NaN im Bot-Drift“) ist damit widerlegt: ihre eigene
Drift-Aufzeichnung zeigt 0–1 lebende Gegner und keinen Kampf/knockback.

**K2-Urteil: kein reproduzierbarer Erst-Erzeuger in `src/sim/` (oder im
Bind-Bridge-Code) → kein Quell-Fix.** Ein zusätzlicher Guard wäre der im
Briefing verbotene Blind-Fix („einen zweiten Guard zu bauen ist KEIN Fix“).
Der dokumentierte Endgame-NaN der Perf-Lane ist damit **nicht** als
Sim-Positions-NaN bestätigt; seine `heightNearest`-NaN-Aufrufe stammen aus dem
Probe-Aufbau (Pose-Pin/30×-Shim + Messfenster), nicht aus einer belegten
Sim-Entität.

## K3 — Regressionstest (kein src-Fix, weil kein Repro)

`tests/sim-nan-quelle.test.ts` pinnt die Invariante, die der Auftrag fordert:

1. **Erzwungene Randbedingungen einzeln:** 0-Länge-Richtung
   (`stepPlayerMovement` dx=dy=0 → Position unverändert, `moving=false`),
   0-Abstand-Knockback (`knockbackVector` → `{0,0}`), 0-Abstand-Separation
   (`separationPush`/`resolveCrowdSeparation` → UID-Fallback endlich),
   Projektil mit Ziel exakt auf eigener Position (kein `atan2(0,0)`-NaN).
2. **Determinismus-Vertrag:** Seed 90210, `combat: true`, **6 000 Ticks**
   (≥ 5 000), bei Tick 240 ein **400er-`bog_rat`-Burst** am Ring; jede
   Koordinate von Spieler, Gegnern, Bossen **und** der Meter-Sicht
   (`simView.enemies`, die Guard-Eingabe von `heightNearest`) muss endlich
   bleiben. `maxEntities ≥ 360` verhindert einen vakuumen Test (Kampf tötet
   im Spawn-Tick schon die ersten Treffer: 398 von 400 gemessen).

Der Test ist **grün ohne Codeänderung** (Ist-Zustand = Soll): er ist der
Regressionsschutz für K4 (Guard-Fälle 0) und schlägt an, sobald eine künftige
Änderung doch einen nicht-finiten Erst-Erzeuger einführt. Es wurde bewusst
**keine** Assertion an ein gemessenes Fehlverhalten angepasst und **keine**
`src/sim/`-Datei geändert (Erhalt: Sim-/Determinismus-Pins unverändert).

```
$ npx vitest run tests/sim-nan-quelle.test.ts
Test Files 1 passed | Tests 5 passed   (davon der 6 000-Tick-Burst-Lauf)
$ npx tsc --noEmit   → rc 0
```

## K4 — Nachher-Drift (10 min, Ende-zu-Ende)

Identischer Messaufbau wie K1 (`--mode drift --minutes 10`, echter
`?sim=bind`-Entry, Bot, Kampf an, keine Pins/Shims), nach dem K3-Commit.
**`src/sim/` ist unverändert** (kein Fix, weil kein Repro) — der Lauf belegt
die Erhalt-/Regressionsseite, nicht einen Vorher/Nachher-Effekt.

| Größe | K1 vorher (`k1-drift-10min.json`) | K4 nachher (`k4-nachher-10min.json`) |
|---|---|---|
| Laufzeit | 602 s | 602 s |
| per Tick geprüfte Sim-Ticks | 32 013 | 24 406 (Host-Last, Frame-Drops) |
| erster NaN | **keiner** | **keiner** |
| nicht-finite Guard-Eingaben (`heightNearest`) | 0 / 301 Samples | **0 / 301 Samples** |
| JS-Fehler | 0 | **0** |
| Frame-Loop | lebt (+455/1,5 s) | **lebt (+497/1,5 s)** |
| Sim-Tick Ende | 32 177 | 24 666 |
| Spieler-Bewegung | x 1247,7–2847,6 px | x 1247,7–2847,6 px, y 2048–3648 px |
| lebende Gegner (min/max) | 0 / 6 | 0 / 7 |
| `heightNearest` an Spielerposition | 0,123–0,371 m | 0,123–0,371 m |
| Renderer | Mesa Intel (RPL-S) | Mesa Intel (RPL-S), kein SwiftShader |

**Guard-Treffer = 0 (begründet):** `finiteAxis` in `worldfield.ts` verzweigt
ausschließlich auf `Number.isFinite(v)` — eine Ersetzung kann nur bei
nicht-finiten Eingaben passieren. Die Probe hat über **24 406 Ticks** jede
Sim-Koordinate (Spieler, Gegner, Bosse) und über 301 Samples die tatsächliche
`heightNearest`-Eingabe geprüft: **0 nicht-finite Werte**. Damit ist die Zahl
der `finiteAxis`-Ersetzungen im Lauf strukturell 0; ein Zähler im Guard wäre
ein src-Edit am fremden Claim und wurde bewusst **nicht** eingebaut.

## Offene Punkte

- **Bot-Drift-Szene ist kein NaN-Erzeuger** (20-min-Limit, 62 529 Ticks per
  Tick geprüft, plus 71 944 deterministische Ticks). Die Aussage der
  Vorgänger-Lane („Sim-Entität mit NaN im 10-min-Drift“) ist mit dieser Probe
  **nicht bestätigt**; ihre eigene Drift-Aufzeichnung zeigt 0–1 lebende Gegner
  (kein Kampf-/Knockback-Pfad).
- Der dokumentierte NaN-Stressfall ist der **Endgame-Burst** (500 Gegner,
  Debug-Spawn). In K2 mit **1 000 Gegnern** + Kampf über 7 200 Ticks geprüft:
  0 NaN, 0 JS-Fehler (`k2-burst-1000.json`). Ein src-Fix folgt nur bei
  belegtem Erst-Erzeuger — es gibt keinen.
- **Empfehlung (kein Fix):** Tritt in einem künftigen Lauf doch eine nicht-finite
  Sim-Position auf, ist der Erstkontakt mit
  `node scripts/m11-sim-nan-quelle-probe.mjs --mode drift --tag <name> --minutes 10`
  in einem Schritt belegbar: die Probe stoppt beim ersten NaN und dumpt
  Entität/Felder/hp/Tick/letzte 20 Events plus die Nachbar-Slots.
- **Empfehlung an die Perf-Lane:** Die 855 232 `heightNearest`-NaN-Aufrufe aus
  `m11-perf-endgame-burst-budget.md` sind **nicht** als Sim-Positions-NaN
  bestätigt. Sie sollten ohne die dortigen Mess-Shims (Pose-Pin +
  `timeScale`-Patch) nachgemessen werden; die Sim-Quelle liefert in Bot-Drift
  und 1 000er-Burst ausschließlich endliche Koordinaten.
- **Latentes Risiko (bewusst nicht gefixt):** `knockbackVector`,
  `stepPlayerMovement` (Schwelle `len < 0.001`), `clampWorld` und
  `clampKnockbackSpeed` **propagieren** NaN, wenn sie je nicht-finite Eingaben
  bekommen. Ein Guard dort wäre nur mit einem reproduzierbaren Erst-Erzeuger
  zulässig (Briefing: „einen zweiten Guard zu bauen ist KEIN Fix“); der
  Regressionslauf `tests/sim-nan-quelle.test.ts` schlägt an, sobald ein
  solcher Pfad entsteht.

## Abschluss (K5)

| Karte | Commit | Ergebnis |
|---|---|---|
| #31186 K1 Repro/Negativbeleg | `45d855e6` | 10/20-min-Drift + 72k-Tick-Replay: **0 NaN**, 0 JS-Fehler; `vorher.json` |
| #31187 K2 Rechenkette | `d1fc866a` | 1 000er-Endgame-Burst/7 200 Ticks: 0 NaN; Erst-Erzeuger-Audit (Datei:Zeile) |
| #31188 K3 Regressionstest | `57ecf43b` | `tests/sim-nan-quelle.test.ts` 5/5 grün, kein src-Fix (kein Repro) |
| #31189 K4 Nachher-Drift | `edd5c51a` | 10 min: 0 NaN, 0 JS-Fehler, Loop lebt, Guard-Eingaben 0 |
| #31190 K5 Doku/Abschluss | dieser Commit | Doku + `.lane-done`; tsc/build/volle Suite grün |

**Abnahmekriterien (ehrlich):**
- K1-Beleg **negativ**: kein NaN im harten 20-min-Limit (62 529 Ticks per Tick
  geprüft) und im deterministischen 72 000-Tick-Replay — dokumentiert statt
  „NaN erfunden“; Beleg `~/games/.evidence/m11-sim-nan-quelle/vorher.json`.
- Ursache: **kein Erst-Erzeuger** in `src/sim/`/Bind-Bridge nachweisbar;
  Rechenkette + alle Schreibstellen sind im Doku-Abschnitt K2 tabelliert.
- Fix: **keiner** — Briefing verbietet Blind-Fix; `src/sim/` unverändert,
  Sim-/Determinismus-Pins unverändert grün.
- Nachher-Drift 10 min: **0 NaN, 0 JS-Fehler, Loop lebt, Guard 0** ✓.
- `src/render3d/*` und `tests/render3d-worldfield-nan-halt.test.ts`
  **unangetastet** (`git diff <merge-base> --name-only` enthält keine
  render3d-Datei) ✓.
- Nicht-Reproduzierbarkeit: Negativ-Beleg + Empfehlung statt Blind-Fix ✓.

**Grün-Nachweis K5:**

```
$ npx tsc --noEmit                          → rc 0
$ npx vitest run --maxWorkers=6             → Test Files 522 passed | Tests 5509 passed (rc 0)
$ npm run build                             → rc 0 (nur bekannte Chunk-Größen-Warnung)
$ npx vitest run tests/sim-nan-quelle.test.ts → 5 passed
```

Geänderte Dateien dieser Lane: `scripts/m11-sim-nan-quelle-probe.mjs`,
`tests/sim-nan-quelle.test.ts`, `docs/lanes/m11-sim-nan-quelle.md`,
`.lane-done`, `.opencode/board.json`. **Keine `src/`-Datei geändert.**

