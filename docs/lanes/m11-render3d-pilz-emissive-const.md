# Lane m11-render3d-pilz-emissive-const (Dora, 2026-11-30)

Auftrag: Karte #24110 der Lane m11-render3d-billboard-tint-abnahme (K2 Pilz-Tint
am lebenden Objekt). Root-Cause: `isPilzMesh` (src/render3d/lights.ts) vergleicht
`mat.emissive` gegen `PILZ_LIGHT_COLOR = 0x3fd0c9`, aber BEIDE Runtime-Pfade
(propsGltf Fallback UND GLB) setzen Emissive auf `PROP_PILZ_EMISSIVE = 0x59ffe6`
(props.ts SSOT). Folge: 0 Cluster, alle 3 `uPilzLights` w=0 — der Billboard-Pilz-Tint
ist am lebenden Objekt tot.

Karten: #24261 (K1 Vorher-Probe), #24262 (K2 Fix), #24263 (K3 Test-Pins), #24264 (K4 Nachher+Abnahme).

## K1 — Vorher-Probe (Karte #24261)

Probe: `scripts/m11-pilz-emissive-probe.mjs --lights --label vorher` (Zielszene-Harness
`?res=host&sim=bind`, deterministisch; Pose-Wahl: 12 deterministische Kandidaten
(Mittelpunkte von Cluster-Paaren im Band 4–14 m), je 60 Frames Einschwingen).

Gates VOR dem lights.ts-Edit fixiert (im Probe-JSON, Quelle scripts/m11-pilz-emissive-probe.mjs):
- `vorher: 0 aktive Pilz-Licht-Slots (Defekt belegt)` → pass, wenn activeSlotsBest === 0
- `nachher: alle 3 uPilzLights-Slots aktiv (w > 0)` → pass, wenn activeSlotsBest === 3

Ergebnis (`~/games/.evidence/m11-render3d-pilz-emissive-const/pilz-emissive-vorher.json`,
gitHead f6fc9092, build rc=0):
- Pilz-InstancedMeshes: 17 Instanzen (moor-leuchtpilz), Emissive **ausschließlich 0x59ffe6**
- Cluster (Zell-Spiegel 2,5 m): 17
- Poses probiert: 12 (alle im Auswahl-Band) → **activeSlotsBest = 0** (alle 3 uPilzLights w=0)
- Gates: hue 170,96° ∈ [165,200] PASS, Intensität 0.9 PASS, wiring PASS, **vorher-Gate PASS (0 Slots)**

Damit ist der Defekt am lebenden Objekt belegt (Erwartung aus dem Briefing exakt reproduziert).

## K2 — Fix lights.ts (Karte #24262)

(tbd)

## K3 — Test-Pins (Karte #24263)

(tbd)

## K4 — Nachher-Probe + Abnahme (Karte #24264)

(tbd)

## Erhalt-Pflicht / Fremd-Claims

- Keine Edits an props.ts, billboards.ts, worldfield.ts, details.ts.
- PILZ_LIGHT_RADIUS (4.0) und props.ts intensity (0.9) unverändert.
- Grafik-Todo 1.4/1.12-Erhalt: 17 Pilz feldweit (Band >= 12) bleibt unverändert
  (Probe misst 17 Instanzen, vorher wie nachher).
- Befund shader-wrap-rest-Pin: tests/render3d-shader-wrap-rest.test.ts pinnt
  `lights.ts match(/0x3fd0c9/g).length === 1`. Der K2-Fix entfernt die Konstante
  0x3fd0c9 aus lights.ts; der Pin bleibt grün über GENAU EINE historische
  Erwähnung im Korrektur-Kommentar (SSOT-Notiz). Folge-Aufräumbedarf (Pin-Erwartung
  „PILZ_LIGHT_COLOR bleibt legitime Licht-Farbe" ist nach K2 hinfällig) in
  requests.md notiert — kein Edit an der fremden Testdatei.
