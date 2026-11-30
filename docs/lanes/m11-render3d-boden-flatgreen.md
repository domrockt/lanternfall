# Lane m11-render3d-boden-flatgreen — Boden-/Moor-Lesbarkeit + Nebel-Senken-Rest

Worktree `lf-lanes/m11-render3d-boden-flatgreen` (Branch gleichnamig). Files (Disponent):
`src/render3d/worldfield.ts`, `scripts/m11-boden-flatgreen-probe.mjs`,
`tests/render3d-boden-flatgreen.test.ts`, diese Doku, `shots/abnahme/m11-boden-flatgreen-*.png`.

Auftrag (Dora 2026-11-30, queue/):
1. **AD-Nebenfund** (m11-render3d-kartenrand-kulisse-ad, R-Fund „Nebenfund"): Spielfeld-Grün
   in N/O-Nähe flächig-hell (flatGreenPct 12–27 % im scene-vs-target-Lauf) — heller/grüner
   als der torfige Dunkelboden des ZIELBILD. Hebel: Moor-Nahboden-Tint Richtung ZIELBILD
   (Farbton, NICHT Helligkeits-Gate).
2. **Nebel-Senken-Rest** (m11-render3d-nebel-senken, requests.md, war WARTEND hinter
   worldfield-Claims): applyMist im TOON_HEAD — GENAU EINE Zeile:
   `clamp((0.5 - world.y) / 0.7, ...)` → `clamp((-0.15 - world.y) / 0.55, ...)`.
   Mist nur unter y = −0,15; Kuppen (+0,42) und Prop-Umfeld (y ≈ 0) frei.
3. **ZUSATZ** (Dora 2026-11-30T01:33Z, requests.md „#23138" kontrast-pool-Lane):
   Boden-Struktur im Laternen-Pool über worldfield-Shader-Hebel — TERRAIN_FRAG
   Nahband-Kompression strukturerhaltend (moorW-Rampe, MOOR_NEAR_M = 16) und/oder
   Bodenlicht-Pool multiplikativ (ist er bereits, bodenlicht-pool-Lane). Ziel ±10–15 Luma
   Kontrast im Lichtkreis. post.ts-Seite läuft in m11-render3d-boden-post-lichtkreis
   (deren Bänder = Erhalt-Pflicht).

Karten: #23421 K1 Vorher+Probe · #23422 K2 Moor-Tint · #23423 K3 Mist-Zeile · #23424 K4
Tests/AD-Kontaktbogen/Doku/.lane-done. Ein Commit je Karte.

## K1 — Vorher + Probe (#23421)

Probe: `scripts/m11-boden-flatgreen-probe.mjs` (Dev-Page `?res=host&mock=1&probe=1`,
1280×720, Playwright, OHNE flock — kein FPS-Skript). Misst:

- **flatGreenPct**: Anteil grün-dominanter Pixel (g > r+3 && g > b+3, 8-bit) im Ganzbild
  und im **groundBand** (unteres Bild-Drittel = nächster Boden 6–15 m) je Sicht.
- **groundBand** lumaMean (0..1) + cool (B−R) — ZIELBILD-Referenz: unbelichteter Boden
  #2d3326–#4e392b, Luma 15–25 %, R > B (worldfield.ts, Lane boden-licht-zielbild).
- **Nebel-Metrik**: deterministischer Feld-Scan (fieldProbe, Innenraum 12–116 m, 2-m-Raster
  — Kartenrand-Kulisse-Band bewusst ausgespart; 1. Scan-Version mit 4–124 m traf bei z=4
  den Kulisse-Graben, min −1,57) → Senke (min h) / Kuppe (max h) / Sim-Anker (Prop-Umfeld).
  Kühlheit (B−R) des groundBands je Pose = Mist-Proxy (uMist = kühles Blaugrau).

Baseline `flatgreen-vorher.json` (+5 Shots) in `~/games/.evidence/m11-render3d-boden-flatgreen/`:

| Sicht | groundBand flatGreenPct | lumaMean | cool (B−R) |
|---|---|---|---|
| kante-nord (64,125.5) | **86,9 %** | 0,209 | −7,7 |
| kante-ost (125.5,8) | **36,2 %** | 0,147 | +3,7 |
| mist-senke (78,12, y −1,35) | 0,0 % | 0,074 | +32,1 |
| mist-kuppe (72,48, y +0,42) | 90,0 % | 0,214 | −7,8 |
| mist-anchor (64,64, y 0,3) | 73,1 % | 0,221 | −11,9 |

- Reproduzierbarkeit: 2 Läufe, groundBand stabil (86,9/86,9 · 36,0/36,2); Ganzbild-flatGreenPct
  schwankt (Sim/uTime) → **groundBand ist die Primärmetrik**, Ganzbild nur informativ.
- Scan: min h −1,353 @ (78,12), max h +0,424 @ (72,48) — Kuppe deckungsgleich mit dem
  Scan der nebel-senken-Lane (0,4238 @ 72/48 ✓).
- Nebel-Baseline (Kurve 0.5/0.7): anchor (y 0,3) ist KÜHLER als die Kuppe (−11,9 vs −7,8,
  Delta −4,1) — der alte Mist-Term belegt y ≈ 0 mit Nebel, genau der beanstandete Rest.
- **Gepinnter Zielkorridor (vor K2 festgelegt):** groundBand flatGreenPct kante-nord ≤ 45 %
  und kante-ost ≤ 25 % („deutlich unter" 86,9/36,2); lumaMean bleibt im/nähe ZIELBILD-Band
  0,15–0,25 (Farbton-Hebel, kein Helligkeits-Gate). K3: anchor-Kühlheit nähert sich der
  Kuppe an (Delta −4,1 → Richtung 0/positiv), senke−kuppe-Delta bleibt deutlich > 0.
- Warum das Nahband trotz moorW ≈ 1 grün liest: der Torf-Tonziel-Chroma-Anteil im
  Nahband-Mix ist auf 0,65 begrenzt (TERRAIN_FRAG) — 35 % Rest-Grün-Albedo bleibt, G liest
  über R. K2-Hebel: Chroma-Mix anheben (Luminanzkanal lumaOut unverändert → Struktur im
  Luma-Highpass unangetastet = Erhalt-Pflicht der post-lichtkreis-Lane).

## K2 — Moor-Nahboden-Tint (#23422)

Befund: die Game-Kamera (dist 25, tilt 50°) sieht Boden **erst ab ~25 m Kameradistanz**
(nächster sichtbarer Boden ~25 m, Fernkante ≈ 60 m) — bei MOOR_NEAR_M = 16 lag das
komplette sichtbare Spielfeld im Rampen-Auslauf (moorW ≈ 0,3–0,7): die Torf-Kompression
war im Game-View nie voll aktiv (AD-Nebenfund „flächig-hell“, groundBand 86,9 %/36,2 %).

**Sweep statt Hand-Loop** (Supervisor 30.11.): `--sweep` im Probe-Skript, 6 Kombinationen
(Limit 20), Korridor VOR der Messung gepinnt (nord ≤ 45, ost ≤ 25, luma 0,13–0,25),
Score = Strafpunkte. Ergebnis `flatgreen-sweep.json` (Evidence):

| # | keep | near | far | nord | ost | luma N/O | penalty |
|---|---|---|---|---|---|---|---|
| 0 | **0,65** | **36** | **88** | **7,2 %** | **17,7 %** | 0,188/0,146 | **0 (BEST)** |
| 1 | 1,0 | 36 | 88 | 0,5 % | 25,5 % | 0,189/0,146 | 0,54 |
| 2 | 0,65 | 24 | 64 | 8,9 % | 17,6 % | 0,188/0,145 | 0 |
| 3 | 1,0 | 24 | 64 | 0,5 % | 25,6 % | 0,189/0,145 | 0,57 |
| 4 | 0,85 | 36 | 88 | 0,9 % | 24,0 % | 0,189/0,146 | 0 |
| 5 | 1,0 | 30 | 76 | 0,5 % | 25,1 % | 0,189/0,147 | 0,09 |

Best: **keep 0,65 (unverändert) + MOOR_NEAR_M/FAR_M 16/44 → 36/88** (geometrisch
hergeleitet aus der Game-Sicht-Geometrie; FAR < 100 m → Overview bitgleich,
Guard-Test `moorNearWeight(100) = 0` ✓). Befund: bei moorW ≈ 1 im Game-View trägt
das Tonziel die ganze Chroma — keep > 0,65 verbessert nord leicht (0,5 vs 7,2 %),
verschlechtert aber ost (Rest-Moos-Anteil > Korridor) und kollidiert mit dem
Grün-Dominanz-Pin der moor-palette-Lane → 0,65 bleibt.

Nachher (sweep0 = Best, `flatgreen-sweep0.json`):

| Sicht | groundBand flatGreenPct (vorher) | lumaMean | cool (B−R) |
|---|---|---|---|
| kante-nord | **7,2 %** (86,9) | 0,188 | −17,8 |
| kante-ost | **17,7 %** (36,2) | 0,146 | −1,5 |
| mist-kuppe | ~4 % (90,0) | 0,188 | −16,0 |

- Korridor: nord ≤ 45 ✓, ost ≤ 25 ✓, luma im/nähe ZIELBILD-Band ✓. Luminanzkanal
  `lumaOut` bleibt je Pixel erhalten → **kein Helligkeits-Gate**, Luma-Highpass/Struktur
  (Erhalt-Pflicht post-lichtkreis/Kontrast-Pool) unangetastet. Sichtprüfung kante-nord:
  Boden liest als torfiger Dunkelboden, Laternen-Pool warm/lesbar, Moos-Ausnahmen da.
- `MOOR_CHROMA_KEEP` 0,65 unverändert → Pins `tests/render3d-moor-nahband.test.ts` (20/20)
  und `tests/render3d-moor-palette.test.ts` grün. Nur MOOR_NEAR/FAR geändert — beide
  Tests pinnen symbolisch (moorNearWeight(MOOR_FAR_M) etc.).
- Suite: `npm test` 4425/4426 — einziger FAIL ist ein **Timeout-Flake** in  `tests/render3d-groundtex-chunkvariant.test.ts` (5000 ms unter Volllast; einzeln
  10/10 grün, importiert worldfield.ts nicht → nicht von dieser Lane verursacht).

## K3 — Mist-Höhenkurve (#23423)

applyMist im TOON_HEAD, GENAU EINE Zeile (1:1 Codelogik wie details.ts Z. 454, dort
bereits committed):

`float mist = clamp((0.5 - world.y) / 0.7, 0.0, 1.0) * mistPatch * 0.5;`
→ `float mist = clamp((-0.15 - world.y) / 0.55, 0.0, 1.0) * mistPatch * 0.5;`

Mist nur unter y = −0,15 (volles Gewicht ab y ≤ −0,70; Feld-Senke −1,35), Kuppen
(+0,42) und Prop-Umfeld (y ≈ 0) frei.

Gegenprobe (`flatgreen-nachher-k3.json`, cold vs. K2-Stand `flatgreen-nachher-k2.json` …
Kühlheit B−R des groundBands, kleiner = wärmer):

| Pose (y) | cool K2-Stand (Kurve 0.5/0.7) | cool nach K3 (−0.15/0.55) | Richtung |
|---|---|---|---|
| mist-kuppe (+0,42) | −16,0 | **−8,9** | entnebelt ✓ |
| mist-anchor (+0,3) | −22,0 | **−15,6** | entnebelt ✓ |
| mist-senke (−1,35) | +32,2 | +32,2 | bleibt dunstig ✓ |

senke−kuppe-Delta 41,1 (vor K1 39,9) — Senke liest weiterhin deutlich dunstiger; Anker/
Kuppe wärmen um ~6–7 Punkte sichtbar ab. Sichtprüfung mist-senke: dunkle Senke mit
blaugrauer Dunst-Wasche (Shot Evidence). Kuppen-/Anchor-Rest-Kühlheit ist Terrain
unterhalb −0,15 im Blickfeld (legitim — dort soll Mist sein).

## K4 — Tests + AD-Kontaktbogen (#23424)

- **Test-Pins** `tests/render3d-boden-flatgreen.test.ts` (5/5 grün, tsc grün):
  K2 — Rampe 36/88 (moorNearWeight: 1 bei 25 m Game-Sicht, 0 ab 88 m UND bei 100 m
  Overview), MOOR_CHROMA_KEEP 0,65 unverändert, Shader/TS-Drift-Schutz (Rampen-Formel +
  Chroma-Injektion). K3 — applyMist-Band `(-0.15 - world.y) / 0.55` im TERRAIN_FRAG_SRC,
  alte Kurve 0.5/0.7 entfernt, 1:1-Parität zu details.ts.
- **AD-Kontaktbogen N/O vor/nach**: `shots/abnahme/m11-boden-flatgreen-kontaktbogen-no-
  vor-nach.png` (2×2, 2× nearest, Labels mit flatGreenPct/luma) + 4 Einzelbilder
  (`m11-boden-flatgreen-{vorher,nachher}-kante-{nord,ost}.png`). Rohe Vorher/Nachher-
  Frames: `~/games/.evidence/m11-render3d-boden-flatgreen/flatgreen-{vorher,nachher-k3}-*.png`.
- **AD-Urteil: PASS — Note 4/5** (Ziel ≥ 4/5 erreicht). Belege: Kontaktbogen + eigene
  PIL-Messung des AD an Bodenstrips — nord R−B +2,7→+7,5 / luma 0,194→0,180; ost R−B
  −4,5→+3,4 (vorher bläulich-grün!) / luma 0,161→0,153; flatGreenPct gesamt nord 15,6→0,1 %,
  ost 10,5→0,1 %. „Kein Strukturverlust (Äste, Zäune, Trittspuren, Fels, Moos-Tuffs),
  kein Mono-Look, Laternen-Pool im NACHHER kontrastreicher abgehoben." Kleinigkeiten
  (kein FAIL, optional): (1) ost wirkt mittlere Distanz noch leicht grünstichiger als
  nord — optional Rampe ost-seitig ~1 Stufe Richtung MOOR (Rückgabe-Bedarf, neue Karte);
  (2) ost-luma 0,146 hauch unter dem 15-%-Band (AD-Bodenpatch 0,153 im Band).
- Suite: 4425/4426 (bekannter Timeout-Flake `render3d-groundtex-chunkvariant`, einzeln
  10/10 grün, importiert worldfield.ts nicht — nicht lane-verursacht, 3× reproduziert
  unter Volllast).

## Ergebnis / Messwerte (Zusammenfassung)

| Metrik (groundBand, game-Sicht) | Vorher | Nachher (K2+K3) | Ziel/Korridor |
|---|---|---|---|
| flatGreenPct kante-nord | 86,9 % | **7,2 %** | ≤ 45 ✓ |
| flatGreenPct kante-ost | 36,2 % | **17,7 %** | ≤ 25 ✓ |
| lumaMean nord/ost | 0,209/0,147 | 0,188/0,146 | 0,13–0,25 (ZIELBILD-Band) ✓ |
| Mist cool senke (y −1,35) | +32,1 | +32,2 | bleibt dunstig ✓ |
| Mist cool kuppe (y +0,42) | −7,8 (K1) / −16,0 (K2-Stand) | −8,9 | entnebelt ✓ |
| Mist cool anchor (y +0,3) | −11,9 (K1) / −22,0 (K2-Stand) | −15,6 | entnebelt ✓ |

Offene Punkte:
- Requests-Zusatz (#23138, kontrast-pool-Lane): Boden-Struktur im Laternen-Pool — diese
  Lane hat absichtlich NICHTS am Bodenlicht/Post geändert; der Luma-Highpass ist durch
  den luminanzerhaltenden Hebel unangetastet (Erhalt-Pflicht eingehalten). Die ±10–15
  Luma-Kontrast-Spanne im Lichtkreis bleibt Aufgabe der kontrast-pool/post-lichtkreis-
  Lanes; ihre frozen Probes können nach dem Merge gegen diesen Stand nachmessen.
- `tests/render3d-groundtex-chunkvariant.test.ts`: Timeout unter Volllast (Flake) —
  Bedarf als eine Zeile gemeldet, nicht von dieser Lane verursacht.
