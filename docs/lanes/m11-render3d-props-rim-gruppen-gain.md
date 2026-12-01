# Lane m11-render3d-props-rim-gruppen-gain

**Auftrag (Briefing 2026-12-01):** Den in
`docs/lanes/m11-render3d-props-rim-nahband.md` (Branch
`m11-render3d-props-rim-nahband`, K1/K2) belegten Nahband-Strich an gebackenen
Props beheben. Befund der Vorlane: der Rim entsteht nicht in `props.ts`, sondern
in der EINEN gemergten Sil-Geometrie (`propsGltf.ts` `createMoonRimSil` +
`attachStatic`, ShaderMaterial aus Modul-Konstanten in `eliteRim.ts`:
MOON_RIM_INTENSITY 0,55 / MOON_RIM_GAIN 1,06 / MOON_RIM_TOP_BIAS 0,25).
Gemessener Strich: **30–79 Luma Rim-Anteil** auf der Prop-Oberkante. Aufgabe:
Rim-Gain bzw. Rim-Abschaltung je Bake-Gruppe/Prop-Typ statt globaler Konstante.

**Dateien (Disponent):** `src/render3d/props.ts`, `src/render3d/propsGltf.ts`,
`src/render3d/eliteRim.ts`, `tests/render3d-props-rim-gruppen-gain.test.ts`,
`scripts/m11-props-rim-gruppen-gain-probe.mjs`, diese Doku,
`shots/abnahme/m11-props-rim-gruppen-gain-*.png`, `.lane-done`.

Karten: #32894 K0 VERIFY-FIRST · #32895 K1 Hebel A (`aRimGain` je Typ) ·
#32896 K2 Hebel B (Sil-Mesh je Bake-Gruppe) · #32897 K3 Messung ·
#32898 K4 Sicht-Abnahme · #32899 K5 Doku/.lane-done.

## K0 — Ergebnis: Strich auf main NICHT mehr reproduzierbar (Karte greift)

K0-Regel des Briefings: Vorher-Beleg reproduzieren; ist der Strich auf dem
heute gemergten main nicht mehr da, wird der Befund belegt und die Lane endet
**ohne src-Änderung**.

### Vorgehen (Grenzen vor der Messung fixiert)

Probe `scripts/m11-props-rim-gruppen-gain-probe.mjs` = **unveränderte**
Vorlagen-Probe aus dem Branch `m11-render3d-props-rim-nahband`
(`scripts/m11-props-rim-nahband-probe.mjs`, nur Lane-/Dateinamen umbenannt):

- echter Spiel-Entry `render3d/index.html?res=host&mock=1`, Welt-Hash-Seed,
  300 Gegner, 1280×720, eingefrorener Frame (rAF-Queue, konstante Zeit,
  `dt = 0`), `refStablePx`-Gate gegen Grain (PIN.diff = 9),
- Pose `blick-mit` (`WISP_VIEW_CENTER` 52,8/57,6, Land-Pose 55,8/57,6),
  Kamera `CAM_SETUP.ground` (Auge 40,3/3,2/49,9 → Ziel 52,8/0,6/57,6),
- Strich = zusammenhängende Rim-Komponenten (Fläche ≤ 60 px, bbox ≥ 8 px);
  zusätzlich die großen Komponenten (die alte Strich-Komponente war 180 px),
- Rim-Beitrag = `Luma(Rim an) − Luma(Rim aus)` (`moonRimSil.group.visible=false`).

Beleg-Lauf: `~/games/.evidence/m11-render3d-props-rim-gruppen-gain/`
(`m11-props-rim-gruppen-gain-vorher.json` + Frames `…-ref.png`,
`…-rimaus.png`, `…-meshaus.png`, `…-silrim.png`, `…-alleaus.png`, Kind-Masken).
Renderer **ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)** —
kein SwiftShader, **0 JS-Fehler**, Boot-Gate nur die Dokumentierte Konfig-Meldung,
Projektions-Gate `target → [640,360]` grün, gleiche 199 gemappte Instanzen und
dieselbe Pose wie der Vorher-Lauf der Vorlane (`vorher7.json`).

### Messung (gleiche Stelle, gleiche Instanz)

Die alte Strich-Komponente `[251,233,279,241]` (Luma 135,7, Rim-Beitrag 78,5)
liegt auf der Oberkante eines Props in **6,0 m** Kameraabstand
(Ray-Zuordnung `moor-laternenpfahl`, Deckungsgleichheit mit dem Vorlauf).
Auf main ist sie `[253,233,281,241]` (2 px verschoben, gleiche Geometrie):

| Messung | Branch-Stand (vor Fix) | main heute (dc62168b5) | Δ |
|---|---|---|---|
| Komponente Luma mean | 135,7 | **75,0** | −45 % |
| Komponente **Rim-Beitrag** mean | **78,5** | **18,9** | **−76 %** |
| Region 32×10 px: Luma ref | 104,3 | 64,3 | −38 % |
| Region: Luma rim-aus | 60,2 | 55,0 | −9 % |
| Region: **Rim-Beitrag** | **44,2** | **9,3** | **−79 %** |
| Region max Luma ref / rim-aus | 191,5 / 106,8 | **106,7 / 107,5** | kein heller Rim-Pixel mehr |

Kreuzprobe an den drei weiteren alten Strich-BBoxen (Region mean ref − rim-aus):

| alte BBox (Vorlane) | vorher | main heute |
|---|---|---|
| `[895,293,917,297]` | 26,8 | **6,5** |
| `[924,294,930,301]` | 4,8 | **0,8** |
| `[428,274,441,287]` | 15,3 | **3,9** |
| `[355,355,356,382]` | 4,6 | **1,1** |

**Nahband heute:** der stärkste Rim-Beitrag einer Nahband-Komponente ist die
18,9 oben. Alle Komponenten mit Rim-Beitrag ≥ 25 (30,2 / 30,8 / 45,2 / 45,6)
liegen laut Ray-Zuordnung bei **25,3–82,8 m** Kameraabstand, also im
bewusst unveränderten Fernband (Nahband-Dämpfung endet bei 27 m). Damit liegt
kein Nahband-Pixel mehr über der im Vorgänger-Job etablierten
Strich-Definition „Rim-Beitrag ≥ 25 Luma" (`m11-render3d-props-rim-fix`).

### Ursache (belegt, nicht vermutet)

1. `MOON_RIM_SIL_NEAR_GAIN = 0,18` (Nahband-Faktor bis 24 m, Rampe bis 27 m)
   aus **`79d5f7e50`** (`m11-render3d-props-rim-fix` K2) ist auf main
   (Merge `928066ef`, Teamchat Argus 14:28Z) aktiv; 78,5 × 0,18 ≈ 14 Luma —
   die gemessenen 18,9 sind dieser Rest (Rampen-/Distanzanteile).
2. Zusätzlich hat sich die Prop-Optik auf main geändert (die hellen
   Ruinen-Requisiten des Branch-Stands sind heute getönt/dunkler: rim-aus
   Region 60,2 → 55,0). Der Rim-Anteil-Abfall (44,2 → 9,3) ist davon
   unabhängig, weil er als Rim-an−Rim-aus gemessen wird.

### Sicht-Beleg (8× nearest, gleicher Ausschnitt, gleiche Stelle)

`shots/abnahme/m11-props-rim-gruppen-gain-k0-vergleich.png` (links Branch-Stand
mit hellblauem Band, Mitte main mit Rim, rechts main ohne Rim). Das breite
blass-cyane Band der Vorlane ist weg; Mitte und rechts unterscheiden sich nur
um wenige Pixel (+18,9 Luma auf den geänderten Pixeln, +9,3 im Regionsmittel).
Szene-Kontext (3×): `~/games/.evidence/m11-render3d-props-rim-gruppen-gain/k0/k0-szene-kontext-3x.png`.

## K1–K4 — nicht ausgeführt (K0 negativ, Briefing-Regel)

Der Hebel `aRimGain` je Bake-Gruppe (K1) bzw. ein Sil-Mesh je Bake-Gruppe (K2)
hätte einen Rest von **≤ 19 Luma** weiter halbieren sollen. Der gemessene
Bedarf liegt unter der etablierten Strich-Schwelle (25 Luma), und der
Nahband-Strich ist als helles Band nicht mehr vorhanden. Ein Shader-/Bake-Eingriff
für diesen Rest wäre Risiko ohne belegten Gewinn (K3-Gate „≥ 50 % Reduktion"
wäre auf 18,9 → < 9,5 zielbar, aber die Sichtwirkung ist bereits weg).
Deshalb **keine Änderung an `src/`**, keine neue Testdatei (es gibt keinen
neuen Vertrag zu pinnen), Karten #32895–#32899 gegenstandslos → backlog.

**Falls jemand später doch typ-adressierbaren Gain braucht** (z. B. eine
Prop-Art, die auch im Fernband zu hell ist): das in der Vorlane skizzierte
Design ist unverändert gültig — `rimGainFor(typeId)` in `props.ts` (SSOT),
beim Backen als Vertex-Attribut `aRimGain` in die Sil-Geometrie
(`propsGltf.ts`), Multiplikation im Sil-Shader (`eliteRim.ts`); Bestandsprops
ohne Tabelleneintrag Gain 1,0 = bitgleich. Der Bake-Pfad hat dafür heute schon
einen Attribut-Slot (`aBaseY`), das Muster ist also ohne Umbau anwendbar.

## Verifikation

- `npm run build` rc=0, `npx tsc --noEmit` rc=0, `npm test` **540 Dateien /
  5714 Tests grün**, Probe 0 JS-Fehler, Renderer Mesa Intel (kein SwiftShader).
- Keine `src/`-Änderung; `props.ts`/`propsGltf.ts`/`eliteRim.ts` unangetastet.
- Probe ohne FPS-/Zeitmessung, daher ohne flock; Belege außerhalb von git
  (`~/games/.evidence/m11-render3d-props-rim-gruppen-gain/`), nur das
  Abnahme-Bild liegt in `shots/abnahme/`.

## Offene Punkte

- Rest-Rim am Nahband-Prop: 18,9 Luma auf geänderten Pixeln (1-px-Haarlinie an
  der Kante bei 6 m) — bei 1× nicht als Saum lesbar; kein Fix beantragt.
- Fernband-Komponenten mit Rim-Beitrag 30–46 Luma (25–83 m) sind so gewollt
  (Nahband-Dämpfung endet bei 27 m) und waren nicht Gegenstand dieser Karte.
