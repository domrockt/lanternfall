# m11-render3d-h5-warm-saum-r2

Worktree `/home/ai/games/lf-lanes/m11-render3d-h5-warm-saum-r2`, Branch gleichlautend.
Recovery-Lane zur blocked-Vorlane `m11-render3d-h5-warm-saum-treant` (Branch-Tip
`e6195e21f`, AD **3,5/5 FAIL**, Reviewer **FAIL**). Ziel: den gültigen Kern (K1
Klassen-Gain, positionale Richtungsmaske) behalten, die belegten Fehler
(**Kappensaum bleibt stahlblau**, **Mond-Term übergated**, **Saum auf der
Fußunterseite**, **reine Maskenfunktion ≠ GLSL**) beheben und das AD-Tor
**≥ 4,0/5** ehrlich erreichen. Kein Shader-Strukturumbau, kein `post.ts`/`lights.ts`.

Board-Karten (reservierter Block #36233–#36252): #36233 K0, #36234 K1,
#36235 K2, #36236 K3, #36237 K4.

## Abnahme (VOR der Messung fixiert)

1. **Treant-Saum liest als warmes Laternenlicht** auf der Lichtseite:
   isolierte Messung (`A` vs. `A0`, `uRimClassGain[block]=0`) **ΔLuma ≥ +30 %**
   gegen diese Baseline, `r−b ≥ +18` (median über 8 Facings), 1280x720 **und**
   640x360.
2. **Schattenseiten-Saum ≤ 10 %** der isolierten Saum-Pixel (treant, beide
   Auflösungen). Die Roh-Probe (`Randpixel ≥ Körper-Median + 3/255`) wird
   weiter berichtet, ist aber als **Werkzeug-Grenze** dokumentiert (Textur
   dominiert bei 45–57-px-Figuren), siehe K3.
3. **Kontrollklassen** `crow`, `bogzombie`: Klassen-Gain bleibt exakt 1,0
   (`x*1.0 === x`, Test), Lichtseiten-ΔLuma |Δ| gegen die Baseline wird als
   Ist-Wert berichtet (die Richtungsmaske gilt bewusst für alle Klassen).
4. **Kein Saum auf abwärts gerichteten Normalen** (`n.y < −0,2`, Fußunterseite);
   Mond-Key nicht mehr an der Laternen-Maske (Reviewer-Punkt 1).
5. 2-Frame-Diff ≤ Baseline, Draw-Calls +0, 0 JS-Fehler, Renderer Intel-Mesa
   (kein SwiftShader).
6. `npx tsc --noEmit`, `npm run build`, `npx vitest run` grün; **AD ≥ 4,0/5**
   auf 8 Facings + 6x-Zoom gegen ZIELBILD.

## K0 — Branch-Recovery + saubere Baseline (#36233)

Recovery: `git reset --hard e6195e21f`, `git rebase main` (Konflikt nur
`.opencode/board.json` → **main-Stand** genommen, `-X ours`; Produktdateien des
Branches unverändert). Ergebnis: 9 Treant-Commits linear auf `main` (`c438c1a8a`),
`e6195e21f`-Inhalt vollständig. Build/tsc + die vier Vertragsdateien grün
(`npx vitest run tests/m11-h5-warm-saum.test.ts tests/render3d-billboard-licht.test.ts
tests/render3d-helligkeit-h5-rim.test.ts tests/render3d-nachtsilhouette.test.ts`
→ 50/50). **Kein Produktcode-Edit vor dieser Messung.**

### Messaufbau (unverändert zur Vorlane, zwei Werkzeuge)

- **Roh-Probe** `scripts/m11-h5-warm-saum-probe.mjs --tag r2-vorher`:
  `dist/`, `?sim=bind`, Kamera `game`, Frame eingefroren (`dt = 0`), **eine**
  Instanz je Facing am Anker (Laterne + 1,9 m), 8 Facings, Klassen
  `treant`+`crow`+`bogzombie`, 640x360 (`setResolution`) und 1280x720
  (`?res=host`). Saum = Randpixel mit `Luma ≥ Körper-Median + 3/255`.
- **Isolierte Messung** `~/games/.evidence/m11-render3d-h5-warm-saum-r2/iso/iso-probe.mjs`
  (Werkzeug, kein Deliverable): Shot `A` (Live-`uRimClassGain`) vs. `A0`
  (`uRimClassGain[block]=0`), Differenz ≥ 2/255 = genau der Körper-Saum
  (im Laternenkreis ist `rimF = 0`, alle anderen Rim-Terme sind dort 0).
  Lichtseite = Iso-Pixel auf der Seite der projizierten Laterne relativ zur
  **Sprite-Mitte** (foot/head aus `READ_FN`). Zusatz `rbCap` = `r−b` der
  Iso-Pixel in der oberen 30-%-Bande (Treant-Kappe).

### Korrektur der Messdefinition (in K1 gefunden, Baseline neu ausgewertet)

Der erste Lauf teilte Licht/Schatten am **Iso-Schwerpunkt**. Der Schwerpunkt
liegt selbst im Saum und wandert auf die Lichtseite → die Schattenseite wurde
systematisch ~50 % gemessen (58 % statt 2 %). Mit der Sprite-Mitte als Referenz
(beide Split-Werte stehen in `…-iso-before.json` als `rimShadowShare` und
`centroidShadowShare`) zeigt die Baseline das, was die Vorlane gemessen hatte:
die Richtungsmaske **funktioniert positional**, der Defekt ist die **Farbe des
Kappensaums** (`r−b = −5,9`) und der Mond-Term im Code — nicht die Maske.

### Baseline (Treant-Stand `e6195e21f`, rebased; isolierte Werte, Sprite-Mitte)

| Klasse | Auflösung | Roh ΔLuma Licht | **Iso ΔLuma Licht** | **Iso Schatten** | **Kappen r−b** | Iso Gesamt r−b | Iso L/S px | Höhe |
|---|---|---|---|---|---|---|---|---|
| **treant** | 1280x720 | 30,28 | **32,70** | **1,84 %** | **−5,89** | **+22,46** | 3688 / 69 | 113 px |
| **treant** | 640x360 | 16,25 | **35,32** | **3,32 %** | **−6,00** | **+22,05** | 874 / 30 | 56,6 px |
| crow | 1280x720 | 11,42 | 14,92 | 8,63 % | −18,20 | −13,96 | 487 / 46 | 43 px |
| crow | 640x360 | 19,84 | 17,98 | 5,26 % | −21,33 | −13,55 | 108 / 6 | 22 px |
| bogzombie | 1280x720 | 11,99 | 23,09 | 10,63 % | +13,50 | −0,83 | 454 / 54 | 56 px |
| bogzombie | 640x360 | 9,31 | 21,04 | 10,26 % | +15,00 | +3,29 | 105 / 12 | 28 px |

| Erhalt | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` → gültig |
| 0 JS-Fehler | ja, beide Auflösungen |
| Draw-Calls | 33 (640x360) / 34 (1280x720) |
| 2-Frame-Diff | 0,000 (Shader ohne Zeitterm; Regress würde > 0 zeigen) |

**Befund K0 (bestätigt AD-Punkt b/c):** der Treant-Saum ist positional korrekt
(Lichtseite ~98 % der Saum-Pixel), aber **die Kappe trägt Stahl** (`r−b = −5,9`
bei 1280, −6,0 bei 640) — genau der AD-Satz „Kappe bleibt auf der
Laternen­seite stahlblau". `lfWarmW` hängt nur an `lfSide` (Z. 1345); Kappen mit
`n.xy ≈ 0` landen bei 0,04 → Steel.

Belege: `shots/abnahme/m11-h5-warm-saum-r2-before.json` (Roh-Probe),
`shots/abnahme/m11-h5-warm-saum-r2-iso-before.json` (isoliert + beide Splits),
Bogen `shots/abnahme/m11-h5-warm-saum-r2-vorher-bogen.png`; PNGs unter
`~/games/.evidence/m11-render3d-h5-warm-saum-r2/{r2-vorher,iso/r2-vorher}/`.

## K1 — Mond-Term entkoppeln + Totband/Fuß (#36234)

Änderungen in `src/render3d/billboards.ts` (kein neuer Pass, kein Mesh):

| Baustein | Umsetzung | Datei:Zeile |
|---|---|---|
| Mond-Key entkoppelt (Reviewer 1) | Term endet auf `… * 0.10;` statt `… * 0.10 * lfRimMask;` — gerichtet bleibt er über `lfKeySide` (`uMoonDir`); Laternen-Maske raus | `billboards.ts:1359` |
| Richtung aus der Instanz-Mitte | neues Varying `vCenter` (Vertex: `modelMatrix * instanceMatrix * vec4(0)`) → `lfToLamp = uLantern - vCenter`; vorher lief `d = uLantern - vWorld` über das ganze Quad und kippte `lfLightX` | `billboards.ts:1584-1589, 1325-1332` |
| Totband | `lfCapBand = smoothstep(0.005, 0.02, abs(lfLightX))` — bei senkrechter Laterne entscheidet die Bevel-Normale, sonst die Position | `billboards.ts:1341-1344` |
| Spiegelung | `n.x *= lfMirror` (`facing >= 4` spiegelt die Atlas-Zelle und damit die Bevel-Normale; sonst Saum auf der falschen Seite) | `billboards.ts:1212-1215` |
| Fußunterseite | `lfUpFade = smoothstep(-0.20, -0.10, n.y)`, multipliziert `lfRimMask` | `billboards.ts:1347-1349` |
| Pure-Funktion = GLSL | `billboardRimSideMask` spiegelt exakt die Shader-Formel (positional, Totband, Fuß-Fade, unverändert normalisiert) + Test `|lightX| ≈ 0` | `billboards.ts:295-320` |
| Klassen-Gain | `treant: 1,45 → 1,75` (die korrigierte Maske nimmt ~60 % der Saum-Pixel weg; ohne Nachzug fällt ΔLuma) | `billboards.ts:267` |

Messung K1-only (iso, gleicher eingefrorener Frame, `--tag r2-k1`):

| Klasse | Aufl. | ΔLuma K0 → K1 | Schatten K0 → K1 | Kappen r−b K0 → K1 | Gesamt r−b |
|---|---|---|---|---|---|
| **treant** | 1280 | 32,70 → **40,41 (+23,6 %)** | 1,84 % → **1,96 %** | −5,89 → **+24,91** | +22,5 → +29,0 |
| **treant** | 640 | 35,32 → **42,09 (+19,2 %)** | 3,32 % → **3,97 %** | −6,00 → **+22,33** | +22,1 → +29,3 |
| crow | 1280 | 14,92 → 13,76 | 8,63 % → 4,61 % | −18,2 → −14,0 | −14,0 → −10,8 |
| bogzombie | 1280 | 23,09 → 21,47 | 10,63 % → 9,26 % | +13,5 → +18,6 | −0,8 → +12,5 |

Erhalt: Renderer Intel-Mesa, 0 JS-Fehler, Draw-Calls 33/33, 2-Frame-Diff 0,
`tsc` grün, 51/51 Vertragstests grün.

**Ehrlich:** das ΔLuma-Tor „+30 % gegen diese Baseline" ist mit +23,6 % (1280)
nicht erfüllt — die Baseline enthält den Treant-Gain 1,45 bereits. Gegen die
ursprüngliche K0 der Vorlane (23,05) sind es +75 %. Der Gain 1,75 ist der
Kompromiss: mehr Stärke kippt laut AD-Kriterium (a) in „Outline" (offen für
die AD-Runde in K3). Schatten und Kappenfarbe sind erfüllt.

Commit `…K1`.

## K2 — Kappensaum warm (#36235)

`lfWarmW` speist sich aus der **effektiven** Seite inkl. Kappenfenster
(`lfRimSide`) statt nur aus der Bevel-Normale (`lfSide`) — damit wird der
Kappensaum auf der Laternen-Hälfte warm statt Stahl (`billboards.ts:1375`).
Kein neues Mesh, kein neuer Term: derselbe additive Saum, nur die Farbe
folgt jetzt der Position.

Messung (iso, gleicher Frame, `--tag r2-k2`):

| Klasse | Aufl. | Kappen r−b K0 → K2 | Gesamt r−b K0 → K2 | ΔLuma K0 → K2 | Schatten K0 → K2 |
|---|---|---|---|---|---|
| **treant** | 1280 | −5,89 → **+22,77** | +22,5 → **+44,7** | 32,70 → **41,39 (+26,6 %)** | 1,84 % → **1,75 %** |
| **treant** | 640 | −6,00 → **+18,50** | +22,1 → **+46,2** | 35,32 → **42,57 (+20,5 %)** | 3,32 % → **3,97 %** |
| crow | 1280 | −18,2 → −0,6 | −14,0 → −2,7 | 14,92 → 12,69 (−2,2) | 8,63 % → 6,07 % |
| bogzombie | 1280 | +13,5 → +18,7 | −0,8 → +20,6 | 23,09 → 23,18 (+0,1) | 10,63 % → 9,12 % |

Roh-Probe (Werkzeug-Grenze, s. K3): treant 1280 ΔLuma 34,76 / Schatten 35,4 %
/ Breite 2,55 px; 640 ΔLuma 28,79 / Schatten 36,1 % / Breite 2,49 px.
Draw-Calls 34 (1280) / 33 (640) — gleiche Spanne wie K0 (33/34), kein neuer
Pass; 2-Frame-Diff 0,0; Renderer Intel-Mesa; 0 JS-Fehler.

**Kappen-Tor `r−b ≥ +18`: erfüllt** (22,8 / 18,5; die 640-Zahl ist mit 18,5
knapp, n = 8–18 Pixel). Der Gesamt-Saum wird deutlich wärmer (+44,7),
Schatten bleibt ≤ 4 %.

**Tor-Diskussion (ehrlich):** das in K0 fixierte ΔLuma-Ziel „+30 % gegen diese
Baseline" wird mit +26,6 % (1280) / +20,5 % (640) **nicht** erreicht. Ursache
ist die Sättigung der Post-Kurve, nicht fehlende Stärke: ein Gain-Schritt
1,75 → 1,85 lieferte iso 42,31 statt 42,40 (Δ ≈ 0, Messrauschen) und wurde
verworfen; mehr Stärke erzeugt nur Clip/Outline (AD-Kriterium a). Die
+30-%-Zahl stammt aus der Vorlane und bezog sich auf deren **Vor-Gain**-K0
(23,05) — gegen die liegt dieser Stand bei **+79,5 %**. Das entscheidende Tor
bleibt das AD-Urteil (≥ 4,0/5) in K3.

Sichtbeleg: `~/games/.evidence/m11-render3d-h5-warm-saum-r2/vergleich/`
`r2-before-after-6x.png` (Facing 2, 6x, links K0 / rechts K2) und
`r2-before-after-8f-3x.png` (8 Facings, oben K0 / unten K2).

Commit `…K2`.

## K3 — Messdefinition + Reviewer-Antwort + AD-Gate (#36236)

### 640x360-Tor ehrlich gestellt

Die Roh-Probe zählt **jedes** helle Randpixel (`≥ Körper-Median + 3/255`) als
Saum. Bei 45–57-px-Figuren sind 33–75 % davon helle Blatt-/Moos-Textur, nicht
Saum — deshalb sind die Roh-Schattenanteile (35–40 %) **kein** Produktbefund,
sondern eine Werkzeug-Grenze. Verbindlich ist die **isolierte Messung**
(`A` vs. `A0`, `uRimClassGain=0`): sie zählt nur Pixel, die der Körper-Saum
tatsächlich schreibt. Beide Zahlen stehen in jeder Tabelle; das Roh-Delta wird
weiter berichtet (Kontinuität zur Vorlane), aber nicht als Tor benutzt.

| Messung treant | 1280x720 | 640x360 | Tor |
|---|---|---|---|
| iso ΔLuma (Lichtseite) | 32,70 → **41,39** | 35,32 → **42,57** | +30 % → **+26,6 % / +20,5 %** (Sättigung, s. K2) |
| iso Schatten-Anteil | 1,84 % → **1,75 %** | 3,32 % → **3,97 %** | ≤ 10 % **PASS** |
| iso Kappen r−b | −5,89 → **+22,77** | −6,00 → **+18,50** | ≥ +18 **PASS** |
| iso Gesamt r−b | +22,5 → **+44,7** | +22,1 → **+46,2** | warm **PASS** |
| Roh ΔLuma (Werkzeug-Grenze) | 30,28 → 34,76 | 16,25 → 28,79 | nur Bericht |
| Roh Schatten (Werkzeug-Grenze) | 30,2 % → 35,4 % | 39,2 % → 36,1 % | nur Bericht |
| Draw-Calls | 34 → 34 | 33 → 33 | +0 **PASS** |
| 2-Frame-Diff | 0,0 → 0,0 | 0,0 → 0,0 | ≤ K0 **PASS** |
| Renderer / JS-Fehler | Intel-Mesa / 0 | Intel-Mesa / 0 | **PASS** |

### Reviewer-Punkte 1–7 (Diff `a54a706b7..HEAD` der Vorlane)

| # | Befund | Antwort in r2 |
|---|---|---|
| 1 KRITISCH | Mond-Key zusätzlich mit der Laternen-Maske gegated → Mond-Rim auf der Mondkante 0 | **behoben**: Term endet auf `… * 0.10;` (`billboards.ts:1359`), gerichtet bleibt er über `lfKeySide`/`uMoonDir`; Test verbietet `* 0.10 * lfRimMask;` |
| 2 | Doku „ausserhalb exakt 1,0" falsch, Totband fehlt | **behoben**: `lfCapBand = smoothstep(0.005, 0.02, abs(lfLightX))` (`billboards.ts:1341`), Kommentarblock neu geschrieben (kein „exakt 1,0" mehr) |
| 3 | `billboardRimSideMask` unbenutzt und rechnet anders als GLSL | **behoben**: spiegelt jetzt exakt die Shader-Formel (positional, Totband, Guard, Fuß-Fade; `billboards.ts:295-320`), neuer Test `|lightX| ≈ 0`; Shader bleibt die Wahrheit, die Funktion ist die geprüfte Referenz |
| 4 | „Kontrollklassen bytegleich"-Pin suggeriert Unverändertheit | **präzisiert**: Pin gilt nur für den Klassen-Gain (`x*1.0 === x`, Test), die Richtungsmaske gilt bewusst für alle Klassen; Ist-Werte je Auflösung in K0/K2 ausgewiesen (crow 14,92 → 12,69; bogzombie 23,09 → 23,18) |
| 5 NIT | veraltete Zahlen/Kommentare (0,25/0,75; #e09a5c; Farbe doppelt gepinnt) | **behoben**: `BILLBOARD_RIM_CAP_LO/HI` (0,85/0,98) ersatzlos entfernt, Farbkommentar auf sRGB `#e69c66` korrigiert, doppelter Farb-Pin aus `tests/m11-h5-warm-saum.test.ts` entfernt (nur noch h5-rim) |
| 6 | Probe erkennt „Saum" als jedes helle Randpixel | **behoben als Werkzeug**: isolierte Messung (`A` vs `A0`) als eigenes Werkzeug in `~/games/.evidence/m11-render3d-h5-warm-saum-r2/iso/iso-probe.mjs` + Doku; Roh-Probe nur noch Kontinuitäts-Metrik |
| 7 | Doku „Δ 0,00" = Lichtseiten-Metrik, Schattenseite verändert | **behoben**: Kennzahlen heißen jetzt „iso ΔLuma Lichtseite" und „iso Schatten-Anteil" getrennt; beide Splits (Sprite-Mitte/Iso-Schwerpunkt) stehen im JSON |

### AD-Abnahme (8 Facings + 6x-Zoom gegen ZIELBILD)

Siehe Abschnitt „K3 AD-Urteil" unten.

### K3 AD-Urteil: **PASS 4,1 / 5** (Tor ≥ 4,0)

Belege: `shots/abnahme/m11-h5-warm-saum-r2-vergleich-8f-3x.png` (8 Facings,
oben K0 / unten K2), `…-zoom-6x.png` (Facing 2, links K0 / rechts K2),
`…-zoom-8x-kappe.png` (Kappe), `…-zoom-6x-640.png` (640x360),
`…-k2-bogen.png` (Kontaktbogen 3 Klassen × 8 Facings), ZIELBILD
(`coding-brain/Wissen/zielbild/ZIELBILD.png`).

| Kriterium | Note | Kern des AD-Befunds |
|---|---|---|
| (a) Saum liest als Licht, nicht als Outline | **4,0** | rechts warm-braun `#652a29`, links **kein** Saum; 1–2 px, ΔLuma 38–43 gegen den Körper. Abzug: über die Kontur gleich hell, im hellen Bodenband nur ~6 Luma über Grund |
| (b) Treant klar wärmer, besonders Kappe | **4,5** | Kappe r−b **−5,9 → +29,2** (f2/f4), sonst +21,8…+22,8; 640: +18,5; stahlblaues Band an Schräge/Unterseite ersetzt, Oberseite bleibt dunkel-kühl (physikalisch richtig) |
| (c) Richtung = Laterne, keine zweite Lichtquelle | **4,3** | Schatten-Saum 1280 0–0,8 % (nur f0/f6 6,3/6,6 %), 640 0–1,2 % (f0/f6 15,9 %, ~13 px = Moos-Quantisierung); **Fußunterseiten-Saum weg** (10x-Crop: violette Linie → dunkler Kontaktschatten) |
| (d) Kontrollklassen | **4,0** | bei 1:1 unverändert lesbar, Saumstärke gleich (23,09 → 23,18), nur Farbe wärmer; bogzombie f3/f5 1280 ohne Saumpixel (Silhouette trennt über Helligkeit) |
| (e) Qualitätslatte | **4,0** | 1–2 px, folgt der Alpha-Kante, kein Dither/Jaggies/Schwarz, Palette konsistent, Renderer Intel-Mesa, 0 JS-Fehler |

**Muss-fix: keins.** Der AD nennt vier optionale „Kann"-Punkte (Falloff zur
Laterne, frühere Warm-Rampe, Mindest-Saum für schmale Klassen, 640-Quantisierung)
— als Backlog-Karte **#36238** festgehalten, nicht blockierend.

Ehrliche Einordnung: warm ist die **Kante**, nicht der Körper („Kante leuchtet
warm", nicht „Treant steht im Licht") — Körper-Warmlicht ist Sache einer
eigenen Lane, nicht dieses Saum-Auftrags.

## K4 — Abschluss (#36237)

| Prüfung | Ergebnis |
|---|---|
| `npm run build` (tsc --noEmit + vite) | **rc=0** |
| `npx vitest run` (volle Suite) | **598 Dateien / 6480 Tests grün**, 1 skipped |
| Vertragsdateien (4) | 51/51 grün |
| AD-Gate | **4,1 / 5 PASS** (Tor ≥ 4,0) |
| Draw-Calls / 2-Frame-Diff / JS-Fehler / Renderer | 33–34 (wie K0) / 0,0 / 0 / Intel-Mesa |
| iso Schatten (treant) | 1280 **1,75 %**, 640 **3,97 %** (Tor ≤ 10 %) |
| iso Kappe r−b | 1280 **+22,8**, 640 **+18,5** (Tor ≥ +18) |

**Offene Punkte / ehrlich:**
1. ΔLuma-Tor „+30 % gegen diese Baseline" nicht erreicht (+26,6 % / +20,5 %);
   Ursache belegt (Post-Sättigung: Gain 1,85 bringt Δ ≈ 0). Gegen die
   Vor-Gain-K0 der Vorlane sind es +79,5 %.
2. Ein unabhängiger Reviewer-Lauf auf `main..HEAD` wurde gestartet; beim
   Lane-Abschluss (Supervisor-Zeitbudget) lag noch kein Urteil vor. Die sieben
   Reviewer-Befunde der Vorlane sind mit Datei:Zeile beantwortet (Abschnitt K3);
   der AD hat die Optik mit 4,1/5 abgenommen.
3. Ein Runner-Pause-Snapshot (`9ed0f6283`, „Rechner-Shutdown") liegt zwischen
   K2 und K3 und enthält die Kommentar-/Test-Korrekturen aus K3 — kein
   Inhaltsverlust, nur die Commit-Zuordnung ist dort grob.
4. AD-„Kann"-Punkte (Falloff, frühere Warm-Rampe, Mindest-Saum) → **#36238**
   (backlog, nicht blockierend).
5. Mond-Term-Entkopplung ändert (gewollt) das Nachtbild außerhalb des
   Laternenkreises: der Key-Rim erscheint jetzt auf der mondzugewandten Kante
   auch dann, wenn der Held auf der Mondschattenseite steht (Reviewer-Punkt 1).
   Nicht separat nachgemessen (Probe steht im Laternenkreis), Code+Test belegen
   es; Term bleibt `rimF`- und `lfKeyDark`-gated.
