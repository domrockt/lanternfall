# Lane m11-render3d-gegner-klassenband — Gegner-Silhouetten im Band 6–8 %

Grafik-Todo v2 Zeile 0.3 (P0 „Gegner in Zielgröße", Status 🟡). Belegt offen war:
Gegner 1,05–1,3 m liegen rechnerisch im Band, die **Direktmessung im gerenderten
Frame** fehlte bzw. war durch einen Klassen-Mapping-Bug verdeckt.

- Bereich (Disponent): `src/render3d/billboards.ts`, `tests/render3d-gegner-klassenband.test.ts`,
  `scripts/m11-gegner-klassenband-probe.mjs`, diese Doku, `shots/abnahme/m11-gegner-klassenband-*.png`.
- Belege (außerhalb git): `~/games/.evidence/m11-render3d-gegner-klassenband/`
  (`vorher.json`, `nachher.json`, `vorher-kontaktbogen.png`, `nachher-kontaktbogen.png`).
- Renderer jeder Messung: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (iGPU, kein SwiftShader).

## Band-Regel (VOR der Messung fixiert)

Verbindlich aus Dom/Wünsche 12:15Z, gepinnt in
`tests/render3d-zielgroesse-klassen.test.ts`: 6–8 % Bildhöhe bei 1,1 m,
**proportional** ×heightM/1,1, Toleranz ±0,3 pp. Kamera-Spec (fremd, nur gepinnt):
game dist 25 m, fov 25°, tilt 50°. Bosse separat (2,4–3,0 m, ≥ 15 %) — nicht Teil
dieser Lane. Messung ausschließlich über gerenderte Pixel, kein Weltmaß.

## K1 (#28200): Pixel-Probe + Mapping-Kette + Vorher-Zahlen

`scripts/m11-gegner-klassenband-probe.mjs` misst **gerenderte** Silhouetten:
je Klasse wird EIN Billboard exakt auf Referenz-Distanz (25 m, je Messung aus der
aktuellen Kamera neu berechnet) vor die Kamera gepinnt; dann wird dieselbe Szene
mit **nur** dem Billboard-Mesh vor Magenta gerendert (Masken-Szene) und die
Alpha-Test-BBox in Pixeln ausgelesen. Bildhöhen-Anteil = px / `drawingBufferHeight`.
Pro Klasse × 4 Frames × 4 Richtungen, Urteil auf der Hüllkurve (Maximum), damit
keine einzelne Laufpose das Urteil verzerrt. Buffer 1280×720.

### Mapping-Kette (welche Stufe verliert Information)

| Stufe | Quelle | Vorher | Befund |
|---|---|---|---|
| Klasse → Sim-Typ | `TYPE_CLASS_IDS` / `simSource` (fremd) | 30/30 korrekt | ok |
| Sim-Typ → Atlas-Block | `createAtlasLookup.blockForType` | 30/30 real, 0 Mock-Fallback | ok |
| Klasse → Weltgröße | `HEIGHT_BY_CLASS` (Rezept/Sheet-`heightM`) | 30/30 = Quelle | ok |
| **Weltgröße → Billboard-Scale** | `billboards.ts` (s. u.) | `h = heightM` als **Quad**-Höhe | **Bug** |
| Quad → sichtbare Silhouette | Atlas-Zelle (Alpha-BBox) | Füllung 0,125 … 1,000, Mittel 0,808 | nicht kompensiert |

**Root Cause (Datei + Zeile, Stand `8d90df04`):**
`src/render3d/billboards.ts:1051–1054` (Update-Pfad) und
`src/render3d/billboards.ts:1124–1125` (Probe-/Override-Pfad) setzen die
Billboard-Welthöhe direkt auf `heightM` der Klasse. Die Atlas-Zelle ist aber
nicht voll gefüllt: die sichtbare Figur belegt nur einen Teil der Zellhöhe
(transparenter Rand oben/unten). Damit ist die **sichtbare** Höhe
`heightM × Zellfüllung` — bei `bat` 0,219, `crow` 0,313, `wisp`/`reaper_bat`
0,406, `centipede` 0,125. Genau diese Klassen fielen aus dem Band, obwohl das
Quad korrekt projizierte.

**Warum die frühere Direktmessung das verdeckte:** `after-k2.json` der Lane
m11-render3d-zielgroesse-klassen nennt für `bog_rat` 4,29 % bei 25,28 m — das ist
exakt die Projektion der **Quad**-Höhe `heightM` (Modell `fracPct(0,72) = 4,38`).
Die Zahl war ein Weltmaß-Selbstzertifikat am Instanz-Scale, keine gemessene
Silhouette. Die Maskenmessung derselben Klasse ergibt 2,08–2,22 %.

### Vorher-Zahlen (`vorher.json`, gemessen auf `8d90df04`)

19/30 Klassen im Band, 11 außerhalb (alle zu klein):

| Klasse | heightM | Zellfüllung | Silhouette % (min–max) | Band % |
|---|---|---|
| bog_rat | 0,72 | 0,552 | 2,08–2,22 | 3,63–5,54 |
| wisp | 0,95 | 0,406 | 2,22–2,36 | 4,88–7,21 |
| crow | 0,85 | 0,313 | 0,83–1,53 | 4,34–6,48 |
| bat | 1,00 | 0,219 | 0,97–1,11 | 5,15–7,57 |
| slime | 0,74 | 0,823 | 2,78–3,61 | 3,74–5,68 |
| wolf | 0,72 | 0,583 | 2,22–2,36 | 3,63–5,54 |
| spider | 0,59 | 0,646 | 2,08–2,36 | 2,92–4,59 |
| bomber | 0,72 | 0,865 | 3,47–3,61 | 3,63–5,54 |
| horror | 1,35 | 0,792 | 6,39–6,53 | 7,06–10,12 |
| centipede | 0,34 | 0,125 | 0,14–0,28 | 1,55–2,77 |
| reaper_bat | 1,15 | 0,406 | 2,64–2,78 | 5,97–8,66 |

`meanSilOverQuad` vorher 0,805 — die Silhouette erreichte im Mittel nur 80 % des
Quads. 0 JS-Fehler, 30/30 Typen real gerendert.

## K2 (#28201): Fix in billboards.ts (Silhouetten-Band)

Die Billboard-Welthöhe wird mit der **Zellfüllung der Klasse** normalisiert, so
dass die sichtbare Silhouetten-Hüllkurve auf die Zielgröße zielt:

```
envelope   = heightM × ENEMY_ENVELOPE_TARGET_FACTOR (1,06)
quadHeight = envelope / contentFill(class)      (contentFill 0..1, ≥ 0,05)
```

`contentFill` wird beim Atlas-Bau einmalig aus den Alpha-Bytes gemessen
(`computeContentFill`: Alpha-BBox je Zelle, Maximum über alle Frames ×
Richtungen, relativ zur **Zellhöhe** 96 px). Faktor 1,06 setzt die Hüllkurve auf
7,4 % bei 1,1 m (Bandmitte 7,0 %, ±1 pp Bandbreite) — bewusst nur die Hüllkurve,
kein Per-Frame-Zoom (sonst verzerrt die Animation).

Unverändert: Atlas-/Zellwahl, Rezepte, `HEIGHT_BY_CLASS`, Mock-/Fallback-Pfad
(kein `computeContentFill`-Zugriff, Füllung 1), `o.h`-Override der Probe,
ASTC-Pfad (Füllung wird vor dem asynchronen Austausch der RGBA8-Textur gemessen
und bleibt als Zahl erhalten). Neue reine Funktion `enemyBillboardHeightM()`
macht die Kette ohne WebGL testbar.

## K3 (#28202): Tests (Mapping-Tabelle + Erhalt)

`tests/render3d-gegner-klassenband.test.ts` (10 Tests in K3, 14 nach K4b) pinnt:

- **Mapping-Tabelle**: 30 Klassen in ENEMY_LIST-Reihenfolge, `heightM` =
  `HEIGHT_BY_CLASS`, `fill` (Zellfüllung) und die gemessene Hüllkurve
  (`silMax`) aus `nachher.json` sowie die Vorher-Werte (`vorher.json`).
- **Reine Kette**: `enemyBillboardHeightM(h, fill) = h×1,06/fill`; sichtbarer
  Anteil `Quad × fill = h×1,06` (Kompensation exakt); Entartung (fill 0 /
  negativ / NaN) ⇒ keine Kompensation, Untergrenze 0,05.
- **Messung statt Selbstzertifikat**: Modell `fracPct(h×1,06)` vs. gemessene
  Masken-Silhouette Δ ≤ 1,0 pp (alle 30); bei Zellen mit fill < 0,8 ist die
  Quad-Projektion nachweislich > 1 pp größer als die Silhouette.
- **Band**: alle 30 `silMax` in `[6,8]·h/1,1 ± 0,3 pp`; die 1,1-m-Normalklasse
  zielt auf 7,4 % (Bandmitte 7 %, nicht Rand).
- **Negativ-Beleg**: genau die 11 Vorher-Fails lagen unter dem Band, die
  übrigen 19 schon vorher im Band (kein Regress-Vorwand).
- **Erhalt**: Scale-Fix (`billboardClassHeightM(6,1)=1,1`, minScreen-Floor bei
  25 m inaktiv, Konstanten 3/4), Block-0/Atlas-Selektion (Typ→Block Identität,
  0 Mock-Fallback, Fallback in Mock-Block), Zell-UV (Block 0 in Zelle 0,
  Spiegelung ab facing 4), Tint-Abnahme (`BILLBOARD_WISP_DARK_ADD = 0,3`,
  luma 0 → +0,3, luma 1 → 0).

Bestehende Nachbar-Pins bleiben unangetastet grün (`render3d-billboard-scale`,
`render3d-billboard-tint*`, `render3d-billboard-atlas`,
`render3d-zielgroesse-klassen`); volle Suite 5038/5038.

## K4 (#28203): Nachher-Probe + Kontaktbogen + AD-Sichtprüfung

Gleiche Probe, gleiche Kamera, gleicher Seed, nur `--tag nachher`:
`nachher.json` (2026-12-01T00:15:16Z), Renderer
`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(`rendererValid: true`, kein SwiftShader), `errors: []` (0 JS-Fehler),
`atlas: blocks 6 / real 30 / fallback []` (0 Mock-Fallback, 0 v1-Sprites),
`summary: 30 Klassen, inBand 30, fails []`, `meanSilOverQuad 0,808`.

Kontaktbogen (echter Frame, je Zelle Klasse + gemessene Silhouette %):

- `shots/abnahme/m11-gegner-klassenband-nachher.png` (30 Zellen, nachher)
- `shots/abnahme/m11-gegner-klassenband-vorher-nachher.png` (Vergleichsleiste
  vorher über nachher, gleiche Zellenpositionen)

### Zahlen vorher → nachher (Hüllkurve, gemessen in Pixeln)

| Klasse | hM | Zellfüllung | vorher % | Band % | nachher % (min–max) |
|---|---|---|---|---|---|
| bog_rat | 0,72 | 0,906 | 2,22 | 3,63–5,54 | 4,31–4,58 |
| wisp | 0,95 | 0,844 | 2,36 | 4,88–7,21 | 6,25–6,39 |
| mudling | 0,94 | 0,854 | 4,86 | 4,83–7,14 | 4,86–6,11 |
| crow | 0,85 | 0,885 | 1,53 | 4,34–6,48 | 3,33–5,69 |
| bogzombie | 1,05 | 0,865 | 6,25 | 5,43–7,94 | 6,11–6,81 |
| toad | 0,74 | 0,833 | 3,75 | 3,74–5,68 | 4,58–4,72 |
| skeleton | 1,10 | 0,844 | 6,67 | 5,70–8,30 | 6,39–6,94 |
| bat | 1,00 | 0,854 | 1,11 | 5,15–7,57 | 6,81–7,22 |
| ghoul | 1,10 | 0,875 | 6,53 | 5,70–8,30 | 5,83–6,94 |
| witchling | 0,90 | 0,875 | 5,42 | 4,61–6,85 | 5,28–5,69 |
| slime | 0,74 | 0,823 | 3,61 | 3,74–5,68 | 3,47–4,72 |
| scarecrow | 1,30 | 0,865 | 7,78 | 6,79–9,75 | 7,92–8,33 |
| wolf | 0,72 | 0,583 | 2,36 | 3,63–5,54 | 4,31–4,58 |
| banshee | 1,20 | 0,875 | 7,22 | 6,25–9,03 | 7,22–7,64 |
| golem | 1,60 | 0,865 | 9,86 | 8,43–11,94 | 9,31–10,42 |
| spider | 0,59 | 0,844 | 2,36 | 2,92–4,59 | 3,75 |
| cultist | 1,10 | 0,854 | 6,67 | 5,70–8,30 | 6,67–6,94 |
| bomber | 0,72 | 0,865 | 3,61 | 3,63–5,54 | 4,44–4,58 |
| knight | 1,25 | 0,792 | 7,22 | 6,52–9,39 | 6,94–7,64 |
| harpy | 1,10 | 0,875 | 6,53 | 5,70–8,30 | 5,97–7,08 |
| lich | 1,40 | 0,875 | 8,47 | 7,34–10,48 | 8,33–9,03 |
| wraith | 1,20 | 0,906 | 7,22 | 6,25–9,03 | 6,67–7,64 |
| treant | 2,10 | 0,885 | 11,53 | 11,15–15,57 | 13,47–14,03 |
| imp | 0,85 | 0,875 | 5,14 | 4,34–6,48 | 4,72–5,42 |
| horror | 1,35 | 0,792 | 6,53 | 7,06–10,12 | 8,61–8,75 |
| centipede | 0,34 | 0,125 | 0,28 | 1,55–2,77 | 2,22 |
| gargoyle | 1,30 | 0,865 | 7,50 | 6,79–9,75 | 6,81–8,19 |
| reaper_bat | 1,15 | 0,906 | 2,78 | 5,97–8,66 | 7,50–7,78 |
| abom | 1,50 | 0,885 | 9,03 | 7,88–11,21 | 8,61–9,58 |
| voidcaller | 1,35 | 0,875 | 8,19 | 7,06–10,12 | 8,19–8,75 |

> Zellfüllung-Spalte in Lane `m11-render3d-gegner-klassen-bind-rest` (K5) auf
> die Live-Werte nachgezogen (Engine-Schwelle 127; die 6 Forge-Sheets ersetzen
> den Proc-Bake). Die beiden %-Spalten bleiben der Stand von `nachher.json`
> (2026-12-01 00:15Z); die Neu-Messung steht in `bindrest-nachher.json` und in
> `docs/lanes/m11-render3d-gegner-klassen-bind-rest.md` K5.

19/30 → **30/30 im Band** (Urteil auf der Hüllkurve = Maximum über
4 Frames × 4 Richtungen, wie in K1 festgelegt). Ehrlich dazu: einzelne
**Animationsposen** liegen unter der Bandunterkante, weil die Kompensation auf
die Hüllkurve zielt (kein Per-Frame-Zoom, sonst pumpt die Größe im Lauf):
crow 3,33 % (Flügel angelegt) und slime 3,47 % (gestaucht) in je einer Pose;
alle anderen Frames ≥ Bandminus 0,3 pp. Bewusste Entscheidung, s. K2.

### AD-Sichtprüfung Runde 1 (#28203): **FAIL 3/5**

Das Band selbst wurde bestätigt („Bandziel ist erreicht … Größenordnung wirkt
jetzt plausibel“, 26/30 Silhouetten klar lesbar). Zwei „muss neu“-Befunde:

1. **Fußpunkt (regelrecht neu eingeführter Fehler):** Das Quad hängt an den
   Füßen, die Skalierung multipliziert aber den leeren Bodenrand der Zelle mit
   — bat 1,40 m, centipede 0,83 m, crow 0,78 m über Grund (im Bogen sichtbar).
2. **bat-Zelle wirkt wie ein schwarzes Rechteck** (3 Farben, keine Schattierung)
   → „7,22 % bis dahin nicht als Größenbeleg verwenden“.

Dazu zwei Nachbesserungs-Hinweise: crow-Spannweite 2,2 m bei 0,85 m Höhe,
und der Bogen ist kein Lesbarkeits-Beleg (Masken-Szene ohne Lichter).

## K4b (#29439): Fußpunkt-Ausgleich (AD-Befund)

Hebel in `billboards.ts` (kein Atlas, kein Rezept): `computeContentFill`
misst jetzt zusätzlich den leeren **Bodenrand** der Zell-Pose und
`hoverFlagsByBlock` markiert Flieger/Schweber (Rezept-Animation
`procFlyFlap`/`procHover`). Neue reine Funktion `billboardGroundOffsetM`:

```
offset = bottomPadFrac × (quadHeight − (hover ? classHeight : 0))
pos.y  = Boden + lift − offset
```

- **Bodenklassen:** sichtbarer Fuß exakt auf dem Grund.
- **Flieger/Schweber** (bat, crow, reaper_bat, wisp, horror): die eingebackene
  Schwebehöhe (`bottomPad · heightM`, Stand vor K2) bleibt erhalten — die
  Rezepte fliegen mit Schatten-Ellipse am Boden, Bodenkontakt wäre falsch.
- Mock-/Fallback-Typen: Offset 0 (alter Stand, kein Crash).

Messung `nachher2.json` (gleiche Probe + Fuß-Spalte, iGPU, 0 JS-Fehler,
30/30 im Band): Fuß-Versatz im Bogen (positiv = schwebt)

| Klasse | Fuß-px | Klasse | Fuß-px |
|---|---|---|---|
| bog_rat | +0,2 | knight | +2,2 |
| mudling | +0,2 | gargoyle | +2,7 |
| bogzombie | −0,2 | bat (Flieger) | +26,3 |
| toad | −0,1 | crow (Flieger) | +12,4 |
| skeleton | +0,1 | wisp (Flieger) | +10,4 |
| slime | 0,0 | horror (Flieger) | +5,0 |
| spider | 0,0 | reaper_bat (Flieger) | +11,7 |
| wolf | −0,2 | centipede | −0,5 |
| bomber | −0,4 | treant | −0,5 |

Alle 25 Bodenklassen stehen innerhalb **≤ 3 px** (0,05 m bei 25 m) auf dem
Grund; Animationsposen weichen um ≤ 3,4 px ab (kein Per-Pose-Offset, sonst
springt der Gegner im Lauf). Der Kontaktbogen zeichnet die Bodenzeile jetzt
cyan ein und schreibt den Fuß-Versatz je Zelle an (`fuss +x px`), Flieger mit
`flieger`-Flag.

### AD-Sichtprüfung Runde 2 (#29439): **PASS 4/5**

Art-Director auf `nachher2-kontaktbogen.png` + Vergleichsleiste:

- **Fußpunkt-Befund aus R1 nachprüfbar behoben:** 27/30 Klassen |Fuß| ≤ 0,5 px
  (skeleton −0,0, slime +0,4, centipede ±0,5, treant −0,5); die Ausreißer sind
  Posen, nicht Systemfehler (knight 1,0–5,6 px und gargoyle −0,3–4,7 px streuen
  pro Richtung wie ein Schrittzyklus, horror +4,9 px ist `flieger`). Die
  R1-Werte (bat 1,40 m, centipede 0,83 m schwebend) sind weg.
- **Größenverhältnisse plausibel:** unabhängig nachgerechneter Maßstab über
  alle 30 Klassen 43,9–48,0 px/m (±4 %), keine Riesen-Zwerge; 464/480
  Richtungsframes im jeweiligen Band.
- **Ehrliche Einschränkung, im Bogen ausgewiesen:** „30/30“ gilt für die
  Hüllkurve (`silMax`), nicht pro Frame — crow liegt in 8/16 Richtungen bei
  3,19–3,33 % gegen die Untergrenze 4,34 % (Flügel angelegt). Deckt sich mit
  der Posen-Minima-Notiz in K5 (offener Punkt 1).
- Kein 4,5, weil der Belegkanal eine Masken-Szene ohne Lichter ist und 7 Zellen
  als schwarze Blöcke erscheinen (Lesbarkeit im beleuchteten Frame bleibt
  Folgekarte, s. offener Punkt 4).

**Zu AD-Punkt 2 (bat schwarz):** Die gebundene bat-Klasse ist KEIN
Schmiede-Sheet, sondern das Prop-Rezept `assets/recipes/enemies/bat-prop.json`
mit `colorRole: nightMid/night` (dunkles Nachtblau) — der Vergleich mit dem
roten Schmiede-Sheet `m11-gegner-nachbesser-w2-bat.png` vergleicht zwei
verschiedene Assets. Der Bogen rendert zudem die **Masken-Szene ohne Lichter**
(AD-Punkt 4), also Grundfarbe statt Spiel-Licht. Der Effekt ist damit
vorbestehend (auch im Vorher-Bogen schwarz) und nicht durch diese Lane
verursacht; Lesbarkeit im beleuchteten Frame + Rezeptfarbe ist als Folgekarte
notiert (offener Punkt 5). Die Größenmessung (BBox in Pixeln) ist von der
Farbe unabhängig.

## Reviewer-R2 (vor K5): Kontaktschatten + Byte-Scan

Der Reviewer gab im ersten Durchgang **FAIL** — zu Recht: die Kontakt-Ellipse
bekam das füllungs-kompensierte Quad-`h` (`contactShadowScale(h)`), wuchs also
um `1/fill` (bat 5,32 × 2,66 m unter einem 1,0-m-Tier, centipede 3,17 m).
Die Masken-Probe blendet Bodenschatten aus, deshalb war das unbelegt.

**Fix (billboards.ts):**

- Neue reine Funktion `billboardShadowHeightM(quadH, fill, compensated)`
  rechnet auf die **Körperhöhe** zurück (`quad · fill / 1,06`); Mock-Typen und
  `o.h`-Overrides (`compensated = false`) bleiben unverändert. Beide
  Instanz-Pfade (Sim + Probe-Override) nutzen sie. Ergebnis: Schattenhöhe =
  `heightM` der Klasse für alle 30 Klassen (bat-Ellipse 1,10 m statt 5,32 m).
- Der Alpha-BBox-Scan ist jetzt als reine Funktion `measureCellContent(...)`
  exportiert; `computeContentFill` ruft sie je Zelle auf. Damit ist der
  Byte-Scan ohne Browser testbar — inklusive der Falle „Blockkante statt
  Zellkante“ (WIP-Fehler, 4× zu groß) und der Alpha-Schwelle > 8.
- Richtungs-Achse im Scan explizit `ATLAS_DIRS` (Shader-/Bake-Achse,
  `mod(facing, ATLAS_DIRS)`) statt `ATLAS_ROWS`. Heute beide 4 — die Kopplung
  ist damit nicht mehr zufällig.
- 5 neue Tests (`Byte-Scan + Schattenhöhe (R2)`), Datei jetzt 19/19.

**Gegencheck am gerenderten Frame** (`nachher3.json`, gleiche Probe, iGPU,
`errors: []`): 30/30 im Band, `fails []`, `meanSilOverQuad 0,803`; alle
`cellFillY` bitgleich zu `nachher2.json` (die Extraktion verschiebt keine
Füllung), `feetOffPx`/`silMax` nur Pixel-Jitter (skeleton 6,94 → 7,08 %,
toad −0,1 → −2,8 px).

## K5 (#28204): Doku, Erhalt, offene Punkte

**Geänderte Dateien dieser Lane:** `src/render3d/billboards.ts` (Fix +
`computeContentFill` + `enemyBillboardHeightM`), `tests/render3d-gegner-klassenband.test.ts`
(neu, additiv), `scripts/m11-gegner-klassenband-probe.mjs`,
`shots/abnahme/m11-gegner-klassenband-*.png`, diese Doku.
Nicht angefasst: `main.ts`, `worldfield.ts`, `bosses.ts`, Atlas-Erzeugung
(`sprites.ts`), Rezepte, `HEIGHT_BY_CLASS`, Mock-/Fallback-Pfad.

**Erhalt (geprüft, nicht nur behauptet):**

- 30/30 Typen real gerendert (`atlas.real 30`, `fallback []`); `source`
  `recipe` (14) / `sheet` (16) — beides v2-Atlaszellen, keine v1-Sprites.
- Bestehende Pins unverändert grün: `render3d-billboard-scale` (Scale-Fix
  6 → 1,1 m, minScreen-Floor bei 25 m inaktiv, Konstanten 3/4),
  `render3d-billboard-tint*` (`BILLBOARD_WISP_DARK_ADD = 0,3`),
  `render3d-billboard-atlas` (Block-0/Zell-UV/Spiegelung),
  `render3d-zielgroesse-klassen`.
- `npx tsc --noEmit` rc=0, `npm run build` rc=0 (nur die bekannte
  Chunk-Größen-Warnung), volle Suite **5042/5042** grün (Endstand nach K4b,
  496 Dateien; die 5 billboards-/Zielgrößen-Pin-Dateien einzeln 54/54 grün).
- K4b-Erhalt gegengeprüft: `nachher2.json` 30/30 im Band, Bodenklassen
  |Fuß| ≤ 2,7 px, Flieger > 0; Renderer iGPU, `errors: []`.
- **AD-Sichtprüfung R2 (#29439): PASS 4/5** (Begründung s. K4b-Abschnitt);
  Abnahme-Kriterium der Lane „AD ≥ 4/5 auf dem Vergleichs-Kontaktbogen“ erfüllt.
- `tests/render3d-gegner-klassenband.test.ts` 19/19 grün (10 K3 + 4 K4b +
  5 Reviewer-R2); volle Suite **5047/5047** (496 Dateien).
- Reviewer-R2-Befunde behoben: Kontaktschatten aus der Körperhöhe (nicht aus
  dem 1/fill-gestreckten Quad), Byte-Scan als reine Funktion getestet,
  Dir-Achse `ATLAS_DIRS`. Gegencheck `nachher3.json`: 30/30 im Band,
  Füllungen bitgleich (`cellFillY`).
- Bosse unberührt (`bosses.ts` nicht im Diff, Bosse ≥ 15 % bleiben wie sie
  sind), Gegner-Band unverändert 6–8 % × h/1,1 ± 0,3 pp.

**Offene Punkte / nicht Teil dieser Lane:**

1. **Posen-Minima:** Einzelne Animationsposen liegen knapp unter der
   Bandunterkante (crow 3,33 %, slime 3,47 %; AD-R2 zählt crow in 8/16
   Richtungen bei 3,19–3,33 % gegen 4,34 %) — Folge eines Hüllkurven-Fits.
   Wenn im Spiel „gekrümmte“ Posen zu klein wirken, wäre der Hebel ein
   Per-Frame-Fit mit Pumpe-Gefahr (eigene Karte, AD-Entscheidung).
2. **Bosse:** Zielgröße ≥ 15 % bei 2,4–3,0 m ist separat zu messen (nicht in
   dieser Probe; `bosses.ts` war gesperrt).
3. **Zellfüllung ist an den Atlas-Bau gekoppelt:** `computeContentFill` misst
   beim Atlas-Bau (vor dem ASTC-Austausch). Ändert eine künftige Lane die
   Zell-Bleeds/Frames, ändert sich die Füllung automatisch mit — Test
   `render3d-gegner-klassenband` pinnt die Ist-Füllungen als Regressionsnetz.
4. **bat-Lesbarkeit/Rezeptfarbe:** Die bat-Klasse ist ein Prop-Rezept mit
   `nightMid/night`-Farbrollen (nahezu schwarz im unbelichteten Bogen) und
   `crow` hat bei 0,85 m Höhe ~3,3 m Spannweite (AD-Nachbesserung). Beides ist
   Rezept-/Atlas-Thema (nicht in dieser Lane geclaimt) — Beleg:
   `nachher2.json` (`silW`, `cellFillY`), Bogen-Zellen 3/7.
   AD-R2 verschärft: crow misst 157 px Breite (≈3,4 m) bei 40 px Höhe und wird
   vom 160-px-Tile angeschnitten; centipede hat `fill` 0,12 → Quad 18,3 %
   Bildhöhe (≈8× Leerfläche/Overdraw) bei 2,22 % sichtbarer Silhouette. Beides
   braucht eine Breiten-/Masse-Regel bzw. einen Atlas-Zuschnitt — eigene Karte,
   nicht in K4b nachgedreht.
   **Breite generell ungemessen (Reviewer-R2):** die Probe prüft nur die
   Y-Achse. Da uniform skaliert wird, wächst mit der Höhe auch die Breite
   (bat-Quad 4,84 m, centipede 2,88 m bei 2,19 % Höhe); `silW` steht im JSON,
   wird aber von keinem Kriterium bewertet. Ein Kriterium „`silW` ≤ 2·h bzw.
   Bildbreiten-Anteil“ fehlt.
5. **Nachbar-Karte** (nicht meine): Bei `render3d-zielgroesse-klassen` liegt
   noch der Weltmaß-Selbstzertifikat-Vergleich (`after-k2.json`, bog_rat
   4,29 %) im Doku-Text; die gerenderte Silhouette ist 4,31–4,58 % — zufällig
   nahe, aber die Zahl war methodisch falsch. Vermerk für Board-Hygiene.
6. **Sheet-Bind-Sprung (Reviewer-R2, nit):** Nicht-reale Typen bekommen vor
   dem asynchronen `applySheets` den 1,06-Faktor nicht — beim Bind springen
   sie um +6 %. Der Sprung passiert nur beim Boot (einmalig), ist aber sichtbar,
   wenn das Laden lange dauert. Fix wäre, den Faktor auch im Mock-Pfad
   anzuwenden (ändert Mock-Höhen — eigene Karte).

**Belege:** `~/games/.evidence/m11-render3d-gegner-klassenband/`
(`vorher.json`, `nachher.json`, `nachher2.json` (K4b + Fußspalte),
`nachher3.json` (Reviewer-R2-Gegencheck), `vorher-kontaktbogen.png`,
`nachher-kontaktbogen.png`, `nachher2-kontaktbogen.png`,
`nachher3-kontaktbogen.png`, `debug*.json/png` aus dem WIP-Probe).
Abnahme-Bilder in git: `shots/abnahme/m11-gegner-klassenband-nachher.png`
(K4b-Stand) und `shots/abnahme/m11-gegner-klassenband-vorher-nachher.png`.

### Nachtrag 2026-12-01: Fill-Pins der 6 Zellframing-Klassen (Lane m11-tests-klassenband-fill-pins)

Nach den Merges `m11-assets-zellframing-rest-a` (03:24Z) und
`m11-render3d-gegner-klassen-bind-rest` (13:45Z) wurde die Fill-Spalte erneut
mit der unveränderten Probe gemessen (`scripts/m11-gegner-klassenband-probe.mjs`,
Tag `fillpins-k1`, Lauf auf main `6e83e05d5`):

- Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  (`rendererValid: true`, kein SwiftShader), `errors: []`,
  `summary: 30 Klassen, inBand 30, fails [], meanSilOverQuad 0,824`.
- Beleg: `~/games/.evidence/m11-tests-klassenband-fill-pins/k1-main.json`
  (+ Kontaktbogen `fillpins-k1-kontaktbogen.png`).

| Klasse | Fill gemessen (k1) | Fill in nachher4.json | Pin im Test vor dieser Lane | Befund |
|---|---|---|---|---|
| ghoul | 0,875 (84/96) | 0,875 | 0,875 | stimmt bereits |
| imp | 0,875 (84/96) | 0,875 | 0,875 | stimmt bereits |
| lich | 0,875 (84/96) | 0,875 | 0,875 | stimmt bereits |
| abom | 0,885 (85/96) | 0,885 | 0,8854 | stimmt bereits |
| gargoyle | 0,865 (83/96) | 0,865 | 0,8646 | stimmt bereits |
| voidcaller | 0,896 (86/96) | 0,896 | **0,875** | Pin war veraltet → K2 korrigiert |

Damit war der Briefing-Stand „6× noch 1,000“ nach `bind-rest` K5 nur noch für
`voidcaller` offen (die übrigen 5 hatte K5 schon auf die Live-Werte gezogen).
Eigene Messung und `nachher4.json` stimmen für alle 6 Fill-Werte exakt überein
(3 Nachkommastellen = n/96). Die %-Spalten der Tabelle bleiben bewusst der
`nachher.json`-Stand (00:15Z) — sie sind nicht Teil dieses Auftrags.

Offener Punkt (nicht diese Lane): Die Fill-Pins der übrigen 24 Klassen passen
nicht mehr zu dieser Messung (z. B. bat 0,8542 gepinnt vs. 0,865 gemessen,
bog_rat 0,9063 vs. 0,917); die Atlas-Inhalte haben sich nach `bind-rest` K5
offenbar weiter verschoben. Der Test bleibt grün, weil die Kette
`Quad = h×1,06/fill` füllungsunabhängig ist — die Pins sollten in einer
eigenen Karte nachgezogen werden.
