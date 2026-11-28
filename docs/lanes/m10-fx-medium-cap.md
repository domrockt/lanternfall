# Lane m10-fx-medium-cap — janky-remeasure K4 Hebel 2: medium-FX-Budgets senken

Ziel: den ADD-/Partikel-Flächen-Cap des medium-Tiers weiter senken (janky-remeasure
K4 Hebelliste Punkt 2), um den Anteil der Frames > 16,7 ms am Gerät zu drücken
(Befund: ~1/3 der Frames > 16,7 ms → 2-Vsync-Raster, bimodal p50 16,7 / p95 33,4,
auch bei niedriger Last). Das Pacing selbst (Hebel 1) läuft disjunkt in
m10-fps-pacing-timestep. HART: keine Blend-Mode-/Blend-Band-Änderungen (läuft in
m10-blend-band-followup).

## Karten

### K1: Vorher-Probe (#13559) — Status: läuft

`scripts/m10-fx-medium-cap.mjs` (Host-Harness, Muster m10-m25-density.mjs /
m10-janky-remeasure.mjs):
- M25-Fenster: `skipTo(1490)` → Minute ~24:50, danach Echtzeit (timescale 1).
- Interleaved natural/topup wie die remeasure-Lane: natural = Leerlauf-Telemetrie-
  Muster (natürliche Director-Dichte, primär), topup = 50-ms-Top-up auf 300 (Referenz).
- Geräteknoten-Emulation: Host rendert auf Mesa-iGPU — dort würde `probeDeviceNode()`
  den Adreno-710-Knoten nie erkennen und das medium-Tier wäre nie aktiv. Das Skript
  fälscht NUR den WebGL-Renderer-String (init script vor dem Spiel-Boot) und setzt
  DPR 2 (Viewport 640x400@2 = 1280x800 Device-px wie das Redmi Pad Pro). Alle Caps
  laufen danach über den echten Produktionscode (`isDeviceNode`, `classifyDeviceClass`,
  `DEVICE_MAX_*`, Tier-Budgets). Feld `emulated: true` im Beleg; echte Gerätebelege
  bleiben Aufgabe der Geräte-Lanes.
- Waffen-Set wie die Geräte-Methodik: 6 Evolutions-Waffen Lv8 (inkl. eternal_winter —
  Dauer-Aura ist ein realer FX-Verbraucher) + 6 Passives Lv5, god, autoPlay,
  LevelUps unterdrückt.
- Metriken je Fenster: fxActive-Median/Max/Mean, Partikel-Median/Max, Anteil Frames
  > 16,7 ms, rAF p50/p95/p99/worst, Tier-Verteilung.

Beleg: `~/games/.evidence/m10-fx-medium-cap/before.json` (außerhalb des Repos,
Regel Belege 28.11). Zahlen: siehe K4.

### K2: Fix (#13560) — medium-Budgets senken über bestehende Hebel

- `src/logic/quality.ts`: `QUALITY_BUDGETS.medium` senken — maxFxSprites 140→80,
  maxAddArea 9216→4096, particlesPerHit 14→10; NEU: Budget-Feld `maxParticles`
  (high 360 = Ist, medium 160, low 110, thermal 60) — der Partikel-Pool war bisher
  gar nicht tier-gekoppelt. HIGH-Budgets exakt unverändert (bitgleich).
- `src/config.ts`: `DEVICE_MAX_FX_ACTIVE` = medium.maxFxSprites → 80 (war 140),
  `DEVICE_MAX_PARTICLES` = medium.maxParticles → 160 (war 240) — Single Source
  bleibt das Budget.
- `src/systems/FxSystem.ts`: die beiden Spawn-Gates (FxSystem + ParticleSystem)
  klemmen zusätzlich an das Tier-Budget (`effectiveFxSpriteCap` /
  `effectiveParticleCap`, reine Funktionen in quality.ts). Damit greifen die
  Budgets am Tier (auch Desktop nach Regler-Abstieg), nicht nur am Geräteknoten;
  HIGH bleibt bitgleich (min(LOD-Cap, 220) = LOD-Cap). Keine Blend-Mode-Änderung —
  die Glow-Slot-/Depth-Band-Logik bleibt unangetastet.
- Nicht angetastet: `glowSlotCapForQuality` (reserviert, ungenutzt),
  `particlesPerHitFor` (unverdrahtet — Wiring läge in CombatSystem.ts, fremd
  beansprucht; Wert nur im Budget gesenkt, siehe K4 Rest-Hebel).

### K3: Nachher-Probe + Guard-Tests (#13561)

- Probe erneut → `~/games/.evidence/m10-fx-medium-cap/after.json`.
- `tests/fx-medium-cap.test.ts` pinnt die Budgets je Tier (HIGH exakt, medium neu),
  `DEVICE_MAX_FX_ACTIVE = 80`, `DEVICE_MAX_PARTICLES = 160` und die Cap-Helfer.

### K4: Urteil (#13562)

siehe unten.

## Ergebnis (K4)

TBD

## Gerät / Methodik-Grenzen

Host-Probe auf Mesa-iGPU mit Geräteknoten-Emulation: fxActive und Cap-Wirksamkeit
sind direkt übertragbar (gleicher Produktionscode), die >16,7-ms-Frame-Anteile sind
ein Host-Proxy (kein Present-/GPU-Pfad wie am Gerät) — das Geräte-Urteil bleibt
den Geräte-Lanes (m10-janky-remeasure / Endabnahme) vorbehalten.
