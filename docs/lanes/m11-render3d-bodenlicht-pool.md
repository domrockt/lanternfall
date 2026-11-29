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

## K2 Kern-Fix — (offen)

## K3 Test — (offen)

## K4 Nachher + Abnahme — (offen)
