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

Belege: `…/m11-perf-endgame-burst-vorher-r{1,2,3}.json`, Shots
`…/m11-perf-burst-vorher-r1-{ruhig,m25,burst}.png`.

| Phase | Lauf 1 | Lauf 2 | Lauf 3 | **Minimum** | Frame p95 | calls | Dreiecke | FX live/rendered |
|---|---|---|---|---|---|---|---|---|
| ruhig (Min 0) | 42,5 | 54,0 | 60,0 | 42,5 | 16,8 | 33 | 676 609 | 0 / 0 |
| **m25** (Ziel ≥ 50) | **45,9** | **52,3** | **49,7** | **45,9** | 16,8–33,4 | 36–38 | 676 691 | 6,5 / 3,6 |
| **burst 500** (Ziel ≥ 55) | **46,3** | **51,6** | **45,5** | **45,5** | 16,8–33,4 | 37 | 676 917 | 34,6 / 26,9 |
| fpsMin1s (m25 / burst) | 34,9 / 35,8 | 46,0 / 47,6 | 44,0 / 40,3 | **34,9 / 35,8** | p99 bis 166,7 ms | | | |

Der Befund deckt sich mit dem Briefing-Korridor (M25 41,3–46,4; fullrun-fpsMin
34,8–35,7). **Aber:** die Streuung ist groß (Lauf 2 misst 52,3), und die
Frame-Verteilung zeigt die eigentliche Ursache: p50 16,7 ms, **p95 16,8 ms**
(also 60-FPS-Frames), aber 9–14 Long-Frames > 50 ms je 8-s-Fenster, davon
mehrere 100–183 ms. Der Mittelwert fällt durch **periodische Stalls**, nicht
durch gleichmäßig teure Frames.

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
