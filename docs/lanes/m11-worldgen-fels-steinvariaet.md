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

## K2 — Leitstein-Hebel (#24005)

siehe unten (nach Umsetzung)

## K3 — Erhalt (#24006)

siehe unten (nach Umsetzung)

## K4 — Nachher + Abnahme (#24007)

siehe unten (nach Umsetzung)
