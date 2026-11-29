# Lane m11-render3d-moor-nahband — Luminanz-Kompression im Moor-Ton-Nahband (2026-11-29)

Bedarf: art-director-Neuabnahme der Lane m11-render3d-scene-abnahme FAIL R1
(`~/games/.dispatch/requests.md`, 2026-11-29T07:2xZ): der Game-Entry-Shot liest als
Tageswiese — das Nah-Band der Splat-Mischung (MOOR_NEAR/MOOR_FAR-Kreis,
moorNearWeight) war luminanzehaltend und ergibt helles Grün.
Korrektur laut Bedarf: **Luminanz-Kompression im Moor-Ton-NAHBAND in
`src/render3d/worldfield.ts`** — Farbton bleibt Moor, Nahband-Helligkeit Richtung
Nachtdunkel komprimieren. Fern-Pfad (overview, > 100 m) und alle anderen Dateien
(lights.ts, post.ts, worldground-Daten) unberührt — kein Helligkeits-Hebel außerhalb
worldfield.ts, kein GRADE_CONTRAST-Dreh.

Karten: #18566 (K1) … #18570 (K5), reservierter Block #18566–#18585.
Commit-Präfix: `M6-m11-render3d-moor-nahband:`.

## Ausgangslage (geprüft, 2026-11-29T08:0xZ)

Die Lane-Basis enthält die Korrektur der Ursprungs-Lane m11-render3d-scene-abnahme
(Commit `89d0c6ce`, 07:16Z, Merge `06a0deac`): das Nahband ist dort mit
Kompressionsfaktor **0,75** auf die Moor-Ziel-Luminanz komprimiert (gameentry
80,10 → 63,65 gemessen). **Der Bedarf bleibt trotzdem offen**: der Game-Entry-Shot
liest VISUELL weiterhin als grüne Tageswiese (Beleg
`~/games/.evidence/m11-render3d-moor-nahband/m11-moor-nahband-before-game.png` gegen
`~/games/.evidence/m11-render3d-scene-abnahme/m11-render3d-scene-abnahme-after-gameentry.png`
— gleicher Eindruck, lumaMean allein ist nicht das Problem; der grün-dominante
Mischton bleibt luminanzhoch im Nahkern). Diese Lane vertieft die Kompression im
Nahband — Wert-Historie wird verbindlich weitergeführt (kein Suchlauf).

## K1 — Vorher-Beleg (Lane-Baseline, Ist-Stand der Basis)

Probe `scripts/m11-moor-nahband-probe.mjs` (Muster scene-probe; Game-Entry
`render3d/index.html?res=host&sim=bind`, nativ 1280×720, GLB-Route-Interception,
Shots game/nah/fern). **iGPU-Renderer „Mesa Intel(R) Graphics (RPL-S)“** (kein
SwiftShader).

| Shot | lumaMean | lumaP02 | lumaP98 | Michelson | Near-White % |
|---|---|---|---|---|---|
| game (Game-Entry, Pflicht) | **53,48** | 18,48 | 109,14 | 0,7104 | 0,12 |
| nah (closeup) | **59,73** | 31,40 | 163,95 | 0,6786 | 0,28 |
| fern (overview, Fern-Pfad) | **45,03** | 23,24 | 75,70 | 0,5302 | 0,02 |

Belege: `~/games/.evidence/m11-render3d-moor-nahband/nahband-before.json` +
`m11-moor-nahband-before-{game,nah,fern}.png`.

**Befund:** lumaMean(game) 53,48 liegt zwar unter der dawn-cycle-Nacht-Baseline
(68,08) — aber der Nahkern bleibt grün-dominant und luminanzhoch (lumaP98 109 im
game-Shot; Bodenregion im Shot liest als Wiese). Die 0,75-Kompression komprimiert
nur 75 % der Luminanz-Lücke Richtung Moor-Ziel — der Rest (25 % der Quell-Luminanz
des hellen Gras-Albedos) reicht für den Tageswiesen-Eindruck.

**Akzeptanzgrenzen dieser Lane (vor der Messung festgelegt):**
- lumaMean(game) relativ: **nicht heller als Vorher** (53,48) — deutliche Abdunklung
  des Nahbands erwartet und erwünscht.
- lumaMean(fern): **nicht dunkler als Vorher** (45,03) — Fern-Pfad unangetastet.
- Near-White ≤ 4,16 % (alle Shots).
- Fern-Pfad **bitgleich** (Assertion im Guard-Test K3): overview-Pfad (moorW = 0)
  unverändert.
- art-director: Game-Entry liest als Moor-Nacht (nicht Tageswiese), Note ≥ 4/5;
  gehärtete Kriterien: erst beschreiben, dann benoten; „Tag statt Nacht“ /
  „unerkennbare Szene“ = automatisch FAIL.
