# Lane m11-render3d-billboard-kanten — Billboard-Quad-Kanten am soul_beacon-Wisp

Ziel: art-director-Nebenfund der Lane m11-render3d-post-dim-glow (Runde 1, Fund 6):
"Billboard-Quad-Kanten am soul_beacon-Wisp — leichte gerade Schnittkanten im Gradienten".
Der Wisp-Gradient liest am Quad-Rand hart abgestanzt statt weich auslaufend.
Abnahme: Probe-JSON vor/nach (Kanten-Alpha), Shots, Tests gruen, art-director-Zoom-Urteil
ohne Schnittkanten (Note >= 4 am Wisp).

## Scope-Befund (K1, wichtig)

Der soul_beacon-Wisp ist ein **Waffen-FX-Quad** (fx.ts `QUAD_FRAG`, Form 5
`WEAPON_VFX_FORM.wisp`, gespawnt via `spawnWeaponFx(weaponVfxPlan("soul_beacon"), ...)`),
NICHT ein Billboard aus billboards.ts — billboards.ts rendert Gegner-Billboards und
wird von den FX-Quads nicht beruehrt. Die Schnittkante ist in der Formel direkt
nachvollziehbar (fx.ts QUAD_FRAG Form 5 + TS-Spiegel `quadGlowMask`):

- `tail = (1 - maskSmoothstep(0.02, 0.24, |p.x - wob|)) * max(0.0, -p.y) * 0.55`
  → der Schweif-Term ist am UNTEREN Quad-Rand (p.y = -1) MAXIMAL (0.55) und wird
  dort vom Rendern hart abgeschnitten → gerade Schnittkante (Zoom-Beleg unten).
- `core` traegt an der OBEREN Quad-Kante noch ~0.06 (e1 = 0.95 + Offset 0.15 = 1.10
  liegt ueber der Quad-Kante 1.0).

Das Briefing nannte billboards.ts als Fix-Ort ("Billboard-Ebene") — das ist auf
Grund des Nebenfund-Texts ("an Billboard-/Engine-Ebene melden") plaussibel, trifft
technisch aber nicht: der Fix muss in die Form-5-Maske. fx.ts war laut Briefing
gesperrt wegen der laufenden Lane m11-render3d-fx-kern-sat — **diese ist gemergt**,
fx.ts ist aktuell unclaimed. Ich fasse fx.ts MINIMAL an (nur Form-5-Zweig GLSL +
TS-Spiegel), Bedarf in ~/games/.dispatch/requests.md eingetragen. Alle anderen
Masken-Formen (radial/ring/beam/splitter/cloudIce) und Post-/Billboard-Pfade bleiben
unberuehrt; Spielverhalten bitgleich (nur FX-Maske am Quad-Rand).

## K1 — Vorher: Zoom-Beleg + Kantenschaerfe-Probe (#22702)

Probe `scripts/m11-billboard-kanten-probe.mjs` (Muster post-dim-glow-Probe: ZIELSZENE
Seed 90211, Sim gefroren, fx-dt = 1/60 fix, post tSec = 0, Re-Baseline je Effekt).
Metrik: Diff-Zeilenprofil der FX-Beitraege am Quad-Rand (Re-Baseline-Diff = reine
FX-Anteile); `edgeAlphaBottomMax` = Zeilen-MAX der 3 untersten Zeilen INSIDE der
Diff-BBox / Peak — ein harter Schnitt zeigt einen hohen Wert an der Grenzzeile,
weicher Falloff ~0.

**Vorher** (`~/games/.evidence/m11-render3d-billboard-kanten/kanten-probe-vorher.json`,
Renderer `Mesa Intel(R) Graphics (RPL-S)` — echte iGPU, kein SwiftShader, 0 JS-Fehler):

| Effekt | edgeAlphaBottomMax | edgeAlphaBottom | edgeAlphaTopMax | edgeStepBottom |
|---|---|---|---|---|
| **soul_beacon** (Wisp, Befund) | **0.4333** | 0.2071 | 0.0567 | 0.0607 |
| ember (radiale Kontrolle, am Rand bereits 0) | **0.1444** | 0.1102 | 0.1611 | 0.0312 |

Die Wisp-Saeule endet am unteren Quad-Rand mit ~43 % des Peak-Diffs (Kontrolle:
radiale Form ~14 % = AA-/Rauschboden) — harte Schnittkante belegt. Zoom-Beleg:
`~/games/.evidence/m11-render3d-billboard-kanten/zoom-kante-soul_beacon-vorher.png`
(4x nearest: Wisp-Schweif + Satellit-Wisp enden beide an geraden horizontalen Kanten),
Kontaktbogen `crop-soul_beacon-vorher.png`.

### Akzeptanzgrenzen (VOR dem Fix festgelegt, Pin im Test)

- soul_beacon `edgeAlphaBottomMax` nachher **<= 0.15** (auf Kontrollniveau ember)
- soul_beacon `edgeAlphaBottom` nachher **<= 0.15**
- Kontrolle ember: beide edge-Alphas |Delta| <= 0.05 (radiale Form unberuehrt)
- soul_beacon Kern-RGB |Delta| je Kanal <= 0.02 (Farbe unveraendert)
- 0 JS-Fehler, Renderer nicht SwiftShader

## K2 — Fix: weicher Alpha-Falloff an der Quad-Kante (Form 5) (#22703)

(folgt)

## K3 — Negativ-Check + Test (#22704)

(folgt)

## K4 — Nachher + art-director-Urteil (#22705)

(folgt)
