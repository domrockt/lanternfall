# Lane m11-assets-zellframing-top6

Ziel: systemweites Zell-Framing-Problem der 96er-Gegner-Atlanten beheben — die Figuren
schneiden an der Zellkante an (Kopf/Fuß abgeschnitten). Bewiesen am wisp in der Lane
`m11-assets-wisp-zellbleed-import` (dort 0/16 Zellen mit Randkontakt nach dem Fix).
Jetzt die 6 schlimmsten Bestandstypen, **kein Forge-Re-Render**.

Nicht angefasst: `src/render3d/**`, `public/v2/enemies/wisp` (bereits fix), die übrigen
15 Typen (Folge-Job), `atlas-combined.*` nur wenn zwingend (bisher nicht).

## Werkzeug

`scripts/m11-enemy-zellframing-import.mjs` — eigenständige, parametrisierte Kopie des
erprobten `scripts/m11-wisp-zellbleed-import.mjs` (Typ-Pfad als Argument, wisp-Original
unverändert). Modi: `--probe` / `--import --margin N` / `--check` / `--contacts` / `--types a,b,c`.

Kette für die Humanoid-16-Typen (identisch zur abgenommenen Ableitung
`m11-render3d-humanoid16-rebind` / `m11-atlas-cell96`):

1. `<typ>_albedo.png` aus dem Repost-done-Dir (8×8-Kontaktbogen, Zellen 275–281 px).
2. Je genutzter Zelle 16-px-Inset-Crop (gegen Zellüberlauf) → LANCZOS auf 128 px
   = **512²-Zwischenableitung** (freigegebener, art-director-abgenommener Stand).
3. **NEU:** ein gemeinsames quadratisches Crop-Fenster = Union-Bbox aller 16 Zellen
   + 4 px Rand (im 128er-Maßstab) → 96 px = 384²-Atlas. Zeilen `[0,2,4]` + `mirror(2)`,
   Spalten `[0,2,4,6]`, `cellPx 96`, 4×4 → **REBIND/m11-atlas-cell96 unverändert**.

Typ-Pfad je Typ explizit im Skript (`TYPEN`-Tabelle; `menschlich` markiert banshee,
skeleton, cultist — sie laufen über dieselbe 512er-Zwischenableitung, NICHT über die
Forge-Albedo-Kette direkt; Quelle: requests.md 2026-11-30T21:4xZ).

## K1 (#28877) — Gate-Inventar reproduziert + Baseline

`node scripts/m11-enemy-zellframing-import.mjs --probe --types banshee,skeleton,scarecrow,cultist,bogzombie,golem,bog_rat --contacts ~/games/.evidence/m11-assets-zellframing-top6/vorher --out ~/games/.evidence/m11-assets-zellframing-top6/k1-baseline.json`

Soll = Briefing-Tabelle (Inventar-Messung der Lane `m11-assets-wisp-zellbleed-import`,
alpha ≥ 8, Zellkanten y=0 / y=95, 96er-Zellen). Ist mit dem neuen Skript:

| Typ | Soll TOP/BOT | Ist TOP/BOT | Δ | Urteil |
|---|---|---|---|---|
| banshee | 15/15 | **15/15** | 0 | ✅ |
| skeleton | 15/15 | **15/15** | 0 | ✅ |
| scarecrow | 16/15 | **16/15** | 0 | ✅ |
| cultist | 16/13 | **16/13** | 0 | ✅ |
| golem | 15/16 | **15/16** | 0 | ✅ |
| bogzombie | 15/13 | **15/13** | 0 | ✅ |
| bog_rat (Kontrollzeile) | 14/16 | **14/16** | 0 | ✅ |

Alle 6 Typen treffen die Tabelle exakt (±1 erlaubt, keine Doku-Korrektur nötig).
Beleg: `~/games/.evidence/m11-assets-zellframing-top6/k1-baseline.json` (je Typ 16 Zellen
mit TOP/BOT-Pixelzahl, BBox und Randmaßen) + Vorher-Kontaktbögen
`vorher-<typ>-atlas-4x.png` / `vorher-<typ>-frames-1-3.png` im selben Ordner.

### Messbefund zum 16-px-Inset (Ursache der Kopffüße)

Der alte Humanoid-Import croppte jede Quellzelle mit **16 px Inset**. Messung an den
Albedo-Kontaktbögen (`~/tmp/m11-zellframing/edges.mjs`): die Figur reicht in der Zelle bis
y=0 bzw. y=Zelle−1 (banshee Inhalt y 2…271 von 276, skeleton 0…274 von 281, scarecrow
0…267, bogzombie 0…273) — das Inset schnitt also echte Kopf-/Fußpixel ab (skeleton
3 Randpixel oben, scarecrow 14–20, bogzombie 21) und quetschte die Restfigur auf die volle
Zelle (= Zellkanten-Kontakt im Atlas). **Konsequenz: Inset 0** (volle Zelle; linke/rechte/
untere Zellkante hat in allen 6 Typen 0 Inhaltspixel → kein Nachbar-Bleed). Die 512²-
Zwischenableitung bleibt (volle Zelle → 128 px), danach Union-Bbox + 4 px Rand → 96 px.

**Befund-Abweichung bog_rat/bogzombie (Doku-Korrektur, keine Code-Änderung):** Die
Briefing-Tabelle (Zeile 11) nennt `bog_rat 14/16`, der Job-Record in requests.md sowie die
Disponent-Claims nennen `bogzombie` (15/13). Beide Zahlen sind reproduziert. `bog_rat`
hat **kein Forge-done-Dir** (keine Albedo-Quelle, 0 Treffer in `.assetforge/done`) und ist
nicht geclaimt → es wird `bogzombie` importiert (geclaimte Dateien, Quelle vorhanden);
`bog_rat` bleibt als Beleg-/Folgepunkt (Re-Render nötig, nicht durch diesen Job abgedeckt).

## K2 (#28878) — Import banshee + skeleton

`node scripts/m11-enemy-zellframing-import.mjs --import --types banshee,skeleton --margin 4 --sheet true --contacts ~/games/.evidence/m11-assets-zellframing-top6/nachher --out ~/games/.evidence/m11-assets-zellframing-top6/k2-import.json`

| Typ | Fenster (512er-Maßstab) | Atlas sha256_16 | TOP vorher → nachher | BOT vorher → nachher | Min-Rand T/B/L/R |
|---|---|---|---|---|---|
| banshee | x0 −5, y0 −6, side 139 | `fbecfe2453d75d9a` (vorher `a920f4d8…`) | 15 → **0** | 15 → **0** | 4/4/15/15 |
| skeleton | x0 −5, y0 −6, side 138 | `0381e115fb93ca7c` (vorher `3f54a911…`) | 15 → **0** | 15 → **0** | 4/4/22/22 |

Union-Bbox (512er): banshee x 17–112, y 0–127 (95×127); skeleton x 27–101, y 0–126 (74×126).
`cellPx 96`, 4×4, `framesSource`/`dirsSource` unverändert; `sheet.json` bekommt nur das
Zusatzfeld `framing` (Modus, Rand, Fenster) — `atlas-combined.json` bleibt unberührt.
Sichtprüfung (4×-Kontaktbogen vorher/nachher, `~/games/.evidence/m11-assets-zellframing-top6/`):
banshee-Haube und Skelett-Schädel sind nicht mehr flach an der Zellkante abgeschnitten,
Figur sitzt vollständig mit transparentem Saum in der Zelle; keine Nachbarzell-Reste, kein
Pixelverlust in der Silhouette.

Ketten-Gegenprobe (`--check`, volle Zelle → 128 → 0,75× ohne Crop): RMSE 22,9/255,
MAE 3,8/255 (skeleton 25,9 / 5,0) gegen den committeten Alt-Atlas — die 512er-Ableitung ist
reproduziert (MAE deckt sich mit dem „RMSE ≈ 5/255“ der Rebind-Lane), der einzige bewusste
Unterschied ist das Framing.

`npm run build` rc=0, `npx vitest run` 498 Dateien / 5046 Tests grün.

## K3 (#28879) — Import scarecrow + cultist

`node scripts/m11-enemy-zellframing-import.mjs --import --types scarecrow,cultist --margin 4 --sheet true --contacts ~/games/.evidence/m11-assets-zellframing-top6/nachher --out ~/games/.evidence/m11-assets-zellframing-top6/k3-import.json`

| Typ | Fenster (512er) | Atlas sha256_16 | TOP vorher → nachher | BOT vorher → nachher | Min-Rand T/B/L/R |
|---|---|---|---|---|---|
| scarecrow | x0 −4, y0 −6, side 137 | `f97415ec41752576` | 16 → **0** | 15 → **0** | 4/4/8/8 |
| cultist | x0 −4, y0 −6, side 137 | `9deb0be99563db82` | 16 → **0** | 13 → **0** | 4/4/12/12 |

Union-Bbox (512er): scarecrow 113×125 (x 8–120), cultist 103×125 (x 13–115). Gleiche Kette
wie K2 (Inset 0, volle Zelle → 128 px → Union-Bbox + 4 px → 96 px); `cellPx 96`/4×4/
framesSource/dirsSource unverändert, `sheet.json` nur um `framing` ergänzt.
Sichtprüfung 4×-Kontaktbogen: Vogelscheuche mit Strohhaube und Stiefeln sowie Kultist mit
Kapuze/Füßen vollständig im Bild, kein flacher Zellkanten-Schnitt, kein Nachbarzell-Rest.

`npx tsc --noEmit` rc=0, `npx vitest run tests/render3d-atlas-humanoid.test.ts` 11/11 grün
(Full-Suite + build folgen im Sammel-Gate K4).

## K4 (#28880) — Import bogzombie + golem + Sammel-Gate + Unit-Pin

**Spiegel-Korrektur im Werkzeug (während K4):** die Spiegelreihe 3 wurde zuerst im
128er-Zwischenbild erzeugt und danach mit dem (asymmetrischen) Union-Fenster beschnitten —
damit war Zeile 3 NICHT das exakte Pixel-Spiegelbild von Zeile 1 (Spiegel-Vertrag des
Billboard-Shaders). Behoben: Block 3 liest Block 1 und spiegelt erst am 96er-Atlas-Cell
(wie im erprobten wisp-Tool). **Alle 6 Atlanten wurden danach mit dem korrigierten Werkzeug
neu importiert** — die Hashes in den K2/K3-Tabellen sind damit überholt, verbindlich ist
diese Tabelle.

| Typ | Fenster (512er) | Atlas sha256_16 (final) | TOP vorher → nachher | BOT vorher → nachher | Min-Rand T/B/L/R |
|---|---|---|---|---|---|
| banshee | x0 −5, y0 −6, side 139 | `d94c5450bb5274ba` | 15 → **0** | 15 → **0** | 4/4/15/15 |
| skeleton | x0 −6, y0 −6, side 138 | `58233b8f7f4f7b3a` | 15 → **0** | 15 → **0** | 4/4/23/23 |
| scarecrow | x0 −4, y0 −6, side 137 | `d90982542143b5f2` | 16 → **0** | 15 → **0** | 4/4/8/8 |
| cultist | x0 −4, y0 −6, side 137 | `5207a373d2b3f2f6` | 16 → **0** | 13 → **0** | 4/4/12/12 |
| bogzombie | x0 −4, y0 −6, side 137 | `bae9fe030d79f074` | 15 → **0** | 13 → **0** | 4/4/14/14 |
| golem | x0 −6, y0 −2, side 136 | `17996923e6869d35` | 15 → **0** | 16 → **0** | 4/4/12/12 |

**Sammel-Gate** (`--probe` über alle 6, Beleg `~/games/.evidence/m11-assets-zellframing-top6/k4-gate.json`,
`pass: true`): 0/16 TOP, 0/16 BOT, 0 Randpixel-Summe für jeden Typ; Zellzahl 16, `cellPx 96`,
4×4 unverändert; Figur je Zelle 74–85 px hoch (kein Bildanteil verloren), Zentrum 42–54 px
(48 ± 6). Import-Beleg: `k4-import-all.json`.

**Unit-Pin** `tests/render3d-zellframing-import.test.ts` (31 Tests):
1. je Typ 384² RGBA, 4×4 à 96 px, Inhalt je Zelle;
2. je Typ 0 opake Pixel (alpha ≥ 8) an y=0/y=95 (mit Vorher-Zahl im Testnamen);
3. je Zelle ≥ 3 px Rand oben/unten, ≥ 4 px links/rechts, Höhe ≥ 70 px, Breite ≥ 30 px,
   Zentrum 48 ± 8/±10 px (vollständig + zentriert);
4. Spiegel-Vertrag Zeile 3 = Spiegel Zeile 1 (pixelgenau, alle 4 Spalten);
5. Layout-Konstanten je `sheet.json`: cellPx 96, cols/rows 4, framesSource, dirsSource,
   `framing`-Feld (marginPx 4, insetAlbedoPx 0);
6. **Bbox-Crop-Reinheit der Logik** am synthetischen 4×4-Sheet: `computeGeometry` deckt
   Union + Rand ab (quadratisches Fenster), `importAtlas` liefert 0 Randpixel und volle
   Figurhöhe — der Pin testet die Werkzeug-Logik, nicht nur die Daten.

**Verifikation:** `npm run build` rc=0; `npx vitest run` **499 Dateien / 5077 Tests grün**
(31 neue). Laufzeit-Beleg (`--runtime`, `~/games/.evidence/m11-assets-zellframing-top6/k5-runtime.json`):
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` (kein SwiftShader),
alle 6 Atlanten über `/v2/enemies/<typ>/atlas.png` als 384² dekodiert, **0 JS-Fehler**, pass=true.

## K5 (#28881) — Sicht-Belege, Abnahme, Abschluss

**4×-Nearest-Kontaktbögen in git** (`shots/abnahme/`, je Typ vorher/nachher, Zellgitter grün,
alle aus der committeten Datei bzw. dem K1-Vorher-Stand erzeugt):
`m11-zellframing-top6-{vorher,nachher}-{banshee,skeleton,scarecrow,cultist,bogzombie,golem}-4x.png`
(12 Dateien, 1536², 4× nearest). Reproduzierbar mit
`node scripts/m11-enemy-zellframing-import.mjs --probe --types <typ> --contacts <prefix>`.

**Nur die 6 Typ-Verzeichnisse ändern sich** (`git diff --stat ea7cab0e..HEAD`, Vorher = letzter
Pause-Snapshot vor dieser Lane):

| Datei | Änderung |
|---|---|
| `public/v2/enemies/{banshee,skeleton,scarecrow,cultist,bogzombie,golem}/atlas.png` | Binär, je −30…−48 kB (mehr Transparenz, 0 Randkontakt) |
| `…/<typ>/sheet.json` | +19 Zeilen `framing`-Block (cellPx/cols/rows/Frames/Richtungen unverändert) |
| `scripts/m11-enemy-zellframing-import.mjs` | neu (Werkzeug) |
| `tests/render3d-zellframing-import.test.ts` | neu (31 Pins) |
| `docs/lanes/m11-assets-zellframing-top6.md` | diese Doku |

Nicht berührt: `src/render3d/**`, `public/v2/enemies/wisp/**`, `atlas-combined.*`, die übrigen
15 Typen.

**Laufzeit-Beleg** (`--runtime`): Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(kein SwiftShader), 6/6 Atlanten über `/v2/enemies/<typ>/atlas.png` als 384² dekodiert,
**0 JS-Fehler**, pass=true → `~/games/.evidence/m11-assets-zellframing-top6/k5-runtime.json`.

**art-director-Sichtprüfung (K5, 12 Kontaktbögen, 4× nearest):** Urteil **PASS, Note 4/5**
(Schwelle ≥ 4). Je Typ PASS mit eigener Messung: alt 16/16 Zellen mit TOP-Kontakt und
BBox-Höhe 96 (= angeschnitten), neu 0/16 TOP/BOT (α ≥ 8), Inhaltshöhe 74–85 px, Mindest-Rand
4/4 px; Farbmittel über deckende Pixel prämultipliziert unverändert (z. B. banshee 159/190/182
→ 159/189/181, cultist 106/88/137 → 106/88/136) → kein Kontrast-/Farbverlust; Spiegelreihe 3
exakt; die farbigen Einzelpixel-Säume der Vorversion (Resampling-Ränder) sind verschwunden.
AD-Anmerkungen (ausdrücklich **nicht blockierend**, „muss neu: keiner“):
1. In-Game-Sicht mit lebenden Gegnern für die 6 Typen fehlt noch (die Probe belegt Laden +
   0 JS-Fehler, nicht die Szene). Durch das Zellpolster ist die Figur ~9–13 % kleiner
   (84–88 statt 96 px); `worldHeightM`/billboard-Skalierung bleibt konstant → Weltgröße
   unverändert, im Bild aber einmal zu prüfen. → gehört in den Folge-Job (übrige 15 Typen)
   bzw. eine Sicht-Lane.
2. 4 px Saum liegt genau an der Spec-Untergrenze; 6 px wären für Animationsbewegung robuster —
   bewusst nicht mehr geändert (AD-PASS, kein Re-Loop): `--margin 6` ist der Ein-Zeilen-Hebel.
3. Rest-Rauschen aus der Quelle (Skelett-Knochen, Banshee-Rock, skeleton R3C3 rechter Arm)
   ist Alt-Bestand, kein Import-Artefakt → Defringe in einer Schmiede-Runde.
4. Für die Endabnahme Gitter besser als Overlay-Kopie separat führen (Randpixel am Grid sonst
   schwer beurteilbar) — Werkzeug-Detail, kein Asset-Mangel.

**Gesamtbilanz (Abnahme-Kriterien des Briefings):**

| Kriterium | Beleg | Urteil |
|---|---|---|
| Gate 0 TOP / 0 BOT für alle 6 Typen | `k4-gate.json` (pass=true), Ausgabe oben | ✅ |
| Zell-Layout 96 px / 4×4 / 16 Zellen unverändert | `sheet.json`-Pins + Unit-Test | ✅ |
| Kein Typ verliert Bildanteil (BBox-Report je Zelle) | `k4-import-all.json`, Test Pin 3 (74–85 px, zentriert) | ✅ |
| `npm test` + tsc grün, 0 JS-Fehler | build rc=0, 499/5077 grün, `k5-runtime.json` + Bind-Check (`sheetsReady:true`, 6 Blöcke, 0 jsErrors) | ✅ |
| AD ≥ 4/5, keine abgeschnittenen Köpfe/Füße | AD-Urteil 4/5 PASS (oben) | ✅ |
| Nur die 6 Typ-Verzeichnisse geändert | `git diff --stat ea7cab0e..HEAD` (oben) | ✅ |

**Offene Punkte / Folge-Bedarf:** (a) `bog_rat` hat keine Forge-Quelle (Briefing-Zeile 11
nennt 14/16, reproduziert) — Import erst nach Re-Render möglich; (b) In-Game-Sicht der 6 Typen
mit lebenden Gegnern (AD-Anmerkung 1); (c) die übrigen 15 Bestands-Typen (Folge-Job des
Befunds in requests.md); (d) optional `--margin 6`.
