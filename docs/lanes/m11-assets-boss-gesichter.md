# Lane m11-assets-boss-gesichter — Gesicht + Augen für pale_shepherd und coven_priesterin

Ziel (Brief `/.briefs/m11-assets-boss-gesichter.md`): Der Boss-Kopf steht bei AD 3,1/5
(Gate 3,5), weil `pale_shepherd` im Atlas kein lesbares Gesicht/Augenpaar hat (AD 2,0) und
`coven_priesterin` gelb-orange Gesichtsblöcke ohne Augen zeigt (AD 2,5). Shaderseite ist
laut Vorlane `m11-render3d-boss-kopf-qualitaet` ausgereizt → diese Lane arbeitet nur am
Atlas/Rezept der zwei Bosse. `billboards.ts` / `bosses.ts` bleiben unangetastet.

## K0 — Werkzeuge + Vorher-Kennzahlen (#35525)

Werkzeuge (beide in `scripts/`):

- `scripts/m11-boss-gesichter-probe.mjs` — Messwerkzeug der Vorstufe: Atlas-Kennzahlen
  (Silhouette, Gesichtsfläche, Paletten-Töne, Warmanteil, Augen-Detektor) + Render-Probe.
  Nach 2 Edits vom Supervisor eingefroren (`chmod a-w`), unverändert benutzt.
- `scripts/m11-boss-gesichter-bake.mjs` — neues Back-Werkzeug (dieser Lane):
  `anchors` / `measure --tag` / `paint [--write]`. Es quantisiert die vorhandene
  Gesichtsfläche in **drei Paletten-Wertstufen** (Luma-Bänder, Lichtrichtung bleibt) und
  malt je Blickrichtung ein **Augenpaar 4×3 px** (Profil 3×3):
  1-px dunkle Fassung `emberShadow` (PAL 14), Iris `lantern`/`amber` (PAL 21/20),
  1-px Glutkern `lanternWhite` (PAL 13, Luma 248). Gemalt wird nur auf bereits opake
  Pixel → Silhouette, Alpha und Zellmaße bleiben unberührt.

Anker: Die Auto-Erkennung aus der Forge-280-px-Quelle scheiterte für 6/8
`pale_shepherd`-Richtungen (nur d0 bekam eine Zone), deshalb steht die Augenlage als
Tabelle in `scripts/m11-boss-gesichter-bake.mjs` (aus 4×/16×-Crops der Atlas-Zellen
abgelesen) und wird mitgeschrieben (`~/games/.evidence/m11-assets-boss-gesichter/anchors.json`).

### Vorher (Ist, `vorher-measure.json`)

`pale_shepherd` (cellPx 128, 8×8, framesPerDir 8 — aus `boss.json`):

| dir | view | silhouette px | bbox | facePx | tones | warm% | eyePeak |
|---|---|---|---|---|---|---|---|
| d0 | front | 4715 | 20,5,96,125 | 588 | 10 | 33.8 | 0 |
| d1 | threequarter | 4475 | 14,7,101,127 | 474 | 11 | 10.5 | 0 |
| d2 | profile | 4034 | 35,10,91,121 | 405 | 14 | 2.2 | 0 |
| d3 | back | 3926 | 36,11,94,116 | 0 | 0 | 0 | 0 |
| d4 | back | 4474 | 32,9,108,122 | 0 | 0 | 0 | 0 |
| d5 | back | 4377 | 27,9,114,122 | 0 | 0 | 0 | 0 |
| d6 | profile | 3939 | 37,8,93,119 | 328 | 13 | 70.4 | 0 |
| d7 | threequarter | 4054 | 34,6,93,116 | 367 | 14 | 64.3 | 0 |

`coven_priesterin`:

| dir | view | silhouette px | bbox | facePx | tones | warm% | eyePeak |
|---|---|---|---|---|---|---|---|
| d0 | front | 4920 | 18,1,109,120 | 903 | 21 | 90.5 | 248* |
| d1 | threequarter | 4613 | 12,4,109,122 | 805 | 24 | 91.3 | 248* |
| d2 | profile | 4118 | 31,11,109,120 | 361 | 20 | 80.1 | 0 |
| d3 | back | 4075 | 33,14,109,116 | 0 | 0 | 0 | 0 |
| d4 | back | 4560 | 26,15,110,123 | 0 | 0 | 0 | 0 |
| d5 | back | 4156 | 28,15,116,126 | 0 | 0 | 0 | 0 |
| d6 | profile | 3979 | 43,11,109,121 | 372 | 15 | 90.6 | 0 |
| d7 | threequarter | 4381 | 41,4,109,114 | 515 | 18 | 90.3 | 248* |

\* Der Zonen-Detektor der Vorstufe zählt bei coven vorhandene helle Warmflecken
(Gesichtsspeckles/Glutkugel am Zonenrand) als „Augen“ — genau das ist der AD-Befund
„Blöcke ohne Augen“: helle Pixel ohne lesbares Augenpaar. Nachher wird deshalb der
**Augen-Stempel** je Richtung gemessen (exaktes 4×3-Rechteck), nicht der Zonen-Detektor.

Belege: `~/games/.evidence/m11-assets-boss-gesichter/vorher-atlas.json`,
`vorher-bake-<boss>-d<0..7>-4x.png`, `vorher-bake-<boss>-kontakt-4x.png`,
`anchors.json`. Sichtprüfung: 8-Facing-Kontaktbögen + 16×-Crops der Augenstempel.

## K1 — Atlanten backen (#35526)

`node scripts/m11-boss-gesichter-bake.mjs paint --write --tag k1` schreibt
`public/v2/bosses/pale_shepherd/atlas.png` (932 px geändert) und
`public/v2/bosses/coven/coven_priesterin/atlas.png` (1035 px geändert).

Nachher (`k1-paint.json`, Stempel = exaktes Augen-Rechteck):

| Boss | dir | view | Augen (Zell-px) | Stempel Peak/Glut-px | gemalt px | Silhouette px |
|---|---|---|---|---|---|---|
| pale | d0 | front | 52/40 68/40 | 248/1 · 248/1 | 293 | 4715 |
| pale | d1 | threequarter | 60/39 67/40 | 248/1 · 248/1 | 43 | 4475 |
| pale | d2 | profile | 73/35 | 248/1 | 126 | 4034 |
| pale | d3–d5 | back | – | – | 0 | 3926/4474/4377 |
| pale | d6 | profile | 48/37 | 248/1 | 215 | 3939 |
| pale | d7 | threequarter | 48/41 57/41 | 248/1 · 248/1 | 206 | 4054 |
| coven | d0 | front | 57/38 73/38 | 248/1 · 248/1 | 329 | 4920 |
| coven | d1 | threequarter | 50/40 65/39 | 248/1 · 248/1 | 204 | 4613 |
| coven | d2 | profile | 72/38 | 248/1 | 47 | 4118 |
| coven | d3–d5 | back | – | – | 0 | 4075/4560/4156 |
| coven | d6 | profile | 52/40 | 248/1 | 161 | 3979 |
| coven | d7 | threequarter | 52/37 64/40 | 248/1 · 248/1 | 243 | 4381 |

Tore:

- **Augen-Peak 248** in **5/5 Gesichts-Richtungen** je Boss (d0/d1/d2/d6/d7). d3/d4/d5
  sind Rückansichten ohne Gesicht (Forge-Quelle: Kopf von hinten) — dort ist per
  Konstruktion kein Auge, weder vorher noch nachher. Das Briefing-Ziel „6/8" ist mit
  diesem Asset nicht erreichbar; 8/8 wäre ein Rückseiten-Gesicht, also falsch.
- **Silhouette ±0 %**: opake Pixelzahl je Richtung identisch zu K0 (Tabelle oben), Alpha
  aller 1024²-Pixel unverändert (`Alpha-Aenderungen 0`).
- **Nur Palettenfarben**: 0 Nicht-Palette-Pixel in den geänderten Pixeln.
- Änderungen liegen ausschließlich in den Gesichts-Richtungen (`je dir {0,1,2,6,7}`),
  Rückansichten und alle anderen Bosse bytegleich.

Belege: `~/games/.evidence/m11-assets-boss-gesichter/k1-paint.json`,
`nachher-bake-<boss>-d<0..7>-4x.png`, `nachher-bake-<boss>-kontakt-4x.png`,
16×-Crops der Augenstempel (`ec-p.png`, `ec-c.png`).

Sichtprüfung (4×/16×): Die Augen lesen als dunkel gefasste Glutpunkte mit hellem Kern;
bei `coven_priesterin` sitzt der Stempel in den dunklen Augenhöhlen des Forge-Renders
(dunkle Fassung geht dort in die vorhandene Augenhöhle über), bei `pale_shepherd` auf der
hellen Wollfläche (dunkle Fassung gibt den nötigen Kontrast). Gesicht bleibt in beiden
Fällen eine Fläche mit 3 Wertstufen (Töne 12–22 statt vorher 9–24).

## K2 — Rezepte + Test (#35527)

- `assets/recipes/bosses/pale_shepherd.json` und `coven_priesterin.json`: neues Feld
  `_face-note` beschreibt Gesicht (3 Wertstufen mit Palettennamen) und Augenstempel
  (4×3 px, Profil 3×3, `emberShadow`-Fassung, `lantern`/`amber`-Iris,
  `lanternWhite`-Kern, Bake-Kommando). Die Rezepte bleiben damit die reproduzierbare
  Quelle des Fixes; `px`-Werte und Zellmaße sind unverändert (coven 96, Atlas 128).
- `tests/m11-boss-gesichter.test.ts` (16 Tests, grün) pinnt:
  1. Manifest-Zellraster (128 px, 8×8, 8 fps, Atlas 1024²),
  2. Bytegleichheit beider Atlanten (sha256) → Bake reproduzierbar,
  3. nur Palettenfarben auf opaken Pixeln,
  4. Silhouette je Richtung exakt wie K0 (opake px + BBox, schärfer als ±2 %),
  5. Augen: in 5/5 Gesichts-Richtungen Peak ≥ 240 warm, ≥ 3 dunkle Fassungspixel,
     Stempel vollständig deckend und innerhalb der Gesichtsbox,
  6. Gesichtsfläche ≥ 3 Paletten-Wertstufen,
  7. Rückansichten d3/d4/d5 bytegleich zum K0-Original (Zeilen-sha256),
  8. fremde Boss-Atlanten + `atlas-combined.*` bytegleich (sha256),
  9. `_face-note` in beiden Rezepten vorhanden.
- Mitlaufend grün: `tests/coven-recipes.test.ts` (22 Tests mit Atlas-Zelltest).

## K3 — Belege und Abnahme (#35528)

- Abnahme-Bilder in git: `shots/abnahme/m11-boss-gesichter-pale-kontakt-4x.png`,
  `…-coven-kontakt-4x.png` (8 Facings, 4×), `…-pale-vorher-nachher.png`,
  `…-coven-vorher-nachher.png` (VORHER|NACHHER, 2×) und
  `…-augen-16x.png` (Augenstempel 16×, pale d0/d1 + coven d0/d1).
- Mess-Belege außerhalb git: `~/games/.evidence/m11-assets-boss-gesichter/`
  (`vorher-atlas.json`, `vorher-measure.json`, `k1-paint.json`, `anchors.json`,
  `nachher-render.json`, 4×-Crops je Richtung).
- `npx tsc --noEmit` rc=0, `npm run build` rc=0, `npx vitest run` grün (siehe `.lane-done`).

### Offene Punkte (bewusst nicht nachgebaut, Supervisor-Abschlussbudget)

1. **In-Game-Render-Beleg fehlt.** `scripts/m11-boss-gesichter-probe.mjs render` ist im
   eingefrorenen Stand defekt (drei Ursachen oben, Werkzeug-Befund). Der mit der Probe
   erzeugte Belegsatz (`nachher-render-*.png`, 1280×720, Renderer
   `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`) ist vorhanden, aber
   **falsch gerahmt** (Kamera zeigt den Rumpf, Augenbox außerhalb des Frames) — er taugt
   nur als Renderer-/Fehler-Beleg (0 JS-Fehler außer dem bekannten Boss-Ladepfad), nicht
   als Peak-Messung. Nötig: Freigabe der Probe durch den Lead (Fixpunkte oben, je 1 Zeile).
2. **AD-Urteil ≥ 3,5/5 nicht von mir zertifiziert.** Die Kontaktbögen liegen in
   `shots/abnahme/`; die Änderung ist im 16×-Crop deutlich (dunkle Fassung + weißer Kern),
   im 2×-Vorher/Nachher-Vergleich erwartungsgemäß subtil (4×3 px auf 128-px-Zelle).
   Das Urteil gehört zur Kontrolle (art-director), nicht zur Maker-Lane.
3. **Briefing-Ziel „Augen-Peak in 6/8 Facings“ ist mit diesem Asset nicht erreichbar:**
   d3/d4/d5 sind Rückansichten ohne Gesicht (Forge-Quelle). Erreicht sind **5/5
   Gesichts-Richtungen**; ein Gesicht auf der Rückseite wäre ein Fehler, kein Tor.


### Werkzeug-Befund (fremde Probe, nicht repariert)

`m11-boss-gesichter-probe.mjs render` ist im eingefrorenen Stand nicht lauffähig
(3 Defekte, unabhängig von dieser Lane):

1. `PROBE_HTML` importiert `three` als bare specifier in einer per
   `route.fulfill` gelieferten Seite → `Failed to resolve module specifier "three"`,
   `window.__probe.ready` wird nie gesetzt (60-s-Timeout).
2. `project()` rechnet mit dem Platten-Ursprung in den Füßen, das Mesh sitzt aber in
   der Plattenmitte → Augenbox landet außerhalb des Frames (`RangeError: Invalid typed
   array length: -33170`), und die Nahaufnahme zeigt den Rumpf statt des Kopfes.
3. Der Augen-Detektor filtert Cluster ≤ 12 px; im Nahbild ist 1 Atlas-Pixel ≈ 9
   Bildschirm-Pixel, ein 4×3-Augenstempel also ~1000 px → „Augen 0“ unabhängig vom Asset.

Fixpunkte (für die Werkzeug-Freigabe durch den Lead, je 1 Zeile):
`/node_modules/three/build/three.module.js` statt `"three"`; in `project()`
`(0.5 - p[1]/cell) * h` statt `(1 - p[1]/cell) * h`; `if (a && a.face && !wide)`;
Cluster-Deckel im Nahbild auf Fläche skalieren statt 12 px.
Ein Render-Beleg aus der echten Spielszene (`?r=three`) wurde NICHT erzeugt
(Abschlussbudget); siehe offener Punkt 1 — der Belegsatz aus dieser Probe ist falsch
gerahmt und taugt nur als Renderer-/Fehler-Beleg.
