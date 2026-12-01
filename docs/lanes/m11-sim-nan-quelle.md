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
`RealSimBindSource.prototype.stepTick` gepatcht und **nach jedem Sim-Tick**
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
| `drift` 10 min (`k1-drift-10min.json`) | 602 s | 32 177 | **keiner** | 0 / 6 | 0 | lebt (+455 Frames/1,5 s) |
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

## Offene Punkte

- **Bot-Drift-Szene ist kein NaN-Erzeuger** (20-min-Limit, 62 529 Ticks per
  Tick geprüft, plus 71 944 deterministische Ticks). Die Aussage der
  Vorgänger-Lane („Sim-Entität mit NaN im 10-min-Drift“) ist mit dieser Probe
  **nicht bestätigt**; ihre eigene Drift-Aufzeichnung zeigt 0–1 lebende Gegner
  (kein Kampf-/Knockback-Pfad).
- Der dokumentierte NaN-Stressfall ist der **Endgame-Burst** (500 Gegner,
  Debug-Spawn). Er wird in dieser Lane als erzwungene Randbedingung separat
  geprüft (K2); ein src-Fix folgt nur bei belegtem Erst-Erzeuger (K3).
