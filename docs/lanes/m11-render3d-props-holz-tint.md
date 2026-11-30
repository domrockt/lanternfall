# Lane m11-render3d-props-holz-tint — Holz-Tint Kleindeko-Extras (Grafik-Todo 1.16, AD-Folgebedarf)

Ziel: AD-Folgebedarf der kleindeko-Lane (AD-PASS knapp 4-, Hinweis 1 in
`docs/lanes/m11-render3d-kleindeko-bind.md` K4): Holz-Tint für die 2 Kleindeko-Extras
(moor-totholzast/moor-wurzel) einen Tick dunkler/satter braun.

**Befund-Hebel (AD, kleindeko-bind K4):** die Extras laufen in `propsGltf.ts` über
`propZielTyp(extra.name)` (Rezeptname als Key) — aktuell KEIN Eintrag in
`PROP_ZIEL_TYP` → `typ=null` → kühler Nacht-Tint `PROP_NIGHT_TINT` 0x7e8899 als
Vertex-Multiplikator. Fix: Einträge `"moor-totholzast": "holz"`, `"moor-wurzel": "holz"`
→ warmer Holz-Multiplikator `PROP_ZIEL_HOLZ` 0xb08868 (RAMPE/SSOT, kein Freihand-Wert).

Tabus eingehalten: `placeInstances`/`PROP_CULL_FAR_M`/`PROP_FELDRAND_MARGE_M`
(cull-fernband, gemergt) unangetastet; propsGltf.ts, worldgen/props.ts, worldfield.ts fremd.
Akzeptanz: Bestands-Typen bitgleich (PROP_ZIEL_HOLZ/STEIN/PILZ-Werte unverändert),
Tint messbar dunkler/satter (Probe-JSON), Tests grün, AD ≥ 4/5.

Karten: #26758 K1 · #26759 K2 · #26760 K3 · #26761 K4.
Probe-Skript: `scripts/m11-props-holz-tint-probe.mjs` (statischer dist-Server, KEINE
FPS-Messung → ohne flock; Tint-Closeups am echten Game-Entry sim=bind mit
`sight.setLookAt(rezept)` + `sight.setHideHero(true)` — die Player-Laterne verunreinigt
sonst jeden Nah-Shot, vgl. AD-Hinweis 2/3 kleindeko-bind).

## K1 Vorher-Shot + Tint-Messung (#26758) — UMGESETZT

Belege: `~/games/.evidence/m11-render3d-props-holz-tint/props-holz-tint-vorher.json`
(+ 3× nearest-Zoom je Typ), Shots `shots/abnahme/m11-props-holz-tint-vorher-*.png`.

- Renderer: `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)` — gültig,
  kein SwiftShader. 0 JS-Fehler, `failedLoads: 0`, glbInstances 199
  (totholzast 20×, wurzel 18× — kleindeko-Bindung unverändert).
- Farbschwerpunkt der Zweig-Pixel (Holz-Maske r>g>b, g ≥ 0,5·r, r−b ≥ 20 —
  schließt Lantern-Glow/Boden-Moos aus), Nah-Shot-Region 25–75 % × 25–85 %:

| Shot | Zweig-Pixel | woodMean (vorher) | Region-Chroma |
|---|---|---|---|
| typ_totholzast | 13 901 | `#91846a` (kühl-graubraun, r−b = 39) | 26,0 |
| typ_wurzel | 380 | `#c2802f` (kleine Stichprobe — Exemplar teils verdeckt) | 26,5 |
| uebersicht (Kontext) | 2 043 | `#432f27` | 28,3 |

- Der Ist-Tint liest sich grau/kühl (Nacht-Tint-Multiplikator) — genau die AD-Klage:
  die GLB-Teile trennen sich kaum von den hellkeitsähnlichen Twig-Decals.

Shot-Werkzeug-Notiz: `sight.setLookAt` framt das erste Status-Exemplar; beim
totholzast-Wahl-Exemplar liegt teils ein Mooskissen im Vordergrund. Vorher/Nachher
nutzen DASSELBE Framing (deterministischer Seed) → der gemessene Delta-Anteil ist
den Tint-Änderungen zuzuordnen (alles andere bitgleich).
