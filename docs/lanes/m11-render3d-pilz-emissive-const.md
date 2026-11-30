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

Ergebnis (Erstlauf 08:32Z, gitHead f6fc9092, bind-Harness: 17 Instanzen
moor-leuchtpilz, Emissive ausschließlich 0x59ffe6, Cluster 17, 12 Band-Poses →
**activeSlotsBest = 0**; dieser Lauf wurde später versehentlich von einem
post-Fix-Sanity-Lauf überschrieben — Reviewer-Befund. Re-Messung prä-Fix mit
dem FROZENEN Skript siehe Harness-Hinweis unter K4; Messwerte identisch:
12 Poses, 0 aktive Slots, vorher-Gate PASS).
- Gates: hue 170,96° ∈ [165,200] PASS, Intensität 0.9 PASS, wiring PASS,
  **vorher-Gate PASS (0 Slots)**

Damit ist der Defekt am lebenden Objekt belegt (Erwartung aus dem Briefing exakt
reproduziert): `~/games/.evidence/m11-render3d-pilz-emissive-const/pilz-emissive-vorher.json`.

## K2 — Fix lights.ts (Karte #24262)

Commit 3589afee: `PILZ_LIGHT_COLOR = PROP_PILZ_EMISSIVE` (Import aus props.ts,
props.ts unberührt). Veralteter SSOT-Kommentar (Z. ~355) korrigiert; Header
(Z. ~30) und isPilzMesh-Kommentar (Z. ~385) waren bereits korrekt. PointLight-
Farbe (Z. ~776) folgt automatisch über die Konstante. tsc rc=0, build rc=0.

## K3 — Test-Pins (Karte #24263)

Commit e4544ea8 (tests/render3d-pilz-punktlicht.test.ts):
- Farb-Pin Z. 80-81: `PILZ_LIGHT_COLOR toBe(0x59ffe6)` + SSOT-Pin
  `toBe(PROP_PILZ_EMISSIVE)` — Semantik GEPINNT, nicht gelockert.
- isPilzMesh-Test: Positiv-Pin (Emissive 0x59ffe6 erkannt) + NEU Negativ-Pin
  (0x3fd0c9 abgewiesen — genau die Diskrepanz, die den Tint tötete).
- rig-Helper `pilzMeshAt` nutzt die Runtime-Farbe 0x59ffe6 literal (der Rig-
  Test fällt künftig bei SSOT-Drift zwischen lights.ts und props.ts an).
- 33/33 grün inkl. tests/render3d-shader-wrap-rest.test.ts (Pin „genau 1×
  0x3fd0c9 in lights.ts" bleibt grün über die historische Erwähnung im
  Korrektur-Kommentar) und tests/render3d-pilz-emissive.test.ts.

## K4 — Nachher-Probe + Abnahme (Karte #24264)

Probe (frozen, gleiche Skript-Instanz): `--label nachher --lights --lookat` →
`~/games/.evidence/m11-render3d-pilz-emissive-const/pilz-emissive-nachher.json`:
- **alle 3 uPilzLights-Slots aktiv** (w = 0.64 / 1.00 / 0.88) — Vorher 0 (belegt)
- 17 Pilz-Instanzen feldweit (Erhalt 1.4/1.12 ✓), Renderer gültig, 0 JS-Fehler
- Gates: vorher-Gate PASS (0), nachher-Gate PASS (3)

Harness-Hinweis (korrigiert nach Reviewer-FAIL 1, Commit 9fcc5236-Follow-up):
- `pilz-emissive-vorher.json` = **echter prä-Fix-Lauf** (frozen Skript, Mock-Harness;
  lights.ts im Working-Tree auf f6fc9092 gesetzt, build rc=0, Log
  ~/tmp/m11-render3d-pilz-emissive-const-build-refix2.log; danach zurückgesetzt).
  Ergebnis: 12 Poses, **activeSlotsBest=0**, vorher-Gate PASS. Das `gitHead`-Feld
  im JSON zeigt HEAD (nicht den Build-Stand) — Provenienz über Build-Log + hier
  dokumentierten Befehl. Ein früherer post-Fix-Sanity-Lauf hatte denselben
  Dateinamen versehentlich überschrieben (Reviewer-Befund, bereinigt: Datei
  enthält jetzt wieder die prä-Fix-Messung).
- `pilz-emissive-nachher.json` = post-Fix, identisches frozen Skript, Mock-Harness:
  **activeSlotsBest=3** (w = 0.64/1.00/0.88), nachher-Gate PASS.
- Beide Messungen im GLEICHEN Harness (mock) → 0 → 3 ist der saubere Vorher/
  Nachher-Vergleich. Der frühere bind-Harness (sim=bind) ist für Pose-Staging
  ungeeignet: sim.playerX/Z gehört dort der Sim (main.ts Z. ~763) — Pose-Scan
  wirkt nicht, Slot-Anzahl schwankt mit dem wandernden Sim-Spieler (Lauf 1: 3,
  Lauf 2: 2 aktiv). Als Defekt-Beleg diente er zusätzlich (0 aktiv bei allen
  Poses, K1-Commit f6c1e0f6-Notiz); für den Gate-Vergleich zählt der mock-Pfad.

Shots (Nah-Shot + Pool, 1280×720):
- `shots/abnahme/m11-pilz-emissive-const-pool.png` — Held im warmen
  Laternen-Pool, zwei türkise Pilz-Effektlichter (uPilzLights) daneben im Moor;
  türkis-Anteil 6.19 % (57007 px), Zoom-Crop in .evidence (pilz-glow-zoom.png).
- `shots/abnahme/m11-pilz-emissive-const-nah-closeup.png` — Closeup über den
  sight-lookat-Hook: **vom Held verdeckt** (bekanntes Framing-Problem
  m11-render3d-wisp-ruinen-anker — Hebel sightHideHero liegt in main.ts,
  fremd geclaimed). türkis 0.1 %. Belegmaterial-Limitation, kein Code-Fehler.

Voller Testlauf: 4587/4587 in 449 Dateien grün; build rc=0; 0 JS-Fehler in der Probe.

### Abnahme art-director

(tbd)

## Offene Punkte

1. Nah-Shot-Kontaktbogen „Pilz-Billboard nah im Frame" bleibt hinter dem Held
   verborgen (sightHideHero-Hebel in main.ts, fremd geclaimed — gleiches
   Matter wie requests.md [m11-render3d-wisp-ruinen-anker]). Der Pool-Shot
   zeigt die wirksamen türkis Effektlichter am lebenden Objekt; die Pilz-
   Billboards sind klein. Bedarf als eine Zeile in requests.md notiert.
2. tests/render3d-shader-wrap-rest.test.ts: Pin-Erwartung „PILZ_LIGHT_COLOR
   (0x3fd0c9) bleibt legitime Licht-Farbe" ist nach K2 inhaltlich hinfällig
   (Pin bleibt grün über die historische Erwähnung); Folge-Aufräumen durch die
   shader-wrap-rest-Owner, kein Edit in dieser Lane.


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
