# Lane m11-scenes-titel-charselect-v2

Grafik-Todo 3.8: Titelbild / Charakterwahl im v2-Look (noch v1) — Ziel: dieselbe
Bildsprache wie die Run-Szene v2 (dunkler Moor-Grund, warme Laterne, kuehl-blauer
Mond, Nebel in Senken; ZIELBILD 09:45Z). Spiellogik/Flows unveraendert, nur Darstellung.

Karten: K1 #25512 Ist-Shots+Metrik · K2 #25513 Titel v2 · K3 #25514 CharSelect v2 ·
K4 #25515 Tests+Probe-Nachher · K5 #25516 Abnahme AD + Lane-Doku.

## K1 — Ist-Shots + Bildmetrik (Vorher-Baseline)

Probe: `scripts/m11-titel-v2-probe.mjs` (echter Game-Entry `dist/index.html`,
Phaser-Boot → Title, Enter → CharSelect; Shots 960x540 + 1280x720; Metrik
Luma-Mittel/Quantile + warm/kuehl-Verteilung (R>B); ZIELBILD-Referenzscan;
Renderer-String im JSON).

- Belege: `~/games/.evidence/m11-scenes-titel-charselect-v2/` (ist-metrics-before.json
  + 4 Vorher-Shots), Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
  → gueltig (kein SwiftShader).
- ZIELBILD-Referenz (1024x1024): Luma-Mittel 25.6 %, warm-Anteil 33.8 %,
  warmMeanRGB [75,62,44], coolMeanRGB [51,69,78].
- Ist Title (1280x720): Luma 10.6 %, warm-Anteil 5.2 %, coolMeanRGB [17,23,29] —
  fast alles kuehl-dunkel, kaum warmes Licht, kein blauer Mond (gelb-oranger
  Pixelmond statt kuehl), kein Nebel.
- Ist CharSelect (1280x720): Luma 11.6 %, warm-Anteil 4.8 % — flache Vignette,
  kein Moor, keine Bild-Tiefe.
- Befund: beide Szenen sind deutlich dunkler und kuehler-arm als ZIELBILD;
  Abstand warm-Anteil ~5 % vs ~34 %, Luma ~11 % vs ~26 %. Das ist die
  Ziel-Luecke fuer K2/K3 (Nacht-Look mit warmer Laterne + kuehlem Mond hebt
  Luma-Mittel und warm-Anteil gegen die ZIELBILD-Baender).

## K4 — Tests + Probe-Nachher

- `tests/scenes-titel-v2.test.ts` (14 Tests): moorNightLayout-Anker (ganzzahlig,
  Mond im Himmel, Pool im Boden, Pool <= 30 % View — K2-Befund Riesen-Kreis),
  Ramp-Pins (nur Palette, kuehl B>R fuer Himmel/Mond-Halo, warm R>B fuer Pool/
  Laternen, Luminanz-Ordnung, Text-Kontrast-Pins), Draw-Pfad (crisp ganzzahlig,
  nur Paletten-Hex, deterministisch ueber MOOR_NIGHT_SEED, warm/kuehl-Verteilung
  cool>warm wie ZIELBILD ~2:1). Voll-`npm test` rc=0 (4783 Tests).
- Probe-Nachher (`--label after`, iGPU Intel RPL-S, kein SwiftShader):
  Title luma 13.2 % (Vorher 10.6), CharSelect 13.4 % (Vorher 11.6). Warm-Anteil
  steigt sichtbar (K2-Zwischenlauf 15.5 % Luma; Nachter-Laufen siehe
  ist-metrics-after.json). Hinweis: ein Nachher-Lauf raced mit dem vite-Build
  und zeigte den alten Stand — wiederholt (after2) und betraegt jetzt konsistent.

## K3 — CharSelect v2 (Ergaenzung, s. Commit 3dcfcfc/51a93f9)

- Gleicher Moor-Grund (ensureMoorNightBackdrop aus Title.ts), Kontrast-Lasur
  (ink 0.42) hinter dem Panel-Band, warme/kuehle Glows wie Title. Portraets
  (hero-portraits PASS 5/5), Panels, Statistik-Texte unveraendert.
- Fremd-Datei: tests/menu-bg-crisp.test.ts (statischer Quellcheck an v2-Spec
  angepasst, Anfrage in ~/games/.dispatch/requests.md — siehe Offene Punkte).

## K5 — Abnahme

### AD-Runde 1: FAIL (Kriterium 1 Note 2,5; K2 4,5 / K3 4 / K4 4,5 — alle PASS)

Befund: Lesbarkeit, Palette-Treue, Kohärenz Title<->CharSelect und der kuehle
Mond sind sauber; aber Kriterium 1 („dieselbe Welt wie ZIELBILD", Laien-Regel)
scheitert am Boden: flaeche dunkelgruene Rausch-Flaeche statt torfigem Moor,
Nebel nicht lesbar, Pool ohne Emittenten, Totholz zu duenn. Korrekturen 1-4
(AD-Liste) umgesetzt in f46286a8:

1. Boden: 14 Torf-Flecken (emberShadow/nightMid, flache Ellipsen), ~45
   Grasbueschel/Steine, 3 Pfuetzen (nightDeep + fogBlue-Kante), Rauschen.
2. Nebel: 4 Baender gesammelt unter der Kante, Alpha 0.38 gestaffelt, 2-px-Dither.
3. Pool: Laternen-Pfosten am Zentrum (nightSlate + amber/lanternWhite-Kern),
   Pool-Alpha 0.20/0.22/0.26.
4. Totholz: 4-6 krumme Silhouetten, 3-px-Stamm mit Knick, Hoehen 10-17 % H.

Test-Anpassung: Draw-Pfad-Toleranz rechte/untere Kante auf +96 px (Torf-/Pfuetzen-
Ellipsen laufen absichtlich ue die Bildkante, Canvas clippt). 14 Tests gruen,
Full-Test rc=0, Build rc=0. Nachher-R2-Shots: shots/abnahme/m11-titel-v2-nachher-r2-*.

### AD-Runde 2: PASS (alle Kriterien >= 4)

| Kriterium | R1 | R2 |
|---|---|---|
| 1 Gleiche Welt wie ZIELBILD (Laien-Regel) | 2,5 | **4** |
| 2 Lesbarkeit Text/Panels | 4,5 | 4,5 |
| 3 Keine Klischee-Fails | 4 | 4 |
| 4 Kohärenz Title <-> CharSelect | 4,5 | 4,5 |

AD: „Moor-Elemente stimmen mit ZIELBILD/REF-titel ueberein — ein Laie wuerde das
jetzt derselben Welt wie die Run-Szene zuordnen." Optionale Nachbesserungen (keine
Abnahme-Huerde) umgesetzt im Final-Commit: Pfosten endet vor der Steuerungs-Zeile,
Nebel-Dither-Kante nur 1 px unten (keine Strichellinie), Pfuetzen mit mist-Reflexen.
Final-Shots: shots/abnahme/m11-titel-v2-abnahme-{title,charselect}-1280x720.png.

## Bilanz

- Deliverables: src/scenes/Title.ts (v2-Moor-Grund: moorNightLayout/moorNightRamp/
  drawMoorNightBackdrop/ensureMoorNightBackdrop + Szenen-Wiring), src/scenes/
  CharSelect.ts (gleicher Grund + Kontrast-Lasur), scripts/m11-titel-v2-probe.mjs,
  tests/scenes-titel-v2.test.ts (14 Pins), shots/abnahme/m11-titel-v2-*.png
  (Vorher/Nachher/R2/Abnahme), Lane-Doku.
- Metrik (Probe, iGPU Intel RPL-S): Title Luma 10,6 -> 13,2 %, CharSelect 11,6 ->
  13,4 %, warm/kuehl-Struktur im Draw-Pfad gepinnt (cool>warm ~2:1 wie ZIELBILD).
- Abnahme: art-director PASS (R2, alle Kriterien >= 4/5, Laien-Regel erfuellt).
- Tests: Full-Suite rc=0 (4783 Tests), Build rc=0, kein JS-Fehler im Probe-Lauf.
- Grafik-Todo 3.8 erledigt (Vault aktualisiert).


## Offene Punkte / Meldepflichten

- Fremd-Datei-Anpassung (begruendet): `tests/menu-bg-crisp.test.ts` — der statische
  Quell-Check "CharSelect nutzt addVignetteBg" pinnte die v1-Darstellung, die diese
  Lane laut Auftrag ersetzt (v2-Moor-Grund statt flacher Vignette). CharSelect wurde
  aus der SCENES-Liste entfernt (Results/Credits unveraendert), Begründung im Test-
  Kommentar. Bedarf ist in `~/games/.dispatch/requests.md` gemeldet. Der Test prüft
  nur Quelletext, kein Verhalten — das Verhalten (crispe Vignette) bleibt für
  Results/Credits von vignette-bg.ts abgedeckt (unveraendert, keine Edits dort).
