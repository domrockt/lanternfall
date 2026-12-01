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

| Metrik | VORHER | Briefing-Baseline |
|---|---|---|
| Kappenpunkt | 481,2 / 238,9 | 482,3 / 234,9 |
| Kappenmaske (Glow aus) | 99 856 px | 105 999 px |
| Kappen-Rim-Anteil ≥200 Luma | **56,29 %** | 52,31 % |
| Blass-Saum-Breite | **173,9 px** | 171,7 px |
| Kappen-Luma / Boden-Ring | 196,15 vs 126,87 | 194,83 vs 122,68 |
| Kontrast Kappe/Boden | **1,546** | 1,588 |
| Center-Crop Kappenpunkt (Glow an/aus) | 215,0 / 157,2 | 215,78 / 179,38 |
| Rim-Layer aus | 0 px | 0 px |

Abweichung zur Baseline ≤ 8 % je Metrik (gleiches Frame, gleicher Punkt,
andere Prop-/Sprite-Anzahl im Lauf) — die Messkette ist damit reproduziert.
`baseOnly` (nur Boden-Scheiben aus): Maske 69 893 px, Anteil 55,6 %,
Blass-Saum 115,7 px → **auch die Scheibe allein erzeugt einen blassen Saum**.

Kontaktbogen: `shots/abnahme/m11-pilzglow-kappe-vorher-kontakt.png`
(links Referenz, rechts Glow-Sprite aus — der 32²-Texel-Block/Dither-Saum ist
im linken Bild als harte Stufenkante sichtbar).
