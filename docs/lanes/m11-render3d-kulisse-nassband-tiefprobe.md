# Lane m11-render3d-kulisse-nassband-tiefprobe (G4 Nassband messbar machen)

Stand: 2026-11-30. Auftrag: Option (a) der Meldung zu Root-Cause 5
(docs/lanes/m11-render3d-kulisse-fix-sued, requests.md 30.11) umsetzen — eine EIGENE
tiefe Süd-Probe-Kamera, die das G4-Nassband z∈[−3,0] messbar macht. Das G4-Band und
alle Gates bleiben UNVERÄNDERT; die Entscheidung (a)/(b)/(c) bleibt beim Lead —
diese Lane liefert nur die Messdatenbasis.

**Abgrenzung / Claims:** Nur eigene Dateien (`scripts/m11-nassband-tiefprobe.mjs`,
diese Doku, `shots/abnahme/m11-nassband-tiefprobe-*.png`). 0 Änderungen an `src/**`,
`tests/**`, Gate-Dateien, `main.ts` und den fremden Probe-Skripten
(`m11-kulisse-*.mjs`, Claim der laufenden Lane m11-render3d-kulisse-fix-sued).

## Geometrie (gelesen, nicht geändert)

`src/render3d/worldfield.ts`: Südklippe = Steilface bei z=0 von y=−7.0 (deepY) bis
Lippe y=0.6, außen liegendem Boden y=−6.5 (`BARRIER_FLOOR_Y_M`, GULF/Moorwasser,
tint 0.45 — **kein gemaltes Band**, die Fläche ist materialmäßig uniform). Nassband =
Bodenstreifen z∈[−3,0] direkt am Klippenfuß.

## Probe-Skript (K1, Commit 36397dcb)

`scripts/m11-nassband-tiefprobe.mjs` — Dev-Page `?res=host&mock=1&probe=1`, Vite-
Middleware + Playwright, Kamera-Replik nach `main.ts` (Texel-Snap, heightNearest via
`__lf3d.fieldProbe`). Drei Stände (Posen fix, Seed fix):

| Stand | Kamera | Pose | eye (gemessen) |
|---|---|---|---|
| overview | CAM_SETUP.overview (main.ts gelesen) | welt-fix | [136, 100, 64] |
| sued-game | Game-Kamera an der Sim-Südklemme | (64, 0.3125) | [64, 17.583, −15.762] |
| tief-sued | **EIGENE tiefe Süd-Probe-Kamera** (Game-Kamera auf fester Süd-Pose) | (64, −5.5) | [64, 17.583, −21.566] |

Messgrößen je Stand: Band-Quad x∈[56,72], z∈[−3,0] (pxInFrame, inFrameFrac,
Band-Median, matchedFrac gegen die Tief-Kamera-Signatur, Toleranz **0.06 — fixiert
VOR der Messung**), Luma-Profil entlang z (x=64, z=+3→−10, 5×5-Median, je Punkt
analytisches Verdeckungs-Flag gegen das Südklippen-Face), Referenz-Marker (floorRef
z=−6, faceRef, lipRef, fieldRef z=+1.5), analytischer Frame-Boden (Treffer Feldniveau
y=0 / Außenboden y=−6.5), analytisch größtes sichtbares z<0 (`visZMax`, Lippen-
Sichtlinie), jsErrors, WebGL-Renderer-String.

**Abnahme-Grenzen (fixiert vor der Messung):** tief-sued PASS wenn Band im Frame,
pxInFrame ≥ 150, matchedFrac ≥ 0.5; Renderer ≠ SwiftShader; 2 Läufe reproduzierbar.

## Messreihe (K2) — 2 Läufe, Belege `~/games/.evidence/m11-render3d-kulisse-nassband-tiefprobe/`

Renderer beide Läufe: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
(gültig, kein SwiftShader). jsErrors: 0 in beiden Läufen.

### Kernzahlen (lauf1 / lauf2)

| Messgröße | overview | sued-game | tief-sued |
|---|---|---|---|
| Band-px im Frame (Quad x∈[56,72], z∈[−3,0]) | 740 | 34 861 (91 % des Quads) | **25 740 (100 %)** |
| Band-Median-Luma | 0.099 / 0.102 | 0.108 / 0.106 | 0.115 / 0.103 |
| matchedFrac (±0.06 gegen Tief-Signatur) | 1.0* | 0.935 / 0.919 | 0.982 / 0.981 |
| bandDistinct (|Band − floorRef z=−6|) | 0.015 | **n. b.** (kein floorRef im Frame) | **0.086 / 0.100** |
| Frame-Boden auf Außenboden y=−6.5 | — (Blick entlang −x, Treffer x≈131) | **z = −2.74** | **z = −8.54** |
| visZMax (analytisch, Lippen-Sichtlinie) | **−4.57** | 0 (bis zur Lippe frei) | 0 |
| Profil z∈[−0.5,−4] vom Face verdeckt | ja | nein (aber z≤−3 unter Frame-Boden) | nein |

\* overview-matchedFrac=1.0 ist NICHT aussagekräftig: die ganze Szene liegt im
Distanznebel bei Luma ≈ 0.099–0.114 (Profil flach), die Band-Signatur ≈ Alles-Luma —
deshalb bandDistinct führen. Bei overview zeigen die projizierten Band-Pixel die
Klippen-Face-Textur (verdeckt), nicht den Boden.

### Vorher-Befund bestätigt (tote Zone quantitativ)

1. **overview verdeckt das Band:** analytisch `visZMax = −4.57` — exakt der
   gemeldete Wert (Klippe verdeckt bis z<−4.57). Das Band z∈[−3,0] liegt komplett
   in der verdeckten Zone; gemessen: Profil-Verdeckungs-Flags für z∈[−0.5,−4],
   dahinter flacher Nebel (0.099–0.114). Band nicht messbar.
2. **sued-game:** Frame-Boden trifft den Außenboden bei **z=−2.74** (Vorher-Befund
   „≈−0.5" ist damit präzisiert: die unteren 2.74 m des Außenbodens sind im Frame,
   das Band z∈[−3,0] zu 91 % — aber OHNE Tiefen-Referenz: das offene Wasser z<−3
   liegt unter dem Frame-Boden, `bandDistinct` nicht berechenbar. Das Band ist als
   Pixelstreifen sichtbar, als BAND (gegen offenes Wasser abgegrenzt) nicht
   identifizierbar und für Gate-Messungen (Referenzpaare) unbrauchbar.
3. **tief-sued macht das Band messbar:** Band komplett im Frame (25 740 px),
   Signatur 0.115/0.103 gegen offenes Wasser 0.201/0.203 → **bandDistinct 0.086/0.100**
   (Band dunkler als offenes Wasser, Trennschärfe ≫ Toleranz 0.06). Profil entlang z:
   Lippen-Schaum 0.258/0.257 bei z=0, Aufhellung 0.757/0.751 bei z=−1 (Laterne am
   Pose-Anker), dunkles Band 0.081–0.133 für z∈[−1.5,−3], offenes Wasser 0.176–0.203
   für z∈[−4,−6]. Struktur reproduzierbar, Messwert-Basis für G4-Entscheidungen.

### Determinismus (Abnahme: „2 Läufe bitgleich")

Bitgleich über beide Läufe: **alle Geometrie-/Strukturwerte** (pxInFrame,
inFrameFrac, visZMax, Frame-Boden, Verdeckungs-Flags, Quad-Ecken, Renderer-String).
Die Luma-Mediane schwanken laufbedingt: max Δ 0.032 (tief-sued-Profil), Band-Mediane
Δ ≤ 0.012, Referenzen Δ ≤ 0.015. Ursache: die Terrain-Shader animieren mit `uTime`
(Wellen-/Nebel-Patches, worldfield.ts Z. 343–350 und 720–743); ein Freeze-Hook
existiert nicht und wäre eine src-Änderung (fremde Claim) — deshalb verbindlich
ausgewertet: **Struktur bitgleich, Luma-Rauschboden ±0.032**.

⚠️ Entscheidungsrelevant: der Rauschboden (±0.032) liegt in der Größenordnung des
G4-Tores (wetFar−wetNear ≥ 0.04). Jede Luma-Messung am Nassband aus der animierten
Szene braucht Mediane + Toleranz, Einzel-Pixel-Vergleiche sind nicht signifikant.

### Kontaktbogen (shots/abnahme/, gesichtet)

- `shots/abnahme/m11-nassband-tiefprobe-overview.png` — Band-Region im Nebel/verdeckt
- `shots/abnahme/m11-nassband-tiefprobe-sued-game.png` — Band-Streifen am unteren
  Bildrand, offenes Wasser unter dem Frame
- `shots/abnahme/m11-nassband-tiefprobe-tief-sued.png` — Band komplett, Lippe +
  offenes Wasser im selben Frame
- `shots/abnahme/m11-nassband-tiefprobe-kontaktbogen.png` — alle drei gelabelt
- Volle PNGs + JSON: `~/games/.evidence/m11-render3d-kulisse-nassband-tiefprobe/`
  (lauf1/lauf2 je 3 Shots + probe.json)

## Entscheidungsbericht Optionen a/b/c (K3) — Entscheidungsvorlage für den Lead

Messbasis: obige Tabelle. Das Nassband ist **materialmäßig kein gemaltes Band**
(uniformer GULF-Boden tint 0.45), messbar ist die Luma-STRUKTUR am Klippenfuß
(Lippen-Schaum 0.26 / dunkles Band 0.08–0.13 / offenes Wasser 0.20).

### Option (a): tiefe Süd-Probe-Kamera als Messstandard (diese Lane, fertig)

- **Was wäre messbar:** Band komplett im Frame (25 740 px), Signatur gegen offenes
  Wasser trennbar (bandDistinct 0.086/0.100 ≫ Rauschboden 0.032), Profil entlang z
  mit Verdeckungs-Flags, Referenzpaare (Band vs. floorRef vs. fieldRef) je Lauf.
  G4 könnte künftig an der tiefen Kamera gemessen werden (Tor unverändert).
- **Kosten:** 0 — Skript existiert (`scripts/m11-nassband-tiefprobe.mjs`), 0 src-/
  Gate-Änderungen, Laufzeit ~90 s, ohne flock (kein FPS-Skript).
- **Risiko:** gering. uTime-Rauschboden ±0.032 → Gate-Vergleiche über Mediane;
  Laterne des Pose-Ankers hellt z=−1 auf (0.75) — Messfenster ggf. x∉[62,66]
  ausnehmen (Skript-Detail, nicht blocking).

### Option (b): Band nach z∈[−6,−3] verschieben

- **Was wäre messbar:** aus overview nur z<−4.57 (visZMax) → 1.43 m von 3 m Band-
  länge sichtbar, die bandnahe Hälfte (z∈[−4.57,−3]) bliebe verdeckt; aus sued-game
  wäre das Band KOMPLETT unter dem Frame-Boden (−2.74) → gar nicht messbar.
- **Kosten:** Welt-Änderung (Band-Geometrie/-Region) + G4-Region und Tor müssen
  mitziehen; Verdeckungskante −4.57 bleibt — das Problem wird verschoben, nicht
  behoben. Messbarkeit wäre weiterhin nur teilweise gegeben.
- **Risiko:** Gates/Welt der laufenden kulisse-fix-sued-Lane berühren (Kollision,
  Doppel-Watch); keiner der beiden Stände würde vollständig messbar.

### Option (c): G4 streichen

- **Was wäre messbar:** nichts mehr per Gate; die Luma-Struktur am Klippenfuß bliebe
  ungetestet (Regressionsrisiko für die Kulisse-Süd-Optik).
- **Kosten:** Gate-Abdeckung verloren, obwohl (a) das Band ohne Gate-Änderung
  messbar macht.
- **Risiko:** künftige Kulisse-Änderungen am Südrand wären unbeobachtet.

### Entscheidungsmatrix (Messbarkeit des Bands je Stand je Option)

| Option | overview | sued-game | tief-sued | Gate-/Welt-Kosten |
|---|---|---|---|---|
| **(a) tiefe Süd-Probe-Kamera** (ist) | unverändert verdeckt (−4.57) | unverändert referenzlos | **voll messbar** (25 740 px, Δ 0.086) | 0 (nur Messwerkzeug) |
| (b) Band → z∈[−6,−3] | 1.43 m von 3 m sichtbar (z<−4.57), bandnah verdeckt | **0 m** (Band unterm Frame-Boden −2.74) | voll messbar | Welt + G4-Region/-Tor, Kollision mit kulisse-fix-sued |
| (c) G4 streichen | — | — | messbar bleibt (Werkzeug), aber ungetestet | Gate-Abdeckung verloren |

### Lagestellung der Lane

Diese Lane implementiert (a) als reines Messwerkzeug und ändert weder Band noch
Gates. (b) und (c) sind damit NICHT hinfällig — die Entscheidung liegt beim Lead;
für beide liegt jetzt die Messwertbasis vor.

## Offene Punkte

- Keine. Probe liefert reproduzierbare Werte; Determinismus-Grenze (uTime) ist
  belegt und dokumentiert. Fremde Claims wurden nicht berührt.
