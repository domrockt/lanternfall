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

Commit 19312d8a: im QUAD_FRAG Form-5-Zweig (und 1:1 im TS-Spiegel `quadGlowMask`)
wird die Maske mit einem edgeFade multipliziert:

```glsl
float edgeFade = 1.0 - maskSmoothstep(0.78, 0.98, abs(p.y));
return (core + tail + glow * 0.20) * edgeFade;
```

- Hebel-Entscheidung: Alpha-Falloff statt Dither — der Schnitt ist EIN harter
  Rand, ein monotoner Falloff im 20-%-Randband behebt ihn ohne Muster-Rauschen;
  das tuerkis-Dither-Muster (Übergangsband) bleibt für flächige Halo-Übergänge.
- Kern-Form/-Farbe: innerhalb des Bands (|p.y| <= 0.78) bitgleich zur alten
  Maske (Test Pin 3); Farbe im Probe-Vergleich Δ <= 0.011 je Kanal.
- Andere Maskenformen (radial/ring/beam/splitter/cloudIce): unberührt (Test
  Pin 4 bitgleich); Spielverhalten bitgleich, Caps 64/12 unverändert.
- tsc rc=0, evo-shape/weapon-vfx 23/23 grün.

**Nachher** (`kanten-probe-nachher.json`, gleicher Renderer RPL-S, 0 JS-Fehler):

| Metrik | vorher | nachher | Gate |
|---|---|---|---|
| soul_beacon edgeAlphaBottomMax | 0.4333 | **0.0901** | <= 0.15 PASS |
| soul_beacon edgeAlphaBottom | 0.2071 | **0.0399** | <= 0.15 PASS |
| soul_beacon edgeAlphaTopMax | 0.0567 | 0.0637 | <= 0.15 PASS |
| ember (Kontrolle) bottomMax | 0.1444 | 0.1337 | Δ 0.011 <= 0.05 PASS |
| soul_beacon Kern-RGB | 0.299/0.357/0.344 | 0.289/0.362/0.350 | Δ <= 0.011 PASS |

Die Kante fällt unter den Rauschboden der radialen Kontrolle — der Gradient
läuft weich aus (Zoom-Beleg im Kontaktbogen, siehe K4).

## K3 — Negativ-Check + Test (#22704)

Commit 336426ee: `tests/render3d-billboard-kanten.test.ts`, 5 Pins:
1. Rand: Maske an/über der 0.98-Kante exakt 0 (kein Beitrag jenseits der
   Auslauf-Kante), 0.96 bereits < 0.02.
2. Band: Maske unter der alten Formel; der edgeFade-Faktor (neue/alt) fällt
   monoton und glatt (kein Zeilensprung — harte Kante wäre ein Sprung).
   Absolutwert ist bewusst NICHT monotone gepinnt (Sway-Wob wabbelt).
3. Kern: |v| <= 0.78 bitgleich zur alten Formel (Kern-Form/-Farbe unverändert).
4. Andere Effekt-Signaturen: Formen 0..4 auf Punktgitter bitgleich (Negativ-
   Check — der Fix berührt NUR Form 5).
5. Determinismus.
Volle Suite 410 Dateien / 4284 Tests grün, `npm run build` rc=0.

## K4 — Nachher-Kontaktbogen + art-director-Urteil (#22705)

Abnahme-Shot: `shots/abnahme/m11-billboard-kanten-kontaktbogen.png`
(VORHER/NACHHER, Crop 2x + 4x-nearest-Zoom der unteren Quad-Kante, Belege:
`~/games/.evidence/m11-render3d-billboard-kanten/`).

art-director-Urteil (Subagent, 2026-11-29): **PASS — Note 4/5** am Hauptwisp
(Kriterium "keine Schnittkanten, Note >= 4" erfüllt). Belege je Teilbild:
- Kontaktbogen: vorher harte gerade Abstanzkante am Hauptwisp-Schweif, nachher
  sauberer weicher radialer Auslauf, kein Banding, kein Dither-Rauschen. Kern-
  Identität (kühles Türkis-Grau, schmaler Kern + Schweif) unverändert.
- 4x-Zooms: vorher eindeutige Schnittlinie am unteren Quad-Rand, nachher glatt.
- Ganze Crops: Schweiflänge läuft natürlich aus, keine neuen Artefakte.

**Nachbesser-Hinweis (nicht blockierend) + Nachcheck:** der kleine Nebenwisp
links zeige in beiden Panels noch eine gerade Unterkante. Nachcheck dieser Lane
(4x-nearest, `~/games/.evidence/m11-render3d-billboard-kanten/nachbesser-sidekick-{vorher,nachher}.png`):
im NACHHER-Crop fällt der Nebenwisp weich aus — nicht reproduzierbar als neuer
Defekt. Alle Form-5-Quads (auch die Satelliten-Wispen des Plans, sizeMul 0.42/0.36)
teilen denselben Masken-/edgeFade-Pfad. Deutung: entweder Umgebungs-Irrlicht
(details.ts, WISP_FRAG aus tuerkis-dichte — fremder Claim, eigener Falloff) oder
Vorlauf-Defekt aus der Quell-Lane-Referenz (vom art-director selbst als
"Vorlauf-Defekt, kein neuer" eingestuft). Bedarf als Folge-Karte im Board-Backlog
melden, nicht Teil dieser Lane.

## Bilanz / offene Punkte

- Schnittkante behoben am richtigen Ort (fx.ts Form-5-Maske); Briefing-Bereich
  billboards.ts rendert die FX-Quads nicht — siehe Scope-Befund oben,
  fx.ts-Bedarf war in requests.md eingetragen (Sperr-Lane fx-kern-sat gemergt).
- Offen: nichts aus dieser Lane. Beobachtung (nicht blockierend): die
  Satelliten-Wispen teilen dieselbe Maske und profitieren mit (im Zoom geprüft).

