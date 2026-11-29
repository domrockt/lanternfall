# Lane m11-render3d-fx-cap-500 — FX-Ebene im 500er-Chaos: Entfernungs-LOD + Nutzungs-Cap

Ziel: Effekt-Ebene bei Minute-25-Dichte bezahlbar UND lesbar halten (Dom-Kurs
„Effekte ausgereift“, hoechster Vorrang). Quad-/Ring-Nutzung im Chaos messen
und staffen: Entfernungs-LOD + Nutzungs-Cap in `src/render3d/fx.ts`. Keine
Balance-Aenderung, keine fremden Dateien.

## Methode

Probe `scripts/m11-fx-cap-probe.mjs` auf dem ECHTEN Game-Entry
(`dist/render3d/index.html?sim=bind&probe=1&res=host`) — echte FxLayer am
echten Fx-Ring (`__lf3d.fx.ring`), echte Kamera, echte Draw-Calls.

Ehrliche Eingrenzung: die Bind-Sim (`src/render3d/simSource.ts`) hat keinen
Kampf — die Ereignisbrücke emittiert nur SPAWN/DEATH aus SoA-Deltas, HIT gibt
es dort nicht. Die Minute-25-Ereignislast wird deshalb deterministisch am
VERTRAGSRAND in den echten Ring gepusht (Lastmodell „500-Gegner-Chaos“):
je Frame 30 HIT + 10 DEATH (haelfte nah 2–9 m, haelfte fern 12–40 m um den
Spieler, goldener-Winkel-Verteilung ohne RNG) plus LevelUp-Ring alle 120
Frames. Bei TTL hit 0.12 s / death 0.45 s ist die Billboard-Gruppe gesaettigt
(Ring-Cursor wrappt staendig). Keine FPS-Messung → ohne flock.

Belege: `~/games/.evidence/m11-render3d-fx-cap-500/` (JSON + PNG, ausserhalb
des Repos), Abnahme-Shots in `shots/abnahme/`.

## K1 — Vorher-Messung (Commit: Probe + Baseline)

`fx-cap-before.json` / `chaos-before.png`, Renderer `ANGLE (Intel, Mesa
Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.

| Metrik | Vorher (Cap/LOD aus) |
|---|---|
| liveQuads Mittel/Max | **128,0 / 128** (FX_QUAD_CAPACITY 128 → 100 % gesaettigt) |
| liveRings Mittel/Max | 0,44 / 1 |
| consumed | 2407,8 Events/s |
| Draw-Calls-Delta (FX an vs. idle) | 2 (Vertrag §10: 1 je Attribut-Gruppe) |
| Triangles-Delta | 258 (= 128 Quads·2 + 1 Ring·2) |
| fx.update JS | max 1,3 ms |
| JS-Fehler | 0 |

Befund: bei Chaos-Dichte ist die Nutzung **am harten Cap**, die gezeichneten
Glows sind zur Haelfte fern (12–40 m) — Overdraw/Unruhe im Chaos ohne
Lesbarkeitsgewinn. Genau hier setzen LOD + nutzungs-Cap an (K2).

## K2 — Cap/LOD (Implementierung)

*(folgt)*

## K3 — Nachher-Messung

*(folgt)*

## K4 — Belege / art-director

*(folgt)*
