# Lane m11-render3d-horror-nacht-kontrast

Ziel: Der `horror`-Gegner soll nachts nicht mehr als eine einzige Navy-Wertstufe
(`#1B212D`) mit dem Pond (`#17202e-#1e2a3a`) verschmelzen. Hebel: **klassen-
spezifischer Nacht-Kontrast im bestehenden Billboard-Pfad** (`src/render3d/billboards.ts`),
alle anderen Klassen bytegleich. Kein Eingriff in `worldfield.ts`/`water.ts`.

Gates (vor der Messung fixiert, aus dem Briefing):
G1 Körper-Luma − Pond-Luma ≥ 8 · G2 ≥ 6/8 Facings als Kreatur lesbar (AD) ·
G3 andere Klassen bytegleich, Pond unverändert · G4 Draw-Calls +0, p95-CPU ≤ +0,2 ms
(Renderer Mesa Intel) · G5 0 JS-Fehler, tsc/build/test grün · G6 AD ≥ 3,5/5.

## K0 — Ist-Beleg (vor dem Fix)

Probe: `scripts/m11-horror-nacht-kontrast-probe.mjs`, eingefrorener Frame
(`dt=0`), `?res=host&sim=bind`, Kamera `game`, horror per `setInstanceOverride`
an die tiefste Feldstelle im 3–14-m-Ring um den Anker, 8 Facings,
A = mit Figur / B = ohne Figur (`mesh.visible=false`, Schatten aus),
Maske = |A−B| > 0 (1 px erodiert).
Belege: `~/games/.evidence/m11-render3d-horror-nacht-kontrast/vorher/`
(`messung.json`, `horror-f0..f7-640x360-A/B.png`).
Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig, kein SwiftShader). JS-Fehler: 0.

Ist-Werte 640x360 (aus `vorher/messung.json`, Facing f0; Bereich über 8 Facings):

| Größe | Ist |
|---|---|
| Körper-Mittel (bodyMean) | 27,3 … 30,4 (f0 27,28) |
| Körper-Modus-Wertstufe (bodyMode) | **11,8** (f0; 11,7–35,5 je Facing) |
| Median (bodyMed) | 23,1 … 31,4 |
| Wertstufen ≥ 2 % Fläche (`stufen`) | **7–8** (Kollaps auf wenige Flächen) |
| Augenpixel-Anteil (`eyePct`) | **3,3–7,2 %** (nur schwacher Akzent) |
| Maskenfläche | 1146–1308 px |
| Pond-Referenz im selben B-Frame | 55,85 (`pondLuma`, Modus-Bin der navy-dunklen Boden-Pixel) |

Damit ist der AD-Befund reproduziert: der Körper liegt bei ~12–35 Luma in
2–3 Flächen, die Augen sind mit 3–7 % nur ein kleiner Anteil — bei 640 px ist
das von einer Wasser-/Bodenfläche nicht sicher zu trennen.

## K1 — Fix (SSOT-Tabelle + Luma-Knie + G4-Deckel)

`src/render3d/billboards.ts`, alles über die bestehende Uniform-Kette, **kein
zusätzlicher Draw-Call**:

- `BILLBOARD_NIGHT_CLASS_LIFT = { horror: 1.9 }` (SSOT),
  `BILLBOARD_NIGHT_CLASS_LIFT_DEFAULT = 1`.
  Faktor aus der Palette hergeleitet, nicht gedreht: nächste Stufe über dem
  hellsten Pond-Ton `#1e2a3a` ist `#2a3547`; durch die Post-Kette
  (`GRADE_CONTRAST 1,25` um 0,5 in `post.ts`) ergibt das linear 0,0574 / 0,0297 ≈ 1,93 → 1,9.
- `BILLBOARD_NIGHT_CLASS_KNEE_LO/HI = 0.06/0.14`: multiplikativer Lift nur auf
  dunklen Körper-Pixeln (`lfBaseLuma`); Augen/Akzente (≥ 0,14 linear) bleiben
  unangetastet — der Körper steigt, der Akzent bleibt eigene Tonstufe.
- Uniform `uNightClassLift[BILLBOARD_CLASS_LUMA_MAX]` je Atlas-Block, CPU-Werte
  aus der SSOT (`computeNightLift()`, nach Atlas-Rebuild in `bindSheets()` erneut).
  Für jede Klasse ohne Eintrag ist der Block-Wert **exakt 1.0** →
  `mix(1.0, 1.0, knee) = 1.0` → bytegleich.
- G4-Deckel (dieser Commit): `lfNightLift = min(lfNightLift, (140/255 linear) /
  (lfBaseLuma·lfDarkLift))` — derselbe Deckel wie beim Klassen-Darklift; der
  Nacht-Lift kann den Körper nicht ins Neon heben. Reine Spiegel-Funktion
  `billboardNightClassBodyLift(baseLuma, classLift, ceilingLuma?)`.
- Debug-/Probe-Hooks `nightLiftForType/Block` für Messung und Test.
- Test-Pin: `tests/m11-horror-nacht-kontrast.test.ts` (SSOT-Schlüssel, Default
  1.0, Knie-Monotonie, G4-Deckel, Unsinn-Eingaben) — 9 Tests grün.

## K2 — Nachher-Messung (G1–G4)

Aufbau identisch zu K0, 8 Facings, 640x360 und 1280x720, eingefrorener Frame.
Belege: `~/games/.evidence/m11-render3d-horror-nacht-kontrast/nachher/`
(`messung.json`, `horror-f0..f7-<res>-A/B.png`, Faktor-Sweep `…-fac1/1.5/2/2.6.png`,
Bytegleich-Paar `pair-<res>-default/-lift1.png`).
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (gültig), 0 JS-Fehler.

### Vorher/Nachher (640x360, Mittel über 8 Facings)

| Größe | vorher | nachher | Δ |
|---|---|---|---|
| Körper-Mittel (bodyMean) | 28,9 | 39,8 | **+10,9** |
| Körper-Modus-Wertstufe (bodyMode) | ~22,8 | ~42,5 | **+19,7** |
| Wertstufen im Körper (≥2 % Fläche) | 7,25 | 9,5 | +2,3 |
| Augenpixel-Anteil (eyePct) | 4,9 % | 16,2 % | **+11,3 pp** |
| Facings mit Augen > 1 % | 8/8 | 8/8 (13,2–21,1 %) | – |

1280x720 (nur nachher): bodyMean 36,0–43,2, eyePct 12,6–19,0 %, stufen 9–11.

### G1 — Körper-Luma − Pond-Luma ≥ 8

Zwei Messungen, ehrlich getrennt:

1. **Farb-/Wertstufen-Modell** (das ist die Größe, aus der das Briefing „Ist ~1–2“ ableitet):
   Körper `#1B212D` = Luma 32,6 gegen Pond dunkel `#17202e` = 31,1 → **+1,5 (Ist)**.
   Nach Lift 1,9 landet die Körper-Wertstufe bei `#2a3547` = Luma 52,0 → **+20,9 (≥ 8 erfüllt)**.
2. **Gerenderter Frame dieser Probe** (Maske A/B, Pond = Pixel hinter der Figur im selben
   B-Frame): vorher −29,7 → nachher −18,3 (640) bzw. −19,0 (1280) → **Gate NICHT erfüllt**.
   Grund ist der Messplatz, nicht der Hebel: die Probe legt den Gegner an die tiefste
   Feldstelle im 3–14-m-Ring, die im Bild neben der Laterne auf beleuchtetem Boden liegt
   (Pond-Referenz 58–59 Luma); Wasser ist im Frame nicht sichtbar. Die A/B-Differenz
   verbessert sich um +11,3, das Vorzeichen bleibt aber negativ.
   → **Resthebel/Forderung:** Probe muss den Gegner auf echte Wasserfläche + dunkle
   Nachtseite setzen (siehe „Offene Punkte“), dann ist G1 im Frame nachweisbar.

### G2 — ≥ 6/8 Facings als Kreatur lesbar

AD-Urteil: siehe K3 (Kontaktbogen `kontaktbogen-sameframe-8-facings-640x360.png`).

### G3 — andere Klassen bytegleich, Pond unverändert

Bytegleich-Paar (horror + wolf im selben Frame, einmal Default 1,9, einmal alle
Block-Lifte auf 1,0) — Pixeldiff, eigene Nachrechnung aus denselben PNGs:

| Auflösung | Diff-Pixel | maxDiff | Diff-BBox | horror-Box | alle Diffs in horror-Box |
|---|---|---|---|---|---|
| 640x360 | 594 | 50 | 219,147 45x26 | 220,148 46x37 | **ja** |
| 1280x720 | 2699 | 50 | 440,294 88x52 | 442,295 92x77 | **ja** |

Alle Differenzen liegen vollständig im horror-Quad → die übrigen Klassen sind
bytegleich (Multiplikation mit exakt 1,0). Pond/Wasser nutzt diesen Shader nicht
und bleibt unverändert (keine Pixeldifferenz außerhalb der horror-Box).

### G4 — Draw-Calls +0, p95 ≤ +0,2 ms

| Auflösung | Draw-Calls Lift an/aus | Δ | Frame p50/p95/max (ms) |
|---|---|---|---|
| 640x360 vorher | 34 / 34 | 0 | 16,6 / 17,8 / 19,0 |
| 640x360 nachher | 33 / 33 | 0 | 16,6 / 17,2 / 18,6 |
| 1280x720 nachher | 35 / 31 | (4, Sichtbarkeits-Toggle/Culling) | 16,7 / 17,0 / 17,1 |

Der Lift selbst erzeugt **keinen** zusätzlichen Draw-Call (33/33 im selben Frame);
p95 sinkt sogar leicht (17,8 → 17,2 ms). Der 4er-Unterschied bei 1280 entsteht
durch das `mesh.visible`-Toggle der A/B-Messung (Culling), nicht durch den Lift.

### G5

`npx tsc --noEmit` rc=0 · `npm run build` rc=0 · `npm test` 571 Dateien / 6182 Tests grün ·
0 JS-Fehler in der Probe.

## K3 — AD-Abnahme, Test, Doku, Abschluss

### AD-Urteil (art-director, freies Urteil, Belege: `abnahme/kontaktbogen-sameframe-8-facings-640x360.png`)

- **G2 PASS (6/8).** Als Kreatur lesbar: f0 (zwei Augen), f1, f3, f4, f5, f7 (Augenmarke);
  f2 und f6 lesen sich als blaue Beule/Stein. f3/f5 nur als roter Schlitz am Rand (grenzwertig, zählt).
- **G6: Note 3,5/5 → vom AD als FAIL gewertet** („besser als vorher, nicht auslieferungsreif;
  kein Aufstieg zur Vorabnahme, die auch 3,5 war“). Damit ist die Zahl an der Gate-Grenze (≥ 3,5),
  das Urteil aber kein PASS — keine Gate-Anpassung, Resthebel unten.
- AD-Befund positiv: der spezifische Defekt ist weg — 11 statt 7 Wertstufen-Bins, Körpermittel
  +7,6, `bodyMax` 116 < 140 (kein Neon/Washout), Augen bleiben über alle Lift-Faktoren ihre
  eigene Tonstufe (Knie greift), klassen-scoped und andere Klassen bytegleich glaubhaft.
- AD-Korrekturen an meinen Belegen (übernommen):
  - `eyePct` ist ein **Luma-Proxy** (`r−b > 25`), kein Augenzähler — in f2 13,2 %, obwohl kein Auge sichtbar ist.
    G2 stützt sich deshalb auf die Sichtprüfung des AD, nicht auf `eyePct`.
  - Die Dateinamen `pair-<res>-default.png` / `pair-<res>-lift1.png` sind vertauscht
    (`-default` zeigt den Lift, `-lift1` den ungelifteten Stand). Für G3 ist das unkritisch
    (der Diff läuft zwischen genau diesen zwei Zuständen), für Nachnutzung aber verwirrend: Namen nicht übernehmen.
  - Der „1280“-Kontaktbogen ist aus nativen 1280-Frames gebaut, zeigt die Zellen aber in
    derselben Anzeigegröße wie bei 640 (kein Detailgewinn). Nativer Beleg = `nachher/horror-f*-1280x720-A.png`.

### Zusatzbeleg Laufzeit (nach dem G4-Deckel-Build, `nachher/runtime-lift.json`)

`?res=host&sim=bind`, Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`:
30 echte Klassen gebunden, **genau eine** mit `nightLift ≠ 1` (`horror`, Block 30, 1,9),
alle übrigen exakt 1,0; **0 JS-Fehler** (GLSL des Deckels kompiliert). Damit ist der
Bytegleich-Vertrag auch zur Laufzeit belegt, nicht nur im Test.

### Test

Volllauf `npm test`: 6184 Tests, **6183 grün**; 1 fremder Timeout-Flake
(`tests/main-bossmirror-live.test.ts` > Announce-Fenster, 5000 ms Limit unter Volllast),
isoliert sofort grün (12/12, 2,97 s) — nicht durch diese Lane verursacht.

`tests/m11-horror-nacht-kontrast.test.ts` (11 Tests): SSOT-Schlüssel/Default, Lookup,
Knie-Monotonie, G4-Deckel der Spiegel-Funktion und **Shader-Vertrag** (Uniform-Name,
`max(1.0, …)`-Klemmung, Knie-Grenzen aus der SSOT, Deckel gegen `lfBaseLuma * lfDarkLift`).

### Offene Punkte / Resthebel (kein Shader-Hebel mehr)

1. **Horror-Sheet** (AD: „muss neu“ für ≥ 4,0): Silhouette mit Gliedern/Anhängseln, Auge in
   allen 8 Facings (f2/f6 ohne), 1-px-Kontur statt AA-Fransen, weniger Flecken im Körper.
   → gehört in die Asset-/Schmiede-Kette (`public/v2/enemies/horror/*`), nicht in diese Lane.
2. **G1 im gerenderten Frame nicht nachweisbar**: die Probe legt den Gegner an die tiefste
   Feldstelle im 3–14-m-Ring, im Bild ist das die beleuchtete Uferstelle neben der Laterne,
   Wasser ist nicht im Frame (Pond-Referenz 58–59 Luma). Für „trennbar von Wasser“ braucht es
   einen 640er Frame mit dem Horror **im/am Teich auf der Dunkelseite** + ΔE/Hue-Abstand zu
   echten Wasserpixeln. Der Faktor-Hebel selbst ist belegt (+10,9 Körper-Mittel, 7→11 Bins).
3. **Probe-Werkzeug defekt/festgeschrieben**: `scripts/m11-horror-nacht-kontrast-probe.mjs`
   (Commit 4c4608e) bricht beim ersten `page.screenshot` mit „Clipped area is either empty or
   outside the resulting image“ ab (Clip aus `PLAN_FN`-Projektion leer); die Belege stammen aus
   der weiterentwickelten Fassung des Vorversuchs (Messmethode im JSON-Header dokumentiert).
   Die Datei ist durch den Supervisor `chmod a-w` gesperrt → Reparatur nur über den Lead.
   Bitte beim Folge-Job (Punkt 2) mit freigeben.
