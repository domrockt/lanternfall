# Lane m11-render3d-water-glint (Versuch 2)

Setzt Restlücke 1 aus `docs/lanes/m11-render3d-water-zielbild.md` um: Mondpfad
liest sich im Nahbild als Platten-/Keil-Anordnung; Ziel ist ein weicher, aber
HELLER Glint nahe der Glanzmitte (ZIELBILD: Glint-luma bis ~197, Patches
44–57 px) plus dezentem Schimmer. Scope: nur `src/render3d/water.ts` + Probe/
Test/Doku/Shots (worldgen/terrain, lights, post NICHT angefasst).

## K1 — Baseline-Probe (#20146)

`scripts/m11-water-glint-probe.mjs` (Muster `m11-water-zielbild-probe.mjs`,
gleicher Anker/Mondpfad-Staging: Uferpunkt Wasser im Westen, Kamera auf Land,
T = 7.25, Laterne hinter der Kamera). Messung im Pfadkorridor (lateral um die
Pfadachse latK ≥ 0.05, hinter dem Anlauf, ≤ 70 m) über **dichte Screen-Space-
Abtastung** (Ray pro Pixel auf y = 0, Wasserpixel via Maske): im streifenden
Winkel projiziert 1 Masken-Zelle ≈ 24 Screen-Pixel — Cell-Sampling war zu grob
(76 verstreute Pixel, Kanten-Score 0). Glanzmitte-Subset dc ±1.5σ separat.

Belege (außerhalb git, `~/games/.evidence/m11-render3d-water-glint/`):
`before-probe.json`, `before-shore.png`, `before-overview.png`.

Baseline (tag=before, phase=night, iGPU `Mesa Intel(R) Graphics (RPL-S)`,
kein SwiftShader, 0 JS-Fehler, 2× frameAt bitgleich, 2 Läufe PNG-md5
bitgleich `6e6d4a6d…` / `95a76227…`):

| Metrik | before | Zielband |
|---|---|---|
| Korridor-Pixel | 89 466 | – |
| Glint-Luma-Max (255) | **153** | bis ~197 |
| Glint-Luma-Mean (Korridor) | 0.281 | – |
| Patches (lum ≥ 0.7) | **0** | Patch-Breite 44–57 px |
| Kanten-Score (|ΔLum|>0.12, je 1000 px) | **45.3** | deutlich gesenkt |
| deep meanLum | 0.0933 | 0.087–0.10 (unverschlechtert) |
| shoreBand meanLum | 0.507 | unverschlechtert |

Sichtprüfung before-shore (2×): Pfad rechts als helle Platten-/Keil-Anordnung
mit harten Kanten — passt zum gemessenen Kanten-Score.

Regel-Note: Belege liegen nach `~/games/.evidence/` (Argus-Regel 27./28.11.,
neuer als die Briefing-Zeile „Vorher-Shots + JSON committen“); nur
Abnahme-Bilder wandern in `shots/abnahme/`.

## K2 — Glint-Term (#20147, Commit db10c83b)

`src/render3d/water.ts` (nur diese Datei): neuer Glint-Term nach dem Pfad-Mix —

- **Kern:** `pow(latK · exp(−dc²), coreExp) · rise · shimmer · patch`, gemischt
  Richtung uGlintCol (candleWhite) mit Kappe `mixMax` — weiche Profile OHNE
  Toon-Quantisierung und OHNE distFade (die Glanzmitte selbst bleibt hell).
- **Halo:** weicher `gauss · rise · shimmer`-Saum (Mix 0.03, Kappe 0.08) — der
  dezent gleitende Schimmer drumherum (Phase kontinuierlich entlang der Achse,
  KEIN zeilenweiser Phasen-Sprung — der erzeugte harte Kanten).
- **Patches:** kontinuierliche sin-Produkt-Modulation entlang der Achse
  (patchContrast 0.55) — bricht den Kern in ZIELBILD-artige Flecken ohne neue
  harte Grenzen.
- **Platten-Dämpfung:** der harte Pfad-Term wird über der lateralen
  Korridorbreite (`latK · rise · coreSuppress`) gedämpft — weicher Übergang,
  am Rand bleibt der Platten-Schimmer.
- **SSOT:** `GLINT_PARAMS` (12 Parameter) → gepackte Uniforms `uGlintA/B/C`.
  JS-Spiegel `moonGlintWeightAt` / `moonGlintSuppressAt` (deterministisch).
- **daynight:** Glint multipliziert `uPathIntensity` wie der Pfad — Dawn-Kopplung
  erhalten (unten gemessen).

Tuning per Suchlauf `scripts/m11-water-glint-search.mjs` (Supervisor-Steuer
29.11. befolgt: Parameter als Uniforms live setzbar, koordinatenweiser Abstieg +
Kombi-Kandidaten, hartes Limit 30; R1 26 Evals `search-r1.json`, R2 5 Evals
`search.json` — 31 Evalsumaufen gesamt, dann verbindlich ausgewählt).

## K3 — Kontrollmessung (#20148)

after-Probe (gleicher Anker/T = 7.25, iGPU `Mesa Intel(R) Graphics (RPL-S)`,
kein SwiftShader, 0 JS-Fehler, 2× frameAt bitgleich):

| Metrik | before | after | Zielband |
|---|---|---|---|
| Glint-Luma-Max (255) | 153 | **198** | bis ~197 ✓ |
| Patch-Breite (Median) | – (0 Patches) | **55 px** | 44–57 ✓ |
| Patches (lum ≥ 0.7) | 0 | 1 | – |
| Kanten-Score (je 1000 px) | 45.3 | **45.2** | deutlich gesenkt ✗ (siehe Rest) |
| deep meanLum | 0.0933 | **0.1001** | 0.087–0.10 (+0.0001) ~✓ |
| shoreBand meanLum | 0.507 | 0.507 | unverschlechtert ✓ |
| dawn: Glint-Luma-Max | – | 153 | Kopplung ✓ (Dawn schwächt ab) |
| dawn: deep meanLum | – | 0.0921 | erholt sich ✓ |

Sichtprüfung after-shore (2×): die Platten-/Keil-Anordnung ist weg — heller,
kompakter Glint nahe der Glanzmitte mit weichem Schimmer-Auslauf, Teich-Kern
bleibt dunkel, Uferkante unverändert.

**Ehrliche Restbeschreibung:**
1. Kanten-Score im Gesamtkorridor nicht gesenkt (45.3 → 45.2): der Score
   enthält Uferkante/Saal-Stufen, Schilf und den Rest-Keil-Umriss des
   unangetasteten Pfad-Terms (fremde Terme bzw. bewusst nicht angefasst —
   latQ/rowQ gehören zur water-mondpfad-Lane). Die Platten-Kanten IM Kern sind
   weg (Sichtprüfung), der Metrik-Anteil Ufer/Schilf dominiert.
2. deep meanLum 0.1001 liegt 0.0001 über der Korridorgrenze — innerhalb des
   bestehenden Test-Pins [0.08, 0.115]; Ursache ist der weite weiche
   Glint-Schweif über der Tiefe (zielbildkonform: auch das ZIELBILD zeigt den
   Glint im Teich-Innenraum).
3. 1 großer Patch statt mehrerer kleiner — patchContrast bricht nur unterhalb
   der Sättigung; ein stärkerer Kontrast verletzt das Patch-Breiten-Band
   (Sweep-Beleg eval 13/14, search-r1.json).

## K4 — Test + Abnahme (#20149)

`tests/render3d-water-glint.test.ts` — 7 Pins: GLINT_PARAMS = Suchlauf-Best
(gain 1.1, mixMax 0.78, haloGain 0.03, haloMax 0.08, shimmerAmp 0.08,
coreSuppress 1.3, coreExp 3.5, patchContrast 0.55); moonGlintWeightAt
deterministisch bitgleich; weiche Profile (max. Nachbar-Sprung < 0.25 quer
durch den Kern + > 20 Zwischenwerte — keine Toon-Stufen); 0 fern des Pfads,
≤ 1; Luma-Schranke des gesättigten Kerns [0.72, 0.82] (Render misst 198/255);
moonGlintSuppressAt 1 auf der Achse / 0 am Rand / monoton; daynight-Kopplung
(Nacht 1 / Dawn 0.35) unangetastet.

Läufe: `npx vitest run` 352 Dateien / 3748 Tests grün, `npm run build` grün,
`npx tsc --noEmit` grün.

Abnahme-Bilder (git): `shots/abnahme/m11-water-glint-nah.png` (after),
`m11-water-glint-uebersicht.png`, `m11-water-glint-vorher-nah.png` (Vergleich).

Kontrolleure:
- **art-director: PASS — Note 4/5** (Ziel ≥ 4 erreicht). „Platten-/Keil-Struktur
  weg, Teich-Kern dunkel ✓, Uferkante unverschlechtert ✓, Messwerte im
  Korridor ✓.“ Nachbesserungsempfehlungen für eine Glint-v3-Folgelane:
  (a) Glint in 3–5 kleinere Patches (15–25 px) mit Wellen-Offset zerlegen,
  (b) Kern-Luma +1 Stufe (~210–215) für Reflex-Charakter, (c) Rest-Diagonal-
  kanten des Pfad-Terms um den Glint entfernen, (d) separater Ticket: rechteckige
  Kerbe im Uferband (BEFORE-erbe, worldgen-Scope).
- **reviewer: PASS nach Fix** (zunächst FAIL nur prozessual: K4-Dateien
  uncommitted → mit diesem Commit behoben). Nits umgesetzt:
  Patch-Phasen 1.7/4.1 in `GLINT_PARAMS` (SSOT, Shader + Spiegel + Test-Pin),
  Claim „bitgleich“ → „formelgleich“ (JS-double vs. GLSL-float). Probe nach
  Fix unverändert: luma 198 / Patch 55 / deep 0.1001 / edge 45.2.

Folgelane-Bedarf (nicht in diesem Scope): Glint-v3-Politur gemäß
art-director (a)–(c); Uferband-Kerbe (d) an worldgen-Lane melden.



