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
