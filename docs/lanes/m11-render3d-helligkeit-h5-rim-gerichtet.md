# m11-render3d-helligkeit-h5-rim-gerichtet

Worktree `/home/ai/games/lf-lanes/m11-render3d-helligkeit-h5-rim-gerichtet`,
Branch gleichlautend. Nachfolger der am 2026-12-01T23:36 gemergten Lane
`m11-render3d-helligkeit-nachbesser-h3-klassenlift` (Commit `c7d44750f`,
AD **PASS 4/5**, Nachbesserungen nicht blockierend). Diese Lane poliert **Form
und Farbe des Saums**, nicht die Helligkeit.

## Vorab fixierte Grenzen (VOR dem Messlauf, Lead-Entscheidung)

1. **R1 NEU:** im unbelichteten Stand `Körper-Median − Ring-Median >= 8`; in
   belichteten Ständen (laternenkreis / lichtrand / dof-oben)
   `dEdge = P90(Körper) − Ring-Mittel >= 8`. Tor: >= 80 % der Einzelprüfungen
   der dunklen Klassen. (Begründung: der beleuchtete Boden liegt mit
   64–71/255 selbst in der Post-Schulter; Körper über Ring+8 wäre dort
   Selbstbeleuchtung — genau der AD-FAIL 2/5.)
2. **AD-Korridor:** `bodyMed <= ringMed + 25` UND `bodyMed <= 110` in **allen**
   Ständen/Klassen (darf nicht schlechter werden als der gemergte Stand).
3. **Helle Klassen bytegleich:** `wisp`, `skeleton`, `bogzombie`
   Körper-Median je Stand ±0,5 gegen Vorher (Faktor 1,0).
4. **innerStd** `>= Vorher − 0,5` bei >= 90 % der Prüfungen.
5. **Saum gerichtet:** Lichtseite (Richtung Laterne) warm ≈ `#c8875a`,
   Schattenseite kalter Steel-Saum; kein rundum gleicher Saum.
6. **witchling:** Klassen-Übergang endet bei `1,02 × Schwelle` (heute 1,12,
   ~3 % Restlift) → helle Klassen exakt 1,0.
7. **Belegbild Zielmaßstab:** >= 10 dunkle Gegner im Laternenkreis,
   Figur 6–8 % Bildhöhe, Held 8–10 %; plus Vorher/Nachher einer hellen Klasse
   (`skeleton`).
8. **Verbot:** kein erneuter Lift über `bodyMed <= ringMed + 25`; kein
   `post.ts`/`lights.ts`/`materials.ts`-Eingriff; keine neuen Meshes/Texturen/
   Passes; Draw-Calls +0; fpsMin höchstens 2 unter Vorher.

## K0 — Probe-Kopie + VORHER-Messung

Probe `scripts/m11-helligkeit-h5-rim-probe.mjs` = Kopie der h4-Probe
(`scripts/m11-helligkeit-h4-klassenlift-probe.mjs`) mit unveränderten Kameras,
Ständen (2,0 / 2,88 / 6,0 m + DOF-Tiefensuche), Seeds und A/B/C-Maske.
**2 Probe-Edits, danach eingefroren:**

1. Lane-/Shot-Präfix h4→h5, Gates nach Ziffer 1–3 oben (`R1h5`, `ADkorridor`,
   `hellBytegleich`), `--merge` (zweiter Prozess je Auflösung ohne JSON-Verlust).
2. Beleg-Framing auf die 6–8 %-Fraktion begrenzt (Klassen mit `quadM`
   1,00–1,30 m) + `--merge`-Deep-Merge je Auflösung.

Ein VORHER-Messlauf (eigener Prozess, `timeout 240`, rc=0) deckte **beide**
Auflösungen ab; ein kurzer Beleg-Nachlauf (3 Klassen, `--merge`) korrigierte
das Beleg-Framing (erster Versuch 4,3–15,4 % Bildhöhe → nicht Zielmaßstab).

| VORHER (gemergter Stand c7d44750f, Faktor 3,2) | Wert |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, `EXT_color_buffer_float=true` |
| Klassen | 30/30 real, 0 Fallback |
| JS-Fehler | 0 |
| Szene-lumaMean | 56,11 (1280×720) / 56,35 (2560×1600) |
| Albedo-Schwelle | 0,3386 sRGB (86,3/255); 14 dunkle / 16 helle Klassen |
| Beleg Zielmaßstab | 12/12 dunkle Gegner im Laternenkreis, 10 im 6–8 %-Band, Held 8,46 % |

Belege: `~/games/.evidence/m11-helligkeit-h5-rim-gerichtet/vorher/`,
JSON-Kopie `shots/abnahme/m11-helligkeit-h5-vorher-probe.json`,
Bilder `shots/abnahme/m11-helligkeit-h5-vorher-*`.

## K1 — Gerichteter Saum (`src/render3d/billboards.ts`)

| Baustein | Umsetzung | Datei:Zeile |
|---|---|---|
| Warm-Farbe Lichtseite | `BILLBOARD_RIM_WARM_COLOR` = #c8875a sRGB → linear [0,586/0,247/0,101] | `billboards.ts:220` |
| Richtungsgewicht | `billboardRimWarmWeight(nx,ny,lightX,lightY,near)`: Laternenrichtung horizontal · Kamera-Rechts (`viewMatrix[0]`), verglichen mit Alpha-Bevel-Normale `n.xy` | `billboards.ts:239` |
| Shader | `lfWarmW` = smoothstep(0,45/0,85 der Seitenlage) × Fade `1-smoothstep(2,45, 3,65 m)`; `lfRimCol = mix(kalt, warm, lfWarmW)` ersetzt den rundum-gleichen Cool-Fill am Körper-Saum | `billboards.ts:1218` |
| Erhalt | Basis-Mond-Rim/Nacht-Rim/Mond-Key unverändert (eigene, gepinnte Zeilen); Warm-Anteil ausserhalb des Laternenkreises exakt 0 | `billboards.ts:1198` |

## K2 — Saum-Entsättigung + witchling-Grenze

| Baustein | Umsetzung | Datei:Zeile |
|---|---|---|
| Steel-Saum | `BILLBOARD_RIM_STEEL_COLOR` = #93a0ad linear [0,298/0,359/0,426]; Chroma 0,13 statt 0,39 der alten paleMist-Farbe → kein Lila/Rosa bei treant/bat; Klassen-Albedo unberührt | `billboards.ts:222` |
| witchling | `BILLBOARD_CLASS_THRESHOLD_SPAN` 0,12 → **0,02**; witchling (0,372 = 1,099 × Schwelle) liegt damit ausserhalb → Gate exakt 0, Faktor 1,0 | `billboards.ts:516` |

**Vertragsänderung (begründet):** `tests/render3d-helligkeit-h4-klassenlift.test.ts`
pinnte den Übergangspunkt bei 1,05 × Schwelle. Die Lead-Entscheidung dieser Karte
setzt das Übergangsende auf 1,02 × Schwelle; der Test prüft den Übergang jetzt bei
1,01 × und ist inhaltlich unverändert (monoton, an den Enden 1/0). Kein Lift-Wert
wurde geändert (`BILLBOARD_CLASS_DARK_FACTOR` bleibt 3,2).

## K3 — Belegbild im Zielmaßstab

Gemessen mit derselben Probe, Kamera `game` (dist 25 m, fov 25°, tilt 50°),
12 dunkle Klassen mit `quadM` 1,00–1,30 m in den Laternenkreis gesetzt
(Radius 1,7–2,2 m < 2,45 m), Held am Anker.

| Beleg | Wert |
|---|---|
| Gegner im Bild / im Laternenkreis | 12 / 12 |
| Figurhöhe im 6–8 %-Band | 10 von 12 (Spanne 5,94–7,51 %) |
| Held | 8,46 % (Band 8–10 %) |
| Helle Klasse | `skeleton` als Einzel-Override (vorher/nachher) |
| JS-Fehler | 0 |

Bilder: `shots/abnahme/m11-helligkeit-h5-{vorher,nachher}-beleg-dunkel-1280x720.png`
(volle 1280×720-Frames), `m11-helligkeit-h5-{vorher,nachher}-beleg-hell-skeleton.png`,
Vergleich `m11-helligkeit-h5-beleg-kreis-vorher-nachher.png` (2×-Nearest-Crop der
Laternenmitte). Der erste Beleg-Versuch (12 Klassen ohne Höhenfilter) lag mit
4,3–15,4 % ausserhalb des Zielmaßstabs; der Beleg wurde mit dem Höhenfilter
(`quadM` 1,00–1,30 m) wiederholt — Werkzeug-Edit 2/2, danach eingefroren.

## K4 — NACHHER-Messung 1280×720 + 2560×1600

Build mit K1/K2 (`npm run build` rc=0), gleiche Probe/Stände/Seeds wie K0.
Der erste Prozess maß 1280×720 vollständig; der 2560×1600-Boot lief in den
60-s-`page.goto`-Timeout (rc=1). 2560 wurde danach als **eigener Prozess**
(`timeout 240`, `--merge`) nachgemessen, rc=0. Beide Auflösungen sind damit
gemessen; der abgebrochene erste 2560-Versuch ist als solcher dokumentiert.

| Messung | Ergebnis |
|---|---|
| Renderer | `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` |
| Klassen | 30/30 real, 0 Fallback |
| JS-Fehler | **0** (beide Prozesse) |
| Szene-lumaMean | 56,79 (1280×720) / 56,47 (2560×1600) |
| Probe-`gates`-Feld | **Werkzeugfehler**: nach dem R1-Umbau fehlt im Gate-Block die lokale `albedo`-Deklaration → `{"fehler":"ReferenceError: albedo is not defined"}`. Gates nach den vorab fixierten Grenzen mit `~/tmp/m11-h5-gates.mjs` aus den beiden JSONs gerechnet (`gates.json` im Evidence-Ordner). Kein Nachschärfen an der Probe (Budget 2/2 erschöpft). |

### Gates (vorab fixiert, nachgerechnet)

| Gate | Vorher | Nachher | Urteil |
|---|---|---|---|
| **R1 NEU** (dunkel `dMed≥8`, belichtet `dEdge≥8`, ≥80 %) | 78/112 = 69,6 % | **75/112 = 67,0 %** | **FAIL** — unverändert auf Vorher-Niveau; der Saum ist eine Kanten-Änderung, R1 hängt am Körper-Lift (bewusst nicht angefasst) |
| **AD-Korridor dunkle Klassen** (`bodyMed≤Ring+25` und `≤110`) | 112/112 | **112/112** | **PASS** (kein neuer Lift, max Körper 76,9/255) |
| AD-Korridor helle Klassen | 99/128 | 99/128 | bestandsgemäss (wisp/banshee >110 = gewollt hell, ausserhalb des Korridors) |
| innerStd ≥ Vorher − 0,5 | — | 142/226 = 62,8 % | **nicht belastbar** (siehe Streuung) |
| helle Klassen bytegleich ±0,5 | — | 5/21 | **nicht belastbar** (siehe Streuung) |

### Befund: Stand-Messung ist zwischen Läufen bistabil (belegt, nicht geschätzt)

Zweiter Nachher-Lauf **auf identischem Code** (`nachher2`, 1280×720, rc=0,
0 JS-Fehler) gegen den ersten Nachher-Lauf:

| Größe (120 Stand-Prüfungen) | Median | Max |
|---|---|---|
| \|bodyMed Differenz\| | 0,79 | 21,59 |
| \|innerStd Differenz\| | 0,58 | 5,81 |
| \|dEdge Differenz\| | 4,79 | 23,94 |

Einzelne Stände springen bistabil (bogzombie lichtrand 70,33 ↔ 64,76;
skeleton dof-oben 72,36 ↔ 78,04; wisp dof-oben 83,90 ↔ 105,49). Ursache ist
die Stand-Platzierung relativ zur Laterne bei eingefrorenem Bot-Frame: der
Laternen-Ursprung (`uLantern`, folgt dem Sim-Spieler) liegt je Lauf um ein
Stück anders zum festen Kamera-Anker, das Ring-Fenster sieht anderes Terrain.
**Folge:** innnerStd-/„helle bytegleich"-Sollwerte aus zwei getrennten Läufen sind
bei ±0,5 nicht entscheidbar; die belastbaren Tore dieser Runde sind R1 (aus
`dEdge`/`dMed`, ring-relativ) und der AD-Korridor (absolut) — beide oben.

Konsequenz: **R1-NEU bleibt der offene Punkt** (67,0 % < 80 %). Kein weiterer
Shader-Dreh in dieser Lane (Supervisor-Bremse, Budget 2+2). Der Hebel für R1
bleibt der dokumentierte `post.ts`-Schulter-Knie bzw. die Tor-Neudefinition aus
der Vorlane — nicht der Saum.

### Erhalt

- Draw-Calls/Frame: **strukturell +0** — nur Fragment-Arithmetik im bestehenden
  Billboard-Material, keine neuen Meshes/Texturen/Passes/Uniforms.
- `post.ts`, `lights.ts`, `materials.ts`: **nicht angefasst**.
- `BILLBOARD_CLASS_DARK_FACTOR` 3,2 unverändert (Test pinnt), `post`-Schulter
  unberührt; fpsMin nicht gemessen (kein Perf-Lauf in dieser Karte; Draw +0).
- Bilder: `shots/abnahme/m11-helligkeit-h5-nachher-szene-{1280x720,2560x1600}.png`,
  `m11-helligkeit-h5-nachher-kontaktbogen.png`, Belege siehe K3.

## K4 — AD-Abnahme: **PASS 4,1/5** (art-director, 2026-12-02, Skill `scene-review-vs-target`)

Geprüft: Beleg im Zielmaßstab (12 Gegner im Laternenkreis, Held 8,46 %),
Laternen-Crop 2×, Kontaktbogen (30 Klassen × 4 Stände), Szenen 1280/2560,
Skeleton/Wisp vor/nach, Einzel-Chips in 4–6×, ZIELBILD
`coding-brain/Wissen/zielbild/ZIELBILD.png`.

| Kriterium | Note | Kernbefund des AD |
|---|---|---|
| dunkle Gegner abheben, Saum = Kantenlicht, **gerichtet** | **3,5** | Abhebung ok (Kanten-Luma 98 Bat / 102 Treant / 75 Crow gegen Ring 55), 1-px-Kante folgt der Silhouette, kein Aufkleber. Richtung bei 6× sichtbar (warm oben-links, steel unten-rechts), **bei 1:1 nicht bewusst lesbar**; im Laternenkreis verschwindet der warme Saum fast im warmen Poolboden. Treant in allen 4 Ständen rundum Steel (flache Kappen-Normale → keine Richtung). Warm-Anteil ~35 % luma-schwächer als der alte paleMist-Saum. |
| helle Klassen nicht flach | **4,5** | Skeleton mit Rippen-/Schädelstufen, kein Weiß-Auslauf; Kanten banshee 137→78, scarecrow 121→61, wraith 108→74; nearWhite 0. |
| kein Neon / kein Farbkippen, Lila/Rosa behoben | **4,5** | Bat Lavendel-Ring → Steel; gesättigt-warme Randpixel 392→185, Violett (b−r>15) 81→41 (Stand 2), 352→134 / 62→41 (Stand 4); Treant blau-grau statt rosa. Rest: **helle** Klassen (witchling/wisp) tragen weiter den alten paleMist-Nachtsaum (nicht diese Lane). |
| Stimmung/Szene unverändert, Zielbild-Nähe | **4,0** | Helligkeit/Klassen-Lift messbar unverändert (22,1 % Beleg-Shot, Szene 56,8, warm 2,9 %, bright 0,7 %), kein Washout/Tag-Look. Zielbild-Nähe weiter schwach (Teal 0 % vs 9,3 %, kein Pilzglühen), aber kein Rückschritt. Michelson 0,795→0,707 und p02 12→18 **nicht interpretierbar** (Frames nicht identisch). |

**Gesamt 4,1 → PASS.** „Der Hebel ist echt und sauber: kein Neon mehr, helle
Klassen ruhiger, Helligkeit unangetastet. Der einzige Abzug ist die
Kernbehauptung ‚gerichtet': technisch wahr, bei 1:1 nicht ablesbar, Treant ohne
Richtung."

### AD-Nachbesserungen (nicht blockierend, Folgekarte)

1. Warmen Saum heller: `BILLBOARD_RIM_WARM_COLOR` → ca. [0,78/0,33/0,13]
   (≈#e09a5c) bzw. Warm-Anteil der `BILLBOARD_DARK_EDGE_STRENGTH` 0,09 → 0,11;
   Ziel Warm/Steel-Luma-Verhältnis ≥ 1,8× (heute ~1,3×), damit die Lichtseite
   auch bei 43–58 px als hellere Kante liest. **Nicht in dieser Lane umgesetzt**
   (Supervisor-Bremse: kein weiterer Shader-Edit ohne neue Messung; R1 trägt
   das Tor ohnehin nicht).
2. Treant-Kappen: bei |n.y| < 0,25 den Warm-Anteil über `lfLightY` statt `n.xy`
   gewichten (flache Bevel-Normale liefert sonst überall Steel).
3. A/B aus **identischem Frame** rendern (Seed/Frame einfrieren) — heute steht
   der Laternenpfosten vorher links, nachher rechts vom Helden.

### Beleg-Defekte (ehrlich benannt)

- `m11-helligkeit-h5-vorher-kontaktbogen.png` enthielt nur **3 Klassen**
  (mudling/crow/bat), weil der Beleg-Nachlauf (`--merge`, 3 Klassen) den Bogen
  des vollen Vorher-Laufs überschrieben hat. Datei umbenannt in
  `…-vorher-kontaktbogen-beleg3.png`; der vollständige Vorher-Bestand sind die
  30×4 Einzel-PNGs + `vorher/probe.json` in
  `~/games/.evidence/m11-helligkeit-h5-rim-gerichtet/vorher/`.
- Probe-`gates`-Feld: `{"fehler":"ReferenceError: albedo is not defined"}` —
  Gates aus denselben JSONs mit `~/tmp/m11-h5-gates.mjs` nachgerechnet
  (`nachher/gates.json`). Probe-Budget 2/2 erschöpft, kein dritter Edit.

## Abnahme-Bilanz

| Kriterium | Ergebnis |
|---|---|
| AD >= 4/5 | **PASS 4,1** |
| `bodyMed <= ringMed+25` und `<= 110`, dunkle Klassen | **PASS 112/112** (Vorher 112/112; max Körper 76,9/255) |
| `innerStd >= Vorher − 0,5` (>=90 %) | **nicht entscheidbar** — Lauf-Bistabilitaet belegt (gleicher Code: Median 0,58, Max 5,81) |
| neue R1 (dEdge belichtet / dMed unbelichtet, >=80 %) | **FAIL 67,0 %** (Vorher 69,6 %) — Körper-Lift-Hebel, nicht der Saum; blockiert als Teilpunkt |
| helle Klassen bytegleich ±0,5 | **nicht entscheidbar** — Frames vorher/nachher nicht identisch (Skeleton 3 Läufe: 97,7/97,8 stabil, Vorher 105,8 = Frame-Differenz); Code: Gate 0 / Faktor 1,0 |
| beide Auflösungen gemessen | **PASS** 1280×720 + 2560×1600 (2560 nach `page.goto`-Timeout als eigener Prozess) |
| 0 JS-Fehler | **PASS** in allen Läufen |
| build / tsc / Tests | **PASS** `npm run build` rc=0, `npx tsc --noEmit` rc=0, `npx vitest run` **6240 passed / 1 skipped** (577 Dateien) |
| Draw-Calls +0, fpsMin | Draw strukturell **+0** (nur Fragment-Arithmetik im bestehenden Material, keine Meshes/Texturen/Passes). fpsMin nicht separat gemessen (kein render3d-Perf-Harness in diesem Worktree); keine perf-relevante Änderung. |

## Offene Punkte

1. **R1-NEU** (67,0 % < 80 %) bleibt offen. Der Saum ist eine Kanten-Änderung;
   R1 hängt am Körper-Lift. Hebel unverändert aus der Vorlane: `post.ts`-
   Schulter-Knie (+8 Luma, fremde Datei) oder Tor-Neudefinition. Kein Lift in
   dieser Lane (Lead-Verbot).
2. Warm-Saum-Stärke/Treant-Richtung (AD-Punkt 1–2) als Folgekarte.
3. Stand-Messung braucht einen identischen Frame je A/B **und** einen
   Laternen-/Spieler-Pin, sonst sind Ring-/Körper-Mediane zwischen Läufen
   bistabil (belegt in K4).
4. Probe-Gate-Block (`albedo`-ReferenceError) und der 3-Klassen-Vorher-Bogen
   sind Werkzeugschulden der nächsten Probe-Generation.
