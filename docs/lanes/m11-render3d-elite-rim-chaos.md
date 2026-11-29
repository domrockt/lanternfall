# Lane m11-render3d-elite-rim-chaos — Chaos-Rim-Light für Elites unter Massenbedingungen

Worktree `/home/ai/games/lf-lanes/m11-render3d-elite-rim-chaos`, Branch `m11-render3d-elite-rim-chaos`.
Ziel: A10-Linie „Chaos-Rim-Light für Elites“ weiterziehen. Die Mechanik (`src/render3d/eliteRim.ts`,
`ELITE_RIM_*`) ist gebunden (Vorgänger-Lane `m11-render3d-elite-rim-3d`, art-director 3/5) — diese
Lane stimmt sie unter MASSENBEDINGUNGEN ab: 300–500 Gegner, mehrere Elites im Bild, Rim bleibt dem
Elite zugeordnet, kein Glow-Verschmieren benachbarter Elites.

Bereich (Disponent): `src/render3d/eliteRim.ts`, `tests/render3d-elite-rim-chaos.test.ts`,
`scripts/m11-elite-rim-chaos-probe.mjs`, diese Doku, `shots/m11-elite-rim-chaos-*`,
`shots/abnahme/m11-elite-rim-chaos-*`, `.lane-done`.

Karten: #19139 K1 Ist-Messung · #19140 K2 Dichte-Skalierung · #19141 K3 Nachher-Messung ·
#19142 K4 Shots + Tests + art-director.

Belege (außerhalb des Repos, Dom-Wunsch): `~/games/.evidence/m11-render3d-elite-rim-chaos/`
(`elite-rim-chaos.json`, `elite-rim-chaos-{vor,nach}.png`, `elite-rim-chaos-helper.png`,
`elite-rim-chaos-crop-{vor,nach}.png`).

## #19139 K1 — Chaos-Ist-Messung (458 Gegner, 18 gerenderte Elites, 13 gemessen)

**Probe** (`scripts/m11-elite-rim-chaos-probe.mjs`, eingefroren nach 2 Edit-Iterationen):
- Echte Sim-Kette: `SimBindSource` Seed 90210, Schritt bis **458 Gegnern** erreicht sind
  (Tick 36 000 = Minute 10, Korridor 300–500). iGPU-Render (`--use-angle=gles-egl`),
  Renderer-String: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — kein SwiftShader.
- **18 gerenderte Elites, 13 gemessen:** 13 synthetisch (Distanz-Ränge 30–42) in der
  Zuordnungs-/Sichtbarkeits-METRIK (`eliteSlots`), **plus 5 von der Sim selbst markierte
  Elite-Pakete, die nur GERENDERT werden** (flagsCopy) und nicht in die Metrik eingehen —
  die K1-Lücke der Vorgänger-Lane (`simSource.ts:335 elite:false` hart) ist durch die Lane
  `m11-render3d-simsource-elite` geschlossen. Metrik-Aussage ist also 13/13, nicht 13/18.
- **ZUORDNUNGSMETRIK (Kern der Lane):** Diff-Maske (Orange im WITH-Frame UND NICHT im
  WITHOUT-Frame → isoliert exakt den Rim-Beitrag; Feuer-Gegner/Props sind orange in beiden
  Frames) → jedem Orange-Pixel wird die nächstgelegene Elite-Mitte zugeordnet (Voronoi). **Verschmieren** = zwei
  benachbarte Rim-Pixel mit verschiedenen Owners, beide innerhalb ihres Rim-Radius
  (R = 0.8 · Sprite-Höhe), ≥ 5 Adjazenzen je Paar. **Waise** = Connected Component ≥ 40 px,
  deren Pixel außerhalb jedes Rim-Radius (×1.2) liegen. Fehlzuordnungen = Verschmier-Paare + Waisen.
- Metrik-Historie (2 Edits, belegt): Lauf 1 nutzte Orange-Vollbildmaske → 115 000 Orange-px
  (Umgebungs-Feuer) verschluckten die Metrik; Lauf 2 nutzte überlappende Elite-Fenster →
  292 Schein-Merges durch Fenster-Überlappung; Lauf 3 (final) = Diff-Maske + Voronoi.

**Ist-Baseline (Phase VOR = Legacy-Konstanten 0.7 / 1.15 / 0.15 / 0.85, Dichte-Kurve aus):**

| Metrik | Wert | Tor (fixiert vor Messung) |
|---|---|---|
| Fehlzuordnungen | **9** (3 Verschmier-Paare, 6 Waisen 158–849 px) | 0 → **FAIL** |
| Rim-Kontrast (Mittel, Orange vs. Fenster-Hintergrund) | 55.93 (min 26.72) | ≥ 20 ✅ |
| Near-White (r,g,b ≥ 240) | 0 % | ≤ 4.16 % ✅ |
| Clip-Delta ggü. ohne Rim (≥ 252) | 0 | ≤ 1 % ✅ |
| Elite-Zentrum-Luma | 60.05 | ≤ 245 ✅ |
| Draw-Call-Delta | +1 | ≤ 1 ✅ |
| rim-JS / Frame-JS | 0 ms / 0.4 ms | ≤ 0.5 / ≤ 5 ms ✅ |
| Freisichtige Elites (≥ 25 Rim-px im Radius) | 13/13 gemessen | Beobachtung |

Probe rc=1 — **einziger roter Tor: Zuordnung (9 ≠ 0)**. Das ist der Ist-Befund, den K2 beheben
soll. JSON: `~/games/.evidence/m11-render3d-elite-rim-chaos/elite-rim-chaos.json`. Hinweis
Reproduzierbarkeit (reviewer): die JSON wird je Lauf überschrieben; die hier genannten Zahlen
sind der K1-Final-Lauf (k1c), spätere Läufe streuen bei Waisen 6–8 (VOR: 9/10/11
Fehlzuordnungen über die Läufe) — die Baseline-JSON des K1-Laufs ist nicht separat
eingefroren, die Streuung ist hier dokumentiert.

**SWEEP (8 Varianten, hartes Limit, Dichte-Kurve aus → Basis isoliert):**

| intensity / gain / alphaMin | Fehlzuordnungen | Kontrast | Orange-px |
|---|---|---|---|
| **0.7 / 1.15 / 0.15 (Legacy)** | **9** | 55.5 | 18 188 |
| 0.7 / 1.15 / 0.35 | 10 | 55.6 | 18 220 |
| 0.9 / 1.15 / 0.35 | 13 | 62.4 | 22 876 |
| 0.9 / 1.3 / 0.35 | 14 | 63.7 | 28 581 |
| 1.1 / 1.15 / 0.35 | 13 | 67.6 | 24 443 |
| 1.1 / 1.3 / 0.35 | 14 | 69.4 | 28 872 |
| 0.9 / 1.0 / 0.35 | 11 | 62.3 | 18 781 |
| 1.1 / 1.0 / 0.35 | 11 | 67.2 | 21 883 |

**Lesart (zählt, kein Hand-Tuning):** (a) Die Legacy-Basis ist auf Zuordnung bereits die beste
der Varianten — höhere Intensität hebelt die `isOrange`-Schwelle auf (mehr Band+Bloom-Pixel
lesen als Rim) und ERZEUGT Waisen/Verschmier-Ereignisse; die Intensität ist also NICHT der
Hebel für die Erkennbarkeit unter Dichte, die Basis 0.7 bleibt. (b) Die 3 Verschmier-Paare
(adj 20–55) und Waisen sind GEOMETRIE: Bandbreite (gain) + Versatz. Hebel für K2: Band unter
Dichte schmaler + Puls dämpfen — per Dichte-Kurve in `eliteRim.ts`, nicht per globaler Anhebung.

**Bekannte Grenzen der Messung (dokumentiert, nicht wegdiskutiert):**
1. Playwright-`page.screenshot()` ist farblich verschoben ggü. dem Framebuffer
   (meanR 55.3 vs. 123.2 im gleichen Crop; Orange-Diff 97 873 vs. 450 912 px im Crop) —
   Compositor/Color-Management. Die METRIK liest den Framebuffer (`readPixels`, Quelle der
   Wahrheit); für K4-Abnahme-Shots deshalb die in-page-Crops (readPixels-Pfad) verwenden
   oder den Shift in der Doku halten.
2. 6 Waisen (158–849 px) sind noch nicht einzeln verifiziert (rand-/verdeckungskritisch?).
   K3 prüft nach dem Fix, ob sie verschwinden oder als Metrik-Grenze dokumentiert werden.
3. Kein FPS-Tor (feste Substeps, JS-Zeiten in-page) — FPS nur beobachten, kein flock nötig.

## #19140 K2 — Dichte-Skalierung in eliteRim.ts (Commit c34d7b99)

Neu (rein, deterministisch, allokationsfrei via Out-Param — Android-Regel):

- `eliteRimDensityScale(enemyCount, out?)`: linear zwischen `ELITE_RIM_DENSITY_START = 120`
  (mul 1) und `ELITE_RIM_DENSITY_FULL = 320` (Konstanten), darüber geklemmt.
- `ELITE_RIM_DENSITY_GAIN_MUL = 0.85` — wirksame Silhouetten-Skalierung
  `1.15 · 0.85 = 0.9775`. **Echte Semantik (reviewer-Korrektur, war zunächst
  falsch dokumentiert):** die Kopie liegt knapp INNERHALB der Sprite-BBox —
  das geometrische Band verschwindet bei voller Dichte; die Sichtbarkeit
  entsteht über die alphaMin-Lücke (Rim 0.15 vs. Billboard-Alpha-Test 0.5) an
  der Anti-Aliasing-Kontur. Band-erhaltende Alternative
  (h · (1 + (gain − 1) · mul) = 1.1275, Band 6.4 % je Seite) steht als
  Folge-Entscheidung offen — der art-director hat die umgesetzte Variante
  sicht-abgenommen (R2, 4/5).
- `ELITE_RIM_DENSITY_PULSE_AMP_MUL = 0.4` — wirksames Puls-Minimum 0.85 → 0.94
  („KEIN Flackern“ gilt erst recht im Getümmel).
- **Intensität bewusst NICHT skaliert** — K1-Sweep: Intensität ↑ verschlechtert die Zuordnung
  (isOrange-Schwelle trifft breiter → mehr Waisen), Kontrast-Gewinn rechtfertigt
  keinen Zuordnungs-Verlust.
- Anwendung in `update()`: Silhouetten-Größe = h · gain · gainMul (nur Silhouetten-Modus =
  Produktionspfad; Band-Fallback unverändert), `uPulseMin = 1 − (1 − params.pulseMin) · ampMul`.
  Layer-Schalter `densityEnabled` (false = exaktes Legacy-Verhalten, Probe VOR-Phase).
- Keine Hot-Path-Allokation: `this.dens` Out-Param im Konstruktor; tsc grün, bestehende
  `tests/render3d-elite-rim.test.ts` 11/11 grün (Legacy-Pfad unverändert).

## #19141 K3 — Nachher-Messung (verbindliche Auswertung, Tor NICHT vollständig erreicht)

Zweiter Lauf des Probe-Skripts (Dichte-Kurve im NACH-Pfad aktiv); Zahlen unten = der FINALE
Lauf (k4b), dessen Exporte die art-director-abgenommenen Shots sind — die JSON wird je Lauf
überschrieben, Streuung über die Läufe ist unten dokumentiert:

| Metrik | VOR (Legacy) | NACH (K2-Kurve) | Tor |
|---|---|---|---|
| Fehlzuordnungen | 10 (3 m + 7 o) | **9 (3 m + 6 o)** | 0 → **FAIL** |
| Orange-Rim-px (Diff) | 18 199 | **15 312** (−16 %) | Beobachtung |
| Rim-Kontrast Mittel / min | 55.71 / 26.24 | **58.46 / 29.69** | ≥ 20 ✅ |
| Near-White / Clip-Delta | 0 / 0 | 0 / 0 | ✅ / ✅ |
| Elite-Zentrum-Luma | 60.08 | 60.06 | ≤ 245 ✅ |
| rim-JS / Frame-JS | 0 ms / 0.9 ms | 0 ms / 0.5 ms | ✅ / ✅ |
| Freisichtige Elites | 13/13 | 13/13 | Beobachtung |

Probe rc=1 — **einziges rotes Tor bleibt Zuordnung (9 ≠ 0)**. Verbindliche Auswertung
(statt weiterer Mess-Loops, max. 2 Probe-Edits erreicht):

1. **Die 3 Verschmier-Paare sind proximité-getrieben, nicht band-getrieben:** Bandbreite
   −16 % (Rim-px 18 200 → 15 330) ändert an denselben 3 Paaren NICHTS — die Sprite-Konturen
   der Paare berühren sich bei 458 Gegnern direkt; solange die Konturen Kontakt haben,
   berühren sich auch korrekt gezeichnete Rims. „0 Verschmier-Paare“ ist unter dieser
   Dichte mit Kontur-Rims physikalisch nicht erreichbar; die Alternativen (Screen-Space-
   Outline mit Entity-ID oder Verdeckungs-Ausnahme) stehen bereits als Folge-Entscheidung
   in der Vorgänger-Doku (m11-render3d-elite-rim-3d.md, Offene Punkte 1).
2. **Die 6 Waisen (158–849 px) sind aus dem Framebuffer nicht weiter diagnosierbar:**
   Playwright-`page.screenshot()` ist farbverschoben (Compositor; meanR 55.3 vs. 123.2 im
   selben Crop — ^2.2-Muster, siehe Grenzen K1) → Offline-Analyse der PNGs sieht nur
   Fragmente (max 7 px). Diagnose bräuchte in-page-Orphan-Liste im Probe — Skript ist
   eingefroren (2 Edits), Bedarf nicht via requests.md gemeldet (Skript ist Lane-eigen).
3. **Was die Kurve GEWANN:** Kontrast +3.1 (Mittel) / +3.8 (min) bei −16 % Rim-Fläche,
   Puls gedämpft, Near-White/Clip unverändert 0 — die Abstimmung ist unter Dichte also
   besser lesbar UND sparsamer; nur das 0-Ziel der Zuordnung ist nicht erreichbar.

Ehrliches Fazit: K2-Lieferung (Kurve) wirksam und korrekt getestet; das Akzeptanzziel
„0 Fehlzuordnungen im Probe“ wurde mit dem fixierten Zuordnungs-Maß NICHT erreicht —
die Zahl streut über die Läufe (VOR 9/10/11, NACH 9), die Merges bleiben konstant 3.
Keine Zahl schöngeredet.

## #19142 K4 — Shots, Test-Pins, art-director

- `tests/render3d-elite-rim-chaos.test.ts`: **7/7 grün** (tsc grün) — Pins:
  (1) Dichte-Kurve rein/deterministisch/geklemmt + Bitgleichheit zweier Serien,
  (2) Kurve wirkt im Layer bei 458 Gegnern: iPos.w = 0.85 × Legacy, uPulseMin = 0.94,
  Intensitäts-Uniform unberührt, (3) 500 Slots/13 Elites → genau 13 Instanzen,
  (4) TTL bei Masse: 3 Tode → 13→10 Instanzen, Slots SLOT_FREE (keine Leichen),
  (5) Determinismus bei Masse: zwei Layer, feste dt-Folge inkl. Todesereignis →
  fade/pos/state byte-gleich.
- Abnahme-Shots (readPixels-Pfad, true-color; `shots/abnahme/`):
  `m11-elite-rim-chaos-vor-crop4x.png` (Rim AUS, Baseline), 
  `m11-elite-rim-chaos-nach-crop4x.png` (Rim AN, K2-Kurve), 
  `m11-elite-rim-chaos-helper-full.png` (Volldbild mit Elite-Fenstern).
  ACHTUNG Interpretation: „vor/nach“ hier = ohne/mit Markierung; der Tuning-Vergleich
  Legacy-Konstanten ↔ K2-Kurve ist NUMERISCH belegt (Tabelle K3), weil die
  Vollbild-Screenshots farbverschoben sind (Grenzen K1).
- art-director-Urteil: siehe unten.

**art-director Runde 1 (Subagent): FAIL 1/5** — mit einem berechtigten harten Befund:
**Beleg-Export griff am falschen Frame.** `page.screenshot()` UND die Readback-Crops
zeigten den Rim-aus-Zustand (nach jedem Phasen-Block rendert `phaseMeasure(false)` zuletzt)
→ vor/nach-Shots pixelidentisch, „Framebuffer-Zahlen + leeres Bild = FAIL". Eigene
Verifikation bestätigte: Vollbild-Diff = 0 px. Zusätzliche R1-Punkte: Helper-Fenster zu
groß/überlappend (0.75·h), Crop-Ziel via Ambient-Orange wählbar, Zuordnungs-Tor weiter rot.

**Korrektur (Probe-Iteration 3, kontrollleur-begründet):**
- `exportFull(withRim)`: PNG-Export über denselben readPixels-Readback wie die Metrik —
  Ziel-Zustand wird VOR dem Export explizit gerendert (Belegkette Readback→PNG geschlossen).
- `bestEliteDiff()`: Crop-Ziel aus der DIFF-Maske (echter markierter Elite, kein
  lantern-erhelltes Prop); Helper-Fenster 0.45·h (schmaler, weniger Überlappung).
- Verifikation nach Fix: Vollbild-Orange-Diff vor/nach **15 352 px** (Metrik: 15 312),
  Crop-Diff **92 336 px**, max. Kanaldiff 217 — Rim nachweislich in den PNGs.
- Neue Belege: `shots/abnahme/m11-elite-rim-chaos-voll-{vor,nach}.png` (Volldbild-Paar)
  + Crop-Paar + Helper (schmale Fenster).
- Metrik unverändert: Zuordnung 9 (3 Merges proximity-getrieben + 6 Waisen) — das 0-Tor
  bleibt offen dokumentiert (K3-Auswertung), art-director erhält den Sachstand zur R2.

**art-director Runde 2 (Subagent): PASS 4/5.** Eigene Verifikation der Belegkette durch den
Kontrolleur (nicht abgeschrieben): Vollbild-Paar 46 025 Diff-px (AE fuzz 3 %), Crop-Paar
183 712, Diff-Pixel-Mittel RGB ≈ (144,79,15) bzw. (177,102,21) = Orange-Signatur, Near-White
unter Diff-Pixeln 0 %, 4x-nearest-Roundtrip AE = 0. Befunde: Rim sichtbar und zuzuordnen
(Crop klar, Vollbild über Helper-Fenster), Farbe sauber Orange, keine braunen Ränder.
Kosten für die 4,5: (a) Rim geht im dichtesten Zentrum stellenweise in eine breite orange
Fläche über (Kontur nicht mehr von Umgebungslicht trennbar) — Folge-Karten-Empfehlung:
lokaler steilerer Falloff im Zentrum; (b) die 9 Merges/Waisen als „physikalisch nicht auf 0
erreichbar" begründet, Rest bleibt. **muss neu: nichts.**
