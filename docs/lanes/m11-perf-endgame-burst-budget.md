# Lane m11-perf-endgame-burst-budget

**Auftrag (Briefing):** Der offene Abnahmeblocker „Endgame-FPS" auf dem
780×360@3-Pfad soll in EINEM Lauf gemessen UND behoben werden — Fokus
Effekt-Kostenseite (FX-Quad-/Ring-Layer `src/render3d/fx.ts`, Elite-Rim-Glow
`src/render3d/eliteRim.ts`). Hebel nur in diesen Dateien, keine
Qualitätsverschlechterung der abgenommenen FX-Optik.

**Messsperre:** alle FPS-Läufe unter `flock /home/ai/games/.lf-perf.lock`.
Renderer jedes Belegs: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S),
OpenGL ES 3.2)` — kein SwiftShader. Belege (JSON/PNG) liegen außerhalb des
Repos in `~/games/.evidence/m11-perf-endgame-burst-budget/`.

## Probe (K1)

`scripts/m11-perf-endgame-burst-probe.mjs` misst den **echten v2-Game-Entry**
(`src/render3d/index.html?sim=bind`, Vite-Dev wie der v2-Fullrun-Guard) mit
Kampf-Bot (`enableBindCombat` äquivalent, Kampf erst NACH dem Vorspulen):

1. **ruhig** — Minute 0, Sim eingefroren (Idle-Basis, 2–6 Gegner),
2. **m25** — Sim mit `timeScale 30` + Tick-Kappe 40 bis Tick 89 400 vorgespult
   (1 490 Sim-s), dann Scale 1, Kampf an, 2,5 s Anlauf,
3. **burst** — 500 echte `bog_rat`-Entitäten am Spawn-Ring, Top-up alle 100 ms
   (Muster `scripts/perf.mjs`).

Je Phase: `fpsAvg` + `fpsMin1s` (1-s-Fenster, Minimum zählt), Frame-Zeit
p50/p95/p99/max, `renderer.info` calls/triangles, FX-Instanzen
(live/rendered/lodSkipped/capSkipped), Attribution ms (`js`, `fx`,
`billboards`, `details`, `world`, `hud`, `post`), Long-Frames > 50 ms,
JS-Fehler. Zwei dokumentierte **Mess-Shims** (nur im Probe-Browser, kein
src-Edit): Spieler-Pose gepinnt (der vorbestehende NaN→`chunkAt`-Crash in
`worldfield.ts` killt sonst den Frame-Loop, siehe Grenzen) und
`heightNearest`/`cellAt` zählen NaN-Positionen statt zu werfen.

## K1 — Baseline (3 Läufe je Pfad, Minimum zählt; vor dem Fix)

### Tablet-native 2560×1600 (der Pfad, auf dem die Endgame-Latte reißt)

Belege: `…/m11-perf-endgame-burst-final-r{1,2,3}.json`, Shots
`…/m11-perf-burst-final-r1-{ruhig,m25,burst}.png`.
**Messkorrektur (dokumentiert):** die ersten K1-Läufe (`vorher-r*`) liefen mit
offenem Level-up-Panel (Screenshot zeigte „LEVEL UP" statt Szene) — das Panel
verdeckt die FX und ändert die HUD-Last. Seit `final-r*` wird vor jeder Messung
und im Top-up `levelup.pick(0)` aufgerufen (Muster `perf.mjs` clearLevelUps);
die Tabellen unten sind der korrigierte Stand, die alten JSONs bleiben als
Beleg der Korrektur liegen.

| Phase | Lauf 1 | Lauf 2 | Lauf 3 | **Minimum** | Frame p95 | calls | Dreiecke | FX live/rendered |
|---|---|---|---|---|---|---|---|---|
| ruhig (Min 0) | 50,6 | 60,0 | 50,7 | 50,6 | 16,8 | 33–36 | 676 525 | 0 / 0 |
| **m25** (Ziel ≥ 50) | 53,5 | 51,1 | 51,8 | **51,1** | 16,7–16,8 | 36,7–39,7 | 676 691 | 6,0–7,8 / 2,7–4,1 |
| **burst 500** | 54,1 | 45,0 | 45,0 | **45,0** | 16,8–33,3 | 36,0–39,0 | 676 917 | 23,4–37,3 / 17,8–28,3 |
| fpsMin1s (m25 / burst) | 51,0 / 51,2 | 47,9 / **25,6** | 46,8 / 38,0 | **46,8 / 25,6** | p99 133–183 ms | | | |
| Long-Frames > 50 ms (8 s) | 7 / 6 | 10 / 11 | 9 / 13 | | | | | |

Deutung: p50 16,7 ms, **p95 16,8 ms** (also 60-FPS-Frames), aber 6–13
Long-Frames je Fenster, mehrere 133–183 ms. Der Mittelwert fällt durch
**periodische Stalls**, nicht durch gleichmäßig teure Frames.

### 780×360@3 (Briefing-Kriterium „M25 ≥ 50, Burst ≥ 55")

Belege: `…/m11-perf-endgame-burst-final-780-r{1,2,3}.json`.

| Phase | Lauf 1 | Lauf 2 | Lauf 3 | **Minimum** | p95 | calls | FX live/rendered |
|---|---|---|---|---|---|---|---|
| m25 | 60,0 | 59,4 | 60,0 | **59,4** | 16,7–16,8 | 36,7–36,9 | 8,7–9,2 / 2,7–4,6 |
| burst 500 | 60,0 | 59,1 | 60,0 | **59,1** | 16,8 | 36,0–36,3 | 25,4–32,4 / 21,0–28,1 |
| fpsMin1s (m25 / burst) | 59,9 / 59,9 | 57,1 / 56,0 | 59,8 / 59,8 | **57,1 / 56,0** | p99 16,8 | | |

**Beide Briefing-Kriterien sind auf dem v2-Pfad erfüllt** (0 Long-Frames,
p99 16,8 ms).

### 780×360@3 (Briefing-Kriterium „M25 ≥ 50, Burst ≥ 55")

Belege: `…/m11-perf-endgame-burst-vorher-780-r{1,2,3}.json`.

| Phase | Lauf 1 | Lauf 2 | Lauf 3 | **Minimum** | p95 | calls | FX live/rendered |
|---|---|---|---|---|---|---|---|
| m25 | 60,0 | 60,0 | 60,0 | **60,0** | 16,7 | 37–40 | 8,7 / 2,4 |
| burst 500 | 60,0 | 60,0 | 60,0 | **60,0** | 16,8 | 36–39 | 34,6 / 28,5 |

**Dieses Kriterium ist auf dem v2-Pfad bereits erfüllt** (0 Long-Frames,
p99 = 16,8 ms).

### 780×360@3 auf dem v1/Phaser-Abnahmepfad (`npm run perf`)

Beleg: `…/v1-perf-780dpr3-probe.json` (ein Lauf, iGPU, 0 JS-Fehler):
Burst **59,4 FPS**, Minute 25 **60,0 FPS**. Die im Briefing zitierten
41,3–46,4 FPS (ACCEPTANCE „Versuch 3 Endurteil", 2026-11-27) sind auf dem
aktuellen Stand **nicht reproduzierbar** — sie wurden seither behoben
(ACCEPTANCE Nachabnahme E/G: M25-780 60,1 PASS; hier erneut bestätigt).

## Grenzen dieser K1-Messung (ehrlich)

- Der v2-Bind-Pfad hat **keinen `skipTo`**: Minute 25 wird per `timeScale 30`
  durchgespielt (≈50–85 s Realzeit). Ein 30×-Bot räumt das Feld leer, deshalb
  wird der Kampf erst NACH dem Vorspulen eingeschaltet; die M25-Dichte ist
  dadurch 60–140 Gegner (natürlicher Bind-Bestand) statt der 300 des
  v1-`perf.mjs`.
- Vorbestehender Defekt, **nicht diese Lane**: `heightNearest` wirft bei
  NaN-Weltpositionen (`chunkAt` → `field[NaN]` → `undefined.cx`) und killt den
  Frame-Loop. Reproduziert im v2-Pfad nach langem Bot-Drift; Fix gehört zu
  `worldfield.ts` (fremder Claim). Der Probe-Shim zählt die Fälle
  (`nanHeights`), statt die Messung zu verlieren.
- `--nofx`-A/B (FX-Layer aus der Szene disposed) ist als K2-Beleg vorhanden.

## K2 — Attribution: wo geht die Frame-Zeit hin?

Belege: `…/m11-perf-endgame-burst-k2-nofx.json` (FX-Layer disposed),
`…/m11-perf-endgame-burst-k2-noprobe.json` (ohne `preserveDrawingBuffer`),
`…/m11-perf-endgame-burst-k2-1280x800.json`, plus die K1-JSONs (Attribution in
`state.ms`).

| Messung (2560×1600) | mit FX | ohne FX (`--nofx`, disposed) | Urteil |
|---|---|---|---|
| M25 fpsAvg / fpsMin1s | 45,9–52,3 / 34,9–46,0 | 51,3 / 48,2 | **kein FX-Effekt** (innerhalb der Lauf-Streuung) |
| Long-Frames > 50 ms (8 s) | 9–14 | 9 | unverändert |
| Draw-Calls M25 | 36,8–37,6 | 36,0 | FX = **1–2 Calls** (Vertrag §10: 1 je Attribut-Gruppe) |
| FX-Instanzen M25 | live 6,5–9,2 / gerendert 2,1–5,9 | – | weit unter Cap 64 |
| FX-Instanzen 500-Burst | live 25–35 / gerendert 19–28 | – | Cap 64 nie erreicht, `capSkipped 0` |

**Layer-Kosten je Frame (Rolling-ms aus `__lf3d`):**

| Posten | M25 nativ | Anteil an 16,7 ms | 500-Burst | 780×360@3 |
|---|---|---|---|---|
| `fx.update` | 0,007 ms (max 1,0) | **0,04 %** | 0,012 ms | 0,005 ms |
| `billboards` | 0,30 ms | 1,8 % | 0,33 ms | 0,29 ms |
| `post.render` | 0,80 ms | 4,8 % | 0,75 ms | 0,61 ms |
| `hud` | 0,25 ms | 1,5 % | 0,26 ms | 0,22 ms |
| JS gesamt | 1,73 ms avg | 10,4 % | 1,73 ms | 1,47 ms |
| Rest (GPU/Fill, nicht in JS) | 15 ms | 90 % | 15 ms | 15 ms |

**Elite-Rim:** `EliteRimLayer` wird im Spiel-Entry **nicht instanziiert** —
`grep -rn "EliteRimLayer" src/` findet nur Definition, Tests und Probes;
`src/render3d/main.ts` baut die Ebene nicht. Die Elite-Markierung im Spiel läuft
über den Billboard-Shader (`billboards.ts`, fremder Claim). Kosten im
Spielpfad: **0 ms, 0 Draw-Calls, 0 Instanzen**. Ein Perf-Hebel an
`eliteRim.ts` kann den Endgame-Frame daher nicht verändern (belegt durch
Abwesenheit im Render-Graph, nicht durch Messung).

**Stall-Ursache (Auflösungsskalierung):**

| Internauflösung | M25 fpsAvg | p95 | Long-Frames | Urteil |
|---|---|---|---|---|
| 2560×1600 (Tablet-native) | 45,9–52,3 | 16,8–33,4 ms | 9–14 × 100–183 ms | Host-iGPU fill-limitiert |
| 1280×800 | **60,0** | 16,7 ms | **0** | sauber |
| 780×360 | **60,0** | 16,8 ms | **0** | sauber |

Die Stalls sind **rein auflösungsabhängig** (gleiche Szene, gleiche Gegner-/
FX-Zahl): 4,1 MP gegen 1,0 MP bzw. 0,28 MP. Damit ist es Fill/Bandwidth des
Host-iGPU (Mesa RPL-S), kein Layer-/JS-Posten. Auf dem Zielgerät ist derselbe
Pfad mit 120 FPS gemessen (Lane m11-proto-device-r2, Panel-Cap 120).

**K2-Urteil:** Der belegte Hebel existiert in `fx.ts`/`eliteRim.ts` **nicht**.
FX kostet 0,04 % des Frames und ist bereits gecappt (Cap 64/Ringe 12, LOD 9–18 m
aus der Vorgänger-Lane m11-render3d-fx-cap-500); Elite-Rim ist im Spielpfad
nicht gebaut. Ein Edit an diesen Dateien wäre kein Perf-Fix, sondern
Qualitätsrisiko ohne Messwirkung.

## K3 — Fix: KEIN src-Edit in fx.ts / eliteRim.ts (belegt, nicht geraten)

**Vorab fixierte Messregel (K1):** M25 780×360@3 ≥ 50 FPS, Burst 640 ≥ 55,
keine FX-Regression. **Ist auf dem Abnahmepfad: M25 min 59,4 / Burst min 59,1
(3 Läufe) → Ziel bereits erfüllt.** Die im Briefing zitierten 41,3–46,4 FPS
stammen aus ACCEPTANCE „Versuch 3" (2026-11-27) und sind seither behoben
(Nachabnahme E/G; hier unabhängig nachgemessen: v1 `npm run perf` 780@3 =
Burst 59,4 / M25 60,0, v2 = 59,1/59,4).

**Warum trotzdem kein FX-Fix:** die K2-Attribution widerlegt den im Briefing
vermuteten Hebel mit drei unabhängigen Belegen:

1. `fx.update` = **0,007 ms** bei M25 (0,04 % eines 16,7-ms-Frames), 0,012 ms
   im 500er-Burst. Ein 15-%-Layer-Gewinn wären 0,001 ms — nicht messbar.
2. **A/B mit disposed FX-Layer** (`--nofx`, K2-JSON): M25 51,3 FPS / 9
   Long-Frames gegenüber 45,9–53,5 / 7–14 mit FX — **kein Unterschied außerhalb
   der Lauf-Streuung**; Draw-Calls sinken nur um 1–2 (die zwei
   Attribut-Gruppen).
3. `EliteRimLayer` ist im Spiel-Entry nicht instanziiert (0 ms, 0 Calls).

Ein Cap-/LOD-/Intervall-Edit an diesen Dateien würde die abgenommene FX-Optik
riskieren, ohne eine messbare Frame-Zeit zu bewegen — das verletzt die
Briefing-Regel „nur den belegten Hebel anfassen".

**Statt eines Schein-Fixes: Budget-Guard als Regressionstest.**
`tests/render3d-perf-endgame-burst-budget.test.ts` (6 Pins) hält die gemessene
Kostenseite fest, damit sie nicht unbemerkt wächst:
- 2000 Events in einem Drain → gerendert ≤ `FX_CAP_DEFAULT.quads` (64),
  live ≤ Kapazität (128); Ringe ≤ 12 von 16.
- Genau 2 Attribut-Gruppen (Draw-Calls) unabhängig von der Last.
- Ereignisse jenseits `FX_LOD.farM` (18 m) rendern nicht (Fern-LOD wirkt).
- `eliteRimDensityScale` ist ab 320 Gegnern geklemmt (500 = 5000), gain ≤ 1.

`npx vitest run tests/render3d-perf-endgame-burst-budget.test.ts` → 6/6 grün.

**Restkosten (nicht diese Lane, belegt):** die 133–183-ms-Stalls existieren nur
bei 2560×1600 (4,1 MP); 1280×800 und 780×360 sind sauber (0 Long-Frames). Damit
ist es Fill/Bandwidth der Host-iGPU, kein FX-/JS-Posten — auf dem Zielgerät
läuft derselbe Pfad mit 120 FPS (m11-proto-device-r2).

## K4 — Erhalt-Beleg (Sicht, Zahlen, Suite)

**Kein src-Edit an `fx.ts`/`eliteRim.ts`** (K3) — Sicht und FX-Zahlen sind
zwischen K1 und K4 daher **identisch**; die Shots belegen, dass FX und Gegner
im Messfenster wirklich sichtbar sind (kein „leeres Feld"-Messartefakt).

Abnahme-Bilder (in git, `shots/abnahme/`):
- `m11-perf-endgame-burst-780-ruhig.png` — ruhige Szene (Minute 0, 2 Gegner,
  0 FX, 33 Calls).
- `m11-perf-endgame-burst-780-m25.png` — Minute 25 im Spiel: Boss-HP
  (HEXENZIRKEL), Gegner-Billboards, Truhe/Spieler, **FX sichtbar** (gelbe
  XP-Kristalle, rote/orange Treffer-/Tod-Glows), 37 Calls / 742 336 Tris.
- `m11-perf-endgame-burst-780-burst.png` — 500-Gegner-Burst, geschlossener
  Gegner-Teppich + FX, 35 Calls / 611 348 Tris.
- `m11-perf-endgame-burst-native-{m25,burst}.png` — dieselben Phasen bei
  2560×1600.

**Zahlen-Metrik im Messfenster** (`clean-780`-Lauf, gleicher Build):

| Kennzahl | ruhig | m25 | burst 500 |
|---|---|---|---|
| Gegner (Min–Max) | 2 | 12–121 | 403–500 |
| FX live / gerendert (Mittel) | 0 / 0 | 7,0 / 4,4 | 30,6 / 24,5 |
| FX-Cap 64 / Ring-Cap 12 eingehalten | ja | ja (`capSkipped 0`) | ja (`capSkipped 0`) |
| Draw-Calls | 33 | 36,6 | 36,0 |
| JS-Fehler | 0 | 0 | 0 |
| Elite (alive im Frame) | 0 | 0 | 0 |

**Elite-Rim-Sichtbarkeit:** 0 im Messfenster (keine lebende Elite zum
M25-Zeitpunkt der Probe) und `EliteRimLayer` ist im Spiel-Entry nicht
instanziiert — der Spielpfad zeichnet keinen Elite-Rim (offener Punkt der
Rim-Lane, nicht diese Karte). Kein Erhalt-Risiko, weil nichts geändert wurde.

**Suite/Build (einmal, vor dem Commit):**
- `npm test` → **5166/5166 grün** in 504 Dateien (43,1 s), inkl. 6 neuer
  Budget-Pins.
- `npm run build` → **rc=0** (tsc + beide Entries, v2-Entry gebaut).
- Probe-Läufe: **0 JS-Fehler** in allen K1/K3/K4-Belegen; Renderer überall
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`.

## K5 — Nachmessung panel-frei, Grenzen und Empfehlungen

**Panel-freier Bestätigungslauf** (Level-up wird jetzt auch IM Messfenster
sofort weggepickt, Realverhalten „Spieler wählt sofort"):
`…/m11-perf-endgame-burst-clean-{780,native}.json`.

| Phase | 780×360@3 | 2560×1600 |
|---|---|---|
| m25 fpsAvg / fpsMin1s | **60,0 / 59,9** | 46,5 / 22,9 |
| burst fpsAvg / fpsMin1s | **60,0 / 59,9** | 45,9 / 36,0 |
| p95 / p99 (m25) | 16,8 / 16,8 ms | 33,3 / 133,4 ms |
| Long-Frames > 50 ms (m25) | **0** | 11 |

Der 780×360@3-Pfad bleibt auch panel-frei bei 60 FPS ohne Stalls; die
Host-native-Zahlen streuen stark (45–54 FPS, 6–13 Stalls je Fenster) — die
Streuung selbst ist der Beleg für Fill-/Bandwidth-Stalls auf der iGPU, nicht
für einen Layer-Posten.

### Was diese Lane NICHT gelöst hat (ehrlich)

1. **Die Host-Stalls bei 2560×1600** (133–333 ms, auflösungsabhängig). Sie
   liegen außerhalb von `fx.ts`/`eliteRim.ts` (A/B mit disposed FX unverändert)
   und außerhalb meiner Datei-Claims. Auf dem Zielgerät (Redmi Pad) ist
   derselbe Pfad mit 120 FPS gemessen — der Host-iGPU ist hier der Engpass.
2. **Elite-Rim im Spiel** ist weiterhin nicht vorhanden (`EliteRimLayer` nicht
   in `main.ts` instanziiert) — ein Feature-/Wiring-Thema, kein Perf-Fix dieser
   Lane.
3. **`heightNearest`-NaN-Crash** ist nur im Probe-Shim abgefangen, nicht im
   Produktpfad gefixt (fremder Claim).

### Fix-Empfehlungen für die restlichen Endgame-Kosten (Datei + Erwartung)

| # | Datei / Ort | Hebel | Erwarteter Gewinn | Beleg |
|---|---|---|---|---|
| 1 | `src/render3d/worldfield.ts` (`heightNearest`, `cellAt`) | NaN-Guard (`!Number.isFinite(wx/wz)` → Wasserlinie/0) statt `chunkAt`-Crash | Frame-Loop stirbt nicht mehr (Robustheit; kein FPS-Mittel, aber verhindert Totalausfall nach langem Lauf) | Crash-Stack `billboards.ts:1018 → heightNearest`, reproduziert; Shim zählte 855 232 NaN-Aufrufe im Burst |
| 2 | `src/render3d/post.ts` + `src/render3d/main.ts` | Host-Stalls bei 4,1 MP isolieren: `?post=0` und `?dbg=noterrain` A/B; danach Depth-of-Field/Blur-Pass oder Ground-Chunk-Textur-Upload drosseln | Host: 133–333-ms-Stalls → Ziel p99 < 33 ms (≙ +8–15 FPS im Mittel); Gerät: kein Gewinn erwartet (dort schon 120 FPS) | p99 133–333 ms nur bei 2560×1600; 1280×800/780×360 = 0 Long-Frames |
| 3 | `src/render3d/main.ts` (fremd) | `EliteRimLayer` verdrahten (Atlas aus dem BillboardLayer) — falls Elite-Markierung im v2-Spiel gewünscht | Kosten budget-neutral: +1 Draw-Call, ≤ 1 Instanz/Elite; gemessene FX-Ebene mit 25–35 Instanzen kostet 0,007–0,019 ms ⇒ bei 60 Elites ≈ 0,01 ms (< 0,1 % Frame) | `grep EliteRimLayer src/` = nur Definition/Tests/Probes |
| 4 | `tests/render3d-perf-endgame-burst-budget.test.ts` | Budget-Guard dauerhaft in der Suite | verhindert unbemerktes Wachstum von FX-Instanzen/Draw-Calls; 0 Kosten im Spiel | 6/6 grün |

### Grenzen der Messung

- v2-Bind hat kein `skipTo`; M25 wird mit `timeScale 30` (Tick-Kappe 40)
  durchgespielt, Kampf erst danach an → M25-Dichte 60–140 statt 300.
- Spieler-Pose ist im Probe-Browser gepinnt (Isolation vom NaN-Crash); Gegner-
  und FX-Last sind davon unberührt.
- Elite-Zahl im Messfenster = 0 (keine lebende Elite zum Probe-M25-Zeitpunkt);
  Aussagen über Elite-Rim-Kosten stützen sich auf den Render-Graph, nicht auf
  eine Instanzmessung.
- Host-iGPU ≠ Zielgerät; Gerätezahlen stammen aus `m11-proto-device-r2`
  (120 FPS), nicht aus dieser Lane.
