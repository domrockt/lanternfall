# Lane m11-render3d-chest-closeup-exposure — Belichtung im Truhen-Closeup (#31018)

Stand: 2026-12-01. Karten: #32582 K1 · #32583 K2 · #32584 K3 · #32585 K4 ·
#32586 K5. Dateien (Disponent): `src/render3d/post.ts`,
`tests/render3d-chest-closeup-exposure.test.ts`,
`scripts/m11-chest-closeup-exposure-probe.mjs`, diese Doku,
`shots/abnahme/m11-chest-exposure-*.png`.
Belege (JSON/PNGs ausserhalb git):
`~/games/.evidence/m11-render3d-chest-closeup-exposure/{vorher,nachher}/`.

## Ausgangslage (Briefing, nicht neu gemessen)

Der letzte offene Punkt der Lane `m11-render3d-chest-closeup-optik` (#31018):
im GEPOSTETEN Truhen-Closeup hebt der Exposure-Deckel (216 = 255 ×
`NIGHT_EXPOSURE` 0,85) den Kontaktschatten unter der Truhe bis auf
Bild-Niveau; das Holz wäscht Richtung Creme, das Closeup wirkt flach.
Ursache ist der Post-Composite (`src/render3d/post.ts`), NICHT `chest.ts`
(dort sind Geometrie/Deckel-Optik abgenommen).

Verbindlich aus der Vor-Entscheidung `m11-render3d-post-chest-headroom`:
ein **globales** Mittelband ist abgelehnt (kostet lumaStd 69,3 → 53,0,
Grenze 8). Gefordert ist ein szenen-/reward-gebundenes Band.

## Messwerkzeug `scripts/m11-chest-closeup-exposure-probe.mjs`

Dist-Build, echte GPU (`ANGLE (Intel, Mesa Intel® Graphics (RPL-S),
OpenGL ES 3.2)`), `?r=three&sim=bind&res=host`, Closeup-Pose
`sight.setCamera("closeup")` + Fokus 0,4 / Dolly 3,2, echte Öffnungs-Kette
`__lf3dSimBind.debugOpenChest()`.

- **Fixierte ROIs** (vor der K1-Messung festgelegt):
  Kontaktschatten = zentrale 40 % der Truhenbreite, Zeilen
  `Quad-Unterkante −6 … +10` (Kern 3,5–7 px hoch, danach Boden); Holz =
  **Korpus** (unteres Drittel des Truhen-Quads, 12 % Rand) — der obere Teil ist
  der Deckel mit dem Reward-Burst-Glow und kein Holz; Clipping = Anteil ≥ 250
  Luma im Ganzbild und im Truhen-Quad.
- **Normalszene-Kontrolle**: dieselbe Auflösung ohne Closeup-Kamera
  (`lumaStd`, `lumaMean`, p05/p50/p95, Clip) + Normalszene MIT offener Truhe
  (das Band darf dort nicht greifen) — in beiden 1280×720 und 640×360.
- **Fixierte Sim-Phase** (Mess-Korrektur, s. Lehren): `source.advance` wird
  gewrappt, der Spieler auf die Truhen-Pose gepinnt und die Sim bei
  `animTime − t0 ≥ 0,40 s` eingefroren. Die Aufnahme liegt damit in beiden
  Tags bei `ageMs ≈ 0,67 s` (Vorher 666,6 / Nachher 683,3 / 666,6) statt
  irgendwo zwischen 417 und 650 ms (Screenshot-Latenz).
- **Grenzen (VOR der K1-Messung festgeschrieben)**: Kontakt-Kern-Tiefe
  p05 ≤ 70 Luma und ROI-Mittel ≥ 15 Luma unter dem Vorher-Wert ·
  Holz-Korpus p50 55–175 Luma · Holz-Sättigung ≥ 0,28 · b−r ≤ −8 (kein
  Creme-Drift) · Closeup-Clip ≤ 0,60 % · Normalszene lumaStd ±2,0 und Clip
  ≤ Vorher + 0,10 pp · 0 JS-Fehler · echte GPU.

**Ehrlich zur Probe:** sie hat drei Fassungen gebraucht (ROIs/Schwellen →
Wartezeit → Sim-Phase), alle wegen Mess-Reproduzierbarkeit, nicht wegen
Optik-Polieren: ohne fixierte Phase schwankte der Holz-Median allein durch die
Screenshot-Latenz um ±25 Luma (zwei Vorher-Läufe 176 vs 201). Die Belege unten
kommen alle aus der eingefrorenen Fassung.

## K1 (#32582) — Vorher (Pre-Fix-Build `3c91b2a55:src/render3d/post.ts`)

JSON: `~/games/.evidence/m11-render3d-chest-closeup-exposure/vorher/m11-chest-exposure-vorher.json`.
Renderer RPL-S, 0 JS-Fehler, `pass = true` (Baseline-Checks).

| Kennzahl | 1280×720 | 640×360 | Grenze (K4) |
|---|---|---|---|
| Kontaktschatten mean | **170,2** | **185,1** | ≥ 15 unter Vorher |
| Kontaktschatten p05 (Kern-Tiefe) | **83** | **104** | ≤ 70 |
| Kontaktschatten p50 | 199 | 213 (≈ Deckel 216) | – |
| Holz-Korpus p50 | **149** | **147** | 55–175 |
| Holz-Korpus Sättigung | 0,340 | 0,335 | ≥ 0,28 |
| Holz b−r (Median) | −47 | −62 | ≤ −8 |
| Clip ≥ 250 Ganzbild | 0 % | 0 % | ≤ 0,6 % |
| Normalszene lumaStd / Clip | 17,7 / 0 % | 21,2 / 0 % | ±2,0 / +0,10 pp |

Befund: der Kontakt-Kern ist bei 640 mit p50 = 213 praktisch auf dem
Exposure-Deckel 216, bei 1280 liegt das p05 des Kerns bei 83 — der Schatten
existiert, wird aber vom additiven Burst-Bloom auf das Boden-Niveau gehoben.
Das Holz liegt bei 147–149 Luma mit Sättigung ≈ 0,34 (cremig-blass).

## K2 (#32583) — Hebel: szenen-/reward-gebundenes Belichtungsband

Nur `src/render3d/post.ts`. Kein globales Mittelband, keine Änderung an
`chest.ts`/`main.ts`, Exposure/Grade/Weißpunkt der Gesamtkette unberührt.

| Ort | Umsetzung |
|---|---|
| `post.ts:803` `CHEST_EXPO` | `closeupMinHeightUv 0.18` · `softEdge 0.35` · `bloomCut 0.75` · `gain 0.82`. **Mitte/Radius** kommen aus derselben Truhen-Platzierung wie das Reward-Band (`rewardBandView`/`REWARD_BAND`: `radiusScale 1,15`, Klemmen 0,012–0,45 UV, Marge 0,25) — keine zweite Geometrie-Quelle, keine tote Kopie (Reviewer S1) |
| `post.ts:823/828` `chestExpoWindow` / `chestExpoBand` | rein/testbar: Band nur bei Reward-Fenster **und** projizierter Truhenhöhe ≥ 0,18 UV **und** Schalter |
| `post.ts:1541` `updateRewardBand` | nutzt dieselbe Truhen-Bindung wie das Reward-Band (`rewardWindowInstance`: offene Zelle / Öffnungs-Glow) und misst zusätzlich die projizierte Truhenhöhe aus der Geometrie-BBox; `chestExpoOn = 1` erst ab 0,18 UV |
| `post.ts:1054–1059` Composite | `cbMask` (px-runder Kreis um die Truhen-Mitte, weicher Rand); im Band `color -= bloomAdd * (cbMask * uChestExpoBloomCut)` und `color *= mix(1, uChestExpoGain, cbMask)` in LINEAR, direkt nach dem Bloom-Add und vor dem Encode |
| `post.ts:1429/1447` | `setChestExpoEnabled` (A/B; Band ist **default an**, `?chestexpo=0` schaltet es ab) und `setChestExpoTuning` (nur für den Werte-Suchlauf) |

Werte einmal hergeleitet (kein Hand-Loop): der Suchlauf
(`~/tmp/sweep.mjs`, 2 Kandidaten im eingefrorenen Frame) ergab für
`0,82/0,75` Holz-Korpus p50 60 und Sättigung 0,541 gegenüber `off` 132 / 0,403
— das ist die einzige Stufe, die Holz klar als Holz und den Kontakt-Kern
deutlich dunkler zeigt; `0,70/1,0` wurde nicht mehr gemessen (der Kandidat
lag ausserhalb der Truhen-TTL, Messaufbau-Fehler, s. Lehren). Die gebackenen
Werte sind gegenüber dem Suchlauf unverändert (0,82/0,75).
Ehrlich: der Suchlauf lief auf einem anderen (nicht phasengefixierten) Frame —
seine Absolutwerte (`off` 132/0,403, Band 60/0,541) sind **nicht** die
K1/K4-Zahlen (149→130 / 0,340→0,349); er belegt nur die Richtung/Stufe.

Ausserhalb des Bands ist `cbMask` exakt 0 ⇒ Composite bytegleich; die
Normalszene-Uniforms sind im Test als Vertrag gepinnt.

## K3 (#32584) — Test `tests/render3d-chest-closeup-exposure.test.ts`

16 Pins, alle grün: (a) Closeup-Höhen 0,39/0,41/0,18 aktiv, 0,179/0,05
(Spiel-Frame) aus, Reward-Fenster-Gate, Schwellen == `CHEST_EXPO`;
(b) **Normalszene aus**: Pipeline-Default `uChestExpoOn/Radius = 0`, globale
Uniforms (Exposure/Grade/Bloom/Reward) unverändert, Szene ohne Truhe ⇒ alle
Uniforms bytegleich, geschlossene Truhe/Fernkamera ⇒ 0, offene Truhe mit
kleiner Projektion ⇒ 0, offene Truhe im Closeup ⇒ 1; (c) Shader-Verdrahtung
(Bloom-Cut/Gain nur mit `cbMask`/`uChestExpoOn`, Block hinter Bloom-Add und vor
Encode, Bestands-Reihenfolge Exposure < Reward-Band < Körnung).

Bestands-Pins: 13 post-relevante Testdateien (u. a. `render3d-post-encode`,
`post-grade`, `night-exposure`, `chest-live-optik`, `boden-post-lichtkreis`)
126/126 grün — keine Assertion aufgeweicht. Volle Suite: 534/535 Dateien,
5658/5659 Tests; der eine Fehlschlag ist ein **Last-Flake**
(`tests/main-bossmirror-live.test.ts`: 5-s-Timeout beim 291-s-Sim-Lauf unter
535 parallelen Workern) und läuft einzeln 12/12 grün; mit dieser Lane hat er
nichts zu tun (`git diff` berührt die Sim nicht).

## K4 (#32585) — Nachher (identische eingefrorene Probe)

JSON: `~/games/.evidence/m11-render3d-chest-closeup-exposure/nachher/m11-chest-exposure-nachher.json`.
Renderer RPL-S, 0 JS-Fehler, `pass = true` (alle Gates).
Abnahme-PNGs (`--wait 4000`): `shots/abnahme/m11-chest-exposure-nachher-{1280x720,640x360}.png`
(Vorher-Pendants `…-vorher-…`).

| Kennzahl | 1280 vorher → nachher | 640 vorher → nachher | Gate | Urteil |
|---|---|---|---|---|
| Kontaktschatten mean | 170,2 → **129,8** (−40,4) | 185,1 → **159,5** (−25,6) | −15 | **PASS** |
| Kontaktschatten p05 (Kern) | 83 → **31** | 104 → **56** | ≤ 70 | **PASS** |
| Kontaktschatten p50 | 199 → **118** | 213 → **172** | – | **PASS** |
| Holz-Korpus p50 | 149 → **130** | 147 → **135** | 55–175 | **PASS** |
| Holz-Korpus Sättigung | 0,340 → **0,349** | 0,335 → **0,343** | ≥ 0,28 | **PASS** |
| Holz b−r | −47 → −63 | −62 → −51 | ≤ −8 | **PASS** |
| Clip ≥ 250 Ganzbild | 0 → 0,076 % | 0 → 0,078 % | ≤ 0,60 % | **PASS** |
| Clip ≥ 250 Truhen-Quad / Holz-ROI | 0 → 0,809 % / 0,194 % | 0 → 0,831 % / 0,202 % | kein Gate (nur Ganzbild) | **ehrlich: lokal im Bloom-Kern**, s. u. |
| Band-Zustand (Hook) | – / on 1, r 0,212 | – / on 1, r 0,212 | – | aktiv |

**Normalszene A/B (kein globaler Eingriff):**

| Kennzahl | 1280 vorher → nachher | 640 vorher → nachher |
|---|---|---|
| lumaStd | 17,7 → **17,8** | 21,2 → **21,1** |
| lumaMean | 55,3 → **55,3** | 55,2 → **55,2** |
| Clip ≥ 250 | 0 % → **0 %** | 0 % → **0 %** |
| Band-Hook (Normalszene mit offener Truhe) | `chestExpoOn` **0** | `chestExpoOn` **0** |

Damit ist die Abnahme „Normalszene A/B innerhalb der K1-Toleranz" erfüllt:
lumaStd ±0,1 (Toleranz 2,0), Clip 0 → 0 (Toleranz +0,10 pp), das Band greift
im Spiel-Frame (Truhe ≈ 0,05 UV hoch) nicht.

**Ehrlich zum Truhen-Clip:** das Band erzeugt im Truhen-Quad 0,81/0,83 %
Pixel ≥ 250 Luma (Holz-ROI 0,19/0,20 %, Ganzbild 0,076/0,078 %). Das ist der
Bloom-/Glow-Kern des Öffnungs-Bursts, den der Bloom-Cut bereits um 75 %
zurücknimmt; das Ganzbild-Gate ist grün, ein eigenes Truhen-Clip-Gate hat die
Probe nicht (nur Anzeige). Kein Holzkorn geht verloren (Deckel-p95 217 → 228
im Kern, Plankenfugen sichtbar), aber der Deckel-Hotspot bleibt der weichste
Punkt — als Bedarf notiert, nicht nachgebessert (Analyse-Loop-Stopp).

### Reviewer (K2/K3, Urteil PASS)

Unabhängiger Review auf `ff84a2406`: **PASS, kein Blocker.** Belegt: `cbMask`
ist bei `uChestExpoOn = 0` exakt 0 (`post.ts:1056`) und der Block läuft nur
unter `if (cbMask > 0.0)` → ausserhalb bytegleich; `BloomCut ≤ 1` kann `color`
nicht negativ machen; Shader-Reihenfolge Exposure < Reward-Band < Körnung
unverändert (Index-Probe 8490 < 13078 < 14442); keine Allokation im
Renderpfad (8 BBox-Ecken über vorab angelegte Vektoren, fail-closed ohne
`aData`); `setChestExpoEnabled(false)` setzt Uniform + Hook sofort 0.
`tsc`/`build` rc=0, neue Datei 16/16, Bestands-Post-Tests grün.

Aufgegriffen in dieser Lane: **S1** (tote `CHEST_EXPO`-Radius-Konstanten
entfernt, Klemmen-Doku korrigiert, der tautologische `radiusScale`-Pin durch
Pins auf die echte Quelle `REWARD_BAND` + „kein Radius-Key in `CHEST_EXPO`"
ersetzt), **S2** (K1-Zahlen und „−50 Luma"-Begründung im Code-Kommentar auf
die gemessenen Werte gebracht), **S4** (Reproduktion/Default-Aussage hier
richtiggestellt). Offen als Bedarf: **S3** echter An/Aus-Shot im selben Frame
(Bloom-/Reward-Uhr einfrieren) — die Vorher/Nachher-Belege sind zwei Builds
bei gleicher Prozedur (Fernstreifen praktisch identisch), der Sweep-A/B ist
zeitversetzt.

### Art-Director-Sichtprüfung (skill `scene-review-vs-target`)

Mess-Vorlauf (`scene-vs-target.mjs`): Nachher Luma 153 vs. Ziel 65 und 0 %
Teal — das ist der **bewusst helle Laternen-Pool des bestehenden Closeups**
(globaler Eingriff in dieser Lane abgelehnt), nicht die Truhe; die Zahl ist
deshalb nur Kontext, das Urteil gilt dem Truhen-Objekt gegen das Vorher-Bild.

**Urteil: PASS — 4/5** (art-director, gegen Nachher/Vorher + ZIELBILD,
gleicher-Frame-A/B des Sweeps). Kern der Begründung:

| Kriterium | Beleg (AD) | Urteil |
|---|---|---|
| Kontaktschatten sichtbar | p05 83→31, mean 170→130; Kontrast zum Nachbarboden gleicher Zeilen ≈ 0 → +65,2 | erfüllt |
| Holz statt Creme | Korpus p50 149→130, Sättigung 0,340→0,349 (A/B aus 0,295), b−r −47→−63, Deckel-ROI p50 191→169 | erfüllt |
| Kein weißer Blob | Ganzbild-Clip 0→0,076 % (Grenze 0,6 %), Deckel-ROI 0 % Clip; Plankenfugen lesbar | erfüllt |
| Unterschied auf einen Blick | A/B im selben Frame: Truhe satt rostrot, Schatten deutlich; Diff nur auf Truhe + Bloom | erfüllt |
| Kein Masken-Rand | softEdge 0,35; im Kontrast-Stretch keine Ellipsenkante; Hintergrundbalken on/off identisch | erfüllt |
| Normalszene unverändert | mean 55,3/55,3, std 17,7→17,8, Clip 0/0 | erfüllt |

Nicht blockierende AD-Anmerkungen (bewusst **nicht** in dieser Lane
nachgebessert — Analyse-Loop-Stopp; als Bedarf notiert):
1. **Deckel-Hotspot** bleibt im Burst eine weiche helle Fläche (p95 228, kein
   Clip). Hebel wäre ein zweiter, kleinerer Maskenkern (0,4 × Radius, Gain
   0,9) — erst wenn Dom das Bild selbst bemängelt.
2. **Beleg-Lücke:** die Probe misst „Holz" als KORPUS (unteres Drittel) und
   damit genau nicht den Deckel, obwohl K1 den Deckel-Wash nennt. Ein
   Deckel-ROI (oberes Drittel ohne Glow-Kern, Gate z. B. p50 ≤ 190,
   sat ≥ 0,40) fehlt als Regressionsschutz — die AD-Zahl oben (Deckel-ROI p50
   191→169) stammt aus ihrer eigenen Messung, nicht aus der Probe.
3. **Gleicher-Frame-A/B:** Vorher/Nachher sind zwei Builds bei gleicher
   Prozedur (ageMs 666,6 vs 683,3; Hintergrund-Fernstreifen praktisch identisch
   135,8/137,4 · 122,0/119,8 · 90,4/88,4 · 175,0/176,2). Ein echter
   An/Aus-Shot im selben Frame mit eingefrorener Reward-Uhr fehlt; der
   Sweep-A/B ist durch das Burst-Abklingen zeitversetzt (Band-aus 250 ms
   später dunkler).
4. **Band-Rand:** die Maske dunkelt auch den Boden im Umkreis von ~75 px um
   die Truhe ab. Im kurzen Reward-Fenster gewollt; ein stehender dunkler Hof
   ist ausgeschlossen, weil das Band an `rewardWindowInstance` (offene Zelle/
   Öffnungs-Glow) hängt und mit dem Despawn auf 0 fällt.

Ausserhalb dieser Karte (AD-„Muss neu", andere Karten): Boden/Hintergrund
(helle Creme-Fläche mit wiederholten Flecken, gegen ZIELBILD unter der Latte)
und Truhen-Textur (nur 1-px-Haarlinien, kein Holzkorn/Bevel/Nieten) —
`chest.ts`-Bake bzw. Terrain/Mood, nicht `post.ts`.

## K5 (#32586) — Offene Punkte

- **Abnahme:** K4 `pass = true` (alle Gates), AD **PASS 4/5**. K5 liefert die
  Doku und `.lane-done`.
- Der Closeup-Hintergrund (Laternen-Pool bis an den Weißpunkt) bleibt hell —
  ausserhalb dieser Karte (globaler Exposure/Grade ist per Vor-Entscheidung
  tabu). Das Band behebt Truhe + Kontaktschatten im Band.
- Das Band greift nur im Reward-Fenster (offene Truhe / Öffnungs-Glow). Eine
  bereits **geschlossene** Truhe im Closeup bleibt unverändert; das ist
  gewollt (kein Dauer-Band), im Spiel ist der Closeup-Moment der Reward.
- Die Truhen-Animation (`ageMs`) läuft in Echtzeit, nicht in Sim-Ticks — die
  fixierte Sim-Phase friert den Frame daher nicht exakt auf `ageMs`; beide
  Tags landen aber im selben Fenster (~0,67 s), belegt durch die JSON-Angaben.
- Probe-Lehre: eine Phase ohne Fixierung ist keine Messung. Die Screenshot-
  Latenz (0,2–0,9 s) verschiebt den Glow-Zustand und damit den Holz-Median um
  ±25 Luma. Nächste Lane: die Bühne braucht einen `setAgeMs`-Hook (chest.ts),
  dann ist die Probe ein Einzeiler; dazu die AD-Punkte „Deckel-ROI in der
  Probe" und „echter An/Aus-Shot im selben Frame" (s. AD-Abschnitt).
- Der In-Game-Pfad (Kamera `game`) ist unberührt: die Truhe projiziert dort
  auf ≈ 0,05 UV Höhe, das Band bleibt aus (Test + Normalszene-Messung).

## Reproduktion

```bash
# Nachher (gefixter Stand):
npm run build
node scripts/m11-chest-closeup-exposure-probe.mjs --tag=nachher --wait=4000

# Vorher-Baseline (K1): post.ts aus dem Prefix-Commit bauen — die Probe ist
# identisch, nur der Composite ist der alte (Evidence: chestExpoOn null):
git show 3c91b2a55:src/render3d/post.ts > src/render3d/post.ts
npm run build
node scripts/m11-chest-closeup-exposure-probe.mjs --tag=vorher --wait=4000
git checkout HEAD -- src/render3d/post.ts && npm run build

npx vitest run tests/render3d-chest-closeup-exposure.test.ts
```

## Karten-/Commit-Belege

- K1 `3c91b2a55` · K2 `9eae247f6` (WIP `c08ea178f`) · K3 `980ee70c4` ·
  K4 `ff84a2406` · K5 = dieser Doku-/`.lane-done`-Commit.
- `npx tsc --noEmit` rc=0 · `npm run build` rc=0 · neue Datei 16/16 ·
  Bestands-Post-Tests grün (Reviewer zählte 124–130 je Dateiset; die
  „126/126"-Angabe stammt aus dem K3-Lauf) · volle Suite 534/535 Dateien
  (der eine Timeout ist der dokumentierte Last-Flake `main-bossmirror-live`,
  einzeln 12/12 grün).
