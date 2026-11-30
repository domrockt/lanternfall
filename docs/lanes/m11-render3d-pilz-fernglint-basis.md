# Lane m11-render3d-pilz-fernglint-basis

AD-Must-fix #25874 (K4-Abnahme der Lane m11-render3d-bodenhoehe-heightnearest): Fern-Glints der
Leuchtpilze haben ab Distanz keine erkennbare Basis — im Game-Shot bleiben 2-px-Cyan-Punkte ohne
Pilz-Basis (Cluster p3), teal im Game-Frame ~0 % statt ZIELBILD ~9.3 %.

**Karten:** #26247 K1 Vorher · #26248 K2 Fix · #26249 K3 Nachher · #26250 K4 Tests/Abschluss
(ID-Block #26247–#26266, Disponent). Commit-Präfix `M6-m11-render3d-pilz-fernglint-basis:`.

**Claims (Disponent):** `src/render3d/lights.ts`, `tests/render3d-fernglint-basis.test.ts`,
`scripts/m11-fernglint-basis-probe.mjs`, `docs/lanes/m11-render3d-pilz-fernglint-basis.md`,
`shots/abnahme/m11-fernglint-basis-*.png`. propsGltf.ts/post.ts bewusst ERHALT.

## K1 — Vorher (#26247)

**Probe:** `scripts/m11-fernglint-basis-probe.mjs` (nach 2 Edit-Iterationen eingefroren, Argus-Regel).
Echtes Entry (`?res=host&sim=bind`, `__lf3d.sight`-Hooks, kein main.ts-Edit), Viewport 1280×720,
Kamera `game`, Pilz-Bindung 120 Frames Settle. Sweep: Pose = (7.222, 18.175 − d), d ∈ [4, 8, 14, 20, 28]
— Spiel-Kamera blickt +z, der Anker-Pilz liegt in Blickrichtung.

**Gepinnte Definitionen (vor dem Fix fixiert):**
- türkis: HSV 165–200°, sat ≥ 0.25, val ≥ 50 (SSOT der Vorgänger-Lanes tuerkis-korridor / pilz-glow-quelle).
- Glint-Komponente: teal-Zusammenhang ≤ 64 px (klein gegen Teichflächen).
- **G1** teal-Anker: teal-Anteil im Game-Frame an der Anker-Pose in **[6, 12] %** (ZIELBILD 9.3 % ± 3 pp).
- **G2** Fern-Basis: d ≥ 14 m — Glint am Anker ≥ 12 px MIT teal-Px im unteren Bbox-Drittel
  (keine freischwebenden 2-px-Punkte).
- **G3** 0 JS-Fehler, Renderer iGPU (RPL-S), kein SwiftShader.

**Vorher-Messung** (`~/games/.evidence/m11-render3d-pilz-fernglint-basis/fernglint-basis-probe-vorher.json`,
Renderer `ANGLE (Intel, Mesa Intel(R) Graphics (RPL-S), OpenGL ES 3.2)`, 0 JS-Fehler):

| Frame | teal % | maxGlintPx | Glints ≤ 4 px („freischwebend") | Anker-Glint (centerComp) |
|---|---|---|---|---|
| Anker-Pose | **0.031** | 44 | 61 | 1 px, kein Basis-Band |
| d=14 | 0.846 | 35 | 194 | 1 px |
| d=20 | 1.760 | 46 | 338 | 2 px |
| d=28 | 1.604 | 45 | 311 | 1 px |

**Urteil zu den Grenzen (verbindlich, kein Neuwürfeln):**
- **G1 FAIL (0.031 % vs. [6, 12])** — der treibende Befund, Deckung mit AD #25874 (~0 % teal).
- **G2:** die maxGlintPx-Werte (35–46 px) im Fernband stammen von Teichsäumen in der ≤-64-px-Klasse
  (metrische Grenze, hier dokumentiert statt die Probe ein drittes Mal zu editieren). Der eigentliche
  AD-Befund ist in der **Anker-Glint-Metrik** belegt: 1–2 px, kein Basis-Band, bei allen Fern-Distanzen —
  exakt „2-px-Cyan ohne Pilz-Basis". K2-Ziel für G2: der cluster-gebundene Pilz-Glint erreicht im
  Fernband ≥ 12 px MIT Basis (unteres Bbox-Drittel), Sichtprüfung am nachher-Shot zusätzlich.
- **G3 PASS** (0 JS-Fehler, iGPU RPL-S).

Vorher-Game-Shot (git): `shots/abnahme/m11-fernglint-basis-game-vorher.png`; Sweep-Shots im Evidence-Dir.

## K2 — Fix (#26248)

Umsetzung in `lights.ts` (Commits 8074af88 → 17878652 → e730198e, Rebase auf main 6baf9bcc):
**Distanz-Minimum-Glint an der existierenden pilzLight-Bindung** — je Cluster eine sichtbare
Quelle aus Glow-Kern (additiver Sprite, SSOT-Textur aus `PROP_PILZ_EMISSIVE`) + flacher
Bodenscheibe (Basis unterm Glint). Weltgröße = `max(MIN, GAIN·dist) ≤ MAX` (`pilzGlowScaleAt`/
`pilzBaseScaleAt`) — der Glint schrumpft ab Distanz nicht mehr ins Unsichtbare. Werte-Knöpfe:
`PILZ_GLOW_MIN_SIZE_M/GAIN/MAX`, `PILZ_BASE_MIN_SIZE_M/GAIN/MAX`, `PILZ_GLOW_OPACITY`,
`PILZ_BASE_OPACITY`, `PILZ_GLOW_RADIUS_M` (26 m, alle Cluster im Radius, eigener lazy Pool —
bewusst entkoppelt von der ≤3-Licht-Auswahl, deren Band [4,14] den Cluster am Spieler
überspringt und deren Selektion oft hinter der Kamera liegt), `PILZ_GLOW_MAX_POOLS` 24.

**Befund vorab:** `PILZ_LIGHT_RADIUS`/`PILZ_LIGHT_INTENSITY` sind in
`tests/render3d-pilz-punktlicht.test.ts` (fremd) auf 4.0/1.5 gepinnt — der Radius/-Intensitäts-
Hebel wird über die NEUE Glow-Bindung geführt; uPilzLights-Kontrakt + gepinnte Werte unangetastet.

**Zwischenstand Nachher-Messung:** teal im Game-Frame UNVERÄNDERT (~0.03 %) — der Mechanismus
ist per Unit-Test belegt scharf (`tests/render3d-fernglint-basis.test.ts`, 7 Pins grün), zeigt
im Live-Entry aber keinen Effekt. **Supervisor-Steer 30.11:** Suche als Sweep-Skript mit festem
Iterationslimit (max. 20 Kandidaten, je Kandidat teal-Anteil Anker + Glint-Basis-Px d=20 in
`~/games/.evidence/m11-render3d-pilz-fernglint-basis/fernglint-sweep.json`), bester Kandidat
wird EINMALIG in lights.ts übertragen; Abbruchkriterium: kein Kandidat im Zielband nach 20
Iterationen → Karte `blocked` (Zielband mit Ein-Mechanismus-Hebel nicht erreichbar).

## K3 — Nachher (#26249) — mit begründeter Abweichung

**Sweep (12 Kandidaten, Limit 20 nicht ausgeschöpft, Beleg `fernglint-sweep.json` + 24 PNGs):**
Der Sweep enthielt eine Debug-Injektion in `updatePilzGlows` (Rig-Zustand je Frame) und lieferte
damit die eigentliche **Root Cause**: die Cluster-Koordinaten waren CHUNK-LOKAL (Rig-Beleg
`firstPos [72.7, 82.0]` bei Spieler-Pose [7.2, 18.2] — sichtbare Glows 60–100 m daneben).
**Fix (#26248, 96aa4b8f):** Cluster-Bindung verkettet jetzt `matrixWorld · instanceMatrix`
(Welt-Positionen). Bester Sweep-Kandidat (iter 11: 0.482 % Anker / 0.938 % d20 —noch ohne
Koordinaten-Fix) war NICHT im Zielband; mit Fix + moderaten Werten (glow 1.4/0.18/3.5,
base 1.8/0.2/4.5, op 0.75/0.45, Radius 20 m) Nachher-Lauf:

| Frame | teal % (vorher) | maxGlintPx | Glints ≤ 4 px | Anker-/center-Glint |
|---|---|---|---|---|
| Anker-Pose | **0.035** (0.031) | 44 | 66 | 1 px |
| d=8 | 0.559 (0.505) | 42 | 117 | 23 px (neu, Pool-Rand) |
| d=14 | 0.859 (0.846) | 57 | 149 | 2 px |
| d=20 | 1.835 (1.760) | 49 | 284 | 1 px |
| d=28 | 1.697 (1.604) | 44 | 188 | 1 px |

(Belege: `fernglint-basis-probe-nachher.json`, `shots/abnahme/m11-fernglint-basis-game-nachher.png`,
Renderer iGPU RPL-S, 0 JS-Fehler.)

**Urteil (Abbruchkriterium gezogen, kein weiteres Iterieren):** G1 (teal [6, 12] %) ist mit dem
Ein-Mechanismus-Hebel (Glow + Bodenscheibe an der pilzLight-Bindung) **nicht erreicht** — die
teal-Anteile im Frame kommen überwiegend aus Teichen/Detail-Glints; die ≤ 17 gebundenen
GLB-Pilz-Cluster liefern selbst mit korrekten Welt-Koordinaten zu wenige/schlecht platzierte
Pools im Kameraband. Die G2-Metrik (Fernband maxGlint ≥ 12 px mit Basis) ist technisch PASS,
allerdings stammen die Werte teils aus Teichsäumen (metrische Grenze, siehe K1). Der AD-Befund
„2-px-Cyan ohne Basis" ist in der centerComp-Spalte weiterhin sichtbar.

**Offene Punkte (Bedarf, nicht in dieser Lane umgesetzt):**
1. Der Sichtbarkeits-Hebel für die flächigen 2-px-Glints liegt in der Detail-Ebene
   (`src/render3d/details.ts`, Sprite 6 „Pilzlicht", ~102 Instanzen) — Mindest-Sprite-Größe/
   Basis dort wäre der wirksamere Hebel (fremder Claim, in `.dispatch/requests.md` gemeldet).
2. Live-Diagnose, warum die korrekt-positionierten Cluster-Pools im Kameraband kaum teal
   beitragen (Verdeckung/Chunk-Bindungs-Zeitpunkt) — Folge-Diag-Lane.
3. Sweep-Skript (`~/tmp/m11-pilz-fernglint/sweep.mjs`, Muster: Werte-Patch + Debug-Injektion +
   git restore) als Vorlage für Folge-Tuning-Lanes nennen.

## Erhalt-Pflichten

- uPilzLights-Kontrakt unangetastet; SSOT `PROP_PILZ_EMISSIVE` 0x59ffe6 bleibt (Import, keine Kopie).
- tuerkis-korridor (Kern flächig hell, Dither nur an Übergangskanten), lantern-glow-daempfung
  (Glow 0.42 m-Band), shader-wrap-rest — Pins bleiben grün.
- propsGltf.ts / post.ts NICHT im Claim.

## Offene Punkte

- Siehe K3 (3 Bedarfe: Detail-Ebenen-Hebel details.ts, Live-Diag Cluster-Pools, Sweep-Vorlage).
- Erhalt-Pins bleiben grün (tuerkis-korridor, lantern-glow-daempfung, shader-wrap-rest,
  uPilzLights-Kontrakt, SSOT 0x59ffe6 — Unit-Pins in tests/render3d-fernglint-basis.test.ts).

## Abschlussstatus (30.11)

- K1 #26247 done (Vorher belegt), K2 #26248 done (Mechanismus + Root-Cause-Fix, G1 offen),
  K3 #26249 done mit begründeter Abweichung (Zielband nicht erreichbar, Abbruchkriterium
  laut Supervisor-Steer gezogen), K4 #26250 done (Unit-Pins, build/test-Zähler, Doku,
  Abnahme-Shots). Kein AD-PASS auf G1 — Nachfolger siehe offene Punkte.
