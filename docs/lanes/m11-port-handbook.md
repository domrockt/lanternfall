# Lane m11-port-handbook — Start-Handbuch für die T-Karten des M11-Plans

Ziel (Briefing): Die T-Karten **T1 m11-port-fx**, **T2 m11-port-bosses**, **T3 m11-port-ui**
(Plan v2.md, Zeile „T1–T3“) sollen nach **P3 (m11-sight, Dom-OK)** sofort startbar sein:
je Karte area-Liste (konkrete Dateien aus CODEMAP, keine Wurzel-Globs), Reihenfolge,
Tor-Kriterien, Risiko-Liste. **DOKU-ONLY** — kein src-/tests-/assets-Griff, kein Vollumbau
(Leitfaden §13: kein Port vor P3; dieses Handbuch ist Planung, kein Bau).

Grundlagen (nur gelesen): `~/games/coding-brain/Lead/Plan v2.md`, `~/games/coding-brain/Wissen/V2-HD2D-Leitfaden.md`
(v. a. §5 Architektur, §6 Grafik-Bibel inkl. „128 Texel/m / natives Render-Format“-Update 21:45Z, §8 Effekte, §9 HUD/Menüs/Ladescreen, §10 Budget, §13 Verbote),
`~/games/coding-brain/Projekte/Lanternfall/CODEMAP.md` @ 40ffbbc2, `docs/lanes/m11-split-events.md`, `docs/lanes/m11-telemetry-3d.md`.

Board-Karten (reservierter Block #15483–#15502): **#15483 K1 Ist-Stand-Map** · **#15484 K2 T1/T2-Entwurf** · **#15485 K3 T3-Entwurf + offene Fragen**.

---

## K1 — Ist-Stand-Map: Phaser direkt vs. Render-Ports (#15483)

### grep-Beleg

Befehle (Worktree @ 822979b8, Stand S1–S3 gemerged: m11-split, m11-split-units, m11-split-events, m11-audio-decouple, m11-ui-pure-contract):

```
grep -rl "from \"phaser\"" src --include="*.ts"        → 38 Dateien
  davon src/scenes: 8 · src/systems: 11 · src/gfx: 13 · src/ui: 2 · src/input: 1 · src/audio: 1
grep -rln "render-port" src --include="*.ts"           → 3 Dateien (Run.ts, phaser-render-adapter.ts, render-port.ts selbst)
grep -rln "SimEventRing|SimEventAdapter|sim-event-adapter" src --include="*.ts"
                                                       → 3 Dateien (Run.ts, sim-event-adapter.ts, src/sim/events.ts)
grep -rln "scene.events" src --include="*.ts"          → 3 Dateien (sim-event-adapter.ts [Kommentar], FxSystem.ts, BossSystem.ts)
grep -rn "phaser|three" src/sim --include="*.ts" | grep -i import → 0 (nur Kommentar in events.ts Z.9)
```

**Fazit:** Die Port-Verträge existieren und sind sauber getrennt, aber sie tragen (fast) keinen
Produktverkehr: Nur `Run.ts` erzeugt Sprites über `PhaserRenderPort` (Player-Body/Shadow/Light,
Z. 238–252, 364, 908) und nur `SimEventTelemetry` konsumiert den Sim-Event-Ring (Determinismus-Beleg,
kein Feedback). **11/11 Run-Systeme und 8/8 Szenen importieren Phaser direkt**; der Feedback-Pfad
(Audio/FX/Banner) läuft weiterhin über direkte Aufrufe und `scene.events` in FxSystem/BossSystem —
dessen Migration auf Renderer-Konsum ist laut `docs/lanes/m11-split-events.md` („Bewusst NICHT
umgezogen“) für S3–S5 vorgesehen, wenn die gemischten Systeme in `src/sim` liegen.

### Tabelle: Datei → Port-Kontrakt → Port-Aufwand S/M/L

Legende: **Port-Kontrakt** = welcher Vertrag das File nach dem Port bedient —
`RenderPort/SpritePort` (`src/gfx/render-port.ts`, Sprite-Zustand), `GameRenderer` (Events,
`src/scenes/sim-event-adapter.ts`), `GameRenderer.init` (Laden/Progress, Leitfaden §5.2/§9),
oder **keiner (direkt Phaser)**. **Aufwand** = Aufwand, den Port (bzw. die 3D-Entsprechung)
zu bedienen: S = Anbindung/Nachziehen, M = überschaubare Neuschreibung, L = Kern-Neubau.

| Datei (Gruppe) | Stand heute | Port-Kontrakt | Aufwand | T-Karte |
|---|---|---|---|---|
| `src/gfx/render-port.ts` (86 Z) | Port-Verträge, phaser-/three-frei | (ist der Vertrag) | — | bleibt, Baseline für alle |
| `src/gfx/phaser-render-adapter.ts` (33 Z) | Phaser-Adapter, strukturelle Konformität | RenderPort | S (wartet) | (Infra) |
| `src/scenes/sim-event-adapter.ts` (108 Z) | `GameRenderer`-Vertrag + Adapter + Telemetrie | GameRenderer (Events) | S (steht) | Baseline für T1/T2 |
| `src/sim/events.ts`, `src/sim/view.ts` (327 Z) | Ring + SimView, guard-teste belegt | Produzent | — | (Sim-Lane S3–S5, nicht T-Karten) |
| `src/scenes/Run.ts` (2149 Z) | RenderPort-Consumer (Player/Shadow/Light) + Sim-Ring-Producer/Drain; Feedback (Audio/FX/scene.events) noch direkt | RenderPort + GameRenderer | **L** | **T1** (Claim, s. K2) |
| `src/systems/FxSystem.ts` (1129 Z) | direkt Phaser, `scene.events`-Producer, ADD-Glow-/Alpha-Floors | RenderPort (Particles/Quads) | **L** | **T1** |
| `src/systems/CombatSystem.ts` (1446 Z) | direkt Phaser, Waffen-/Treffer-Auslösung, hitParticles | GameRenderer (HIT/DEATH) + RenderPort | **L** | **T1** |
| `src/systems/ProjectilePool.ts` (393 Z) | direkt Phaser; `simAnchorView`-Muster schon rein | RenderPort (Projektile) | M | **T1** |
| `src/systems/EnemyProjectiles.ts` (717 Z) | direkt Phaser, HD_GRIDS, shotTextureFor | RenderPort (Gegner-Schüsse) | M | **T1** |
| `src/systems/DamageNumbers.ts` (456 Z) + `src/logic/damage-numbers.ts` | direkt Phaser (Screen-Overlay-Labels) | HUD-Overlay (Leitfaden §8/§9) | M | **T1** |
| `src/logic/death.ts`, `fx-caps.ts`, `lod.ts`, `feedback.ts` (922 Z) | rein (kein Phaser-Import) — FX-Klassen, Alpha-Caps, LOD-Budgets, Shake/HitStop | Port-Politik (Kappungen auf 3D übertragen) | M | **T1** |
| `src/gfx/gen-fx.ts` (2603 Z) | FX-Frames/Evolution-Signaturen als Grid-Daten (Frame-Daten teils phaser-annotiert) | Textur-Quelle für 3D-Partikel-Atlanten | M | **T1** |
| `src/gfx/hazardDisc.ts` (377 Z) | Bake von Telegraph-Disc/Ring-Texturen | Textur-Quelle (Telegraphen) | M | **T2** |
| `src/systems/BossSystem.ts` (653 Z) | direkt Phaser, HUD-Rects, Intro-Zoom | GameRenderer (BOSS) + RenderPort | **L** | **T2** |
| `src/systems/Hazards.ts` (396 Z) | direkt Phaser, Telegraph-Alphas (rimPulse/warnDisc) | RenderPort (Telegraphen) | M | **T2** |
| `src/systems/ChestSystem.ts` (625 Z) | direkt Phaser, Reveal-Sequenz (chest-reveal.ts rein) | GameRenderer (CHEST) + RenderPort | M | **T2** |
| `src/systems/PickupSystem.ts` (590 Z) | direkt Phaser, Gems/Momente/Ringe | RenderPort (Pickups) | M | **T2** |
| `src/logic/bosses.ts` (354 Z), `logic/chest-reveal.ts` (143 Z) | rein | bleiben (Sim-Daten) | — | (T2 konsumiert) |
| `src/gfx/gen-bosses.ts` (1448 Z) | Boss-Sprite-Daten (AUTO-GENERIERT) | Billboard-Textur-Quelle (A2-Assets) | S (Lesen) | **T2** |
| `src/logic/sprite-frames.ts` (80 Z) | rein: enemy/boss/elite Frame-Keys | Daten-Quelle Billboards | S | **T2** |
| `src/render3d/billboards.ts` (155 Z) | Spike: instanzierte Billboard-Gegner | (3D-Basis für T2-Bosse) | M | **T2** |
| `src/render3d/lights.ts` (64 Z) | Spike: Lichter+Nebel-Rig | (3D-Basis für Effekt-Lichter §6.2) | M | **T1** |
| `src/scenes/UI.ts` (1431 Z) | HUD direkt Phaser (Banner, HP, Icons, Boss-Bar) | HUD-Overlay (Leitfaden §9) | **L** | **T3** |
| `src/scenes/Loading.ts` (168 Z), `Boot.ts` (103 Z) | Ladeszene mit Laterne+Fortschritt (fiktiver Fortschritt-Timing) | **GameRenderer.init mit echtem Fortschritt** | M | **T3** |
| `src/scenes/Title.ts` (435 Z), `CharSelect.ts` (265 Z), `Results.ts` (252 Z), `Credits.ts` (110 Z) | direkt Phaser | Menüs dürfen bis M11-port in Phaser bleiben (§9); danach Overlay | M | **T3** |
| `src/ui/menu-core.ts`, `options-core.ts`, `touch-targets.ts` (303 Z) | **rein** (m11-ui-pure-contract, PURE_CONTRACT-Liste stabil) | bleiben — v2-fertig | — | (T3 konsumiert) |
| `src/ui/menu.ts` (143 Z), `options-menu.ts` (267 Z) | dünne Phaser-Adapter (Allowlist) | Adapter → 3D-Overlay-Adapter | M | **T3** |
| `src/gfx/font.ts`, `glyphs.ts`, `text.ts`, `icons.ts`, `gen-icons.ts`, `gen-ui.ts`, `gen-title.ts` (~1.100 Z) | Schrift/Icons/Titel als Grid-Daten, teils phaser-Texturnutzung | HUD-Overlay-Quelle (2D-Canvas/Ortho) | M | **T3** |
| `src/gfx/vignette-bg.ts` (145 Z), `warmup.ts` (314 Z) | Menü-BG-Overlay / Warmup-Tasks (Glyphen, Ladeliste) | Overlay + **init-Warmup** | S–M | **T3** |
| `src/gfx/atlas.ts`, `bakeAtlas.ts`, `textures.ts`, `textures-build.ts`, `chars.ts`, `enemySprites.ts` (~2.700 Z) | Runtime-Atlas + Textur-Erzeugung (direkt Phaser-Texturnutzung) | **GameRenderer.init** (Atlas-/GLB-Laden) | **L** | **T1** (Infra-Claim, T2/T3 konsumieren) |
| `src/audio/AudioSystem.ts` (352 Z) | FRAMEWORK-ADAPTER fertig (m11-audio-decouple; Phaser nur Typquelle) + `SoundSink` | (fertig entkoppelt) | — | (kein Port) |
| `src/input/TouchControls.ts`, `Gamepad.ts` (805 Z) | direkt Phaser | bleibt v1 bis nach M11-gate; **fremd-claimed** (`m11-input-touch-feel`) | — | **keine T-Karte** (Bedarf melden, s. K3) |
| `src/scenes/…` Konfig/Daten `src/data/*`, `src/logic/*` übrige | rein / Sim-Seite | — | — | (S3–S5, nicht T-Karten) |

### Notizen zum Stand

- **S1–S3 sind gemerged:** `src/sim/**` (units/state/clock/events/view) ist import-guard-teste
  sauber; `SimView`/Ring sind die Renderer-Anker. Die T-Karten bauen Consumer (keine Produzenten!) —
  `src/sim` bleibt unangetastet.
- **Offene Port-Lücke (S3–S5):** Feedback-Pfad (Audio/FX/Banner) hängt noch an direkten Aufrufen +
  `scene.events` in FxSystem/BossSystem. Die T-Karten dürfen den Event-Konsum **zusätzlich** anbauen,
  aber die Ablöse-Entscheidung liegt bei der Sim-Migration (m11-split-events.md, Ausblick 2).
- **BlendMode-Numbers:** `render-port.ts` dokumentiert, dass Phaser-Adapter nur Zahlen-BlendModes
  akzeptieren — jede Portierung von ADD-Glows muss das Mapping beachten (Risiko, siehe K2).

---

## K2 — T1/T2-Entwurf: m11-port-fx und m11-port-bosses (#15484)

Beide Karten starten **nach P3** (Dom-OK zum Prototyp, Leitfaden §13) und **nach A1–A3** soweit
Billboard-Assets gebraucht werden (Plan v2.md: T1–T3 after P3, A2–A3). Jede Karte = Owner-Persona
+ Kontrolleure (Leitfaden §12): T1 vfx-artist (Ilse) / vfx-check + perf-check; T2 gameplay-dev
(Jonas) / vfx-check + playtester (+ art-director für Boss-Lesbarkeit). Gremien: **Budget §10**
(≤ 120 Draw Calls, ≤ 250k sichtbare Tris inkl. Schattenpass, JS ≤ 5 ms/Frame, 0 Allokationen im
Frame) und **Beleg „Renderer-String ≠ SwiftShader“** in jedem JSON.

### T1 — m11-port-fx: Waffen/Evolutionen, Effekt-Lichter

**Ziel:** Alle 6 Waffen (8 Stufen) und 6 Evolutionen samt Treffer-/Todes-/Projekt-Effekten als
3D-Partikel/Emissive/Effekt-Lichter (Leitfaden §8) — „Wow“-Hebel ist das Effekt-Licht, nicht die
Partikelzahl. Player-Body/Shadow/Light hängen heute schon am `RenderPort` (Run.ts) — T1 ist die
erste Karte, die den Port produktiv weitet.

**area-Liste (disjunkt, konkrete Dateien):**

| Datei | Arbeit |
|---|---|
| `src/scenes/Run.ts` | Port-Verdrahtung (Claim! T2/T3 ergänzen über ihre Adapter, nicht direkt), FX-Feedback-Consumer |
| `src/systems/FxSystem.ts` | FX-Runtimes auf instanzierte Quads/Emissive umstellen, ADD-Glow → Alpha-Test+Bloom |
| `src/systems/CombatSystem.ts` | Treffer-/Waffen-FX-Auslösung über GameRenderer-Events (HIT/DEATH) |
| `src/systems/ProjectilePool.ts` | Spieler-Projektile als Billboard-Quads (simAnchorView-Muster bleibt) |
| `src/systems/EnemyProjectiles.ts` | Gegner-Schüsse als Billboards, `shotTextureFor` → Atlas-UV |
| `src/systems/DamageNumbers.ts` + `src/logic/damage-numbers.ts` | Schadenszahlen als HUD-Overlay-Schicht (Aggregat-Logik bleibt rein) |
| `src/logic/death.ts`, `fx-caps.ts`, `lod.ts`, `feedback.ts` | Kappungen/LOD auf 3D-Politik übersetzen (Alpha-Floors → Licht-/Bloom-Budget) |
| `src/gfx/gen-fx.ts` | FX-Grid-Daten in 3D-Partikel-Atlanten (kein Neumalen, Grids bleiben) |
| `src/gfx/atlas.ts`, `bakeAtlas.ts`, `textures.ts`, `textures-build.ts`, `chars.ts`, `enemySprites.ts` | Render-Textur-Infrastruktur: `GameRenderer.init`-Ladepfad (T2/T3 konsumieren) |
| `src/render3d/lights.ts` | Effekt-Licht-Pool (≤ 8, Priorität, Laterne unantastbar, §6.2) |

**Reihenfolge:** (1) Textur-Infrastruktur/`init`-Ladepfad → (2) Waffen-Projektile (ember als
Muster, dann 5 weitere) → (3) Treffer/Tod/Hit-Stop → (4) Evolution-Signaturen + Effekt-Lichter →
(5) Damage-Numbers-Overlay → (6) Tor.

**Tor (Kontrolleur prüft mit Beleg):**
- **5-s-Tablet-Video je Waffe (6) und je Evolution (6)** auf dem Redmi Pad (device-bridge,
  Spieler-Sperre), gespeichert unter `~/games/.evidence/m11-port-fx/`; vfx-check PASS je Video.
- Budget §10 messbar während der Videos (Telemetrie): ≤ 120 DC, ≤ 250k Tris, JS ≤ 5 ms.
- Treffer/Lesbarkeit: 300-Gegner-Szene, FX ohne Overdraw-Einbruch (perf-check, 10-min-Lauf).
- Determinismus-Test unverändert grün (T1 toucht `src/sim` nicht; `npm test` grün).
- Suite grün + `npx tsc --noEmit` + `npm run build` + Sichtprüfung (`shots/abnahme/`).

**Risiken:**
1. **fx-caps/Alpha-Böden aus M10:** `RUN_ADD_ALPHA_CAP/FLOOR`, `ADD_GLOW_ALPHA_FLOOR`,
   `SHOT_*`-Floors sind an Phaser-Blend-Zahlen und Overdraw-Kosten gebunden. In 3D sind additive
   Flächen DAS Mobile-Budget (Leitfaden §8) — die Caps müssen auf **Pixelfläche × Instanzzahl**
   umgerechnet werden, nicht 1:1 übernommen; sonst Chaos-Lesbarkeit-Rückfall (m10-chaos-legibility).
2. **BlendMode-Zahlen:** `render-port.ts` warnt — Phaser-Adapter nimmt nur Zahlen. ADD/normal-
   Mapping muss am Adaptergrenz-Test hängen, sonst stille Optik-Bugs.
3. **LOD-Budgets (`lod.ts`) kappen Alpha/Glow-Dichte** — 3D-Seite braucht Entsprechung
   (Effekt-Lichter streichen nach Priorität, nie die Laterne).
4. **Damage-Number-Aggregat** ist frame-genau deterministisch getestet — Overlay-Umzug darf
   Aggregate-Zeitpunkte nicht verschieben (Golden Frames).
5. **Feedback-Pfad noch S3–S5-gebunden:** T1 baut Event-Konsum zusätzlich; Doppel-Auslösung
   (scene.events + Ring) muss explizit verhindert/getestet werden.

### T2 — m11-port-bosses: Bosse, Truhe, Pickups

**Ziel:** 6 Bosse (Spawn alle 5 min, Mechaniken mit Telegraphen), Truhe inkl. Reveal-Sequenz,
Pickups (XP-Gems, Momente, Ringe) als HD-2D-Billboards/Meshes mit Alpha-Test (§6.3), Treffer-Blitz
/Tönung als Instanz-Attribute.

**area-Liste (disjunkt zu T1):**

| Datei | Arbeit |
|---|---|
| `src/systems/BossSystem.ts` | Boss-Billboards (Großformate), HUD-Rects/Intro-Zoom an 3D-Kamera anpassen, `GameRenderer.onBossSpawned` |
| `src/systems/Hazards.ts` | Telegraph-Discs/Ringe als Boden-Decals (Warnphasen-Zeiten bleiben Sim) |
| `src/systems/ChestSystem.ts` | Truhe als Billboard/Mesh + Reveal-Sequenz-Licht, `GameRenderer.onChestOpened` |
| `src/systems/PickupSystem.ts` | Gems/Momente instanziert, Magnet-/Dim-Alphas auf 3D |
| `src/logic/bosses.ts`, `src/logic/chest-reveal.ts` | rein — nur konsumieren (kein Edit ohne Sim-Lane) |
| `src/gfx/gen-bosses.ts`, `src/logic/sprite-frames.ts` | Boss-Frame-Daten → Billboard-Atlas (8 Richtungen × Rahmen) |
| `src/gfx/hazardDisc.ts` | Disc-/Ring-Bake → Decal-Texturen (Bake-Logik bleibt, Ziel ändert sich) |
| `src/render3d/billboards.ts` | Elite-/Boss-Varianten (Dyes/Elite-Rims aus `ELITE_TIER_DYES`) als Instanz-Attribute |

**Reihenfolge:** (1) Boss-Billboards (1 Boss als Muster, dann 5) → (2) Boss-Angriffs-Telegraphen
→ (3) Truhe + Reveal → (4) Pickups/Gems → (5) Elite-Dyes/Rims → (6) Tor.

**Tor (Kontrolleur prüft mit Beleg):**
- **5-s-Tablet-Video je Boss (6)** + je ein Video Truhe-Reveal und Pickup-Magnet
  (`~/games/.evidence/m11-port-bosses/`); playtester/vfx-check PASS.
- Boss-Lesbarkeit „in 1 s erkennbar auf jedem Biom“ (§6.3.4) — art-director-Note ≥ 4.
- Budget §10 (Boss-Pulse!): ≤ 120 DC, ≤ 250k Tris, JS ≤ 5 ms — gemessen im Boss-Moment
  (Telemetrie-Marker „bossSpawned“), nicht im Leerlauf.
- Truhe-Reveal-Zeiten (`chestOpenTimeline`) unverändert — Golden-Frame-/Determinismus-Beleg.
- Suite grün + tsc + build + Sichtprüfung.

**Risiken:**
1. **Boss-Größe vs. Texeldichte:** Nach dem 128-Texel/m-Update (Dom 21:45Z, native Auflösung)
   dürfen Bosse größer, **nicht dichter** werden — Atlasschnitt pro Boss prüfen (Texturspeicher
   ≤ 192 MB, Atlanten ≤ 2048²).
2. **Alpha-Test schreibt Tiefe:** Boss-Pulse/Tönungen, die heute per ADD über dem Sprite liegen,
   brauchen Instanz-Attribute (Tönung/Auflösung §6.3) statt Overdraw-Stapel.
3. **Elite-Rims sind Frame-Keys** (`ELITE_RIM_FRAMES`, `eliteRimFrameKey`) — müssen in den
   Billboard-Atlas mit rein; Elite-Dye-Farben via Instanz-Farbe, nicht Zusatztextur.
4. **Telegraph-Alphas sind gestuft** (`DISC_FILL_ALPHA_BY_STAGE`, `rimPulseAlpha`) — Decal-Shader
   muss die Stufen 1:1 abbilden, sonst Telegraph-Warnung weniger lesbar (M10-B3-Fix).
5. **Chest-Reveal ist Zeitsequenz-Ästhetik** (LID→BEAM→BURST→REVEAL mit Stagger) — Licht-/Partikel-
   Umsetzung darf die Reveal-Reihenfolge nicht weichspülen (Video-Beleg je Schritt).
6. **Abhängigkeit A2/A3:** Boss-Assets kommen aus der Schmiede; wenn A3 (Bosse+Pickups) noch nicht
   lane-done ist, arbeitet T2 mit Spike-Sprites (mockSim-Pfad) und wechselt am Ende der Karte.

---

## K3 — T3-Entwurf: m11-port-ui + offene Fragen (#15485)

### T3 — m11-port-ui: HUD, Menüs, Ladescreen

**Ziel:** HUD/Menüs/Ladescreen als Pixel-Overlay (Leitfaden §9) in derselben Auflösung wie die
Szene (Update 21:45Z: natives Render-Format, Fallback-Skala 0,75/0,5 — Auflösungsentscheidung
siehe offene Frage F1), gleiche Schrift (`font.ts`/`glyphs.ts`), Safe-Area wie v1,
**Ladescreen zeigt echten init-Fortschritt** von `GameRenderer.init` (Atlanten, GLBs,
Shader-`compile` vorwärmen). Menüs dürfen bis M11-port in Phaser bleiben (§9); T3 portiert sie
als Overlay und lässt den Szenenwechsel den Three-Renderer starten.

**area-Liste (disjunkt zu T1/T2, gegen src/ui/** + src/scenes/**):**

| Datei | Arbeit |
|---|---|
| `src/scenes/UI.ts` | HUD (Banner, HP, XP, Icons, Boss-Bar, EVO-Hint) als Overlay-Schicht; Layout-Konstanten bleiben |
| `src/scenes/Loading.ts` + `src/scenes/Boot.ts` | Ladescreen mit **echtem Fortschritt**: Progress-Callback an `GameRenderer.init` (Lade-Schritte = Atlanten/GLBs/Shader-Compile), Boot-Texturnutzung anpassen |
| `src/scenes/Title.ts`, `CharSelect.ts`, `Results.ts`, `Credits.ts` | Menü-Szenen auf Overlay-Adapter umstellen (§9; Look 1:1, Hintergrund-Szene = 3D) |
| `src/ui/menu.ts`, `src/ui/options-menu.ts` | Phaser-Widget-Adapter → Overlay-Adapter (purer Kern `menu-core.ts`/`options-core.ts` bleibt unverändert konsumiert) |
| `src/ui/menu-core.ts`, `options-core.ts`, `touch-targets.ts` | rein — nur konsumieren; PURE_CONTRACT-Liste darf nicht schrumpfen (Audit-Test) |
| `src/gfx/font.ts`, `glyphs.ts`, `text.ts`, `icons.ts`, `gen-icons.ts`, `gen-ui.ts`, `gen-title.ts` | Schrift-/Icon-/Titel-Daten als Overlay-Quelle (2D-Canvas/Ortho-Szene) |
| `src/gfx/vignette-bg.ts`, `warmup.ts` | Menü-BG-Overlay pixelgenau; Warmup-Tasks → echte init-Liste |
| `src/render3d/hud-overlay.ts` (**NEU**) | Ortho-/2D-Canvas-Overlay-Szene + `GameRenderer`-Fortschrittssignatur (mit engine-dev abstimmen) |

**Nicht im Bereich (fremd):** `src/input/TouchControls.ts`/`Gamepad.ts` — claimed durch
`m11-input-touch-feel`; Touch-Feel bleibt v1 bis nach dem Gate, nur Hit-Zonen-Geometrie
(`touch-targets.ts`) wird konsumiert. `src/audio/*` ist entkoppelt (SoundSink) — T3 ruft nur auf.

**Reihenfolge:** (1) init-Progress-Vertrag mit engine-dev + Ladescreen → (2) HUD-Overlay (HP/XP/
Boss-Bar als Muster) → (3) Menü-Adapter (Title/CharSelect) → (4) Results/Credits/Pause →
(5) Warmup/Safe-Area/Touch-Zonen-Nachweis → (6) Tor.

**Tor (Kontrolleur prüft mit Beleg):**
- **Ladescreen zeigt echten init-Fortschritt** — Beleg: Log/Screen-Shot während eines Kalten
  Starts, Progress springt mit tatsächlichen Ladeschritten (nicht interpoliert).
- **ux-check PASS** (Fokus, Wrap, Touch-Zonen ≥ 44×44 logisch in 360p/1080p/4K — Audit von
  m11-ui-menu-touch als Korridor) + **playtester** (0 JS-Fehler, Szenenfluss komplett).
- HUD-Lesbarkeit auf dem Tablet: Safe-Area (Notch) belegt, Boss-Bar nicht verdeckt (BOSS_SAFE_TOP).
- Budget §10 für die Overlay-Schicht: HUD kostet keinen DC-Überschuss (≤ 120 gesamt), JS ≤ 5 ms
  inkl. HUD-Zeichnung.
- Suite grün + tsc + build + Sichtprüfung (`shots/abnahme/`).

**Risiken:**
1. **Menü-Übergang Phaser→Overlay:** Szenenwechsel startet den Three-Renderer — doppelte Canvas/
   Kontexte verhindern (ein WebGL-Kontext, Overlay im selben Renderer); sonst Heap-/Kontext-Fehl-
   schläge auf Android.
2. **init-Fortschritt ist ein Vertrag mit engine-dev:** `GameRenderer.init` ist Promise-basiert
   (§5.2) — Progress-Signatur muss früh geklärt werden, sonst baut Loading.ts wieder einen
   fiktiven Fortschritt (v1-Problem).
3. **Auflösungs-Kopplung:** Overlay-Auflösung hängt an der offenen Frage F1 (512px-Look/nativ);
   Glyph-Rendering skaliert ganzzahlig — keine fraktionalen Skalen (§13).
4. **PURE_CONTRACT-Rückfall:** Wer „ganz schnell“ in `menu-core.ts`/`options-core.ts` Phaser-
   Imports ergänzt, zerstört die v2-Verträglichkeit — Audit-Test (`m11-ui-audit`-Muster) muss grün
   bleiben.
5. **Safe-Area + dynamische View-Breite** (`logic/view.ts`, Höhe 360): HUD-Anker müssen bei
   Seitengrößen-Wechsel (Drehung) neu sitzen — Golden-Frame-Risiko.

### Offene Fragen (K3)

Nur **produktentscheidende** Fragen gehören nach `~/games/coding-brain/Lead/Fragen an Dom.md`
(Stand: Frage 1 „Vollumbau v2 starten?“ ausstehend). Diese Lane trägt dort **NICHT selbst ein** —
Verweis an Rhea/Lead:

| # | Frage | Produktentscheidung? | Wohin |
|---|---|---|---|
| F1 | HUD-/Overlay-Auflösung im nativen „512px-Look“ (21:45Z): Overlay in derselben Auflösung wie die Szene, oder eigene Overlay-Stufe? Betrifft Glyph-Schärfe + JS-Budget auf dem Tablet. | **Ja** (Look + Lesbarkeit) | `Fragen an Dom.md` (über Rhea, mit T3-Tor verknüpft) |
| F2 | Menü-Look in v2: 1:1-Übernahme des v1-Menülooks auf 3D-Hintergrund, oder HD-2D-Mood (Nebel/Licht) für Titel/CharSelect? | **Ja** (Look) | `Fragen an Dom.md` (über Rhea) |
| F3 | Damage-Numbers in v2: HUD-Overlay wie v1 (Aggregat-Lesbarkeit) oder Welt-Billboards (Ortsbezug)? T1-Entwurf geht von Overlay aus. | **Ja** (Spielgefühl) | `Fragen an Dom.md` (über Rhea) |
| F4 | Effekt-Licht-Priorität bei > 8 Lichtern (Waffen vs. Evolutionen vs. Bosse): Reihenfolge technisch festlegbar — Kappungspolitik genügt Lane-Entscheid? | Nein (technisch, vfx-check entscheidet mit Video-Beleg) | T1-Entscheidung in Lane-Doku |
| F5 | init-Progress-Signatur (Schrittgranularität, Promise-API) | Nein (technisch) | engine-dev-Abstimmung, Ergebnis in K3-Nachtrag |
| F6 | Menüs bleiben bis M11-port in Phaser (§9) — genau welcher Schnitt?: Menü-Szenen erst am Ende von T3 portieren oder Parallelpfad ab T3-Start? | Nein (Reihenfolge, Lead) | Rhea/Plan bei T3-Start |

---

## Kennzahl: geschätzte Größe je T-Karte (für Doras Einreihung)

| T-Karte | area-Dateien (bestehend) | neue Dateien | geschätzte Karten (à ~45 min) | Begründung |
|---|---|---|---|---|
| T1 m11-port-fx | 14 (Run, 5 Systeme, 4 logic, gen-fx, lights) + 6 Atlas-/Textur-Dateien | 1 (fx-Adapter) | **6–7 Karten** | Textur-Infra 2, Waffen-Port 1–2, Evos+Lichter 1, Damage-Overlay 1, Tor 1–2 |
| T2 m11-port-bosses | 10 (4 Systeme, 2 logic, 3 gfx, billboards) | 0–1 (decal-Adapter) | **5–6 Karten** | Boss-Muster 1, 5 Bosse 1, Telegraphen 1, Truhe 1, Pickups 1, Tor 1 |
| T3 m11-port-ui | 13 (2 UI-Adapter, 4 Szenen + UI, 7 gfx) | 1 (hud-overlay.ts) | **5–6 Karten** | init-Progress 1, HUD 1–2, Menüs 1–2, Tor/Ux 1 |

Summe: **~16–19 Karten**. Reihung nach P3 + A2/A3 (Boss-Assets); T3 kann nach dem init-Vertrag
(früh) teilweise parallel zu T1 laufen, solange die area-Disjunktion (K2/K3) und der Run.ts-Claim
(T1) gehalten wird.

## Offene Punkte dieser Lane

- **Run.ts-Claim:** T1 hält den einzigen Claim auf `src/scenes/Run.ts`; T2/T3 liefern ihre
  Anbindungen als Adapter-Dateien. Falls der Disponent lieber je-Lane-Wiring will: Bedarf in
  `/home/ai/games/.dispatch/requests.md`, Merge-Reihenfolge dann T1 → T2 → T3.
- **Feedback-Migration (S3–S5)** liegt vor den T-Karten funktional offen (Ring-Konsum ist
  zusätzlich, nicht ersatzweise) — siehe K1-Notiz.
- **Touch-Input** (`src/input/TouchControls.ts`, `Gamepad.ts`) ist fremd-claimed
  (`m11-input-touch-feel`) und aus allen T-areas bewusst herausgelassen.
