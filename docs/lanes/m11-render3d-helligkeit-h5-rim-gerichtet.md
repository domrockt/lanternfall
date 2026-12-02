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
