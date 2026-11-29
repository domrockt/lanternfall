# Lane m11-render3d-lighting-mood — Licht-/Nebel-Stimmung des HD-2D-Ports (M11)

**Ziel:** Stimmung des HD-2D-Ports auf der Licht-/Material-Seite heben: Mond-Lichtrichtung,
Nebel-Farbe/Dichte und Toon-Grad an die echte Terrain-Palette koppeln (vorher: Mock-Zeitalter).
**Status:** K1–K4 committed, K5 art-director-Abnahme (Note siehe unten).

## Karten

| Karte | Inhalt | Commit |
|---|---|---|
| #16934 K1 | Probe-Skript `scripts/m11-render3d-light-probe.mjs` (NEU, Muster details-probe + GLB-Route-Interception) + Baseline | 9a091f4e |
| #16935 K2 | Licht-Rig `src/render3d/lights.ts` — flacher NW-Mond, Moor-Nebel, Akzentlichter | bb189041 |
| #16936 K3 | Toon-Grade `src/render3d/materials.ts` — Rampe [70,145,255] | 4e6d5607 |
| #16937 K4 | Test `tests/render3d-lighting-mood.test.ts` + palF-Hex-Fix | 3b908303 |
| #16938 K5 | art-director-Abnahme before/after | — (kein Code) |

## Hebel (Datei/Zeile, Stand 3b908303)

- `src/render3d/lights.ts`
  - `MOON_DIR` (~Z. 27): flacher NW-Mond `(-0.8, 0.3, -0.52).normalize()` statt Mock-Steilmond
    `(-14,34,-10)`; `update()` (~Z. 110) positioniert das Mond-Frame entlang `MOON_DIR`,
    `bindAccents()` (~Z. 131) schreibt dieselbe Richtung zur Laufzeit in `mood.uLightDir`
    (referenzgeteilt mit Terrain/Wasser/Details aus worldfield.ts) → Terrain, Schwaden und
    Requisiten werden von DEMSELBEN Mond beleuchtet (§6.4 Nr. 2). Flaches Moor liegt dadurch in
    der mittleren Toon-Stufe (0.72), Hänge kippen auf hell/low → Kontrast statt Volllicht.
  - `MOOR_FOG`/`MOOR_MIST` (~Z. 30): uFog = `PAL[5] blueGrey`, uMist = `PAL[7] fog` (helle
    Schwaden statt dunkler Flecken) — geschrieben in `scene.fog` (12..44, dichter als 16..52)
    UND die geteilten `uFog`/`uMist`-Uniforms. `scene.background` bleibt `PAL[1] nightDeep`.
  - `hemi` night/nightDeep @ 0.55 (war 0.8), `moon` paleMist @ 0.9 (war 1.2),
    Laterne warm @ 2.8 (war 2.4) — dunkle Basis, wärmerer Kern.
  - Akzent-Lichter (~Z. 155): bis 6 warme Punktlichter (`PAL[21] lantern`, dist 8, decay 2,
    kein Schatten) an Laternenpfahl-Instanzen; Identifikation ohne propsGltf-Import über
    BBox-Höhe 2.4–3.2 m (GLB auf targetHeight 2.8 m normiert) + 8–12 Instanzen; lazy
    Szene-Traverse alle 30 Frames, max. 40 Versuche (Props laden async), Flackern mit Phase.
- `src/render3d/materials.ts` (~Z. 17): Toon-Rampe `[90,160,255]` → `[70,145,255]`
  (Schatten/Basis dunkler für die Nacht; Licht-Stufe 255 = Near-White-Tor bleibt).

## Belege (`~/games/.evidence/m11-render3d-lighting-mood/`)

- `light-before.json` + `light-before-fern-960x540.png` + `light-before-nah-1280x720.png`
- `light-after.json` + `light-after-fern-960x540.png` + `light-after-nah-1280x720.png`
- Renderer-String (beide Läufe, iGPU, kein SwiftShader):
  `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`
- Props in beiden Läufen vollständig geladen (4 GLBs aus `~/games/.assetforge/done` via
  Route-Interception; `pass: true`).

## Ergebnis der Sichtprüfung (K5)

- **art-director: NOTE 4/5 — PASS** (2026-11-29). Befunde:
  - Stimmung: fern klar dunkler/kühler (Avg RGB 51/67/76 → 40/53/62), Nebel-Staffelung
    sichtbar, warme Akzente an den Pfostenreihen erkennbar.
  - Lesbarkeit: KEIN Washout, Silhouetten (Gegner, Bäume, Grabmal, Zaun) bleiben erkennbar.
  - Near-White-Tor messbelegt: 0 Pixel mit min(RGB) ≥ 240 in allen 4 Bildern; hellstes Pixel
    (242,237,216) unter PAL13 lanternWhite.
  - Laterne am Spieler-Anker plausibel; Nah-Paar fast identisch (erwartet: Laterne-Term im
    Terrain-Shader, worldfield.ts fremd) — als Bedarf gegen worldfield.ts gemeldet.
  - Optionaler Hinweis umgesetzt (1 Iteration): Akzentlichter 2.0/8 → 3.4/11 (wirken auf die
    Requisiten-Materials; der Terrain-Shader blendet Akzente nicht ein — Rest siehe unten).
- Before: waschbretonn hell-grün/türkis (tagsüber wirkend), keine warmen Akzente.
- After: dunkles Moor, kühle Distanz, warmer Laternefleck am Spieler-Anker, Props als
  Silhouetten lesbar. Abnahme-Paare: `shots/abnahme/m11-render3d-lighting-mood-{before,after}-{fern,nah}.png`.

## Tests / Messwerte

- `tests/render3d-lighting-mood.test.ts`: 5 Pins grün (Mondrichtung Rig≡Shader, scene.fog +
  uFog/uMist aus Palette, Akzentlicht-Bindung + Deckel 6 + negative Fälle Baum/Grab/Torbogen,
  API-Stabilität, Grade-Registry [70,145,255] + Nearest + Singleton).
- `npx tsc --noEmit` rc=0; `npm run build` rc=0; Full-Suite 3081/3082 grün —
  **einziger Fail `tests/sim-parity-guard.test.ts` ist timing-flaky, nicht Lane-Bedingt**
  (30-s-Live-Sim; Fehlerbild wechselt: Kettendeterminismus vs. ENOENT des Dump-Files;
  1× im Lane-Worktree gefailt, danach 4× grün, Reviewer 4× grün). Gehört in die Sim-Lane/
  Flaky-Hygiene, nicht hierher.
- K1-Fix im Probe-Skript-Commit enthalten: GLB-Job-Dirs werden dynamisch über
  `*-<name>-*` in `.assetforge/done` gefunden (Hash-Suffix variiert je Schmiede-Lauf).

## Echter Bug, den K4 aufgedeckt hat

`lights.ts` schrieb `palF(MOOR_FOG)` (Hex-Wert als Index) → `uFog/uMist` wurden **schwarz**
statt Palette-Farbe. Der erste after-Shot war deshalb zu dunkel. Fix: `palFHex(hex)`.
Lektion: Welt-Shader-Uniforms werden per Hex-Triple gesetzt (worldfield.palF nimmt Index) —
Pin im Test deckt das ab.

## Offene Reste / documented gaps

1. **Leuchtpilz-Lichter nicht möglich:** Im aktuellen Prop-Set (propsGltf RECIPES) gibt es
   keinen Leuchtpilz (nur baum/laternenpfahl/grab/torbogen). In `.assetforge/done` existiert
   nur ein `test-moor-pilz-3f23` (nicht abgenommen, nicht geladen). Wenn der Pilz als Rezept
   dazukommt: Identifikation in `isLanternPostMesh` um eine zweite Signatur erweitern.
2. **Nah-Einstellung bleibt hell:** Der Laterne-Term im Terrain-Shader (`lanternTerm` in
   worldfield.ts, +0.85 im 12-m-Radius) liegt außerhalb des Lane-Bereichs (worldfield.ts ist
   fremd-geclaimt). Mit m11-sim-bind/World-Lane abstimmen, ob der Radius auf ~8 m sinkt.
   Außerdem: Akzent-Lichter wirken nur auf Requisiten-Materials (MeshToon), nicht auf den
   Terrain-Shader — dort müsste worldfield.ts einen Akzent-Term analog zu `lanternTerm`
   bekommen, wenn die Pfosten-Lichter auch den Boden leuchten sollen (Bedarf, fremd).
3. **Akzentlicht-Platzierung:** Es leuchten die ersten 6 Pfähle der Traverse; eine Auswahl
   nach Spieler-Distanz wäre schöner, braucht aber ein Frame-Update der Positionen (Budget).
4. **sim-parity-guard** timing-flaky (siehe oben) — Flaky-Hygiene in der Sim-Lane melden,
   nicht Teil dieser Lane.
