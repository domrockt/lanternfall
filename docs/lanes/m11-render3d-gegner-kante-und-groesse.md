# Lane m11-render3d-gegner-kante-und-groesse

**Ziel (Briefing 2026-12-01):** Zwei AD-belegte Defekte des Gegner-Billboard-Pfads in einem
Lauf messen und fixen:
1. **Weiche, halbtransparente Kanten** (AD-Nebenbefund zum top6-Kontaktbogen 05:1xZ): banshee
   (Haende/Schweif), skeleton (Arm), scarecrow (Aermel), bogzombie (Bein) haben Bilinear-Raender
   statt harter Pixelstufen; cultist/bogzombie loesen sich vor dunklem Grund fast auf.
2. **Figuren 15–24 % zu klein** (top6-Doku K4, echter Renderpfad) — Zielgroesse bleibt
   `classHeightM x 1,06` (ENEMY_ENVELOPE_TARGET_FACTOR der Lane gegner-klassenband).

**Claim:** `src/render3d/billboards.ts` (eigener Claim). `sprites.ts`, `chest.ts`, `fx.ts`,
`post.ts` nur lesen. Mess-/Probe-Skript `scripts/m11-gegner-kante-groesse-probe.mjs` ist
Werkzeug, kein Deliverable. Belege nach `~/games/.evidence/m11-render3d-gegner-kante-und-groesse/`.

## K1 Vorher-Messung (2026-12-01)

**Probe** (`node scripts/m11-gegner-kante-groesse-probe.mjs --tag vorher --typen banshee,skeleton`)
— echter Renderpfad: `dist/`, `?res=host&sim=bind` (1280x720 WebGL-Buffer, kein CSS-Upscale),
Kamera `CAM_SETUP.game` (dist 25 / tilt 50 / fov 25), Figur per `setInstanceOverride` allein
2,5 m vor dem Anker, alle anderen Meshes aus, Shot mit/ohne Figur → Diff-Maske.
Renderer im Lauf: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, **0 JS-Fehler**.

**Vorher-Stand aus der top6-Doku (Beleg uebernommen, NICHT neu gemessen) —
`docs/lanes/m11-assets-zellframing-hoehe-top6.md` K1 + `~/games/.evidence/m11-assets-zellframing-hoehe-top6/ingame.json`,
echter Renderpfad 1280x720, Mesa RPL-S, 0 JS-Fehler:**

| Typ | contentH / Zelle | Figur ist (m) | Figur soll (m) | Delta | Ziel-Quad Bogen (top6-K4) |
|---|---|---|---|---|---|
| banshee | 79,5/96 | 0,994 | 1,20 | −17,2 % | 1,531 |
| skeleton | 77,0/96 | 0,882 | 1,10 | −19,8 % | 1,433 |
| scarecrow | 83,0/96 | 1,124 | 1,30 | −13,5 % | 1,533 |
| cultist | 82,0/96 | 0,940 | 1,10 | −14,5 % | 1,330 |
| bogzombie | 80,0/96 | 0,875 | 1,05 | −16,7 % | 1,233 |
| golem | 81,5/96 | 1,358 | 1,60 | −15,1 % | 2,073 |

(Die In-Game-Messung der top6-Doku nennt fuer golem 1,22 m statt 1,60 m = −23,8 %, die
rechnerische Kette 1,358 m = −15,1 %; das Briefing nennt den Korridor 15–24 %.)

**Messgroessen**
- Silhouette (m) = BBox-Hoehe in px / (projizierte Quad-Hoehe in px / Instanz-Skala) — dieselbe
  Rechnung wie die top6-Probe, damit die Distanznaeherung herausfaellt.
- Soll = `classHeightM x 1,06` = `quadM x fillLaufzeit` (Kette der Engine).
- **Weiche Kantenpixel**: je Zeile der Diff-Maske wird links/rechts der aeusserste Figur-Pixel
  bestimmt; `f = d(Rand) / max d(3 px daneben)`. `f >= 0,85` = harte Kante,
  `0,15..0,85` = Mischpixel (= "halbtransparent" im Bild), `< 0,15` zaehlt nicht.
  `alphaStufen` = Anzahl belegter 0,1-Bins von f ueber alle Randpixel.

| Typ | Quad laufzeit | Soll m | Silhouette Huellkurve | Delta | Silhouette frame 0 | Delta | weiche Kantenpixel | Alpha-Stufen |
|---|---|---|---|---|---|---|---|---|
| skeleton | 1,3486 | 1,166 | 1,1384 m | −2,37 % | 1,0496 m | −9,98 % | **45,8 %** | 8 |
| banshee | 1,4537 | 1,272 | 1,2496 m | −1,76 % | 1,1379 m | −10,54 % | **64,3 %** | 8 |

**Befund K1:** Der Kanten-Defekt ist groesser als im AD-Bericht vermutet — 46–64 % aller
Silhouetten-Randpixel sind Mischpixel mit 7–8 unterscheidbaren Alpha-Stufen (harte Pixelkante
waere 1 Stufe und ~0 % Mischpixel). Die Groesse liegt in der **Huellkurven-Pose** schon im Band
(−1,8 … −2,4 %), in der **Bogen-Pose frame 0** dagegen ~10 % zu klein (Pose-Eigenschaft, s. K3).
Roh-Beleg: `~/games/.evidence/m11-render3d-gegner-kante-und-groesse/vorher/probe.json`.
Vorher-Kontaktbogen: `shots/abnahme/m11-gegner-kante-groesse-vorher-kontaktbogen.png`.

**Ursachen-Kandidat (a), belegt:** Der Shader hat den Alpha-Test (`if (c.a < 0,5) discard`) und
schreibt `alpha = 1,0` — die Kante ist grundsaetzlich binaer. Weich wird sie durch den
**Minifikations-Sampler**: `src/render3d/sprites.ts:143/631` setzt `magFilter = Nearest`, aber
`minFilter = LinearMipmapLinear` mit `generateMipmaps = true`. Eine 96-px-Zelle landet bei
~50 Bild-px; die Mip-Kette mittelt Alpha UND Farbe ueber Nachbartexel, duenne Gliedmassen
fallen unter den Alpha-Test, und die Randfarbe ist eine Mischung. `sprites.ts` ist fremd
geclaimt → der Fix sitzt in `billboards.ts` auf der zur Laufzeit empfangenen Textur.

## K2 Harte Kanten (2026-12-01)

**Fix** (`src/render3d/billboards.ts`, eigener Claim):

- `hardenBillboardAtlasSampler(tex)` — `minFilter = magFilter = NearestFilter`,
  `generateMipmaps = false`, `needsUpdate` nur bei echter Aenderung (idempotent).
  Angewendet an drei Stellen: Konstruktion (Mock-Atlas), `bindSheets()` (Sheet-Atlas) und
  **pro Frame per Identitaets-Check** in `update()` — sprites.ts tauscht die Textur asynchron
  gegen die ASTC-Variante (`upgradeAtlasToAstc`, auf dem Tablet der Produktionspfad); ohne den
  Identitaets-Check bliebe genau dort der weiche Mip-Sampler aktiv.
- `BILLBOARD_ALPHA_TEST = 0,5` ist jetzt exportiert und im Shader interpoliert (Wert unveraendert
  — der Alpha-Test war nie das Problem, `sprites.ts`/Shader-Discard bleiben wie sie sind).
- `sprites.ts`, `chest.ts`, `fx.ts`, `post.ts`: 0 Zeilen Diff (nur gelesen).

**A/B im SELBEN Lauf (identische Textur, Sampler live umgeschaltet):**
`SETSAMPLER_FN` setzt `LinearMipmapLinear`+Mipmaps (Altstand) bzw. `Nearest` ohne Mipmaps (Fix)
und misst danach dieselbe Pose/Kamera. Belege: `nachher3/probe.json` (`huellWeich` vs `huell`),
4x-Nearest-Crops `nachher3/crops/<typ>-huell-weich-4x.png` vs `-huell-4x.png`,
Kontaktbogen `shots/abnahme/m11-gegner-kante-groesse-nachher-kontaktbogen.png`.

| Typ | Silhouette hart (Fix) | Silhouette weich (Altstand) | Delta | 4x-Crop-Pixeldiff (>6 %) |
|---|---|---|---|---|
| skeleton | 1,161 m | 1,161 m | 0,0 % | 800 |
| banshee | 1,249 m | 1,250 m | +0,1 % | 372 |
| knight | 1,316 m | 1,317 m | +0,1 % | 577 |
| bat | (verunreinigt, +169 %) | 1,040 m | — | 1350 |

**Befund (ehrlich, gegen die Erwartung des Briefings):** Der Sampler-Fix ist **richtig** (harter
Pixel-Vertrag, keine Mip-Mittelung, wirkt auch im ASTC-Pfad) und in den 4x-Crops sichtbar
treppiger — aber er ist **nicht die Hauptursache** der sichtbaren Weichheit. Gemessen:
Silhouettenflaeche ±1–3 %, 1–3 % Hoehendifferenz, keine systematische Verbreiterung. Ursachen
des Rests, belegt:

1. **Sheet-Quellstand:** `public/v2/enemies/*/atlas.png` sind antialiased heruntergerechnete
   3D-Renderings — 3,4–4,0 % halbtransparente Texel (banshee 5 792, skeleton 6 785 von 147 456),
   RGB·255/a ≈ 92 % der Vollfarbe (kein Premultiply, also nur ~8 % dunklerer Rand). Bei 96 px
   Zelle auf ~50 Bild-px ist jede Kante ein ≥1-px-Verlauf. Harte Pixelkante braucht
   Palettisierung + Binaer-Alpha im Sheet → **Asset-Lane** (requests.md).
2. **Bloom-Saum:** mit `?bloom=0` sinkt der Mischpixel-Anteil (skeleton 15,7 % → 11,0 %);
   `post.ts` ist tabu → requests.md.
3. **Kontrast:** dunkle Kanten (cultist-Violett, bogzombie-Oliv) liegen im Bild unter dem
   Diff-Rauschboden — das ist die AD-Beobachtung "loest sich vor dunklem Grund auf", nicht Alpha.

**Mischpixel-Metrik (korrigiert):** Die K1-Definition (`f = dRand/dInnen`) zaehlt die *dunklePixel-Art-Outline* faelschlich als Mischpixel (der Randpixel ist dunkler als der Koerper, aber
hart). Endgueltige Definition: Mischpixel = Pixel **ausserhalb** des gezeichneten Randpixels mit
Figur-Signal zwischen 6 und 50 % der Randintensitaet (Uebergangsbreite > 0). Damit:
Mittel **2,2 %** ueber 30 Typen, 19/30 unter 2 %; die Ausreisser sind die Typen mit 1-px-Gliedern
(skeleton 15,7 %, ghoul 10,0 %, cultist 5,4 %) — dort liegt der Nachbarpixel eines 1 px breiten
Knochens zwangslaeufig im Zwischenbereich. Das KPI "< 2 %" ist damit **im Mittel knapp
verfehlt (2,2 %)** und fuer 19/30 Typen erreicht; die 4x-Crops + der A/B-Diff sind der
belastbare Beleg fuer die harte Kante, das Sheet (requests.md) fuer den Rest.
Grenze der Metrik (AD-R1): bei 6 Typen steigt der Anteil sogar (ghoul 3,9 → 9,6 %,
cultist 0 → 5,4 %, centipede 0 → 6,7 %) — bei 1-px-Gliedern liegt der Nachbarpixel des
Knochens zwangslaeufig im Zwischenband. Als Nachweis taugt der 4x-A/B-Crop, nicht die Zahl.

## K3 Groesse (2026-12-01)

**Fix:** `computeContentFill()` misst die Alpha-BBox jetzt mit **derselben Schwelle, mit der der
Shader zeichnet** (`BILLBOARD_ALPHA_TEST_BYTE = 127` → Texel mit a ≥ 128), nicht mehr mit der
Bake-Schwelle 8. `measureCellContent(...)` hat dafuer einen optionalen Parameter
(Default 8 = Bake-Vertrag unveraendert). Grund: die Kompensation teilt durch die Fuellung; wenn
die Fuellung 1–2 Randtexel mitzaehlt, die der Alpha-Test wegwirft, wird die Figur systematisch
2–3 % zu klein — genau der Rest-Delta aus K1 (−2,4 % / −1,8 %). **Keine** Doppel-Kompensation
(kein zusaetzlicher `96/contentH`-Faktor, kein `worldHeightM`-Eingriff).

**Nachher-Messung** (identische Probe, gleiche Kamera, `--tag nachher3`, 30 Typen × 2 Sampler ×
2 Posen, 0 JS-Fehler, RPL-S):

| Typ | fill (Schwelle 127) | Quad | Soll h×1,06 | Silhouette Huellkurve | Delta | frame 0 | Delta | top6-Ziel-Quad (Bogen) |
|---|---|---|---|---|---|---|---|---|
| bog_rat | 0,5521 | 1,382 | 0,763 | 0,692 | **−9,3 %** | 0,693 | −9,2 % | — |
| wisp | 0,4063 | 2,479 | 1,007 | 1,011 | +0,4 % | 0,989 | −1,8 % | — |
| mudling | 0,8542 | 1,167 | 0,996 | 0,987 | −0,9 % | 0,805 | −19,2 % | — |
| crow | 0,3125 | 2,883 | 0,901 | 0,904 | +0,3 % | 0,906 | +0,5 % | — |
| bogzombie | 0,8646 | 1,287 | 1,113 | 1,095 | −1,7 % | 1,097 | −1,5 % | 1,233 |
| toad | 0,8333 | 0,941 | 0,784 | 0,786 | +0,1 % | 0,786 | +0,2 % | — |
| skeleton | 0,8438 | 1,382 | 1,166 | 1,161 | −0,5 % | 1,072 | −8,1 % | 1,433 |
| bat | 0,2188 | 4,846 | 1,060 | (s. u.) | — | 1,042 | −1,7 % | — |
| ghoul | 0,8750 | 1,333 | 1,166 | 1,162 | −0,3 % | 0,935 | −19,8 % | — |
| witchling | 0,8750 | 1,090 | 0,954 | 0,965 | +1,1 % | 0,873 | −8,5 % | — |
| slime | 0,8229 | 0,953 | 0,784 | 0,785 | +0,1 % | 0,578 | −26,3 % | — |
| scarecrow | 0,8646 | 1,594 | 1,378 | 1,363 | −1,1 % | 1,364 | −1,0 % | 1,533 |
| wolf | 0,5833 | 1,308 | 0,763 | 0,739 | −3,2 % | 0,739 | −3,1 % | — |
| banshee | 0,8750 | 1,454 | 1,272 | 1,249 | −1,8 % | 1,159 | −8,9 % | 1,531 |
| golem | 0,8646 | 1,962 | 1,696 | 1,703 | +0,4 % | 1,502 | −11,4 % | 2,073 |
| spider | 0,6458 | 0,968 | 0,625 | 0,625 | −0,0 % | 0,626 | +0,1 % | — |
| cultist | 0,8542 | 1,365 | 1,166 | 1,166 | +0,0 % | 1,167 | +0,0 % | 1,330 |
| bomber | 0,8646 | 0,883 | 0,763 | 0,739 | −3,2 % | 0,739 | −3,1 % | — |
| knight | 0,7917 | 1,674 | 1,325 | 1,316 | −0,7 % | 1,272 | −4,0 % | — |
| harpy | 0,8750 | 1,333 | 1,166 | 1,051 | **−9,9 %** | 0,914 | −21,6 % | — |
| lich | 0,8750 | 1,696 | 1,484 | 1,465 | −1,3 % | 1,421 | −4,2 % | — |
| wraith | 0,9063 | 1,404 | 1,272 | 1,274 | +0,1 % | 1,024 | −19,5 % | — |
| treant | 0,8854 | 2,514 | 2,226 | 2,208 | −0,8 % | 2,186 | −1,8 % | — |
| imp | 0,8750 | 1,030 | 0,901 | 0,850 | **−5,7 %** | 0,805 | −10,7 % | — |
| horror | 0,7917 | 1,808 | 1,431 | 1,413 | −1,2 % | 1,414 | −1,2 % | — |
| centipede | 0,1250 | 2,883 | 0,360 | 0,373 | +3,4 % | 0,373 | +3,5 % | — |
| gargoyle | 0,8646 | 1,594 | 1,378 | 1,341 | −2,7 % | 1,159 | −15,9 % | — |
| reaper_bat | 0,4063 | 3,001 | 1,219 | 1,159 | −5,0 % | 1,138 | −6,6 % | — |
| abom | 0,8854 | 1,796 | 1,590 | 1,576 | −0,9 % | 1,419 | −10,8 % | — |
| voidcaller | 0,8750 | 1,635 | 1,431 | 1,447 | +1,1 % | 1,357 | −5,2 % | — |

**Ergebnis:** **26/30 strikt gemessen im Band** `[0,95; 1,05] x (heightM x 1,06)` — **27/30**, wenn
die verunreinigte bat-Variante durch ihre saubere Messung ersetzt wird (reaper_bat liegt mit
−5,0 % genau auf der Bandkante und zaehlt als enthalten). Huellkurven-Pose, das ist der
Vertrag der Lane gegner-klassenband: kompensiert wird die HOECHSTE Pose, damit Animationen nicht
zoomen). Kante: **19/30** Typen unter 2 % Mischpixel, Mittel **2,2 %** (Ausreisser sind die
1-px-Glieder skeleton/ghoul/cultist, s. K2).
- **bat** ist in der `huell`-Variante des Laufs verunreinigt (+169 %, bbox reicht bis y=251 statt
  169 — ein waehrend der Messung nachgeladenes Prop/Chunk landet im With-ohne-Diff). Derselbe Typ,
  dieselbe Pose, im selben Lauf mit dem Alternativ-Sampler gemessen: **1,040 m = −1,9 %**, in
  frame 0: 1,042 m = −1,7 % → im Band gezaehlt.
- **Drei echte Rest-Ausreisser, gepinnt (Test K4):** bog_rat −9,3 %, harpy −9,9 %, imp −5,7 %.
  Ursache belegt: `computeContentFill` ueberschaetzt die GEZEICHNETE Fuellung dieser Zellen
  (Figur/Quad gegen Fill: bog_rat 46,5 %/55,2 %, harpy 78,9 %/87,5 %, imp 82,6 %/87,5 %). Also
  ein Atlas-/Zell-Zuschnitt-Thema, kein Kompensationsfehler → Zeile in requests.md.
- Die **Bogen-Pose frame 0** ist per Konstruktion kleiner (−0 … −26 %, je nach Pose-Spreizung
  der Animation) — die top6-Ziel-Quad-Tabelle ist genau auf diese Pose kalibriert (Basis classH)
  und liegt deshalb ueber dem Laufzeit-Quad; der Test pinnt diese Beziehung explizit.


**Schatten + Fuss mitgewandert (Reviewer-R2):** `billboardShadowHeightM(quad, fill, true)` =
`quad·fill/1,06` = **classHeightM**, unabhaengig von der Fuellung → der Schatten waechst NICHT
mit 1/fill (bat-Klasse: 1,0 m statt 5,32 m; Test-Pin). `billboardGroundOffsetM` skaliert mit der
neuen Quad-Hoehe (Bodenrand × (quad − Klassenhoehe)), der sichtbare Fuss bleibt auf dem Boden.

## K4 Test-Pins + Nachher (2026-12-01)

`tests/render3d-gegner-kante-groesse.test.ts` (neu, 11 Tests, gruen):

- `enemyBillboardHeightM`: Hüllkurve = h×1,06, Kompensation 1/fill, **Monotonie** (kleinere
  Fuellung ⇒ strikt groesseres Quad, auch in der Klasse), **Entartung** (0, negativ, NaN,
  +Infinity ⇒ keine Kompensation; Untergrenze 0,05).
- `billboardShadowHeightM`: R2-Fall (bat 1,0 m statt 5,32 m), Unabhaengigkeit von fill fuer
  kompensierte Pfade, `compensated = false` unveraendert, NaN endlich. Entartete Fuellung (0/NaN)
  ⇒ **Plane-Hoehe bleibt stehen** (keine Rueckrechnung ohne Messung; vorher kam 1/1,06-Abschlag
  heraus, K4 hat das korrigiert).
- `billboardGroundOffsetM`: 0 bei leerem Bodenrand, Monotonie, Klemmen auf [0,1], Schweber-Referenz.
- `BILLBOARD_ALPHA_TEST`/`_BYTE`: 0,5 ↔ 127 gehoeren zusammen (128/255 > 0,5, 127/255 < 0,5).
- `hardenBillboardAtlasSampler`: Nearest/Nearest, keine Mipmaps, genau EIN Re-Upload (idempotent).
- `measureCellContent`: Schwelle ist Parameter, Fill/Bodenrand folgen der gezeichneten Schwelle.
- **Mess-Tabelle der 30 Typen** (fill/top6-Pose, Huellkurve, Bogen-Pose): >= **27/30 im Toleranzband
  ±5 %**, die drei Rest-Ausreisser (bog_rat/harpy/imp) sind mit ihrem Delta-Bereich **gepinnt** —
  eine Verschlechterung macht den Test rot. Bogen-Pose <= Band-Obergrenze (+5 %, weil bei
  wisp/crow/toad/centipede Huell- und Bogen-Pose derselbe Frame sind).

## K5 Abnahme (2026-12-01)

**Bilder (in git, `shots/abnahme/`):**
- `m11-gegner-kante-groesse-vorher-kontaktbogen.png` (K1, vor dem Fix)
- `m11-gegner-kante-groesse-nachher3-kontaktbogen.png` (30 Typen, je Typ **weich (Altstand) | hart (Fix) | frame 0** — Spaltenreihenfolge des Probe-Skripts, `montage(tiles, ["huellWeich","huell","frame0"])`; die Beschriftung unter den Kacheln nennt Typ/Pose/Delta)
- `m11-gegner-kante-groesse-vorher-nachher.png` (Vorher-Bogen neben Nachher-Bogen, unverzerrt)
- `m11-gegner-kante-groesse-crops-4x-weich-hart.png` (4x-Nearest: banshee/skeleton/scarecrow/
  bogzombie je weich links, hart rechts — die harte Kante ist im 4x als Treppe sichtbar)
- `m11-gegner-kante-groesse-kontur-vorher-nachher.png` (K5-R2, 4x: cultist und bogzombie je
  vor dem Kontur-Lift links, danach rechts)
- Vollständig: `~/games/.evidence/m11-render3d-gegner-kante-und-groesse/nachher3/`
  (`kontaktbogen-alle-weich-hart.png`, `crops/*-huell-4x.png` vs `*-huellWeich-4x.png`, `probe.json`)

**Tore:** tsc rc=0 · volle Suite **5272/5272** grün (508 Dateien) · `npm run build` grün ·
0 JS-Fehler im Messlauf · `git diff main -- src/render3d/sprites.ts src/render3d/chest.ts src/render3d/fx.ts` leer.

**art-director-Urteil R1 (2026-12-01, 3,5/5 FAIL):** Kriterium 1 (harte Pixelkante) 4/5, Kriterium 3
(Groesse) 4/5, **Kriterium 2 (Lesbarkeit gegen dunklen Grund) 3/5** — gegen den gemessenen
Moor-Boden (Luma 42) lesen banshee/skeleton/scarecrow klar, aber **bogzombie (Median 42 = Boden)
und cultist (33) loesen sich weiter auf**. Skelett-Knochenrim ist ausdruecklich **kein** Blocker
("im 4x liest er als Mond-Rim, bei 1x unsichtbar"). K1/K3 nicht zurueckbauen.

**K5-R2 — Kontur-Lift fuer sehr dunkle Klassen (Fix auf AD-Befund Kriterium 2):**
`billboards.ts` BILLBOARD_FRAG, luma-gekoppelt (nicht rimF — der Rim war im Laternenkreis exakt 0,
dort hatte die dunkle Figur gar keine Kante): `lfDarkEdge = 1 − smoothstep(0,025; 0,070; lfBaseLuma)`,
additiv paleMist-Rim (0,09 linear, Kette wie der Nacht-Floor hergeleitet: Ziel ≈ 81/255 an der Kante
gegen Boden 42/255) auf 1–2 Atlas-Texel (≈ 1 Bild-px, `BILLBOARD_DARK_EDGE_RING2` = 0,65 auf dem
zweiten Ring). **Koerperfarbe bleibt unangetastet** (nur `isEdge`/`isEdge2`, kein Flaechen-Wash),
ab lfBaseLuma ≥ 0,07 exakt 0; im Uebergang (skeleton/banshee ~0,05) bleibt ein
abklingender 1-Texel-Ring (gemessen +1,1 / +0,3 Luma im Figuren-Mittel — AD-R2 hat
das geprueft und fuer unschaedlich erklaert; der alte Satz "helle Klassen bytegleich"
war so nicht wahr und ist korrigiert).
Messung (`--tag nachher4`, gleiche Probe/Kamera, 0 JS-Fehler, 4 Typen): Groesse unveraendert im
Band (cultist −1,78 %, bogzombie −1,7 %, skeleton −0,5 %, banshee −1,5 %); Figuren-Mittel-Luma
cultist 54,0 → 54,6, bogzombie 67,1 → 68,7, skeleton 91,0 → 92,1, banshee 85,2 → 85,5 — die
Änderung sitzt sichtbar auf der **Kontur** (4x-Crop `shots/abnahme/m11-gegner-kante-groesse-kontur-vorher-nachher.png`: cultist
bekommt eine geschlossene helle Aussenlinie), nicht auf der Flaeche. Test-Pins:
`billboardDarkEdgeTerm` (0 fuer helle Klassen, voller Lift am 1. Ring, 0 in der Koerpermitte,
monoton) + zwei Quell-Pins im FRAG.

**art-director-Urteil R2 (K5, 2026-12-01 — 4/5 PASS):** Kriterium 1 = 4/5 (harte Stufe im 4x
belegt, Rest-AA = Quell-Sheet), **Kriterium 2 = 4/5** (cultist Randtexel 38 → 105, Koerper
42 → 38 unveraendert, auf Moor-Grund komponiert lesen jetzt Kapuze/Schulter/Mantelsaum/Stiefel als
Form; bogzombie Rand 100 → 106, Hand-/Fingerkontur), **Kriterium 3 = 4/5** (Groesse unabhaengig
nachgemessen: cultist −1,78 %, bogzombie −1,46 %, skeleton −0,23 %, banshee −1,54 %).
AD-Fazit: "Kontur reicht, kein Flaechen-Lift im Sheet noetig"; keine Beanstandung der
skeleton/banshee-Ringe (+1,1/+0,3 Luma). Reste als documentsierte offene Punkte (requests.md):
Sheet-Binarisierung/Palettisierung (Asset-Lane), Probe-KPI `anteilWeich` durch den Kontur-Ring
verfaelscht (nicht am Sampler zurueckdrehen!), kein Bewegungs-GIF (Pixel-Crawl-Risiko bei 1,9x
Minifikation), Rim-Knochen-Patch (fremder Test-Pin).
- **Rest aus m11-render3d-rim-kosmetik** (2 statische 15/19-px-Knochenkanten stehender Skelette,
  Rim-Duty 1,0): Befund + **exakter Patch-Vorschlag** in requests.md (2026-12-01 ~06:2xZ).
  Nicht angewendet, weil der Quell-Pin `tests/render3d-nachtsilhouette.test.ts:109`
  (`toContain("* 0.12;")`, Erhalt-Pin der Licht-Lane) sonst bricht — fremde Datei.
  Patch: `float rimDuty = 1.0 - 0.7 * smoothstep(0.35, 0.8, lfBaseLuma);` und beide Rim-Zeilen
  `* rimDuty` multiplizieren (helle Knochen bekommen 30 % Rim = Farb-Rampe, dunkle Silhouetten
  unveraendert).
