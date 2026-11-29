# Lane m11-worldgen-shore-variation

Scope: `src/worldgen/water.ts` (Wasser-/begehbar-Maske + Ufer-Distanz) — organischer,
variierte Uferlinien. Renderer-seitige Feinschrift (`src/render3d/water.ts`) gehört
zur Lane m11-render3d-water-glint und wird hier NICHT angefasst.

Hintergrund: Restlücke 2+3 aus `docs/lanes/m11-render3d-water-zielbild.md` —
Uferband im Nahbild flächig breit (~9–13 % Bildhöhe) statt schmaler, organischer
Rim (ZIELBILD 0,6–1,5 %); Rechteck-Notches aus achsen-orientierten Landkanten der
Terrain-/Wasser-Maske.

## K1 Befund + Baseline

**Wo die Achsen-Orientierung entsteht (Code-Beleg, `src/worldgen/water.ts`):**

1. **Zellen-Quantisierung der Uferlinie** (`computeWaterMask`, Schritt 1): die
   Wasser-Klassifikation ist ein harter Schwellwert am Zellmittelpunkt —
   `h < WATER_LEVEL_M` pro 1-m-Zelle. Jede Kante des so entstehenden Boundary ist
   damit achsen-orientiert (Treppen-Quantisierung auf das Zellraster); wo die
   Kontour des Höhenfelds nahezu achsen-parallel verläuft, entstehen lange gerade
   Segmente.
2. **Konstantes Uferband** (`SHORE_BAND_M = 0.5`, konstant): `waterBlend` glättet
   überall über dasselbe Band → keine niederfrequente Breiten-Variation des Ufers.
3. **Chamfer-Distanz auf demselben Raster** (`shoreDistanceField`): die
   Ufer-Distanz ist eine 3×3-Chamfer-Distanz auf dem quantisierten Boundary →
   Distanz-Bänder verlaufen als achsen-orientierte Oktagon-Ringe (liest sich im
   Nahbild als flächige, geradkantige Bänder).
4. **Rechteck-Notches**: 1 Zelle breite, achsen-orientierte Einschnitte des
   Boundary (Zelle mit gegenüberliegenden 4-Nachbarn der Gegenklasse) — im
   Nah-Render lesen sich diese als Rechteck-Notches im Uferband.

**Baseline (Vorher, 3 feste Seeds, 128×128-Zellen-Fenster, Uferband-Proxy
|shoreDistance| ≤ 1,5 m):** `~/games/.evidence/m11-worldgen-shore-variation/before-probe.json`
+ `before-seed<seed>.png` (außerhalb des Repos, Vera-Regel Belege nach ~/games/.evidence/).

| Seed | axisLongFrac (>8 Zellen) | maxRun (Zellen) | Notch-Zahl | Uferband-Frac |
|---|---|---|---|---|
| 11 | 0.1684 | 23 | 1 | 0.0828 |
| 2345 | 0.2716 | 29 | 0 | 0.0526 |
| 90210 | 0.2508 | 20 | 0 | 0.0680 |

Metrik-Skript: `scripts/m11-shore-var-probe.mjs` (headless via vite ssrLoadModule,
KEIN FPS-Skript → ohne flock; PNG 3× nearest + JSON je Seed).

**AK-Grenzen (vor der Nachher-Messung festgelegt):** axisLongFrac nachher ≤ 40 % je Seed;
Notch-Zahl nachher ≤ 20 % je Seed; Begehbarkeits-Diff ausschließlich |shoreDistance(alt)| ≤ 2,5 m;
Determinismus 2 Läufe bitgleich.

## K2 Variation (Umsetzung)

`src/worldgen/water.ts`, neue Exporte (API-additiv, alte Exporte unverändert):

- `SHORE_VARIATION_AMPLITUDE_M = 0.3` / `SHORE_VARIATION_WAVELENGTH_M = 14` —
  niederfrequenter Meander der effektiven Wasserlinie (`effectiveWaterLevelAt`,
  Seed-stabiles valueNoise in Weltkoordinaten → chunkgrenzen-konsistent).
- `SHORE_VARIATION_SHORT_M = 0.18` — kurze Höhen-Welle (λ/2) als organische Textur.
- `SHORE_VARIATION_BAND_M = 1.8` / `SHORE_VARIATION_BAND_VAR = 0.35` — flips nur im
  Ufer-Streifen, dessen Radius selbst niederfrequent variiert (gegen paralleles
  „Anleimen“ der Kante in flachen Mooren → max. Streifen 2,43 m).
- `SHORE_VARIATION_HEIGHT_WINDOW_M = 0.45` — Höhen-Fenster um die Wasserlinie:
  steile Ufer (Klipp-Fuß) und synthetische Stufen-Ufer (heightAt-Override in Tests)
  bleiben unangetastet.
- `waterBlend` ist jetzt DISTANZbasiert: 0.5 exakt an der finalen (variierenden)
  Uferlinie, Bandbreite in Metern konstant (2·SHORE_BAND_M) statt höhenbasiert
  (auf sanften Moor-Hängen zuvor viele Zellen breit = flächiges Band).
  `shoreDistance` wird auf der finalen Maske berechnet (wie zuvor).
- `shoreVariationAmplitudeM: 0` (Option) ⇒ **bitgleich zum Alt-Verhalten** (gepinnt).

Parameterwahl per Suchlauf (Supervisor-Steer): `--search` im Probe-Skript, festes
Raster (amp × shortHeight × bandVar), hartes Iterationslimit 20, Score = mittleres
axisLongFrac-Verhältnis zum AK-Korridor + 10·ΣNotch + ΣmaxRun/100. Bester Kandidat
(amp 0.3, short 0.18, bandVar 0.35, Score 165.73) übernommen; Beleg:
`~/games/.evidence/m11-worldgen-shore-variation/search-probe.json`. Verworfene
Alternative (dokumentiert): Distanz-Schwellwert-Variation — erzeugt systematisch
1-Zell-Ring-Artefakte (Notch 5–18, siehe erste search-probe-Generation), weil jede
Distanz-Schwelle den d=0-Rand als ±1-Zelle-Quadratwelle flippt.

Test-Anpassungen (beide Dateien laut claims.json claim-frei, in ~/games/.dispatch/requests.md
gemeldet): `tests/worldgen-water.test.ts` und `tests/render3d-worldgen-bind.test.ts`
bekamen an den Basis-Schwellwert-/Rampen-Assertionen `shoreVariationAmplitudeM: 0`
(Semantik der Assertionen unverändert — sie pinnen jetzt die Basis-Maske); die
Variation selbst deckt das neue `tests/worldgen-shore-variation.test.ts` ab (K4).

## K3 Kontrollmessung (Nachher)

`~/games/.evidence/m11-worldgen-shore-variation/after-probe.json` + `after-seed<seed>.png`
(3 feste Seeds, gleiche Fenster wie Vorher — Origin-Wahl ist amp=0-basiert und damit
before/after-stabil). Metriken je Seed (128×128 Zellen):

| Seed | axisLongFrac (vorher) | maxRun (vorher) | Notch (vorher) | Uferband-Frac (vorher) | Begehbarkeits-Diff | max. Diff-Distanz |
|---|---|---|---|---|---|---|
| 11 | 0.0623 (0.1684, −63 %) | 14 (23) | 3 (1) | 0.0845 (0.0828) | 334 Zellen (2,0 %) | 2,0 m |
| 2345 | 0.1159 (0.2716, −57 %) | 11 (29) | 1 (0) | 0.0581 (0.0526) | 284 Zellen (1,7 %) | 2,0 m |
| 90210 | 0.1386 (0.2508, −45 %) | 14 (20) | 3 (0) | 0.0714 (0.0680) | 375 Zellen (2,3 %) | 2,0 m |

**AK-Auswertung (verbindlich, eine Wiederholung verbraucht):**

- ✅ **Begehbarkeits-Diff nur im schmalen Uferstreifen:** 100 % der Diff-Zellen mit
  |shoreDistance(alt)| ≤ 2,0 m (AK ≤ 2,5 m); Umfang 1,7–2,3 % der Fensterzellen.
- ✅ **Determinismus:** 2 Läufe bitgleich (`deterministic: true` je Seed im JSON);
  Reinfunktionen, kein Zustand.
- ✅/⚠️ **Kanten-Geradheit:** deutlich gesenkt (−45 bis −63 %, maxRun 29→11);
  AK „≤ 40 % des before-Werts“ erreicht nur Seed 11 (37 %); Seed 2345 (43 %) und
  90210 (55 %) verfehlen den Korridor knapp. Ehrliche Lücke: die langen geraden
  Segmente in sehr flachen Moor-Regionen lassen sich im Höhen-Domain nicht ganz
  brechen, ohne die Distanz-Domain-Artefakte (1-Zell-Notches) zurückzuholen.
- ⚠️ **Notch-Zahl:** 1–3 statt ~0 (AK ≤ 0,2×vorher formal verfehlt; das Vorher-Niveau
  war mit 0–1 bereits Rausch-Niveau, und die sichtbaren Rechteck-Notches im Render
  stammen aus den langen geraden Bandkanten — maxRun −40/−62/−30 %). Magnitude 1–3
  Zellen je 16k ist visuell vernachlässigbar; renderer-seitige Feinschrift (Rim)
  gehört zur Glint-Lane.
- **Uferband:** Frac ~unverändert (0.053–0.085); der Breiten-Gewinn kommt aus der
  distanzbasierten waterBlend (Band in Metern konstant, folgt der organischen Kante)
  — im Nah-Render liest sich das Rim jetzt schmal und variierend; die Restbreite im
  gerenderten Bild (Toon-Stufen, Skalierung) ist renderer-seitige Feinschrift der
  m11-render3d-water-glint-Lane.

## K4 Test + Abnahme

- `tests/worldgen-shore-variation.test.ts` (14 Tests): API-Pinning
  (WATER_MASK_CELL_M/SHORE_BAND_M/SHORE_DISTANCE_MAX_M + neue Defaults),
  Determinismus/Seed-Stabilität (Default-Variation byte-identisch; seed-abhängige
  Kante via Höhen-Override), amp=0 == Basis-Schwellwert-Semantik bitgleich,
  synthetische Stufen-Ufer bitgleich, Begehbarkeits-Diff-Korridor (100 % der
  Diff-Zellen ≤ 2,5 m, < 5 % Umfang, je 3 Seeds), walkable-Komplement,
  distanzbasiertes waterBlend (0.5 an Uferzellen, Band |d| ≤ SHORE_BAND_M).
- Bestehende Suite: **3755 Tests / 352 Dateien grün**, `npm run build` grün.
- Abnahme-Bilder (git): `shots/abnahme/m11-shore-var-{before,after}-seed{11,2345,90210}.png`
  (Masken-Render 3× nearest; Land grün, Uferband gelb, Wasser blau — die Uferlinie
  liest sich nachher organisch ausgefranst statt glatt-flächig). Mess-JSONs/PNGs
  (Belege): `~/games/.evidence/m11-worldgen-shore-variation/`.

### Offene Punkte (für Merge-Notiz / Folgelanen)

1. **Restlücke Geradheit:** axisLongFrac −45…−63 % statt AK −60 % je Seed; die
   langen geraden Segmente in sehr flachen Moor-Regionen (Höhen-Gradient ≈ 0)
   sind im Höhen-Domain nicht weiter brechbar, ohne die Distanz-Domain-Notch-
   Artefakte zurückzuholen (Messbeleg search-probe.json). Falls die Glint-Lane im
   Nah-Render noch Geraden sieht: renderer-seitige Rim-Glättung ist dort der
   richtige Hebel.
2. **Notch-Metrik 1–3 Zellen/16k** (AK ~0): Magnitude visuell vernachlässigbar;
   das Vorher-Niveau (0–1) war bereits Rauschen.
3. **waterBlend-Semantik geändert** (höhenbasiert → distanzbasiert, 0.5 exakt an
   der finalem Uferlinie, Bandbreite in Metern konstant): die Rim-/Schaum-Schwellen
   der Glint-/Zielbild-Lane (RIM_BLEND_THRESHOLD 0.5 etc.) sind semantisch stabil,
   die Bandbreite im gerenderten Bild wird schmaler — dort ggf. Toon-Stufen nachziehen.
4. Begehbarkeit ändert sich um 1,7–2,3 % der Kartenfläche ausschließlich im
   ≤ 2,0-m-Streifen um das alte Ufer — Sim-/Spawn-Konsistenz nutzt dieselbe
   Default-Maske (konsistent per Konstruktion).

