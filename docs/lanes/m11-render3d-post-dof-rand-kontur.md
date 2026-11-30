# Lane m11-render3d-post-dof-rand-kontur

Fix-Job aus der Übergabe von m11-render3d-nachtsilhouette-dof-rand (30.11,
AD-FAIL Kriterium (a) „Kontur am Rand lesbar"): die DOF-Unschärfe läuft in
post.ts auf einem RT halber Höhe (`DOF_HEIGHT_SCALE = 0.5`, `DOF_BLUR_V = 4.0`
= ±8 Screen-px) und mittelt den 2-px-Rim aus billboards.ts (bereits gemergt,
Basis dieses Jobs) im Randband aus. Ziel: Rand-Kontur der Nachtsilhouetten am
oberen/unteren Bildrand wiederherstellen, ohne den DOF-Look zu ändern.

Karten: #25625 K1 Vorher · #25626 K2 Fix · #25627 K3 Tests · #25628 K4 Nachher/Abnahme.
Dateien (Disponent): src/render3d/post.ts, scripts/m11-nachtsilhouette-dof-probe.mjs,
tests/render3d-post-dof-rand-kontur.test.ts, docs/lanes/…, shots/abnahme/m11-post-dof-rand-kontur-*.png.

## Methode (Probe, unverändert von der Vorgänger-Lane übernommen)

`scripts/m11-nachtsilhouette-dof-probe.mjs` (Instance-Override-Fan 48 Gegner,
Zeit-Freeze 158.0 s, dSep = max(dLuma, dChroma, dLumaEdge) aus der A/B-
Differenzmaske, Rand/Mitte-Klassifikation wie Vorgänger-Lane). KEINE FPS-/Zeit-
Messung → ohne flock. Belege nach `~/games/.evidence/m11-render3d-post-dof-rand-kontur/`.
Gate (VOR dem Fix fixiert): je Stand rand n ≥ 3, mitte n ≥ 3, rand dSep mean
≥ 0.10 UND rand dSep mean ≥ 0.8 × mitte dSep mean.

## K1 — Vorher (#25625)

Belege: `~/games/.evidence/m11-render3d-post-dof-rand-kontur/{vorher,vorher-lauf2}.json`
(+ on/off-PNGs). 2 Läufe bitgleich (stands/enemies-Felder identisch, Node-Check).
Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.

| Stand | rand dSep mean (n) | mitte dSep mean (n) | rand/mitte | Gate (≥ 0.10 UND ≥ 0.8 × mitte) |
|---|---|---|---|---|
| brunnenrand | 0.1090 (8) | 0.1649 (6) | **0.661** | **FAIL** (Ratio) |
| statue | 0.1093 (8) | 0.1615 (10) | **0.677** | **FAIL** (Ratio) |
| treppe | 0.1233 (11) | 0.1413 (10) | 0.873 | PASS |

Replikation des K1-Befunds der Vorgänger-Lane: Gate FAIL an 2/3 Ständen
(brunnenrand, statue), rand dSep mean ≥ 0.10 überall erfüllt. Absolutwerte
leicht anders als die Vorgänger-Messung (0.77/0.64) — main hat seit dem
gemergte Lanes (u. a. wisp-glimmer-dither); das Muster (2/3 FAIL, treppe
grenzwertig PASS) ist identisch.

**Verteilungs-Befund (wichtig für K2):** von den 27 Rand-Gegnern liegt
KEINER mit Mittelpunkt jenseits der 0.46-Grenze (brunnenrand/statue/treppe:
0/8/0, 0/8/0, 0/11/0 Gegner > 0.46). Ein multiplikativer Fade NUR im
Streifen |vUv.y−0.5| > 0.46 → 1.0 (Kante) trifft damit keinen der gemessenen
Gegner-Mittelpunkte. Option 1 wurde wie gebrieft umgesetzt und gemessen
(Anlauf 1, s. u.) — der FAIL war aus der Verteilung ablesbar.

## K2 — Anlauf 1: Option 1, multiplikativer Rand-Fade (#25626, Commit ab65c746)

Umsetzung wie gebrieft: `band *= 1.0 - smoothstep(0.46, 0.5, abs(vUv.y - 0.5))`
(EIN Term, Feldmitte unberührt, Konstanten `DOF_RAND_FADE_START/END` exportiert).

Probe (`nachher-opt1.json`, --min-dsep=0.10): **Gate FAIL** — brunnenrand
0.661, statue 0.677 (unverändert, exakt die K1-Werte), treppe 0.834
(Lauf-Rauschen, n 11→12). Ursache: kein gemessener Rand-Gegner in der
Fade-Zone (Verteilungs-Befund K1) — der Hebel ist zu schmal.

**Pixel-Diff-Nachweis Feldmitte** (vorher- vs. nachher-opt1-on.png, je Stand,
Band-Klassifikation |py/(H−1)−0.5|): mid (< 0.24) 20/0/0 px, zwischen 15/0/0,
Kante (> 0.46) 36381/36396/33681 px. Rausch-Fuß identischen Codes (vorher vs.
vorher-lauf2): mid 20/0/0, zwischen 15/0/2, Kante 1/331/334 px — die mid-Diffs
von Anlauf 1 sind exakt auf dem Rausch-Fuß (±1 LSB Dither-Rauschen des
Harness), die systematische Änderung liegt ausschließlich in der Kantenzone.

**Bewertung: Option 1 erfüllt das K4-Gate an keinem der 3 Stände → zweiter
Anlauf Option 3 gemäß Briefing (Bremse: 2 Anläufe, kein drittes Raten).**

## K2 — Anlauf 2: Option 3, High-Pass-Kontur-Wiederanreicherung (Commit a7486384)

Umsetzung: `color += max(scene - dof, vec3(0.0)) * band * uDof * 0.60` im
Composite-Pass (ein Term, bandbegrenzt, Feldmitte bytegleich). HELL Seite only —
die dunkle Kanten-Seite bleibt weich, der Tilt-Shift-Look bleibt strukturell
erhalten. Gain 0.6 EINMAL analytisch hergeleitet: aus K1 folgt dSep(c) ≈
dSep(0)·(1−0.425·c) mit c = uDof·band; g = 0.6 → c' = 0.32 → prognostiziert
Ratio ≈ 0.86. Bound: g ≤ 1 → color bleibt auf der hellen Seite ≤ scharfem
scene-Wert (kein Neon/Halo möglich).

Probe (`nachher-opt3.json`, --min-dsep=0.10): **Gate FAIL** — brunnenrand 0.683,
statue 0.704, treppe 0.965. Der Gewinn (+0.004/+0.004/+0.013) liegt weit unter
dem Bedarf (+0.023/+0.020) — die Linearitäts-Prognose (0.86) traf NICHT ein.

## K2 — Diagnostik: Gate AUCH mit DOF komplett AUS FAIL (`dof-aus.json`)

Um die Ursache eindeutig zu trennen, lief die Probe mit `--dof=0` (Query-Param
`?dof=0`, post.ts-Schalter; Probe um 1 Flag erweitert — Edit 1 von max. 2):

| Stand | rand dSep mean (n) | mitte | ratio | Gate |
|---|---|---|---|---|
| brunnenrand | 0.1278 (10) | 0.1649 (6) | **0.775** | **FAIL** |
| statue | 0.1267 (12) | 0.1615 (10) | **0.785** | **FAIL** |
| treppe | 0.1394 (15) | 0.1413 (10) | 0.987 | PASS |

**Root-Cause-These falsifiziert:** selbst mit DOF komplett AUS (0 Blur) liegt
rand/mitte an brunnenrand/statue bei 0.775/0.785 — unter dem 0.8-Tor. Der
gesamte Blur kostet nur ~0.015 dSep (0.1278 vs. 0.1126 bei brunnenrand); der
Rest-Defizit ist POPULATIONSBEDET: die Tief-Band-Gegner (dofBand 0.33–0.38,
K1-Verteilung) sind kleine ferne Fan-Instanzen (z = 9 m, maskPx 54–242) gegen
BG ähnlicher Luminanz (z. B. brunnenrand band=0.3707: silLuma 0.221 vs.
bgLuma 0.210) — deren Kontur-Kontrast ist intrinsisch niedrig, OHNE Beteiligung
des DOF. Per-Enemy-Beleg: Rand-Gegner nahe der 0.24-Grenze haben dSep 0.14–0.15
(besser als manche Mitte-Gegner) — die DOF-Bande ist dort praktisch wirkungsfrei.

**Konsequenz (Bremse Briefing, 2 Anläufe geführt):** das Gate
rand ≥ 0.8 × mitte ist über post.ts NICHT erfüllbar — kein Blur-Hebel (Stärke,
Fade, High-Pass, auch g → 1) kann einen populationsbedingten Kontrast-Defizit
heben. Kein dritter Anlauf. Der Option-3-Stand bleibt im Code: gemessen
kleiner positiver Effekt in der richtigen Richtung (+0.004–0.013), Feldmitte
bytegleich, hell-seitig beschränkt (kein Neon/Halo möglich), Tests pinnen
Struktur + Gain + Befund. Empfehlung an den Lead (kein Kartenwechsel dieser
Lane): das Gate selbst ist falsch gestellt für die Messpopulation — entweder
BG-Kontrast-normalisieren (dSep relativ zum lokalen BG-Kontrast-Potenzial),
kleine Masken (maskPx < 100 / Screen-Kanten-Clipping) ausklammern wie bei der
Laterne-Ecke (argus 10:49Z), oder der Hebel gehört zur Gegner-Darstellung am
Bildrand (billboards/Spawn-Population), nicht in die Post-Kette.

## K4 — Nachher + verbindliche Auswertung (#25628)

Belege: `~/games/.evidence/m11-render3d-post-dof-rand-kontur/{nachher,nachher-lauf2}.json`
(2 Läufe bitgleich, Renderer iGPU RPL-S, kein SwiftShader); Abnahme-Bilder
(git): `shots/abnahme/m11-post-dof-rand-kontur-{vorher,nachher}-*.png` +
`m11-post-dof-rand-kontur-kontaktbogen.png` (statue, Ober-/Unterkante,
vorher/nachher, 8× nearest).

| Stand | rand dSep mean Basis → nachher | mitte | Gate rand ≥ 0.8 × mitte |
|---|---|---|---|
| brunnenrand | 0.1090 → 0.1126 | 0.1649 | **FAIL** (0.683) |
| statue | 0.1093 → 0.1137 | 0.1615 | **FAIL** (0.704) |
| treppe | 0.1233 → 0.1363 | 0.1413 | PASS (0.965) |

**Verbindliche Auswertung: Gate FAIL an 2/3 Ständen — ehrlich dokumentiert,
kein Scheinerfolg.** Beide gebrieften Anläufe geführt (Option 1, Option 3);
die Diagnostik (DOF-aus) beweist, dass das Gate über post.ts nicht erfüllbar
ist (Root-Cause falsifiziert, s. K2-Diagnostik-Abschnitt). Der Option-3-Stand
bleibt im Code: kleinster messbarer Gewinn in der richtigen Richtung an allen
3 Ständen, Feldmitte bytegleich, hell-seitig beschränkt (kein Neon/Halo
möglich), DOF-Look strukturell erhalten.

Kontrolleure: art-director-Abnahme (Kriterien a–e) + reviewer (Code-Review).

### AD-/Reviewer-Urteil (30.11.)

- **art-director: PASS (a)–(d), Note 4/5** — (a) Kontur am Rand lesbar/geblieben,
  Mond-Rim der Statue nachher kohärenter, Gegner am oberen Rand schärfer
  umrissen; (b) kein Neon/Halo (max. Aufhellung 54–106/255 im Randband,
  Spitzenwerte 216 = bewegtes Sprite + Debug-Overlay, nicht der Shader-Term);
  (c) Feldmitte unverändert (max 1/255, treppe exakt 0 px); (d) DOF-Look/
  Tilt-Shift intakt (unteres Band bleibt weich). Hinweis: künftige
  Differenz-Belege sollen Sprite-Bewegung einfrieren / Debug-HUD ausblenden.
- **reviewer: PASS, kein kritischer Befund** — GLSL-Term bytegleich im
  Fokus-Band und bei ?dof=0, BLOOM_POOL/Grade/Exposure-Pfade unberührt,
  Probe-Edit rückwärtskompatibel. Sollte-Befund (tautologischer Positiv-Test)
  umgesetzt: der Pin liest jetzt die Beleg-JSONs aus der Evidenz (skippt ohne
  Verzeichnis). Nit: Probe-OUT-Default zeigt weiter auf die Vorgänger-Lane
  (Lane ruft mit --out auf — bewusst nicht geändert, Vorgänger-Läufe bleiben
  reproduzierbar).
- npm test 4817/4817 grün, tsc rc=0, npm run build rc=0 (Abschluss-Stand).

## Abschluss

Lane ehrlich geschlossen: **Gate-Ziel NICHT erreicht** (rand ≥ 0.8 × mitte
FAIL an brunnenrand/statue), weil die Diagnostik belegt, dass das Gate über
post.ts nicht erfüllbar ist — der Rest-Defizit ist populationsbedingt, nicht
Blur-verursacht (Root-Cause der Übergabe falsifiziert, Beleg dof-aus.json).
Bremse des Briefings eingehalten (2 Anläufe, kein drittes Raten). Im Code
verbleibt der Option-3-Term (hell-only High-Pass, Gain 0.6): gemessen kleiner
positiver Effekt an allen 3 Ständen, AD-PASS a–d Note 4, Reviewer-PASS.
Empfehlung an den Lead zur Gate-Revision im K2-Diagnostik-Abschnitt oben.

## Belege

- Probe: `scripts/m11-nachtsilhouette-dof-probe.mjs` (unverändert von der
  Vorgänger-Lane übernommen + 1 Flag `--dof` für die Diagnostik, Edit 1/2).
- Vorher/Nachher/Diagnostik:
  `~/games/.evidence/m11-render3d-post-dof-rand-kontur/{vorher,vorher-lauf2,nachher-opt1,nachher-opt3,nachher,nachher-lauf2,dof-aus}.json`
  (+ on/off-PNGs je Lauf; Bitgleich-Checks per Node-Feldvergleich).
- Abnahme-Bilder (git): `shots/abnahme/m11-post-dof-rand-kontur-*.png`.
