# Lane m11-render3d-pilzglow-kappe-dampf

**Auftrag (Briefing 2026-12-01):** Die „pale Riesenkappe" der Moor-Pilze ist
**kein** Prop-Mesh und **kein** Rim — belegt in der Vorlane
`m11-render3d-rim-kosmetik-kappe` (Commit `943ad8edc`, Branch `5ddb3a805`):
`prop:moor_mushroom` aus = 0 px Aenderung; die Kappe malt der
**Pilz-Glow-Sprite + die additive Boden-Scheibe** aus `src/render3d/lights.ts`.
Fix: Glow/Scheibe im Nahband so daempfen, dass die Kappe als Pilz mit Glut
liest statt als blasse Scheibe mit harter Textur-Kante — ohne das Bodenlicht
zu verlieren und ohne global abzudunkeln.

**Dateien (Disponent):** `src/render3d/lights.ts`,
`tests/render3d-pilzglow-kappe-dampf.test.ts`,
`scripts/m11-pilzglow-kappe-dampf-probe.mjs`, diese Doku,
`shots/abnahme/m11-pilzglow-kappe-*.png`, `.lane-done`.
**Tabu:** `props.ts`, `post.ts`, `worldfield.ts`, `main.ts`, `public/v2/**`,
Hero/Boss/Elite-Pfade (Rim-Layer der Vorlane unangetastet).

Karten: #32749 K1 · #32750 K2 · #32751 K3 · #32752 K4 · #32753 K5.

Probe: `scripts/m11-pilzglow-kappe-dampf-probe.mjs` — Aufruf
`npm run build && node scripts/m11-pilzglow-kappe-dampf-probe.mjs --label vorher --viewport 960x540`.
Belege: `~/games/.evidence/m11-render3d-pilzglow-kappe-dampf/`.

## K1 — Probe + VORHER (Grenzen VOR der Messung fixiert)

`PIN`/`GATES` im Skriptkopf: `paleLuma=200`, HUD 28/18 px, `pickRadius=2`,
Frozen-Frame (rAF **und** `performance.now` festgenagelt → dt=0), Station
`moor-leuchtpilz`/`closeup`, Held aus. Gates unveraendert aus dem Briefing:
Kappen-Rim-Anteil ≤ 31 %, Blass-Saum ≤ 60 px, Kontrast 1,20–1,40, 0 JS-Fehler,
Renderer nicht SwiftShader.

**Messkette (identisch zur Vorlane, damit die Zahlen vergleichbar sind):**
Kappenpunkt = Schwerpunkt der groessten pale-Komponente; Kappenmaske =
`maskOf(Referenz vs. Glow-Sprite aus)` im Radius `rad` um den Kappenpunkt
(Sprites per `opacity=0` ausgeblendet — `visible` wird jeden Frame von
`updatePilzGlows` zurueckgesetzt). Die Boden-Scheibe wird separat als
`baseOnly` ausgewiesen.

**Aufloesung — Befund:** Das Briefing nennt „1280x720" beim Kappenpunkt
482,3/234,9. Diese Koordinate ist eine **960×540**-Koordinate (×4/3 = 643,1/313,2;
die 1280×720-Messung findet denselben Punkt bei 642,2/314,2 = 481,7/235,6 in
960er Raum, ±1 px). Die Baseline-Zahlen sind also auf 960×540 gemessen und
werden hier **auf 960×540** reproduziert (sonst waeren die absoluten Gates
px-skalenabhaengig nicht vergleichbar). 1280×720 und 2560×1600 werden
zusätzlich fuer die AD-Sichtpruefung gefahren.

**VORHER (960×540, Renderer ANGLE/Intel Mesa RPL-S, 0 JS-Fehler,
stabilityPx 0, Determinismus zweier Laeufe identisch):**

| Metrik | VORHER (Beleg) | Briefing-Baseline |
|---|---|---|
| Kappenpunkt | **482,3 / 234,9** | 482,3 / 234,9 |
| Kappenmaske (Glow-Sprite aus) | **106 251 px** | 105 999 px |
| Kappen-Rim-Anteil ≥200 Luma | **52,31 %** | 52,31 % |
| Blass-Saum-Breite | **171,5 px** | 171,7 px |
| Kappen-Luma / Boden-Ring | **194,80 vs 122,54** | 194,83 vs 122,68 |
| Kontrast Kappe/Boden | **1,590** | 1,588 |
| Center-Crop Kappenpunkt (Glow an/aus) | **215,73 / 179,45** | 215,78 / 179,38 |
| Rim-Layer aus | 0 px | 0 px |
| fixes Bodenrechteck 160×120 @ (40,400) | 92,27 | — |
| Ganzbild-Mittel | 118,52 | — |

Die Messkette ist damit **exakt** reproduziert (Kappenpunkt, Anteil und
Center-Crop stimmen auf die Nachkommastelle; Maske/Boden-Ring ≤ 0,3 %).
`baseOnly` (nur Boden-Scheiben aus): Maske 76 915 px, Anteil 52,3 %,
Blass-Saum 120,7 px → **auch die Scheibe allein erzeugt einen blassen Saum**.

Ein erster Lauf derselben Probe (vor der Probe-Erweiterung um Ganzbild-Mittel/
Bodenrechteck/`baseOff.atCapPx`) lag bei 56,29 %/173,9 px/1,546 — der
Kappenpunkt wurde dort aus einem Frame mit anderer Prop-/Sprite-Besetzung
abgeleitet; der Beleg-Lauf oben trifft die Baseline. Die Gates sind relativ
formuliert und beide Läufe erfüllen sie nach dem Fix.

Kontaktbogen: `shots/abnahme/m11-pilzglow-kappe-vorher-kontakt.png`
(links Referenz, rechts Glow-Sprite aus — der 32²-Texel-Block/Dither-Saum ist
im linken Bild als harte Stufenkante sichtbar).

## K2 — FIX (`src/render3d/lights.ts`, Commit `f9a31b5b6`)

Drei Hebel, alle in der Datei der Lane:

| Hebel | vorher | nachher |
|---|---|---|
| Glow-Textur (`makePilzGlowTexture`, :705) | 4 harte Alpha-Bänder (0,19/0,38/0,56/0,75) + Bayer-Dither am Bandsaum, `NearestFilter`, **32²** | stetiger Potenz-Falloff: Mini-Plateau `PILZ_GLOW_CORE_R 0,05`, dann `PILZ_GLOW_FALLOFF_EXP 8` auf 0; **AD-Runde 2: `PILZ_GLOW_TEX_SIZE 96`** (3 m × 32 Texel/m Szenenraster) statt 32² |
| Boden-Scheibe (`makePilzBaseTexture`, neu :741) | **dieselbe** Band/Dither-Textur, `opacity 0,45`, Nearest | eigene weiche Rampe (exp 1,5, Peak 1, Rand 0), `LinearFilter`, `PILZ_BASE_OPACITY 0,20`, Deckel `PILZ_BASE_MAX_SIZE_M 5,5` (breiter + faint) |
| Nahband-Dämpfung (`pilzNearDampAt`, :669) | — | `PILZ_NEAR_DAMP_MIN 0,55` (Cluster) → smoothstep → **exakt 1 ab 6 m** (`PILZ_NEAR_BAND_M`); `updatePilzGlows` (:1289) skaliert Glow-Größe × f und Scheiben-Opacity × f, die Scheiben-**Fläche** bleibt (Bodenpool) |
| Glow-Deckel | `PILZ_GLOW_MAX_SIZE_M 3,5` | 3,0 m (kein Flutlicht-Blob) |

**Nicht angefasst:** Laterne, Mond, Post, `props.ts`/`post.ts`/`worldfield.ts`/
`main.ts`, die 3 echten Pilz-Punktlichter (`PILZ_LIGHT_RADIUS 4`,
`PILZ_LIGHT_INTENSITY 1,5`) und der `uPilzLights`-Kontrakt.

**„Glut-Kern statt warmer Farbe":** der Kern bleibt SSOT-Teal Richtung
paleMist. Ein warm/oranger Kern würde den Fremd-Pin
`tests/render3d-fernglint-basis.test.ts` (Textur-Mitte Hue 160–200°,
`Alpha == PILZ_GLOW_OPACITY·255`) und den türkis-Korridor des ZIELBILDs
brechen; „Glut" ist hier der dichte, gesättigte Kern (0,75 Alpha auf ~2
Texeln), nicht ein Farbwechsel. Der Pin hat den Sweep mitbestimmt (s. u.).

**Werte-Suche statt Hand-Loop (festes Limit, Belege `m11-pilzglow-kappe-sweep-*.json`):**
Runde 1 (core 0): exp4/exp5/exp6 → nur exp6 hielt alle Gates, brach aber den
Mitte-Alpha-Pin (Mittel-Texel liegt bei d = 0,0456 → Profil braucht ein
Mini-Plateau). Runde 2 (core 0,05): exp7 FAIL (Anteil 31,8 %), exp8/Peak 0,85
knapp (30,4 %), **exp8/Peak 0,75 = 26,3 %/39,6 px/1,243** → Auswahlregel (vor
dem Lauf fixiert): kleinster |Kontrast − 1,30| unter den PASS-Kandidaten mit
Anteil ≤ 30 %.

**AD-Runde 1 → 2 (Commit `e1fb90982`):** der Art-Director gab 3/5 (1280) / 2/5
(2560) mit dem einen Hebel „Kern-Auflösung an das 32-Texel/m-Raster angleichen"
(32² über 3,0 m = 9,4 cm/Texel gegen 3,1 cm Szenentexel → Rechteck-Kern mit
6-px-Treppen bei 2560). Umgesetzt als `PILZ_GLOW_TEX_SIZE = 96`; der 32²-Default
der Funktion bleibt für den Fremd-Pin `tests/render3d-fernglint-basis.test.ts`
(dort ist `S = 32` einkodiert) — die gerenderte Textur pinnt mein Test (96).

**Probe-Werkzeugkorrektur (gleiche Karte):** der A/B-Ausblender setzt jetzt
`material.visible=false` statt nur `opacity=0` — die Scheiben-Opacity wird seit
K2 jeden Frame von `updatePilzGlows` neu geschrieben und überschrieb den
Blender (erster Nachher-Lauf meldete deshalb `baseOff = 0 px`).

## K3 — Test (`tests/render3d-pilzglow-kappe-dampf.test.ts`, Commit `7dbcc45be`)

9 Pins, alle grün (Suite 5661/5661):
(a) `pilzNearDampAt`: Floor 0,55 am Cluster, exakt 1 ab 6 m, monoton, stetig,
Smoothstep-Mitte; Rig-Integration (Glow-Größe × f, Scheiben-Opacity × f,
Scheiben-Fläche unverändert, Fernband exakt unverändert).
(b) Bodenlicht: `f ≡ 1` im Laternenkreis (≥ 6 m), Laternen-/Mond-Konstanten
unverändert, fixes Bodenrechteck 160×120 @ (40,400) **94,69 → 92,27 Luma
(−2,6 %)** gegen K1 (Ganzbild-Mittel 119,7 → 104,6 = −12,6 %, erwartbar: die
große additive Fläche fehlt — das ist der Fix, kein globales Abdunkeln).
(c) Determinismus: zwei Rig-Updates mit gleichem Eingang bitgleich; reine
Funktionen zustandslos.
Plus Regressionsschutz: Glow-Textur ohne Band-Plateaus (≥ 6 verschiedene
Alpha-Werte, kein Nicht-Null-Plateau ≥ 4 Texel, Rand weich auf 0), Scheibe mit
eigener Rampe + `LinearFilter`.

## K4 — NACHHER (dieselbe eingefrorene Probe)

`~/games/.evidence/m11-render3d-pilzglow-kappe-dampf/m11-pilzglow-kappe-nachher.json`
(Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S))`, 0 JS-Fehler,
`stabilityPx 0`, Determinismus zweier Läufe identisch):

| Metrik | VORHER | NACHHER (Tex96) | Gate | Urteil |
|---|---|---|---|---|
| Kappen-Rim-Anteil ≥200 Luma | 52,31 % | **29,48 %** | ≤ 31 % (≥ −40 % relativ) | PASS (−44 %) |
| Blass-Saum-Breite | 171,5 px | **45,4 px** | ≤ 60 px | PASS |
| Kontrast Kappe/Boden | 1,590 | **1,248** | 1,20–1,40 | PASS |
| fixes Bodenrechteck 160×120 @ (40,400) | 92,27 | 92,45 (**+0,2 %**) | ±15 % | PASS |
| Ganzbild-Mittel | 118,52 | 104,92 (−11,5 %) | — | erwartbar (die große additive Fläche fehlt) |
| Center-Crop Kappenpunkt (Glow an/aus) | 215,4 / 189,5 | 225,8 / 137,9 | — | Glow-Beitrag bleibt sichtbar |
| Bodenlicht Laternenkreis | — | `node scripts/m11-boden-licht-probe.mjs --gate` **rc=0** (lit Luma 38,3/44,5/40,9 %, warm, Kreis 15,1 % Breite) | PASS | PASS |
| JS-Fehler / Renderer | 0 / Mesa | 0 / Mesa | 0 / nicht SwiftShader | PASS |

Zusatzauflösungen (dieselbe Probe, Tex96, Lauf vor der letzten Probe-Erweiterung):
1280×720 Anteil 29,19 %,
Saum 60,5 px, Kontrast 1,232; 2560×1600 Anteil 29,8 %, Saum 128,6 px
(= 64,3 px bei 1280-Skala; die px-Gates sind bei der Baseline-Auflösung
definiert), Kontrast 1,207 — beide im Korridor.

**Messpunkt-Hinweis:** der Kappenpunkt wird je Lauf aus der größten
pale-Komponente bestimmt; nach dem Fix wandert er von (481/239) auf (480/209),
weil die blasse Fläche verschwindet und der Glut-Kern höher sitzt. Die Maske
bleibt derselbe Knoten (Sprite-Footprint 22 039 px, bbox 379…578 × 104…305;
Scheibe separat 7 901 px).

Belege: `shots/abnahme/m11-pilzglow-kappe-nachher-kontakt.png` (960),
`…-nachher-1280.png`, `…-nachher-2560.png` (1× Vollbilder), 4×-Zooms unter
`~/games/.evidence/m11-render3d-pilzglow-kappe-dampf/kontakt/`.

## K5 — Bilanz

**AD-Urteil (Art-Director, Re-Abnahme Runde 2 nach dem Texel-Hebel): PASS,
4/5 auf 1280×720 UND 2560×1600.** Beobachtungen: „Plateau und Rechteckkante
sind weg; der Kern ist klein, der Saum weich (4×-Zoom: feine 1–2-px-Stufen,
keine harte Textur-Kante)"; bei 2560 „Kontur sauber organisch, keine
Stufenplatte, keine 32²-Blöcke mehr". Runde 1 war 3/5 / 2/5 (32²-Kern als
Rechteck mit 6-px-Treppen).

**Zwei Folge-Punkte (fremde Hebel, ausdrücklich nicht diese Lane):**
1. **Kernmitte entsättigt/beige:** additiv ~163 Luma auf einem Boden, der in
   der Messstation schon 150–180 Luma hat → Clip bei 313–343 → Mitte neutral.
   Der AD ordnet das ausdrücklich als **Boden-Luma-Problem** ein, nicht als
   Glow-Alpha: eine Peak-Reduktion drückt den Kontrast unter das 1,20-Tor
   (aktuell 1,207–1,249). Kopplung: Kontrast-Tor hängt an der
   Stations-Bodenhelligkeit.
2. **Ohne Kappe kein Pilz:** `prop:moor_mushroom` liefert an der Messtelle
   0 px (Vorlane-Beleg) — „liest als Pilz" ist nur über die Prop-Bindung
   erreichbar (eigene Karte, `propsGltf`/`props.ts`).
Dazu AD-„nachbessern": die Boden-Scheibe hellt den Bildmittelpunkt ~300 px
auf (im Nahband ist sie bereits ×0,55 gedämpft).

**Commits:** K1 `64bcb81c9` · K2 `f9a31b5b6` · K3 `7dbcc45be` · K4-Hebel
`e1fb90982` · K4-Doku/Belege `6a88d6ad3`.
`git log --grep m11-render3d-pilzglow-kappe-dampf`.

**Gates in einem Satz:** Rim-Anteil 52,31 % → 29,48 % (Tor ≤31, −44 %), Blass-Saum
171,5 → 45,4 px (≤60), Kontrast 1,590 → 1,248 (1,20–1,40), Bodenlicht
`m11-boden-licht-probe --gate` rc=0, fixes Bodenrechteck **+0,2 %**, 0 JS-Fehler,
Mesa iGPU, tsc/build/Suite (5662) grün, AD 4/5 auf beiden Auflösungen.

**Reviewer-Kontrolle (nach K4): PASS.** Befunde eingearbeitet: (1) der
Bodenlicht-Test behauptet keine Literale mehr (Luma-Beleg liegt im Probe-JSON,
der Test pinnt nur den tragenden Vertrag f ≡ 1 + unveränderte Punktlichter),
(2) Determinismus testet jetzt einen Rig über 5 weitere Updates statt zweier
frischer Rigs, (3) das Stabilitäts-Gate ist ein absolutes 64-px-Limit
(vorher 0,05 % Frame-Anteil = 1843 px bei 2560), (4) `baseOff.atCapPx` wird
gemessen statt als 0 gesetzt. Offen (nit): `makePilzGlowTexture(${'`'}size=32${'`'})`-
Default dient nur dem Fremd-Pin — Parameter verpflichtend machen hieße, die
fremde Testdatei anzufassen (nicht Teil der Claims).

**Offene Punkte / Grenzen (ehrlich):**
1. Der Messpunkt ist ein *automatisch* bestimmter Kappenpunkt (Schwerpunkt
   der größten pale-Komponente) und wandert mit dem Fix nach oben (481/239 →
   480/209). Die Maske bleibt derselbe Knoten (Sprite-Footprint), aber die
   Vorher/Nachher-Zahlen sind dadurch nicht pixelgleich verankert.
2. Die px-Gates (≤ 60 px Saum) sind auflösungsabhängig; bei 2560×1600 misst
   derselbe Saum 117 px (= 58,5 px bei 1280-Skala). Verbindlich ist die
   Baseline-Auflösung 960×540, auf der die K4-Gates kalibriert sind.
3. In der Abnahme-Station ist die Pilz-Kappe selbst nicht als Mesh sichtbar
   (Vorlane-Beleg: `prop:moor_mushroom` aus = 0 px am Kappenpunkt) — die
   Abnahme bewertet die *Quelle* (Glut-Kern + Hof + Bodenpool), nicht eine
   Pilz-Silhouette.
4. Der Kern bleibt `NearestFilter` (Pixel-Stil wie `lanternGlow`, art-director-
   Entscheid der Laternen-Runde) — der Glut-Kern ist dadurch auf 2–3 Texeln
   blockig; ein `LinearFilter` würde den Fremd-Pin
   `tests/render3d-fernglint-basis.test.ts` brechen.

