# Lane m11-render3d-pickups-sparkle-tor

Ziel (K4-Befund der Lane m11-render3d-pickups-live-wiring): Der rezeptkonforme 1-Texel-
Sparkle (candleWhite, ~30 % Duty, `pickups.ts` unverändert) ist im Game-Frame sichtbar,
aber mit dem alten Farbtor (TOL 56 gegen candleWhite) **nicht attributionsfest** — die
Szene hat selbst kühle Weiß-Glints (Laterne/Kerzen), und der warme Lantern-Toon-Tint
verschiebt candleWhite auf hellgelb-weiß. Diese Lane baut NUR die Messung: ein
verlässliches Tor am projizierten Gem-Anker. `pickups.ts` und die Rezept-Dateien sind
Erhalt (Scratch: `git diff main...HEAD -- src/` = leer).

## Frozen Methode (M1–M6) — vor dem Bau fixiert, nicht nachjustiert

Steht im Skript-Kopf `scripts/m11-pickups-sparkle-tor.mjs` (M1–M6) und in
`LIMITS`/`DETECT` exportiert; die Unit-Pins in `tests/render3d-pickups-sparkle-tor.test.ts`
prüfen genau diese Werte.

| # | Grenze | Wert |
|---|---|---|
| M1 | Frame-Freeze | rAF-Loop ersetzt durch `window.__tor.step(ts)`; gleicher `ts` doppelt ⇒ dt = 0 ⇒ Hintergrund bitgleich, nur Gem-Bereich darf differieren |
| M2 | Pixelquelle | `readPixels` am WebGL-Canvas (`?probe=1`, `?post=0`) — ohne HUD |
| M3 | Anker | EIN großer Standard-Gem (crimson-Körper, candleWhite-Sparkle) auf festem Offset vor dem Spieler; Blink-Phase aus `uTime` + Instanz-Matrix vorhergesagt (Shader-Zeile `fract(uTime*1.5 + (gemX+lx)*3.7 + gemZ*2.9)`) |
| M4 | Samples | 10 ON (Phase 0,78–0,95) + 3 OFF (Phase 0,15–0,55, Gegenprobe) |
| M5 | Abnahme | ≥ 9/10 ON erkannt, ≤ 1/10 Baseline-Fehltreffer ohne Gems am selben Anker |
| M6 | Renderer | Renderer-String im JSON; SwiftShader/llvmpipe ⇒ Beleg ungültig |

Tor-Definition (`detectSparkle`): (1) Diff-Maske with-vs-without im selben Frame
(`diffTol 16`), (2) Körper = rot-dominante Diff-Pixel (`r − max(g,b) ≥ 40`), `bodyTop` =
oberste Körperzeile, (3) Sparkle = weißlicher Diff-Pixel (alle Kanäle ≥ 150, Spread ≤ 120)
**mindestens 2 Zeilen über** `bodyTop` — genau die Rezept-Geometrie (Sparkle-Texel y = 5,
Körper ab y = 8 in der 32²-Zelle). Ohne Körper kein Treffer (ein freies Weiß-Pixel ist
kein Gem).

## K1 Vorher — altes Farbtor reproduziert (Karte #27858, Commit e4af557c)

Beleg `~/games/.evidence/m11-render3d-pickups-sparkle-tor/probe-vorher.json`
(Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, `errors: []`):

| Messung | Wert |
|---|---|
| ON-Samples | 10, Sparkle je ON-Sample vorhanden (gebundener Diff: 6–9 px `(255,255,189)`) |
| OFF-Samples | 3/3 ohne Sparkle |
| **altes Farbtor (TOL 56), Treffer** | **0/10** (im Nachher-Lauf reproduziert: `oldGateHits 0`, `oldGateBaselineSparkleSamples 0`) |
| Body-Bucket im West-Band | ~12 000 px (Gem-Körper 372–388 px geht darin unter) |
| Baseline ohne Gems, Sparkle-Bucket | 0 px |

Diagnose: candleWhite wird vom warmen Lantern-Tint zu warm-weiß (berechnet
`(255,255,188)`, gemessen `(255,255,189)`) und landet im selben Bucket wie Szenen-Weiß;
ein reines Farbtor kann Szene und Sparkle nicht trennen. Die gebundene Differenz kann es
(K1-Diff-BBox 30×33 px, Hintergrund 0 px).

## K2/K3 Nachher — gebundenes Tor (Karten #27859/#27860, Commits 00b494ed/8143f132)

Beleg `~/games/.evidence/m11-render3d-pickups-sparkle-tor/probe-nachher.json` (frischer
Build, `tag=nachher`), Renderer wie oben, `errors: []`, `wiring: {defined: true, meshName:
"pickups"}`:

| Gate | Grenze | Ist |
|---|---|---|
| ON erkannt | ≥ 9/10 | **10/10** (`reason: sparkle`) |
| OFF erkannt (Gegenprobe) | 0 | **0/3** (`reason: no-sparkle`) |
| Baseline-FP ohne Gems | ≤ 1/10 | **1/10** |
| JS-Fehler | 0 | **0** |
| Renderer | iGPU | Intel RPL-S ✅ |

ON-Samples: Sparkle-Box 1×2–2×3 px bei Zeile 150–157, 4–6 Screen-Pixel über `bodyTop`
(Rezept: 1 Texel ⇒ 640×360 2×2–2×3 Blocks, nicht mehr), Körper 372–388 Diff-Pixel,
`measuredPhase` 0,816–0,956 deckt sich mit der Vorhersage.

Baseline-FP-Trial (bewusst NICHT frame-gebunden): Gem-Mesh aus, 10 Trials × 15 Sim-Steps
(≈ 240 ms) zwischen zwei Readbacks — die Differenz sieht dann Szenen-/Kamerabewegung am
Anker. Treffer 1/10 (Index 5, `diffPx 1826`): bewegter Gegner-/Laternen-Pixel als
"Dunkel-Körper mit hellem Pixel darüber" im 45-px-Ankerfenster. Das ist die dokumentierte
Grenze des Tors (Bewegungs-Aliasing), kein Sparkle-Fehler; der gebundene Pfad (M1,
gleicher `ts`) hat 0 px Hintergrund-Diff und ist davon nicht betroffen.

## Urteil

**Das Tor ist tragfähig.** Beide frozen Grenzen sind mit frischem Build erfüllt
(10/10 ≥ 9/10, 1/10 ≤ 1/10), iGPU-Renderer, 0 JS-Fehler, 15 Unit-Tests grün, Suite grün.
Das alte Farbtor bleibt bei 0/10 — die K1-Diagnose ist reproduziert.

Grenzen, ehrlich:
- Das Tor braucht die **gebundene** Aufnahme (Frame-Freeze + Gem sichtbar/versteckt bei
  identischem `ts`) und den projizierten Anker; auf einem beliebigen Einzelframe ist
  Szenen-Weiß weiterhin nicht vom Sparkle trennbar. Vehicle ist der Probe-Harness
  (`node scripts/m11-pickups-sparkle-tor.mjs --tag=…`), nicht ein Screenshot-Vergleich.
- 1/10 Baseline-FP ist Szenenbewegung im Ankerfenster; wer striktere Gates braucht, muss
  den Baseline-Trial ebenfalls frame-binden (dann ist er trivial 0/10, prüft aber nichts
  mehr) — bewusst nicht getan.
- Kein Defekt an der Rezept-Umsetzung gefunden: der Sparkle erscheint als 4–6 px helles
  warm-weiß exakt 5–7 px über dem Körper und fehlt in der OFF-Phase vollständig
  (Abnahme-Shots `shots/abnahme/m11-pickups-sparkle-tor-gem.png` vs. `-blink-aus.png`).
  Ob dieser kleine Glint im 500-Gegner-Chaos **lesbar** ist, misst dieses Tor nicht — das
  ist ein Sicht-Urteil (art-director/VFX), kein Messwert. Keine Blind-Tuning-Empfehlung.

## Erhalt (Rezept-Muss)

`pickups.ts`, `gem-xp.json`/Rezept-Dateien und Palette sind in dieser Lane unberührt
(kein Diff). 1 Texel, candleWhite, Duty ~30 %, Dichte 0,001 % bleiben gepinnt (Source-Pin
in `tests/render3d-pickups-sparkle-tor.test.ts` liest die Shader-Zeile).

## Belege

- `~/games/.evidence/m11-render3d-pickups-sparkle-tor/probe-vorher.json` + `vorher-frame-*.png`
- `~/games/.evidence/m11-render3d-pickups-sparkle-tor/probe-nachher.json` + `nachher-frame-*.png`
- `shots/abnahme/m11-pickups-sparkle-tor-{gem,blink-aus,game}.png` (in git)

## Commits

| Karte | Commit |
|---|---|
| #27858 K1 | e4af557c |
| #27859 K2 | 00b494ed |
| #27860 K3 | 8143f132 |
| #27861 K4 | (dieser Commit) |
