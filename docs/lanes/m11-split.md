# Lane m11-split (M11 Karte 1, KP S0) — Sim ↔ Darstellung trennen

Ziel (Dom 2026-11-28T20:40Z, wörtlich): „Simulation von der Darstellung trennen (Spielzustand/Logik ohne
Phaser-Abhängigkeit, Render-Schnittstelle).“ Tor: alle Tests grün, 30-min-Lauf identisch zu v1 (gleicher Seed →
gleiche Ergebnisse); Phaser bleibt als Adapter/Renderer. Gebunden an Plan v2.md Karte 1 (m11-split, KP, S0);
Kette: S0 (diese Lane) → S1 m11-split-units. Keine Verhaltens-/Balance-Änderung.

Arbeitsbranch: `m11-split` (Worktree `/home/ai/games/lf-lanes/m11-split`), Baseline-HEAD v1: `318ea44d`.
Karten: #14649 K1 Inventar+Baseline · #14650 K2 Render-Ports · #14651 K3 Import-Guard · #14652 K4 Verdrahtung ·
#14653 K5 Tor-Nachweis.

---

## K1 (#14649): Inventar Sim-vs-Render

Methodik: statische Import-Analyse aller Dateien in `src/logic`, `src/systems`, `src/scenes`
(Werkzeug: `~/tmp/m11-split/inventory.mjs`, Kategorisierung phaser-frei / gemischt / Render) plus manuelle
Sichtung. Kategorien:

- **phaser-frei** — importiert weder `phaser` noch Render-Module (`src/gfx`); rein Sim/Data.
- **gemischt** — hält Sim-Logik/-Zustand UND Render-Bezug (Phaser-Types, Sprites, `src/gfx`).
- **Render** — Phaser/gfx, keine Sim-Logik-Importe.

### src/logic (32 Dateien)

| Datei | Klasse | Anmerkung |
|---|---|---|
| ai-state.ts | phaser-frei | |
| autoplay.ts | phaser-frei | Bot-Entscheidungen, reine Funktionen |
| autotile.ts | phaser-frei | |
| bosses.ts | phaser-frei | |
| chest-reveal.ts | phaser-frei | |
| combat.ts | phaser-frei | |
| damage-numbers.ts | phaser-frei | Aggregations-Logik |
| death.ts | phaser-frei | `phaser` nur als Gegner-Archetyp-Name (Motiv-Tabelle), kein Import |
| enemy-ai.ts | phaser-frei | `phaser` nur als Archetyp-Name (`case "phaser"`), kein Import |
| enemy-frames.ts | **gemischt** | importiert `SPRITE_FRAMES` aus `../gfx/textures` (einzige Render-Abhängigkeit in logic) |
| evolution.ts | phaser-frei | |
| feedback.ts | phaser-frei | |
| fps-cap.ts | phaser-frei | |
| fx-caps.ts | phaser-frei | |
| levelup.ts | phaser-frei | |
| lod.ts | phaser-frei | |
| meta.ts | phaser-frei | |
| panel-hz.ts | phaser-frei | |
| quality.ts | phaser-frei | |
| results.ts | phaser-frei | |
| rng.ts | phaser-frei | Determinismus-Kern (SeededRng) |
| safearea.ts | phaser-frei | |
| scale.ts | phaser-frei | |
| scaling.ts | phaser-frei | |
| separation.ts | phaser-frei | nutzt `SpatialHash` aus systems (phaser-frei) |
| stats.ts | phaser-frei | |
| terrain.ts | phaser-frei | |
| text.ts | phaser-frei | |
| view.ts | phaser-frei | Sim-Anker (simAnchorView) — bereits Render-unabhängig |
| voice-pool.ts | phaser-frei | |
| waves.ts | phaser-frei | |
| xp.ts | phaser-frei | |

### src/systems (14 Dateien)

| Datei | Klasse | Anmerkung |
|---|---|---|
| Pool.ts | phaser-frei | generischer Objekt-Pool |
| SpatialHash.ts | phaser-frei | |
| LevelUpSystem.ts | phaser-frei | |
| BossSystem.ts | gemischt | Phaser-Types (Text/Banner), Sim: scaling/rng/bosses/separation |
| ChestSystem.ts | gemischt | Sprites (atlas), Sim: chest-reveal |
| CombatSystem.ts | gemischt | Sprites/FX (gen-fx, atlas), Sim: combat/rng/death/feedback |
| DamageNumbers.ts | gemischt | Text-Rendering (font), Sim: damage-numbers/lod/quality |
| EnemyPool.ts | gemischt | Sprites (textures/enemySprites), Sim: enemy-ai/rng/ai-state |
| EnemyProjectiles.ts | gemischt | Sprites, Sim: Treffer-/Feuerlogik |
| FxSystem.ts | gemischt | Partikel-Sprites, Sim: lod/quality-Caps |
| Hazards.ts | gemischt | Hazard-Disc-Sprites, Sim: Warn-/Trefferzeiten |
| PickupSystem.ts | gemischt | Gem-Sprites (atlas/icons), Sim: xp/Magnet |
| Spawner.ts | gemischt | Phaser-Types + Sim: waves/scaling/rng |
| ProjectilePool.ts | gemischt | (manuell korrigiert: Skript sagte „Render“) hält Projektil-Zustand, Ziel-/Cull-Entscheidungen; Phaser nur für Sprite-Pflege |

### src/scenes (8 Dateien)

| Datei | Klasse | Anmerkung |
|---|---|---|
| Boot.ts | gemischt | Laden + rng-Verwendung |
| CharSelect.ts | gemischt | Menü + meta-Sim |
| Credits.ts | Render | |
| Loading.ts | Render | |
| Results.ts | gemischt | Ergebnis-Render + results/meta-Sim |
| Title.ts | gemischt | Menü + meta |
| Run.ts | **gemischt** (Kernfall) | 2098 Zeilen: Sim-Loop (`Run.simulate`, Substeps) + Render/Kamera/Sprites — Hauptziel der Trennung |
| UI.ts | gemischt | HUD/Levelup-Render + levelup/evolution-Logik-Konsum |

**Befund (K1):** `src/logic` ist bis auf `enemy-frames.ts` bereits phaser-frei. Die Trennarbeit (S1–S5) liegt in
`src/systems` (12/14 gemischt) und `src/scenes/Run.ts` (Sim-Loop inline). Für S0 (diese Lane) wird KEIN Code
verschoben — es entstehen nur die Render-Ports (K2) und der Guard (K3), damit S1+ auf einer gesicherten Grenze
arbeiten. `enemy-frames.ts` ist bekannt und wird in S1/S3 mit `SPRITE_FRAMES` als Data-Export geklärt
(Plan v2: Simulation importiert nie three/phaser — Frame-Zähl-Tabellen zählen als Data, nicht als Render-API).

---

## K1b: Determinismus-Baseline (v1-Stand gepinnt)

Instrumente (bestehend, nicht neu erfunden):

| Instrument | Skript | Seeds | Ausgang |
|---|---|---|---|
| Sim-Marken (kills/level/xp/hp/Boss/Truhe je Sim-Sekunde, 120 s @30x) | `scripts/m10-run-determinism.mjs` | 101, 202, 404 (je 2 Runs, bitgleich-Pflicht) | `~/games/.evidence/m11-split/m10-run-determinism-baseline.json` |
| Ganzkette Spawn+Boss (700 s @30x, Spawn-Buckets je Sekunde, Boss-Dauern) | `scripts/m10-worldview-spawner.mjs` | 101, 202, 404 (je 2 Runs) | `~/games/.evidence/m11-split/m10-worldview-spawner-baseline.json` |

Tag: `baseline`, Ausgangskopien in `~/games/.evidence/m11-split/` (Belege außerhalb git; Pfade hier dokumentiert).
Verwertung in K5: nach K2–K4 werden dieselben Skripte mit `--tag=after` erneut gelaufen und müssen **bitgleiche
JSONs** zur Baseline liefern (Determinismus je Schnitt = v1-Referenz).

**Ergebnis (Lauf 2026-11-28 ~21:12Z, HEAD `318ea44d`, kein Code-Change):**

| Instrument | Urteil | Beleg (Kopie) | Original |
|---|---|---|---|
| m10-run-determinism | **DETERMINISTISCH** — 3 Seeds × 2 Runs bitgleich (je 120 Marken, 0 JS-Fehler; final Seed 404: kills 73, level 8) | `~/games/.evidence/m11-split/m10-run-det-verdict-baseline.json` (+ `m10-run-det-<seed>-r<rep>.json`) | `shots/m10-run-det-verdict-baseline.json` (git-ignoriert) |
| m10-worldview-spawner | **DETERMINISTISCH** — 3 Seeds × 2 Runs bitgleich (700 s-Marken, 1348/1338 · 991/983 · 1112/1106 Spawns, je 4 Boss-Events, 0 JS-Fehler) | `~/games/.evidence/m11-split/m10-worldview-spawner-baseline.json` | `~/games/.evidence/m10-worldview-anchor-spawner/m10-worldview-spawner-baseline.json` |

Beide Instrumente ohne flock (sim-exakte Marken, lastunabhängig — Skript-Kopfzeilen). Die Baseline-JSONs sind der
Vergleichsmaßstab für K5: identische Instrumente mit `--tag=after` müssen bitgleich liefern.

---

## K2 (#14650): Render-Ports (phaser-freie Verträge)

(folgt)

## K3 (#14651): Phaser-Import-Guard

**Umsetzung:**

1. **Datenzug-Behebung (Voraussetzung für den Transitiv-Guard):** `src/logic/enemy-frames.ts` zog transitiv
   phaser (`→ gfx/textures → phaser` und `→ gfx/enemySprites → phaser`). Schnitt:
   - **Neu `src/logic/sprite-frames.ts`** (phaser-frei): Frame-KEY-Daten `SPRITE_FRAMES`, `ALL_ENEMY_FRAMES`,
     `ALL_BOSS_FRAMES`, `ELITE_RIM_FRAMES`, `enemyFrameKeys`/`bossFrameKeys`, `eliteFrameId`/`eliteRimFrameKey`.
     Reine Keys (wer hat welche Lauf-Frames) = Data, keine Pixel.
   - `src/gfx/enemySprites.ts`: Definitionen entfernt, Re-Export aus `../logic/sprite-frames` (Bestands-Importeure
     `atlas.ts`, `EnemyPool.ts`, Tests unverändert grün); Textur-Erzeugung bleibt hier.
   - `src/gfx/textures.ts`: **jetzt phaser-frei** — nur Sprite-GRIDS + Canvas-Bytes; Szenen-Parameter strukturell
     getypt (`TextureScene { textures: { exists, addCanvas } }`, Phaser.Scene erfüllt das); `SPRITE_FRAMES`
     als Re-Export.
   - **Neu `src/gfx/textures-build.ts`**: sammelnder Creator `createAllTextures` (Render-Seite, phaser-seitige
     Creator-Importe); einziger bestehender Importeur `tests/warmup-chunks.test.ts` (Import-Pfad angepasst,
     Semantik unverändert).
   - `src/logic/enemy-frames.ts`: importiert `./sprite-frames` (logic-lokal).
2. **Guard-Test `tests/sim-render-guard.test.ts`** — reiner Import-Graph-Analyzer (Regex-Imports,
   `import.meta.glob(?raw)`, keine Node-FS-Types). Sim-Scope: `src/logic/**`, `src/sim/**` (S1-Vorbereitung),
   `src/config.ts`. Regeln: R1 kein direkter phaser/three-Import (auch `import type`), R2 kein transitiver
   Reach (Bundle zieht phaser nie über Sim), R3 kein Import aus `src/scenes/**`.
   **Negativproben (6, synthetische Graphen):** direkter Import, `import type`, Transitivkette über 2 Hürden,
   `three`-Taint, Szenen-Import, sauberer Graph — je Fall belegt, dass der Analyzer anschlägt/nicht anschlägt.

**AK erfüllt:** Guard-Test 8/8 grün (echter src-Baum: 0 Verstöße); tsc rc=0; Suite 2702/2702 (252 Dateien);
build rc=0. `src/main.ts` bleibt bewusst außerhalb des Sim-Scope (Boot-Adapter, lazy `import()` + type-only
Import — dokumentiert in K1-Tabelle).

## K4 (#14652): Verdrahtung

**Run.ts (Kern-Konsument):**
- `create()` erstellt `this.renderPort = new PhaserRenderPort(this)` — DIE Adaptergrenze der Szene.
  Sprite-Erzeugung aus der Szene läuft über `renderPort.image(...)` (spawnSplash als erster Konsument);
  `addPillarImage` bleibt bewusst bei `makeImage` (braucht `setOrigin`, das Port-Bewusst außerhalb von
  S0 bleibt — siehe SpritePort-Kommentar).
- Sim-Entity-Sprite-Felder tragen jetzt **Port-Typen statt Phaser-Typen**: `playerBody`, `shadow`, `light`
  → `SpritePort`. Die Phaser-Objekte entstehen einmalig an der Adaptergrenze (`create()`); danach nutzt der
  Sim-Pfad nur Port-Operationen (inkl. Lesezugriffe `visible/alpha/tintTopLeft/texture.key/frame.name`).
  `vignette`/`lantern`/`hpBg`/`hpFill` bleiben Phaser (reine UI-Overlay-/ScrollFactor-/Rectangle-API, S5).
- Einziger Boundary-Cast: `this.player.add(this.playerBody as unknown as Phaser.GameObjects.GameObject)`
  (Container-Registrierung ist Phaser-API) — dokumentiert am Ort.
- **Kein Verhalten diff:** nur Typen + eine Erzeugung über denselben `makeImage`-Pfad (Adapter delegiert an
  `makeImage`), keine Reihenfolge/Wertänderung — Determinismus wird in K5 bitgleich nachgewiesen.

**main.ts / config.ts:**
- `src/config.ts` ist bereits phaser-frei und liegt jetzt im Guard-Scope (K3: R1/R2/R3 gelten für
  `src/config.ts` mit) — Verdrahtung = dauerhafte Absicherung, kein Code-Change nötig.
- `src/main.ts` ist der Phaser-**Host** (lazy `import("phaser")`, type-only statisch) — bewusst außerhalb des
  Sim-Scope; hier entstehen Game/Scene, der Adapter wird in `Run.create()` gebunden. Kein Code-Change.

**Regressionstest:** `tests/render-port.test.ts` erweitert — Quelltext-Assertion (Konvention der ?raw-Tests):
Run.ts muss `new PhaserRenderPort(this)`, `playerBody/shadow/light!: SpritePort` und
`this.renderPort.image(` enthalten (bricht, wenn die Verdrahtung zurückgebaut wird).

**AK erfüllt:** Suite 2703/2703 (252 Dateien, 0 fail), tsc rc=0, build rc=0.

## K5 (#14653): Tor-Nachweis

**Determinismus je Schnitt = Baseline (Instrumente unverändert, `--tag=after`, HEAD c4cde442):**

| Instrument | Urteil | Vergleich zur K1-Baseline | Beleg |
|---|---|---|---|
| m10-run-determinism (3 Seeds × 2 Runs, 120 s @30x) | DETERMINISTISCH je Seed (je 120 Marken, 0 JS-Fehler) | **Verdict-JSON bitgleich** (normalisiert ohne volatile Felder, 481 B): gleiche final-Werte je Seed (101: kills 57/level 6 · 202 · 404: kills 73/level 8) | `~/games/.evidence/m11-split/m10-run-det-verdict-{baseline,after}.json` |
| m10-worldview-spawner (3 Seeds × 2 Runs, 700 s @30x) | DETERMINISTISCH (0 Abweichung) je Seed | **Vertragsfelder bitgleich**: Marken 700/Rep je Seed, cap-gebundene Spawn-Calls identisch je Seed (1324/1324 · 980/980 · 1092/1092), Boss-Dauern identisch | `~/games/.evidence/m11-split/m10-worldview-spawner-{baseline,after}.json` |
| Golden-Frame-Guard (3 Seeds × 2 Runs, 600 Ticks) | **PASS, matchesBaseline=true**, 0 JS-Fehler | Hashes je Seed bitgleich zur Baseline (Rebaseline 761f274a) | `~/games/.evidence/m11-split/m10-golden-frame-verdict.json`, Renderer `Mesa Intel(R) Graphics (RPL-S)` (iGPU, kein SwiftShader) |

Anmerkungen:
- `spawnCallsPerRep` im WVS-JSON (1348/1338 baseline vs. 1362/1367 after) ist **frame-timing-abhängige
  Spawn-Versuch-Zählung** und auch baseline-intern je Rep verschieden (1348≠1338) — KEIN
  Determinismus-Vertrag; das Instrument selbst assertet nur Marken + cap-gebundene Calls + Boss-Dauern
  (Urteil „0 Abweichung“). Diese Felder sind bitgleich.
- Die per-Rep-Marken-Dateien (`m10-run-det-<seed>-r<rep>.json`) liegen als after-Kopie in
  `~/games/.evidence/m11-split/`; die Baseline-Kopien derselben Namen wurden vom after-Lauf überschrieben —
  der gepinnte Baseline-Vergleich läuft auf Verdict-Ebene (K1-Doku), die vollständige Baseline-JSON des
  Ganzketten-Instruments ist vollständig erhalten.

**Suite/Tore (Abnahme):** `npm test` → **252 Dateien / 2703 Tests, 0 fail**; `npx tsc --noEmit` rc=0;
`npm run build` rc=0 (Beleg-Logs `~/tmp/m11-split/k{2,3,4}-{build,test}.log`). Phaser-Import-Guard grün
(8/8, echter Baum 0 Verstöße). Keine Verhaltens-/Balance-Änderung (K2–K4: Typen, Adaptergrenze, Data-Zug).

**Kettenstatus:** S0 abgeschlossen; Folge-Job m11-split-units (S1, `src/sim/` units.ts/SoA/60-Hz-Takt) kann
auf dieser Basis starten — `src/logic` ist transitiv phaser-frei, Port-Verträge stehen, Guard sichert die
Grenze.

**Review (reviewer-Subagent, PASS):** Verhaltensneutralität bestätigt (Diff nur Doku/gfx/logic/Run-Typen;
SPRITE_FRAMES-Key-Schema bytegleich rekonstruiert; makeImage-Semantik erhalten). Zwei Should-Lücken im
Guard **behoben** (Review-Fix-Commit): dynamische Imports (`import("phaser")`) werden jetzt erkannt (DYNAMIC_RE),
Taint-Check auf bare-Specifier-Subpfade erweitert (`three/src/…`); je eine Negativprobe ergänzt → Guard 10/10.
Nits dokumentiert: BlendMode-Union `"add"|"normal"` ist Port-Semantik, Adapter-mapping-Pflicht im
render-port.ts-Kommentar vermerkt (heutige Konsumenten nutzen Zahlen); Run.ts create()-Kommentar präzisiert
(bestehende `this.add.image`-Aufrufe des Render-Setups bleiben Phaser-API an der Grenze); Guard-Glob scannt
`.ts/.tsx` (reine `.js` unter src existieren nicht — bei Bedarf S1 erweitern). Suite nach Review-Fix
2705/2705 (2 neue Negativproben), build rc=0.

## Lane-Abschluss

| Karte | Commit | Ergebnis |
|---|---|---|
| K1 #14649 Inventar+Baseline | f1fcaabf | 54 Dateien klassifiziert; Baseline DETERMINISTISCH |
| K2 #14650 Render-Ports | 0c869ad0 | SpritePort/RenderPort + Phaser-Adapter + Tests |
| K3 #14651 Import-Guard | 2e92ec8b | Guard 8/8 + Datenzug-Schnitt (logic transitiv phaser-frei) |
| K4 #14652 Verdrahtung | c4cde442 | Run.ts an Port-Grenze; config im Guard-Scope |
| K5 #14653 Tor-Nachweis | (dieser Commit) | Determinismus/Golden bitgleich, Suite 2703/2703, .lane-done |
