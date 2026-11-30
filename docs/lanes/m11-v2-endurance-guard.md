# Lane m11-v2-endurance-guard

**Ziel (Dom 20:40Z, M11-gate-Vorarbeit):** Es existiert kein 30-min-Endurance-Beleg auf dem
render3d-Pfad — die v1-Tools (`m10-fullrun-guard.mjs`, `perf.mjs`) laufen auf dem 2D-Entry.
Diese Lane baut die erste v2-Gate-Infrastruktur + Attributions-Befund und **endet mit
Fix-Empfehlungen** (Regel „Messen → sofort Fixen“; dieses Thema hat keine zweite Lane).

**Board:** #23441 (K1 Skript) · #23442 (K2 Guard-Lauf + Attribution) · #23443 (K3 Tests) ·
#23444 (K4 Befund/Fix-Empfehlungen) · #23445 (K5 .lane-done).
**Commits:** f5e3968a (K1+K3), 89d854a4 (K2 + Doku-Teil 1), 7ffb9c6c (K4 + Befund/Fix-Empfehlungen),
Review-Fixes + K5 (dieser Commit-Bereich, siehe .lane-done).

## K1 — scripts/m11-v2-fullrun-guard.mjs (NEU)

- **30-min-Sim (timeScale 30) auf dem render3d-Entry** `/src/render3d/index.html?sim=bind&res=host`
  (echte Sim-Kette, fester Seed 90210, Player-Bot; native Stufe 1280×720 = `?res=host`).
- **Technik** (Muster `scripts/m11-zielszene-m25-probe.mjs`): Route-Interception von
  `src/render3d/simSource.ts` — **KEIN src-Edit** (fremder Claim). Der angehängte Harness-Patch
  - hebt die SimClock-Tick-Kappe 5 → 40 (Spiral-of-death-Schutz würde 30× kappen),
  - skaliert `advance(dt)` um 30 (gleicher Tick-Strom, Determinismus unberührt — nur mehr
    Ticks je rAF-Frame),
  - protokolliert Boss-Spawns (`spawnBossAt` → `{index, at}` in Sim-Sekunden) und Sim-ms/Frame.
- **Wiederverwendung:** `BOSS_SECONDS`, `evaluateGuardGates` aus `scripts/m10-fullrun-guard.mjs`
  (unverändert importiert), `rendererValid` aus `scripts/lf-renderer.mjs` + engere v2-Regel
  `v2RendererValid` (zusätzlich llvmpipe/software verboten; lf-renderer.mjs bleibt unangetastet).
- **Tore:** 6/6 Bosse bei 300–1800 s ±2 s · 0 JS-Fehler · Heap Minute 1 → Ende ≤ +15 % ·
  Renderer-Pflicht (iGPU, kein SwiftShader/llvmpipe/software).
- **Strukturell nicht prüfbare Tore — ehrlich als nicht-anwendbar markiert statt gefälscht:**
  `bosses-defeated`, `chests-6`, `victory-dawn` (Begründung mit Datei+Zeile: siehe K4 Befund A).
- **K2-Hooks im selben Skript:** Frame-Deltas je Poll-Fenster (p50/p95/max), `__lf3d.jsMs()` /
  `fx.jsMs()` / `post.renderMs()`, `renderer.info` (calls/tris/textures/geometries/programs),
  Heap retained (Minute 1 / 29 / Ende, CDP dreifach nach erzwungenem GC), Layer-A/B-Attribution
  (je Top-Level-Szenen-Kind draws/tris/frame-ms mit/ohne — reine Beleg-Hook-Messung).

## K3 — tests/v2-fullrun-guard.test.ts

12 Tests, rein logisch (kein Browser): Konstanten-Verträge (timeScale 30, 1800 s, 16,67 ms
Framebudget, geerbte Toleranzen ±2 s/+15 %/6 Truhen), strukturelle Gates + Notes, grüner
anwendbarer Lauf, Boss-Timing ±2 s, fehlender Boss, JS-Fehler-/Heap-Tore, Heap-null-Fall,
Renderer-Verdict (RPL-S ok; SwiftShader/llvmpipe/software/leer FAIL), `frameWindowStats`
Perzentile, `frameBudgetSharePct`. **12/12 grün, `npx tsc --noEmit` rc=0.**

## K2 — Guard-Lauf + Frame-/Speicher-Attribution

Zwei Läufe unter `flock /home/ai/games/.lf-perf.lock` (run1 = Pfad-Fix der Layer-Attribution,
run2 = finale Messung mit 250-ms-Poll):

| Tor | run2-Ergebnis | Verdict |
|---|---|---|
| bosses-6-timing | 6/6 bei exakt 300/600/900/1200/1500/1800 s | **PASS** |
| js-errors-0 | 0 pageerror/console.error | **PASS** |
| heap-growth | 139,2 → 131,7 MB = **−5,4 %** | **PASS** |
| renderer-igpu | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` | **PASS** |
| bosses-defeated / chests-6 / victory-dawn | strukturell nicht prüfbar (K4 A) | nicht anwendbar |

- Sim: **36,6 Sim-Minuten in 75 s Echtzeit = 29,4×** (Ziel 30×), 1024 Gegner am Ende,
  Abbruch sauber nach Sim-Ziel + Attribution.
- Belege: `~/games/.evidence/m11-v2-endurance-guard/v2-fullrun-guard-run{1,2}.json`,
  Kontroll-Shots `m11-v2-endurance-min{01,15,29}.png` (voll gerenderte HD-2D-Szene: Boss-Banner
  „Moorkönigin“, Schwarm, Terrain, Props; Statuszeile „sim REAL x30 seed=90210 | 1024 enemies |
  calls 57 tris 363890“).

### Frame-/Speicher-Attribution (run2, Fenster = Sim-Minute, 6–8 Poll-Samples je Fenster)

| Fenster | frame p95 / max (ms) | JS gesamt avg (ms) | Sim-JS avg (ms, 30 Ticks) | fx-JS avg (ms) | Post-Pass avg (ms) |
|---|---|---|---|---|---|
| Minute 1 | 16,8 / 16,8 | 2,54 | 0,75 | 0,01 | 0,95 |
| Minute 15 | 16,8 / 16,8 | 7,05 | 5,48 | 0,00 | 0,81 |
| **Minute 25** | **16,8 / 16,8** | **4,46** | **3,12** | 0,00 | 0,65 |
| Minute 29 | 33,2 / 33,3 † | 5,31 | 3,55 | 0,01 | 0,82 |

† Mess-Artefakt: das Minute-29-Fenster enthält die In-Loop-Heap-Messung (3× erzwungener GC) —
die 33-ms-Spitzen sind GC des Messharns, kein Spiel-Stillstand (Minute 1/15/25 zeigen max 16,8 ms).
`postMs`/`jsMs`-max-Werte (319/340 ms) sind Rollende-Maxima-since-Boot (Shader-Kompilierung beim Boot).

**Renderer-Budget Minute 25 (native Stufe 1280×720):** 57 Draw-Calls, 363 896 Dreiecke,
42 Texturen, 37 Geometrien, 23 Programme. Gegner-Billboards sind instanced und seehr günstig:
**1 Call / 2048 Dreiecke** für 1024 Gegner (+1 Call/2048 für Schatten-Quads).

### Layer-A/B-Attribution (Szenen-Kinder einzeln ausgeblendet, nach Sim-Ziel ≈ Minute 36,
Dichte Minute-25-äquivalent — `waveForMinute`-Cap 29 in simSource.ts; Baseline 58 Calls /
363 898 Dreiecke / 16,67 ms frame-avg):

| Szenen-Kind (Index, Typ) | ΔDraw-Calls | ΔDreiecke | Zuordnung |
|---|---|---|---|
| #20 Group | **33** von 58 Baseline-Calls (57 %) | **289 880 (80 %)** | Props/GLB-Kulisse (`scene.add(props.group)`, main.ts:579) |
| #1 DirectionalLight | 3 | 57 176 (16 %) | Schatten-Pass des Mond-Lichts (Shadow-Map-Draws) |
| #17 Group | 3 | 35 762 (10 %) | world.group — Terrain (`main.ts:402`) |
| #18 Group | 4 | 34 128 (9 %) | details.group (`main.ts:406`) |
| #21/#22 Mesh | je 1 | je 2048 (1 %) | Gegner-Billboards instanced + Schatten (`billboards.ts:609/623`) |
| #25 Group | 6 | 12 | fx.group (`fx.ts:821`) |

Begrenzung der Zuordnung: Szenen-Kinder tragen keine Namen — die Indizes sind über die
`scene.add`-Reihenfolge in main.ts zugeordnet (Hebel „Layer-Namen“ steht in K4 C).

## K4 — Befund + Fix-Empfehlungen

### Befund A (strukturell, blockiert das M11-gate inhaltlich): Das Sim-Bind-Pfad hat keinen Run-Sinn

Die Bind-Quelle `src/render3d/simSource.ts` bindet Wellen/Bewegung/Boss-Spawns, aber:
- **keinen Kampf** — `systems-combat` wird nicht importiert; Bosse spawnen (Z. 413,
  `stepBossDirector(this.bossFlags, elapsed, false, due)`) und bleiben lebendig; `bosses-defeated`
  ist damit auf dem v2-Pfad immer 0.
- **kein ChestSystem** — `src/sim/systems-chest.ts` existiert, ist aber nicht verdrahtet
  (`chests-6` immer 0).
- **kein Dämmerungs-Endspiel** — `dawn=false` (Z. 413, Kommentar: „die Bind-Quelle führt kein
  Dämmerungs-Endspiel“); es gibt keinen `resultReason`-Pfad und kein Results-Szenen-Äquivalent.

**Fix-Empfehlung (Fix-Job-Vorlage für die Disponentin):** einen „v2-Run-Source“-Hebel in
`src/render3d/simSource.ts` (oder neuer `runSource.ts`, gleiche Vertragsfläche `SimSource`):
`systems-combat` + `systems-chest` anbinden (Waffen-Auto-Bot wie v1-Guard: 6 Evos + 6 Passives),
`stepBossDirector(..., dawn=true, ...)` am 1800-s-Punkt, Sieg-/`resultReason`-Spiegel nach außen
(neues Beleg-Feld `__lf3d.simSource.result()`). Erwarteter Gewinn: die drei strukturellen Gates
des v2-Guards werden prüfbar → M11-gate „wie v1.0“ läuft vollständig auf dem render3d-Entry.
Schätzung: 1 Karte (Verkabelung, kein Balance-Touch — Sim-Kern bleibt Vertragsquelle).

### Befund B (Performance, Minute-25-Fenster, native Stufe 1280×720): kein System > 1/3 Framebudget

Frame p95 = 16,8 ms ≈ VSync-60-Hz-Budget (16,67 ms) — der Lauf ist frame-gebunden, nicht
last-gebunden; JS gesamt 4,46 ms bei **30-facher** Sim-Last. Kein Messwert überschreitet 1/3
Budget (5,56 ms) bei 1280×720:
- Sim (30 Ticks): 3,12 ms → **~0,10 ms/Tick** → nativ (~1 Tick/Frame) ≈ 0,1 ms (~0,6 % Budget).
- fx-JS ~0 ms, Post-Pass 0,65 ms (3,9 % Budget). Gegner-Billboards: 1 Call/2048 Tris (instanced).
- **Watchitems (unter 1/3, aber die GPU-Tris-Dominanz notieren):** Props/GLB-Kulisse 58 % der
  Calls und **80 % der Dreiecke** (33/57 Calls, 290k/364k Tris, Szenen-Kind #20 = `props.group`)
  sowie der Schatten-Pass des Mond-DirectionalLight (3 Calls, 57k Tris = 16 %). Bei 2560×1600
  (Geräte-Stufe native) skaliert genau diese Last mit der Fläche — das ist der erste Kandidat
  für das Geräte-Tor, nicht die Billboards.

**Fix-Empfehlungen (je Datei + Hebel + erwarteter Gewinn):**
1. **Props-LOD/Cull** (Datei `src/render3d/props.ts` + `propsGltf.ts`): Distanz-Cull/fade für
   ferne Prop-Instanzen und/oder Instancing der GLB-Draws (33 Calls → Ziel < 12). Erwarteter
   Gewinn: ~40–60 % der Dreiecke auf Gerätestufe; absichern gegen den Gerät-Beleg
   (`scripts/m11-proto-device.mjs`, 10-min-Thermik-Regel).
2. **Schatten-Pass begrenzen** (Datei `src/render3d/lights.ts`, Mond-DirectionalLight):
   Shadow-Map-Auflösung/Update-Takt (z. B. jede 2. Frame) oder Cull-Radius. Erwarteter Gewinn:
   ~16 % der Dreiecke + 3 Calls.
3. **Layer-Namen im Szenen-Graph** (Datei `src/render3d/main.ts` + Layer-Konstruktoren):
   `group.name = "props"|"world"|"details"|...` — die Layer-A/B-Attribution im Guard ist dann
   namentlich statt über `scene.add`-Reihenfolge zugeordnet (aktuelle Begrenzung in K2-Tabelle).
   Erwarteter Gewinn: Messqualität, kein Perf-Gewinn.
4. **Sim-ms-Hooks je System** (Datei `src/render3d/main.ts`, Muster `jsMs`/`post.renderMs`):
   Rolling-ms auch für `billboards.update`/`details.update`/`worldfield` — schließt die letzte
   Attribution-Lücke (Rest-JS = gesamt − sim − fx − post ≈ 0,7 ms). Erwarteter Gewinn:
   exakte ms/Frame-Anteile für die Lesbarkeits-Karten.

### Befund C (Beobachtung, nicht Tor): schwarze Quads im Minute-29-Shot

`shots/abnahme/m11-v2-endurance-min29.png` zeigt mehrere schwarze, untexturiert wirkende
Rechtecke im Feld (u. a. nahe Zaun-/Banner-Elemente). Kein Gate dieser Lane (Optik-Gate =
art-director/zielszene-Lanes), aber als Beobachtung für die Kulisse-Lanes notiert — ggf. gleiche
Klasse wie #8876 (Schwarz-Block-Regression).

### Befund D (Messharns, für Folgeläufe)

Minute-29-Fenster-Spitzen (33 ms p95) stammen aus der In-Loop-Heap-Messung (3× erzwungener GC)
und postMs/jsMs-Maxima sind Rollende-Maxima-since-Boot (Shader-Kompilierung beim Boot) — beim
Geräte-Tor sollte die Heap-Messung außerhalb der Frame-Fenster laufen. Kein Fix in dieser Lane
(Mess-Skript-Regel: 2 Edit-Iterationen erreicht).


## Belegpfade (außerhalb des Repos)

- `~/games/.evidence/m11-v2-endurance-guard/v2-fullrun-guard-run1.json` (run1)
- `~/games/.evidence/m11-v2-endurance-guard/v2-fullrun-guard-run2.json` (run2, final)
- `~/games/.evidence/m11-v2-endurance-guard/m11-v2-endurance-min{01,15,29}.png`
- Abnahme-Kopien im Repo: `shots/abnahme/m11-v2-endurance-min{01,15,29}.png`
- Logs: `~/tmp/m11-v2-endurance-guard-k2-run{1,2}.log`

## Review

Reviewer-Abnahme der Commits f5e3968a/89d854a4: **PASS** (2 Sollte-Befunde, behoben):
(1) `summary.passed` überschrieb das strenge Gesamturteil — jetzt top-level `passed` (streng)
und `passedApplicable` (Exit-Code-Basis) getrennt. (2) fx.group-Zeile der Attribution korrigiert
(#25, 6 Calls/12 Tris). Nits (Commit-Platzhalter, 57-vs-58-Calls-Referenz) ebenfalls behoben.
