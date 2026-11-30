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

## Offene Punkte / Meldepflichten

- Fremd-Datei-Anpassung (begruendet): `tests/menu-bg-crisp.test.ts` — der statische
  Quell-Check "CharSelect nutzt addVignetteBg" pinnte die v1-Darstellung, die diese
  Lane laut Auftrag ersetzt (v2-Moor-Grund statt flacher Vignette). CharSelect wurde
  aus der SCENES-Liste entfernt (Results/Credits unveraendert), Begründung im Test-
  Kommentar. Bedarf ist in `~/games/.dispatch/requests.md` gemeldet. Der Test prüft
  nur Quelletext, kein Verhalten — das Verhalten (crispe Vignette) bleibt für
  Results/Credits von vignette-bg.ts abgedeckt (unveraendert, keine Edits dort).
