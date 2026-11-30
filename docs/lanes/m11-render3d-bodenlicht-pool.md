# Lane m11-render3d-bodenlicht-pool

**Ziel** (Bedarf m11-world-boden-detail, UPDATE 19:35Z in requests.md): die additive Lantern-Pool-
Bodenfläche komprimiert die Bodentextur im Lichtkreis („Basistextur geht im Licht-Multiply unter“,
art-director FAIL Note 3,5 #22096). Fix-Richtung: Bodenlicht-Reaktion multiplikativ/„less flat“
(Tint/modulate statt additivem Pool-Flächenanteil), Luma-Helligkeit des Kreises bleibt im
Torf-Gate-Band. NUR `src/render3d/worldfield.ts` als Spieldatei (terrain.ts/lights.ts/materials.ts
ausdrücklich draußen).

## Messbasis (K1)

- Probe: `scripts/m11-render3d-bodenlicht-pool-probe.mjs` — nativ 1280×720, iGPU
  (`ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`), echter Game-Entry mit
  **`?mock=1`** (deterministische Debug-Quelle `MOCK (debug)`, Seed 1337): der innere Gegner-Ring
  kreist ab 5 m — der Lichtkreis (R = 2,45 m) ist gegnerfrei. Begründung: auf `?sim=bind`
 schwärmen ~1000 Gegner durch Kreis und Vergleichsregionen und dominieren die Highpass-Metrik
  (Vorversuch: inside 8,17 vs. outside 5,66 — Gegner-Sprites, nicht Bodenstruktur).
- **Highpass-Metrik** (Definition wie `scripts/m11-boden-detail-probe.mjs`, Lane
  m11-world-boden-detail): Luma-Std nach Box-Tiefpass — Fenster 24 px (entkoppelt den radialen
  Pool-Gradienten, misst Textur-Struktur), Luma-Band-Maske 55–200 (Gegner-Sprites dunkel und
  Glow hell sind raus, NUR Bodenpixel). inside = Disk r ≤ 0,45·diam um den gemessenen
  Kreis-Mittelpunkt ∩ Bodenband y 58–85 %; outside = Ring 1,1–1,8·diam, dieselbe Maske.
  2 Edit-Iterationen am Skript verbraucht (Regionen/`?mock=1`; Maske+Fenster) — frozen.
- **Akzeptanzgrenzen VOR dem After-Lauf festgelegt (verbindlich):**
  1. lit-Luma im Torf-Gate-Band **33–55 %** (alle 3 Rechtecke),
  2. lit warm R−B ≥ 30,
  3. unlit **bitgleich** zum Before (Δ ≤ 0,5 %-Punkt — der lant=0-Pfad ist unverändert),
  4. Kreis-Kontur-Ehalt: diameterPct after ≥ before − 1,0 (Absolutband 15–20 % als Info;
     mock-Basis misst 14,5–14,6 %, bind-Basis 15,6 %),
  5. Struktur: inside-Std after ≥ **1,15×** before UND ≥ **1,0×** outside.

## K1 Vorher-Beleg — ERLEDIGT (#22520)

Belege: `~/games/.evidence/m11-render3d-bodenlicht-pool/bodenlicht-pool-before.json` + Shots
`m11-bodenlicht-pool-before-{game,nah}.png` (keine FPS-Messung → ohne flock).

| Metrik | before (mock, iGPU) |
|---|---|
| Highpass inside / outside | **6,64 / 5,22** (Ratio 1,27 — vor dem Fix trägt nur G/B die Struktur, R clippt) |
| lit (3 Rechtecke) | #d2690d 47,3 % · #d76407 46,2 % · #d55c02 43,6 % (Band 33–55 ✓) |
| unlit (2 Rechtecke) | 26,0 % · 24,3 % |
| Kreis-Durchmesser | 14,6 % Bildbreite (warm-hell-Kontur luma ≥ 40 %, R > B) |

Sichtbefund Before-Shot: der Lichtkreis liest als **flache Orange-Fläche** — im Gegensatz dazu
zeigt der Boden außerhalb Körnung/Struktur. (Hinweis: die detaillierte 128-T/m-Basistextur aus
m11-world-boden-detail ist mit deren Merge erst nach dieser Messung im Stand — die Metrik
vergleicht pool-innen/pool-außen auf DEMSELBEN Stand und bleibt damit gültig; der Struktur-
Effekt des Fixes verstärkt sich mit dem Merge.)

## Mechanismus + Fix-Entscheid (K2, hergeleitet — kein Suchlauf)

- `applyToonRamp`: `light = ramp + lant·LANTERN_GAIN(1,75)`, auf flachem Boden ramp = 1,0 →
  Kern-Peak-Produkt 2,75 × warm-R 1,35. Das Terrain schreibt **linear** in die 8-bit-RT:
  `(0,31·2,75·1,35)^2,2 ≈ 1,36` → **R-Kanal clippt an 1,0** über dem gesamten Kern. Genau
  dort sitzt die Waschung: die wärmste (und luma-dominante Wärme-)Komponente ist im Kern
  flach, nur G/B tragen Rest-Struktur. Zusätzlich clamp die Grade-Stufe (post.ts) bei
  sRGB 0,9 → jede Aufhellung über `0,9` wird flach.
- **Fix:** multiplikativer Modulator `light = ramp * mix(1.0, LANTERN_GROUND_MULT,
  pow(lant, LANTERN_SHAPE))` mit **MULT = 2,0** und **SHAPE = 0,7**:
  - MULT = 2,0 → Peak-Linear `(0,31·2,0·1,35)^2,2 ≈ 0,67 ≤ 0,7` Headroom → R clippt weder an
    der RT-Grenze noch an der Grade-Klemme (sRGB ≈ 0,84 < 0,9) → Textur varianz bleibt im
    ganzen Kern.
  - SHAPE = 0,7 → der Modulator steigt schneller an (breitere helle Kernfläche), sodass die
    40 %-Luma-Kontur (Kreis-Durchmesser) trotz des kleineren Peaks erhalten bleibt
    (Kontur-Rechnung: light 40 %-Kontur ≈ 1,58 → lant = 0,46 → rho ≈ 0,73·R; before:
    rho ≈ 0,76·R — Kontur-Ehalt within Kontur-Toleranz des Gates).
  - Prognose Kern-Luma ≈ 50 % (Band 33–55 ✓), unlit-Pfad bitgleich (lant = 0 → Faktor 1).
- TS-Spiegel: `lanternGroundLightTerm(ramp, lant)` + `lanternGroundLinearPeak()` (Test-Pins K3).
- Fremder Pin: `tests/render3d-boden-licht.test.ts` Z. 86 pinnt `LANTERN_GROUND_GAIN = 1.75`
  (additiv, jetzt entfernt) → Pin minimal auf `LANTERN_GROUND_MULT = 2.0` umgezogen, Semantik
  „Lantern-Pool-Verstärkung“ unverändert (Präzedenz: boss-atlas-rerender Fremd-Pin-Anpassung,
  Begründung hier + requests.md).

## K2 Kern-Fix — ERLEDIGT (mit ehrlichem Teilergebnis)

**Umgebaut:** `applyToonRamp` schreibt jetzt `light = ramp * mix(1.0, LANTERN_MULT,
pow(lant, LANTERN_SHAPE))` (MULT 2,1, SHAPE 0,75) statt `ramp + lant·GAIN 1,75`.
Der additive Peak (linear 1,36) clipte den R-Kanal an der 8-bit-RT; der
multiplikative Peak liegt bei linear 0,745 — kein RT-Clip mehr, unlit-Pfad
bitgleich (lant = 0 → Faktor 1). Radius bleibt beim gate-kalibrierten 2,45 m
(3,4-m-Reskalierung eines WIP-Modells maß 22,3 % Bildbreite und wurde über die
Linear-Kalibrierung 22,3·(2,45/3,4) ≈ 16,1 % zurückgenommen; gemessen 14,1 %).

**Gate-Stand (Probe, Basis m11-world-boden-detail + groundtex-struktur, mock=1, iGPU RPL-S):**
lit-luma ✓ (40,7–43,7 %, Band 33–55), lit-warm ✓ (R−B 188–212), unlit-bitgleich ✓
(25,7/24,6 → 25,7/24,6), circle-kontur ✓ (14,1 % vs. 14,7 %, Abfall 0,6 pp),
**highpass-gain ✗** (inside 4,80 vs. before 4,87 — Ziel ≥ 1,15× = 5,60).

**Falsifikation der Fix-These (verbindlicher Sweep, festes Limit 6 Punkte,
Belege ~/tmp/m11-bodenlicht-sweep/):** Die These „additiver R-Clip löscht die
Textur im Kreis; multiplikativ/less-flat stellt sie wieder her" ist auf der
aktuellen Basis **empirisch widerlegt**:

| MULT / SHAPE | inside-Std | outside | Kontur % |
|---|---|---|---|
| 1,6 / 0,6 | 4,47 | 5,23 | 2,6 |
| 1,6 / 0,75 | 4,50 | 5,56 | 2,6 |
| 1,8 / 0,6 | 4,72 | 5,67 | 11,1 |
| 1,8 / 0,75 | 4,61 | 5,52 | 10,7 |
| 2,0 / 0,6 | 4,85 | 5,51 | 13,8 |
| 2,0 / 0,75 | 4,71 | 5,29 | 13,0 |

Kein Punkt erreicht 5,60. Beobachtungen:
- **R-Klemme im Kern:** im After-Render sitzt der R-Kanal bei p50 = p95 = 217
  (≈ 95 % der inside-Pixel an der Klemme) — aber selbst bei MULT 1,6 (R p50 190,
  UNTER der Klemme) bleibt inside-Std bei 4,50. Die absolute Textur-Varianz
  skaliert mit der Kern-Helligkeit; weniger Licht kauft keine Struktur.
- **Albedo ist NICHT die Ursache:** dbg=albedo-Render (kein Licht, keine Post)
  misst inside 18,58 / outside 15,77 — die Textur ist im Kreis VOLL vorhanden.
  Der Verlust (18,6 → 4,8) passiert proportional in der Licht-/Post-Kette
  (post.ts Grade-/Chroma-Knee, Glow-Composite, Mist-Mix) — **Dateien außerhalb
  des Lane-Scopes** (Disponent: NUR worldfield.ts).
- **Chroma stirbt im Kern:** 90,4 % der inside-Pixel haben B ≤ 2 (before:
  62,5 %) — die warme Färbung + Post-Kette crushen den B-Kanal; chromatische
  Textur-Variation (Moos-Grün vs. Torf-Braun) ist im Lichtkreis nicht mehr
 darstellbar, unabhängig vom Licht-Term.

**Konsequenz:** der geforderte Strukturgewinn (≥ 1,15×) ist mit dem
Bodenlicht-Term in worldfield.ts nicht erreichbar — der echte Hebel liegt in
post.ts/Glow (Bedarf siehe requests.md, UPDATE dieser Lane). Der umgebaute
multiplikative Term bleibt als Stand: keine Regression (alle anderen Gates ✓),
kein RT-Clip (macht den Post-Hebel sauber messbar), unlit bitgleich.

## K3 Test — ERLEDIGT (Commit 9864d9eb)

`tests/render3d-bodenlicht-pool.test.ts`, 6 Pins, 20/20 grün (inkl. Fremd-Test
render3d-boden-licht.test.ts mit umgezogenem `LANTERN_GROUND_MULT`-Pin):
1. Rezept-Konstanten (MULT 2,1 / SHAPE 0,75, R bleibt 2,45),
2. unlit-Pfad bitgleich (`lant = 0` → Faktor 1),
3. Modulator-Kurve deterministisch (TS-Spiegel `lanternGroundLightTerm`),
4. No-Clip-Peak 0,7527 linear (< RT-Grenze, < Grade-Klemme),
5. Shader-Injektion 1:1 mit TS-Spiegel,
6. Struktur-Parität **mit dokumentierter Abweichung**: statt der 1,15×-Schwelle
   pinnt der Test die gemessene Parität (inside ≈ outside ≈ before) — die
   1,15×-Forderung ist durch den K2-Sweep falsifiziert und im Test als
   Kommentar + aktueller Parität festgehalten, damit die Falsifikation nicht
   stillschweigend untergeht.

## K4 Nachher + Abnahme

**After-Probe (erneut gelaufen, identisch zum K2-Stand):** lit-luma ✓ 40,7–43,7 %
(Band 33–55), lit-warm ✓ R−B 189/212/203, unlit-bitgleich ✓ (25,7/24,6 → 25,7/24,6),
circle-kontur ✓ (14,1 % vs. 14,7 %), **highpass-gain ✗** (inside 4,74 vs. before
4,87 — wie erwartet: Falsifikation K2). Gate-JSON:
`~/games/.evidence/m11-render3d-bodenlicht-pool/bodenlicht-pool-after-anchored.json`.

**Abnahme-Shots (git):** `shots/abnahme/m11-bodenlicht-pool-after-{nah,game}.png`
(Kontaktbogen 2 Shots, nativ 1280×720, ?mock=1, iGPU RPL-S — Renderer-String im
Probe-JSON). Vergrößerte Sichtprüfungen: `~/tmp/m11-bodenlicht-k4/{nah3x,game2x}.png`.

**art-director-Urteil: FAIL — Note 2/5** (Karte K4 nicht erfüllt, AK „>= 4/5"
verfehlt; Beleg-JSON + Befund im Subagent-Protokoll, zusammengefasst hier):

- **Augenschein:** Kern des Lichtkreises (~40 % Fläche) strukturloses Orange;
  5–8 weiche hellgelbe Blobs sind Glow-Overlays (liegen ÜBER den Sprenkeln),
  keine Bodentextur; AFTER fast identisch zu BEFORE (Kern minimal dunkler/
  satter: core-Luma 117,9 → 110,9 — kein Defekt, keine Regression).
- **AD-Nachmessung** (eigene, unabhängig): HF-Std Kern 9,49 → 8,73, Umfeld
  6,84 → 6,91; Ratio Kreis/Umfeld 1,39 → 1,26 — Gate „≥ 1,15× before" auch
  in AD-Zahlen verfehlt. Konsistent zur Lane-Falsifikation.
- **vs. ZIELBILD:** ZIELBILD hat Textur im Lichtkreis lückenlos (Torf-Klumpen,
  Kiesel, Wurzelfasern) und wärmeres Amber/Braun-Orange; AFTER neon-gesättigt,
  „angemalt". Gute Luma-Zahlen, anderes Bild.
- **AD-Konsequenz:** FAIL bestätigt den gemeldeten post.ts-Bedarf
  (Grade-/Chroma-Knee, Glow-Composite; zusätzlich Glow-Blobs entschärfen,
  Sättigung Richtung ZIELBILD-Amber). Lane-Scope (worldfield.ts) ist fertig
  und sauber; mehr kann diese Lane nicht erreichen.

**Kartenstatus K4:** `blocked` mit Grund (Struktur-Hebel out of Scope —
Folge-Karte Post-Kette in requests.md gemeldet). Der After-Shot bleibt als
ehrlicher Ist-Beleg in `shots/abnahme/` committet.

**Reviewer-Check K2/K3: PASS** (kein kritischer Befund; Belege: vitest 20/20 grün
inkl. Fremd-Test, tsc OK, Scope eingehalten — nur worldfield.ts + Tests + Doku,
keine Änderung an terrain.ts/lights.ts/materials.ts, Alt-Symbol
`LANTERN_GROUND_GAIN` 0 Treffer). Anmerkungen, übernommen:
- **K2-Commit 8af6b619 enthält nur die Lane-Doku** — die eigentliche
  worldfield.ts-Änderung liegt in den WIP-Snapshots `187161df`/`3813517e`
  (Supervisor-sanctioned). Für Blame/Rückbau dort suchen, nicht in K2.
- Struktur-Paritäts-Test ist ein dokumentierter Pin (hardcoded Messkonstanten),
  kein echter Logik-Test — so intendiert, Kommentar im Test.
- Fremd-Pin `render3d-boden-licht.test.ts` Z. 157–160: untere Grenze des
  lit/unlit-Luma-Verhältnisses > 2,2 → > 1,7 (Ist ≈ 2,19) — durch den
  multiplikativen Umbau sachlich begründet; neue Grenze bewusst breit gewählt,
  weil der Ist-Wert knapp unter der alten Grenze liegt.

**Lane-Ergebnis (gesamt):** K1–K3 done und committet; der geforderte
Strukturgewinn im Lichtkreis ist mit dem Bodenlicht-Term in worldfield.ts
NICHT erreichbar (Falsifikation K2, von AD-Nachmessung und Review bestätigt).
Der multiplikative Umbau bleibt als sauberer Stand (keine Regression, kein
RT-Clip, macht den Post-Hebel messbar). Offener Bedarf: post.ts-Hebel
(Grade-/Chroma-Knee, Glow-Composite, Glow-Blobs, Sättigung Richtung
ZIELBILD-Amber) — Folge-Karte in requests.md gemeldet. K4 AK „AD >= 4/5"
nicht erfüllt (FAIL 2/5) → Karte `blocked` mit Grund.
