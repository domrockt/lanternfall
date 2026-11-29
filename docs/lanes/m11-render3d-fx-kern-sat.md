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

**Pin-Lage erzwang einen neuen Hebel:** `WEAPON_VFX_CORE_MIX` (fremd, `toEqual`-Pin),
`plan.r/g/b` (fremd, `toBeCloseTo 12`), die SLOT-Farbe (fremd, Z. 148) und `FX_GLOW_CHROMA`
(fremd, `toEqual` + Shader-Zeilen-Pin) sind alle fest gepinnt — der Hebel sitzt deshalb zwischen
Slot und Instanz-Attribut: `WEAPON_VFX_CORE_TINT` (per-Id, weaponsVfx.ts) wird beim Schreiben der
Instanz-Farbe angewandt (fx.ts `updateQuads` Pass 3, Spawn-Zeit in `writeQuad` verrechnet,
Formel `coreTintTriple`: SVG-hueRotate-Matrix + luma-erhaltende Sättigung um die Rec.601-Achse).
Identität (sat 1 / hue 0) schreibt das Triple BITGLEICH → Sim-Events + ember unberührt.
Commit c3a13170. tsc + 77 Pin-Tests (6 Dateien) grün.

## K3 — eternal_winter Kristallform + soul_beacon Hue (#22400)

- **Kristall:** die cloudIce-Maske (NUR Form 4 — alle anderen Masken/Pins unberührt) ersetzt die
  5 runden Lappen durch `crystalShard`: dünne, rotierte Eisnadel-Rhombi (normierte Diamant-Metrik,
  Länge 1.4·br / Breite 0.45·br, GLSL + TS-Spiegel `quadGlowMask`), Grund-Glow 0.10 → 0.08.
  1 Korrekturrunde nach Sichtprüfung (1. Entwurf mit gewichteter Manhattan-Metrik las als große
  Platten/Quadrate — Kugel→Platte wäre kein Gewinn gewesen; Kennzahl des finalen Masks:
  entlang der Splitterachse 0.358, quer 0.013 — Eisnadel-Signatur).
- **soul_beacon Hue:** Tint `{ sat: 1.08, hueDeg: 18 }` — Hue-Rotation Richtung Cyan.
- **Werte aus einem Sweep-Lauf (festes Iterationslimit, kein Hand-Loop):** sat ∈ {1.10, 1.15,
  1.20, 1.25} je frost/ew, hueDeg ∈ {18, 24, 30} für soul (JSON
  `kern-sat-probe-sweep.json`). frost sättigt linear (1.10→0.0833, 1.15→0.0911) → **1.13**
  zielt auf +9 %; ew sättigt sich (0.083–0.0844 über den ganzen Bereich — die Kern-SELEKTION
  ist der Engpass, nicht der Tint) → **1.10** (unterer Korridorrand); soul hueVisualCrop
  18°→190.5° / 24°→195.6° / 30°→200.7° → **18°** (einziger Wert im Gate 180° ± 12°).
- Commit 81ea8fec. tsc + 90 Pin-Tests (7 Dateien, inkl. chaos-glow-runpath) grün.

## K4 — Test + Nachher + Abnahme (#22401)

- **Test** tests/render3d-fx-kern-sat.test.ts (10 Tests): Tint-Tabelle gepinnt (frost 1.13,
  ew 1.10, soul {1.08, 18°}), **ember-Guard** (fehlt in der Tabelle → Tint-Identität, plus alle
  8 anderen Ids), Tint-Identität bitgleich, Luma-Erhalt + Chroma-Faktor je Plan, soul-Hue-
  Richtung, Fremd-Pins (CORE_MIX + reine Kern-Farben), Kristall-Kennzahl (Eisnadel entlang/quer),
  radial-Maske bitgleich (1−d)², CAP 1.15, Tor-Konstanten.
- **Nachher-Probe** (`kern-sat-probe-nachher.json` + `-nachher2.json`, Belege in
  `~/games/.evidence/m11-render3d-fx-kern-sat/`), Renderer Mesa Intel iGPU (RPL-S) — gültig,
  Near-White 0.000 % (Korridor ≤ 4.16 %) ✓, fx-JS-p95 0.10 ms (Tor ≤ 0.2, ±5 % gegen Vorher
  0.10 ms) ✓:

| Signatur | Kern-Sat vorher → nachher (2 Läufe) | Hue (hueVisualCrop) vorher → nachher |
|---|---|---|
| frost | 0.0803 → **0.0895 / 0.0873** (+11.5 % / +8.7 %) | — |
| eternal_winter | 0.0780 → **0.0845 / 0.0831** (+8.3 % / +6.5 %) | — |
| soul_beacon | 0.0330 → 0.0274 / 0.0376 (selektionsrauschig) | 160.4° → **188.3° / 189.3°** ✓ |
| ember (Guard) | 0.5565 → 0.5613 (Race-Lauf) / 0.5565 | — |

- **ember bytegleich (Guard) belegt:** Stills vorher == k3check == nachher2
  (sha256 `2860e828f3bd…`, identisch); der nachher-Lauf hatte eine 1-Frame-Capture-Rasse
  (Shot-TTL 0.14, 1-Frame-Fenster — selbe Rasse schon beim frost-Vorher-Shot beobachtet).
  Baselines aller Läufe bytegleich (`0143eba0512a…`) → Szene deterministisch, die Abweichung
  war ausschließlich das Capture-Fenster. post.ts/ember-Pfad unberührt (K2/K3-Begründung
  der Vorgänger-Lane eingehalten).
- **Hue-Metrik-Lektion dokumentiert:** die AD-Lesung „~156°“ ist an den Crop gebunden
  (Szenenlicht-Beimischung); die Diff-basierte Kern-Hue lag schon bei ~186°. Instrument:
  `hueVisualCrop` (300×300-Crop, chroma-gewichtet) reproduziert die AD-Lesung (160.4° vorher)
  und ist das Gate (180° ± 12°) — nachher 188.3°/189.3° ✓.
- **ew-Kern-Sat ehrlich:** +6.5/+8.3 % — der Sweep belegt, dass die Kennzahl sich bei
  sat 1.10–1.25 sättigt (0.083–0.0844): die Kern-SELEKTION (Top-25 %-Diff-Gewicht über dem
  neuen Kristall-Maskenbild) ist der Engpass. Eine höhere sat-Einstellung bringt messbar
  nichts und würde Übersättigung riskieren — sat 1.10 ist verbindlich.
## Abschluss (2026-11-29, Abschlussbudget)

Alle 4 Karten committed: #22398 (K1 Vorher, 118917f1) · #22399 (K2 Tint, c3a13170) ·
#22400 (K3 Kristall+Hue, 81ea8fec) · #22401 (K4 Test+Nachher+Kontaktbogen, 8538dc21).

**Offene Punkte (dokumentiert, nicht nachgebaut):**
- **art-director-Endurteil (Kontaktbogen + Einzels): PASS — je Signatur 4/5** (Ziel ≥ 4/5
  erfüllt, „muss neu: nichts“). frost: kühler/pale-blau erkennbar, dezent, keine Übersättigung.
  eternal_winter: liest sich als Glas/Eis-Kristall, keine Blasen mehr, Facettenlicht stimmig.
  soul_beacon: Grünstich eliminiert (AD-Crop-Lesung 159.8° → 187.7°; Probe 188.3°/189.3°, im
  Korridor). Rangfolge intakt (ember bleibt kräftigstes Zeichen, Werte stabil; das Probe-`pass:
  false` stammt ausschließlich von den 4 bekannten Fremd-lights.ts-Shaderfehlern). Optionale
  Nachbesserungen (KEIN Blocker, Folge-Karte): ew-Kristallmaske schlanker (~1:4 statt ~1:2.5 —
  Nadeln statt Platten-Reading), soul Tint-Sat +1–2 %, frost +2–3 % — jeweils erst im
  Bewegtbild prüfen, nicht am Still nachdrehen.
- Reviewer-Check über den Lane-Diff wurde parallel angestoßen; Befunde falls vorhanden in
  der Karten-Notiz #22401.
- ew-Kern-Sat-Kennzahl sättigt sich (Sweep-Beleg) — eine Kennzahl-Verbesserung bräuchte einen
  selektionsstabilen Kern-Metrikanalog (z. B. chroma-gewichtetes Mittel statt Top-25-%-Diff),
  bewusst NICHT in dieser Lane geändert (Instrument bleibt mit der Vorgänger-Lane vergleichbar).

.lane-done gesetzt — Scheduler-Merge kann übernehmen.
- **Build/Suite:** `npm run build` rc=0 (log ~/tmp/m11-fx-kern-sat-build.log); `npm test`
  4196 grün, 7 Fails in 5 FREMDEN Dateien — identisch am Basis-Commit d4aaacff reproduziert
  (GLB-Fetch-Server, Wind-Hash-Toleranz, 10-min-Kantenlauf) → pre-existing, keine Regression
  aus dieser Lane.

## Nebenfunde / offene Punkte

- 4 jsErrors im Probe-Harness = bekannter Fremd-Defekt lights.ts (vWorld, Firefly/Lantern-
  Wrap) — siehe glow-tonung Lane-Doku, in requests.md gemeldet; unverändert Vorher/Nachher.
- Die 7 rot-geborenen Fremd-Tests (s. o.) gehören zu glb-parallel-load/props-bind/ruinen-bind/
  kartenrand-sim/ambient-life — Bedarf ist dort (Asset-Server-Erreichbarkeit + Wind-Hash-
  Toleranz) zu klären, nicht in dieser Lane.
