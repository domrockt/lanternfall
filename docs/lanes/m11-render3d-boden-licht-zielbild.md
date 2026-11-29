# Lane m11-render3d-boden-licht-zielbild

Boden dunkel/torfig mit Moos-Inseln + warmer Laternenkreis des Helden — Dom 2026-11-29T09:45Z Punkt 2+3 (Wünsche von Dom.md Z.364-366) + ZIELBILD (`~/games/coding-brain/Wissen/zielbild/ZIELBILD.png`), v2-Leitfaden §6.2 (Laterne warm, Mond kühl, Toon-Lambert 3 Stufen).

## Karten

| Karte | Commit | Inhalt |
|---|---|---|
| K1 Baseline-Probe | `0e827387` | Probe-Skript + Vorher-Messung + ZIELBILD-Bandverifikation |
| K2 Umsetzung | `1d03bf9f` | Torf-Boden (worldfield.ts) + Laternenkreis (worldfield.ts/lights.ts) |
| K3 Tests + Nachweis | (dieser Commit) | tests/render3d-boden-licht.test.ts + Nachher-Gate + Kontaktbogen |
| K4 Doku + .lane-done | (letzer Commit) | diese Datei + `.lane-done` |

## Final gültige Zielband-Werte (an der ZIELBILD-Datei selbst verifiziert, K1)

Gemessen mit `node scripts/m11-boden-licht-probe.mjs zielbild` (reine JS-PNG-Dekodierung),
Beleg: `~/games/.evidence/m11-render3d-boden-licht-zielbild/zielbild-bands.json`:

- **Unbelichteter torfiger Boden:** Luma 19–24 %, warm (R > B) — `#4f392b` (torfig, 23,8 %) und `#2f3326` (oliv-torfig/Moos-Patch, 19,3 %). Das Briefing-Band (#2b2724–#3a332c, 15–25 %) ist damit bestätigt; die untere Luma-Hälfte des Bands tritt im ZIELBILD nur in verschatteten Ecken auf.
- **Boden im Lichtkreis:** Luma 47–54 %, kräftig warm — `#a96e3b`–`#c48041`. Briefing-Band (#8a5a30–#a9743f, 40–55 %) bestätigt.
- **Lichtkreis-Durchmesser:** 21,1 % Bildbreite (Kriterium: Spalten mit Luma ≥ 40 % im Bodenband 35–90 % Bildhöhe, Lücken-Toleranz 8 px für Figuren). Dom-Ziel fürs Spiel: 15–20 % — bewusst etwas enger als das ZIELBILD selbst.

## Ist → Ziel → Nachher (Game-Entry, 1280×720 nativ, Kamera „game“)

Belege: `~/games/.evidence/m11-render3d-boden-licht-zielbild/boden-licht-{before,after}.json` (+ PNGs), Probe:
`node scripts/m11-boden-licht-probe.mjs --label before|after --gate` (ohne flock — keine FPS-Messung).

| Metrik | Vorher (K1) | Nachher (K3-Gate) | Zielband |
|---|---|---|---|
| Unbelichteter Boden, Luma | 12,2–16,1 % | **19,2–23,1 %** | 15–25 % |
| Unbelichteter Boden, Farbe | `#0f241d`–`#1c2e1f` (GRÜN, G > R) | **`#30322a`–`#3f3b2e` (torfig, R > B)** | warm, R > B |
| Boden im Lichtkreis, Luma | 16,6–28,5 % | **42,0–42,5 %** | 33–55 % |
| Lichtkreis-Wärme R−B | ≤ 6 | **88–94** | ≥ 30 |
| Kreis-Durchmesser | 8,9 % (nur Glow-Sprite) | **15,2 % Bildbreite** | 15–20 % |
| Bild-Luma-Mean / P02 / P98 | 14,6 / 6,4 / 44,1 % | 22,2 / 7,8 / 42,9 % | Mean niedrig, Kontrast hoch (Michelson 0,69) |
| JS-Fehler / Renderer | 0 / Mesa Intel(R) Graphics (RPL-S) | 0 / Mesa Intel(R) Graphics (RPL-S) | Pflicht erfüllt |

Gate komplett PASS (5/5-Checks im Probe-JSON `gateResults`).

## Umsetzung (K2-Hebel)

- `src/render3d/worldfield.ts` (TERRAIN_FRAG):
  - Nahband-Tonziel = `TORF_TINT.tone` (`#4f392b`/`#2f3326`, direkt aus der ZIELBILD-Messung), per Template injiziert. Die Uniforms `uMoorNight/uMoorDark` bleiben bewusst auf PAL 28/29 (fremder Uniform-Verdrahtungs-Pin `tests/render3d-moor-palette.test.ts`, dort semantisch ungenutzt); der Luminanz-Kompressionsmechanismus (moor-palette/nahband-Lanes) ist unverändert.
  - Torf-Multiplikator für den Fern-Pfad (`TORF_TINT.base/baseLight`), im Nahkern auf neutral gemischt (`moorW`) — das Tonziel trägt dort die ganze Farbe.
  - Moos-Inseln: `smoothstep(0.32, 0.62, vW0.z + 0.30·vW0.w)` (Splat-Gewicht Moos+Gras) mischt den grünlichen Insel-Tint `TORF_TINT.moss` — Inseln bleiben grüne Ausnahme, Grund torfig.
  - Terrain-Ramp 0.9/0.78 → **1.35/1.05** (`TERRAIN_RAMP`): die Post-Kette dimmt ~35 % (Gate-Messung K2-Iteration 2); ohne Anhebung bleibt der Boden bei 12–14 % statt 15–25 %.
  - Mond-Grundtint `(0.85,0.95,1.1)` → **`(1.02,1.0,0.93)`** (`MOON_GROUND_TINT`): vorher kippte das Torf-Tonziel ins Blaue (K2-Messung: R29/B32). Der Mond selbst (DirectionalLight, Richtung, Farbe) ist unangetastet.
  - `lanternTerm`: vorher Radius 12 m linear ×0,85 = Flutlicht über das ganze Sichtfeld → jetzt **R = 2,45 m, quadratischer Ease-out `1−(rho/R)²`** (horizontaler Abstand zur Laternen-Achse — der Kreis liegt auf dem Boden), Gain **1,75** (`LANTERN_GROUND_GAIN`), Warm-Mix im Kreis orange (`1.35, 1.0, 0.58`). TS-Spiegel: `lanternGroundFalloff()`.
- `src/render3d/lights.ts`: Glow-Sprite 0,95→**0,42** m, Opacity 0,9→**0,6** (Dom: „Held klar sichtbar, nicht überstrahlt“; ZIELBILD-Laternenkern ≈ 4 % Bildbreite; art-director R1-FAIL „Held = Glow-Blob“ → K2-Zwischenstand 0,62/0,8 weiter reduziert). `LANTERN_RADIUS = 12` bleibt unverändert als Radius der Material-Reaktion (fremde Lane-Pins: player-light, glow-punktlicht). Keine Nebel-/Himmel-Änderung, Mond unangetastet, PointLight-Reaktion unangetastet.
- `water.ts` NICHT angefasst (Wasser-Regression der worldfield-water-anim-Lane bleibt grün; Anker-Pins in tests/render3d-boden-licht.test.ts).

## Tests (K3)

`tests/render3d-boden-licht.test.ts` — 14 gepinnte Tests: Tonziel-Hex + Luma-Band + Wärme, Moos-Insel-Fenster, 1:1-Shader-Injektion (inkl. `TERRAIN_FRAG_SRC`-Export), Radius/Gain/Ramp, Falloff-Form (1 am Zentrum, 0 am Radius, konkav), analytische 40-%-Kontur ≈ 15–20 % Bildbreite, lit/unlit-Verhältnis ≈ ZIELBILD (2,2–2,6), Mond-Tint neutral-warm, Nah-Nebel-Hebel unverändert, water.ts-Foam-Konstanten unverändert.

## Abnahme-Belege

- Kontaktbogen (in git): `shots/abnahme/m11-boden-licht-zielbild-kontaktbogen.png` (ZIELBILD | Spiel Game-Kamera), Spiel-Shots `shots/abnahme/m11-boden-licht-after-{game,nah}.png`.
- Mess-JSONs/PNGs (nicht in git): `~/games/.evidence/m11-render3d-boden-licht-zielbild/`.
- WebGL-Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig, kein SwiftShader.
- tsc rc=0, build rc=0, 342/342 Test-Files (3664 Tests) grün, 0 JS-Fehler im Probe-Lauf.

## Iterations-Historie (Supervisor-Limit 3, eingehalten)

1. Iteration 1 (smoothstep R=1,6, Torf-Multiplikator): Gate FAIL — Post dimmt ~35 %, kühler Mond-Tint kippt ins Blaue, Kern zu schmal.
2. Iteration 2 (Terrain-Mid 1,35, Gain 1,2, Ease-out, Mond-Tint neutral-warm): unlit PASS, lit 28–33 %, Kreis 5,8 %.
3. Iteration 3 (Gain 1,75, R 2,0→2,45 nach Gate 12,3 %, Messrechtecke in den Pool korrigiert): **Gate 5/5 PASS.**

## Kontrolleure

- **Reviewer (K3): PASS** — kein kritischer Befund; water.ts/GAME.md-Scopes per `git diff` verifiziert, Pins als echt beurteilt, flaky elite-rim-Heap-Test isoliert 11/11 grün. Soll-Befunde umgesetzt: `LANTERN_WARM_TINT`/`TORF_TINT.mossGrassWeight` als geteilte Konstanten (keine Duplikate mehr), Testtitel „Ableitung stetig“ korrigiert, Modell-vs-Mess-Diskrepanz (19,4 % analytisch vs. 15,1–15,3 % gemessen) im Test kommentiert, Gate auf dem finalen Stand neu gemessen.
- **art-director R1: FAIL** — Boden/Kreis-Kriterien 3,5–4,5 (Zahlen ok), aber „Held als Glow-Blob unlesbar“ (Note 2). Korrektur: Glow 0,62→0,42 m / Opacity 0,8→0,6 (Commit 3e6d420e). Rest-Befund Held-GRÖSSE (~10 px = 1,4 % Bildhöhe) ist geometrisch nur über die Lane m11-render3d-kamera-zielbild lösbar (Dom Punkt 1: Held 8–10 % Bildhöhe) — Bedarf in `/home/ai/games/.dispatch/requests.md` eingetragen. Runde 2 mit Scope-Abgrenzung angefragt.

- **art-director R2: PASS** (Noten 4 / 4,5 / 4,5 / 4,5; „Held lesbar im Kreis“ → kehrt zur Kamera-Lane, blockiert nicht) — Boden + Laternenkreis erfüllen die bindenden Zielwerte messbar und sichtbar. R1-FAIL „Held = Glow-Blob“ durch Glow 0,42 m/0,6 behoben (Eigenmessung R2: Halo ≈ 2,3 % Bildbreite, kein „Licht verdeckt die Quelle“ mehr; Kreisanker horizontal zentriert, Einwand zurückgezogen). Hinweis (nicht blockierend): Nah-Shot-Glow-Ring nach dem Kamera-Lane-Merge einmal mitbewerten.

## Offene Punkte / Grenzen

- **Kamera-Lane-Abhängigkeit:** Kreis-% und „Held klar sichtbar“ hängen an der Game-Kamera (dist 14, fov 25 → ~11 m Sichtfeld). Die Lane m11-render3d-kamera-zielbild (Sichtfeld 18–22 m, Held 8–10 %) ist noch nicht gemergt; nach ihrem Merge kann der Kreis-Anteil unter 15 % fallen und muss ggf. über `LANTERN_GROUND_RADIUS_M` nachgezogen werden (Formel im Test „40-%-Luminanz-Kontur“ gepinnt).
- Hero-Größe (~1,4 % Bildhöhe) ist Scope der Kamera-Lane — hier nicht bearbeitet.
- Fern-Pfad (overview > 44 m) behält den alten grünlichen Torf-Multiplikator (moorW → 0); das ZIELBILD-Kriterium betrifft nur das Game-Sichtfeld.
- `moorToneNearCompress()` (TS-Spiegel der nahband-Lane) spiegelt den Mechanismus mit den ALTEN PAL-Zielen; das Torf-Ziel ist über `TORF_TINT.tone` + Shader-Injektions-Pin abgedeckt.
- Prop-/Detail-Materialien reagieren weiterhin im 12-m-Radius (Material-Reaktion fremder Lanes, unangetastet) — im Game-Shot nicht störend, bei Bedarf Folge-Karte.
