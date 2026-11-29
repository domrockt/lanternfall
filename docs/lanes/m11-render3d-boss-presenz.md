# Lane m11-render3d-boss-presenz

Ziel (Dom): Bosse im 3D-Proto lebendig — „Bosse ausdrucksvoll, alle 5 min ein Boss".
2-Frame-Idle-/Präsenz-Bob + Spawn-Einblend-Kurve für die Boss-Billboards. Frames
kommen aus der bestehenden Billboard-Quelle (`public/v2/bosses/<id>/atlas.png`,
Bridge-Atlas: 3 v1-Frames, Forge-Atlas: 8 Frames je Richtung). KEIN Rezept-Edit,
kein main.ts-Edit. Karten #19099 (K1) – #19102 (K4).

## K1 — Ist-Aufnahme (#19099, Baseline vor Fix)

Probe: `node scripts/m11-boss-presenz-probe.mjs --tag before` → rc=0,
Belege `~/games/.evidence/m11-render3d-boss-presenz/` (presenz-before.json +
2 Shots 640×360).

IST-Befund (Renderer: Mesa Intel(R) Graphics (RPL-S), iGPU-Pflicht erfüllt):
- `spawnIntro=false` (Default) → Spawn ohne jede Einblendung: Boss erscheint im
  Frame der Aktivierung voll auf der Mirror-Position (kein Scale-, kein Alpha-Ramp).
- Bridge-Bosse (moor_queen, bell_golem, coven) statisch auf Atlas-Frame 0
  (uvBase [0,0] über 305 s Fast-Forward konstant) — keine Idle-Animation.
- Forge-Bosse zyklieren ihre 8 Frames (tick-gebunden, Vertrag
  render3d-boss-sim-bind — bleibt unverändert).
- Kein Präsenz-Bob: Position/Skalierung konstant zwischen den Frames.

## K2 — Präsenz-Bob (#19100)

(noch offen)

## K3 — Spawn-Einblend-Kurve (#19101)

(noch offen)

## K4 — Vorher/Nachher + Abnahme (#19102)

(noch offen)
