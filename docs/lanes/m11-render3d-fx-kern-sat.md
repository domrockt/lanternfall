# Lane m11-render3d-fx-kern-sat — FX-Kern-Sättigung + Kristallform + Hue (Nachbesserung glow-tonung)

**Ziel (Briefing):** die drei schwächsten Waffen-/Evo-Signaturen auf der FX-/Plan-Seite schärfen —
Nachbesserungs-Empfehlung aus der Lane m11-render3d-glow-tonung (Lane-Doku Z. 138, art-director-
Stichprobe PASS je Note 3, Dom „Effekte ausgereift“): frost/eternal_winter Kern-Sat +8–10 % im
Luma-Band, eternal_winter Kristall- statt Kugelform, soul_beacon Hue ~156° → ~180°.
**AUSDRÜCKLICH NICHT post.ts** (eine weitere post-seitige Chroma-Anhebung würde ember mit
verletzen — K2/K3-Begründung der Vorgänger-Lane; post.ts ist zudem fremd-claimed).

**Bereich (Disponent):** src/render3d/fx.ts · src/render3d/weaponsVfx.ts ·
scripts/m11-fx-kern-sat-probe.mjs · tests/render3d-fx-kern-sat.test.ts ·
docs/lanes/m11-render3d-fx-kern-sat.md · shots/abnahme/m11-fx-kern-sat-*.png.
Karten: #22398–#22401.

**Pin-Lage (fremde Tests, NOT MY FILES):** `WEAPON_VFX_CORE_MIX` ist in
tests/render3d-weapon-fx-zielbild.test.ts Z. 41–65 per `toEqual` gepinnt; `plan.r/g/b` in
tests/render3d-weapon-vfx.test.ts Z. 79–97 per `toBeCloseTo(…, 12)`; die SLOT-Farbe `slot.r/g/b`
ebenso (weapon-vfx Z. 148); `FX_GLOW_CHROMA = { boostMax: 2.0, fullChroma: 0.15 }` in
tests/render3d-fx-shapes.test.ts Z. 173 (`toEqual`) plus Shader-Zeile Z. 174. Daraus folgt: der
Kern-Sat-Hebel darf Plan-Farbe, Mix-Tabelle, Slot-Farbe und FX_GLOW_CHROMA NICHT anfassen —
er sitzt zwischen Slot und Instanz-Attribut (Tint beim Schreiben der Instanz-Farbe, fx.ts
`updateQuads` Pass 3), konfiguriert per-Id in weaponsVfx.ts. Sim-Events Tint-Identität
(bitgleich, Default 1/0).

## K1 — Vorher-Beleg (#22398)

Probe `scripts/m11-fx-kern-sat-probe.mjs` (Muster m11-glow-tonung-probe, gleicher deterministischer
Harness: ZIELSZENE seed 90211, gefrorene Szene, fixes fx-dt 1/60, fixes post-tSec 0, Re-Baseline
je Effekt). Signaturen: frost, eternal_winter, soul_beacon + **ember als bytegleich-Guard**.

Belege: `~/games/.evidence/m11-render3d-fx-kern-sat/kern-sat-probe-vorher.json`,
stills/crops `still-<id>-vorher.png`, `crop-<id>-vorher.png` (ebenda).
Renderer: Mesa Intel iGPU (RPL-S) — gültig. Near-White 0 % überall. fx-JS-p95 0.10 ms.

### Vorher-Zahlen (Kern = hellste 25 % der Diff-Pixel, wie Vorgänger-Lane)

| Signatur | Kern (normiert) | Kern-Sat | Kern-Sat (Luma-Band) | Hue (Diff) | HueVisual (Region) | Band-Anteil |
|---|---|---|---|---|---|---|
| frost | 0.292/0.338/0.371 | 0.0803 | 0.0840 | 211.8° | 195.9° | 0.60 % |
| eternal_winter | 0.290/0.341/0.368 | 0.0780 | 0.0907 | 209.4° | 26.9°* | 1.29 % |
| soul_beacon | 0.312/0.344/0.345 | 0.0330 | 0.0330 | 185.9° | 178.9° | 9.76 % |
| ember (Guard) | 0.652/0.252/0.096 | 0.5565 | 0.5670 | 15.5° | 19.1° | 0.76 % |

\* HueVisual (finales Bild, chroma-gewichtet) wird bei frost/ew vom Szenenlicht dominiert
(warme Laterne / grüne Truhe im Crop) — die Hue-Metrik ist nur bei soul_beacon aussagekräftig
(großer, heller Effekt dominiert die chroma-Gewichtung). Kern-Sat (Diff-basiert) ist überall sauber.

### Metrik-Befunde vor dem Fix

- **Sichtcheck der Crops bestätigt die AD-Diagnose:** eternal_winter liest sich als 5 runde
  Kugeln/Bubbles (Kugelform-Problem), frost als neutraler grauer Ball, soul_beacon als fast
  neutraler blasser Wisp (Kern-Sat 0.033 — ein Drittel von frost).
- **Hue-Paradox dokumentiert:** die AD-Lese-„~156°“ (grün-stichig) vs. Diff-basierte Kern-Hue
  ~186°. Ursache: die Post-Pipeline verschiebt die visuelle Hue der blassen Glows Richtung grün
  (Plan-Hue 182° → AD-Lesung 156°); chroma-gewichtete Hue-Messungen liegen je nach Bildausschnitt
  (Region 179° / Crop 160° / Diff 186°). Der Hebel bleibt der AD-Richtung treu: **+24° Hue-Rotation
  auf der Plan-Seite** (182° → ~206°), damit die GESEHENE Hue Richtung 180° wandert; bewertet wird
  im Nachher-Lauf mit der Crop-basierten hueVisual (AD-ausgerichtet, vorher 160.4° im
  300×300-Crop, Messung offline gegen crop-soul_beacon-vorher.png reproduziert).
- **Determinismus:** ew/soul/ember-Stills sind zwischen zwei Vorher-Läufen bytegleich (sha256
  identisch); der frost-SHOT (TTL 0.14, 1-Frame-Fenster) hat einmal eine Off-by-one-Frame-Rasse
  im Capture-Timing (sha unterschiedlich, Metriken stabil ±1 %). Für den ember-Guard bedeutet
  das: sha-Vergleich nur ember; bei Abweichung einmal wiederholen und Baselines vergleichen.
- jsErrors: 4 — bekannter Fremd-Defekt lights.ts (vWorld-Shader, Firefly/Lantern-Wrap, siehe
  glow-tonung Lane-Doku „Nebenfunde“), identisch in beiden Läufen, nicht durch diese Lane.

## K2 — Kern-Sat frost/eternal_winter +8–10 % (#22399)

*(in Arbeit — wird beim Commit ergänzt)*

## K3 — eternal_winter Kristallform + soul_beacon Hue (#22400)

*(in Arbeit — wird beim Commit ergänzt)*

## K4 — Test + Nachher + Abnahme (#22401)

*(in Arbeit — wird beim Commit ergänzt)*
