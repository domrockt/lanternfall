# Lane m11-render3d-chest-open-moment

Ziel: Dom-Kernmoment „Truhe spawnt wie in Vampire Survivors“ im 3D-Proto — der
Öffnungs-Moment muss sichtbar zünden. CHEST_OPEN-Ramp (fx.ts, NUR Konsum) mit
der chest.ts-Bühne koppeln (Glow/Emissive-Kurve über die Öffnungsdauer) +
kurzer Scale-/Glanz-Akzent am Öffnungs-Punkt. Kein Gameplay-/Loot-Change.

Karten: #19119 (K1 Ist-Beleg) · #19120 (K2 Ramp-Kopplung) · #19121 (K3 Akzent) ·
#19122 (K4 Vorher/Nachher + Pins + art-director).

## K1 — Ist-Beleg Öffnungs-Moment (#19119)

Werkzeug: `scripts/m11-chest-open-probe.mjs` (rc=0, einmaliger Lauf, Muster
`m11-render3d-cheststage-probe.mjs`). Tick-Serie über die volle Öffnungsdauer
(TTL 1600 ms ≈ 96 Ticks), Glow-Attribut + Instanz-Scale je Tick.

Belege: `~/games/.evidence/m11-render3d-chest-open-moment/` (chest-open-probe.json,
chest-open-{closed,lid,burst,late}.png). Vorher-Abnahme-Shot:
`shots/abnahme/m11-chest-open-vorher.png` (Deckel-Moment, ageMs ≈ LID).

Was heute feuert (Beleg aus chest-open-probe.json):

- Deckel-Moment: `lid`-Übergang feuert (Textur closed→open nach LID 280 ms ≈
  17 Ticks) und pusht das CHEST-Ring-Ereignis → FxLayer rendert den
  FX_CHEST_RAMP-Glow-Puls. Glow-Attribut während der Öffnung aktiv
  (max 0,9998).
- Despawn nach TTL sauber (live=0, genau 1 Despawn, keine Leichen-Instanz).

Was fehlt (Befunde, `findings` im JSON):

- **Keine Ramp-Kurve über die Öffnungsdauer:** `chestGlowPhase` klammert
  ageMs/CHEST_OPEN_LID_MS → nach dem Deckel (280 ms) ist die Phase dauerhaft 1
  (`glowPhaseLateClamped: true`), die restlichen ~1320 ms steht die Ramp auf
  konstantem Wert; nur der Puls (±0,15) variiert (`decayRatio` früh→spät =
  0,959 ≈ flach). Kein Anstieg→Peak→Decay, die Öffnung „atmet“ nicht.
- **Kein Scale-/Glanz-Akzent am Öffnungs-Punkt:** Instanz-Scale über die
  gesamte Öffnung konstant (`scaleMaxDeviation: 0`) — der Deckel-Moment
  unterscheidet sich kinetisch in nichts vom Rest der Öffnung.
- **Harter Schnitt am Ende:** Glow steht auf dem letzten offenen Tick bei
  0,840 und springt danach auf 0 (`glowAfterFinishMax: 0`) — kein Ausklingen.

Renderer-Beleg: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(kein SwiftShader, gültig).

## K2 — Ramp-Kopplung (#19120)

`src/render3d/chest.ts` (fx.ts NUR konsumiert — `FX_CHEST_RAMP`-Puls, kein
Edit):

- `chestOpenRamp(ageMs)`: Glow/Emissive-Kurve über die Öffnungsdauer —
  Anstieg mit der SSOT-Glow-Phase (`chestGlowPhase`, 0→1 bis LID) bis zum
  Burst-Peak (1 beim Loot-Moment, 420 ms), dann quadratisches Ausklingen bis
  zum Despawn bei `CHEST_OPENING_TTL_MS`. Behebt die K1-Befunde „flach nach
  LID“ und „harter Schnitt am Ende“.
- `chestOpenGlow(ageMs, glowPhase, timeSec, seed)`: Ramp-Kurve ×
  FX_CHEST_RAMP-Puls + Glanz-Blitz am Deckel-Moment, geklemmt auf ≤ 1.0
  (Near-White-Band). Deterministisch: nur ageMs + fester Sim-Tick (`timeSec =
  tick·SIM_TICK_STEP`), kein RNG/Wallclock.

Pins: `tests/render3d-chest-open-moment.test.ts` (9 Tests, 4 Pin-Gruppen) —
Ramp deterministisch (gleicher Tick → gleicher Wert), monotoner Anstieg =
SSOT-Phase bis Burst, quadratisches Ausklingen, SSOT-Kopplung der Bühne
tick-genau bitgleich (Despawn im Tick 96 bei TTL 1600 ms). Commit 81976eea.

## K3 — Pop-/Glanz-Akzent (#19121)

- `chestOpenPop(ageMs)`: Sinus-Bump, Peak GENAU beim Deckel-Moment (LID,
  280 ms), Fenster 2·LID = 560 ms ≪ TTL — kurz, außerhalb der Öffnung 0.
  In `writeSlot` als Scale-Faktor `1 + pop·CHEST_OPEN_ACCENT.popScale (0.09)`
  aufs Mesh (Kontakt-Ellipse konstant).
- `chestOpenShine(ageMs)`: Glanz-Blitz ab Deckel, Dauer 180 ms, Amplitude
  0.55 (≤ 1.0) — fließt über `chestOpenGlow` in den Glow-Treiber.

Nachher-Belege (gleicher Probe-Lauf, rc=0):

| Kennzahl (Probe) | Vorher (K1) | Nachher (K3) |
|---|---|---|
| decayRatio früh→spät (Ramp lebt) | 0,959 (flach) | **0,035** (Decay-Kurve) |
| scaleMaxDeviation (Pop) | 0 (kein Akzent) | **0,070** |
| Glow letzter offener Tick | 0,840 (harter Schnitt) | **0,0002** (weiches Ende) |
| Glow-Max während Öffnung | 0,9998 | 1,0 (Near-White-Deckel) |

Commit 112aae74.

## K4 — Vorher/Nachher + Abnahme (#19122)

- Shots: `shots/abnahme/m11-chest-open-vorher.png` (Deckel-Moment vor der
  Änderung, aus K1-Probe) und `shots/abnahme/m11-chest-open-nachher.png`
  (Deckel-Moment nach K2/K3, gleicher Probe, gleiche Kamera) — beide aus
  `~/games/.evidence/m11-render3d-chest-open-moment/` (chest-open-probe.json
  + 4 Phasen-Shots).
- Tests: `npx vitest run tests/render3d-chest-open-moment.test.ts` 9/9 PASS,
  `tests/render3d-chest-stage.test.ts` unverändert grün (kein Bruch der
  Bühnen-Verträge). `npm run build` rc=0.
- Full-Suite: 3579/3580 grün; **1 Vorher-fehlender, fremder Fehler**:
  `tests/bog-rat-toad-proc.test.ts` (Giftkröten-Dreiecksbudget 180 > 156) —
  verursacht durch die Rezept-Änderungen der Lane
  m11-atlas-rezeptbakes-reabnahme (Commits 9b2737a9/36b06309 vom 29.11.),
  Dateien außerhalb dieses Lane-Bereichs, nicht durch diese Lane. Bedarf an
  den Disponent gemeldet.
- art-director-Urteil: **PASS, 4/5** (Abnahme 29.11.). Befund: Moment zündet
  sichtbar (Glow-Halo „schwach sichtbar“ → „klare warme Lichtwolke“, Schacht
  heller/breiter, Pop im Bild nachvollziehbar), Near-White-Band respektiert
  (Deckel exakt 1.0, nicht überschritten, Truhe bleibt lesbar), Pixel-Look
  gewahrt (nearest, harte Kanten, keine Glättung durch den Pop), Lesbarkeit
  im Dunkel ok. Kleiner Abzug (kein Blocker): Lichtschacht sehr geradlinig —
  optional Folge-Karte: leicht trapezförmige Schacht-Form / 2–3 Funkel-Pixel
  am Burst. Belege: `~/tmp/m11-render3d-chest-open-moment/{vorher,nachher}*-*.png`.

