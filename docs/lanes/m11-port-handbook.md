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

*(K2 — T1/T2-Entwurf folgt als nächster Commit, #15484)*
