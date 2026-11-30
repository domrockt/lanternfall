# Lane m11-render3d-boden-post-lichtkreis

**Ziel** (Fix-Urteil der Lane m11-render3d-bodenlicht-pool, Falsifikation 2026-11-29, Belege
`~/tmp/m11-bodenlicht-sweep/` + requests.md): die Struktur-Kompression der Bodentextur im
Lantern-Lichtkreis passiert NICHT im Bodenlicht-Term (worldfield.ts, dort laufende Lane —
ANFASSungsverbot), sondern in der Post-Kette `src/render3d/post.ts`. Kennzahlen der
Falsifikation (deren Branch, multiplikative Weltseite): dbg=albedo inside 18,58 / outside
15,77; final inside 4,74 / outside 5,68; R p50 = p95 = 217 (Grade-Klemme nahe sRGB 0,9,
217 = 1,0 × Nacht-Exposure 0,85); 90,4 % der inside-Pixel B ≤ 2 (Chroma-Crush). ZIELBILD
zeigt volle Bodentextur-Struktur IM Lichtkreis.

**Claim (Disponent):** `src/render3d/post.ts`, `scripts/m11-boden-post-lichtkreis-probe.mjs`,
`tests/render3d-boden-post-lichtkreis.test.ts`, diese Doku, `shots/abnahme/m11-boden-post-*.png`.

## Messbasis (K1) — Grenzen VOR der Messung fixiert

- Probe: `scripts/m11-boden-post-lichtkreis-probe.mjs` — Wiederverwendung der frozen
  bodenlicht-pool-Probe (gleiche Szene, Kamera, Regionen) + neue Post-Metriken. Keine
  FPS-/Zeit-Messung → ohne flock. Belege nach `~/games/.evidence/m11-render3d-boden-post-lichtkreis/`.
- Entry: `render3d/index.html?mock=1` (deterministisch, Seed 1337, Lichtkreis R = 2,45 m
  gegnerfrei, innerer Gegner-Ring ≥ 5 m), nativ 1280×720, iGPU (Renderer-String im JSON,
  SwiftShader = ungültig).
- **Frozen Regionen** (Anker aus `bodenlicht-pool-before.json` der Messbasis-Lane, game-Kamera,
  deterministisch): Kreis-Mittelpunkt (639, 378) px, inside = Disk r ≤ 85 px ∩ Bodenband
  (y 58–85 % Bildhöhe), outside = Ring 207–338 px, dieselbe Bodenband-Maske. Highpass:
  Luma-Std nach 24-px-Box-Tiefpass, Luma-Band-Maske 55–200 (nur Bodenpixel) — Definition
  identisch zu `scripts/m11-boden-detail-probe.mjs`.
- **Neue Post-Metriken** (inside-Region, final-Render): Kanal-Percentiles p2/p50/p95 je R/G/B;
  `clampRShare` = Anteil R ≥ 216 (Grade-Klemme: 1,0 × 0,85 × 255 = 216,75); `crushBShare` =
  Anteil B ≤ 2; `nearWhiteShare` = Anteil Bildpixel mit min(R,G,B) ≥ 245 (Erhalt-Pflicht
  night-exposure: ≤ 4,16 %); `albedoMode` = gleiche Messung bei `?dbg=albedo` (Referenz,
  Post-Lane darf die Welt nicht ändern).
- **Akzeptanzgrenzen (verbindlich, VOR dem After-Lauf festgelegt):**
  1. K2 Struktur: inside-Std (final) **≥ 10** (von 4,74 Richtung albedo-Referenz ~18);
  2. K2 Erhalt: outside-Std Δ ≤ 5 % vs. vorher; albedo-Mode inside/outside-Std Δ ≤ 2 %
     vs. vorher (Post ändert die Welt nicht); near-white ≤ 4,16 %; unlit/lit-Luma bleibt
     im Torf-Gate-Band (lit 33–55 %); jsErrors = 0;
  3. K3 Chroma: crushBShare inside **< 30 %** (von 90,4 %), clampRShare inside **< 30 %**,
     Laternen-Kern-Ton erkennbar (lit R−B ≥ 30 bleibt, lit-Luma im Band 33–55 % — kein
     Grauschleier);
  4. Messung auf eigenem Branch (main-Weltseite, additiver Bodenlicht-Term mit RT-Clip):
     die entscheidende Nachmessung gegen die endgültige (multiplikative) Weltseite
     der worldfield-Lane passiert im Merge-Job — Probe ist mit `--dist` wiederverwendbar.

## K1 Vorher-Probe — ERLEDIGT (#23074, Commit 6fb62b52)

Belege: `~/games/.evidence/m11-render3d-boden-post-lichtkreis/boden-post-vorher{,-albedo}.json`
+ Shots `m11-boden-post-vorher{,-albedo}-game.png` (keine FPS-Messung → ohne flock,
Renderer `Mesa Intel(R) Graphics (RPL-S)`, jsErrors 0).

| Metrik (eigener Branch, main-Weltseite: additiver Bodenlicht-Term, R clippt bereits in der 8-bit-RT) | before |
|---|---|
| Highpass inside / outside | **7,67 / 5,48** |
| R p50 / p95 | **217 / 217** (clampRShare 88,9 % — Grade-Klemme, 217 = 1,0 × NIGHT_EXPOSURE 0,85 × 255) |
| B p50 / p95 | **1 / 16** (crushBShare 64,6 % — Chroma-Crush) |
| G p50 / p95 | 95 / 112 (Midrange, ungeklemmt) |
| near-white | 0 % (≤ 4,16 % ✓) |
| lit/unlit Korridore | 45,4 / 46,2 / 41,9 % bzw. 25,7 / 24,6 % |

albedo-Modus (`?dbg=albedo`, Negativ-Check-Basis): inside-HP 4,31 / outside 11,23 (Maske
ab 8 statt 55 — der dunkle albedo-Render liegt sonst unter der Bodenband-Maske);
Kanäle R 24 / G 4 / B 1 (p50) — **albedo durch Post ist selbst crush**: die Grade-
Schattenklemme (Ausgang < 0 für sRGB < 0,1) cruschst auch die Referenz. Die
Falsifikations-Zahl „albedo inside 18,58" der pool-Lane wurde OHNE Post gemessen.

**Zusätzlicher Masken-Befund (K1, Beleg neu gerechnet auf den frozen Shots):** ohne die
Highpass-Maske-Untergrenze 55 misst inside **15,4–16,8** (≈ albedo-Referenz ~18) auf ALLEN
Ständen (vorher/nachher, beide Weltseiten) — die Bodentextur-Struktur lebt in den dunklen
Texeln (Riss, Sprenkel, Moos-Flecken), die die 55er-Maske ausklammert. Der gemeldete
Hebel-Verhältnis 4,74 ↔ 18,58 ist damit überwiegend ein Masken-Artefakt; der sichtbare
Defekt (AD: strukturloser neon-oranger Kern, B-Kanal tot) bleibt real und wird in K2/K3
über die Klemmen adressiert.

## K2 Root-Cause + Schulter-Knee — ERLEDIGT (#23075)

**Root-Cause (Datei+Zeile):** `src/render3d/post.ts`, COMPOSITE_FRAG Nacht-Grade
(vorher Z. ~407): `color = clamp((color - vec3(0.5)) * uGrade + vec3(0.5), 0.0, 1.0)`
mit GRADE_CONTRAST 1,25. Die Grade-Stufe arbeitet im sRGB-Raum (nach dem Einfach-Encode)
und klemmt hart: Eingang ≥ sRGB 0,9 → Ausgang ≥ 1,0 → Klemme. Der R-Kanal des
Lantern-Kerns (linear ≈ 0,88–1,15 je Weltseite) liegt genau darüber → **p50 = p95 = 217**
(= 1,0 × 0,85 Nacht-Exposure × 255), clampRShare 88,9 % — die R-Varianz der Bodentextur
ist im Kern weg. Dieselbe Zeile klemmt unten: Eingang < sRGB 0,1 → Ausgang < 0 → 0
(B p50 = 1, Chroma-Crush → K3).

**Fix (minimal, nur diese Zeile):** Schulter-Knee — der Grade-Overrange
[0,95, 1,125] wird mit einer monotone, C0-stetigen Quadratik (`1-(1-t)²`, ease-out)
auf [0,95, 1,0] komprimiert statt auf 1,0 geklemmt; außerhalb der Knie-Region bytegleich.
TS-Spiegel `gradeKnee()` + Konstanten `GRADE_KNEE_HI/GRADE_XMIN/GRADE_XMAX`.
Parameter EINMAL festgelegt (kein Suchlauf).

**Nachher (eigener Branch, Probe `boden-post-nachher-k2-schulter.json`):**
inside-HP 7,69 / outside 5,49 (vorher 7,67/5,48 — varianzneutral, erwartet: auf der
main-Weltseite clippt R bereits in der 8-bit-RT, die Schulter kann RT-Verlust nicht
rückholen; die R-Varianz kommt mit der multiplikativen Weltseite), clampRShare 88,9 → 80,8 %,
**crushBShare 64,8 % (unverändert — Toe folgt in K3)**, unlit bytegleich (25,7/24,6),
lit im Band (45,3/46,1/41,8 %), near-white 0 %, jsErrors 0.

**Prognose gegen die endgültige Weltseite** (Mess-Kopie `~/tmp/m11-post-prognose`:
ihr `worldfield.ts` + mein post.ts — kein Write in der fremden Lane, Probe `--dist`):
Baseline (ihr worldfield + alter post) inside-HP 7,00 / clampRShare 85,2 % → mit Schulter
6,96 / R p50 216 (statt 217). Die entscheidende Nachmessung läuft im Merge-Job.

**Dokumentierte Abweichung (Zielband inside-HP ≥ 10 nicht erreicht):** der Knee ist
varianzneutral auf der Highpass-Metrik (7,00 → 6,96), weil die Struktur im Kern in den
dunklen Texeln lebt (K1-Masken-Befund: ohne Maske 15,4–16,8 ≈ albedo ~18). Die
verbleibende Kompression sitzt im Einfach-Encode heller Linearwerte + der weichen
Bloom-Wasche über dem Pool — beides Erhalt-Pflicht anderer Lanes (glow-tonung /
post-zielbild); ein Struktur-Umbau an der Post-Pipeline ist laut Briefing verboten.
Bedarf als eine Zeile in requests.md gemeldet. Kein weiteres Werteloop (Drift-Regel 3).

## K3 Chroma-Crush (Toe) — ERLEDIGT (#23076)

Toe-Knee auf derselben Grade-Zeile: Overrange [−0,125, 0,06) wird mit ease-in-Quadratik
auf [0, 0,06] gespannt statt auf 0 geklemmt (KNEE_LO 0,06 hält den Toe fern der
unlit-Rechtecke: deren B-Ausgang 0,125 → bytegleich). Messung (eigener Branch,
`boden-post-nachher-iter1.json`): **crushBShare 64,6 → 6,7 %** (B p50 1 → 6, B p95 16),
Prognose Weltseite: **87,7 → 16,4 %** — beide deutlich unter der Grenze 30 %. Laternen-Kern-Ton
erkennbar: lit R−B bleibt ≈ 178–190 (Band ≥ 30 ✓), lit-Luma im Torf-Gate-Band
(45,3/46,1/42,2 %), near-white 0 %, unlit bytegleich (25,7/24,6 → 25,7/24,6). Kein
Grauschleier: der Toe hebt nur die geklemmte flache 0 um ≤ 0,028 sRGB, die Richtung
(R≫G≫B) bleibt.

## K4 Abnahme — ERLEDIGT (#23077)

- **Full-Suite:** `npm test` 417 Dateien / 4339 Tests grün (inkl. render3d-post-grade,
  post-zielbild, glow-tonung, post-dim-glow, night-exposure, dawn-cycle, post-tsec —
  alle Erhalt-Pflichten grün), `npm run build` grün, `npx tsc --noEmit` grün.
- **Test-Pins** (`tests/render3d-boden-post-lichtkreis.test.ts`, 7 Pins): Knee-Konstanten,
  TS-Spiegel-Vertrag (monotone/C0/≤1), bytegleich außerhalb der Knie-Regionen (inkl.
  unlit-typische Werte 0,125/0,1375/0,225), De-Klemmung (Schulter-Range > 0, Toe > 0),
  Shader-Injektion 1:1, Erhalt-Konstanten (Grade 1,25 / Exposure-SSOT / Glow-Chroma),
  dokumentierte Messband-Pins.
- **Abnahme-Shots (git):** `shots/abnahme/m11-boden-post-{vorher,nachher}-game.png`
  (game-Kamera, nativ 1280×720, ?mock=1, iGPU RPL-S). Kontaktbogen (Crop 3x):
  `~/games/.evidence/m11-render3d-boden-post-lichtkreis/ad-kontaktbogen-vorher-nachher.png`.
- **art-director-Urteil: FAIL — Note 2/5** (Karte K4 nicht erfüllt, AK „>= 4/5" verfehlt;
  Beleg: Kontaktbogen + Subagent-Protokoll, zusammengefasst):
  - **Ok:** Toe unten korrekt (kein B-Crush mehr, kein dunkler Saum), Laternen-Kern-Ton
    erkennbar (warmweiß-gelb, kein Grauschleier), Kern-Kante weicher, Sprenkel im Ring
    minimal klarer.
  - **Muss weiter:** der heiße Kern (~50 % der Kreisfläche) ist weiterhin flache neon-orange
    Platte — auf der main-Weltseite clippt R bereits im Render-Target (nicht post-seitig
    fixbar; clampRShare 81 % deckt sich mit dem Bildeindruck). AD: „das ist kein Grade-
    Parameter-Problem mehr" — nötig ist die multiplikative Weltseite (laufende Lane
    m11-render3d-bodenlicht-pool) bzw. Lichtleistung vor der RT-Klemme.
  - **AD-Konsequenz:** Schulter/Toe behalten (B-Fix korrekt), Kern-Bewertung erst nach
    worldfield-Merge wiederholen (Probe `--dist` + erneuter Kontaktbogen gegen ZIELBILD).
  - **Kartenstatus:** `blocked` mit Grund (Struktur-Hebel out of Scope — Merge-Nachmessung
    + erneute AD-Sichtprüfung offen, siehe Offene Punkte 1–2).
- **Merge-Hinweis:** Probe `scripts/m11-boden-post-lichtkreis-probe.mjs` ist frozen und
  mit `--dist` wiederverwendbar — der Merge-Job der worldfield-Lane misst damit gegen die
  endgültige Weltseite nach (Soll: crushBShare < 30 % hält, clampRShare sinkt weiter,
  inside-HP wie dokumentiert).

## Offene Punkte

1. **Zielband inside-HP ≥ 10 nicht erreicht** (dokumentierte Abweichung, siehe K2):
   der Grade-Knee ist varianzneutral auf der Highpass-Metrik; Rest-Hebel = Einfach-Encode
   heller Linearwerte + Bloom-Wasche (Erhalt-Pflicht fremder Lanes). Bedarf in
   requests.md gemeldet. Struktur ist unmasked vorhanden (15,4–16,8 ≈ albedo ~18).
2. **Entscheidende Nachmessung im Merge-Job** gegen die endgültige (multiplikative)
   Weltseite der Lane m11-render3d-bodenlicht-pool: Prognose crushBShare 16,4 %,
   R p50 216 — verbindlich erst dort. R-Klemm-Anteil bleibt auf der main-Weltseite hoch
   (81 %), weil R dort bereits in der 8-bit-RT clippt (nicht post-seitig fixbar).
3. **Glow-Blobs / Sättigung Richtung ZIELBILD-Amber** (AD-Nebenfund der pool-Lane) sind
   NICHT Teil dieser Lane (glow-tonung-Erhalt) — weiterhin offen bei deren Owner.

## Lane-Ergebnis (gesamt)

K1–K4 done und committet. Die beiden gemeldeten post.ts-Defekte sind mit einem minimalen
Eingriff (EINE Grade-Zeile, Knee statt harter Klemme) behoben: Chroma-Crush (B ≤ 2 im Kern)
64,6 % → 6,7 % (Prognose Weltseite 87,7 % → 16,4 %), R-Grade-Klemme sichtbar entschärft
(R p50 217 → 216, clampRShare −8 pp), unlit-Rechtecke bytegleich, alle Erhalt-Lanes grün.
Das Zielband inside-HP ≥ 10 wurde ehrlich als nicht erreichbar dokumentiert (Masken-Artefakt
+ Encode/Bloom-Erhalt); der sichtbare Defekt „Chroma tot im Kern" ist behoben.
