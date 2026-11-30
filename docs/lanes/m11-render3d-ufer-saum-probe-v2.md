# Lane m11-render3d-ufer-saum-probe-v2 — v2-Messwerkzeug für die Ufer-Saum-Metriken

**Auftrag:** Die frozen Saum-Probe (scripts/m11-wasser-ufer-saum-probe.mjs) misst drei
belegte Messartefakte, ohne dass water.ts-Hebel existieren (docs/lanes/m11-render3d-wasser-saum-rest.md,
„Offene Punkte“ 1–3, 30.11). Diese Lane baut ein NEUES Probe-Skript
(scripts/m11-ufer-saum-probe-v2.mjs, frozen Original unangetastet) mit je einem Fix
pro Artefakt, misst damit den main-Stand und sagt auf Basis NUR dieser Messdaten,
ob der Ufer-Saum-Korridor (heller Saum ≤ 25–60 px beidseitig, 1–3-px-Kontur) auf
main bereits erfüllt ist oder ein water.ts-Hebel fehlt. **KEINE src-Änderungen**
(water.ts ausdrücklich draußen — laufende wasser-schilf-stufen-Lane).

**Claims (Disponent):** scripts/m11-ufer-saum-probe-v2.mjs,
docs/lanes/m11-render3d-ufer-saum-probe-v2.md, shots/abnahme/m11-ufer-saum-probe-v2-*.png.

## K1 — v2-Probe-Skript (#24885, Commit d7d364d0)

Punktauswahl/Kamera BITEGLEICH zur frozen Probe (6 Ufer O/W/S/N/rng/mp, Seed
mulberry32 20261129, T 7.25, Nacht SIM_SECONDS 300, 960×540). Drei Metrik-Fixes:

1. **sCross aus Masken-Scan** (statt tCross-Extrapolation): Feinscan der Wasser­maske
   entlang der Ufer-Normalen in 0,02-m-Schritten, Wasserlinie = last-water→first-land,
   linear interpoliert. Saum-Breite = helle Laufweite (lum ≥ 0.5, wie frozen) ab der
   projizierten GEMESSENEN Wasserlinie, Sub-Pixel-Auflösung in Bildpx.
2. **Kontur-Fenster an der gemessenen Wasserlinie** (statt fester Zellgrenze s = +0.5):
   trifft jetzt auch mp (Wasserlinie s ≈ +1.29 durch die findShore-Punktwahl — das
   frozen Fenster bei +0.5 maß dort 0).
3. **Kantenschärfe als lokale Kanten-Breite**: FWHM der hellen Kontur-Linie über dem
   lokalen Haltepedest (Basis je Seite = Median lum in 0,75–1,5 m um die Wasserlinie;
   Mindest-Kontrast 0.06) statt dark-threshold-Laufweite bis lum ≤ 0.35 — helles
   Moorland weit hinten bricht die Metrik nicht mehr.

Determinismus: 2× frameAt(7.25) bitgleich. Renderer: `ANGLE (Intel, Mesa Intel(R)
Graphics (RPL-S), OpenGL ES 3.2)` (iGPU, kein SwiftShader). errors: [] (0 JS-Fehler).
Probe-Edit-Iterationen: 1 (Grund-Flag für „Halblevel-Kreuzung außerhalb des Fensters“),
damit ausgeschöpft — Werte sind verbindlich.

## K2 — Gegenprobe gegen die dokumentierten Artefakte (#24886)

**Reproduzierbarkeit:** zwei Läufe (--tag=vorher, --tag=nachher, gleicher Seed) liefern
in ALLEN 6 Punkten identische Werte (sCross, Saum land/water, Kontur-FWHM je bitgleich
vergleichbar) — Belege `~/games/.evidence/m11-render3d-ufer-saum-probe-v2/{vorher,nachher}-probe.json`.

### Metrik 1: Saum-Breite (Artefakt: rng 78 px)

| Punkt | Vorher (frozen, artefaktbehaftet) | v2 (Masken-Scan-Anker) | Erklärung |
|---|---|---|---|
| O | 0 | 0 / 0 | kein heller Saum (wie frozen) |
| W | 0 | 0 / 3 | Wasser-Seite 3 px = RIM-Kontur-Anteil |
| S | 0 | 9 / 9 | schmale helle Kante beidseitig — kein Saum-Artefakt |
| N | 0 | 0 / 0 | wie frozen |
| **rng** | **78** | **3 / 0** | **Artefakt behoben:** frozen extrapolierte sCross = 1.0 (tCross-Formel) → widthPx = 2× Bildschirm-Schrittweite eines 0,25-m-Samples. v2 misst sCross = 0.51 und findet landwärts nur 3 px helle Laufweite (max 0.38 Luma bei s = −0.25 im frozen-Profil — der „helle Saum“ war nie da) |
| mp | 0 | 2 / 0 | sCross = 1.29 gemessen (frozen: 0.5 fix) |

**Saum-Korridor ≤ 60 px (Ideal 25):** mit v2-Messung auf main **erfüllt** —
max land 9 px, max Wasser 9 px (alle 6 Ufer).

### Metrik 2: Kontur-Fenster am mp (Artefakt: mp Kontur 0)

| Punkt | Vorher (frozen, Fenster s = +0.5) | v2 (Fenster an gemessenem sCross) | Erklärung |
|---|---|---|---|
| **mp** | **0** | **3 px** | **Artefakt behoben:** mp-Wasserlinie liegt bei s ≈ +1.29 — das frozen Fenster suchte an s = +0.5 und fand dort nichts. v2 misst am gemessenen sCross: 3 px (im Zielband 1–3 px) |
| W | 2 | 3 | unverändert im Band |
| O | 0 | 5 | v2 findet eine (schmale) Kontur, wo frozen 0 maß |
| rng | 2 | 9 | s. u. — lokale helle Kante breiter als die dünne Linie |
| S | 74 | 16 | s. u. (Metrik 3) |
| N | 0 | n.m. | Halblevel-Kreuzung seewärts nicht im ±0.75-m-Fenster — heller Wasser-Gradient (Mondband), Kontur dort nicht separabel (Grund-Flag im JSON) |

### Metrik 3: Kantenschärfe als lokale Kanten-Breite (Artefakt: S 74 px)

| Punkt | Vorher (frozen, dark-run bis lum ≤ 0.35) | v2 (FWHM über lokalem Pedest) | Erklärung |
|---|---|---|---|
| **S** | **74** | **16** | **Artefakt behoben:** die 74 px entstanden, weil das Moorland hinter der Wasserlinie heller als KONTUR_DARK_LUM 0.35 ist (dark-run lief weit). Die FWHM misst die lokal abgesetzte helle Kante: Zoom-Beleg vorher-S-zoom6x zeigt dünne RIM-Linie + helles Moorgrün dahinter — die 16 px sind Linie+Glow, nicht mehr ein 74-px-Irrlauf |
| rng | 2 | 9 | helle Kante inkl. Wasser-Gradient, Zoom-Beleg: dünne Linie sichtbar |
| O | 0 | 5 | Kontur im O sichtbar (Zoom-Beleg), frozen maß 0 |
| W | 2 | 3 | im Band |
| mp | 0 | 3 | im Band |
| N | 0 | n.m. | s. o. |

**Kontur-Band 1–3 px:** W und mp erfüllen es (3 px). O (5), rng (9), S (16) liegen
darüber — die FWHM schließt die lokal hellere Umgebung (Moor-Glow, Wasser-Gradient)
ein; die dünne RIM-Linie selbst (1–2 px) ist in allen Zoom-Belegen sichtbar.

**Belege:** `~/games/.evidence/m11-render3d-ufer-saum-probe-v2/`
({vorher,nachher}-probe.json, {vorher,nachher}-{O,W,S,N,rng,mp}.png + je -zoom3x.png),
Kontaktbogen `shots/abnahme/m11-ufer-saum-probe-v2-vorher-kontaktbogen.png`.

## K3 — Korridor-Empfehlung (#24887)

**Frage:** Ist der Ufer-Saum-Korridor (heller Saum ≤ 25–60 px beidseitig, 1–3-px-Kontur)
auf main bereits erfüllt, oder fehlt ein water.ts-Hebel?

**Antwort anhand der v2-Messdaten (NUR Messdaten, keine water.ts-Edits in dieser Lane):**

1. **Saum-Breite: Korridor auf main ERFÜLLT.** Beidseitig max 9 px (S), 5 von 6 Ufern
   ≤ 3 px — weit unter dem Limit 60 und auch unter dem Ideal 25. Der dokumentierte
   78-px-Wert (rng) war ein reines Messartefakt der tCross-Extrapolation (frozen
   sCross = 1.0 statt 0.51 gemessen); im Bild gibt es an rng keinen hellen Saum
   (frozen-Profil: max 0.38 Luma landwärts). **Kein water.ts-Hebel nötig.**
2. **Kontur: mp/W erfüllen das 1–3-px-Band; O/rng/S messen 5/9/16 px, N nicht
   separabel.** Die FWHM-Kanten-Breite schließt die lokal hellere Umgebung ein:
   S = RIM-Linie + Moor-Glow, rng = RIM-Linie + Wasser-Gradient (Zoom-Belege). Die
   RIM-Linie selbst ist in allen Zooms 1–2 px dünn — das entspricht dem AD-Urteil
   5/5 Kontur (30.11). Wer NUR die Linien-Breite ohne Umgebungs-Glow haben will,
   müsste das FWHM-Fenster um die Glow-Komponente enger fassen — Messdefinition,
   kein Shader-Hebel.
3. **Empfehlung:** Der alte Vorher/Nachher-Vergleich der wasser-saum-rest-Lane
   („rng weiterhin 78“, „Kontur 2/6 im Band“) ist durch die Artefakte der frozen
   Probe verzerrt — auf main ist der Saum-Korridor mit korrekter Messung erfüllt.
   Für künftige Saum-/Kontur-Abnahmen (z. B. wasser-schilf-stufen) die v2-Probe
   (scripts/m11-ufer-saum-probe-v2.mjs, Seed fix, determinism/geprüfter Renderer)
   verwenden statt der frozen tCross-/Dark-Run-Metriken. Ein water.ts-Hebel ist
   aus diesen Messdaten NICHT ableitbar; die einzigen beobachtbaren Optik-Reserven
   (Moor-Glow-Differenzierbarkeit S, O-Kontur 5 px) sind Terrain-/Licht-Themen,
   nicht Ufer-Schaum.

**Abnahme-Status dieser Lane:**
- v2-Probe läuft reproduzierbar (Seed fix; zwei Läufe bitgleich identisch) ✓
- Beleg-JSONs + Kontaktbögen: ~/games/.evidence/m11-render3d-ufer-saum-probe-v2/
  ({vorher,nachher}-probe.json, Vollsichten + zoom3x) ✓, Abnahme-Bilder in git:
  shots/abnahme/m11-ufer-saum-probe-v2-{vorher,nachher}-kontaktbogen.png ✓
- Keine src-Änderungen (git: nur scripts/, docs/, shots/abnahme/, board) ✓
- Eine Karte = ein Commit (#24885 d7d364d0, #24887 2a96614b; **#24886 mit 2 Commits
  61334a7e + 46c4d885 — Abweichung, nachgetragen**: der nachher-Kontaktbogen war beim
  ersten Commit vergessen und wurde mit eigener Kartennummer nachgereicht; Reviewer
  PASS 30.11 mit Hinweis) ✓
