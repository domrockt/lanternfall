# Lane m11-render3d-hero-gameentry-bind

**Ziel (Grafik-Todo 0.2, P0):** Held im Spielbild rendern — der Stub in main.ts
(`hero: () => ({ rendered: false, heightM: null, heightFrac: null })`, offener Punkt
m11-assets-mira-bind) wird durch die echte Hero-Quelle aus hero.ts ersetzt.
Rechnerische Zielgröße war belegt: 8,2–8,5 % Bildhöhe @ dist 25 (Kalibration
frac ≈ h·1.52/dist). Diese Lane liefert die Bindung + den Mess-Beleg.

**Karten:** #22165 (K1 hero.ts) · #22166 (K2 main.ts) · #22167 (K3 Probe) · #22168 (K4 Regression).

## K1 — HeroLayer-Export in hero.ts (Commit 016ee175)
- `HeroLayer` (neuer Export, nach `loadHeroSheetFromUrl`): lädt beide Sheets über
  den SSOT-Lade-Pfad (`FIGURE_SHEET_SOURCES` → `loadHeroSheetFromUrl`, inklusive
  `HERO_SOURCE_PATCHES` — Mira-Stiefel-Patch ist Teil des Bindens), hält je Held
  ein `HeroBillboard`, bindet den AKTIVEN je Frame via `bindHeroFromView`
  (Pose/Facing/Frame aus der Sim-Sicht).
- Vertrag: ohne geladenen Held ist alles No-Op (kein Entry-Crash, Muster Boss-
  Layer); Billboard erst ab der ersten Bindung sichtbar (kein Origin-Ghost);
  0 Allokation im Frame-Pfad (Bind-Scratch).
- Nur Konsum bestehender APIs; mockSim/simSource.ts unangetastet.
- Tests: `tests/render3d-hero-gameentry.test.ts` (No-Op-Vertrag, Lade-Fehler →
  `ready.failed`, Quelltext-Pins Lade-Pfad-SSOT).

## K2 — main.ts-Verkabelung (Commit 4c268266)
- Stub entfernt; `new HeroLayer(scene)` am Entry (feuer-und-vergessen, Warnung
  bei `ready.failed`), Bindung je Frame nach dem Boss-Sync:
  `heroLayer.update(sim, lights.lantern.position)`.
- `kamera.hero()` liest jetzt das aktive Billboard und projiziert live
  (Füße/Kopf → `heightFrac`, Muster `figures()`); ehrliches `rendered: false`
  bleibt NUR als Fallback ohne geladenen Held.
- Probe-API: `kamera.heroId`, `kamera.setHero(id)`, `kamera.heroReady`.
- Regression-Pins im Test: `props.updateMoonRim(camera)` und Look-at-Hook
  (`setLookAt`/`resolveSightLookAtFromStatus`) unangetastet.

## K3 — Probe (scripts/m11-hero-gameentry-probe.mjs)
Muster: m11-render3d-hero-probe (vite dev, Kael-Route aus
`~/games/.evidence/m11-kael-figures/…`) + m11-render3d-scene-probe (echter
Game-Entry `?sim=bind&res=host`, Seed 90210). Akzeptanzgrenze VOR der Messung
fixiert: `rendered === true` je Held, `heightFrac ∈ [0.08, 0.10]`, 0 NEUE
JS-Fehler, entmaskierter Renderer-String.

Ergebnisse (Game-Entry, Kamera `game` dist 25):
| Held | rendered | heightFrac | Band 8–10 % |
|---|---|---|---|
| kael | true | 8,46 % | ✔ |
| mira | true | 8,14 % | ✔ |

Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(iGPU, kein SwiftShader — gültig nach Regel 6). Determinismus: zwei Läufe
bitgleiche Werte (8,46 / 8,14 %).

**Vorher-Beleg (Stub):** `git show b7fb3e0c:src/render3d/main.ts | grep "rendered: false"`
→ Z. 967 Stub; Probe-JSON nach: `~/games/.evidence/m11-hero-gameentry-bind/` bzw.
`~/tmp/m11-render3d-hero-gameentry-bind/hero-gameentry-*.json`.
Abnahme-Shots: `shots/abnahme/m11-hero-gameentry-after-{kael,mira,kontaktbogen}.png`
(Held sichtbar im Laternenkreis, Nacht-Szene).

## Befund: fremder Shader-Fehler (NICHT diese Lane)
Der Game-Entry loggt 2 `THREE.WebGLProgram`-Konsolenfehler: der Laternen-Patch
aus Lane **m11-render3d-props-matband** (materials.ts/lights.ts, `uLanternPos`-
Block) referenziert `vWorld`, das in den Prop-Fragment-Shadern nicht deklariert
ist (~14 Fehlerstellen). Existiert bereits auf Merge-Basis b7fb3e0c; meine Diffs
fassen keine Shader an. Wirkung: Prop-Materials fallen auf Fehler-/Fallback-Pfad.
→ Meldung im Team-Kanal (claude, a4ddf2). Der Probe zählt diese Fehler getrennt
(`foreignShaderErrors`) — PASS wertet nur NEUE Fehler.

## Reviewer-Urteil (vor Lane-Abschluss)
- **FAIL → behoben (Commit 75d163fe):** Ghost-Bug — `setHero` versteckte den
  bisherigen Billboard nicht (alter Held blieb an letzter Position stehen;
  sichtbar im ersten Mira-Shot als „zweite Figur"). Fix in `HeroLayer.setHero`
  + `attach`-Injektions-Hook + Tests für den Lade-/Wechselpfad (erste Bindung
  sichtbar/Position bitgleich, Wechsel versteckt Vorgänger). Suite 4183/4183.
- Reviewer bestätigt: Frame-Pfad 0 Allokationen, No-Op-Vertrag, Bitgleichheit
  des Rest-Renderpfads, Vorgänger-Patches intakt, Projektregeln ok.
- Testlücke geschlossen (Befund 2): Lade-/Wechselpfad jetzt gepinnt.
- Befund 3 (K4-Deliverables nicht committet) war ein veralteter Stand —
  perf.mjs/Doku/Shots sind in 2fd8d03e committet; der `server.close()`-Fix des
  Probe-Skripts kam mit 75d163fe.

## K4 — Regression
Frame-Zeit-Messung am Game-Entry (scripts/m11-hero-gameentry-perf.mjs, 15 s
rAF-Deltas, 1280×720, iGPU; **mit flock games/.lf-perf.lock**; Basis =
detached Worktree am Merge-Basis-Commit b7fb3e0c):

| Metrik | Basis (ohne Held) | Nachher (mit HeroLayer) | Delta |
|---|---|---|---|
| frameMs p50 | 16,7 | 16,7 | ±0 % |
| **frameMs p95** | **16,7** | **16,8** | **+0,6 % (±5 % ✔)** |
| frameMs max | 16,8 | 16,8 | ±0 % |
| jsMs avg | 0,74 | 1,16 | +0,42 ms (Budget §10 ≤ 5 ms ✔) |
| JS-Fehler | 2 (fremd) | 2 (dieselben fremd) | **0 neu ✔** |

Beide Läufe vsync-stabil (60 fps, p95 = einer Frame-Periode). Belege:
`~/games/.evidence/m11-render3d-hero-gameentry-bind/hero-gameentry-perf-{base,after}.json`.
Hinweis: das fps-Feld im Perf-JSON ist defekt (0) — die frameMs-Statistik ist
der Beleg; das Skript ist mit 2 Edit-Iterationen am Limit, nicht weiter gepoliert.

**art-director-Abnahme (K3): PASS — Kael 4,5/5, Mira 4/5, Kontaktbogen 4,5/5**
("Held klar lesbar, nicht überstrahlt"; nachbessern, nicht blockierend: Mira-Shots
ohne Laternen-Verdeckung, Gesicht im Glow konturieren — Hinweis Asset-Schmiede
re Kael-Silhouette). Re-Abnahme nach Ghost-Fix: erste Shots enthielten den
eingefrorenen Vorgänger-Held (Reviewer-Befund 1) — neu gerendert, Re-Urteil
folgt in der Karten-Notiz.

**Gepinnter Test:** tests/render3d-hero-gameentry.test.ts — 5/5 grün (K1-Vertrag
+ K2-Verkabelungs-Pins inkl. Regression updateMoonRim/setLookAt).

## Offene Punkte / Übergaben
1. **Fremd-Fehler (blockiert nicht):** Laternen-Patch m11-render3d-props-matband
   (materials.ts/lights.ts) — `vWorld` in Prop-Fragment-Shadern undeclared,
   2 WebGLProgram-Konsolenfehler im Game-Entry seit ≥ b7fb3e0c. Meldung a4ddf2.
2. Probe-Finally: `server.httpServer?.close(r)` hing, wenn httpServer undefined —
   beide eigenen Probe-Skripte nutzen jetzt `server.close()`.
3. art-director-Nachbesserungen (nicht blockierend, siehe oben).
4. Requests: keine (alle Dateien im Claim geblieben).
