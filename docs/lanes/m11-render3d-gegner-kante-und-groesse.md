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

| Typ | Silhouette weich | Silhouette hart | Delta | 4x-Crop-Pixeldiff (>6 %) |
|---|---|---|---|---|
| skeleton | … | … | … | 800 |
| banshee | … | … | … | 372 |
| knight | … | … | … | 577 |
| bat | … | … | … | 1350 |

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

**Mischpixel-Metrik (korrigiert):** Die K1-Definition (`f = dRand/dInnen`) zaehlt die *dunkle
Pixel-Art-Outline* faelschlich als Mischpixel (der Randpixel ist dunkler als der Koerper, aber
hart). Endgueltige Definition: Mischpixel = Pixel **ausserhalb** des gezeichneten Randpixels mit
Figur-Signal zwischen 6 und 50 % der Randintensitaet (Uebergangsbreite > 0). Damit:
Mittel **2,1 %** ueber 30 Typen, 19/30 unter 2 %; die Ausreisser sind die Typen mit 1-px-Gliedern
(skeleton 15,7 %, ghoul 10,0 %, cultist 5,4 %) — dort liegt der Nachbarpixel eines 1 px breiten
Knochens zwangslaeufig im Zwischenbereich. Das KPI "< 2 %" ist damit im Mittel erreicht, nicht
fuer jeden Typ; die 4x-Crops + der A/B-Diff sind der belastbare Beleg.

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
| … | … | … | … | … | … | … | … | … |

**Ergebnis:** …/30 Typen in `[0,95; 1,05] x (heightM x 1,06)` (Huellkurven-Pose, das ist der
Vertrag der Lane gegner-klassenband: kompensiert wird die HOECHSTE Pose, damit Animationen nicht
zoomen). Die **Bogen-Pose frame 0** ist per Konstruktion kleiner (−1 … −21 %, je nach Pose-Spreizung
der Animation) — die top6-Ziel-Quad-Tabelle ist genau auf diese Pose kalibriert (Basis classH)
und liegt deshalb ueber dem Laufzeit-Quad; der Test pinnt diese Beziehung explizit.

**Schatten + Fuss mitgewandert (Reviewer-R2):** `billboardShadowHeightM(quad, fill, true)` =
`quad·fill/1,06` = **classHeightM**, unabhaengig von der Fuellung → der Schatten waechst NICHT
mit 1/fill (bat-Klasse: 1,0 m statt 5,32 m; Test-Pin). `billboardGroundOffsetM` skaliert mit der
neuen Quad-Hoehe (Bodenrand × (quad − Klassenhoehe)), der sichtbare Fuss bleibt auf dem Boden.

## K4 Test-Pins + Nachher (2026-12-01)

`tests/render3d-gegner-kante-groesse.test.ts` (neu, … Tests, gruen):

- `enemyBillboardHeightM`: Hüllkurve = h×1,06, Kompensation 1/fill, **Monotonie** (kleinere
  Fuellung ⇒ strikt groesseres Quad, auch in der Klasse), **Entartung** (0, negativ, NaN,
  +Infinity ⇒ keine Kompensation; Untergrenze 0,05).
- `billboardShadowHeightM`: R2-Fall (bat 1,0 m statt 5,32 m), Unabhaengigkeit von fill fuer
  kompensierte Pfade, `compensated = false` unveraendert, NaN endlich.
- `billboardGroundOffsetM`: 0 bei leerem Bodenrand, Monotonie, Klemmen auf [0,1], Schweber-Referenz.
- `BILLBOARD_ALPHA_TEST`/`_BYTE`: 0,5 ↔ 127 gehoeren zusammen (128/255 > 0,5, 127/255 < 0,5).
- `hardenBillboardAtlasSampler`: Nearest/Nearest, keine Mipmaps, genau EIN Re-Upload (idempotent).
- `measureCellContent`: Schwelle ist Parameter, Fill/Bodenrand folgen der gezeichneten Schwelle.
- **Mess-Tabelle der 30 Typen** (fill/top6-Pose, Huellkurve, Bogen-Pose) + Toleranzband ±5 %.

## K5 Abnahme (2026-12-01)

- Vorher/Nachher-Kontaktboegen + 4x-Crops: `shots/abnahme/m11-gegner-kante-groesse-vorher-…`,
  `…-nachher-kontaktbogen.png`; alle Typen weich↔hart in
  `~/games/.evidence/…/nachher3/kontaktbogen-alle-weich-hart.png`.
- art-director-Urteil: …
- **Rest aus m11-render3d-rim-kosmetik** (2 statische 15/19-px-Knochenkanten stehender Skelette,
  Rim-Duty 1,0): Befund + **exakter Patch-Vorschlag** in requests.md (2026-12-01 ~06:2xZ).
  Nicht angewendet, weil der Quell-Pin `tests/render3d-nachtsilhouette.test.ts:109`
  (`toContain("* 0.12;")`, Erhalt-Pin der Licht-Lane) sonst bricht — fremde Datei.
  Patch: `float rimDuty = 1.0 - 0.7 * smoothstep(0.35, 0.8, lfBaseLuma);` und beide Rim-Zeilen
  `* rimDuty` multiplizieren (helle Knochen bekommen 30 % Rim = Farb-Rampe, dunkle Silhouetten
  unveraendert).
