# Lane m11-render3d-post-dim-glow — dim-additive Glows: Kern-Chroma gegen die Grauachse

**Ziel (Briefing):** Schwache (dim-additive) Waffen-/Evo-Glows dürfen in der Post-Tonung nicht zur
Neutralton-Grauachse konvergieren (FIX-Urteil der Abnahme m11-render3d-weapon-fx-zielbild K4,
„Kern-Messbefund": frost/eternal_winter/soul_beacon Kern ≈ 0.33/0.33/0.33). Scope NUR
src/render3d/post.ts — der Stand nach Merge m11-render3d-glow-tonung (ee7659d3) ist Basis, nicht
Rückbau. fx.ts/weaponsVfx.ts (PAL-Chroma-Deckel, Ursache 1) sind fremder Claim (Lane
m11-render3d-fx-shapes) und werden NICHT angefasst.

**Bereich (Disponent):** src/render3d/post.ts · scripts/m11-render3d-post-dim-glow-probe.mjs ·
tests/render3d-post-dim-glow.test.ts · docs/lanes/m11-render3d-post-dim-glow.md ·
shots/abnahme/m11-post-dim-glow-*.png. Karten: #22265–#22284 (reserviert), genutzt #22265–#22268.

## K1 — Vorher-Beleg (#22265)

Probe `scripts/m11-render3d-post-dim-glow-probe.mjs` (Muster m11-glow-tonung-probe, Methodik
identisch: Szene GEFRRIEN `source.advance(0)`, fx fix dt=1/60, post fix tSec=0, Re-Baseline je
Effekt; KERN = Mittel der hellsten 25 % Diff-Pixel — Metrik unverändert zur Vorgänger-Lane,
Vergleichbarkeit über Lane-Grenzen). 3 schwache + 3 starke Kontrollen (lantern neu gegenüber der
Vorgänger-Lane). **Akzeptanzgrenze VOR der Nachher-Messung fixiert** (K1, unten).

**Vorher-Zahlen** (`~/games/.evidence/m11-render3d-post-dim-glow/m11-post-dim-glow-probe-vorher.json`,
2026-11-29, Renderer **Mesa Intel(R) Graphics (RPL-S)** = iGPU, gültig):

| Signatur | Kern (normiert) | Kern-Chroma (Grauachse) | Plan-Chroma | dirDistPlan | Kern-Luma (Diff) | Kern abs 0–255 |
|---|---|---|---|---|---|---|
| frost | 0.306/0.338/0.356 | **0.0505** | 0.0357 | 0.0102 | 0.330 | 62/68/72 |
| eternal_winter | 0.300/0.341/0.359 | **0.0588** | 0.0489 | 0.0071 | 0.331 | 75/85/90 |
| soul_beacon | 0.325/0.343/0.331 | **0.0179** | 0.0279 | 0.0156 | 0.337 | 97/102/99 |
| ember (Ktrl.) | 0.670/0.250/0.081 | 0.5886 | 0.4510 | 0.0976 | 0.356 | 110/41/13 |
| lantern (Ktrl.) | 0.505/0.362/0.133 | 0.3713 | 0.3449 | 0.0203 | 0.379 | 131/94/35 |
| phoenix (Ktrl.) | 0.482/0.353/0.165 | 0.3164 | 0.3449 | 0.0202 | 0.370 | 156/115/54 |

Tore: Near-White 0 % (alle 6, ≤ 4.16) ✓ · fx-JS p95 0.10 ms (≤ 0.2) ✓ · frame-JS p95 1.0 ms ·
0 JS-Fehler **nicht** erfüllt: 4 konsistente Shader-Kompilierfehler (`vWorld : undeclared
identifier`, lights.ts Firefly/Lantern-Wrap) — **bekannter Fremd-Defekt** (bereits von
m11-render3d-glow-tonung als Nebenfund in ~/games/.dispatch/requests.md gemeldet, fremder Claim),
identisch zum Vorher-Lauf jener Lane; Messung nicht verzerrt (Fehler konsistent Baseline/Still).

**Befund (gegenüber dem Kern-Messbefund der weapon-fx-zielbild-Lane, gemessen VOR dem
Glow-Tonung-Merge):**
- frost und eternal_winter tragen ihre Element-Farbe am Kern wieder (Chroma 0.0505/0.0588,
  Richtung b>g>r = eisblau) — der gemergte Band-Knee (GLOW_CHROMA_RESTORE) wirkt.
- **soul_beacon fällt weiter auf die Grauachse:** Kern-Chroma 0.0179 (nur 64 % des Plan-Chroma
  0.0279), Kern-RGB (0.325/0.343/0.331) — g>r, b nur knapp über r; kalt-türkis ist nicht lesbar.
  Ursachenkette passend zu seiner Luma-Lage: höchste Kern-Luma der drei (0.337 Diff) → sitzt im
  fallenden Ast des Band-Knees (peakHi 0.55) UND im Warm-Hebel des Split-Tonings
  (smoothstep 0.50–0.78) — der warme multiplikative Tint (r↑, b↓) komprimiert genau die
  Cyan-Chroma, die der Knee vorher angehoben hat.
- Starke Glows korrekt (lantern/phoenix dirDist 0.020; ember über-sättigt wie in glow-tonung K3
  dokumentiert — Kern-SELEKTIONs-Verschiebung, Kontrolle, unverändert).

## Akzeptanzgrenzen (fixiert nach K1, vor der Nachher-Messung)

1. **Grauachse:** Kern-Chroma JEDE schwache Signatur ≥ **0.03** (Pin-Schwelle,
   `CORE_CHROMA_GATE` im Probe; über dem Ist von soul_beacon 0.0179, unter frost 0.0505).
2. **Plan-Band:** Kern-Richtung dirDistPlan ≤ **0.05** UND Kern-Chroma ≤ **2× Plan-Chroma**
   (keine Übersättigung; frost/ew sind bereits 1.2–1.4× Plan).
3. **Regression starke Glows:** je Kanal |Δ Kern-RGB| ≤ **0.02** gegen den Vorher-Lauf
   (ember/lantern/phoenix).
4. Near-White ≤ 4.16 % · fx-JS p95 ≤ 0.2 ms · Renderer iGPU · lumaMean-Band der Nacht-Szene
   unverändert (luma-erhaltende Rotation, Pins night-exposure/post-grade/post-zielbild laufen).

## K2 — Fix (in Arbeit)

Form (Treffer auf soul_beacon, ohne die starke Glows/ember/Highlights zu berühren): siehe Commit.
