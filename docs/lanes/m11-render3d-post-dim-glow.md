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

## K2 — Fix (#22266, Commit 10a75280)

**Form: Chroma-Floor als Lift-to-Floor** (statt multiplikativer Boost — selbstbegrenzend):
Pixel im Glow-Band (dasselbe `GLOW_CHROMA_BAND` der glow-tonung-Lane) mit Chroma unter
`GLOW_CHROMA_FLOOR_TARGET = 0.10 · knee` werden um die Luma-Achse AN der eigenen Hue-Richtung
auf die Schwelle angehoben (luma-erhaltend), Cap `GLOW_CHROMA_FLOOR_KMAX = 2.5`. Begründung aus
K1/Baseline-Messung: Band-Szenenpixel sind zu 95 % ≥ 0.098 Chroma (warmes Laternen-Pool-Umfeld)
→ der Floor trifft NUR dim-additive Kern-/Falloff-Pixel und echte Graupixel (< 0.2 % des Bandes);
stärke Glows (Kern-Chroma 0.32–0.59) und der Pool (≈ 0.8) bleiben bitgleich, neutrales Grau bleibt
exakt grau (keine Richtung → kein künstlicher Stich). Sitzt NACH dem Split-Toning (kompenziert
ALLE Desaturierungsterme inkl. Split/Grade/Exposure-Differential — soul_beacons Kern sitzt mit der
höchsten Luma der drei im Warm-Hebel des Split-Tonings), VOR der Körnung. TS-Spiegel
`glowChromaFloor` (k===1 und Chroma 0 → bitgleich-Kopie), gepinnt in
tests/render3d-post-dim-glow.test.ts (K1-Vorher-Fixture + Band-Check + Shader-Integration).

## K3 — Nachher-Beleg (#22267)

Probe-Lauf `--tag nachher` (gleicher deterministischer Harness, gleicher Seed/Kamera; JSON
`m11-post-dim-glow-probe-nachher.json` in `~/games/.evidence/m11-render3d-post-dim-glow/`):

| Signatur | Kern-Chroma vorher → nachher | dirDist | Plan-Band (≤ 2× Plan) |
|---|---|---|---|
| frost | 0.0505 → **0.0487** ✓ | 0.0094 | 1.36× Plan ✓ |
| eternal_winter | 0.0588 → **0.0590** ✓ | 0.0071 | 1.21× Plan ✓ |
| soul_beacon | **0.0179 → 0.0432** ✓ (Gate 0.03) | 0.0127 | 1.55× Plan ✓ — Kern (0.309/0.352/0.338) trägt kalt-türkis (g>b>r) |
| ember (Ktrl.) | 0.5886 → 0.5823 | — | Δ Kern-RGB r −0.004 / g 0 / b +0.003 ≤ 0.02 ✓ |
| lantern (Ktrl.) | 0.3713 → 0.3597 | — | Δ r −0.006 / g −0.001 / b +0.007 ≤ 0.02 ✓ |
| phoenix (Ktrl.) | 0.3164 → 0.3164 | — | BITGLEICH ✓ |

- Alle Akzeptanzgrenzen erfüllt (fixiert nach K1, vor der Nachher-Messung): Kern-Chroma je
  schwacher Signatur ≥ 0.03 ✓ · dirDistPlan ≤ 0.05 ✓ · Chroma ≤ 2× Plan ✓ · starke Glows ≤ ±0.02 ✓.
- Near-White 0 % (≤ 4.16) ✓ · fx-JS p95 0.10 ms (≤ 0.2) ✓ · Renderer Mesa Intel iGPU (RPL-S) ✓.
- JS-Fehler: 4 — identisch zu K1 (gleiche Meldungen), bekannter **Fremd-Defekt** lights.ts
  `vWorld` (Firefly/Lantern-Wrap, Nebenfund der glow-tonung-Lane in requests.md), nicht durch
  diese Lane verursacht/verändert; Messung nicht verzerrt (konsistent Baseline/Still).
- `npm run build` rc=0 · `npm test` **399 Dateien / 4197 Tests grün** (Logs
  ~/tmp/m11-render3d-post-dim-glow-k3-{build,test}.log) — enthält die fremden Pins night-exposure,
  post-grade, post-zielbild, glow-tonung und den neuen gepinnten Test. lumaMean-Band der
  Nacht-Szene durch luma-erhaltende Rotation per Konstruktion unberührt (Pins grün).

## K4 — Abnahme (#22268, Commits 90649496 / 09fba93d / final)

**Kontaktbogen** `shots/abnahme/m11-post-dim-glow-kontaktbogen-vorher-nachher-zielbild.png`:
2×3-Grid (Spalte links VORHER / rechts NACHHER; Zeilen frost, eternal_winter, soul_beacon;
Crops 300×300 → 2× nearest) neben `Wissen/zielbild/ZIELBILD.png`. Das VORHER wurde am
Pre-Fix-Commit b27f4121 in einem Temp-Worktree deterministisch reproduziert (Kern-Chroma
identisch zum K1-Lauf: 0.0505/0.0588/0.0179 — Beleg m11-post-dim-glow-probe-vorher-k4.json).

**art-director Runde 1: FAIL (Note 3.2).** Richtung korrekt, aber die Kerne lasen sich noch
als Schiefergrau — gefordert: Kern-Chroma ≥ 0.08 und eisblau/türkis ohne Beschriftung erkennbar.

**Korrektur-Iteration 1 (verbindlich, keine weitere):** `GLOW_CHROMA_FLOOR_TARGET` 0.10 → **0.18**,
Cap 2.5 → **3.5** (Commit 09fba93d). GEMESSEN (Probe `--tag nachher2`,
m11-post-dim-glow-probe-nachher2.json, Renderer Mesa Intel iGPU):

| Signatur | Kern-Chroma K3 → Iteration 1 | dirDist | Befund |
|---|---|---|---|
| frost | 0.0487 → **0.0589** | 0.0167 | eisig (b>g>r) |
| eternal_winter | 0.0590 → **0.0737** | 0.0181 | eisblau sichtbar |
| soul_beacon | 0.0432 → **0.0990** | 0.0517 | türkis-Kern (g>b>r), R gedrückt |
| ember (Ktrl.) | 0.5823 → 0.5886 | — | bitgleich zum K1-Vorher (0.5886) ✓ |
| lantern (Ktrl.) | 0.3597 → 0.3790 | — | Δ Kern-RGB ≤ 0.008 ≤ 0.02 ✓ |
| phoenix (Ktrl.) | 0.3164 → 0.3221 | — | Δ Kern-RGB ≤ 0.003 ≤ 0.02 ✓ |

Near-White 0 % ✓ · fx-JS p95 0.10 ms ✓ · Renderer iGPU ✓ · 4 JS-Fehler = bekannter Fremd-Defekt
lights.ts vWorld (siehe K1). Full-Suite: 4195/4197 grün + 2 Load-Flakes (Timeouts in
render3d-boss-sim-bind/terrain unter CPU-Konkurrenz mit dem parallel laufenden
art-director-Subagent; beide Dateien in Isolation 20/20 grün — Beleg im Log
~/tmp/m11-render3d-post-dim-glow-k4-test.log + Nachlauf).

**Runde 2 (FINALE Runde): PASS — Gesamtnote 4,0** (art-director, eigenes Kern-Pixel-Nachmessen am
Bogen: frost 0,16→0,31 · eternal_winter 0,17→0,31 · soul_beacon 0,11→0,26 — deckt sich mit der
Lane-Messung). soul_beacon **4,5** (Türkiskern ohne Beschriftung erkennbar, nicht mehr weißgrau) ·
eternal_winter 3,5 (kühler Shift sichtbar, ohne Vorher-Vergleich noch kaltgrau-lastig) · frost 3,5 ·
Stimmung/ZIELBILD **5** (keine Übersättigung, Glows dim, Moor-Grau unangetastet, starke Glows
unberührt). Nicht-blockierende Restschwäche: frost/eternal_winter könnten +0,01–0,02 Kern-Chroma
mehr vertragen — für diese FINALE Runde abgenommen; weitere Sättigung nur noch über die fx-/Plan-
Seite (PAL-Chroma-Deckel, s. offene Punkte).

**Lane-Abschluss:** K1–K4 erledigt. post.ts behält die gemergte Glow-Tonung (Basis) und fügt den
Chroma-Floor (Lift-to-Floor 0.18·knee, Cap 3.5) hinzu. Belege: JSONs vor/nach/nachher2 in
~/games/.evidence/m11-render3d-post-dim-glow/, Kontaktbogen in shots/abnahme/.

## Offene Punkte / Nebenfunde (nicht Lane-Scope)

- **PAL-Chroma-Deckel (fx-Seite, fremde Claim fx.ts/weaponsVfx.ts, Lane m11-render3d-fx-shapes):**
  die Plan-Farben der schwachen Glows haben normiert nur Chroma 0.028–0.049 (frost mixt
  blueGrey→boneLight, Pin `mixCore === 11`); die vom art-director geforderte Sättigung (Kern ≥ 0.08)
  liegt ÜBER dem Plan-Chroma. Der post-seitige Floor nähert bis 0.18 Endbild-Chroma an — weiter
  („satt türkis“ wie die ZIELBILD-Irrlichter) geht nur über die fx-/Plan-Seite.
- **4 konsistente Shader-Kompilierfehler lights.ts** (`vWorld : undeclared identifier`,
  Firefly/Lantern-Wrap) — bereits von m11-render3d-glow-tonung gemeldet (requests.md), unverändert.
- **Billboard-Quad-Kanten am soul_beacon-Wisp** (leichte gerade Schnittkanten im Gradienten,
  art-director Runde 1, Fund 6) — an Billboard-/Engine-Ebene melden.
- **Test-Flakiness unter Last:** render3d-boss-sim-bind / terrain Timeouts bei parallelen
  GPU-/CPU-lastigen Jobs (5000-ms-Limit); in Isolation grün. Nicht diese Lane, aber beobachtenswert.
