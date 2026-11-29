# Lane m11-render3d-main-bossmirror-live (Anschluss-Karten HUD-BossBanner-Live + post.render-tSec)

**Datum:** 2026-11-29 · **Worktree:** `lf-lanes/m11-render3d-main-bossmirror-live` · **Branch:** `m11-render3d-main-bossmirror-live`
**Quelle:** Backlog-Kandidaten (Dora 07:5xZ, Backlog.md P6): HUD-Live-BossMirror-Verkabelung
(docs/lanes/m11-render3d-hud-boss-banner.md „Offene Punkte" Nr. 2) + `post.render-tSec`
(docs/lanes/m11-render3d-dawn-cycle.md „Offen/Bedarf"). Produzenten-Lanes boss-stage
(08:07) und powerups-bind (08:26) gemergt — der Anschluss auf main.ts war frei.

**Area:** strikt `src/render3d/main.ts` (+ Probe, Test, Doku, Shots). Fremde Dateien
nicht editiert; fehlender Export über requests.md gemeldet (siehe K3).

## Karten

| Karte | Inhalt | Commit | Kontrolleur |
|---|---|---|---|
| #18841 K1 | HUD-Zustandsquelle am BossMirror: `hudSource` liest je Frame `liveBossBannerFields(bindSource.bossView, sim.time)` (neu, rein + deterministisch); Demo-Fallback `demoHudCoreState(sim.time)` UNVERÄNDERT ohne Bindung; Draw-Pfad bitgleich; syncMirror-je-Frame (scene-abnahme K6) bestätigt; Boot-Guard (`typeof window`) — main.ts bleibt Browser-bitgleich, ist aber test-importierbar | 8969ab07 | reviewer |
| #18842 K2 | Draw-Pfad über `hudViewModelWithBoss` (Vertrag hud-boss-banner): `planHudOverlay` liest `vm.boss` — Live-Felder zeichnen Name/HP-Blöcke/Countdown; Beleg-Hooks `__lf3d.hud.lastState/banner` | b3ce37a2 | reviewer |
| #18843 K3 | post.render-tSec: Sim-Sekunden (tSec) am post.render-Aufruf je Frame erfasst + Post-Pass-Dauer (ms, avg/max) → `__lf3d.post.tSec/renderMs`. Messwert, KEIN Verhalten-Change | 9f947684 | reviewer |
| #18844 K4 | tests/main-bossmirror-live.test.ts — 12 Fälle, direct-import von main.ts (Boot-Guard) | (K4-Commit) | test-auditor |
| #18845 K5 | Probe scripts/m11-main-bossmirror-probe.mjs + art-director-Shot + diese Doku + .lane-done | (finaler Commit) | art-director PASS 4,30/5 |

## K1/K2 — Live-Verkabelung (kein Demo-Doppelbau)

- `liveBossBannerFields(bossView, simTime)` (rein): erster lebender Slot → Phase
  `active` mit `BOSSES[i].name` + `hpRatio` aus dem Mirror (Slot i ≙ BOSSES[i],
  Vertrag simSource.ts); ohne lebenden Boss Countdown bis zur nächsten `atSecond`
  (300-s-Rhythmus, Endboss 1800 = FINAL_BOSS_AT), Phase `announce` im
  `BOSS_ANNOUNCE_LEAD_S = 10`-Fenster mit echtem Namen; alle Bosse durch → Phase
  `none` OHNE Countdown („IN 0S" nie erfinden, reviewer-Befund 4 hud-boss-banner).
- Der HUD-Kern (Level/Kills/XP/HP) bleibt weiter `demoHudCoreState` — die
  sim-gebundene HUD-Kern-Quelle ist ein separater Anschluss (nicht Teil dieses
  Auftrags); die Boss-Felder sind ab jetzt ECHT.
- `BOSS_ANNOUNCE_LEAD_S` ist eine render3d-seitige Kurven-Entscheidung: die Sim
  kennt keinen Announce-Zustand (stepBossDirector spawnt bei `atSecond`); 10 s
  Fenster dokumentiert, keine Sim-Änderung.

## K3 — post.render-tSec

`postTSec` = tSec des Frames am post.render-Aufruf; `postRenderMsAvg/Max` = Dauer
des Post-Passes. Beides nur Messwerte über `__lf3d.post` — `post.render` bleibt
2-arg, die Pipeline rendert unverändert.

**Bedarf (requests.md, 2026-11-29T09:1xZ):** die eigentliche tSec-Übergabe an die
Pipeline braucht einen Export in `src/render3d/post.ts` (fremd, nicht geclaimt):
`render(scene, camera, tSec?)` + `uTime` aus `tSec ?? performance.now()/1000`
(dawn-cycle-Bedarf, docs/lanes/m11-render3d-dawn-cycle.md). main.ts-Frame-Loop ist
vorbreitet (`postTSec = tSec` je Frame) — eine Folge-Lane kann den Uniform-Feed
über den bestehenden __lf3d-Fallback legen.

**Reviewer-Nits (PASS, keine Blocker):**
- `liveBossBannerFields` alloziert 1 Objekt je Frame — im bereits allozierenden
  HUD-Pfad (demoHudCoreState/Spread/VM) kein Regression; bei Android-Budget
  ggf. später pooling (eigene Karte).
- `postRenderMs*` misst im `?post=0`-Fallback auch den Direkt-Render — Messwert-
  Semantik: „Post-Pass bzw. Fallback-Direkt-Render, Dauer des Renderaufrufs";
  Umbenennung ggf. in der Folge-Lane (post.ts-Bedarf).

## K4 — Test (12/12 grün, tsc grün)

`tests/main-bossmirror-live.test.ts`, Seed 90210 (SIM_BIND_SEED), deterministisch:
- Live ≠ Demo bei Spawn: `debugSpawnBoss(0)` → Phase active, Name `Moorkönigin`
  (aus BOSSES, nicht DEMO_BOSS_NAME "KAEL"), hpRatio 1; Demo bleibt Phase none
  ohne Felder.
- Countdown aus dem ECHTEN Schedule (ceil(300 − 120,5) = 180), nicht Demo-Zyklus.
- Announce-Fenster: 291 s → announce + Name; 303 s → echter Spawn (stepBossDirector) → active.
- hurtBoss → hpRatio 0,75 tick-genau im Mirror UND in den Feldern (eine Quelle).
- Draw-Pfad: `hudViewModelWithBoss` erzeugt Banner (Titel `MOORKÖNIGIN`, Blöcke > 0);
  Demo ohne Felder → vm.boss null (op-identisch).
- Rohtext-Wächter (Muster sim-bind/fx-layer-Tests): hudSource live + Demo-Fallback
  getrennt, hudViewModelWithBoss im Draw, `__lf3d.post` exponiert, syncMirror je
  Frame, Boot-Guard.
- Hinweis: `SimClock.advance` ist auf 5 Ticks/Aufruf gedeckelt (Spiral-of-death,
  clock.ts) — der Test spielt tick-weise (`playSeconds`).

## K5 — Probe (echtes Game-Entry, kein Doppelbau)

`node scripts/m11-main-bossmirror-probe.mjs` → `~/games/.evidence/m11-render3d-main-bossmirror-live/probe.json`

| Kriterium | Ergebnis |
|---|---|
| Entry | `src/render3d/index.html?sim=bind&res=host` — main.ts, `sim REAL (bound, seed=90210)` |
| WebGL-Renderer (iGPU-Pflicht) | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader |
| JS-Fehler | 0 (pageerror/console.error) |
| Boss-Spawn → Banner | Phase active, Name `Moorkönigin`, hpRatio 1 (Mirror); Banner-Titel `MOORKÖNIGIN`, HP-Blöcke > 0 |
| Sync-Fehler je Frame | **0** (30 Samples: HUD-Felder ↔ alive/Name/HP-Korridor) |
| post.render-tSec im JSON | Zahl, plausibel (|tSec − animTime| < 0,5 s), NICHT konstant (t2 ≠ t1); renderMs avg ≈ 2,19 ms |
| Shot | `shots/abnahme/m11-main-bossmirror-gameentry-boss-1280x720.png` (Banner oben Mitte lesbar, Moorkönigin-Billboard links) |

## Kontrolleure

- reviewer (K1–K3): je Karte geprüft (Urteile in den Karten-Notizen).
- test-auditor (K4): 12/12 grün, tsc grün.
- art-director (K5): **PASS 4,30/5** (≥ 4/5 AC) — Banner knackscharf/ganzzahlig,
  kein Überlapp (~18 px Luft zur Statuszeile, keine Schnittmenge mit Boss-Billboard),
  keine Geister-/Doppel-Elemente, Nacht-Stimmung gewahrt. Belege (4x/2x nearest):
  `~/games/.evidence/m11-render3d-main-bossmirror-live/bossmirror-banner-crop-4x.png`,
  `bossmirror-boss-billboard-4x.png`, `bossmirror-hud-top-2x.png`.
  Abzüge (kein FAIL, nicht Lane-eigen): Boss-Billboard wirkt außerhalb des
  Laternenlichts flach/dunkel (Licht-Reach → glow-punktlicht/player-light-Lanes);
  Countdown im ACTIVE-Zustand nicht sichtbar — vertraglich korrekt: Countdown ist
  nur in none/announce (hud-boss-banner-K1, `bossBannerViewModel`), active zeigt HP.

## Suite / Build

- `npm run build` grün (Warnung Chunk-Größe, vorbestehend).
- `npm test`: **3555/3556 grün**; 1 FAIL `tests/bog-rat-toad-proc.test.ts`
  (toad-Prop Triangle-Budget) — **vorbestehend auf sauberem HEAD** (verifiziert
  via `git stash -u` Re-Lauf), Asset-Rezept-Area, nicht diese Lane; als Bedarf
  dem Board/Owner der Rezept-Lane melden, hier nicht gefixt (fremde Dateien).

## Offene Punkte / Grenzen

1. `post.render(scene, camera, tSec?)`-Export in post.ts: Bedarf gemeldet
   (requests.md) — Uniform-Feed (uTime/Exposure aus Sim-Zeit) ist Folge-Lane.
2. HUD-Kern (Level/Kills/XP/HP) liest weiterhin `demoHudCoreState`; Live-Anbindung
   des Kerns (PlayerSoA/Progression) wäre ein eigener Anschluss-Job.
3. Countdown/Announce nach Boss-Tod: `liveBossBannerFields` zählt den nächsten
   fälligen Schedule-Boss (atSecond > simTime) — getötete Bosse fallen über
   `atSecond < simTime` automatisch heraus; ein „BESIEGT"-Banner (v1-Event) ist
   nicht Teil dieser Lane (SimEventsBridge emittiert heute nur SPAWN/DEATH der
   Gegner).
