# Lane m11-render3d-gras-optik-r3

**Auftrag (Briefing):** Gras-Optik von AD **3,7/5** (R2, gemergt `de20119a3`) auf das Tor
**4,0/5** heben — **genau** mit der Must-fix-Liste des art-director aus
`docs/lanes/m11-render3d-gras-optik-r2.md` (Z. 264-269). Kein neues Konzept, keine neue
Farbrichtung: R2 ist farblich PASS (R/B innen 1,45 / aussen 0,99), offen ist die **FORM**.

Must-fix (woertlich):
1. Fuss trapezfoermig tapern (unterste Zeile Eckpixel weg, keine harte Unterkante) statt
   2-Zeilen-Rechteck-Platte.
2. Hoher Tussock max. 1-2 Fusszeilen / 2 px mit ueberhaengendem Faecher (heute 3-4-px-Posten).
3. Archetyp-Kontur statt -Skalierung differenzieren: breit = waagerecht/gewoelbte Halme,
   hoch = schmal/faserig, mittel = rund.
4. Halmspitzen >= 2 px und mit dem Koerper verbunden (keine 1-px-Einzelpixel = Rauschen).
5. Sub-2-px-Tufts cullen.

**Karten:** #35432 K1 · #35433 K2 · #35434 K3 · #35435 K4.
**Werkzeug:** `scripts/m11-gras-optik-r3-probe.mjs` = Kopie der R2-Probe (R2-Datei unangetastet)
**plus** zwei texturelle Metriken, gelesen aus der LIVE-DataTexture des `grass-mesh`:
`single_px_spikes` (belegte Pixel ohne Pixel darueber und mit <= 1 belegtem 4-Nachbarn =
1-px-Spitze ohne Koerperbindung) und `foot_rect_share` (Anteil der 4 Textur-Varianten, deren
unterste Zeile nicht schmaler ist als die Zeile darueber = gerade Rechteck-Unterkante).
Evidence `~/games/.evidence/m11-render3d-gras-optik-r3/`, Abnahme-Bilder
`shots/abnahme/m11-gras-optik-r3-*`. 640x360, Default-Pfad `?sim=bind`, Spiel-Kamera, Anker-Pose.
Keine FPS-Messung → ohne flock.

**Fester Messrahmen dieser Lane (vor der Messung festgelegt):**
- Vorher (K1, R2-Code) → Nachher (K4, R3-Code), gleiche Probe, gleiche Posen.
- Ziel-Metriken der R3-Lane: `single_px_spikes` **sinkt** gegen Baseline, `foot_rect_share`
  **sinkt** gegen Baseline (Zahl in der Doku), AD-Note 3 Azimut-Crops **>= 4,0/5**.
- R2-Regressions-Gates bleiben hart: green_pct 10-14 · edge_pct >= 5,5 · value_steps >= 5 ·
  Instanzen 3752 +-15 % · Draw-Calls <= 36 · Tris +<= 2 % · fpsMin 640x360 >= 58 ·
  0 JS-Fehler.

---

## K1 — Probe + VORHER-Messung (#35432)

**Stand:** R2-Code auf der Lane-Basis (`3e387c30a`, `grass.ts` == main). Renderer
**ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** — gueltig, kein SwiftShader.
`grass-mesh visible, count 3922` (p0-Serie) / 3775 (Azimut-Lauf), 0 JS-Fehler in allen Laeufen.

**p0-Serie (3 unabhaengige Laeufe, `--label base --runs 3`):**

| Lauf | green | edge | steps | luma | Crop green | Crop edge | Crop steps | p10/p50/p90 | std | dark | Luma-Diff | R/B innen | R/B aussen | Calls | Tris |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| base-r1 | 13,3 | 10,3 | 5 | 35,5 | 12,6 | 4,5 | 5 | 19,3/69,0/122,4 | 35,7 | 25,8 % | 17,9 | 1,267 | 0,949 | 34,6 | 696 378 |
| base-r2 | 13,0 | 10,5 | 5 | 35,0 | 8,6 | 3,9 | 6 | 21,0/68,2/117,9 | 33,9 | 27,1 % | 16,2 | 1,269 | 0,950 | 34,0 | 695 201 |
| base-r3 | 13,0 | 10,5 | 5 | 35,0 | 8,5 | 3,9 | 6 | 20,6/68,1/117,5 | 34,2 | 27,2 % | 15,6 | 1,265 | 0,950 | 34,0 | 695 179 |

**Azimut (3 Posen, `--label azimut --poses 3 --runs 1`):** green **13,0 / 14,0 / 15,2** ·
edge 10,5 / 10,3 / 11,5 · steps 5 / 5 / 5 · Luma-Diff 16,6 / 15,7 / 18,1 · R/B innen
1,261 / 1,253 / 1,166 · aussen 0,951 / 0,926 / 0,969 · Calls 34 / 34,4 / 37,6 ·
Tris 695,3 / 695,9 / 704,4 k.

**Textur-Metriken (Baseline, aus der Live-Textur):** `single_px_spikes = 14`,
`foot_rect_share = 1,0` (4/4 Varianten mit gerader Unterkante).

| Variante | unten px | oben px | gerade Unterkante | Spitzen |
|---|---|---|---|---|
| 0 (breiter Horst) | 8 | 8 | ja | 4 |
| 1 (hoher Tussock) | 4 | 3 | ja | 3 |
| 2 (mittlerer Horst) | 6 | 6 | ja | 3 |
| 3 (mittlerer Tussock) | 5 | 4 | ja | 4 |

**Einordnung (ehrlich):**
- Die Baseline liegt **nicht** auf den R2-Zahlen: green 13,0-13,3 statt 10,6-10,7, luma 35 statt
  55, Instanzen 3922 statt ~3770. Ursache ist der Main-Stand der Lane-Basis (andere Lanes haben
  Licht/Post/Props seit `de20119a3` veraendert; `grass.ts` ist unveraendert). Die Baseline DIESER
  Lane ist der heutige Lauf — verglichen wird R3 gegen genau diesen Stand.
- `green_pct` liegt damit am oberen Torrand: p0-Serie 13,0-13,3 (Tor 10-14 PASS), Azimut
  p1 = 14,0 (Grenze), p2 = 15,2 (**ueber** dem Tor, Szenen-/Pose-Stand, vgl. R2: dort war p2
  mit 37,4 Draw-Calls ebenfalls Szenenzustand). Abnahme-Anker bleibt die p0-Serie; die
  R3-Fixes duerfen green nicht weiter heben (K2/K3 aendern nur Texturform, nicht Platzierung).
- `foot_rect_share = 1,0` und 14 Einzelspitzen bestaetigen die zwei AD-Befunde messbar:
  alle vier Fuesse sind Rechteck-Platten, und es gibt 14 abgeloeste 1-px-Spitzen.

**Belege:** `shots/abnahme/m11-gras-optik-r3-base-r1..r3(-crop3x).png`,
`shots/abnahme/m11-gras-optik-r3-azimut-r1-p0..p2(-crop3x).png`,
`~/games/.evidence/m11-render3d-gras-optik-r3/` (PNG + JSON + summary).
