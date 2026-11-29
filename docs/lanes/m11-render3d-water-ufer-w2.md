# Lane m11-render3d-water-ufer-w2 — Wasser-Nachbesserung Ufer/Mondpfad (Versuch 3)

Folgelane von m11-render3d-water-ufer-mondpfad (art-director K4: **FAIL 3.3/5**, Ziel ≥ 4).
Behebt genau die drei gemeldeten Wasser-Mängel (2) Schilf-Spiegel, (3) Mondpfad-Blob,
(4) Pilz-Gauß-Smear auf dem gemergten ufer-mondpfad-Stand. **Ausdrücklich draußen:**
Punkt 1 (breiter flächiger Ufer-Saum, Hebel terrain.ts/groundtex LANDSEITIG) — andere
Claim-Kette (boden-detail/bodenlicht-pool); `water.ts` wurde nicht in Richtung
Terrain-Textur angefasst.

## Karten

### K1 — Vorher-Beleg (#22580, tag=before, phase=night)

Messwerkzeug: `scripts/m11-water-ufer-w2-probe.mjs` (KEIN FPS-Skript → ohne flock;
Vite-Middleware + Playwright headless, `--use-angle=gles-egl`, shore/overview-Kameras,
T=7.25, Determinismus 2× frameAt bitgleich).

Before-Zahlen (`~/games/.evidence/m11-render3d-water-ufer-w2/before-probe.json`,
iGPU `Mesa Intel(R) Graphics (RPL-S)` — kein SwiftShader):
- Mondpfad: pathContrast 0.1545, **medianRunPx 34.6 / maxRunPx 157** → weicher Blob.
- Pilz-Spiegel: **capWidthPx 93.5** (Smear-Ratio 1.53), stumpDarkFrac 0, mirrorLift +0.327 aber diffus.
- Schilf: **uReeds absent** — kein Schilf-Spiegel im Wasser-Shader.
- deep meanLum 0.1046 (Band 0.08–0.115 ✓).

### K2 — Schilf-Spiegel (#22581, 88d6da31 + Fix-Runde 69096a93)

`src/render3d/water.ts`: Reed-Uniform `uReeds[16]` (x, z, Höhe, Breite) an den
Wasser-Shader — gleicher Weg wie `setMushroomLights`; intern aus `placeShoreReeds`
gefüllt (Stride-Auswahl, kein fremdes File). Spiegel-Akzente: schmale dunkle
Silhouetten-Striche (`REED_MIRROR_WIDTH_FACTOR 0.35`) + deterministische Glint-Flecken.
Fix-Runde nach Probe-Befund (Silhouette mit mossDark HELLER als Wasser, silLift
+0.073): Silhouette jetzt `uDeepCol·0.85`/night → silLift **−0.015** (dunkler unter
den Horsten ✓). Metrik: accentWidthPx median 10.5 px (schmal statt flächig).

### K3 — Mondpfad als Dash-Kette (#22582, a12bb8a4)

Zeilen-Blob ersetzt durch vertikale Kette kurzer horizontaler Dashes (2–6 px,
versetzt, mit Auslassern): `moonPathDashWeightAt` (Zell-Hash h1=Fill/Auslasser,
h2=Länge, h3=Versatz), Dash-Maske koppelt auch an den Glint-Kern. Probe:
**medianRunPx 34.6 → 1.4, maxRun 157 → 5.6, gapFrac 0.98** — gebrochene Kette.
Kontinuitäts-Pins der Vorgänger-Lane blieben grün.

### K4 — Pilz-Spiegel Kap-Ellipse + Stummel (#22583, 431c96b5)

Pilz-Spiegel = Kap-Ellipse (sicht-Richtung gestreckt 2.4×) + Stummel-Silhouette
(0.07 m) + Rest-Halo 0.02 statt Gauß-Smear. Probe: capWidthPx **93.5 → 46.8**,
mirrorLift +0.122 (≥ +0.05 Gate). `tests/render3d-water-ufer-w2.test.ts` pinnt die
drei Formen (10 Tests).

### K5 — Nachher-Beleg, Sweep-Abgleich, Abnahme (#22584)

**WIP-Übernahme:** Der Checkpoint nach Timeout (bed5fda4) enthielt den
Dash-Lokal-Gain `uDashB.w` (MOON_DASH_PARAMS.gain 2.5) gegen den Befund, dass die
Kette außerhalb des Glint-Kerns als Lückenreihe las (dashPeakContrast 0.098).
Der Probe-Edit war dabei unvollständig geblieben (`__dashDefaults[7]` undefined).
Probe-Edit-Iteration 2 (letzte, Limit 2): Defaults[7] ergänzt + Gain-Varianten in
den fest limitierten Sweep aufgenommen (13 Varianten).

**Sweep-Ergebnis (after2, festes Limit, Tabelle in after2-probe.json):**
- Gain 2.5/3.5/5/6.5 → **bitgleiche** dashPeakContrast-Metriken: die Dash-Pixel
  erreichen bereits den Mix-Cap `MOON_PATH_MIX_MAX` 0.55 — Gain ist gesättigt, 2.5 bleibt.
- Bestvariante `fC085`: **stepK 0.0085, fillCenter 0.95, fillFar 0.6** →
  dashPeakContrast **0.122 → 0.157 ≥ Gate 0.154**, Runs median 1.38 / p90 4.53 /
  max 5.59 px (2–6-px-Fenster ✓), gapFrac 0.98, dashCount 42. Übernommen nach
  `MOON_DASH_PARAMS` (Werte-Tuning per Suchlauf, nicht von Hand im Loop).

**Test-Pin-Anpassung (Form unverändert):** Der K3-Pin „Dash-Maske lateral begrenzt“
tastete einen festen Punkt bei pAlong=10 an; mit neuem stepK fällt dort ein anderes
Hash-Glied (di=58 statt 100), dessen Jitter-Offset zufällig am Testpunkt liegt.
Der Pin prüft jetzt hash-unabhängig jenseits des maximalen Jitter-Offsets
(width·jitter + dashLen/2 + soft + Puffer) — gleiche Prüfabsicht (kurzer Strich,
kein Blob), keine Formänderung.

**Nachher (after3-probe.json, `pass: true`, iGPU Mesa RPL-S, Determinismus 2× bitgleich):**
| Metrik | before | after3 | Gate |
|---|---|---|---|
| Dash-Form: medianRunPx / maxRunPx | 34.6 / 157 (Blob) | **1.38 / 5.59** | 2–6 px ✓ |
| Dash-Sichtbarkeit dashPeakContrast | — (Blob: pathContrast 0.1545) | **0.157** | ≥ 0.154 ✓ |
| gapFrac (gebrochene Kette) | 0.75 | 0.98 | ✓ |
| Schilf: silLiftMean / Accent-Breite (median) | — (uReeds absent) | −0.015 / 10.5 px | dunkler + schmal ✓ |
| Pilz: capWidthPx / mirrorLift | 93.5 / diffus | **46.8 / +0.122** | ≤ ~half, ≥ +0.05 ✓ |
| Regression: deep meanLum | 0.1046 | **0.089** | Band [0.08, 0.115] ✓ |
| Determinismus (2× bitgleich) | ✓ | ✓ | ✓ |

Hinweis zur Kontrast-Metrik: die Flächen-Metrik `pathContrast` misst Blob-Energie
und ist auf 2–6-px-Dashes blind (after3: 0.008); der formgerechte Sichtbarkeits-
Metrik ist `dashPeakContrast` (max-Korridor-Luma − Außen-Mittel je Entfernungs-Stufe),
Gate 0.154 wie im Briefing „keine Regression“ gegenüber Blob 0.1545.

**Kontaktbogen:** `shots/abnahme/m11-water-ufer-w2-kontaktbogen.png` (2884×544,
drei Panels je 2× nearest: ZIELBILD-Teich-Crop 480×270+0+660 · before-shore ·
after3-shore, Spiel-Crop 480×270+240+135) — gleiche Rekonstruktion wie K4 der
Vorgänger-Lane. Belege: `~/games/.evidence/m11-render3d-water-ufer-w2/{before,after2,after3}-probe.json`
inkl. Shots.

**Verifikation:** tsc rc=0, `tests/render3d-water-ufer-w2.test.ts` 10/10, Suite
4244 Tests rc=0, `npm run build` rc=0.

**art-director-Urteil (K5, Runde 1): Gesamtnote 4/5 — PASS** (Ziel ≥ 4/5 erreicht,
kein Muss-Manko):
- Punkt (2) Schilf-Spiegel: **Note 4 PASS** — dunkle Spiegel-Massen unter den
  Horsten, „nicht fleckig, nicht flächig“ (silLift −0.015 deckt sich).
- Punkt (3) Mondpfad: **Note 4 PASS** — „aus dem weichen Gauss-Blob … eine
  gebrochene Kette aus 8 einzelnen Licht-Dashes … Kontinuität gegeben, liest sich
  als zusammenhängende Lichtbahn, nicht als Lückenreihe“; dashPeakContrast 0.157
  über Gate.
- Punkt (4) Pilz-Spiegel: **Note 4 PASS** — „kompakte Kap-Ellipse (~47 px) mit
  dunkler Stummel-Silhouette … deutlicher Diorama-Gewinn“.
- Gesamt: dunkler Teich mit drei unterscheidbaren Spiegel-Phänomenen, keine
  Überstrahlung, Wasser-Abdunkelung im Band, keine neuen Mängel.

**Nachbessern (klein, nicht blockierend — Backlog-Bedarf):** ① oberste zwei
Mondpfad-Dashes an Crispness der unteren angleichen (Weichzeichner); ② Spiegel-
Silhouette unter dem rechten Schilf-Horst aus dem „Kasten“ eine organische
Horst-Form; ③ Kap-Ellipse-Glow-Kante um 1 Stufe härten.
**Watch-Item (nächstes Abnahme-Fenster):** harte weiße Dashes sind ein Flackern-
Kandidat bei Kamerabewegung — Determinismus beweist nur Statik; bei der nächsten
Bewegungs-Abnahme 1–2 s GIF des Mondpfads bei Fahrt beilegen.
**Beleg-Lücke (evidenztechnisch):** der Kontaktbogen-Crop (480×270+240+135)
schneidet den Pilz-Spiegel links ab — nur im Vollbild after3-shore.png sichtbar.

## Offene Punkte
- Ufer-Saum (Punkt 1 der Meldung) bleibt bei der Boden-Lane (boden-detail/
  bodenlicht-pool); bewusst nicht angefasst.
- stumpDarkFrac misst 0 im Probe (die Stummel-Silhouette liegt außerhalb der
  Probe-Zeilen); die Form ist im Unit-Test gepinnt und im Shot sichtbar.
- Drei kleine art-director-Nachbesserungen (siehe K5-Urteil ①②③) + Flacker-GIF
  als Watch-Item — als Backlog-Follow-up gemeldet, nicht Teil dieser Lane.
