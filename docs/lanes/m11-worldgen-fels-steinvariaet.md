# Lane m11-worldgen-fels-steinvariaet

Auftrag: Folgetruck-Beobachtung (a) der Lane m11-worldgen-fels-fuss-cluster (lane-done
06:07Z, Merge 15aef075) — die Fuß-Cluster bestehen nur aus flachen Mooskissen-Ellipsen;
es fehlen wenige ECKIGE/GRÖSSERE Leitsteine je Cluster für Steinform-Varietät.
Ziel: ein messbarer Anteil der Cluster trägt mindestens einen Leitstein (eckiger,
größerer Stein statt nur Mooskissen). Hebel ausschließlich in `src/worldgen/rocktex.ts`
(rocktex.ts ist claim-frei: fels-tex-generator/-fuss-geroell/-fuss-cluster alle gemergt).

Hinweis: `~/lf-runs/lanes/common.md` existiert im Container nicht — die Lane-Regeln
waren vollständig im Briefing inline enthalten und werden 1:1 befolgt (eine Karte = ein
Commit, Belege nach `~/games/.evidence/m11-worldgen-fels-steinvariaet/`, Abnahme-Bilder
nach `shots/abnahme/`, `.lane-done` am Ende).

## Leitstein-Kriterium (VOR der Messung fixiert)

Datengetrieben am `RockFussStone`:
- **eckig**: Form-Exponent `sq >= 3` (2 = reine Ellipse = Mooskissen; der Fix rendert
  Leitsteine als Superellipse mit `sq ≈ 3.2`)
- **größer**: `ry >= 2 × Mooskissen-Median` (Median der `ry` aller Nicht-Leitsteine
  desselben Clusters; globaler Mooskissen-Median je Seed ≈ 3.8–3.9 px)
- **Leitstein = eckig UND größer.** Zielmetrik K4: Anteil Cluster mit ≥ 1 Leitstein
  ≥ 60 % (Zahl im Probe-JSON, nicht Behauptung).

## K1 — Vorher (#24004) — ERFUELLT

Probe `scripts/m11-fels-steinvariaet-probe.mjs` (deterministisch je Seed, Cluster-Basis
= `buildRockFussStones(seed)`, identisch zur fels-fuss-cluster-Lane), Seeds
118990/42/7/1337/9001:

- **Anteil Cluster mit ≥ 1 Leitstein: 0.000 über alle 5 Seeds** (erwartet ~0 — es gibt
  weder eckige Formen (`sqMax = 2`, anteilEckigeSteine = 0) noch einen Stein über der
  2×-Median-Schwelle: maxRy 5.88–5.98 bei Median ≈ 3.8–3.9, d. h. max ~1.55×).
- Höhenvarianz je Cluster (Ist-Basis): meanRyStdProCluster 0.60, ry-Spanne 2.82–5.98.
- JSON: `~/games/.evidence/m11-worldgen-fels-steinvariaet/fels-steinvariaet-vorher.json`
- Nahshot-Basis (2 Cluster, 4× nearest):
  `~/games/.evidence/m11-worldgen-fels-steinvariaet/fels-steinvariaet-vorher-nahshot-cluster{21,24}-4x.png`

## K2 — Leitstein-Hebel (#24005) — ERFUELLT

Hebel ausschließlich in `src/worldgen/rocktex.ts` (Commit c39b41ae):

- `RockFussStone` bekommt optionales `sq` (Form-Exponent; 2 = Ellipse/Mooskissen,
  fehlt → 2, rückwärtskompatibel).
- `stampStone` rendert über Superellipse `|ex|^sq + |ey|^sq ≤ 1` (Kontur + Kern,
  identisches Licht-/Kontur-Verhalten, Wrapping unverändert).
- `buildRockFussStones`: pro Cluster mit **fester Wahrscheinlichkeit p = 0.8**
  (deterministischer EIGENER Hash-Slot `hash2(ci, 140, seed ^ 0x0f06)` — kein Drift
  der bestehenden Hash-Aufrufe) wird der Kern-Stein (k=0) zum **Leitstein**:
  eckig (`sq = 3.2`), größer (`ry ≥ 2.2 × Mooskissen-Median des Clusters`, Cap 11 px,
  `rx ≥ 1.1 × ry`), Oberlicht fix an. Cluster-Bänder (40–50 Zentren, 3–6 Steine,
  Anker/Mindestabstand) unverändert — KEIN worldfield.ts, KEIN rock-set.ts, keine
  Rezept-/Forge-Änderung.
- Wahrscheinlichkeits-Wahl belegt, nicht gedreht: p = 0.7 ergab bei Seed 42
  26/44 = 0.591 (< 0.60-Tor, Binomial-Schwankung bei n≈44). Einmal auf p = 0.8
  angehoben und über 32 Seeds (1000 + i·7919) verifiziert: **min 0.682, mean 0.798**
  — Tor ≥ 0.60 überall erfüllt. Kein weiterer Loop.
- Guard-Test `tests/worldgen-fels-steinvariaet.test.ts` (neu, 5 Pins): Anteil ≥ 60 %
  über 6 Seeds, Leitstein-Kriterium (sq ≥ 3 UND ry ≥ 2× Median), Cap/Kein-Rag-Ins-
  Band-Oben, Determinismus (inkl. sq), Cluster-Bänder 40–50 / 3–6 unverändert.

## K3 — Erhalt (#24006) — ERFUELLT

- **11 Probe-Gates grün** (`scripts/m11-fels-tex-probe.mjs`, wiederverwendet):
  `allPass: true` — inkl. **G1_naht_fuss_col = PASS** (Kachelkanten-Wrapping des
  Fuß-Bands bleibt abgedeckt, auch mit eckigen Leitstein-Stempeln) und
  G5_determinismus_fels_fuss (byteidentisch je Seed).
  JSON: `~/games/.evidence/m11-worldgen-fels-steinvariaet/fels-tex-probe-nachher.json`
- **Fels-Kette Pins unverändert grün**: `tests/worldgen-fels-fuss.test.ts` +
  `tests/worldgen-rocktex.test.ts` + neuer Guard 23/23; **Gesamtsuite 4532/4532**
  (441 Files, rc=0) — Log `~/tmp/m11-worldgen-fels-steinvariaet-k3-suite.log`.
- **tsc rc=0**, **npm run build rc=0**
  (Log `~/tmp/m11-worldgen-fels-steinvariaet-k2-build.log`), 0 JS-Fehler in allen
  Probe-Läufen. Bild-Belege: Daten-Crops aus `makeRockTextureData` (iGPU-pflichtig
  nur für Live-Renderer-Belege — diese Lane rendert headless aus der Textur-Pipeline,
  kein SwiftShader/Canvas-Kontext beteiligt; Renderer-String entfällt, Beleg = Pixel-
  determinismus G5).

## K4 — Nachher + Abnahme (#24007)

siehe unten (nach Umsetzung)
