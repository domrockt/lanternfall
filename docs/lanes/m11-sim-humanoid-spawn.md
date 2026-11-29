# Lane m11-sim-humanoid-spawn — Humanoid-Typen (defIndex 4–29) im 3D-Bind-Lauf

**Auftrag:** Offener Punkt aus `docs/lanes/m11-render3d-atlas-humanoid-classes.md` (Z.199–200):
Humanoid-Typen (defIndex 4–29) müssen im Bind-Lauf regulär spawnen und aus ihren
Atlas-Blöcken rendern — nicht nur in Mock/Probe (force-block). Karten #18546–#18549
(reservierter Block, Disponent).

**Worktree:** `/home/ai/games/lf-lanes/m11-sim-humanoid-spawn` (Branch `m11-sim-humanoid-spawn`).

---

## K1 — Ursache (gemessen, nicht geraten)

Probe: `scripts/m11-sim-humanoid-probe.mjs` (Phase A: Vite-Devserver, Spawn-Monitor
als `spawnAt`-Wrapper im Page-Kontext — zählt nur **materialisierte** Spawns
über Längen-Delta; abgewiesene Calls am Pool-Deckel zählen nicht).

**Baseline (`spawn-probe-baseline.json`, 30 Sim-Minuten, Seed 90210, Renderer
`Mesa Intel(R) Graphics (RPL-S)`, rendererValid):** Zwei Wurzeln:

1. **Cap ohne Recycling:** `entities` wächst monoton (kein Kampf → keine Tode)
   bis `ENEMY_SOA_CAPACITY` 1024 (≈ Minute 17,5); danach weist `spawnAt` jeden
   Spawn ab. Tier-3-Typen materialisieren nur teilweise, **Tier-4-Typen
   (defIndex 24–29: horror, centipede, gargoyle, reaper_bat, abom, voidcaller)
   materialisieren nie** (alive=0 am Laufende).
2. **`view.type`-Mapping:** `mirrorRenderView` schrieb `atlasRowForDef` (0/1/2
   nach Radius) statt defIndex → `typeHist` der lebenden Slots = `{0:637, 1:302,
   2:85}`. Der Atlas-Lookup (`blockForType(type)`, Kontrakt Index = defIndex =
   ENEMY_LIST-Order, TYPE_CLASS_IDS-SSOT) sah nie Typen ≥ 3 — Humanoid-Blöcke
   14–29 wurden im echten Lauf nie angewählt (nur Mock/Probe via blockOverride).

**Ist-Tabelle (Baseline → After, je Humanoid-defIndex):** Spawns/Calls sind
bitgleich (gleicher RNG-Strom — der Fix verbraucht kein RNG); der Unterschied
ist die **Materialisierung** (Baseline: ab Minute ~17,5 abgewiesen; After: alles
materialisiert) und die lebende Verteilung am Laufende:

| defIndex | Typ | Baseline alive | After alive | materialisierte Spawns (beide) |
|---|---|---|---|---|
| 4 | bogzombie | 27 | 1 | 27 |
| 5 | toad | 13 | 0 | 13 |
| 6 | skeleton | 53 | 0 | 53 |
| 7 | bat | 83 | 0 | 83 |
| 8 | ghoul | 49 | 0 | 49 |
| 9 | witchling | 21 | 0 | 21 |
| 10 | slime | 50 | 0 | 50 |
| 11 | scarecrow | 23 | 0 | 23 |
| 12 | wolf | 59 | 0 | 59 |
| 13 | banshee | 65 | 0 | 65 |
| 14 | golem | 34 | 1 | 34 |
| 15 | spider | 110 | 1 | 110 |
| 16 | cultist | 46 | 1 | 46 |
| 17 | bomber | 63 | 0 | 63 |
| 18 | knight | 32 | 21 | 163 |
| 19 | harpy | 44 | 3 | 92 |
| 20 | lich | 43 | 24 | 164 |
| 21 | wraith | 28 | 1 | 85 |
| 22 | treant | 19 | 0 | 39 |
| 23 | imp | 34 | 0 | 74 |
| 24 | horror | **0** | 31 | 246 |
| 25 | centipede | **0** | 16 | 151 |
| 26 | gargoyle | **0** | 41 | 263 |
| 27 | reaper_bat | **0** | 57 | 300 |
| 28 | abom | **0** | 1 | 31 |
| 29 | voidcaller | **0** | 1 | 15 |

Baseline `alive_end`=1024 (Sättigung), `typeHist`={0:637,1:302,2:85} ·
After `alive_end`=200 (Late-Game-Cap), `typeHist` enthält defIndex 4–28.
**K1 erfüllt: ≥ 1 materialisierter Real-Spawn je Humanoid-defIndex 4–29.**

## K2 — Fix (src/render3d/simSource.ts; unclaimt, Anfrage in `.dispatch/requests.md`)

1. **defIndex-Passthrough:** `v.type[i] = defIndex` (statt `atlasRowForDef`).
   Kontrakt: `BillboardLayer.blockForType` → `TYPE_CLASS_IDS[type]`; Mock-Fallback
   nur für ungebundene Typen (Vertrag blockForType, kein Crash).
2. **Cap-Recycling wie der Spawner:** `maxActiveEnemies(elapsed, GAME_WIDTH,
   GAME_HEIGHT)` + `pickRecycleIndex` + `room/toSpawn`-Limitierung (kein
   pickEnemy-Abgriff ohne Raum — RNG-Strom folgt der Materialisierung).
   **Bind-Abweichung, belegt:** das Recycle übernimmt die Umschlag-Rolle der
   Tode (die Bind-Quelle hat keinen Kampf). `minDistance = 0` statt
   `recycleDistance ≈ 408 px` — DIAG-Histogramm Minute 22: 341/358 Slots ≤ 200 px
   vom Bot (der Schwarm konvergiert am Bot-Kreis), der Distanzfilter hätte das
   Cap unwirksam gemacht. Real-Score (age + d/40), Grace 45 s, Elite/Boss geschont.
3. **Roam-Bot:** `BOT_TURN` 0.004 → 0.0008 (Kreis-Radius 267 → 1333 px). Ohne
   Roam findet `shouldRecycle` nie ferne Kandidaten (Baseline-Befund).

## K3 — Tests

- **NEU `tests/sim-humanoid-spawn.test.ts` (4/4):** je Humanoid-defIndex 4–29
  ≥ 1 materialisierter Spawn (22 Sim-Minuten); Cap geführt (≤ maxActiveEnemies
  + Sonderwellen-Marge 24); `view.type[i] == defIndex`; gebundene Klassen statt
  Mock-Fallback (`TYPE_CLASS_IDS[d] == ENEMY_LIST[d].id`).
- **`tests/render3d-sim-bind.test.ts` 13/13 ohne Pin-Änderung** (Determinismus,
  Park-Vertrag, Wellen-Semantik halten).
- **`tests/render3d-simsource-elite.test.ts` 3/3 — Re-Baseline des Drift-Pins**
  (fremde Datei, minimal, begründet): der K2-Fix ändert Kurve/Positionen LEGITIM.
  Neuer Golden: `perMinuteAlive` folgt maxActiveEnemies (316 @ Minute 17 →
  Late-Deckel 200), Endpositionen auf dem Roam-Kreis; die ersten 8 Slots am
  Laufende sind recycelte Nachrücker (uids 128,129,456,… — der uid/defIndex-Pin
  der ERSTEN Spawns entfaltete sich durch das Recycling; Spawn-Folge-Bitgleichheit
  ist über den unveränderten RNG-Strom belegt: Spawn-Sequenz bitgleich zur
  Baseline, siehe K1-Tabelle). Elite-Semantik-Tests (2) unverändert grün.
- `npx tsc --noEmit` rc=0 · `npm run build` rc=0 (Artefakt für Phase B).
- **Full-Suite 3491/3493** (2 Fails, beide nicht lane-bedingt):
  - `render3d-dist-assets` „Kopierliste deckt PROP_GLB_BINDINGS ab“ —
    **Branch-Vorher:** mein Worktree-Stand von `vite.config.ts` (f32f75d2) fehlen
    die 3 ruinen-Rezepte; main hat den Fix bereits (merge-fix #18586, 42841468,
    „Test-Pin + Fake-Forge aktualisiert 5/5 grün“). Der Merge bringt ihn.
  - `sim-parity-guard` — bekannter Last-Flake (Spawn-Timeout unter Last,
    ENOENT des Dump-Files); **in Isolation grün** (1/1, 13,3 s).

## Kontakt-Belege (K2 des Briefings / Karte #18548)

Phase B des Probe: **echter main.ts-Pfad** — `dist`-Build, statischer Server,
`/render3d/index.html?sim=bind` (Echtzeit-Bind-Lauf bis Minute 7):

- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` —
  rendererValid true, **0 JS-Fehler**, sheetsReady=true, Atlas 30/30 Klassen
  gebunden (blocks/edge = 6 → 31 Blöcke).
- **Lebende Instanzen mit Humanoid-Sheet-Block (14–29): Blöcke 14, 18, 19, 20, 21**
  (5 Typen, Quantität in `renderProof.blockHist` des Belegs).
- Abnahme-Shot: `shots/abnahme/m11-sim-humanoid-contact-1280x720.png`
  (git-getrackt; Sichtprüfung: Skeletons, Bogzombies (moosgrün), Ghuls,
  Banshee/Wraith, Rezept-Wölfe — Statuszeile „sim REAL (bound, seed=90210)“).
- Evidence (außerhalb git): `~/games/.evidence/m11-sim-humanoid-spawn/`
  — `spawn-probe-baseline.json`, `spawn-probe-after.json` (K1-Tabellen,
  renderProof, rendererString), `m11-sim-humanoid-contact-after-1280x720.png`.

## Beobachtungen & offene Punkte an Folgelanes

1. **`mesh.count = 1024` im Bind-Lauf:** `billboardInstanceCount(sim)` liest
   `sim.count` (Kapazität), weil die übergebene `SimView` kein `enemyCount()` hat —
   824 geparkte Instanzen werden mitgezeichnet (off-screen geclippt). Der Fix
   (Quelle expose `enemyCount` oder Layer liest `enemyCount()` der Quelle) liegt
   beim Claim m11-render3d-billboard-atlas/perf-check — Beobachtung, nicht gefixt.
2. **`vite.config.ts` PROP_GLB_RECIPES stale in diesem Worktree** (3 ruinen-GLBs
   fehlen im dist-Kopierpfad → 3 Resource-404s). main ist gefixt (42841468);
   für die Probe wurden die GLBs manuell nach `dist/v2/props/` kopiert
   (Build-Artefakt, nicht committet). Merge erledigt das dauerhaft.
3. **Probe-Szene-Anomalie (nur eigene Probe-Assembly, dev):** In der
   Minimalszene des Probe (ohne Props/Post) blieben die Shader-Billboards
   unsichtbar, obwohl Geometrie/Transform korrekt sind (Rot-Material-A/B:
   Instanz-Wand sichtbar; GPU-Atlas-Truth: DataTexture 3072² mit Inhalt).
   Die Abnahme-Shots laufen deshalb bewusst über den echten main.ts-Pfad
   (dist). Falls das reproduzierbar ist, liegt es NICHT in simSource.ts —
   Beobachtung an render3d-scene-abnahme/billboard-atlas.
4. **Bekannte Last-Flakes** (fx-layer-Heap, sim-parity Spawn-Timeout) —
   Isolation-Grün wie in der Atlas-Lane dokumentiert.
